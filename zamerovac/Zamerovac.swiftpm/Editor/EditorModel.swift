import SwiftUI
import Combine

/// Kreslicí nástroj.
enum DrawTool: String, CaseIterable, Identifiable {
    case wall
    case aux
    case eraser

    var id: String { rawValue }

    var title: String {
        switch self {
        case .wall: return "Stěna"
        case .aux: return "Pomocná"
        case .eraser: return "Guma"
        }
    }

    var icon: String {
        switch self {
        case .wall: return "pencil.line"
        case .aux: return "line.diagonal"
        case .eraser: return "eraser"
        }
    }
}

/// Volba zámku směru čáry v panelu stěny.
enum LockOption: String, Hashable, CaseIterable {
    case free
    case horizontal
    case vertical
    case custom

    var title: String {
        switch self {
        case .free: return "Volná"
        case .horizontal: return "Vodorovně"
        case .vertical: return "Svisle"
        case .custom: return "Zamknout"
        }
    }
}

/// Převod mezi světovými souřadnicemi (metry) a obrazovkou (body).
struct Viewport {
    /// Bodů na metr.
    var scale: Double
    /// Poloha počátku světa na obrazovce.
    var offset: CGPoint

    func screen(_ p: Vec2) -> CGPoint {
        CGPoint(x: CGFloat(p.x * scale) + offset.x, y: CGFloat(p.y * scale) + offset.y)
    }

    func world(_ p: CGPoint) -> Vec2 {
        Vec2(Double(p.x - offset.x) / scale, Double(p.y - offset.y) / scale)
    }
}

/// Stav editoru jednoho projektu: výkres, výběr, zpět/vpřed, příjem měření.
final class EditorModel: ObservableObject {
    @Published private(set) var plan: Plan
    @Published private(set) var analysis: PlanAnalysis
    @Published var selectedEdge: UUID?
    @Published var tool: DrawTool = .wall
    /// Míra z měřáku, která čeká na přiřazení (nebyla vybraná žádná stěna).
    @Published var pendingMeasurement: Double?
    @Published private(set) var toast: String?
    @Published private(set) var canUndo = false
    @Published private(set) var canRedo = false

    /// Pohled (přiblížení a posun). Mění se často, proto není @Published –
    /// kreslicí plocha se překresluje sama.
    var viewport = Viewport(scale: 100, offset: .zero)
    var viewportInitialized = false
    /// Ohlásí změnu pohledu provedenou modelem (např. po kalibraci).
    let viewportChanged = PassthroughSubject<Void, Never>()

    let settings: AppSettings
    private let store: ProjectStore
    private var undoStack: [Plan] = []
    private var redoStack: [Plan] = []
    private var dragSnapshot: Plan?
    private var toastID = 0

    /// Dosah přichycení a výběru na obrazovce (body).
    let snapRadiusPoints: Double = 24
    let hitRadiusPoints: Double = 22

    init(plan: Plan, store: ProjectStore, settings: AppSettings) {
        self.plan = plan
        self.analysis = PlanAnalysis(plan: plan)
        self.store = store
        self.settings = settings
    }

    // MARK: - Zpět / vpřed

    private func commit(_ newPlan: Plan, undoFrom previous: Plan? = nil) {
        undoStack.append(previous ?? plan)
        if undoStack.count > 200 { undoStack.removeFirst() }
        redoStack.removeAll()
        apply(newPlan)
    }

    private func apply(_ newPlan: Plan, save: Bool = true) {
        plan = newPlan
        analysis = PlanAnalysis(plan: newPlan)
        if let s = selectedEdge, newPlan.edge(s) == nil { selectedEdge = nil }
        canUndo = !undoStack.isEmpty
        canRedo = !redoStack.isEmpty
        if save { store.save(newPlan) }
    }

    func undo() {
        guard let prev = undoStack.popLast() else { return }
        redoStack.append(plan)
        apply(prev)
    }

    func redo() {
        guard let next = redoStack.popLast() else { return }
        undoStack.append(plan)
        apply(next)
    }

    func rename(_ name: String) {
        let t = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !t.isEmpty, t != plan.name else { return }
        var p = plan
        p.name = t
        commit(p)
    }

    // MARK: - Zprávy

    func showToast(_ text: String) {
        toastID += 1
        let id = toastID
        toast = text
        DispatchQueue.main.asyncAfter(deadline: .now() + 2.8) { [weak self] in
            guard let self, self.toastID == id else { return }
            self.toast = nil
        }
    }

    // MARK: - Hledání pod prstem

    func hitEdge(at screen: CGPoint) -> UUID? {
        let w = viewport.world(screen)
        return plan.nearestEdge(to: w, within: hitRadiusPoints / viewport.scale)?.id
    }

    func hitNode(at screen: CGPoint) -> UUID? {
        let w = viewport.world(screen)
        return plan.nearestNode(to: w, within: hitRadiusPoints / viewport.scale)
    }

    // MARK: - Kreslení

    /// Dokončený tah tužkou (nebo prstem v režimu kreslení prstem).
    func handleStroke(_ screenPoints: [CGPoint]) {
        guard let first = screenPoints.first, let last = screenPoints.last else { return }
        // Krátký tah = ťuknutí.
        let span = screenPoints.reduce(0.0) { m, p in max(m, Double(hypot(p.x - first.x, p.y - first.y))) }
        if span < 10 {
            handleTap(at: last)
            return
        }
        let world = screenPoints.map { viewport.world($0) }
        switch tool {
        case .eraser:
            erase(along: world)
        case .wall, .aux:
            addStroke(world, kind: tool == .wall ? .wall : .aux)
        }
    }

    private func addStroke(_ world: [Vec2], kind: EdgeKind) {
        let recognizer = StrokeRecognizer.forScreen(pixelsPerMeter: viewport.scale, snap45: settings.snap45)
        guard let r = recognizer.recognize(world) else { return }
        var p = plan
        let snap = snapRadiusPoints / viewport.scale
        let res = p.addPolyline(r.points, locks: r.locks, closed: r.closed, kind: kind, snapRadius: snap)
        guard !res.edgeIDs.isEmpty else { return }
        // Srovnat jen nové body tak, aby platily zámky směru; stávající výkres se nehýbe.
        ConstraintSolver().solve(&p, onlyMove: res.newNodeIDs)
        for id in res.edgeIDs {
            guard let i = p.edgeIndex(id), let lock = p.edges[i].lockAngle,
                  let a = p.position(p.edges[i].a), let b = p.position(p.edges[i].b) else { continue }
            if Geometry.directionDifference((b - a).angle, lock) > 2 * .pi / 180 {
                p.edges[i].lockAngle = nil
            }
        }
        commit(p)
        if pendingMeasurement != nil, res.edgeIDs.count == 1 {
            selectedEdge = res.edgeIDs.first
        }
    }

    private func erase(along world: [Vec2]) {
        let r = 14 / viewport.scale
        let pos = analysis.positions
        var hit = Set<UUID>()
        for e in plan.edges {
            guard let a = pos[e.a], let b = pos[e.b] else { continue }
            if world.contains(where: { Geometry.distanceToSegment($0, a, b).distance <= r }) {
                hit.insert(e.id)
                continue
            }
            for (p, q) in zip(world, world.dropFirst()) where Geometry.segmentsIntersect(p, q, a, b) {
                hit.insert(e.id)
                break
            }
        }
        guard !hit.isEmpty else { return }
        var p = plan
        p.edges.removeAll { hit.contains($0.id) }
        p.removeOrphanNodes()
        commit(p)
        showToast(hit.count == 1 ? "Smazána 1 čára" : "Smazáno čar: \(hit.count)")
    }

    func handleTap(at screen: CGPoint) {
        let edge = hitEdge(at: screen)
        if let edge, let pending = pendingMeasurement {
            assign(pending, to: edge, source: .bosch)
            return
        }
        selectedEdge = edge
    }

    // MARK: - Přetahování bodů

    func beginDrag(node: UUID) {
        dragSnapshot = plan
    }

    func drag(node: UUID, to screen: CGPoint) {
        var p = plan
        p.setPosition(node, viewport.world(screen))
        apply(p, save: false)
    }

    func endDrag(node: UUID) {
        guard let snapshot = dragSnapshot else { return }
        dragSnapshot = nil
        var p = plan
        var anchor = node
        if let pos = p.position(node),
           let other = p.nearestNode(to: pos, within: snapRadiusPoints / viewport.scale, excluding: [node]) {
            p.mergeNode(node, into: other)
            anchor = other
        }
        ConstraintSolver().solve(&p, fixed: [anchor])
        commit(p, undoFrom: snapshot)
    }

    func cancelDrag() {
        guard let snapshot = dragSnapshot else { return }
        dragSnapshot = nil
        apply(snapshot, save: snapshot != plan)
    }

    // MARK: - Měření

    /// Nová míra z měřáku.
    func receiveMeasurement(_ meters: Double, source: MeasurementSource) {
        if let e = selectedEdge {
            assign(meters, to: e, source: source)
        } else {
            pendingMeasurement = meters
            showToast("Naměřeno \(Units.format(meters, unit: settings.unit)) – klepni na stěnu")
        }
    }

    func assign(_ meters: Double, to edgeID: UUID, source: MeasurementSource) {
        var p = plan
        guard let out = MeasurementWorkflow.assign(meters, source: source, to: edgeID, in: &p) else { return }
        if let f = out.calibrationFactor, f > 0 {
            // Výkres se zvětšil/zmenšil – upravíme pohled, aby na obrazovce zůstal stejně velký.
            let anchorScreen = viewport.screen(out.anchor)
            let newScale = min(max(viewport.scale / f, 2), 20_000)
            viewport.scale = newScale
            viewport.offset = CGPoint(x: anchorScreen.x - CGFloat(out.anchor.x * newScale),
                                      y: anchorScreen.y - CGFloat(out.anchor.y * newScale))
            viewportChanged.send()
        }
        commit(p)
        pendingMeasurement = nil
        var msg = "\(p.edge(edgeID)?.kind == .aux ? "Čára" : "Stěna"): \(Units.format(meters, unit: settings.unit))"
        if out.calibrationFactor != nil { msg += " · měřítko nastaveno" }
        if !out.report.converged || out.report.maxLengthError > PlanAnalysis.defaultConflictTolerance {
            msg += " · ⚠︎ míry si odporují"
        }
        if settings.autoAdvance {
            selectedEdge = MeasurementWorkflow.nextEdge(after: edgeID, in: p)
            if selectedEdge == nil { msg += " · vše změřeno ✓" }
        } else {
            selectedEdge = edgeID
        }
        showToast(msg)
    }

    /// Ruční zadání délky vybrané čáry. Vrací false, když text nejde přečíst.
    @discardableResult
    func setManualLength(_ text: String) -> Bool {
        guard let e = selectedEdge, let v = Units.parse(text, unit: settings.unit) else { return false }
        assign(v, to: e, source: .manual)
        return true
    }

    func clearMeasurement(_ edgeID: UUID) {
        guard let i = plan.edgeIndex(edgeID) else { return }
        var p = plan
        p.edges[i].measured = nil
        p.edges[i].source = nil
        commit(p)
    }

    func dismissPending() {
        pendingMeasurement = nil
    }

    // MARK: - Úpravy čar

    func lockOption(for edgeID: UUID) -> LockOption {
        guard let lock = plan.edge(edgeID)?.lockAngle else { return .free }
        if Geometry.directionDifference(lock, 0) < 1e-6 { return .horizontal }
        if Geometry.directionDifference(lock, .pi / 2) < 1e-6 { return .vertical }
        return .custom
    }

    func setLock(_ option: LockOption, for edgeID: UUID) {
        guard let i = plan.edgeIndex(edgeID) else { return }
        var p = plan
        let e = p.edges[i]
        switch option {
        case .free: p.edges[i].lockAngle = nil
        case .horizontal: p.edges[i].lockAngle = 0
        case .vertical: p.edges[i].lockAngle = .pi / 2
        case .custom:
            if let a = p.position(e.a), let b = p.position(e.b) {
                p.edges[i].lockAngle = Geometry.normalizeDirection((b - a).angle)
            }
        }
        ConstraintSolver().solve(&p, fixed: [e.a])
        commit(p)
    }

    func toggleKind(_ edgeID: UUID) {
        guard let i = plan.edgeIndex(edgeID) else { return }
        var p = plan
        p.edges[i].kind = p.edges[i].kind == .wall ? .aux : .wall
        commit(p)
    }

    func deleteEdge(_ edgeID: UUID) {
        var p = plan
        p.deleteEdge(edgeID)
        commit(p)
        selectedEdge = nil
    }

    /// Přepočítá celý výkres podle všech měr (např. po ručních úpravách).
    func resolveAll() {
        var p = plan
        let fixed = p.edges.first(where: { $0.measured != nil })?.a ?? p.nodes.first?.id
        ConstraintSolver().solve(&p, fixed: fixed.map { Set([$0]) } ?? Set<UUID>())
        commit(p)
    }

    func selectNext() {
        guard !plan.edges.isEmpty else { return }
        if let s = selectedEdge, let i = plan.edgeIndex(s) {
            selectedEdge = plan.edges[(i + 1) % plan.edges.count].id
        } else {
            selectedEdge = plan.edges.first(where: { $0.measured == nil && $0.kind == .wall })?.id ?? plan.edges.first?.id
        }
    }

    func selectPrevious() {
        guard !plan.edges.isEmpty else { return }
        if let s = selectedEdge, let i = plan.edgeIndex(s) {
            selectedEdge = plan.edges[(i - 1 + plan.edges.count) % plan.edges.count].id
        } else {
            selectedEdge = plan.edges.last?.id
        }
    }

    // MARK: - Pohled

    func zoomToFit(size: CGSize) {
        guard size.width > 10, size.height > 10 else { return }
        viewportInitialized = true
        guard let b = plan.bounds else {
            viewport = Viewport(scale: 100, offset: CGPoint(x: size.width / 2, y: size.height / 2))
            viewportChanged.send()
            return
        }
        let margin: Double = 90
        let w = max(b.max.x - b.min.x, 0.5)
        let h = max(b.max.y - b.min.y, 0.5)
        let s = min((Double(size.width) - 2 * margin) / w, (Double(size.height) - 2 * margin - 120) / h)
        let scale = min(max(s, 5), 2000)
        let center = (b.min + b.max) / 2
        viewport = Viewport(scale: scale,
                            offset: CGPoint(x: size.width / 2 - CGFloat(center.x * scale),
                                            y: size.height / 2 - 40 - CGFloat(center.y * scale)))
        viewportChanged.send()
    }

    // MARK: - Souhrn

    var measuredSummary: String {
        let walls = plan.walls
        let measured = walls.filter { $0.measured != nil }.count
        return "Změřeno \(measured)/\(walls.count)"
    }
}

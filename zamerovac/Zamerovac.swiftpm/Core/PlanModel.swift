import Foundation

/// Druh čáry: stěna (tvoří místnosti) nebo pomocná čára (např. úhlopříčka pro kontrolu pravých úhlů).
enum EdgeKind: String, Codable {
    case wall
    case aux
}

/// Odkud pochází naměřená délka.
enum MeasurementSource: String, Codable {
    case bosch
    case manual
}

struct PlanNode: Codable, Identifiable, Equatable {
    var id: UUID
    var p: Vec2
}

struct PlanEdge: Codable, Identifiable, Equatable {
    var id: UUID
    var a: UUID
    var b: UUID
    var kind: EdgeKind
    /// Naměřená (skutečná) délka v metrech. nil = zatím nezměřeno, délka je jen odhad z náčrtu.
    var measured: Double?
    var source: MeasurementSource?
    /// Zamčený směr čáry v radiánech, interval <0, π). 0 = vodorovně, π/2 = svisle.
    var lockAngle: Double?

    init(id: UUID = UUID(), a: UUID, b: UUID, kind: EdgeKind, measured: Double? = nil,
         source: MeasurementSource? = nil, lockAngle: Double? = nil) {
        self.id = id
        self.a = a
        self.b = b
        self.kind = kind
        self.measured = measured
        self.source = source
        self.lockAngle = lockAngle
    }

    func other(_ node: UUID) -> UUID { node == a ? b : a }
    func touches(_ node: UUID) -> Bool { a == node || b == node }
}

/// Druh otvoru ve stěně.
enum OpeningKind: String, Codable, CaseIterable, Identifiable {
    case door
    case window
    case passage

    var id: String { rawValue }

    var title: String {
        switch self {
        case .door: return "Dveře"
        case .window: return "Okno"
        case .passage: return "Průchod"
        }
    }

    var defaultWidth: Double {
        switch self {
        case .door: return 0.8
        case .window: return 1.2
        case .passage: return 0.9
        }
    }

    var defaultHeight: Double? {
        switch self {
        case .door: return 1.97
        case .window: return 1.5
        case .passage: return 1.97
        }
    }

    var defaultSill: Double? { self == .window ? 0.9 : nil }
}

/// Otvor (dveře, okno, průchod) ve stěně. Rozměry v metrech.
struct Opening: Codable, Identifiable, Equatable {
    var id: UUID
    var edgeID: UUID
    var kind: OpeningKind
    /// Vzdálenost otvoru od rohu stěny (od bodu a, nebo od bodu b když `fromEnd`).
    var offset: Double
    var fromEnd: Bool
    var width: Double
    var height: Double?
    /// Výška parapetu (okna).
    var sill: Double?
    /// Dveře: 0–3 = kombinace strany závěsu a směru otevírání.
    var swing: Int
    /// Které hodnoty jsou skutečně změřené (ne výchozí odhad).
    var measured: Set<String>

    init(id: UUID = UUID(), edgeID: UUID, kind: OpeningKind, offset: Double, width: Double) {
        self.id = id
        self.edgeID = edgeID
        self.kind = kind
        self.offset = offset
        self.fromEnd = false
        self.width = width
        self.height = kind.defaultHeight
        self.sill = kind.defaultSill
        self.swing = 0
        self.measured = []
    }

    /// Začátek otvoru měřený od bodu a stěny, oříznutý do délky stěny.
    func startFromA(edgeLength len: Double) -> Double {
        let w = min(width, len)
        let s = fromEnd ? len - offset - w : offset
        return min(max(s, 0), max(len - w, 0))
    }
}

/// Údaje o místnosti zadané uživatelem. Místnost samotná vzniká z obrysu stěn;
/// údaje se k ní váží bodem `anchor` (leží uvnitř) a seznamem bodů obrysu.
struct RoomInfo: Codable, Identifiable, Equatable {
    var id: UUID
    var number: String
    var name: String
    /// Světlá výška (m).
    var height: Double?
    var anchor: Vec2
    var nodeIDs: [UUID]
}

/// Celý výkres jednoho projektu. Souřadnice jsou v metrech.
struct Plan: Codable, Equatable, Identifiable {
    var id: UUID
    var name: String
    var created: Date
    var modified: Date
    var nodes: [PlanNode]
    var edges: [PlanEdge]
    var openings: [Opening]
    var roomInfos: [RoomInfo]
    var note: String
    var formatVersion: Int

    init(id: UUID = UUID(), name: String) {
        self.id = id
        self.name = name
        self.created = Date()
        self.modified = Date()
        self.nodes = []
        self.edges = []
        self.openings = []
        self.roomInfos = []
        self.note = ""
        self.formatVersion = 2
    }

    enum CodingKeys: String, CodingKey {
        case id, name, created, modified, nodes, edges, openings, roomInfos, note, formatVersion
    }

    /// Načtení i starších souborů (bez otvorů a údajů o místnostech).
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(UUID.self, forKey: .id)
        name = try c.decode(String.self, forKey: .name)
        created = try c.decodeIfPresent(Date.self, forKey: .created) ?? Date()
        modified = try c.decodeIfPresent(Date.self, forKey: .modified) ?? Date()
        nodes = try c.decodeIfPresent([PlanNode].self, forKey: .nodes) ?? []
        edges = try c.decodeIfPresent([PlanEdge].self, forKey: .edges) ?? []
        openings = try c.decodeIfPresent([Opening].self, forKey: .openings) ?? []
        roomInfos = try c.decodeIfPresent([RoomInfo].self, forKey: .roomInfos) ?? []
        note = try c.decodeIfPresent(String.self, forKey: .note) ?? ""
        formatVersion = try c.decodeIfPresent(Int.self, forKey: .formatVersion) ?? 1
    }

    // MARK: - Dotazy

    func position(_ id: UUID) -> Vec2? {
        nodes.first(where: { $0.id == id })?.p
    }

    func positions() -> [UUID: Vec2] {
        var d: [UUID: Vec2] = [:]
        d.reserveCapacity(nodes.count)
        for n in nodes { d[n.id] = n.p }
        return d
    }

    func edge(_ id: UUID) -> PlanEdge? {
        edges.first(where: { $0.id == id })
    }

    func edgeIndex(_ id: UUID) -> Int? {
        edges.firstIndex(where: { $0.id == id })
    }

    func edges(touching node: UUID) -> [PlanEdge] {
        edges.filter { $0.touches(node) }
    }

    func length(of e: PlanEdge) -> Double {
        guard let a = position(e.a), let b = position(e.b) else { return 0 }
        return a.distance(to: b)
    }

    func hasEdge(between a: UUID, _ b: UUID) -> Bool {
        edges.contains { ($0.a == a && $0.b == b) || ($0.a == b && $0.b == a) }
    }

    var walls: [PlanEdge] { edges.filter { $0.kind == .wall } }
    var measuredCount: Int { edges.filter { $0.measured != nil }.count }

    var bounds: (min: Vec2, max: Vec2)? {
        guard let first = nodes.first else { return nil }
        var lo = first.p, hi = first.p
        for n in nodes {
            lo = Vec2(min(lo.x, n.p.x), min(lo.y, n.p.y))
            hi = Vec2(max(hi.x, n.p.x), max(hi.y, n.p.y))
        }
        return (lo, hi)
    }

    func nearestNode(to p: Vec2, within r: Double, excluding: Set<UUID> = []) -> UUID? {
        var best: (UUID, Double)?
        for n in nodes where !excluding.contains(n.id) {
            let d = n.p.distance(to: p)
            if d <= r, d < (best?.1 ?? .infinity) { best = (n.id, d) }
        }
        return best?.0
    }

    func nearestEdge(to p: Vec2, within r: Double, excludingNode: UUID? = nil) -> (id: UUID, t: Double, distance: Double)? {
        let pos = positions()
        var best: (UUID, Double, Double)?
        for e in edges {
            if let ex = excludingNode, e.touches(ex) { continue }
            guard let a = pos[e.a], let b = pos[e.b] else { continue }
            let (d, t) = Geometry.distanceToSegment(p, a, b)
            if d <= r, d < (best?.2 ?? .infinity) { best = (e.id, t, d) }
        }
        return best.map { (id: $0.0, t: $0.1, distance: $0.2) }
    }

    // MARK: - Úpravy

    mutating func setPosition(_ id: UUID, _ p: Vec2) {
        if let i = nodes.firstIndex(where: { $0.id == id }) { nodes[i].p = p }
    }

    @discardableResult
    mutating func addNode(at p: Vec2) -> UUID {
        let n = PlanNode(id: UUID(), p: p)
        nodes.append(n)
        return n.id
    }

    /// Rozdělí čáru v parametru t (0…1) novým bodem a vrátí jeho id.
    /// Obě poloviny si ponechají druh a zámek směru; naměřená délka se ruší.
    @discardableResult
    mutating func splitEdge(_ id: UUID, at t: Double) -> UUID? {
        guard let i = edgeIndex(id) else { return nil }
        let e = edges[i]
        guard let a = position(e.a), let b = position(e.b) else { return nil }
        let p = a + (b - a) * t
        let n = addNode(at: p)
        let e1 = PlanEdge(a: e.a, b: n, kind: e.kind, lockAngle: e.lockAngle)
        let e2 = PlanEdge(a: n, b: e.b, kind: e.kind, lockAngle: e.lockAngle)
        edges.remove(at: i)
        edges.insert(contentsOf: [e1, e2], at: i)
        // Otvory přejdou na tu polovinu, ve které leží jejich střed.
        let len = a.distance(to: b)
        let split = len * t
        for k in openings.indices where openings[k].edgeID == e.id {
            let start = openings[k].startFromA(edgeLength: len)
            let center = start + openings[k].width / 2
            openings[k].fromEnd = false
            if center < split {
                openings[k].edgeID = e1.id
                openings[k].offset = start
            } else {
                openings[k].edgeID = e2.id
                openings[k].offset = start - split
            }
        }
        return n
    }

    struct AddResult {
        var nodeIDs: [UUID] = []
        /// Body, které vznikly nově (nejsou přichycené ke stávajícím).
        var newNodeIDs: Set<UUID> = []
        var edgeIDs: [UUID] = []
    }

    /// Přidá lomenou čáru. Body blízko stávajících bodů se k nim přichytí,
    /// konce blízko stávající čáry ji rozdělí a napojí se na ni.
    /// - Parameter locks: zámek směru pro každý úsek (počet úseků = body-1, u uzavřené = body).
    mutating func addPolyline(_ pts: [Vec2], locks: [Double?], closed: Bool, kind: EdgeKind, snapRadius: Double) -> AddResult {
        var result = AddResult()
        guard pts.count >= 2 else { return result }
        for (i, p) in pts.enumerated() {
            let isEnd = !closed && (i == 0 || i == pts.count - 1)
            if let n = nearestNode(to: p, within: snapRadius), result.nodeIDs.last != n {
                result.nodeIDs.append(n)
                continue
            }
            if isEnd, let hit = nearestEdge(to: p, within: snapRadius) {
                guard let e = edge(hit.id) else { continue }
                let len = length(of: e)
                let along = hit.t * len
                // Jen když je bod opravdu „uvnitř“ čáry (ne u jejího konce).
                if along > snapRadius * 0.5, len - along > snapRadius * 0.5, let n = splitEdge(hit.id, at: hit.t) {
                    result.nodeIDs.append(n)
                    continue
                }
            }
            let n = addNode(at: p)
            result.nodeIDs.append(n)
            result.newNodeIDs.insert(n)
        }
        let ids = result.nodeIDs
        let segCount = closed ? ids.count : ids.count - 1
        for s in 0..<segCount {
            let a = ids[s]
            let b = ids[(s + 1) % ids.count]
            if a == b || hasEdge(between: a, b) { continue }
            let lock = s < locks.count ? locks[s] : nil
            let e = PlanEdge(a: a, b: b, kind: kind, lockAngle: lock)
            edges.append(e)
            result.edgeIDs.append(e.id)
        }
        removeOrphanNodes()
        result.newNodeIDs = result.newNodeIDs.filter { id in nodes.contains { $0.id == id } }
        return result
    }

    mutating func deleteEdge(_ id: UUID) {
        edges.removeAll { $0.id == id }
        removeOrphanNodes()
    }

    /// Odstraní body bez čar a otvory, jejichž stěna zmizela.
    mutating func removeOrphanNodes() {
        var used = Set<UUID>()
        var edgeIDs = Set<UUID>()
        for e in edges {
            used.insert(e.a)
            used.insert(e.b)
            edgeIDs.insert(e.id)
        }
        nodes.removeAll { !used.contains($0.id) }
        openings.removeAll { !edgeIDs.contains($0.edgeID) }
    }

    func opening(_ id: UUID) -> Opening? {
        openings.first(where: { $0.id == id })
    }

    func openingIndex(_ id: UUID) -> Int? {
        openings.firstIndex(where: { $0.id == id })
    }

    func roomInfo(_ id: UUID) -> RoomInfo? {
        roomInfos.first(where: { $0.id == id })
    }

    func roomInfoIndex(_ id: UUID) -> Int? {
        roomInfos.firstIndex(where: { $0.id == id })
    }

    /// Sloučí bod `from` do bodu `into` (např. po přetažení bodu na jiný).
    mutating func mergeNode(_ from: UUID, into: UUID) {
        guard from != into else { return }
        for i in edges.indices {
            if edges[i].a == from { edges[i].a = into }
            if edges[i].b == from { edges[i].b = into }
        }
        edges.removeAll { $0.a == $0.b }
        // Odstranění zdvojených čar (ponechá tu s naměřenou délkou).
        var seen: [String: Int] = [:]
        var keep: [PlanEdge] = []
        for e in edges {
            let key = e.a.uuidString < e.b.uuidString ? e.a.uuidString + e.b.uuidString : e.b.uuidString + e.a.uuidString
            if let k = seen[key] {
                if keep[k].measured == nil, e.measured != nil { keep[k] = e }
            } else {
                seen[key] = keep.count
                keep.append(e)
            }
        }
        edges = keep
        nodes.removeAll { $0.id == from }
        removeOrphanNodes()
    }

    /// Rovnoměrně zvětší/zmenší celý výkres kolem bodu `c`.
    mutating func scale(by f: Double, about c: Vec2) {
        for i in nodes.indices {
            nodes[i].p = c + (nodes[i].p - c) * f
        }
        for i in roomInfos.indices {
            roomInfos[i].anchor = c + (roomInfos[i].anchor - c) * f
        }
    }
}

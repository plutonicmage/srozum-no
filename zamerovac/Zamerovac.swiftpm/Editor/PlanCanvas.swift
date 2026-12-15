import SwiftUI
import UIKit
import Combine

/// SwiftUI obal kreslicí plochy.
struct PlanCanvas: UIViewRepresentable {
    @ObservedObject var model: EditorModel

    func makeUIView(context: Context) -> PlanCanvasView {
        PlanCanvasView(model: model)
    }

    func updateUIView(_ view: PlanCanvasView, context: Context) {
        view.setNeedsDisplay()
    }
}

/// Kreslicí plocha (UIKit kvůli přesnému rozlišení Apple Pencil a prstů).
///
/// - Apple Pencil: kreslí tahy (ťuknutí = výběr čáry).
/// - Jeden prst: posun výkresu, ťuknutí = výběr, tažení bodu = přesun bodu.
/// - Dva prsty: posun a zoom.
/// - V režimu „Kreslit prstem“ kreslí jeden prst stejně jako tužka.
final class PlanCanvasView: UIView, UIGestureRecognizerDelegate {
    private let model: EditorModel
    private let inkLayer = CAShapeLayer()
    private var cancellables = Set<AnyCancellable>()

    // Kreslený tah
    private var strokeTouch: UITouch?
    private var strokePoints: [CGPoint] = []

    // Jeden prst (posun / přesun bodu / ťuknutí)
    private var fingerTouch: UITouch?
    private var fingerStart: CGPoint = .zero
    private var fingerLast: CGPoint = .zero
    private var fingerMoved = false
    private var draggedNode: UUID?

    private var lastSize: CGSize = .zero

    init(model: EditorModel) {
        self.model = model
        super.init(frame: .zero)
        backgroundColor = .systemBackground
        isMultipleTouchEnabled = true
        contentMode = .redraw

        inkLayer.strokeColor = UIColor.systemBlue.cgColor
        inkLayer.fillColor = nil
        inkLayer.lineWidth = 2.5
        inkLayer.lineCap = .round
        inkLayer.lineJoin = .round
        layer.addSublayer(inkLayer)

        let direct = [NSNumber(value: UITouch.TouchType.direct.rawValue)]
        let pinch = UIPinchGestureRecognizer(target: self, action: #selector(handlePinch(_:)))
        pinch.allowedTouchTypes = direct
        pinch.delegate = self
        addGestureRecognizer(pinch)

        let pan = UIPanGestureRecognizer(target: self, action: #selector(handlePan(_:)))
        pan.minimumNumberOfTouches = 2
        pan.maximumNumberOfTouches = 2
        pan.allowedTouchTypes = direct
        pan.delegate = self
        addGestureRecognizer(pan)

        model.objectWillChange
            .sink { [weak self] _ in self?.setNeedsDisplay() }
            .store(in: &cancellables)
        model.viewportChanged
            .sink { [weak self] _ in self?.setNeedsDisplay() }
            .store(in: &cancellables)
        model.settings.objectWillChange
            .sink { [weak self] _ in self?.setNeedsDisplay() }
            .store(in: &cancellables)
    }

    required init?(coder: NSCoder) {
        fatalError("init(coder:) není podporován")
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        inkLayer.frame = bounds
        if !model.viewportInitialized, bounds.width > 10 {
            model.zoomToFit(size: bounds.size)
        } else if lastSize != .zero, lastSize != bounds.size {
            // Otočení iPadu: zachovat střed pohledu.
            model.viewport.offset.x += (bounds.width - lastSize.width) / 2
            model.viewport.offset.y += (bounds.height - lastSize.height) / 2
        }
        lastSize = bounds.size
        setNeedsDisplay()
    }

    override func draw(_ rect: CGRect) {
        guard let ctx = UIGraphicsGetCurrentContext() else { return }
        var options = PlanRenderer.Options()
        options.showGrid = model.settings.showGrid
        options.selectedEdge = model.selectedEdge
        let renderer = PlanRenderer(plan: model.plan, analysis: model.analysis, unit: model.settings.unit)
        renderer.draw(in: ctx, bounds: bounds, viewport: model.viewport, options: options)
    }

    // MARK: - Dotyky

    private func isDrawingTouch(_ t: UITouch) -> Bool {
        t.type == .pencil || (model.settings.fingerDraws && t.type == .direct)
    }

    override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent?) {
        for t in touches {
            let p = t.location(in: self)
            if isDrawingTouch(t) {
                guard strokeTouch == nil else { continue }
                if t.type == .pencil { cancelFingerAction() }
                strokeTouch = t
                strokePoints = [p]
                updateInk()
            } else if t.type == .direct {
                // Během kreslení tužkou ignorovat dlaň.
                guard strokeTouch == nil, fingerTouch == nil else { continue }
                fingerTouch = t
                fingerStart = p
                fingerLast = p
                fingerMoved = false
                draggedNode = model.hitNode(at: p)
                if let n = draggedNode { model.beginDrag(node: n) }
            }
        }
    }

    override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent?) {
        for t in touches {
            if t === strokeTouch {
                let samples = event?.coalescedTouches(for: t) ?? [t]
                for s in samples { strokePoints.append(s.location(in: self)) }
                updateInk()
            } else if t === fingerTouch {
                let p = t.location(in: self)
                if !fingerMoved, hypot(p.x - fingerStart.x, p.y - fingerStart.y) > 6 { fingerMoved = true }
                guard fingerMoved else { continue }
                if let n = draggedNode {
                    model.drag(node: n, to: p)
                } else {
                    model.viewport.offset.x += p.x - fingerLast.x
                    model.viewport.offset.y += p.y - fingerLast.y
                    setNeedsDisplay()
                }
                fingerLast = p
            }
        }
    }

    override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent?) {
        for t in touches {
            if t === strokeTouch {
                let pts = strokePoints
                strokeTouch = nil
                strokePoints = []
                updateInk()
                model.handleStroke(pts)
            } else if t === fingerTouch {
                let p = t.location(in: self)
                if let n = draggedNode {
                    if fingerMoved { model.endDrag(node: n) } else { model.cancelDrag(); model.handleTap(at: p) }
                } else if !fingerMoved {
                    model.handleTap(at: p)
                }
                fingerTouch = nil
                draggedNode = nil
            }
        }
    }

    override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent?) {
        for t in touches {
            if t === strokeTouch {
                strokeTouch = nil
                strokePoints = []
                updateInk()
            } else if t === fingerTouch {
                cancelFingerAction()
            }
        }
    }

    private func cancelFingerAction() {
        if draggedNode != nil { model.cancelDrag() }
        fingerTouch = nil
        draggedNode = nil
    }

    private func updateInk() {
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        if strokePoints.count > 1 {
            let path = UIBezierPath()
            path.move(to: strokePoints[0])
            for p in strokePoints.dropFirst() { path.addLine(to: p) }
            inkLayer.path = path.cgPath
            inkLayer.strokeColor = (model.tool == .eraser ? UIColor.systemRed : UIColor.systemBlue).cgColor
            inkLayer.lineWidth = model.tool == .eraser ? 10 : 2.5
            inkLayer.opacity = model.tool == .eraser ? 0.4 : 1
        } else {
            inkLayer.path = nil
        }
        CATransaction.commit()
    }

    // MARK: - Gesta dvěma prsty

    func gestureRecognizer(_ g: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool {
        true
    }

    @objc private func handlePinch(_ g: UIPinchGestureRecognizer) {
        guard g.state == .began || g.state == .changed, g.numberOfTouches >= 2 else { return }
        let loc = g.location(in: self)
        let world = model.viewport.world(loc)
        let newScale = min(max(model.viewport.scale * Double(g.scale), 2), 20_000)
        g.scale = 1
        model.viewport.scale = newScale
        model.viewport.offset = CGPoint(x: loc.x - CGFloat(world.x * newScale), y: loc.y - CGFloat(world.y * newScale))
        setNeedsDisplay()
    }

    @objc private func handlePan(_ g: UIPanGestureRecognizer) {
        guard g.state == .began || g.state == .changed else { return }
        let t = g.translation(in: self)
        model.viewport.offset.x += t.x
        model.viewport.offset.y += t.y
        g.setTranslation(.zero, in: self)
        setNeedsDisplay()
    }
}

import UIKit

/// Kreslení výkresu do CGContextu – sdílené pro obrazovku i PDF.
struct PlanRenderer {
    struct Options {
        var showGrid = true
        var showNodes = true
        var showScaleBar = true
        var selectedEdge: UUID?
        var forPrint = false
        var fontSize: CGFloat = 13
        var wallWidth: CGFloat = 3
        var auxWidth: CGFloat = 1.5
        var labelBackground: UIColor? = UIColor.systemBackground.withAlphaComponent(0.85)

        static func print() -> Options {
            var o = Options()
            o.showGrid = false
            o.showNodes = false
            o.showScaleBar = false
            o.forPrint = true
            o.fontSize = 7
            o.wallWidth = 1.4
            o.auxWidth = 0.5
            o.labelBackground = UIColor.white.withAlphaComponent(0.9)
            return o
        }
    }

    let plan: Plan
    let analysis: PlanAnalysis
    let unit: LengthUnit

    func draw(in ctx: CGContext, bounds: CGRect, viewport: Viewport, options o: Options) {
        let ink: UIColor = o.forPrint ? .black : .label
        let secondary: UIColor = o.forPrint ? .darkGray : .secondaryLabel

        if o.showGrid { drawGrid(ctx, bounds: bounds, viewport: viewport) }

        // Místnosti
        for room in analysis.rooms {
            let path = UIBezierPath()
            for (i, p) in room.polygon.enumerated() {
                let s = viewport.screen(p)
                if i == 0 { path.move(to: s) } else { path.addLine(to: s) }
            }
            path.close()
            (o.forPrint ? UIColor(white: 0.94, alpha: 1) : UIColor.systemBlue.withAlphaComponent(0.07)).setFill()
            path.fill()
        }

        let pos = analysis.positions

        // Zvýraznění vybrané čáry
        if let sel = o.selectedEdge, let e = plan.edge(sel), let a = pos[e.a], let b = pos[e.b] {
            ctx.saveGState()
            ctx.setStrokeColor(UIColor.systemOrange.withAlphaComponent(0.45).cgColor)
            ctx.setLineWidth(o.wallWidth + 12)
            ctx.setLineCap(.round)
            ctx.move(to: viewport.screen(a))
            ctx.addLine(to: viewport.screen(b))
            ctx.strokePath()
            ctx.restoreGState()
        }

        // Čáry
        for e in plan.edges {
            guard let a = pos[e.a], let b = pos[e.b] else { continue }
            ctx.saveGState()
            if e.kind == .wall {
                ctx.setStrokeColor(ink.cgColor)
                ctx.setLineWidth(o.wallWidth)
                ctx.setLineCap(.round)
            } else {
                ctx.setStrokeColor((o.forPrint ? UIColor.gray : UIColor.systemTeal).cgColor)
                ctx.setLineWidth(o.auxWidth)
                ctx.setLineDash(phase: 0, lengths: o.forPrint ? [3, 2] : [8, 5])
            }
            ctx.move(to: viewport.screen(a))
            ctx.addLine(to: viewport.screen(b))
            ctx.strokePath()
            ctx.restoreGState()
        }

        // Body
        if o.showNodes {
            ctx.setFillColor(UIColor.systemGray.cgColor)
            for n in plan.nodes {
                let s = viewport.screen(n.p)
                ctx.fillEllipse(in: CGRect(x: s.x - 3.5, y: s.y - 3.5, width: 7, height: 7))
            }
        }

        // Popisky délek
        let font = UIFont.monospacedDigitSystemFont(ofSize: o.fontSize, weight: .semibold)
        let fontLight = UIFont.monospacedDigitSystemFont(ofSize: o.fontSize, weight: .regular)
        for e in plan.edges {
            guard let a = pos[e.a], let b = pos[e.b] else { continue }
            let sa = viewport.screen(a), sb = viewport.screen(b)
            let screenLen = hypot(sb.x - sa.x, sb.y - sa.y)
            if screenLen < 26 && e.id != o.selectedEdge { continue }
            var angle = atan2(sb.y - sa.y, sb.x - sa.x)
            if angle > .pi / 2 { angle -= .pi }
            if angle <= -.pi / 2 { angle += .pi }
            let normal = CGPoint(x: -sin(angle), y: cos(angle))
            let offset = o.fontSize * 0.95 + o.wallWidth / 2
            let mid = CGPoint(x: (sa.x + sb.x) / 2 - normal.x * offset, y: (sa.y + sb.y) / 2 - normal.y * offset)

            let text: String
            let color: UIColor
            let f: UIFont
            if let m = e.measured {
                text = Units.format(m, unit: unit, withUnit: false)
                f = font
                if analysis.conflicts[e.id] != nil {
                    color = .systemRed
                } else {
                    color = e.kind == .wall ? ink : (o.forPrint ? .darkGray : .systemTeal)
                }
            } else {
                let l = analysis.lengths[e.id] ?? 0
                text = "≈" + Units.format(l, unit: unit, withUnit: false)
                f = fontLight
                color = secondary
            }
            drawText(text, at: mid, angle: angle, font: f, color: color, background: o.labelBackground)
        }

        // Plochy místností
        let areaFont = UIFont.systemFont(ofSize: o.fontSize + (o.forPrint ? 1 : 2), weight: .bold)
        for room in analysis.rooms {
            let s = viewport.screen(room.centroid)
            drawText(Units.formatArea(room.area), at: s, angle: 0, font: areaFont,
                     color: o.forPrint ? .black : .systemBlue, background: nil)
        }

        if o.showScaleBar { drawScaleBar(ctx, bounds: bounds, viewport: viewport) }
    }

    // MARK: - Pomocné kreslení

    func drawText(_ text: String, at center: CGPoint, angle: CGFloat, font: UIFont, color: UIColor, background: UIColor?) {
        let attrs: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: color]
        let str = NSAttributedString(string: text, attributes: attrs)
        let size = str.size()
        guard let ctx = UIGraphicsGetCurrentContext() else { return }
        ctx.saveGState()
        ctx.translateBy(x: center.x, y: center.y)
        ctx.rotate(by: angle)
        if let background {
            background.setFill()
            let r = CGRect(x: -size.width / 2 - 3, y: -size.height / 2 - 1, width: size.width + 6, height: size.height + 2)
            UIBezierPath(roundedRect: r, cornerRadius: 4).fill()
        }
        str.draw(at: CGPoint(x: -size.width / 2, y: -size.height / 2))
        ctx.restoreGState()
    }

    private func drawGrid(_ ctx: CGContext, bounds: CGRect, viewport: Viewport) {
        let steps: [Double] = [0.1, 0.5, 1, 5, 10, 50]
        guard let minor = steps.first(where: { $0 * viewport.scale >= 14 }) else { return }
        let major = minor < 1 ? 1.0 : minor * 5
        let tl = viewport.world(CGPoint(x: bounds.minX, y: bounds.minY))
        let br = viewport.world(CGPoint(x: bounds.maxX, y: bounds.maxY))

        func lines(step: Double, color: UIColor, width: CGFloat) {
            let x0 = (tl.x / step).rounded(.down), x1 = (br.x / step).rounded(.up)
            let y0 = (tl.y / step).rounded(.down), y1 = (br.y / step).rounded(.up)
            guard (x1 - x0) + (y1 - y0) < 600 else { return }
            ctx.saveGState()
            ctx.setStrokeColor(color.cgColor)
            ctx.setLineWidth(width)
            var i = x0
            while i <= x1 {
                let sx = viewport.screen(Vec2(i * step, 0)).x
                ctx.move(to: CGPoint(x: sx, y: bounds.minY))
                ctx.addLine(to: CGPoint(x: sx, y: bounds.maxY))
                i += 1
            }
            var j = y0
            while j <= y1 {
                let sy = viewport.screen(Vec2(0, j * step)).y
                ctx.move(to: CGPoint(x: bounds.minX, y: sy))
                ctx.addLine(to: CGPoint(x: bounds.maxX, y: sy))
                j += 1
            }
            ctx.strokePath()
            ctx.restoreGState()
        }
        lines(step: minor, color: UIColor.systemGray5, width: 0.5)
        lines(step: major, color: UIColor.systemGray4, width: 1)
    }

    private func drawScaleBar(_ ctx: CGContext, bounds: CGRect, viewport: Viewport) {
        let candidates: [Double] = [0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100]
        let length = candidates.first(where: { $0 * viewport.scale >= 70 }) ?? 100
        let px = CGFloat(length * viewport.scale)
        let x0 = bounds.minX + 20
        let y0 = bounds.maxY - 28
        ctx.saveGState()
        ctx.setStrokeColor(UIColor.label.cgColor)
        ctx.setLineWidth(2)
        ctx.move(to: CGPoint(x: x0, y: y0 - 5))
        ctx.addLine(to: CGPoint(x: x0, y: y0))
        ctx.addLine(to: CGPoint(x: x0 + px, y: y0))
        ctx.addLine(to: CGPoint(x: x0 + px, y: y0 - 5))
        ctx.strokePath()
        ctx.restoreGState()
        let label = length >= 1 ? "\(Units.number(length, decimals: 0)) m" : "\(Units.number(length * 100, decimals: 0)) cm"
        drawText(label, at: CGPoint(x: x0 + px / 2, y: y0 - 12), angle: 0,
                 font: .systemFont(ofSize: 12, weight: .medium), color: .label, background: nil)
    }
}

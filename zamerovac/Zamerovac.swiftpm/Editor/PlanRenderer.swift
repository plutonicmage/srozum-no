import UIKit

/// Kreslení výkresu do CGContextu – sdílené pro obrazovku i PDF.
struct PlanRenderer {
    struct Options {
        var showGrid = true
        var showNodes = true
        var showScaleBar = true
        var selection: Selection?
        var forPrint = false
        var fontSize: CGFloat = 13
        var wallWidth: CGFloat = 3
        var auxWidth: CGFloat = 1.5
        var labelBackground: UIColor? = UIColor.systemBackground.withAlphaComponent(0.85)
        var gapColor: UIColor = .systemBackground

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
            o.gapColor = .white
            return o
        }

        var selectedEdge: UUID? {
            if case .edge(let id) = selection { return id }
            return nil
        }

        var selectedOpening: UUID? {
            if case .opening(let id) = selection { return id }
            return nil
        }

        var selectedRoom: UUID? {
            if case .room(let id) = selection { return id }
            return nil
        }
    }

    let plan: Plan
    let analysis: PlanAnalysis
    let unit: LengthUnit

    func draw(in ctx: CGContext, bounds: CGRect, viewport: Viewport, options o: Options) {
        let ink: UIColor = o.forPrint ? .black : .label
        let secondary: UIColor = o.forPrint ? .darkGray : .secondaryLabel
        let accent = UIColor.systemOrange

        if o.showGrid { drawGrid(ctx, bounds: bounds, viewport: viewport) }

        // Místnosti
        for room in analysis.rooms {
            let path = UIBezierPath()
            for (i, p) in room.polygon.enumerated() {
                let s = viewport.screen(p)
                if i == 0 { path.move(to: s) } else { path.addLine(to: s) }
            }
            path.close()
            let selected = room.info != nil && room.info?.id == o.selectedRoom
            let fill: UIColor
            if o.forPrint {
                fill = UIColor(white: 0.94, alpha: 1)
            } else {
                fill = selected ? accent.withAlphaComponent(0.16) : UIColor.systemBlue.withAlphaComponent(0.07)
            }
            fill.setFill()
            path.fill()
        }

        let pos = analysis.positions

        // Zvýraznění vybrané čáry
        if let sel = o.selectedEdge, let e = plan.edge(sel), let a = pos[e.a], let b = pos[e.b] {
            strokeLine(ctx, viewport.screen(a), viewport.screen(b), color: accent.withAlphaComponent(0.45), width: o.wallWidth + 12, cap: .round)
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

        // Otvory
        let thin: CGFloat = o.forPrint ? 0.5 : 1.2
        for op in plan.openings {
            guard let g = analysis.openings[op.id] else { continue }
            let s1 = viewport.screen(g.p1), s2 = viewport.screen(g.p2)
            strokeLine(ctx, s1, s2, color: o.gapColor, width: o.wallWidth + 2, cap: .butt)
            if op.id == o.selectedOpening {
                strokeLine(ctx, s1, s2, color: accent.withAlphaComponent(0.5), width: o.wallWidth + 12, cap: .round)
            }
            let len = hypot(s2.x - s1.x, s2.y - s1.y)
            guard len > 0.5 else { continue }
            let n = CGPoint(x: -(s2.y - s1.y) / len, y: (s2.x - s1.x) / len)
            let j = max(o.wallWidth * 1.6, o.forPrint ? 2.5 : 6)
            func off(_ p: CGPoint, _ k: CGFloat) -> CGPoint { CGPoint(x: p.x + n.x * k, y: p.y + n.y * k) }
            strokeLine(ctx, off(s1, -j), off(s1, j), color: ink, width: thin * 1.3, cap: .butt)
            strokeLine(ctx, off(s2, -j), off(s2, j), color: ink, width: thin * 1.3, cap: .butt)
            switch op.kind {
            case .window:
                strokeLine(ctx, off(s1, j), off(s2, j), color: ink, width: thin, cap: .butt)
                strokeLine(ctx, off(s1, -j), off(s2, -j), color: ink, width: thin, cap: .butt)
                strokeLine(ctx, s1, s2, color: ink, width: thin, cap: .butt)
            case .door:
                let d = g.door(swing: op.swing)
                let h = viewport.screen(d.hinge), c = viewport.screen(d.closedEnd), e = viewport.screen(d.openEnd)
                strokeLine(ctx, h, e, color: ink, width: thin * 1.3, cap: .butt)
                let r = hypot(e.x - h.x, e.y - h.y)
                let a1 = atan2(c.y - h.y, c.x - h.x)
                var delta = atan2(e.y - h.y, e.x - h.x) - a1
                while delta > .pi { delta -= 2 * .pi }
                while delta < -.pi { delta += 2 * .pi }
                ctx.saveGState()
                ctx.setStrokeColor(ink.cgColor)
                ctx.setLineWidth(thin * 0.8)
                for k in 0...20 {
                    let t = a1 + delta * CGFloat(k) / 20
                    let p = CGPoint(x: h.x + cos(t) * r, y: h.y + sin(t) * r)
                    if k == 0 { ctx.move(to: p) } else { ctx.addLine(to: p) }
                }
                ctx.strokePath()
                ctx.restoreGState()
            case .passage:
                break
            }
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
        let labelGap = o.fontSize * 0.95 + o.wallWidth / 2
        for e in plan.edges {
            guard let a = pos[e.a], let b = pos[e.b] else { continue }
            let sa = viewport.screen(a), sb = viewport.screen(b)
            if hypot(sb.x - sa.x, sb.y - sa.y) < 26 && e.id != o.selectedEdge { continue }
            let place = labelPlacement(sa, sb)
            let mid = CGPoint(x: (sa.x + sb.x) / 2 - place.normal.x * labelGap, y: (sa.y + sb.y) / 2 - place.normal.y * labelGap)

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
            drawText(text, at: mid, angle: place.angle, font: f, color: color, background: o.labelBackground)
        }

        // Popisky otvorů (na druhé straně stěny než délka)
        let smallFont = UIFont.monospacedDigitSystemFont(ofSize: o.fontSize * 0.85, weight: .regular)
        for op in plan.openings {
            guard let g = analysis.openings[op.id] else { continue }
            let s1 = viewport.screen(g.p1), s2 = viewport.screen(g.p2)
            if hypot(s2.x - s1.x, s2.y - s1.y) < 14 && op.id != o.selectedOpening { continue }
            let place = labelPlacement(s1, s2)
            let mid = CGPoint(x: (s1.x + s2.x) / 2 + place.normal.x * labelGap, y: (s1.y + s2.y) / 2 + place.normal.y * labelGap)
            let measured = op.measured.contains(OpeningField.width.rawValue)
            var text = (measured ? "" : "≈") + Units.format(op.width, unit: unit, withUnit: false)
            if let h = op.height { text += "/" + Units.format(h, unit: unit, withUnit: false) }
            drawText(text, at: mid, angle: place.angle, font: smallFont, color: measured ? ink : secondary, background: o.labelBackground)

            // Vybraný otvor: kóta odsazení od rohu
            if op.id == o.selectedOpening, let e = plan.edge(op.edgeID), let a = pos[e.a], let b = pos[e.b] {
                let corner = viewport.screen(op.fromEnd ? b : a)
                let jamb = op.fromEnd ? s2 : s1
                let len = hypot(s2.x - s1.x, s2.y - s1.y)
                guard len > 0.5 else { continue }
                let n = CGPoint(x: -(s2.y - s1.y) / len, y: (s2.x - s1.x) / len)
                let k: CGFloat = o.wallWidth + 10
                let c1 = CGPoint(x: corner.x + n.x * k, y: corner.y + n.y * k)
                let c2 = CGPoint(x: jamb.x + n.x * k, y: jamb.y + n.y * k)
                strokeLine(ctx, c1, c2, color: accent, width: 1.5, cap: .round)
                let dimPlace = labelPlacement(c1, c2)
                let dm = CGPoint(x: (c1.x + c2.x) / 2 + dimPlace.normal.x * 10, y: (c1.y + c2.y) / 2 + dimPlace.normal.y * 10)
                drawText(Units.format(op.offset, unit: unit, withUnit: false), at: dm, angle: dimPlace.angle,
                         font: smallFont, color: accent, background: o.labelBackground)
            }
        }

        // Místnosti: číslo a název, plocha, světlá výška
        let titleFont = UIFont.systemFont(ofSize: o.fontSize + (o.forPrint ? 0.5 : 1), weight: .bold)
        let areaFont = UIFont.systemFont(ofSize: o.fontSize + (o.forPrint ? 0.5 : 1), weight: .semibold)
        let noteFont = UIFont.systemFont(ofSize: o.fontSize * 0.9, weight: .regular)
        let roomColor: UIColor = o.forPrint ? .black : .systemBlue
        for room in analysis.rooms {
            var lines: [(String, UIFont)] = []
            if !room.title.isEmpty { lines.append((room.title, titleFont)) }
            lines.append((Units.formatArea(room.area), areaFont))
            if let h = room.info?.height { lines.append(("sv. v. " + Units.format(h, unit: .m, withUnit: false), noteFont)) }
            let c = viewport.screen(room.centroid)
            let step = o.fontSize * 1.35
            for (i, line) in lines.enumerated() {
                let y = c.y + (CGFloat(i) - CGFloat(lines.count - 1) / 2) * step
                drawText(line.0, at: CGPoint(x: c.x, y: y), angle: 0, font: line.1, color: roomColor, background: nil)
            }
        }

        if o.showScaleBar { drawScaleBar(ctx, bounds: bounds, viewport: viewport) }
    }

    // MARK: - Pomocné kreslení

    /// Úhel textu podél čáry (vždy čitelný zleva doprava) a normála „nad“ textem.
    func labelPlacement(_ sa: CGPoint, _ sb: CGPoint) -> (angle: CGFloat, normal: CGPoint) {
        var angle = atan2(sb.y - sa.y, sb.x - sa.x)
        if angle > .pi / 2 { angle -= .pi }
        if angle <= -.pi / 2 { angle += .pi }
        return (angle, CGPoint(x: -sin(angle), y: cos(angle)))
    }

    private func strokeLine(_ ctx: CGContext, _ a: CGPoint, _ b: CGPoint, color: UIColor, width: CGFloat, cap: CGLineCap) {
        ctx.saveGState()
        ctx.setStrokeColor(color.cgColor)
        ctx.setLineWidth(width)
        ctx.setLineCap(cap)
        ctx.move(to: a)
        ctx.addLine(to: b)
        ctx.strokePath()
        ctx.restoreGState()
    }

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

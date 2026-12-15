import Foundation

/// Export do DXF (AutoCAD R12, ASCII) – otevře ho AutoCAD, ProgeCAD, BricsCAD,
/// ArchiCAD, LibreCAD, DraftSight… Souřadnice jsou v milimetrech, osa y nahoru.
///
/// Hladiny: STENY, POMOCNE, OTVORY, KOTY (délky čar a rozměry otvorů), MISTNOSTI.
struct DXFExporter {
    /// Násobek metrů → jednotky výkresu (1000 = mm).
    var unitScale: Double = 1000
    /// Výška textu ve výkresových jednotkách (mm).
    var textHeight: Double = 100
    /// Jednotka, ve které se píší délky do kót.
    var labelUnit: LengthUnit = .mm
    /// Polovina „tloušťky“ symbolu okna a ostění (m).
    var symbolHalfWidth: Double = 0.06

    func export(plan: Plan) -> String {
        let analysis = PlanAnalysis(plan: plan)
        var out: [String] = []

        func pair(_ code: Int, _ value: String) {
            out.append(String(code))
            out.append(value)
        }
        func num(_ v: Double) -> String { String(format: "%.4f", v) }
        func w(_ p: Vec2) -> (Double, Double) { (p.x * unitScale, -p.y * unitScale) }
        func line(_ a: Vec2, _ b: Vec2, layer: String) {
            let (x1, y1) = w(a), (x2, y2) = w(b)
            pair(0, "LINE"); pair(8, layer)
            pair(10, num(x1)); pair(20, num(y1)); pair(30, "0.0")
            pair(11, num(x2)); pair(21, num(y2)); pair(31, "0.0")
        }
        func text(_ s: String, at p: Vec2, height: Double, angle: Double, layer: String) {
            let (x, y) = w(p)
            pair(0, "TEXT"); pair(8, layer)
            pair(10, num(x)); pair(20, num(y)); pair(30, "0.0")
            pair(40, num(height)); pair(1, s); pair(50, num(angle))
            pair(72, "1")
            pair(11, num(x)); pair(21, num(y)); pair(31, "0.0")
        }
        /// Úhel textu podél čáry (ve stupních, DXF orientace) a normála „nad“ textem (ve světě).
        func textAngle(_ a: Vec2, _ b: Vec2) -> (deg: Double, up: Vec2) {
            let (x1, y1) = w(a), (x2, y2) = w(b)
            var angle = atan2(y2 - y1, x2 - x1) * 180 / .pi
            if angle > 90 { angle -= 180 }
            if angle <= -90 { angle += 180 }
            let rad = angle * .pi / 180
            // Normála nahoru v DXF (−sin, cos) → ve světě s osou y dolů (−sin, −cos).
            return (angle, Vec2(-sin(rad), -cos(rad)))
        }

        // HEADER
        pair(0, "SECTION"); pair(2, "HEADER")
        pair(9, "$ACADVER"); pair(1, "AC1009")
        pair(9, "$INSUNITS"); pair(70, "4")
        pair(9, "$DWGCODEPAGE"); pair(3, "ANSI_1250")
        pair(0, "ENDSEC")

        // TABLES – typ čáry a hladiny
        pair(0, "SECTION"); pair(2, "TABLES")
        pair(0, "TABLE"); pair(2, "LTYPE"); pair(70, "1")
        pair(0, "LTYPE"); pair(2, "CONTINUOUS"); pair(70, "0"); pair(3, "Solid line")
        pair(72, "65"); pair(73, "0"); pair(40, "0.0")
        pair(0, "ENDTAB")
        let layers: [(String, Int)] = [("STENY", 7), ("POMOCNE", 5), ("OTVORY", 4), ("KOTY", 1), ("MISTNOSTI", 3)]
        pair(0, "TABLE"); pair(2, "LAYER"); pair(70, String(layers.count))
        for (name, color) in layers {
            pair(0, "LAYER"); pair(2, name); pair(70, "0"); pair(62, String(color)); pair(6, "CONTINUOUS")
        }
        pair(0, "ENDTAB")
        pair(0, "ENDSEC")

        // ENTITIES
        pair(0, "SECTION"); pair(2, "ENTITIES")
        let pos = analysis.positions
        let th = textHeight / unitScale // výška textu ve světě (m)
        for e in plan.edges {
            guard let a = pos[e.a], let b = pos[e.b] else { continue }
            let len = a.distance(to: b)
            // Stěna přerušená otvory.
            let gaps = plan.openings.filter { $0.edgeID == e.id }
                .compactMap { analysis.openings[$0.id] }
                .map { (a.distance(to: $0.p1), a.distance(to: $0.p2)) }
                .sorted { $0.0 < $1.0 }
            var cursor = 0.0
            let u = len > 1e-9 ? (b - a) / len : Vec2(1, 0)
            for (s, t) in gaps {
                if s > cursor + 1e-6 { line(a + u * cursor, a + u * s, layer: e.kind == .wall ? "STENY" : "POMOCNE") }
                cursor = max(cursor, t)
            }
            if len > cursor + 1e-6 { line(a + u * cursor, b, layer: e.kind == .wall ? "STENY" : "POMOCNE") }

            // Popisek délky nad čárou, otočený podél ní.
            let length = e.measured ?? (analysis.lengths[e.id] ?? 0)
            let ta = textAngle(a, b)
            var label = Units.format(length, unit: labelUnit, withUnit: false)
            if e.measured == nil { label = "~" + label }
            text(label, at: (a + b) / 2 + ta.up * (th * 0.6), height: textHeight, angle: ta.deg, layer: "KOTY")
        }

        // Otvory
        for o in plan.openings {
            guard let g = analysis.openings[o.id] else { continue }
            let n = g.normal * symbolHalfWidth
            // Ostění
            line(g.p1 - n, g.p1 + n, layer: "OTVORY")
            line(g.p2 - n, g.p2 + n, layer: "OTVORY")
            switch o.kind {
            case .window:
                line(g.p1 + n, g.p2 + n, layer: "OTVORY")
                line(g.p1 - n, g.p2 - n, layer: "OTVORY")
                line(g.p1, g.p2, layer: "OTVORY")
            case .door:
                let d = g.door(swing: o.swing)
                line(d.hinge, d.openEnd, layer: "OTVORY")
                let (cx, cy) = w(d.hinge)
                let (x1, y1) = w(d.closedEnd), (x2, y2) = w(d.openEnd)
                let a1 = atan2(y1 - cy, x1 - cx) * 180 / .pi
                let a2 = atan2(y2 - cy, x2 - cx) * 180 / .pi
                var sweep = (a2 - a1).truncatingRemainder(dividingBy: 360)
                if sweep < 0 { sweep += 360 }
                let (start, end) = sweep <= 180 ? (a1, a2) : (a2, a1)
                pair(0, "ARC"); pair(8, "OTVORY")
                pair(10, num(cx)); pair(20, num(cy)); pair(30, "0.0")
                pair(40, num(g.width * unitScale))
                pair(50, num(start)); pair(51, num(end))
            case .passage:
                break
            }
            var label = Units.format(o.width, unit: labelUnit, withUnit: false)
            if let h = o.height { label += "/" + Units.format(h, unit: labelUnit, withUnit: false) }
            let ta = textAngle(g.p1, g.p2)
            text(label, at: g.center - ta.up * (th * 1.6), height: textHeight * 0.8, angle: ta.deg, layer: "KOTY")
        }

        // Místnosti
        for room in analysis.rooms {
            var lines: [String] = []
            if !room.title.isEmpty { lines.append(room.title) }
            lines.append(Units.number(room.area, decimals: 2) + " m2")
            if let h = room.info?.height { lines.append("sv.v. " + Units.number(h, decimals: 2)) }
            for (i, l) in lines.enumerated() {
                let dy = (Double(i) - Double(lines.count - 1) / 2) * th * 1.8
                text(l, at: room.centroid + Vec2(0, dy), height: textHeight * (i == 0 ? 1.4 : 1.1), angle: 0, layer: "MISTNOSTI")
            }
        }
        pair(0, "ENDSEC")
        pair(0, "EOF")
        return out.joined(separator: "\r\n") + "\r\n"
    }

    /// DXF jako bajty v kódování Windows-1250 (česká diakritika v AutoCADu a spol.).
    func exportData(plan: Plan) -> Data {
        let text = export(plan: plan)
        return text.data(using: .windowsCP1250, allowLossyConversion: true) ?? Data(text.utf8)
    }
}

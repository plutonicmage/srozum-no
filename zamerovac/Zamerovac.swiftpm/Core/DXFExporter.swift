import Foundation

/// Export do DXF (AutoCAD R12, ASCII) – otevře ho AutoCAD, ProgeCAD, BricsCAD,
/// ArchiCAD, LibreCAD, DraftSight… Souřadnice jsou v milimetrech, osa y nahoru.
///
/// Hladiny: STENY, POMOCNE, KOTY (délky čar), MISTNOSTI (plochy).
struct DXFExporter {
    /// Násobek metrů → jednotky výkresu (1000 = mm).
    var unitScale: Double = 1000
    /// Výška textu ve výkresových jednotkách (mm).
    var textHeight: Double = 100
    /// Jednotka, ve které se píší délky do kót.
    var labelUnit: LengthUnit = .mm

    func export(plan: Plan) -> String {
        let analysis = PlanAnalysis(plan: plan)
        var out: [String] = []

        func pair(_ code: Int, _ value: String) {
            out.append(String(code))
            out.append(value)
        }
        func num(_ v: Double) -> String { String(format: "%.4f", v) }
        func world(_ p: Vec2) -> (Double, Double) { (p.x * unitScale, -p.y * unitScale) }

        // HEADER
        pair(0, "SECTION"); pair(2, "HEADER")
        pair(9, "$ACADVER"); pair(1, "AC1009")
        pair(9, "$INSUNITS"); pair(70, "4")
        pair(0, "ENDSEC")

        // TABLES – typ čáry a hladiny
        pair(0, "SECTION"); pair(2, "TABLES")
        pair(0, "TABLE"); pair(2, "LTYPE"); pair(70, "1")
        pair(0, "LTYPE"); pair(2, "CONTINUOUS"); pair(70, "0"); pair(3, "Solid line")
        pair(72, "65"); pair(73, "0"); pair(40, "0.0")
        pair(0, "ENDTAB")
        let layers: [(String, Int)] = [("STENY", 7), ("POMOCNE", 5), ("KOTY", 1), ("MISTNOSTI", 3)]
        pair(0, "TABLE"); pair(2, "LAYER"); pair(70, String(layers.count))
        for (name, color) in layers {
            pair(0, "LAYER"); pair(2, name); pair(70, "0"); pair(62, String(color)); pair(6, "CONTINUOUS")
        }
        pair(0, "ENDTAB")
        pair(0, "ENDSEC")

        // ENTITIES
        pair(0, "SECTION"); pair(2, "ENTITIES")
        let pos = analysis.positions
        for e in plan.edges {
            guard let a = pos[e.a], let b = pos[e.b] else { continue }
            let (x1, y1) = world(a)
            let (x2, y2) = world(b)
            pair(0, "LINE"); pair(8, e.kind == .wall ? "STENY" : "POMOCNE")
            pair(10, num(x1)); pair(20, num(y1)); pair(30, "0.0")
            pair(11, num(x2)); pair(21, num(y2)); pair(31, "0.0")

            // Popisek délky nad čárou, otočený podél ní.
            let length = e.measured ?? (analysis.lengths[e.id] ?? 0)
            var angle = atan2(y2 - y1, x2 - x1) * 180 / .pi
            if angle > 90 { angle -= 180 }
            if angle <= -90 { angle += 180 }
            let rad = angle * .pi / 180
            let normal = (-sin(rad), cos(rad))
            let mx = (x1 + x2) / 2 + normal.0 * textHeight * 0.6
            let my = (y1 + y2) / 2 + normal.1 * textHeight * 0.6
            var text = Units.format(length, unit: labelUnit, withUnit: false)
            if e.measured == nil { text = "~" + text }
            pair(0, "TEXT"); pair(8, "KOTY")
            pair(10, num(mx)); pair(20, num(my)); pair(30, "0.0")
            pair(40, num(textHeight)); pair(1, text); pair(50, num(angle))
            pair(72, "1")
            pair(11, num(mx)); pair(21, num(my)); pair(31, "0.0")
        }
        for room in analysis.rooms {
            let (x, y) = world(room.centroid)
            pair(0, "TEXT"); pair(8, "MISTNOSTI")
            pair(10, num(x)); pair(20, num(y)); pair(30, "0.0")
            pair(40, num(textHeight * 1.4)); pair(1, Units.number(room.area, decimals: 2) + " m2"); pair(50, "0.0")
            pair(72, "1")
            pair(11, num(x)); pair(21, num(y)); pair(31, "0.0")
        }
        pair(0, "ENDSEC")
        pair(0, "EOF")
        return out.joined(separator: "\r\n") + "\r\n"
    }
}

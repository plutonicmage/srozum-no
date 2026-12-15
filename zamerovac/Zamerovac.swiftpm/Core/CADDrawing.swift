import Foundation

/// Bod výkresu v jednotkách CADu (mm), osa y nahoru.
struct CADPoint: Equatable {
    var x: Double
    var y: Double
}

/// Prvek výkresu – stejný pro DXF i DWG.
enum CADEntity {
    case line(layer: String, from: CADPoint, to: CADPoint)
    /// Oblouk proti směru hodinových ručiček od `startDeg` do `endDeg` (stupně).
    case arc(layer: String, center: CADPoint, radius: Double, startDeg: Double, endDeg: Double)
    /// Text zarovnaný na střed účaří v bodě `at`.
    case text(layer: String, value: String, at: CADPoint, height: Double, angleDeg: Double)

    var layer: String {
        switch self {
        case .line(let l, _, _), .arc(let l, _, _, _, _), .text(let l, _, _, _, _): return l
        }
    }
}

struct CADLayer {
    var name: String
    var color: Int
}

/// Výkres připravený k zápisu do CAD formátu (DXF, DWG).
struct CADDrawing {
    var layers: [CADLayer]
    var entities: [CADEntity]

    /// Ohraničující obdélník všech prvků (min, max), u textu jen přibližně.
    var extents: (min: CADPoint, max: CADPoint)? {
        var minX = Double.infinity, minY = Double.infinity
        var maxX = -Double.infinity, maxY = -Double.infinity
        func add(_ x: Double, _ y: Double) {
            minX = Swift.min(minX, x); minY = Swift.min(minY, y)
            maxX = Swift.max(maxX, x); maxY = Swift.max(maxY, y)
        }
        for e in entities {
            switch e {
            case .line(_, let a, let b):
                add(a.x, a.y); add(b.x, b.y)
            case .arc(_, let c, let r, _, _):
                add(c.x - r, c.y - r); add(c.x + r, c.y + r)
            case .text(_, let s, let p, let h, _):
                let half = Double(s.count) * h * 0.35
                add(p.x - half, p.y - h * 0.2); add(p.x + half, p.y + h * 1.2)
            }
        }
        guard minX.isFinite else { return nil }
        return (CADPoint(x: minX, y: minY), CADPoint(x: maxX, y: maxY))
    }
}

/// Převede půdorys na čáry, oblouky a texty v hladinách.
/// Souřadnice v milimetrech (podle `unitScale`), osa y nahoru.
///
/// Hladiny: STENY, POMOCNE, OTVORY, KOTY (délky čar a rozměry otvorů), MISTNOSTI.
struct CADDrawingBuilder {
    /// Násobek metrů → jednotky výkresu (1000 = mm).
    var unitScale: Double = 1000
    /// Výška textu ve výkresových jednotkách (mm).
    var textHeight: Double = 100
    /// Jednotka, ve které se píší délky do kót.
    var labelUnit: LengthUnit = .mm
    /// Polovina „tloušťky“ symbolu okna a ostění (m).
    var symbolHalfWidth: Double = 0.06

    static let layers: [CADLayer] = [
        CADLayer(name: "STENY", color: 7),
        CADLayer(name: "POMOCNE", color: 5),
        CADLayer(name: "OTVORY", color: 4),
        CADLayer(name: "KOTY", color: 1),
        CADLayer(name: "MISTNOSTI", color: 3),
    ]

    func build(plan: Plan) -> CADDrawing {
        let analysis = PlanAnalysis(plan: plan)
        var entities: [CADEntity] = []

        func w(_ p: Vec2) -> CADPoint { CADPoint(x: p.x * unitScale, y: -p.y * unitScale) }
        func line(_ a: Vec2, _ b: Vec2, layer: String) {
            entities.append(.line(layer: layer, from: w(a), to: w(b)))
        }
        func text(_ s: String, at p: Vec2, height: Double, angle: Double, layer: String) {
            entities.append(.text(layer: layer, value: s, at: w(p), height: height, angleDeg: angle))
        }
        /// Úhel textu podél čáry (ve stupních, CAD orientace) a normála „nad“ textem (ve světě).
        func textAngle(_ a: Vec2, _ b: Vec2) -> (deg: Double, up: Vec2) {
            let p1 = w(a), p2 = w(b)
            var angle = atan2(p2.y - p1.y, p2.x - p1.x) * 180 / .pi
            if angle > 90 { angle -= 180 }
            if angle <= -90 { angle += 180 }
            let rad = angle * .pi / 180
            // Normála nahoru v CADu (−sin, cos) → ve světě s osou y dolů (−sin, −cos).
            return (angle, Vec2(-sin(rad), -cos(rad)))
        }

        let pos = analysis.positions
        let th = textHeight / unitScale // výška textu ve světě (m)
        for e in plan.edges {
            guard let a = pos[e.a], let b = pos[e.b] else { continue }
            let len = a.distance(to: b)
            let layer = e.kind == .wall ? "STENY" : "POMOCNE"
            // Stěna přerušená otvory.
            let gaps = plan.openings.filter { $0.edgeID == e.id }
                .compactMap { analysis.openings[$0.id] }
                .map { (a.distance(to: $0.p1), a.distance(to: $0.p2)) }
                .sorted { $0.0 < $1.0 }
            var cursor = 0.0
            let u = len > 1e-9 ? (b - a) / len : Vec2(1, 0)
            for (s, t) in gaps {
                if s > cursor + 1e-6 { line(a + u * cursor, a + u * s, layer: layer) }
                cursor = max(cursor, t)
            }
            if len > cursor + 1e-6 { line(a + u * cursor, b, layer: layer) }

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
                let c = w(d.hinge)
                let p1 = w(d.closedEnd), p2 = w(d.openEnd)
                let a1 = atan2(p1.y - c.y, p1.x - c.x) * 180 / .pi
                let a2 = atan2(p2.y - c.y, p2.x - c.x) * 180 / .pi
                var sweep = (a2 - a1).truncatingRemainder(dividingBy: 360)
                if sweep < 0 { sweep += 360 }
                let (start, end) = sweep <= 180 ? (a1, a2) : (a2, a1)
                entities.append(.arc(layer: "OTVORY", center: c, radius: g.width * unitScale,
                                     startDeg: start, endDeg: end))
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
        return CADDrawing(layers: Self.layers, entities: entities)
    }
}

/// Kódování Windows-1250 (středoevropská kódová stránka AutoCADu) nezávislé na platformě.
enum CP1250 {
    private static let table: [UInt32: UInt8] = [
        0x20AC: 0x80, 0x201A: 0x82, 0x201E: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x2030: 0x89, 0x0160: 0x8A,
        0x2039: 0x8B, 0x015A: 0x8C, 0x0164: 0x8D, 0x017D: 0x8E, 0x0179: 0x8F, 0x2018: 0x91, 0x2019: 0x92, 0x201C: 0x93,
        0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B, 0x015B: 0x9C,
        0x0165: 0x9D, 0x017E: 0x9E, 0x017A: 0x9F, 0x00A0: 0xA0, 0x02C7: 0xA1, 0x02D8: 0xA2, 0x0141: 0xA3, 0x00A4: 0xA4,
        0x0104: 0xA5, 0x00A6: 0xA6, 0x00A7: 0xA7, 0x00A8: 0xA8, 0x00A9: 0xA9, 0x015E: 0xAA, 0x00AB: 0xAB, 0x00AC: 0xAC,
        0x00AD: 0xAD, 0x00AE: 0xAE, 0x017B: 0xAF, 0x00B0: 0xB0, 0x00B1: 0xB1, 0x02DB: 0xB2, 0x0142: 0xB3, 0x00B4: 0xB4,
        0x00B5: 0xB5, 0x00B6: 0xB6, 0x00B7: 0xB7, 0x00B8: 0xB8, 0x0105: 0xB9, 0x015F: 0xBA, 0x00BB: 0xBB, 0x013D: 0xBC,
        0x02DD: 0xBD, 0x013E: 0xBE, 0x017C: 0xBF, 0x0154: 0xC0, 0x00C1: 0xC1, 0x00C2: 0xC2, 0x0102: 0xC3, 0x00C4: 0xC4,
        0x0139: 0xC5, 0x0106: 0xC6, 0x00C7: 0xC7, 0x010C: 0xC8, 0x00C9: 0xC9, 0x0118: 0xCA, 0x00CB: 0xCB, 0x011A: 0xCC,
        0x00CD: 0xCD, 0x00CE: 0xCE, 0x010E: 0xCF, 0x0110: 0xD0, 0x0143: 0xD1, 0x0147: 0xD2, 0x00D3: 0xD3, 0x00D4: 0xD4,
        0x0150: 0xD5, 0x00D6: 0xD6, 0x00D7: 0xD7, 0x0158: 0xD8, 0x016E: 0xD9, 0x00DA: 0xDA, 0x0170: 0xDB, 0x00DC: 0xDC,
        0x00DD: 0xDD, 0x0162: 0xDE, 0x00DF: 0xDF, 0x0155: 0xE0, 0x00E1: 0xE1, 0x00E2: 0xE2, 0x0103: 0xE3, 0x00E4: 0xE4,
        0x013A: 0xE5, 0x0107: 0xE6, 0x00E7: 0xE7, 0x010D: 0xE8, 0x00E9: 0xE9, 0x0119: 0xEA, 0x00EB: 0xEB, 0x011B: 0xEC,
        0x00ED: 0xED, 0x00EE: 0xEE, 0x010F: 0xEF, 0x0111: 0xF0, 0x0144: 0xF1, 0x0148: 0xF2, 0x00F3: 0xF3, 0x00F4: 0xF4,
        0x0151: 0xF5, 0x00F6: 0xF6, 0x00F7: 0xF7, 0x0159: 0xF8, 0x016F: 0xF9, 0x00FA: 0xFA, 0x0171: 0xFB, 0x00FC: 0xFC,
        0x00FD: 0xFD, 0x0163: 0xFE, 0x02D9: 0xFF,
        0x00B2: 0x32, // ² → 2 (v CP1250 není)
        0x00B3: 0x33, // ³ → 3
    ]

    /// Bajty textu; znaky mimo kódovou stránku nahradí „?“. Řetězec se před převodem
    /// složí do NFC, aby se „č“ zapsané jako c + háček převedlo na jediný znak.
    static func encode(_ s: String) -> [UInt8] {
        var out: [UInt8] = []
        out.reserveCapacity(s.utf8.count)
        for scalar in s.precomposedStringWithCanonicalMapping.unicodeScalars {
            let v = scalar.value
            if v < 0x80 {
                out.append(UInt8(v))
            } else if let b = table[v] {
                out.append(b)
            } else {
                out.append(UInt8(ascii: "?"))
            }
        }
        return out
    }
}

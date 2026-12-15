import Foundation

/// 2D vektor / bod ve světových souřadnicích výkresu (jednotka = metr, osa y míří dolů jako na obrazovce).
struct Vec2: Codable, Equatable, Hashable {
    var x: Double
    var y: Double

    init(_ x: Double, _ y: Double) {
        self.x = x
        self.y = y
    }

    static let zero = Vec2(0, 0)

    static func + (a: Vec2, b: Vec2) -> Vec2 { Vec2(a.x + b.x, a.y + b.y) }
    static func - (a: Vec2, b: Vec2) -> Vec2 { Vec2(a.x - b.x, a.y - b.y) }
    static func * (a: Vec2, s: Double) -> Vec2 { Vec2(a.x * s, a.y * s) }
    static func * (s: Double, a: Vec2) -> Vec2 { Vec2(a.x * s, a.y * s) }
    static func / (a: Vec2, s: Double) -> Vec2 { Vec2(a.x / s, a.y / s) }
    static prefix func - (a: Vec2) -> Vec2 { Vec2(-a.x, -a.y) }
    static func += (a: inout Vec2, b: Vec2) { a = a + b }
    static func -= (a: inout Vec2, b: Vec2) { a = a - b }

    var length: Double { (x * x + y * y).squareRoot() }
    var lengthSquared: Double { x * x + y * y }
    var angle: Double { atan2(y, x) }

    var normalized: Vec2 {
        let l = length
        return l > 1e-12 ? self / l : Vec2(1, 0)
    }

    /// Kolmý vektor (otočený o +90°).
    var perpendicular: Vec2 { Vec2(-y, x) }

    func dot(_ o: Vec2) -> Double { x * o.x + y * o.y }
    func cross(_ o: Vec2) -> Double { x * o.y - y * o.x }
    func distance(to o: Vec2) -> Double { (self - o).length }

    static func fromAngle(_ a: Double, length: Double = 1) -> Vec2 {
        Vec2(cos(a) * length, sin(a) * length)
    }
}

enum Geometry {
    /// Vzdálenost bodu od úsečky a parametr t (0…1) nejbližšího bodu.
    static func distanceToSegment(_ p: Vec2, _ a: Vec2, _ b: Vec2) -> (distance: Double, t: Double) {
        let ab = b - a
        let len2 = ab.lengthSquared
        if len2 < 1e-18 { return (p.distance(to: a), 0) }
        var t = (p - a).dot(ab) / len2
        t = min(1, max(0, t))
        let proj = a + ab * t
        return (p.distance(to: proj), t)
    }

    /// Kolmý průmět bodu na přímku danou bodem a směrem.
    static func project(_ p: Vec2, onLineThrough o: Vec2, direction d: Vec2) -> Vec2 {
        let u = d.normalized
        return o + u * (p - o).dot(u)
    }

    /// Průsečík dvou přímek (bod + směr). Vrací nil, když jsou téměř rovnoběžné.
    static func intersectLines(_ p1: Vec2, _ d1: Vec2, _ p2: Vec2, _ d2: Vec2, minSin: Double = 0.05) -> Vec2? {
        let u1 = d1.normalized
        let u2 = d2.normalized
        let denom = u1.cross(u2)
        if abs(denom) < minSin { return nil }
        let t = (p2 - p1).cross(u2) / denom
        return p1 + u1 * t
    }

    /// Protínají se dvě úsečky?
    static func segmentsIntersect(_ a1: Vec2, _ a2: Vec2, _ b1: Vec2, _ b2: Vec2) -> Bool {
        let d1 = (a2 - a1).cross(b1 - a1)
        let d2 = (a2 - a1).cross(b2 - a1)
        let d3 = (b2 - b1).cross(a1 - b1)
        let d4 = (b2 - b1).cross(a2 - b1)
        return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))
    }

    /// Normalizace úhlu do intervalu <0, π) – směr čáry bez ohledu na orientaci.
    static func normalizeDirection(_ a: Double) -> Double {
        var r = a.truncatingRemainder(dividingBy: .pi)
        if r < 0 { r += .pi }
        if r >= .pi - 1e-9 { r = 0 }
        return r
    }

    /// Nejmenší rozdíl dvou směrů (bez orientace), výsledek 0…π/2.
    static func directionDifference(_ a: Double, _ b: Double) -> Double {
        let d = abs(normalizeDirection(a) - normalizeDirection(b))
        return min(d, .pi - d)
    }

    /// Plocha mnohoúhelníku se znaménkem (shoelace).
    static func signedArea(_ pts: [Vec2]) -> Double {
        guard pts.count >= 3 else { return 0 }
        var s = 0.0
        for i in 0..<pts.count {
            let p = pts[i]
            let q = pts[(i + 1) % pts.count]
            s += p.x * q.y - q.x * p.y
        }
        return s / 2
    }

    /// Těžiště mnohoúhelníku (pro umístění popisku plochy).
    static func centroid(_ pts: [Vec2]) -> Vec2 {
        let a = signedArea(pts)
        guard abs(a) > 1e-12 else {
            guard !pts.isEmpty else { return .zero }
            return pts.reduce(.zero, +) / Double(pts.count)
        }
        var cx = 0.0, cy = 0.0
        for i in 0..<pts.count {
            let p = pts[i]
            let q = pts[(i + 1) % pts.count]
            let f = p.x * q.y - q.x * p.y
            cx += (p.x + q.x) * f
            cy += (p.y + q.y) * f
        }
        return Vec2(cx / (6 * a), cy / (6 * a))
    }

    /// Leží bod uvnitř mnohoúhelníku? (ray casting)
    static func contains(_ pts: [Vec2], _ p: Vec2) -> Bool {
        var inside = false
        var j = pts.count - 1
        for i in 0..<pts.count {
            let a = pts[i], b = pts[j]
            if (a.y > p.y) != (b.y > p.y) {
                let x = (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x
                if p.x < x { inside.toggle() }
            }
            j = i
        }
        return inside
    }
}

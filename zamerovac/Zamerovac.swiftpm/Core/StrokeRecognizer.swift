import Foundation

/// Převádí ručně kreslený tah (posloupnost bodů) na rovné úseky.
///
/// Postup:
/// 1. zjednodušení tahu algoritmem Ramer–Douglas–Peucker,
/// 2. odstranění krátkých zákmitů a sloučení téměř rovných úseků,
/// 3. přichycení směrů na násobky `angleStep` (typicky 45° nebo 90°),
/// 4. rohy jako průsečíky sousedních přímek,
/// 5. uzavření obrysu, když tah skončí u svého začátku.
struct StrokeRecognizer {
    /// Tolerance zjednodušení (ve světových jednotkách – metrech).
    var simplifyTolerance: Double
    /// Úseky kratší než tato délka se považují za zákmit.
    var minSegmentLength: Double
    /// Vzdálenost konce od začátku, při které se obrys uzavře.
    var closeDistance: Double
    /// Krok přichycení úhlů (rad). nil = bez přichycení.
    var angleStep: Double? = .pi / 4
    /// Tolerance přichycení úhlů (rad).
    var angleTolerance: Double = 8 * .pi / 180
    /// Sousední úseky s menší odchylkou směru se sloučí do jednoho.
    var mergeAngle: Double = 14 * .pi / 180

    struct Result: Equatable {
        /// Vrcholy lomené čáry. U uzavřeného obrysu se první bod neopakuje na konci.
        var points: [Vec2]
        /// Zámek směru pro každý úsek (nil = volný směr).
        var locks: [Double?]
        var closed: Bool

        var segmentCount: Int { closed ? points.count : points.count - 1 }
    }

    /// Vytvoří rozpoznávač s tolerancemi odvozenými z měřítka obrazovky
    /// (pixely na metr), aby se tahy chovaly stejně při jakémkoli přiblížení.
    static func forScreen(pixelsPerMeter s: Double, snap45: Bool) -> StrokeRecognizer {
        var r = StrokeRecognizer(
            simplifyTolerance: 9 / s,
            minSegmentLength: 22 / s,
            closeDistance: 30 / s
        )
        r.angleStep = snap45 ? .pi / 4 : .pi / 2
        return r
    }

    func recognize(_ raw: [Vec2]) -> Result? {
        // Odstranění duplicitních bodů.
        var pts: [Vec2] = []
        for p in raw where pts.last.map({ $0.distance(to: p) > 1e-9 }) ?? true {
            pts.append(p)
        }
        guard pts.count >= 2 else { return nil }
        let pathLength = zip(pts, pts.dropFirst()).reduce(0) { $0 + $1.0.distance(to: $1.1) }
        guard pathLength >= minSegmentLength else { return nil }

        var poly = Self.rdp(pts, epsilon: simplifyTolerance)
        poly = removeShortSegments(poly)
        poly = mergeCollinear(poly, closed: false)
        guard poly.count >= 2 else { return nil }

        // Uzavření obrysu?
        var closed = false
        if poly.count >= 4, poly.first!.distance(to: poly.last!) <= max(closeDistance, pathLength * 0.06) {
            closed = true
            poly.removeLast()
            poly = mergeCollinear(poly, closed: true)
            if poly.count < 3 {
                closed = false
                poly = Self.rdp(pts, epsilon: simplifyTolerance)
            }
        }
        // Celý tah je jen jedna čára (konec u začátku by ji zkrátil na nulu).
        if poly.count == 2, poly[0].distance(to: poly[1]) < minSegmentLength {
            return nil
        }

        let segCount = closed ? poly.count : poly.count - 1
        // Přímky jednotlivých úseků: bod (střed) + směr.
        var origins: [Vec2] = []
        var dirs: [Vec2] = []
        var locks: [Double?] = []
        for s in 0..<segCount {
            let a = poly[s]
            let b = poly[(s + 1) % poly.count]
            // Přímka proložená body tahu ze střední části úseku (rohy tahu bývají zaoblené).
            let fit = fitLine(pts, a: a, b: b)
            var angle = fit.direction.angle
            var lock: Double?
            if let step = angleStep {
                let snapped = (angle / step).rounded() * step
                if abs(angle - snapped) <= angleTolerance {
                    angle = snapped
                    lock = Geometry.normalizeDirection(snapped)
                }
            }
            origins.append(fit.origin)
            dirs.append(Vec2.fromAngle(angle))
            locks.append(lock)
        }

        // Rohy jako průsečíky sousedních přímek.
        var out: [Vec2] = []
        for i in 0..<poly.count {
            if !closed && i == 0 {
                out.append(Geometry.project(poly[0], onLineThrough: origins[0], direction: dirs[0]))
                continue
            }
            if !closed && i == poly.count - 1 {
                let s = segCount - 1
                out.append(Geometry.project(poly[i], onLineThrough: origins[s], direction: dirs[s]))
                continue
            }
            let prev = (i - 1 + segCount) % segCount
            let next = i % segCount
            let original = poly[i]
            if let x = Geometry.intersectLines(origins[prev], dirs[prev], origins[next], dirs[next]) {
                // Pojistka proti „ustřeleným“ rohům u téměř rovnoběžných čar.
                let limit = max(simplifyTolerance * 4, 0.5 * min(segLength(poly, prev, closed), segLength(poly, next, closed)))
                out.append(x.distance(to: original) <= limit ? x : original)
            } else {
                out.append(original)
            }
        }
        return Result(points: out, locks: locks, closed: closed)
    }

    /// Proloží přímku body tahu, které leží ve střední části úseku a–b.
    /// Vrací bod na přímce a směr orientovaný od a k b.
    private func fitLine(_ raw: [Vec2], a: Vec2, b: Vec2) -> (origin: Vec2, direction: Vec2) {
        let ab = b - a
        let len = ab.length
        let fallback = ((a + b) / 2, ab.normalized)
        guard len > 1e-9 else { return fallback }
        let band = max(simplifyTolerance * 2.5, len * 0.08)
        var sel: [Vec2] = []
        for p in raw {
            let t = (p - a).dot(ab) / (len * len)
            guard t >= 0.2, t <= 0.8 else { continue }
            if Geometry.distanceToSegment(p, a, b).distance <= band { sel.append(p) }
        }
        guard sel.count >= 3 else { return fallback }
        let c = sel.reduce(Vec2.zero, +) / Double(sel.count)
        var sxx = 0.0, sxy = 0.0, syy = 0.0
        for p in sel {
            let d = p - c
            sxx += d.x * d.x
            sxy += d.x * d.y
            syy += d.y * d.y
        }
        var dir = Vec2.fromAngle(0.5 * atan2(2 * sxy, sxx - syy))
        if dir.dot(ab) < 0 { dir = -dir }
        // Ochrana: když proložení ujede (málo bodů), použij směr a→b.
        if Geometry.directionDifference(dir.angle, ab.angle) > 20 * .pi / 180 { dir = ab.normalized }
        return (c, dir)
    }

    private func segLength(_ poly: [Vec2], _ s: Int, _ closed: Bool) -> Double {
        let a = poly[s]
        let b = poly[(s + 1) % poly.count]
        return a.distance(to: b)
    }

    /// Odstraní úseky kratší než `minSegmentLength` (krajní body zůstávají).
    private func removeShortSegments(_ input: [Vec2]) -> [Vec2] {
        var poly = input
        var changed = true
        while changed && poly.count > 2 {
            changed = false
            for i in 0..<(poly.count - 1) where poly[i].distance(to: poly[i + 1]) < minSegmentLength {
                if i == 0 {
                    poly.remove(at: 1)
                } else if i + 1 == poly.count - 1 {
                    poly.remove(at: i)
                } else {
                    // Krátký úsek uprostřed – nahradí ho jeden bod v jeho středu.
                    let mid = (poly[i] + poly[i + 1]) / 2
                    poly[i] = mid
                    poly.remove(at: i + 1)
                }
                changed = true
                break
            }
        }
        return poly
    }

    /// Sloučí sousední úseky, které jdou téměř stejným směrem.
    private func mergeCollinear(_ input: [Vec2], closed: Bool) -> [Vec2] {
        var poly = input
        var changed = true
        while changed {
            changed = false
            let n = poly.count
            if closed ? n <= 3 : n <= 2 { break }
            let range = closed ? 0..<n : 1..<(n - 1)
            for i in range {
                let prev = poly[(i - 1 + n) % n]
                let cur = poly[i]
                let next = poly[(i + 1) % n]
                let d1 = cur - prev
                let d2 = next - cur
                guard d1.length > 1e-12, d2.length > 1e-12 else {
                    poly.remove(at: i)
                    changed = true
                    break
                }
                let turn = abs(atan2(d1.cross(d2), d1.dot(d2)))
                if turn < mergeAngle {
                    poly.remove(at: i)
                    changed = true
                    break
                }
            }
        }
        return poly
    }

    /// Ramer–Douglas–Peucker.
    static func rdp(_ pts: [Vec2], epsilon: Double) -> [Vec2] {
        guard pts.count > 2 else { return pts }
        var keep = [Bool](repeating: false, count: pts.count)
        keep[0] = true
        keep[pts.count - 1] = true
        var stack: [(Int, Int)] = [(0, pts.count - 1)]
        while let (s, e) = stack.popLast() {
            guard e > s + 1 else { continue }
            var maxD = -1.0
            var idx = s
            for i in (s + 1)..<e {
                let d = Geometry.distanceToSegment(pts[i], pts[s], pts[e]).distance
                if d > maxD {
                    maxD = d
                    idx = i
                }
            }
            if maxD > epsilon {
                keep[idx] = true
                stack.append((s, idx))
                stack.append((idx, e))
            }
        }
        return pts.enumerated().filter { keep[$0.offset] }.map { $0.element }
    }
}

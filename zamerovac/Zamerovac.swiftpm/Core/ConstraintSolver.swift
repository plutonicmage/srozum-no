import Foundation

/// Řešič vazeb: posouvá body výkresu tak, aby platily naměřené délky
/// a zamčené směry čar. Iterační metoda (Gauss–Seidel / „position based“):
/// každá vazba opraví své dva body, celé se to opakuje, dokud se tvar neustálí.
struct ConstraintSolver {
    var maxIterations = 4000
    /// Konvergenční tolerance v metrech (0,01 mm).
    var tolerance = 1e-5

    struct Report: Equatable {
        var iterations: Int
        /// Největší zbývající odchylka délky (m).
        var maxLengthError: Double
        /// Největší zbývající odchylka od zamčeného směru (m, kolmo k čáře).
        var maxLockError: Double
        var converged: Bool
    }

    private struct Link {
        var a: Int
        var b: Int
        var length: Double?
        /// Normála k zamčenému směru (jednotkový vektor).
        var lockNormal: Vec2?
    }

    /// - Parameters:
    ///   - fixed: body, které se nesmí pohnout.
    ///   - onlyMove: když je zadáno, hýbe se jen s těmito body (ostatní jsou pevné).
    @discardableResult
    func solve(_ plan: inout Plan, fixed: Set<UUID> = [], onlyMove: Set<UUID>? = nil) -> Report {
        var index: [UUID: Int] = [:]
        var pos: [Vec2] = []
        var inv: [Double] = []
        for (i, n) in plan.nodes.enumerated() {
            index[n.id] = i
            pos.append(n.p)
            var w = 1.0
            if fixed.contains(n.id) { w = 0 }
            if let only = onlyMove, !only.contains(n.id) { w = 0 }
            inv.append(w)
        }
        var links: [Link] = []
        for e in plan.edges {
            guard let a = index[e.a], let b = index[e.b], a != b else { continue }
            let normal = e.lockAngle.map { Vec2.fromAngle($0).perpendicular }
            if e.measured == nil && normal == nil { continue }
            links.append(Link(a: a, b: b, length: e.measured, lockNormal: normal))
        }
        if links.isEmpty {
            return Report(iterations: 0, maxLengthError: 0, maxLockError: 0, converged: true)
        }

        var iterations = 0
        var converged = false
        while iterations < maxIterations {
            iterations += 1
            var maxCorr = 0.0
            for l in links {
                let wa = inv[l.a], wb = inv[l.b]
                let w = wa + wb
                if w == 0 { continue }
                if let n = l.lockNormal {
                    let e = (pos[l.b] - pos[l.a]).dot(n)
                    if e != 0 {
                        pos[l.a] += n * (e * wa / w)
                        pos[l.b] -= n * (e * wb / w)
                        maxCorr = max(maxCorr, abs(e))
                    }
                }
                if let target = l.length {
                    let d = pos[l.b] - pos[l.a]
                    let len = d.length
                    if len < 1e-9 {
                        // Body splynuly – roztáhneme je ve směru zámku (nebo vodorovně).
                        let u = l.lockNormal.map { -$0.perpendicular } ?? Vec2(1, 0)
                        if wb > 0 { pos[l.b] = pos[l.a] + u * target } else { pos[l.a] = pos[l.b] - u * target }
                        maxCorr = max(maxCorr, target)
                        continue
                    }
                    let diff = (len - target) / len
                    pos[l.a] += d * (diff * wa / w)
                    pos[l.b] -= d * (diff * wb / w)
                    maxCorr = max(maxCorr, abs(len - target))
                }
            }
            if maxCorr < tolerance {
                converged = true
                break
            }
        }

        for (i, p) in pos.enumerated() { plan.nodes[i].p = p }

        var maxLen = 0.0, maxLock = 0.0
        for l in links {
            let d = pos[l.b] - pos[l.a]
            if let t = l.length { maxLen = max(maxLen, abs(d.length - t)) }
            if let n = l.lockNormal { maxLock = max(maxLock, abs(d.dot(n))) }
        }
        return Report(iterations: iterations, maxLengthError: maxLen, maxLockError: maxLock, converged: converged)
    }
}

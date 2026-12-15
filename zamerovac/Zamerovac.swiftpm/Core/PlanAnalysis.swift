import Foundation

/// Místnost = uzavřená oblast ohraničená stěnami.
struct Room: Equatable {
    var nodeIDs: [UUID]
    var polygon: [Vec2]
    /// Plocha v m².
    var area: Double
    var centroid: Vec2
    /// Obvod v m.
    var perimeter: Double = 0
    /// Uživatelské údaje (číslo, název, výška), pokud jsou přiřazené.
    var info: RoomInfo?

    var volume: Double? { info?.height.map { $0 * area } }

    var title: String {
        guard let info else { return "" }
        return [info.number, info.name].filter { !$0.isEmpty }.joined(separator: " ")
    }
}

/// Geometrie otvoru pro kreslení a export.
struct OpeningGeometry {
    var p1: Vec2
    var p2: Vec2
    /// Jednotkový směr stěny (a → b).
    var direction: Vec2
    /// Jednotková normála stěny.
    var normal: Vec2
    var width: Double
}

/// Odvozené údaje o výkresu: délky čar, rozpory měření, místnosti a plochy.
struct PlanAnalysis {
    let positions: [UUID: Vec2]
    /// Aktuální (nakreslená/dopočítaná) délka každé čáry.
    let lengths: [UUID: Double]
    /// Čáry, u kterých nesedí naměřená a výsledná délka: hodnota = výsledná − naměřená (m).
    let conflicts: [UUID: Double]
    let rooms: [Room]

    static let defaultConflictTolerance = 0.005

    init(plan: Plan, conflictTolerance: Double = PlanAnalysis.defaultConflictTolerance) {
        let pos = plan.positions()
        positions = pos
        var lengths: [UUID: Double] = [:]
        var conflicts: [UUID: Double] = [:]
        for e in plan.edges {
            guard let a = pos[e.a], let b = pos[e.b] else { continue }
            let l = a.distance(to: b)
            lengths[e.id] = l
            if let m = e.measured, abs(l - m) > conflictTolerance {
                conflicts[e.id] = l - m
            }
        }
        self.lengths = lengths
        self.conflicts = conflicts
        var rooms = PlanAnalysis.findRooms(plan: plan, positions: pos)
        let match = RoomMatcher.match(rooms: rooms, infos: plan.roomInfos)
        for i in rooms.indices {
            if let k = match[i] { rooms[i].info = plan.roomInfos[k] }
        }
        self.rooms = rooms
        var og: [UUID: OpeningGeometry] = [:]
        for o in plan.openings {
            guard let e = plan.edge(o.edgeID), let a = pos[e.a], let b = pos[e.b] else { continue }
            let len = a.distance(to: b)
            guard len > 1e-6 else { continue }
            let u = (b - a) / len
            let w = min(o.width, len)
            let s = o.startFromA(edgeLength: len)
            og[o.id] = OpeningGeometry(p1: a + u * s, p2: a + u * (s + w), direction: u, normal: u.perpendicular, width: w)
        }
        self.openings = og
    }

    /// Geometrie otvorů podle id.
    let openings: [UUID: OpeningGeometry]

    func room(withInfo id: UUID) -> Room? {
        rooms.first(where: { $0.info?.id == id })
    }

    /// Místnost, ve které leží bod.
    func room(containing p: Vec2) -> Room? {
        rooms.filter { Geometry.contains($0.polygon, p) }.min(by: { $0.area < $1.area })
    }

    var totalArea: Double { rooms.reduce(0) { $0 + $1.area } }

    private struct HalfEdge: Hashable {
        var from: UUID
        var to: UUID
    }

    /// Hledá stěny planárního grafu (obchází každou polohranu a vždy zatáčí
    /// „nejvíc doprava“). Omezené oblasti mají kladnou orientovanou plochu
    /// (v souřadnicích s osou y dolů), vnější obrys zápornou.
    static func findRooms(plan: Plan, positions pos: [UUID: Vec2]) -> [Room] {
        var neighbors: [UUID: [UUID]] = [:]
        for e in plan.edges where e.kind == .wall && e.a != e.b {
            guard pos[e.a] != nil, pos[e.b] != nil else { continue }
            if !(neighbors[e.a]?.contains(e.b) ?? false) { neighbors[e.a, default: []].append(e.b) }
            if !(neighbors[e.b]?.contains(e.a) ?? false) { neighbors[e.b, default: []].append(e.a) }
        }
        for (k, list) in neighbors {
            let c = pos[k]!
            neighbors[k] = list.sorted { (pos[$0]! - c).angle < (pos[$1]! - c).angle }
        }

        var visited = Set<HalfEdge>()
        var rooms: [Room] = []
        let limit = plan.edges.count * 2 + 2
        // Deterministické pořadí kvůli stabilním výsledkům.
        let starts = plan.edges.filter { $0.kind == .wall }.flatMap { [HalfEdge(from: $0.a, to: $0.b), HalfEdge(from: $0.b, to: $0.a)] }
        for start in starts where !visited.contains(start) {
            guard neighbors[start.from]?.contains(start.to) ?? false else { continue }
            var face: [UUID] = []
            var he = start
            var steps = 0
            var ok = true
            repeat {
                visited.insert(he)
                face.append(he.from)
                guard let nbrs = neighbors[he.to], let idx = nbrs.firstIndex(of: he.from) else {
                    ok = false
                    break
                }
                let next = nbrs[(idx - 1 + nbrs.count) % nbrs.count]
                he = HalfEdge(from: he.to, to: next)
                steps += 1
                if steps > limit {
                    ok = false
                    break
                }
            } while he != start
            guard ok, face.count >= 3 else { continue }
            let poly = face.map { pos[$0]! }
            let area = Geometry.signedArea(poly)
            if area > 1e-4 {
                var perimeter = 0.0
                for i in 0..<poly.count { perimeter += poly[i].distance(to: poly[(i + 1) % poly.count]) }
                rooms.append(Room(nodeIDs: face, polygon: poly, area: area, centroid: labelPoint(poly), perimeter: perimeter))
            }
        }
        return rooms
    }

    /// Bod pro popisek místnosti: těžiště, a když leží mimo (tvar L/U), bod uvnitř.
    static func labelPoint(_ poly: [Vec2]) -> Vec2 {
        let c = Geometry.centroid(poly)
        if Geometry.contains(poly, c) { return c }
        // Vodorovný řez v úrovni těžiště: střed nejširšího vnitřního intervalu.
        var best: Vec2?
        var bestWidth = 0.0
        let ys = [c.y] + poly.map { $0.y + 0.013 } + poly.map { $0.y - 0.013 }
        for y in ys {
            var xs: [Double] = []
            var j = poly.count - 1
            for i in 0..<poly.count {
                let a = poly[i], b = poly[j]
                if (a.y > y) != (b.y > y) {
                    xs.append((b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x)
                }
                j = i
            }
            xs.sort()
            var k = 0
            while k + 1 < xs.count {
                let w = xs[k + 1] - xs[k]
                if w > bestWidth {
                    bestWidth = w
                    best = Vec2((xs[k] + xs[k + 1]) / 2, y)
                }
                k += 2
            }
        }
        return best ?? c
    }
}

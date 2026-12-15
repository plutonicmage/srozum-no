import Foundation

/// Párování uživatelských údajů o místnostech (RoomInfo) s místnostmi,
/// které vznikají z obrysu stěn. Obrys se při kreslení mění, proto se páruje
/// podle bodu uvnitř místnosti a podle společných bodů obrysu.
enum RoomMatcher {
    /// Pro každou místnost vrátí index odpovídajícího RoomInfo (nebo nil).
    static func match(rooms: [Room], infos: [RoomInfo]) -> [Int?] {
        var result = [Int?](repeating: nil, count: rooms.count)
        guard !infos.isEmpty else { return result }
        var used = Set<Int>()

        // 1) Bod (kotva) leží uvnitř místnosti; menší místnosti mají přednost.
        let order = rooms.indices.sorted { rooms[$0].area < rooms[$1].area }
        for ri in order {
            var best: (index: Int, score: Double)?
            for (ii, info) in infos.enumerated() where !used.contains(ii) && Geometry.contains(rooms[ri].polygon, info.anchor) {
                let score = overlap(info.nodeIDs, rooms[ri].nodeIDs)
                if best == nil || score > best!.score { best = (ii, score) }
            }
            if let b = best {
                result[ri] = b.index
                used.insert(b.index)
            }
        }
        // 2) Aspoň polovina společných bodů obrysu.
        for ri in rooms.indices where result[ri] == nil {
            var best: (index: Int, score: Double)?
            for (ii, info) in infos.enumerated() where !used.contains(ii) {
                let score = overlap(info.nodeIDs, rooms[ri].nodeIDs)
                if score >= 0.5, best == nil || score > best!.score { best = (ii, score) }
            }
            if let b = best {
                result[ri] = b.index
                used.insert(b.index)
            }
        }
        return result
    }

    static func overlap(_ a: [UUID], _ b: [UUID]) -> Double {
        let sa = Set(a), sb = Set(b)
        let m = max(sa.count, sb.count)
        return m == 0 ? 0 : Double(sa.intersection(sb).count) / Double(m)
    }
}

extension Plan {
    /// Další volné číslo místnosti.
    func nextRoomNumber() -> Int {
        let numbers = roomInfos.compactMap { Int($0.number) }
        return (numbers.max() ?? 0) + 1
    }

    /// Udržuje údaje o místnostech v souladu s obrysem stěn:
    /// posune kotvy do aktuálních místností, nové místnosti očísluje
    /// a smaže prázdné údaje místností, které zanikly.
    /// Vrací true, když se něco změnilo.
    @discardableResult
    mutating func syncRoomInfos() -> Bool {
        let before = roomInfos
        let rooms = PlanAnalysis.findRooms(plan: self, positions: positions())
        let match = RoomMatcher.match(rooms: rooms, infos: roomInfos)
        var matched = Set<Int>()
        for (ri, room) in rooms.enumerated() {
            guard let ii = match[ri] else { continue }
            matched.insert(ii)
            roomInfos[ii].anchor = room.centroid
            roomInfos[ii].nodeIDs = room.nodeIDs
        }
        // Zaniklé místnosti: údaje, které uživatel vyplnil, se nechají (místnost se může vrátit).
        roomInfos = roomInfos.enumerated()
            .filter { matched.contains($0.offset) || !$0.element.name.isEmpty || $0.element.height != nil }
            .map { $0.element }
        var next = nextRoomNumber()
        for (ri, room) in rooms.enumerated() where match[ri] == nil {
            roomInfos.append(RoomInfo(id: UUID(), number: String(next), name: "", height: nil,
                                      anchor: room.centroid, nodeIDs: room.nodeIDs))
            next += 1
        }
        return roomInfos != before
    }
}

extension OpeningGeometry {
    /// Dveře: závěs, bod zavřeného křídla (protější ostění) a konec otevřeného křídla.
    /// `swing` bit 0 = závěs u konce p2, bit 1 = otevírání na druhou stranu.
    func door(swing: Int) -> (hinge: Vec2, closedEnd: Vec2, openEnd: Vec2) {
        let hingeAtEnd = swing & 1 == 1
        let side = swing & 2 == 2 ? -normal : normal
        let hinge = hingeAtEnd ? p2 : p1
        let closed = hingeAtEnd ? p1 : p2
        return (hinge, closed, hinge + side * width)
    }

    var center: Vec2 { (p1 + p2) / 2 }
}

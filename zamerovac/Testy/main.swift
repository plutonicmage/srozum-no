import Foundation

// Jednoduché testy výpočetního jádra (Core/*.swift), spustitelné bez Macu:
//   ./Testy/spust-testy.sh

var failures = 0
var passed = 0

func check(_ cond: @autoclosure () -> Bool, _ msg: String, file: String = #file, line: Int = #line) {
    if cond() {
        passed += 1
    } else {
        failures += 1
        print("❌ \(msg)  (řádek \(line))")
    }
}

func near(_ a: Double, _ b: Double, _ eps: Double = 1e-3) -> Bool { abs(a - b) <= eps }

func test(_ name: String, _ body: () -> Void) {
    let before = failures
    body()
    print(failures == before ? "✅ \(name)" : "⚠️  \(name)")
}

/// Ručně „roztřesený“ tah po vrcholech (simulace kreslení tužkou).
func wobblyStroke(_ corners: [Vec2], stepsPerSegment: Int = 40, noise: Double = 0.02, seed: UInt64 = 42) -> [Vec2] {
    var rng = seed
    func rand() -> Double {
        rng = rng &* 6364136223846793005 &+ 1442695040888963407
        return Double((rng >> 33) % 10_000) / 10_000.0 - 0.5
    }
    var pts: [Vec2] = []
    for i in 0..<(corners.count - 1) {
        let a = corners[i], b = corners[i + 1]
        for s in 0..<stepsPerSegment {
            let t = Double(s) / Double(stepsPerSegment)
            pts.append(a + (b - a) * t + Vec2(rand() * noise, rand() * noise))
        }
    }
    pts.append(corners.last!)
    return pts
}

// Měřítko obrazovky 100 px/m → tolerance rozpoznávače.
let recognizer = StrokeRecognizer.forScreen(pixelsPerMeter: 100, snap45: true)

test("Rovná čára se narovná a zamkne vodorovně") {
    let raw = wobblyStroke([Vec2(0, 0), Vec2(4, 0.12)])
    guard let r = recognizer.recognize(raw) else { return check(false, "nerozpoznáno") }
    check(r.points.count == 2, "2 body, je \(r.points.count)")
    check(!r.closed, "neuzavřená")
    check(r.locks.count == 1 && r.locks[0] != nil && near(r.locks[0]!, 0), "zámek vodorovně")
    check(near(r.points[0].y, r.points[1].y, 1e-9), "y shodné")
}

test("Svislá čára") {
    let raw = wobblyStroke([Vec2(1, 0), Vec2(1.1, 3)])
    guard let r = recognizer.recognize(raw) else { return check(false, "nerozpoznáno") }
    check(r.points.count == 2, "2 body")
    check(r.locks[0] != nil && near(r.locks[0]!, .pi / 2), "zámek svisle")
    check(near(r.points[0].x, r.points[1].x, 1e-9), "x shodné")
}

test("Šikmá čára 30° zůstane volná") {
    let end = Vec2.fromAngle(30 * .pi / 180, length: 3)
    let raw = wobblyStroke([Vec2(0, 0), end], noise: 0.005)
    guard let r = recognizer.recognize(raw) else { return check(false, "nerozpoznáno") }
    check(r.points.count == 2, "2 body")
    check(r.locks[0] == nil, "bez zámku")
}

test("Obdélník jedním tahem → 4 rohy, uzavřený, pravé úhly") {
    let raw = wobblyStroke([Vec2(0, 0), Vec2(4, 0.1), Vec2(4.1, 3), Vec2(-0.05, 3.05), Vec2(0.05, 0.08)])
    guard let r = recognizer.recognize(raw) else { return check(false, "nerozpoznáno") }
    check(r.closed, "uzavřený")
    check(r.points.count == 4, "4 rohy, je \(r.points.count)")
    check(r.locks.allSatisfy { $0 != nil }, "všechny úseky zamčené")
    if r.points.count == 4 {
        for i in 0..<4 {
            let a = r.points[i], b = r.points[(i + 1) % 4]
            let d = b - a
            check(near(d.x, 0, 1e-9) || near(d.y, 0, 1e-9), "úsek \(i) je vodorovný nebo svislý")
        }
    }
}

test("Obdélník začatý uprostřed stěny") {
    let raw = wobblyStroke([Vec2(2, 0), Vec2(4, 0.05), Vec2(4, 3), Vec2(0, 3.1), Vec2(0.05, 0), Vec2(1.95, 0.03)])
    guard let r = recognizer.recognize(raw) else { return check(false, "nerozpoznáno") }
    check(r.closed, "uzavřený")
    check(r.points.count == 4, "4 rohy, je \(r.points.count)")
}

test("Obdélník se zaoblenými rohy") {
    // Rohy „uříznuté“ o 15 cm – jako když tužka v rohu nezastaví.
    let c: Double = 0.15
    let raw = wobblyStroke([Vec2(c, 0), Vec2(4 - c, 0), Vec2(4, c), Vec2(4, 3 - c), Vec2(4 - c, 3), Vec2(c, 3),
                            Vec2(0, 3 - c), Vec2(0, c), Vec2(c, 0.02)], stepsPerSegment: 20)
    guard let r = recognizer.recognize(raw) else { return check(false, "nerozpoznáno") }
    check(r.closed, "uzavřený")
    check(r.points.count == 4, "4 rohy, je \(r.points.count)")
    if r.points.count == 4 {
        let xs = r.points.map(\.x).sorted(), ys = r.points.map(\.y).sorted()
        check(near(xs.first!, 0, 0.05) && near(xs.last!, 4, 0.05), "x rohů 0 a 4")
        check(near(ys.first!, 0, 0.05) && near(ys.last!, 3, 0.05), "y rohů 0 a 3")
    }
}

test("Tvar L (otevřený) → 3 body") {
    let raw = wobblyStroke([Vec2(0, 0), Vec2(3, 0), Vec2(3, 2)])
    guard let r = recognizer.recognize(raw) else { return check(false, "nerozpoznáno") }
    check(!r.closed, "otevřený")
    check(r.points.count == 3, "3 body, je \(r.points.count)")
    if r.points.count == 3 {
        check(near(r.points[1].x, r.points[2].x, 1e-9) && near(r.points[0].y, r.points[1].y, 1e-9), "pravý úhel v rohu")
    }
}

test("Ťuknutí (krátký tah) se nerozpozná jako čára") {
    check(recognizer.recognize([Vec2(1, 1), Vec2(1.05, 1.02)]) == nil, "tap → nil")
}

test("Přidání obdélníku do výkresu a místnost s plochou") {
    var plan = Plan(name: "Test")
    let pts = [Vec2(0, 0), Vec2(4, 0), Vec2(4, 3), Vec2(0, 3)]
    let res = plan.addPolyline(pts, locks: [0, .pi / 2, 0, .pi / 2], closed: true, kind: .wall, snapRadius: 0.2)
    check(plan.nodes.count == 4, "4 body")
    check(plan.edges.count == 4, "4 čáry")
    check(res.newNodeIDs.count == 4, "4 nové body")
    let a = PlanAnalysis(plan: plan)
    check(a.rooms.count == 1, "1 místnost, je \(a.rooms.count)")
    if let room = a.rooms.first {
        check(near(room.area, 12), "plocha 12 m², je \(room.area)")
    }
}

test("Kalibrace prvním měřením a dopočet dalších stěn") {
    var plan = Plan(name: "Test")
    // Náčrt v „náhodném“ měřítku: 400 × 300 jednotek, skutečnost 4,00 × 3,00 m.
    _ = plan.addPolyline([Vec2(0, 0), Vec2(8, 0), Vec2(8, 6), Vec2(0, 6)], locks: [0, .pi / 2, 0, .pi / 2],
                         closed: true, kind: .wall, snapRadius: 0.2)
    let e0 = plan.edges[0].id
    guard let out = MeasurementWorkflow.assign(4.0, source: .bosch, to: e0, in: &plan) else { return check(false, "nepřiřazeno") }
    check(out.calibrationFactor != nil && near(out.calibrationFactor!, 0.5), "faktor kalibrace 0,5")
    let a1 = PlanAnalysis(plan: plan)
    check(near(a1.lengths[plan.edges[1].id]!, 3.0), "druhá stěna dopočtena na 3 m (odhad)")

    // Druhá stěna je ve skutečnosti 3,2 m.
    let next = MeasurementWorkflow.nextEdge(after: e0, in: plan)
    check(next == plan.edges[1].id, "další stěna navazuje")
    MeasurementWorkflow.assign(3.2, source: .bosch, to: plan.edges[1].id, in: &plan)
    let a2 = PlanAnalysis(plan: plan)
    check(near(a2.lengths[plan.edges[0].id]!, 4.0), "první stěna drží 4 m")
    check(near(a2.lengths[plan.edges[1].id]!, 3.2), "druhá stěna 3,2 m")
    check(near(a2.lengths[plan.edges[3].id]!, 3.2), "protější stěna se přizpůsobila na 3,2 m")
    check(a2.conflicts.isEmpty, "bez rozporů")
    check(near(a2.rooms.first?.area ?? 0, 12.8), "plocha 12,8 m²")
}

test("Rozpor měření v uzavřeném obrysu se ukáže") {
    var plan = Plan(name: "Test")
    _ = plan.addPolyline([Vec2(0, 0), Vec2(4, 0), Vec2(4, 3), Vec2(0, 3)], locks: [0, .pi / 2, 0, .pi / 2],
                         closed: true, kind: .wall, snapRadius: 0.2)
    let ids = plan.edges.map(\.id)
    MeasurementWorkflow.assign(4.00, source: .bosch, to: ids[0], in: &plan)
    MeasurementWorkflow.assign(3.00, source: .bosch, to: ids[1], in: &plan)
    MeasurementWorkflow.assign(4.05, source: .bosch, to: ids[2], in: &plan)
    let a = PlanAnalysis(plan: plan)
    check(!a.conflicts.isEmpty, "rozpor nalezen")
}

test("Konec nové čáry na stávající stěně ji rozdělí (příčka)") {
    var plan = Plan(name: "Test")
    _ = plan.addPolyline([Vec2(0, 0), Vec2(4, 0), Vec2(4, 3), Vec2(0, 3)], locks: [0, .pi / 2, 0, .pi / 2],
                         closed: true, kind: .wall, snapRadius: 0.2)
    _ = plan.addPolyline([Vec2(2.02, 0.05), Vec2(2.0, 2.95)], locks: [.pi / 2], closed: false, kind: .wall, snapRadius: 0.2)
    check(plan.nodes.count == 6, "6 bodů, je \(plan.nodes.count)")
    check(plan.edges.count == 7, "7 čar, je \(plan.edges.count)")
    let a = PlanAnalysis(plan: plan)
    check(a.rooms.count == 2, "2 místnosti, je \(a.rooms.count)")
    check(near(a.totalArea, 12, 0.05), "celková plocha 12 m², je \(a.totalArea)")
}

test("Navázání na existující bod") {
    var plan = Plan(name: "Test")
    _ = plan.addPolyline([Vec2(0, 0), Vec2(4, 0)], locks: [0], closed: false, kind: .wall, snapRadius: 0.2)
    let res = plan.addPolyline([Vec2(4.1, 0.05), Vec2(4.1, 3)], locks: [.pi / 2], closed: false, kind: .wall, snapRadius: 0.2)
    check(plan.nodes.count == 3, "3 body")
    check(res.newNodeIDs.count == 1, "jen 1 nový bod")
    var p = plan
    ConstraintSolver().solve(&p, onlyMove: res.newNodeIDs)
    let corner = p.positions()[res.nodeIDs[0]]!
    let top = p.positions()[res.nodeIDs[1]]!
    check(near(corner.x, top.x, 1e-4), "nová stěna je svislá i po napojení")
}

test("Místnost tvaru L – plocha a popisek uvnitř") {
    var plan = Plan(name: "L")
    let pts = [Vec2(0, 0), Vec2(6, 0), Vec2(6, 2), Vec2(2, 2), Vec2(2, 5), Vec2(0, 5)]
    _ = plan.addPolyline(pts, locks: [0, .pi / 2, 0, .pi / 2, 0, .pi / 2], closed: true, kind: .wall, snapRadius: 0.2)
    let a = PlanAnalysis(plan: plan)
    check(a.rooms.count == 1, "1 místnost")
    if let r = a.rooms.first {
        check(near(r.area, 18), "plocha 18 m², je \(r.area)")
        check(Geometry.contains(r.polygon, r.centroid), "popisek uvnitř")
    }
}

test("Pomocné čáry netvoří místnosti") {
    var plan = Plan(name: "Test")
    _ = plan.addPolyline([Vec2(0, 0), Vec2(4, 0), Vec2(4, 3), Vec2(0, 3)], locks: [nil, nil, nil, nil],
                         closed: true, kind: .wall, snapRadius: 0.2)
    _ = plan.addPolyline([Vec2(0, 0), Vec2(4, 3)], locks: [nil], closed: false, kind: .aux, snapRadius: 0.2)
    let a = PlanAnalysis(plan: plan)
    check(a.rooms.count == 1, "pořád 1 místnost")
}

test("Sloučení bodů") {
    var plan = Plan(name: "Test")
    _ = plan.addPolyline([Vec2(0, 0), Vec2(4, 0), Vec2(4, 3)], locks: [0, .pi / 2], closed: false, kind: .wall, snapRadius: 0.2)
    _ = plan.addPolyline([Vec2(0, 3.5), Vec2(0, 0.6)], locks: [.pi / 2], closed: false, kind: .wall, snapRadius: 0.2)
    let first = plan.nodes[0].id
    let loose = plan.nodes.last!.id
    plan.mergeNode(loose, into: first)
    check(plan.nodes.count == 4, "4 body")
    check(plan.edges.count == 3, "3 čáry")
}

test("Jednotky a čtení vstupu") {
    check(Units.format(3.857, unit: .m) == "3,857 m", "m: \(Units.format(3.857, unit: .m))")
    check(Units.format(3.857, unit: .cm) == "385,7 cm", "cm")
    check(Units.format(3.857, unit: .mm) == "3857 mm", "mm")
    check(Units.formatArea(12.3456) == "12,35 m²", "plocha")
    check(near(Units.parse("3,857", unit: .m) ?? 0, 3.857, 1e-9), "parse m")
    check(near(Units.parse("385,7", unit: .cm) ?? 0, 3.857, 1e-9), "parse cm")
    check(near(Units.parse("3857 mm", unit: .m) ?? 0, 3.857, 1e-9), "parse s jednotkou")
    check(near(Units.parse("2.5m", unit: .mm) ?? 0, 2.5, 1e-9), "parse m s tečkou")
    check(Units.parse("abc", unit: .m) == nil, "nesmysl → nil")
    check(Units.parse("-3", unit: .m) == nil, "záporné → nil")
}

test("Bosch: dekódování paketu s měřením") {
    // Paket zachycený u GLM 120 C, displej ukazoval 0,305 m.
    let pkt: [UInt8] = [0xC0, 0x55, 0x10, 0x06, 0x00, 0x00, 0x00, 0x2C, 0x43, 0x9C, 0x3E, 0, 0, 0, 0, 0, 0, 0, 0, 0x36]
    if case .distance(let d) = BoschProtocol.parse(pkt) {
        check(near(d, 0.3052, 1e-4), "0,305 m, je \(d)")
    } else {
        check(false, "měla být vzdálenost")
    }
    var notReady = pkt
    notReady[3] = 0x02
    check(BoschProtocol.parse(notReady) == .notReady, "laser se zapíná → notReady")
    check(BoschProtocol.parse([0x00, 0x00, 0x82]) == .unknown, "jiný paket → unknown")
    // 4,000 m = 0x40800000
    let four: [UInt8] = [0xC0, 0x55, 0x10, 0x06, 0, 0, 0, 0x00, 0x00, 0x80, 0x40, 0]
    check(BoschProtocol.parse(four) == .distance(4.0), "4,000 m")
    check(BoschProtocol.hex([0xC0, 0x55, 0x0A]) == "C0 55 0A", "hex")
    check(BoschProtocol.looksLikeBosch(name: "GLM 50-27 CG"), "jméno GLM")
    check(!BoschProtocol.looksLikeBosch(name: "AirPods"), "AirPods ne")
}

test("DXF export") {
    var plan = Plan(name: "Test")
    _ = plan.addPolyline([Vec2(0, 0), Vec2(4, 0), Vec2(4, 3), Vec2(0, 3)], locks: [0, .pi / 2, 0, .pi / 2],
                         closed: true, kind: .wall, snapRadius: 0.2)
    MeasurementWorkflow.assign(4.0, source: .manual, to: plan.edges[0].id, in: &plan)
    let dxf = DXFExporter().export(plan: plan)
    check(dxf.hasPrefix("0\r\nSECTION"), "začátek")
    check(dxf.hasSuffix("0\r\nEOF\r\n"), "konec")
    check(dxf.components(separatedBy: "\r\nLINE\r\n").count - 1 == 4, "4 čáry")
    check(dxf.contains("\r\n4000\r\n"), "kóta 4000 mm")
    check(dxf.contains("12,00 m2"), "plocha místnosti")
    // Párový formát: sudé řádky musí být celočíselné kódy.
    let lines = dxf.components(separatedBy: "\r\n").dropLast()
    check(lines.count % 2 == 0, "sudý počet řádků")
    var codesOK = true
    for (i, l) in lines.enumerated() where i % 2 == 0 && Int(l) == nil { codesOK = false }
    check(codesOK, "kódy skupin jsou čísla")
}

test("Uložení a načtení projektu (JSON)") {
    var plan = Plan(name: "Byt 2+1")
    _ = plan.addPolyline([Vec2(0, 0), Vec2(4, 0), Vec2(4, 3)], locks: [0, .pi / 2], closed: false, kind: .wall, snapRadius: 0.2)
    plan.edges[0].measured = 4
    plan.edges[0].source = .bosch
    let enc = JSONEncoder()
    enc.dateEncodingStrategy = .iso8601
    let dec = JSONDecoder()
    dec.dateDecodingStrategy = .iso8601
    do {
        let data = try enc.encode(plan)
        let back = try dec.decode(Plan.self, from: data)
        check(back.nodes == plan.nodes && back.edges == plan.edges && back.name == plan.name, "shodné po načtení")
    } catch {
        check(false, "chyba: \(error)")
    }
}

test("Výkon řešiče: 60 místností") {
    var plan = Plan(name: "Velký")
    for i in 0..<60 {
        let ox = Double(i % 10) * 5, oy = Double(i / 10) * 5
        _ = plan.addPolyline([Vec2(ox, oy), Vec2(ox + 4, oy), Vec2(ox + 4, oy + 3), Vec2(ox, oy + 3)],
                             locks: [0, .pi / 2, 0, .pi / 2], closed: true, kind: .wall, snapRadius: 0.05)
    }
    for e in plan.edges.indices where e % 2 == 0 { plan.edges[e].measured = 4.1 }
    let start = Date()
    let rep = ConstraintSolver().solve(&plan, fixed: [plan.nodes[0].id])
    let ms = Date().timeIntervalSince(start) * 1000
    print("   řešič: \(rep.iterations) iterací, \(String(format: "%.1f", ms)) ms, chyba \(rep.maxLengthError)")
    check(rep.converged, "konvergoval")
    check(ms < 500, "rychlost < 500 ms")
}

test("Starší soubor bez otvorů a místností se načte") {
    let json = """
    {"id":"6F9619FF-8B86-D011-B42D-00C04FC964FF","name":"Starý","created":"2026-12-01T10:00:00Z",
     "modified":"2026-12-01T10:00:00Z","nodes":[],"edges":[],"note":"","formatVersion":1}
    """
    let dec = JSONDecoder()
    dec.dateDecodingStrategy = .iso8601
    do {
        let p = try dec.decode(Plan.self, from: Data(json.utf8))
        check(p.name == "Starý" && p.openings.isEmpty && p.roomInfos.isEmpty, "načteno")
    } catch {
        check(false, "chyba: \(error)")
    }
}

func roomPlan() -> Plan {
    var plan = Plan(name: "Místnost")
    _ = plan.addPolyline([Vec2(0, 0), Vec2(6, 0), Vec2(6, 4), Vec2(0, 4)], locks: [0, .pi / 2, 0, .pi / 2],
                         closed: true, kind: .wall, snapRadius: 0.2)
    return plan
}

test("Otvor: poloha od začátku i od konce stěny") {
    let e = PlanEdge(a: UUID(), b: UUID(), kind: .wall)
    var o = Opening(edgeID: e.id, kind: .window, offset: 1.0, width: 1.2)
    check(near(o.startFromA(edgeLength: 6), 1.0), "od začátku")
    o.fromEnd = true
    check(near(o.startFromA(edgeLength: 6), 3.8), "od konce: 6 − 1 − 1,2 = 3,8")
    o.offset = 10
    check(near(o.startFromA(edgeLength: 6), 0), "oříznuto do stěny")
    check(o.height == 1.5 && o.sill == 0.9, "výchozí výška a parapet okna")
}

test("Otvor přejde při rozdělení stěny na správnou polovinu") {
    var plan = roomPlan()
    let wall = plan.edges[0].id
    plan.openings.append(Opening(edgeID: wall, kind: .door, offset: 4.0, width: 0.8))
    _ = plan.addPolyline([Vec2(3, 0.05), Vec2(3, 4)], locks: [.pi / 2], closed: false, kind: .wall, snapRadius: 0.2)
    guard let o = plan.openings.first else { return check(false, "otvor zmizel") }
    check(o.edgeID != wall, "přeřazen na novou stěnu")
    check(near(o.offset, 1.0, 1e-6), "odsazení přepočteno na 1,0 m, je \(o.offset)")
    let a = PlanAnalysis(plan: plan)
    if let g = a.openings[o.id] {
        check(near(g.p1.x, 4.0, 1e-6) && near(g.p2.x, 4.8, 1e-6), "poloha zachována")
    } else {
        check(false, "geometrie otvoru")
    }
}

test("Smazání stěny smaže její otvory") {
    var plan = roomPlan()
    let wall = plan.edges[0].id
    plan.openings.append(Opening(edgeID: wall, kind: .window, offset: 1, width: 1.2))
    plan.deleteEdge(wall)
    check(plan.openings.isEmpty, "otvor smazán")
}

test("Dveře: závěs a otevírání") {
    let g = OpeningGeometry(p1: Vec2(1, 0), p2: Vec2(1.8, 0), direction: Vec2(1, 0), normal: Vec2(0, 1), width: 0.8)
    let d0 = g.door(swing: 0)
    check(d0.hinge == Vec2(1, 0) && near(d0.openEnd.y, 0.8), "swing 0")
    let d3 = g.door(swing: 3)
    check(d3.hinge == Vec2(1.8, 0) && near(d3.openEnd.y, -0.8), "swing 3")
}

test("Místnosti: číslování a zachování názvu po přidání příčky") {
    var plan = roomPlan()
    plan.syncRoomInfos()
    check(plan.roomInfos.count == 1 && plan.roomInfos[0].number == "1", "první místnost má číslo 1")
    plan.roomInfos[0].name = "Obývací pokoj"
    plan.roomInfos[0].height = 2.6
    plan.roomInfos[0].anchor = Vec2(1, 2) // kotva v levé části
    _ = plan.addPolyline([Vec2(4, 0.05), Vec2(4, 3.95)], locks: [.pi / 2], closed: false, kind: .wall, snapRadius: 0.2)
    plan.syncRoomInfos()
    let a = PlanAnalysis(plan: plan)
    check(a.rooms.count == 2, "2 místnosti")
    let left = a.room(containing: Vec2(1, 2))
    let right = a.room(containing: Vec2(5, 2))
    check(left?.info?.name == "Obývací pokoj", "levá si nechala název")
    check(right?.info?.number == "2", "pravá dostala číslo 2, má \(right?.info?.number ?? "nic")")
    check(near(left?.volume ?? 0, 16 * 2.6), "objem levé 41,6 m³")
    check(near(left?.perimeter ?? 0, 16), "obvod levé 16 m")
    // Opakovaná synchronizace nic nemění.
    var again = plan
    check(again.syncRoomInfos() == false, "synchronizace je stabilní")
}

test("Místnost: zaniklá bez údajů se smaže, pojmenovaná zůstane") {
    var plan = roomPlan()
    plan.syncRoomInfos()
    plan.deleteEdge(plan.edges[0].id)
    plan.syncRoomInfos()
    check(plan.roomInfos.isEmpty, "prázdný údaj smazán")
    var named = roomPlan()
    named.syncRoomInfos()
    named.roomInfos[0].name = "Kuchyň"
    let removed = named.edges[0]
    named.deleteEdge(removed.id)
    named.syncRoomInfos()
    check(named.roomInfos.count == 1, "pojmenovaný údaj zůstal")
    // Stěna se vrátí → místnost dostane zpět název.
    _ = named.addPolyline([Vec2(0, 0), Vec2(6, 0)], locks: [0], closed: false, kind: .wall, snapRadius: 0.2)
    named.syncRoomInfos()
    check(PlanAnalysis(plan: named).rooms.first?.info?.name == "Kuchyň", "název se vrátil")
}

test("DXF s otvory a místnostmi") {
    var plan = roomPlan()
    plan.syncRoomInfos()
    plan.roomInfos[0].name = "Kuchyň"
    plan.openings.append(Opening(edgeID: plan.edges[0].id, kind: .door, offset: 1, width: 0.8))
    plan.openings.append(Opening(edgeID: plan.edges[1].id, kind: .window, offset: 1, width: 1.2))
    let dxf = DXFExporter().export(plan: plan)
    check(dxf.contains("\r\nARC\r\n"), "oblouk dveří")
    check(dxf.contains("\r\nOTVORY\r\n"), "hladina otvorů")
    check(dxf.contains("1 Kuchyň"), "název místnosti")
    check(dxf.contains("800/1970"), "popis dveří")
    // Stěna s dveřmi je rozdělená na 2 úseky: 4 stěny + 2 navíc = 6 úseček na hladině STENY.
    let wallLines = dxf.components(separatedBy: "\r\nLINE\r\n8\r\nSTENY\r\n").count - 1
    check(wallLines == 6, "stěny přerušené otvory, úseček \(wallLines)")
    check(dxf.contains("ANSI_1250"), "kódová stránka")
    let data = DXFExporter().exportData(plan: plan)
    // „ň“ je ve Windows-1250 bajt 0xF2 (vlastní převod, funguje i na Linuxu).
    check(data.contains(0xF2) && !data.contains(0xC5), "DXF ve Windows-1250")
}

test("Kódování Windows-1250") {
    check(CP1250.encode("čřžý") == [0xE8, 0xF8, 0x9E, 0xFD], "malá písmena")
    check(CP1250.encode("ČŘŽÝ") == [0xC8, 0xD8, 0x8E, 0xDD], "velká písmena")
    check(CP1250.encode("c\u{30C}") == [0xE8], "rozložené č")
    check(CP1250.encode("a🏠") == [0x61, 0x3F], "znak mimo kódovou stránku")
}

/// Kontrola struktury DWG: hlavička, CRC sekcí, mapa objektů a CRC každého objektu.
func verifyDWG(_ d: [UInt8]) -> (ok: Bool, objects: Int, problem: String) {
    func rl(_ i: Int) -> Int { Int(d[i]) | Int(d[i + 1]) << 8 | Int(d[i + 2]) << 16 | Int(d[i + 3]) << 24 }
    func rs(_ i: Int) -> Int { Int(d[i]) | Int(d[i + 1]) << 8 }
    guard d.count > 200, Array(d[0..<6]) == Array("AC1015".utf8) else { return (false, 0, "verze") }
    let sections = rl(21)
    guard sections == 6 else { return (false, 0, "počet sekcí") }
    let crcPos = 25 + sections * 9
    let headerCRC = DWGCRC.compute(Array(d[0..<crcPos]), seed: 0) ^ 0x8461
    guard rs(crcPos) == Int(headerCRC) else { return (false, 0, "CRC hlavičky") }
    var records: [Int: (Int, Int)] = [:]
    for i in 0..<sections {
        let r = 25 + i * 9
        records[Int(d[r])] = (rl(r + 1), rl(r + 5))
    }
    // Proměnné a třídy: sentinel, velikost, data, CRC.
    for n in [0, 1] {
        guard let (addr, size) = records[n], addr + size <= d.count else { return (false, 0, "sekce \(n)") }
        let dataSize = rl(addr + 16)
        guard 16 + 4 + dataSize + 2 + 16 == size else { return (false, 0, "velikost sekce \(n)") }
        let crc = DWGCRC.compute(Array(d[(addr + 16)..<(addr + 20 + dataSize)]), seed: 0xC0C1)
        guard rs(addr + 20 + dataSize) == Int(crc) else { return (false, 0, "CRC sekce \(n)") }
    }
    // Mapa objektů
    guard let (mapAddr, mapSize) = records[2] else { return (false, 0, "mapa") }
    var p = mapAddr
    var count = 0
    while p < mapAddr + mapSize {
        let size = Int(d[p]) << 8 | Int(d[p + 1])
        let crc = DWGCRC.compute(Array(d[p..<(p + size)]), seed: 0xC0C1)
        guard Int(d[p + size]) << 8 | Int(d[p + size + 1]) == Int(crc) else { return (false, count, "CRC mapy") }
        if size == 2 { break }
        var q = p + 2, handle = 0, address = 0
        func mc() -> Int {
            var value = 0, shift = 0
            while true {
                let b = Int(d[q]); q += 1
                if b & 0x80 == 0 {
                    value |= (b & 0x3F) << shift
                    return b & 0x40 != 0 ? -value : value
                }
                value |= (b & 0x7F) << shift
                shift += 7
            }
        }
        while q < p + size {
            handle += mc(); address += mc()
            // Objekt: MS velikost + data + CRC
            let ms = rs(address)
            guard ms < 0x8000, address + 2 + ms + 2 <= d.count else { return (false, count, "velikost objektu \(handle)") }
            let ocrc = DWGCRC.compute(Array(d[address..<(address + 2 + ms)]), seed: 0xC0C1)
            guard rs(address + 2 + ms) == Int(ocrc) else { return (false, count, "CRC objektu \(handle)") }
            count += 1
        }
        p += size + 2
    }
    return (true, count, "")
}

test("DWG export (AutoCAD 2000)") {
    var plan = roomPlan()
    plan.syncRoomInfos()
    plan.roomInfos[0].name = "Kuchyň"
    plan.openings.append(Opening(edgeID: plan.edges[0].id, kind: .door, offset: 1, width: 0.8))
    let drawing = CADDrawingBuilder().build(plan: plan)
    let dwg = [UInt8](DWGExporter().export(plan: plan))
    let r = verifyDWG(dwg)
    check(r.ok, "struktura DWG: \(r.problem)")
    // 34 pevných objektů (handly 0x01–0x24 bez 0x04 a 0x13) + 5 hladin + prvky výkresu
    check(r.objects == 34 + 5 + drawing.entities.count, "počet objektů \(r.objects)")
    check(dwg[19] == 28, "kódová stránka ANSI_1250")
    // Prázdný výkres i velký výkres (mapa objektů přes víc stránek)
    let empty = verifyDWG([UInt8](DWGExporter().export(plan: Plan(name: "Prázdný"))))
    check(empty.ok && empty.objects == 39, "prázdný výkres: \(empty.problem) \(empty.objects)")
    var big = Plan(name: "Velký")
    for i in 0..<10 {
        for j in 0..<8 {
            let x = Double(i) * 4, y = Double(j) * 3
            _ = big.addPolyline([Vec2(x, y), Vec2(x + 4, y), Vec2(x + 4, y + 3), Vec2(x, y + 3)],
                                locks: [0, .pi / 2, 0, .pi / 2], closed: true, kind: .wall, snapRadius: 0.05)
        }
    }
    big.syncRoomInfos()
    let bigDWG = [UInt8](DWGExporter().export(plan: big))
    let bigResult = verifyDWG(bigDWG)
    let bigCount = 39 + CADDrawingBuilder().build(plan: big).entities.count
    check(bigResult.ok && bigResult.objects == bigCount, "velký výkres: \(bigResult.problem) \(bigResult.objects)/\(bigCount)")
}

print("\nVýsledek: \(passed) kontrol prošlo, \(failures) selhalo.")
exit(failures == 0 ? 0 : 1)

import Foundation

// Vytvoří ukázkový výkres a uloží ho jako DXF a DWG do zadané složky.
// Slouží k ověření exportů v CAD programech:  ./Testy/vzorove-exporty.sh /cesta/ke/slozce

let outDir = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "."

var plan = Plan(name: "Vzorový byt")
// Byt 2+kk: obývací pokoj s kuchyní, ložnice, koupelna, chodba
_ = plan.addPolyline([Vec2(0, 0), Vec2(7.2, 0), Vec2(7.2, 5.4), Vec2(0, 5.4)], locks: [0, .pi / 2, 0, .pi / 2],
                     closed: true, kind: .wall, snapRadius: 0.1)
_ = plan.addPolyline([Vec2(4.2, 0), Vec2(4.2, 5.4)], locks: [.pi / 2], closed: false, kind: .wall, snapRadius: 0.1)
_ = plan.addPolyline([Vec2(4.2, 3.6), Vec2(7.2, 3.6)], locks: [0], closed: false, kind: .wall, snapRadius: 0.1)
_ = plan.addPolyline([Vec2(0, 0), Vec2(4.2, 5.4)], locks: [nil], closed: false, kind: .aux, snapRadius: 0.1)
for i in plan.edges.indices where plan.edges[i].kind == .wall {
    plan.edges[i].measured = plan.length(of: plan.edges[i])
}
plan.syncRoomInfos()
let names = ["Obývací pokoj + kk", "Ložnice", "Koupelna"]
for (i, n) in names.enumerated() where i < plan.roomInfos.count {
    plan.roomInfos[i].name = n
    plan.roomInfos[i].height = 2.62
}
// Otvory
if let top = plan.edges.first(where: { e in
    let a = plan.position(e.a)!, b = plan.position(e.b)!
    return abs(a.y) < 1e-6 && abs(b.y) < 1e-6 && min(a.x, b.x) < 1
}) {
    var w = Opening(edgeID: top.id, kind: .window, offset: 1.2, width: 1.5)
    w.measured = ["width", "offset"]
    plan.openings.append(w)
}
if let mid = plan.edges.first(where: { e in
    let a = plan.position(e.a)!, b = plan.position(e.b)!
    return abs(a.x - 4.2) < 1e-6 && abs(b.x - 4.2) < 1e-6 && max(a.y, b.y) <= 3.6 + 1e-6
}) {
    plan.openings.append(Opening(edgeID: mid.id, kind: .door, offset: 1.0, width: 0.8))
}

let dxf = DXFExporter().exportData(plan: plan)
try! dxf.write(to: URL(fileURLWithPath: outDir + "/vzor.dxf"))
print("vzor.dxf: \(dxf.count) bajtů")

let dwg = DWGExporter().export(plan: plan)
try! dwg.write(to: URL(fileURLWithPath: outDir + "/vzor.dwg"))
print("vzor.dwg: \(dwg.count) bajtů")

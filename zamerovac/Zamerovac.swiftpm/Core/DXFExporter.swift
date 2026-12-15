import Foundation

/// Export do DXF (AutoCAD R12, ASCII) – otevře ho AutoCAD, ProgeCAD, BricsCAD,
/// ArchiCAD, LibreCAD, DraftSight… Souřadnice jsou v milimetrech, osa y nahoru.
///
/// Obsah výkresu (hladiny, čáry, texty) připravuje `CADDrawingBuilder`, stejně jako pro DWG.
struct DXFExporter {
    var builder = CADDrawingBuilder()

    func export(plan: Plan) -> String {
        export(drawing: builder.build(plan: plan))
    }

    func export(drawing: CADDrawing) -> String {
        var out: [String] = []

        func pair(_ code: Int, _ value: String) {
            out.append(String(code))
            out.append(value)
        }
        func num(_ v: Double) -> String { String(format: "%.4f", v) }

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
        pair(0, "TABLE"); pair(2, "LAYER"); pair(70, String(drawing.layers.count))
        for layer in drawing.layers {
            pair(0, "LAYER"); pair(2, layer.name); pair(70, "0"); pair(62, String(layer.color)); pair(6, "CONTINUOUS")
        }
        pair(0, "ENDTAB")
        pair(0, "ENDSEC")

        // ENTITIES
        pair(0, "SECTION"); pair(2, "ENTITIES")
        for e in drawing.entities {
            switch e {
            case .line(let layer, let a, let b):
                pair(0, "LINE"); pair(8, layer)
                pair(10, num(a.x)); pair(20, num(a.y)); pair(30, "0.0")
                pair(11, num(b.x)); pair(21, num(b.y)); pair(31, "0.0")
            case .arc(let layer, let c, let r, let start, let end):
                pair(0, "ARC"); pair(8, layer)
                pair(10, num(c.x)); pair(20, num(c.y)); pair(30, "0.0")
                pair(40, num(r))
                pair(50, num(start)); pair(51, num(end))
            case .text(let layer, let s, let p, let height, let angle):
                pair(0, "TEXT"); pair(8, layer)
                pair(10, num(p.x)); pair(20, num(p.y)); pair(30, "0.0")
                pair(40, num(height)); pair(1, s); pair(50, num(angle))
                pair(72, "1")
                pair(11, num(p.x)); pair(21, num(p.y)); pair(31, "0.0")
            }
        }
        pair(0, "ENDSEC")
        pair(0, "EOF")
        return out.joined(separator: "\r\n") + "\r\n"
    }

    /// DXF jako bajty v kódování Windows-1250 (česká diakritika v AutoCADu a spol.).
    func exportData(plan: Plan) -> Data {
        Data(CP1250.encode(export(plan: plan)))
    }
}

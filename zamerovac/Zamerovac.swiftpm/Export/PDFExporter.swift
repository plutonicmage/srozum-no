import UIKit

/// Výkres do PDF (A4 na šířku) v nejbližším vhodném měřítku 1:20 … 1:1000.
enum PDFExporter {
    static let pageSize = CGSize(width: 842, height: 595) // A4 na šířku v bodech (1/72")
    static let scales: [Double] = [20, 25, 50, 75, 100, 150, 200, 250, 500, 1000]

    /// Bodů na metr skutečnosti při měřítku 1:n.
    static func pointsPerMeter(scale n: Double) -> Double {
        (1000 / n) * 72 / 25.4
    }

    static func export(plan: Plan, unit: LengthUnit) -> Data {
        let analysis = PlanAnalysis(plan: plan)
        let margin: CGFloat = 28
        let titleHeight: CGFloat = 54
        let drawArea = CGRect(x: margin, y: margin,
                              width: pageSize.width - 2 * margin,
                              height: pageSize.height - 2 * margin - titleHeight)

        // Volba měřítka
        var chosen: Double?
        var ppm = 100.0
        var center = Vec2(0, 0)
        if let b = plan.bounds {
            let pad = 0.6 // místo na popisky (m)
            let w = b.max.x - b.min.x + 2 * pad
            let h = b.max.y - b.min.y + 2 * pad
            center = (b.min + b.max) / 2
            for n in scales {
                let p = pointsPerMeter(scale: n)
                if w * p <= Double(drawArea.width) && h * p <= Double(drawArea.height) {
                    chosen = n
                    ppm = p
                    break
                }
            }
            if chosen == nil {
                ppm = min(Double(drawArea.width) / w, Double(drawArea.height) / h)
            }
        }
        let viewport = Viewport(scale: ppm,
                                offset: CGPoint(x: drawArea.midX - CGFloat(center.x * ppm),
                                                y: drawArea.midY - CGFloat(center.y * ppm)))

        let format = UIGraphicsPDFRendererFormat()
        format.documentInfo = [
            kCGPDFContextTitle as String: plan.name,
            kCGPDFContextCreator as String: "Zaměřovač"
        ]
        let renderer = UIGraphicsPDFRenderer(bounds: CGRect(origin: .zero, size: pageSize), format: format)
        return renderer.pdfData { context in
            context.beginPage()
            let ctx = context.cgContext

            // Výkres
            ctx.saveGState()
            ctx.clip(to: drawArea)
            PlanRenderer(plan: plan, analysis: analysis, unit: unit)
                .draw(in: ctx, bounds: drawArea, viewport: viewport, options: .print())
            ctx.restoreGState()

            // Rámeček a popisové pole
            ctx.setStrokeColor(UIColor.black.cgColor)
            ctx.setLineWidth(0.8)
            ctx.stroke(CGRect(x: margin, y: margin, width: pageSize.width - 2 * margin, height: pageSize.height - 2 * margin))
            let titleRect = CGRect(x: margin, y: pageSize.height - margin - titleHeight,
                                   width: pageSize.width - 2 * margin, height: titleHeight)
            ctx.move(to: CGPoint(x: titleRect.minX, y: titleRect.minY))
            ctx.addLine(to: CGPoint(x: titleRect.maxX, y: titleRect.minY))
            ctx.strokePath()

            let dateFormatter = DateFormatter()
            dateFormatter.locale = Locale(identifier: "cs_CZ")
            dateFormatter.dateStyle = .medium
            let scaleText = chosen.map { "Měřítko 1:\(Int($0))" } ?? "Bez měřítka (přizpůsobeno stránce)"
            let measured = plan.walls.filter { $0.measured != nil }.count
            let unitName: String
            switch unit {
            case .m: unitName = "metrech"
            case .cm: unitName = "centimetrech"
            case .mm: unitName = "milimetrech"
            }

            let titleFont = UIFont.systemFont(ofSize: 14, weight: .bold)
            let small = UIFont.systemFont(ofSize: 8.5)
            NSAttributedString(string: plan.name, attributes: [.font: titleFont, .foregroundColor: UIColor.black])
                .draw(at: CGPoint(x: titleRect.minX + 10, y: titleRect.minY + 8))
            let line2 = "Zaměřeno: \(dateFormatter.string(from: plan.modified))   ·   Stěny změřené: \(measured)/\(plan.walls.count)   ·   Plocha místností: \(Units.formatArea(analysis.totalArea))"
            NSAttributedString(string: line2, attributes: [.font: small, .foregroundColor: UIColor.darkGray])
                .draw(at: CGPoint(x: titleRect.minX + 10, y: titleRect.minY + 30))
            let right = "\(scaleText)\nDélky v \(unitName), ≈ = nezměřeno (odhad)"
            let para = NSMutableParagraphStyle()
            para.alignment = .right
            NSAttributedString(string: right, attributes: [.font: small, .foregroundColor: UIColor.black, .paragraphStyle: para])
                .draw(in: CGRect(x: titleRect.maxX - 330, y: titleRect.minY + 10, width: 320, height: 40))

            // Grafické měřítko
            if chosen != nil {
                let barMeters: Double = ppm * 5 <= 200 ? 5 : 1
                let px = CGFloat(barMeters * ppm)
                let x0 = titleRect.midX - px / 2
                let y0 = titleRect.minY + 36
                ctx.setLineWidth(1)
                ctx.move(to: CGPoint(x: x0, y: y0 - 4))
                ctx.addLine(to: CGPoint(x: x0, y: y0))
                ctx.addLine(to: CGPoint(x: x0 + px, y: y0))
                ctx.addLine(to: CGPoint(x: x0 + px, y: y0 - 4))
                ctx.strokePath()
                NSAttributedString(string: "\(Int(barMeters)) m", attributes: [.font: small, .foregroundColor: UIColor.black])
                    .draw(at: CGPoint(x: x0 + px + 4, y: y0 - 7))
            }

            // Další strana: výkaz místností a výpis otvorů
            if !analysis.rooms.isEmpty || !plan.openings.isEmpty {
                var y = margin
                let bottom = pageSize.height - margin
                func newPage() {
                    context.beginPage()
                }
                newPage()
                NSAttributedString(string: plan.name, attributes: [.font: titleFont, .foregroundColor: UIColor.black])
                    .draw(at: CGPoint(x: margin, y: y))
                y += 28

                let u = unit.title
                if !analysis.rooms.isEmpty {
                    let rooms = analysis.rooms.sorted { a, b in
                        let na = a.info?.number ?? "", nb = b.info?.number ?? ""
                        if let ia = Int(na), let ib = Int(nb) { return ia < ib }
                        return na.localizedStandardCompare(nb) == .orderedAscending
                    }
                    var rows: [[String]] = []
                    for r in rooms {
                        rows.append([
                            r.info?.number ?? "",
                            r.info?.name ?? "",
                            Units.number(r.area, decimals: 2),
                            Units.number(r.perimeter, decimals: 2),
                            r.info?.height.map { Units.format($0, unit: unit, withUnit: false) } ?? "",
                            r.volume.map { Units.number($0, decimals: 2) } ?? ""
                        ])
                    }
                    let totalVolume = rooms.compactMap { $0.volume }.reduce(0, +)
                    let footer = ["", "Celkem", Units.number(analysis.totalArea, decimals: 2), "", "",
                                  totalVolume > 0 ? Units.number(totalVolume, decimals: 2) : ""]
                    y = drawTable(title: "Výkaz místností",
                                  headers: ["Č.", "Název", "Plocha [m²]", "Obvod [m]", "Sv. výška [\(u)]", "Objem [m³]"],
                                  widths: [50, 250, 100, 90, 100, 96],
                                  rightAligned: [2, 3, 4, 5], rows: rows, footer: footer,
                                  x: margin, y: y, top: margin, bottom: bottom, newPage: newPage, ctx: ctx)
                    y += 24
                }

                if !plan.openings.isEmpty {
                    var rows: [[String]] = []
                    for (i, op) in plan.openings.enumerated() {
                        var where_ = ""
                        if let g = analysis.openings[op.id] {
                            let sides = [g.center + g.normal * 0.15, g.center - g.normal * 0.15].map { p -> String in
                                guard let r = analysis.room(containing: p) else { return "venku" }
                                let t = r.title
                                return t.isEmpty ? "místnost" : t
                            }
                            where_ = sides.joined(separator: " / ")
                        }
                        let missing = OpeningField.fields(for: op.kind).filter { !op.measured.contains($0.rawValue) }
                        rows.append([
                            String(i + 1),
                            op.kind.title,
                            where_,
                            Units.format(op.width, unit: unit, withUnit: false),
                            op.height.map { Units.format($0, unit: unit, withUnit: false) } ?? "",
                            op.kind == .window ? (op.sill.map { Units.format($0, unit: unit, withUnit: false) } ?? "") : "",
                            missing.isEmpty ? "ano" : "odhad"
                        ])
                    }
                    _ = drawTable(title: "Výpis otvorů",
                                  headers: ["Č.", "Druh", "Mezi místnostmi", "Šířka [\(u)]", "Výška [\(u)]", "Parapet [\(u)]", "Změřeno"],
                                  widths: [40, 70, 266, 80, 80, 80, 70],
                                  rightAligned: [3, 4, 5], rows: rows, footer: nil,
                                  x: margin, y: y, top: margin, bottom: bottom, newPage: newPage, ctx: ctx)
                }
            }
        }
    }

    /// Jednoduchá tabulka; při nedostatku místa pokračuje na další straně.
    private static func drawTable(title: String, headers: [String], widths: [CGFloat], rightAligned: Set<Int>,
                                  rows: [[String]], footer: [String]?, x: CGFloat, y startY: CGFloat,
                                  top: CGFloat, bottom: CGFloat, newPage: () -> Void, ctx: CGContext) -> CGFloat {
        let rowH: CGFloat = 15
        let font = UIFont.systemFont(ofSize: 8.5)
        let bold = UIFont.systemFont(ofSize: 8.5, weight: .bold)
        let titleFont = UIFont.systemFont(ofSize: 11, weight: .bold)
        let total = widths.reduce(0, +)
        var y = startY

        func cells(_ values: [String], font: UIFont, at yy: CGFloat) {
            var cx = x
            for (i, v) in values.enumerated() where i < widths.count {
                let para = NSMutableParagraphStyle()
                para.alignment = rightAligned.contains(i) ? .right : .left
                para.lineBreakMode = .byTruncatingTail
                NSAttributedString(string: v, attributes: [.font: font, .foregroundColor: UIColor.black, .paragraphStyle: para])
                    .draw(in: CGRect(x: cx + 4, y: yy + 3, width: widths[i] - 8, height: rowH - 3))
                cx += widths[i]
            }
        }
        func rule(_ yy: CGFloat, width: CGFloat) {
            ctx.setStrokeColor(UIColor.black.cgColor)
            ctx.setLineWidth(width)
            ctx.move(to: CGPoint(x: x, y: yy))
            ctx.addLine(to: CGPoint(x: x + total, y: yy))
            ctx.strokePath()
        }
        func header() {
            cells(headers, font: bold, at: y)
            y += rowH
            rule(y, width: 0.8)
        }

        if y + rowH * 4 > bottom {
            newPage()
            y = top
        }
        NSAttributedString(string: title, attributes: [.font: titleFont, .foregroundColor: UIColor.black])
            .draw(at: CGPoint(x: x, y: y))
        y += 20
        header()
        for r in rows {
            if y + rowH > bottom {
                newPage()
                y = top
                header()
            }
            cells(r, font: font, at: y)
            y += rowH
            rule(y, width: 0.2)
        }
        if let footer {
            if y + rowH > bottom {
                newPage()
                y = top
            }
            cells(footer, font: bold, at: y)
            y += rowH
            rule(y, width: 0.8)
        }
        return y
    }
}

/// Zápis exportovaných souborů do dočasné složky (pak se sdílí).
enum Exports {
    static func safeName(_ name: String) -> String {
        let bad = CharacterSet(charactersIn: "/\\:?%*|\"<>")
        let cleaned = name.components(separatedBy: bad).joined(separator: "-").trimmingCharacters(in: .whitespaces)
        return cleaned.isEmpty ? "vykres" : cleaned
    }

    static func write(_ data: Data, name: String, ext: String) -> URL? {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("export", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let url = dir.appendingPathComponent("\(safeName(name)).\(ext)")
        do {
            try data.write(to: url, options: .atomic)
            return url
        } catch {
            return nil
        }
    }
}

struct ShareItem: Identifiable {
    let id = UUID()
    let urls: [URL]
}

/// Systémové sdílení (Uložit do Souborů, AirDrop, Mail…).
struct ActivityView: UIViewControllerRepresentable {
    let items: [Any]

    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: items, applicationActivities: nil)
    }

    func updateUIViewController(_ controller: UIActivityViewController, context: Context) {}
}

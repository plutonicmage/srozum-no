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
        }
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

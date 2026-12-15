import Foundation

/// Jednotka pro zobrazení a ruční zadávání délek. Vnitřně se vše ukládá v metrech.
enum LengthUnit: String, CaseIterable, Codable, Identifiable {
    case m
    case cm
    case mm

    var id: String { rawValue }

    var title: String { rawValue }

    /// Kolik jednotek je v jednom metru.
    var perMeter: Double {
        switch self {
        case .m: return 1
        case .cm: return 100
        case .mm: return 1000
        }
    }

    var decimals: Int {
        switch self {
        case .m: return 3
        case .cm: return 1
        case .mm: return 0
        }
    }
}

enum Units {
    /// Číslo s desetinnou čárkou (česky).
    static func number(_ v: Double, decimals: Int) -> String {
        let s = String(format: "%.\(decimals)f", v)
        return s.replacingOccurrences(of: ".", with: ",")
    }

    /// Délka v metrech → text, např. „3,857 m“, „385,7 cm“, „3857 mm“.
    static func format(_ meters: Double, unit: LengthUnit, withUnit: Bool = true) -> String {
        let s = number(meters * unit.perMeter, decimals: unit.decimals)
        return withUnit ? "\(s) \(unit.title)" : s
    }

    static func formatArea(_ m2: Double) -> String {
        "\(number(m2, decimals: 2)) m²"
    }

    /// Text → délka v metrech. Přijímá desetinnou čárku i tečku
    /// a volitelnou jednotku na konci („3,85 m“, „385 cm“, „3850mm“).
    static func parse(_ text: String, unit: LengthUnit) -> Double? {
        var t = text.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        t = t.replacingOccurrences(of: " ", with: "")
        t = t.replacingOccurrences(of: "\u{00A0}", with: "")
        var u = unit
        for candidate in [LengthUnit.mm, .cm, .m] where t.hasSuffix(candidate.rawValue) {
            u = candidate
            t = String(t.dropLast(candidate.rawValue.count))
            break
        }
        t = t.replacingOccurrences(of: ",", with: ".")
        guard let v = Double(t), v.isFinite, v > 0 else { return nil }
        return v / u.perMeter
    }
}

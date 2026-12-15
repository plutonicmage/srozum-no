import Foundation

/// Protokol laserových dálkoměrů Bosch (GLM 50 C, GLM 50-27 C/CG, GLM 120 C / 400 C
/// a příbuzné modely) přes Bluetooth Low Energy.
///
/// - Služba a charakteristika mají pevná UUID níže; charakteristika slouží pro zápis
///   příkazů i pro příjem dat (indikace).
/// - Po zapnutí indikací se zapíše příkaz „auto sync“; měřák pak sám posílá
///   každé nové měření.
/// - Paket s měřením začíná `C0 55 10 06`, délka je float32 (little endian)
///   v metrech na bajtech 7–10.
enum BoschProtocol {
    static let serviceUUID = "02A6C0D0-0451-4000-B000-FB3210111989"
    static let characteristicUUID = "02A6C0D1-0451-4000-B000-FB3210111989"

    /// Starší modely (např. GLM 100 C) používají jiný, tzv. MT protokol s touto službou.
    /// Aplikace ji zatím jen rozpozná a zapíše do logu.
    static let legacyMTServiceUUID = "00005301-0000-0041-5253-534F46540000"

    /// Zapne automatické posílání měření.
    static let enableAutoSync: [UInt8] = [0xC0, 0x55, 0x02, 0x01, 0x00, 0x1A]

    /// Vzdálené spuštění laseru / měření (experimentální; u některých modelů
    /// první zápis zapne laser a druhý změří).
    static let remoteTrigger: [UInt8] = [0xC0, 0x56, 0x01, 0x00, 0x1E]

    /// Podle jména zařízení odhadne, zda jde o měřák Bosch.
    static func looksLikeBosch(name: String?) -> Bool {
        guard let n = name?.uppercased() else { return false }
        return n.hasPrefix("GLM") || n.hasPrefix("PLR") || n.contains("BOSCH") || n.hasPrefix("ZAMO") || n.hasPrefix("GLR")
    }

    enum Message: Equatable {
        /// Naměřená vzdálenost v metrech.
        case distance(Double)
        /// Paket s měřením, ale data zatím nejsou platná (např. laser se právě zapnul).
        case notReady
        /// Neznámý paket (do logu).
        case unknown
    }

    static func parse(_ bytes: [UInt8]) -> Message {
        guard bytes.count >= 4, bytes[0] == 0xC0, bytes[1] == 0x55, bytes[2] == 0x10 else {
            return .unknown
        }
        guard bytes[3] == 0x06 else { return .notReady }
        guard bytes.count >= 11 else { return .unknown }
        let raw = UInt32(bytes[7]) | (UInt32(bytes[8]) << 8) | (UInt32(bytes[9]) << 16) | (UInt32(bytes[10]) << 24)
        let value = Double(Float(bitPattern: raw))
        guard value.isFinite, value > 0, value < 1000 else { return .unknown }
        return .distance(value)
    }

    static func hex(_ bytes: [UInt8]) -> String {
        bytes.map { String(format: "%02X", $0) }.joined(separator: " ")
    }
}

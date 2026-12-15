import Foundation

/// Export do nativního DWG ve verzi AutoCAD 2000 (AC1015).
///
/// Formát R2000 je nekomprimovaný a dobře popsaný (Open Design Alliance: „Open Design
/// Specification for .dwg files“), proto ho jde zapsat přímo, bez knihoven. Otevřou ho
/// všechny verze AutoCADu od 2000, BricsCAD, ProgeCAD, DraftSight, ZWCAD, ArchiCAD…
///
/// Výkres obsahuje jen to nejnutnější: tabulky (hladiny, typy čar, styl textu, kótovací
/// styl, pohled), slovníky (rozvržení Model a Layout1, styl multičáry, styly tisku)
/// a v modelovém prostoru čáry, oblouky a texty z `CADDrawingBuilder`. Jednotky jsou mm.
struct DWGExporter {
    var builder = CADDrawingBuilder()
    /// Datum vytvoření, které se zapíše do výkresu.
    var date = Date()

    func export(plan: Plan) -> Data {
        export(drawing: builder.build(plan: plan), title: plan.name)
    }

    func export(drawing: CADDrawing, title: String = "") -> Data {
        var w = DWGFileWriter(drawing: drawing, date: date)
        return Data(w.write())
    }
}

// MARK: - Bitový zápis

/// Bitový proud DWG: bity se zapisují od nejvyššího bitu bajtu.
struct DWGBits {
    private(set) var bytes: [UInt8] = []
    private(set) var bitCount = 0

    mutating func bit(_ b: Bool) {
        if bitCount % 8 == 0 { bytes.append(0) }
        if b { bytes[bytes.count - 1] |= UInt8(0x80 >> (bitCount % 8)) }
        bitCount += 1
    }

    mutating func bits(_ value: UInt64, count: Int) {
        for i in stride(from: count - 1, through: 0, by: -1) {
            bit((value >> UInt64(i)) & 1 == 1)
        }
    }

    /// Přepíše už zapsané bity (např. velikost objektu doplněná dodatečně).
    mutating func overwrite(at position: Int, value: UInt64, count: Int) {
        for i in 0..<count {
            let p = position + i
            let mask = UInt8(0x80 >> (p % 8))
            if (value >> UInt64(count - 1 - i)) & 1 == 1 {
                bytes[p / 8] |= mask
            } else {
                bytes[p / 8] &= ~mask
            }
        }
    }

    // Základní typy (názvy podle specifikace DWG)
    mutating func B(_ v: Bool) { bit(v) }
    mutating func BB(_ v: Int) { bits(UInt64(v & 3), count: 2) }
    mutating func RC(_ v: UInt8) { bits(UInt64(v), count: 8) }
    mutating func RS(_ v: UInt16) { RC(UInt8(v & 0xFF)); RC(UInt8(v >> 8)) }
    mutating func RL(_ v: UInt32) { RS(UInt16(v & 0xFFFF)); RS(UInt16(v >> 16)) }
    mutating func RD(_ v: Double) {
        let b = v.bitPattern
        for i in 0..<8 { RC(UInt8((b >> UInt64(8 * i)) & 0xFF)) }
    }

    /// Bitshort: 00 = RS, 01 = RC, 10 = 0, 11 = 256.
    mutating func BS(_ v: Int) {
        let u = UInt16(truncatingIfNeeded: v)
        if u == 0 { BB(2) }
        else if u == 256 { BB(3) }
        else if u < 256 { BB(1); RC(UInt8(u)) }
        else { BB(0); RS(u) }
    }

    /// Bitlong: 00 = RL, 01 = RC, 10 = 0.
    mutating func BL(_ v: Int) {
        let u = UInt32(truncatingIfNeeded: v)
        if u == 0 { BB(2) }
        else if u < 256 { BB(1); RC(UInt8(u)) }
        else { BB(0); RL(u) }
    }

    /// Bitdouble: 00 = RD, 01 = 1.0, 10 = 0.0.
    mutating func BD(_ v: Double) {
        if v == 0 && v.sign == .plus { BB(2) }
        else if v == 1 { BB(1) }
        else { BB(0); RD(v) }
    }

    /// Double s výchozí hodnotou: 00 = výchozí, 11 = celé RD.
    mutating func DD(_ v: Double, default d: Double) {
        if v.bitPattern == d.bitPattern { BB(0) } else { BB(3); RD(v) }
    }

    /// Tloušťka (R2000+): 1 = nulová.
    mutating func BT(_ v: Double) {
        if v == 0 { B(true) } else { B(false); BD(v) }
    }

    /// Vytažení (R2000+): 1 = (0, 0, 1).
    mutating func BEdefault() { B(true) }

    mutating func RD2(_ x: Double, _ y: Double) { RD(x); RD(y) }
    mutating func BD2(_ x: Double, _ y: Double) { BD(x); BD(y) }
    mutating func BD3(_ x: Double, _ y: Double, _ z: Double) { BD(x); BD(y); BD(z) }

    /// Barva (R2000: jen index; 256 = DLE HLADINY).
    mutating func CMC(_ index: Int) { BS(index) }

    /// Text v kódové stránce výkresu (Windows-1250), délka včetně koncové nuly.
    mutating func TV(_ s: String) {
        let b = CP1250.encode(s)
        if b.isEmpty { BS(0); return }
        BS(b.count + 1)
        for c in b { RC(c) }
        RC(0)
    }

    /// Odkaz na objekt: kód (2 měkké vlastnictví, 3 tvrdé vlastnictví, 4 měkký ukazatel,
    /// 5 tvrdý ukazatel, 0 = vlastní handle), délka a bajty big-endian.
    mutating func H(_ code: Int, _ value: UInt32) {
        var v = value
        var b: [UInt8] = []
        while v > 0 { b.insert(UInt8(v & 0xFF), at: 0); v >>= 8 }
        RC(UInt8((code & 0xF) << 4 | b.count))
        for c in b { RC(c) }
    }

    mutating func timestamp(_ t: DWGTime) { BL(t.days); BL(t.ms) }
}

/// Datum v DWG: juliánský den a milisekundy od půlnoci.
struct DWGTime {
    var days: Int
    var ms: Int

    init(_ date: Date) {
        let t = date.timeIntervalSince1970
        let d = floor(t / 86400)
        days = Int(d) + 2_440_588
        ms = Int((t - d * 86400) * 1000)
    }
}

/// Kontrolní součet DWG (CRC-16, polynom 0xA001).
enum DWGCRC {
    private static let table: [UInt16] = (0..<256).map { i -> UInt16 in
        var c = UInt16(i)
        for _ in 0..<8 { c = (c & 1) != 0 ? (c >> 1) ^ 0xA001 : c >> 1 }
        return c
    }

    static func compute(_ data: ArraySlice<UInt8>, seed: UInt16) -> UInt16 {
        var dx = seed
        for byte in data {
            let al = byte ^ UInt8(dx & 0xFF)
            dx = (dx >> 8) ^ table[Int(al)]
        }
        return dx
    }

    static func compute(_ data: [UInt8], seed: UInt16) -> UInt16 {
        compute(data[...], seed: seed)
    }
}

/// Zápis po bajtech (hlavička souboru, sekce).
private extension Array where Element == UInt8 {
    mutating func rc(_ v: UInt8) { append(v) }
    mutating func rs(_ v: UInt16) { append(UInt8(v & 0xFF)); append(UInt8(v >> 8)) }
    mutating func rl(_ v: UInt32) { rs(UInt16(v & 0xFFFF)); rs(UInt16(v >> 16)) }
    mutating func rl(_ v: Int) { rl(UInt32(truncatingIfNeeded: v)) }
    mutating func patchRL(at i: Int, _ v: Int) {
        let u = UInt32(truncatingIfNeeded: v)
        self[i] = UInt8(u & 0xFF); self[i + 1] = UInt8((u >> 8) & 0xFF)
        self[i + 2] = UInt8((u >> 16) & 0xFF); self[i + 3] = UInt8(u >> 24)
    }

    /// Modulární znak (7 bitů na bajt, poslední bajt nese znaménko v bitu 0x40).
    mutating func mc(_ value: Int) {
        let negative = value < 0
        var v = Swift.abs(value)
        while true {
            if v < 0x40 {
                append(UInt8(v) | (negative ? 0x40 : 0))
                return
            }
            append(UInt8(v & 0x7F) | 0x80)
            v >>= 7
        }
    }
}

// MARK: - Sestavení souboru

private enum Sentinel {
    static let headerEnd: [UInt8] = [0x95, 0xA0, 0x4E, 0x28, 0x99, 0x82, 0x1A, 0xE5, 0x5E, 0x41, 0xE0, 0x5F, 0x9D, 0x3A, 0x4D, 0x00]
    static let thumbnailBegin: [UInt8] = [0x1F, 0x25, 0x6D, 0x07, 0xD4, 0x36, 0x28, 0x28, 0x9D, 0x57, 0xCA, 0x3F, 0x9D, 0x44, 0x10, 0x2B]
    static let thumbnailEnd: [UInt8] = [0xE0, 0xDA, 0x92, 0xF8, 0x2B, 0xC9, 0xD7, 0xD7, 0x62, 0xA8, 0x35, 0xC0, 0x62, 0xBB, 0xEF, 0xD4]
    static let variablesBegin: [UInt8] = [0xCF, 0x7B, 0x1F, 0x23, 0xFD, 0xDE, 0x38, 0xA9, 0x5F, 0x7C, 0x68, 0xB8, 0x4E, 0x6D, 0x33, 0x5F]
    static let variablesEnd: [UInt8] = [0x30, 0x84, 0xE0, 0xDC, 0x02, 0x21, 0xC7, 0x56, 0xA0, 0x83, 0x97, 0x47, 0xB1, 0x92, 0xCC, 0xA0]
    static let classesBegin: [UInt8] = [0x8D, 0xA1, 0xC4, 0xB8, 0xC4, 0xA9, 0xF8, 0xC5, 0xC0, 0xDC, 0xF4, 0x5F, 0xE7, 0xCF, 0xB6, 0x8A]
    static let classesEnd: [UInt8] = [0x72, 0x5E, 0x3B, 0x47, 0x3B, 0x56, 0x07, 0x3A, 0x3F, 0x23, 0x0B, 0xA0, 0x18, 0x30, 0x49, 0x75]
    static let secondHeaderBegin: [UInt8] = [0xD4, 0x7B, 0x21, 0xCE, 0x28, 0x93, 0x9F, 0xBF, 0x53, 0x24, 0x40, 0x09, 0x12, 0x3C, 0xAA, 0x01]
    static let secondHeaderEnd: [UInt8] = [0x2B, 0x84, 0xDE, 0x31, 0xD7, 0x6C, 0x60, 0x40, 0xAC, 0xDB, 0xBF, 0xF6, 0xED, 0xC3, 0x55, 0xFE]
}

/// Typy objektů DWG (pevná čísla) a třídy (od 500).
private enum T {
    static let text = 1, block = 4, endblk = 5, arc = 17, line = 19
    static let dictionary = 42
    static let blockControl = 48, blockHeader = 49, layerControl = 50, layer = 51
    static let styleControl = 52, style = 53, ltypeControl = 56, ltype = 57
    static let viewControl = 60, ucsControl = 62, vportControl = 64, vport = 65
    static let appidControl = 66, appid = 67, dimstyleControl = 68, dimstyle = 69
    static let vxControl = 70, mlinestyle = 73
    // Třídy (sekce CLASSES)
    static let dictionaryWithDefault = 500, placeholder = 501, layout = 502
}

/// Pevně přidělené handly (jako v prázdném výkresu AutoCADu).
private enum Hd {
    static let blockControl: UInt32 = 0x01, layerControl: UInt32 = 0x02, styleControl: UInt32 = 0x03
    static let ltypeControl: UInt32 = 0x05, viewControl: UInt32 = 0x06, ucsControl: UInt32 = 0x07
    static let vportControl: UInt32 = 0x08, appidControl: UInt32 = 0x09, dimstyleControl: UInt32 = 0x0A
    static let vxControl: UInt32 = 0x0B
    static let namedObjects: UInt32 = 0x0C, groupDict: UInt32 = 0x0D
    static let plotStyleDict: UInt32 = 0x0E, plotStyleNormal: UInt32 = 0x0F
    static let layer0: UInt32 = 0x10, styleStandard: UInt32 = 0x11, appidACAD: UInt32 = 0x12
    static let ltypeByBlock: UInt32 = 0x14, ltypeByLayer: UInt32 = 0x15, ltypeContinuous: UInt32 = 0x16
    static let mlinestyleDict: UInt32 = 0x17, mlinestyleStandard: UInt32 = 0x18
    static let plotSettingsDict: UInt32 = 0x19, layoutDict: UInt32 = 0x1A
    static let paperSpace: UInt32 = 0x1B, layout1: UInt32 = 0x1C
    static let modelSpace: UInt32 = 0x1D, layoutModel: UInt32 = 0x1E
    static let paperBlock: UInt32 = 0x1F, paperEndblk: UInt32 = 0x20
    static let modelBlock: UInt32 = 0x21, modelEndblk: UInt32 = 0x22
    static let dimstyleStandard: UInt32 = 0x23, vportActive: UInt32 = 0x24
    static let firstLayer: UInt32 = 0x25
}

private struct DWGFileWriter {
    let drawing: CADDrawing
    let created: DWGTime
    /// Objekty podle handlu: bajty od MS po CRC.
    var objects: [(handle: UInt32, bytes: [UInt8])] = []
    var layerHandles: [String: UInt32] = [:]
    var entityHandles: [UInt32] = []
    var handseed: UInt32 = 0

    // Verze, kterou výkres hlásí (AutoCAD 2000).
    let dwgVersion: UInt8 = 0x17
    let maintVersion: UInt8 = 0x06
    /// Kódová stránka ANSI_1250 (číslování DWG).
    let codepage: UInt16 = 28

    init(drawing: CADDrawing, date: Date) {
        self.drawing = drawing
        self.created = DWGTime(date)
    }

    // MARK: Pomocníci pro objekty

    /// Sestaví objekt: MS velikost, bitový proud (typ, bitsize, handle, EED, data, odkazy), CRC.
    func assemble(type: Int, handle: UInt32,
                  data: (inout DWGBits) -> Void,
                  refs: (inout DWGBits) -> Void) -> [UInt8] {
        var s = DWGBits()
        s.BS(type)
        let sizePos = s.bitCount
        s.RL(0)
        s.H(0, handle)
        s.BS(0) // žádná rozšířená data (EED)
        data(&s)
        let bitsize = s.bitCount
        refs(&s)
        // RL = 4 bajty little-endian, každý zapsaný od nejvyššího bitu.
        for i in 0..<4 {
            s.overwrite(at: sizePos + 8 * i, value: (UInt64(bitsize) >> UInt64(8 * i)) & 0xFF, count: 8)
        }

        var out: [UInt8] = []
        let size = s.bytes.count
        if size < 0x8000 {
            out.rs(UInt16(size))
        } else {
            out.rs(UInt16(size & 0x7FFF) | 0x8000)
            out.rs(UInt16(size >> 15))
        }
        out.append(contentsOf: s.bytes)
        out.rs(DWGCRC.compute(out, seed: 0xC0C1))
        return out
    }

    /// Negrafický objekt (slovník, tabulka, záznam tabulky…).
    mutating func object(type: Int, handle: UInt32, owner: UInt32, reactors: [UInt32] = [],
                         data: (inout DWGBits) -> Void = { _ in },
                         refs: (inout DWGBits) -> Void = { _ in }) {
        let bytes = assemble(type: type, handle: handle, data: { s in
            s.BL(reactors.count)
            data(&s)
        }, refs: { s in
            s.H(4, owner)
            for r in reactors { s.H(4, r) }
            s.H(3, 0) // bez rozšiřujícího slovníku
            refs(&s)
        })
        objects.append((handle, bytes))
    }

    /// Záznam tabulky: jméno a příznaky, odkaz na xref (žádný).
    mutating func tableEntry(type: Int, handle: UInt32, owner: UInt32, name: String,
                             data: (inout DWGBits) -> Void = { _ in },
                             refs: (inout DWGBits) -> Void = { _ in }) {
        object(type: type, handle: handle, owner: owner, data: { s in
            s.TV(name)
            s.B(true)   // 64: záznam je používán
            s.BS(0)     // xrefindex + 1
            s.B(false)  // není z xrefu
            data(&s)
        }, refs: { s in
            s.H(5, 0)
            refs(&s)
        })
    }

    /// Řídicí objekt tabulky se seznamem záznamů.
    mutating func control(type: Int, handle: UInt32, entries: [UInt32],
                          data: (inout DWGBits) -> Void = { _ in },
                          extra: (inout DWGBits) -> Void = { _ in }) {
        object(type: type, handle: handle, owner: 0, data: { s in
            s.BL(entries.count)
            data(&s)
        }, refs: { s in
            for e in entries { s.H(2, e) }
            extra(&s)
        })
    }

    /// Slovník (jméno → objekt).
    mutating func dictionary(handle: UInt32, owner: UInt32, items: [(String, UInt32)], type: Int = T.dictionary,
                             defaultEntry: UInt32? = nil) {
        object(type: type, handle: handle, owner: owner, reactors: owner == 0 ? [] : [owner], data: { s in
            s.BL(items.count)
            s.BS(1)   // klonování: zachovat
            s.RC(0)   // není tvrdým vlastníkem
            for (name, _) in items { s.TV(name) }
        }, refs: { s in
            for (_, h) in items { s.H(2, h) }
            if let d = defaultEntry { s.H(5, d) }
        })
    }

    /// Grafický objekt v modelovém (mode 2) nebo výkresovém (mode 1) prostoru.
    mutating func entity(type: Int, handle: UInt32, mode: Int = 2, layer: UInt32,
                         prev: UInt32 = 0, next: UInt32 = 0,
                         data: (inout DWGBits) -> Void,
                         refs: (inout DWGBits) -> Void = { _ in }) {
        let bytes = assemble(type: type, handle: handle, data: { s in
            s.B(false)     // bez náhledu
            s.BB(mode)
            s.BL(0)        // reaktory
            s.B(false)     // odkazy na předchozí/další prvek jsou uvedeny
            s.CMC(256)     // barva DLE HLADINY
            s.BD(1.0)      // měřítko typu čáry
            s.BB(0)        // typ čáry DLE HLADINY
            s.BB(0)        // styl tisku DLE HLADINY
            s.BS(0)        // viditelný
            s.RC(29)       // tloušťka čáry DLE HLADINY
            data(&s)
        }, refs: { s in
            s.H(3, 0)      // bez rozšiřujícího slovníku
            s.H(4, prev)
            s.H(4, next)
            s.H(5, layer)
            refs(&s)
        })
        objects.append((handle, bytes))
    }

    // MARK: Obsah výkresu

    mutating func buildObjects() {
        let extents = drawing.extents ?? (CADPoint(x: 0, y: 0), CADPoint(x: 10000, y: 10000))

        // Hladiny výkresu a prvky (handly přidělené dopředu kvůli odkazům).
        var next = Hd.firstLayer
        var appLayers: [(CADLayer, UInt32)] = []
        for l in drawing.layers {
            appLayers.append((l, next)); layerHandles[l.name] = next; next += 1
        }
        next = max(next, 0x30)
        entityHandles = drawing.entities.indices.map { UInt32($0) + next }
        handseed = (entityHandles.last ?? next) + 1

        // Řídicí objekty tabulek
        control(type: T.blockControl, handle: Hd.blockControl, entries: [], extra: { s in
            s.H(3, Hd.modelSpace)
            s.H(3, Hd.paperSpace)
        })
        control(type: T.layerControl, handle: Hd.layerControl, entries: [Hd.layer0] + appLayers.map { $0.1 })
        control(type: T.styleControl, handle: Hd.styleControl, entries: [Hd.styleStandard])
        control(type: T.ltypeControl, handle: Hd.ltypeControl, entries: [Hd.ltypeContinuous], extra: { s in
            s.H(3, Hd.ltypeByBlock)
            s.H(3, Hd.ltypeByLayer)
        })
        control(type: T.viewControl, handle: Hd.viewControl, entries: [])
        control(type: T.ucsControl, handle: Hd.ucsControl, entries: [])
        control(type: T.vportControl, handle: Hd.vportControl, entries: [Hd.vportActive])
        control(type: T.appidControl, handle: Hd.appidControl, entries: [Hd.appidACAD])
        control(type: T.dimstyleControl, handle: Hd.dimstyleControl, entries: [Hd.dimstyleStandard],
                data: { s in s.RC(0) }) // žádné další handly
        control(type: T.vxControl, handle: Hd.vxControl, entries: [])

        // Slovníky
        dictionary(handle: Hd.namedObjects, owner: 0, items: [
            ("ACAD_GROUP", Hd.groupDict),
            ("ACAD_LAYOUT", Hd.layoutDict),
            ("ACAD_MLINESTYLE", Hd.mlinestyleDict),
            ("ACAD_PLOTSETTINGS", Hd.plotSettingsDict),
            ("ACAD_PLOTSTYLENAME", Hd.plotStyleDict),
        ])
        dictionary(handle: Hd.groupDict, owner: Hd.namedObjects, items: [])
        dictionary(handle: Hd.plotStyleDict, owner: Hd.namedObjects, items: [("Normal", Hd.plotStyleNormal)],
                   type: T.dictionaryWithDefault, defaultEntry: Hd.plotStyleNormal)
        object(type: T.placeholder, handle: Hd.plotStyleNormal, owner: Hd.plotStyleDict, reactors: [Hd.plotStyleDict])

        // Hladiny
        func addLayer(_ handle: UInt32, _ name: String, color: Int) {
            tableEntry(type: T.layer, handle: handle, owner: Hd.layerControl, name: name, data: { s in
                // zapnutá, nezmrazená, tiskne se, tloušťka čáry výchozí (31 << 5)
                s.BS(0x3F0)
                s.CMC(color)
            }, refs: { s in
                s.H(5, Hd.plotStyleNormal)
                s.H(5, Hd.ltypeContinuous)
            })
        }
        addLayer(Hd.layer0, "0", color: 7)
        for (l, h) in appLayers { addLayer(h, l.name, color: l.color) }

        // Styl textu
        tableEntry(type: T.style, handle: Hd.styleStandard, owner: Hd.styleControl, name: "Standard", data: { s in
            s.B(false)    // není soubor tvarů
            s.B(false)    // není svislý
            s.BD(0)       // pevná výška
            s.BD(1)       // šířkový faktor
            s.BD(0)       // sklon
            s.RC(0)       // generování
            s.BD(100)     // poslední výška
            s.TV("txt")
            s.TV("")
        })

        // Registrovaná aplikace
        tableEntry(type: T.appid, handle: Hd.appidACAD, owner: Hd.appidControl, name: "ACAD", data: { s in
            s.RC(0)
        })

        // Typy čar
        func ltype(_ handle: UInt32, _ name: String, _ description: String) {
            tableEntry(type: T.ltype, handle: handle, owner: Hd.ltypeControl, name: name, data: { s in
                s.TV(description)
                s.BD(0)            // délka vzoru
                s.RC(65)           // zarovnání „A“
                s.RC(0)            // bez čárek
                for _ in 0..<256 { s.RC(0) } // oblast textů
            })
        }
        ltype(Hd.ltypeByBlock, "ByBlock", "")
        ltype(Hd.ltypeByLayer, "ByLayer", "")
        ltype(Hd.ltypeContinuous, "Continuous", "Solid line")

        // Styl multičáry
        dictionary(handle: Hd.mlinestyleDict, owner: Hd.namedObjects, items: [("Standard", Hd.mlinestyleStandard)])
        object(type: T.mlinestyle, handle: Hd.mlinestyleStandard, owner: Hd.mlinestyleDict,
               reactors: [Hd.mlinestyleDict], data: { s in
            s.TV("Standard")
            s.TV("")
            s.BS(0)              // příznaky
            s.CMC(256)           // výplň
            s.BD(.pi / 2)
            s.BD(.pi / 2)
            s.RC(2)              // dvě čáry
            for offset in [0.5, -0.5] {
                s.BD(offset)
                s.CMC(256)
                s.BS(32767)      // typ čáry DLE HLADINY
            }
        })

        // Rozvržení (Model, Layout1) a bloky prostorů
        dictionary(handle: Hd.plotSettingsDict, owner: Hd.namedObjects, items: [])
        dictionary(handle: Hd.layoutDict, owner: Hd.namedObjects, items: [("Layout1", Hd.layout1), ("Model", Hd.layoutModel)])

        let first = entityHandles.first ?? 0
        let last = entityHandles.last ?? 0
        blockHeader(Hd.paperSpace, "*Paper_Space", block: Hd.paperBlock, endblk: Hd.paperEndblk,
                    first: 0, last: 0, layout: Hd.layout1)
        layout(Hd.layout1, name: "Layout1", tab: 1, flags: 0x2B0, plotType: 5, scaleType: 16,
               block: Hd.paperSpace, extents: nil)
        blockHeader(Hd.modelSpace, "*Model_Space", block: Hd.modelBlock, endblk: Hd.modelEndblk,
                    first: first, last: last, layout: Hd.layoutModel)
        layout(Hd.layoutModel, name: "Model", tab: 0, flags: 0x6B0, plotType: 1, scaleType: 0,
               block: Hd.modelSpace, extents: extents)

        entity(type: T.block, handle: Hd.paperBlock, mode: 1, layer: Hd.layer0, data: { s in s.TV("*Paper_Space") })
        entity(type: T.endblk, handle: Hd.paperEndblk, mode: 1, layer: Hd.layer0, data: { _ in })
        entity(type: T.block, handle: Hd.modelBlock, mode: 2, layer: Hd.layer0, data: { s in s.TV("*Model_Space") })
        entity(type: T.endblk, handle: Hd.modelEndblk, mode: 2, layer: Hd.layer0, data: { _ in })

        dimstyle()
        vport(extents: extents)

        // Prvky modelového prostoru, propojené do řetězu.
        for (i, e) in drawing.entities.enumerated() {
            let h = entityHandles[i]
            let prev: UInt32 = i > 0 ? entityHandles[i - 1] : 0
            let nextH: UInt32 = i + 1 < entityHandles.count ? entityHandles[i + 1] : 0
            let layer = layerHandles[e.layer] ?? Hd.layer0
            switch e {
            case .line(_, let a, let b):
                entity(type: T.line, handle: h, layer: layer, prev: prev, next: nextH, data: { s in
                    s.B(true)                 // z = 0
                    s.RD(a.x); s.DD(b.x, default: a.x)
                    s.RD(a.y); s.DD(b.y, default: a.y)
                    s.BT(0)
                    s.BEdefault()
                })
            case .arc(_, let c, let r, let start, let end):
                entity(type: T.arc, handle: h, layer: layer, prev: prev, next: nextH, data: { s in
                    s.BD3(c.x, c.y, 0)
                    s.BD(r)
                    s.BT(0)
                    s.BEdefault()
                    s.BD(Self.normalizedRadians(start))
                    s.BD(Self.normalizedRadians(end))
                })
            case .text(_, let value, let p, let height, let angle):
                let rotation = Self.normalizedRadians(angle)
                entity(type: T.text, handle: h, layer: layer, prev: prev, next: nextH, data: { s in
                    // Příznaky vynechaných hodnot: elevace, sklon, šířka, generování, svislé zarovnání.
                    var flags: UInt8 = 0x01 | 0x04 | 0x10 | 0x20 | 0x80
                    if rotation == 0 { flags |= 0x08 }
                    s.RC(flags)
                    s.RD2(p.x, p.y)              // vkládací bod
                    s.DD(p.x, default: p.x)      // bod zarovnání = vkládací bod
                    s.DD(p.y, default: p.y)
                    s.BEdefault()
                    s.BT(0)
                    if rotation != 0 { s.RD(rotation) }
                    s.RD(height)
                    s.TV(value)
                    s.BS(1)                      // vodorovně na střed
                }, refs: { s in
                    s.H(5, Hd.styleStandard)
                })
            }
        }
        objects.sort { $0.handle < $1.handle }
    }

    static func normalizedRadians(_ degrees: Double) -> Double {
        var r = (degrees * .pi / 180).truncatingRemainder(dividingBy: 2 * .pi)
        if r < 0 { r += 2 * .pi }
        if abs(r) < 1e-12 { r = 0 }
        return r
    }

    mutating func blockHeader(_ handle: UInt32, _ name: String, block: UInt32, endblk: UInt32,
                              first: UInt32, last: UInt32, layout: UInt32) {
        tableEntry(type: T.blockHeader, handle: handle, owner: Hd.blockControl, name: name, data: { s in
            s.B(false); s.B(false); s.B(false); s.B(false) // anonymní, atributy, xref, překrytí
            s.B(false)       // načtený xref
            s.BD3(0, 0, 0)   // základní bod
            s.TV("")         // cesta xrefu
            s.RC(0)          // žádné vložení
            s.TV("")         // popis
            s.BL(0)          // bez náhledu
        }, refs: { s in
            s.H(3, block)
            s.H(4, first)
            s.H(4, last)
            s.H(3, endblk)
            s.H(5, layout)
        })
    }

    mutating func layout(_ handle: UInt32, name: String, tab: Int, flags: Int, plotType: Int, scaleType: Int,
                         block: UInt32, extents: (min: CADPoint, max: CADPoint)?) {
        object(type: T.layout, handle: handle, owner: Hd.layoutDict, reactors: [Hd.layoutDict], data: { s in
            // Nastavení tisku
            s.TV("")                 // konfigurace tiskárny
            s.TV("none_device")
            s.BS(flags)
            s.BD(0); s.BD(0); s.BD(0); s.BD(0) // okraje
            s.BD(name == "Model" ? 297 : 0)    // papír A4 naležato (mm)
            s.BD(name == "Model" ? 210 : 0)
            s.TV(name == "Model" ? "ISO_A4_(297.00_x_210.00_MM)" : "")
            s.BD2(0, 0)              // počátek tisku
            s.BS(1)                  // jednotky papíru: mm
            s.BS(0)                  // otočení
            s.BS(plotType)           // 1 = rozsah výkresu, 5 = rozvržení
            s.BD2(0, 0); s.BD2(0, 0) // okno tisku
            s.TV("")                 // pojmenovaný pohled
            s.BD(1); s.BD(1)         // jednotky papíru / výkresu
            s.TV("")                 // styl tisku
            s.BS(scaleType)
            s.BD(1)                  // měřítko
            s.BD2(0, 0)
            // Rozvržení
            s.TV(name)
            s.BS(tab)
            s.BS(1)                  // příznaky
            s.BD3(0, 0, 0)           // INSBASE
            s.RD2(0, 0)              // LIMMIN
            s.RD2(420, 297)          // LIMMAX
            s.BD3(0, 0, 0); s.BD3(1, 0, 0); s.BD3(0, 1, 0) // USS
            s.BD(0)                  // výška USS
            s.BS(0)
            if let e = extents {
                s.BD3(e.min.x, e.min.y, 0); s.BD3(e.max.x, e.max.y, 0)
            } else {
                s.BD3(1e20, 1e20, 1e20); s.BD3(-1e20, -1e20, -1e20)
            }
        }, refs: { s in
            s.H(4, block)            // blok prostoru
            s.H(4, 0)                // aktivní výřez
            s.H(5, 0)                // základní USS
            s.H(5, 0)                // pojmenovaný USS
        })
    }

    mutating func dimstyle() {
        tableEntry(type: T.dimstyle, handle: Hd.dimstyleStandard, owner: Hd.dimstyleControl, name: "Standard", data: { s in
            // Hodnoty podle metrické šablony (výkres v mm, text 100 mm jako popisky půdorysu).
            s.TV(""); s.TV("")            // DIMPOST, DIMAPOST
            s.BD(1)                       // DIMSCALE
            s.BD(100)                     // DIMASZ
            s.BD(25)                      // DIMEXO
            s.BD(150)                     // DIMDLI
            s.BD(50)                      // DIMEXE
            s.BD(0); s.BD(0); s.BD(0); s.BD(0) // DIMRND, DIMDLE, DIMTP, DIMTM
            s.B(false); s.B(false)        // DIMTOL, DIMLIM
            s.B(false); s.B(false)        // DIMTIH, DIMTOH
            s.B(false); s.B(false)        // DIMSE1, DIMSE2
            s.BS(1)                       // DIMTAD nad čarou
            s.BS(8)                       // DIMZIN
            s.BS(0)                       // DIMAZIN
            s.BD(100)                     // DIMTXT
            s.BD(50)                      // DIMCEN
            s.BD(0)                       // DIMTSZ
            s.BD(0.03937007874)           // DIMALTF
            s.BD(1)                       // DIMLFAC
            s.BD(0)                       // DIMTVP
            s.BD(1)                       // DIMTFAC
            s.BD(25)                      // DIMGAP
            s.BD(0)                       // DIMALTRND
            s.B(false)                    // DIMALT
            s.BS(3)                       // DIMALTD
            s.B(true)                     // DIMTOFL
            s.B(false); s.B(false); s.B(false) // DIMSAH, DIMTIX, DIMSOXD
            s.CMC(0); s.CMC(0); s.CMC(0)  // barvy DLE BLOKU
            s.BS(0)                       // DIMADEC
            s.BS(0)                       // DIMDEC
            s.BS(0)                       // DIMTDEC
            s.BS(2)                       // DIMALTU
            s.BS(3)                       // DIMALTTD
            s.BS(0)                       // DIMAUNIT
            s.BS(0)                       // DIMFRAC
            s.BS(2)                       // DIMLUNIT desetinné
            s.BS(44)                      // DIMDSEP čárka
            s.BS(0)                       // DIMTMOVE
            s.BS(0)                       // DIMJUST
            s.B(false); s.B(false)        // DIMSD1, DIMSD2
            s.BS(0)                       // DIMTOLJ
            s.BS(8)                       // DIMTZIN
            s.BS(0); s.BS(0)              // DIMALTZ, DIMALTTZ
            s.B(false)                    // DIMUPT
            s.BS(3)                       // DIMATFIT
            s.BS(-2); s.BS(-2)            // DIMLWD, DIMLWE: DLE BLOKU
            s.B(false)                    // příznak 70
        }, refs: { s in
            s.H(5, Hd.styleStandard)      // DIMTXSTY
            s.H(5, 0); s.H(5, 0); s.H(5, 0); s.H(5, 0) // šipky: výchozí
        })
    }

    mutating func vport(extents: (min: CADPoint, max: CADPoint)) {
        let cx = (extents.min.x + extents.max.x) / 2
        let cy = (extents.min.y + extents.max.y) / 2
        let aspect = 1.5
        let w = max(extents.max.x - extents.min.x, 1000)
        let h = max(extents.max.y - extents.min.y, 1000)
        let viewHeight = max(h, w / aspect) * 1.1
        tableEntry(type: T.vport, handle: Hd.vportActive, owner: Hd.vportControl, name: "*Active", data: { s in
            s.BD(viewHeight)
            s.BD(viewHeight * aspect)
            s.RD2(cx, cy)                 // střed pohledu
            s.BD3(0, 0, 0)                // cíl
            s.BD3(0, 0, 1)                // směr
            s.BD(0)                       // natočení
            s.BD(50)                      // ohnisko
            s.BD(0); s.BD(0)              // ořezové roviny
            s.bits(0b0000, count: 4)      // režim pohledu
            s.RC(0)                       // vykreslování
            s.RD2(0, 0); s.RD2(1, 1)      // výřez přes celou obrazovku
            s.B(false)                    // UCSFOLLOW
            s.BS(1000)                    // hladkost oblouků
            s.B(true)                     // FASTZOOM
            s.BB(3)                       // ikona USS
            s.B(false)                    // mřížka
            s.RD2(100, 100)
            s.B(false)                    // krok
            s.B(false)
            s.BS(0)
            s.BD(0)
            s.RD2(0, 0)
            s.RD2(100, 100)
            s.B(false)                    // USS v počátku
            s.B(true)                     // USS podle výřezu
            s.BD3(0, 0, 0); s.BD3(1, 0, 0); s.BD3(0, 1, 0)
            s.BD(0)
            s.BS(0)
        }, refs: { s in
            s.H(5, 0)                     // pojmenovaný USS
            s.H(5, 0)                     // základní USS
        })
    }

    // MARK: Sekce

    func headerVariables(extents: (min: CADPoint, max: CADPoint)) -> [UInt8] {
        var s = DWGBits()
        s.BD(412148564080.0); s.BD(1); s.BD(1); s.BD(1)
        s.TV("m"); s.TV(""); s.TV(""); s.TV("")
        s.BL(24); s.BL(0)
        s.H(5, 0)                                   // aktuální pohled
        // DIMASO … PELLIPSE
        let flags: [Bool] = [true, true, false, false, true, true, false, true, false,
                             true, false, false, false, false, true, true, false, true, false, false]
        for f in flags { s.B(f) }
        s.BS(1)       // PROXYGRAPHICS
        s.BS(3020)    // TREEDEPTH
        s.BS(2)       // LUNITS desetinné
        s.BS(0)       // LUPREC (mm bez desetin)
        s.BS(0)       // AUNITS
        s.BS(0)       // AUPREC
        s.BS(1)       // ATTMODE
        s.BS(0)       // PDMODE
        for _ in 0..<5 { s.BS(0) } // USERI1–5
        s.BS(8)       // SPLINESEGS
        s.BS(6); s.BS(6); s.BS(6) // SURFU, SURFV, SURFTYPE
        s.BS(6); s.BS(6)          // SURFTAB1, SURFTAB2
        s.BS(6)       // SPLINETYPE
        s.BS(3)       // SHADEDGE
        s.BS(70)      // SHADEDIF
        s.BS(0)       // UNITMODE
        s.BS(64)      // MAXACTVP
        s.BS(4)       // ISOLINES
        s.BS(0)       // CMLJUST
        s.BS(50)      // TEXTQLTY
        s.BD(1)       // LTSCALE
        s.BD(100)     // TEXTSIZE
        s.BD(1)       // TRACEWID
        s.BD(1)       // SKETCHINC
        s.BD(0)       // FILLETRAD
        s.BD(0)       // THICKNESS
        s.BD(0)       // ANGBASE
        s.BD(0)       // PDSIZE
        s.BD(0)       // PLINEWID
        for _ in 0..<5 { s.BD(0) } // USERR1–5
        s.BD(0); s.BD(0); s.BD(0); s.BD(0) // CHAMFERA–D
        s.BD(0.5)     // FACETRES
        s.BD(20)      // CMLSCALE
        s.BD(1)       // CELTSCALE
        s.TV("acad")  // MENU
        s.timestamp(created)  // TDCREATE
        s.timestamp(created)  // TDUPDATE
        s.BL(0); s.BL(0)      // TDINDWG
        s.BL(0); s.BL(0)      // TDUSRTIMER
        s.CMC(256)            // CECOLOR
        s.H(0, handseed)      // HANDSEED
        s.H(5, Hd.layer0)             // CLAYER
        s.H(5, Hd.styleStandard)      // TEXTSTYLE
        s.H(5, Hd.ltypeByLayer)       // CELTYPE
        s.H(5, Hd.dimstyleStandard)   // DIMSTYLE
        s.H(5, Hd.mlinestyleStandard) // CMLSTYLE
        s.BD(0)                       // PSVPSCALE
        // Výkresový prostor
        s.BD3(0, 0, 0)                          // PINSBASE
        s.BD3(1e20, 1e20, 1e20)                 // PEXTMIN
        s.BD3(-1e20, -1e20, -1e20)              // PEXTMAX
        s.RD2(0, 0); s.RD2(420, 297)            // PLIMMIN, PLIMMAX
        s.BD(0)                                 // PELEVATION
        s.BD3(0, 0, 0); s.BD3(1, 0, 0); s.BD3(0, 1, 0) // PUCSORG, PUCSXDIR, PUCSYDIR
        s.H(5, 0)                               // PUCSNAME
        s.H(5, 0)                               // PUCSORTHOREF
        s.BS(0)                                 // PUCSORTHOVIEW
        s.H(5, 0)                               // PUCSBASE
        for _ in 0..<6 { s.BD3(0, 0, 0) }       // PUCSORGTOP…BACK
        // Modelový prostor
        s.BD3(0, 0, 0)                          // INSBASE
        s.BD3(extents.min.x, extents.min.y, 0)  // EXTMIN
        s.BD3(extents.max.x, extents.max.y, 0)  // EXTMAX
        s.RD2(extents.min.x, extents.min.y)     // LIMMIN
        s.RD2(extents.max.x, extents.max.y)     // LIMMAX
        s.BD(0)                                 // ELEVATION
        s.BD3(0, 0, 0); s.BD3(1, 0, 0); s.BD3(0, 1, 0)
        s.H(5, 0)                               // UCSNAME
        s.H(5, 0)                               // UCSORTHOREF
        s.BS(0)                                 // UCSORTHOVIEW
        s.H(5, 0)                               // UCSBASE
        for _ in 0..<6 { s.BD3(0, 0, 0) }
        s.TV(""); s.TV("")                      // DIMPOST, DIMAPOST
        // Kótování (stejné jako styl Standard)
        s.BD(1); s.BD(100); s.BD(25); s.BD(150); s.BD(50)  // DIMSCALE, DIMASZ, DIMEXO, DIMDLI, DIMEXE
        s.BD(0); s.BD(0); s.BD(0); s.BD(0)                  // DIMRND, DIMDLE, DIMTP, DIMTM
        s.B(false); s.B(false); s.B(false); s.B(false); s.B(false); s.B(false) // DIMTOL…DIMSE2
        s.BS(1); s.BS(8); s.BS(0)                           // DIMTAD, DIMZIN, DIMAZIN
        s.BD(100); s.BD(50); s.BD(0); s.BD(0.03937007874)   // DIMTXT, DIMCEN, DIMTSZ, DIMALTF
        s.BD(1); s.BD(0); s.BD(1); s.BD(25); s.BD(0)        // DIMLFAC, DIMTVP, DIMTFAC, DIMGAP, DIMALTRND
        s.B(false)                                          // DIMALT
        s.BS(3)                                             // DIMALTD
        s.B(true); s.B(false); s.B(false); s.B(false)       // DIMTOFL, DIMSAH, DIMTIX, DIMSOXD
        s.CMC(0); s.CMC(0); s.CMC(0)                        // DIMCLRD, DIMCLRE, DIMCLRT
        s.BS(0); s.BS(0); s.BS(0)                           // DIMADEC, DIMDEC, DIMTDEC
        s.BS(2); s.BS(3); s.BS(0); s.BS(0); s.BS(2)         // DIMALTU, DIMALTTD, DIMAUNIT, DIMFRAC, DIMLUNIT
        s.BS(44); s.BS(0); s.BS(0)                          // DIMDSEP, DIMTMOVE, DIMJUST
        s.B(false); s.B(false)                              // DIMSD1, DIMSD2
        s.BS(0); s.BS(8); s.BS(0); s.BS(0)                  // DIMTOLJ, DIMTZIN, DIMALTZ, DIMALTTZ
        s.B(false)                                          // DIMUPT
        s.BS(3)                                             // DIMATFIT
        s.H(5, Hd.styleStandard)                            // DIMTXSTY
        s.H(5, 0); s.H(5, 0); s.H(5, 0); s.H(5, 0)          // DIMLDRBLK, DIMBLK, DIMBLK1, DIMBLK2
        s.BS(-2); s.BS(-2)                                  // DIMLWD, DIMLWE
        // Tabulky a slovníky
        s.H(3, Hd.blockControl)
        s.H(3, Hd.layerControl)
        s.H(3, Hd.styleControl)
        s.H(3, Hd.ltypeControl)
        s.H(3, Hd.viewControl)
        s.H(3, Hd.ucsControl)
        s.H(3, Hd.vportControl)
        s.H(3, Hd.appidControl)
        s.H(3, Hd.dimstyleControl)
        s.H(3, Hd.vxControl)
        s.H(5, Hd.groupDict)
        s.H(5, Hd.mlinestyleDict)
        s.H(3, Hd.namedObjects)
        s.BS(1); s.BS(70)                       // TSTACKALIGN, TSTACKSIZE
        s.TV(""); s.TV("")                      // HYPERLINKBASE, STYLESHEET
        s.H(5, Hd.layoutDict)
        s.H(5, Hd.plotSettingsDict)
        s.H(5, Hd.plotStyleDict)
        s.BL(0x2A1D)                            // FLAGS (CELWEIGHT, LWDISPLAY, EXTNAMES, PSTYLEMODE)
        s.BS(4)                                 // INSUNITS = mm
        s.BS(0)                                 // CEPSNTYPE
        s.TV("{" + UUID().uuidString + "}")     // FINGERPRINTGUID
        s.TV("{" + UUID().uuidString + "}")     // VERSIONGUID
        s.H(5, Hd.paperSpace)
        s.H(5, Hd.modelSpace)
        s.H(5, Hd.ltypeByLayer)
        s.H(5, Hd.ltypeByBlock)
        s.H(5, Hd.ltypeContinuous)
        for _ in 0..<4 { s.BS(0xFFFF) }         // neznámé hodnoty R14+

        var out: [UInt8] = Sentinel.variablesBegin
        let start = out.count
        out.rl(s.bytes.count)
        out.append(contentsOf: s.bytes)
        out.rs(DWGCRC.compute(out[start...], seed: 0xC0C1))
        out.append(contentsOf: Sentinel.variablesEnd)
        return out
    }

    func classesSection() -> [UInt8] {
        var s = DWGBits()
        let classes: [(Int, String, String, String)] = [
            (T.dictionaryWithDefault, "ObjectDBX Classes", "AcDbDictionaryWithDefault", "ACDBDICTIONARYWDFLT"),
            (T.placeholder, "ObjectDBX Classes", "AcDbPlaceHolder", "ACDBPLACEHOLDER"),
            (T.layout, "ObjectDBX Classes", "AcDbLayout", "LAYOUT"),
        ]
        for (number, app, cpp, dxf) in classes {
            s.BS(number)
            s.BS(0)        // příznaky proxy
            s.TV(app)
            s.TV(cpp)
            s.TV(dxf)
            s.B(false)     // „zombie“
            s.BS(0x1F3)    // objekt (ne prvek)
        }
        var out: [UInt8] = Sentinel.classesBegin
        let start = out.count
        out.rl(s.bytes.count)
        out.append(contentsOf: s.bytes)
        out.rs(DWGCRC.compute(out[start...], seed: 0xC0C1))
        out.append(contentsOf: Sentinel.classesEnd)
        return out
    }

    /// Mapa objektů: dvojice (přírůstek handlu, přírůstek adresy) po stránkách do 2032 bajtů.
    func objectMap(addresses: [(UInt32, Int)]) -> [UInt8] {
        var out: [UInt8] = []
        var page: [UInt8] = []
        var lastHandle = 0, lastAddress = 0
        func flush() {
            var p: [UInt8] = [0, 0]
            p.append(contentsOf: page)
            let size = p.count
            p[0] = UInt8(size >> 8); p[1] = UInt8(size & 0xFF)
            let crc = DWGCRC.compute(p, seed: 0xC0C1)
            p.append(UInt8(crc >> 8)); p.append(UInt8(crc & 0xFF))
            out.append(contentsOf: p)
            page = []
            lastHandle = 0; lastAddress = 0
        }
        for (handle, address) in addresses {
            page.mc(Int(handle) - lastHandle)
            page.mc(address - lastAddress)
            lastHandle = Int(handle); lastAddress = address
            if page.count > 2000 { flush() }
        }
        if !page.isEmpty { flush() }
        flush() // prázdná závěrečná stránka
        return out
    }

    func auxHeader(handseed: UInt32) -> [UInt8] {
        var a: [UInt8] = [0xFF, 0x77, 0x01]
        a.rs(UInt16(dwgVersion)); a.rs(UInt16(maintVersion))
        a.rl(1)                                   // počet uložení
        a.rl(-1)
        a.rs(1); a.rs(0)
        a.rl(0)
        a.rs(UInt16(dwgVersion)); a.rs(UInt16(maintVersion))
        a.rs(UInt16(dwgVersion)); a.rs(UInt16(maintVersion))
        for v: UInt16 in [5, 0x893, 5, 0x893, 0, 1] { a.rs(v) }
        for _ in 0..<5 { a.rl(0) }
        a.rl(created.days); a.rl(created.ms)      // vytvořeno
        a.rl(created.days); a.rl(created.ms)      // aktualizováno
        a.rl(Int(handseed))
        a.rl(0)                                   // razítko tisku
        a.rs(0); a.rs(1)
        a.rl(0); a.rl(0); a.rl(0)
        a.rl(1)
        a.rl(0); a.rl(0); a.rl(0); a.rl(0)
        return a                                  // 123 bajtů
    }

    // MARK: Celý soubor

    mutating func write() -> [UInt8] {
        buildObjects()
        let extents = drawing.extents ?? (CADPoint(x: 0, y: 0), CADPoint(x: 10000, y: 10000))
        let sectionCount = 6

        // Hlavička souboru (doplní se na konci)
        var file: [UInt8] = Array("AC1015".utf8)
        file.append(contentsOf: [0, 0, 0, 0, 0])
        file.rc(maintVersion)       // údržbová verze
        file.rc(1)
        let thumbnailAddressPos = file.count
        file.rl(0)
        file.rc(dwgVersion)
        file.rc(maintVersion)
        file.rs(codepage)
        file.rl(sectionCount)
        let recordsPos = file.count
        file.append(contentsOf: [UInt8](repeating: 0, count: sectionCount * 9))
        let headerCRCPos = file.count
        file.rs(0)
        file.append(contentsOf: Sentinel.headerEnd)

        var records = [(address: Int, size: Int)](repeating: (0, 0), count: sectionCount)

        // 5: pomocná hlavička
        let handseed = self.handseed
        let aux = auxHeader(handseed: handseed)
        records[5] = (file.count, aux.count)
        file.append(contentsOf: aux)

        // Náhled (prázdný)
        file.patchRL(at: thumbnailAddressPos, file.count)
        file.append(contentsOf: Sentinel.thumbnailBegin)
        file.rl(1)
        file.rc(0)
        file.append(contentsOf: Sentinel.thumbnailEnd)

        // 0: proměnné výkresu
        let vars = headerVariables(extents: extents)
        records[0] = (file.count, vars.count)
        file.append(contentsOf: vars)

        // 1: třídy
        let classes = classesSection()
        records[1] = (file.count, classes.count)
        file.append(contentsOf: classes)

        // Objekty
        let objectsStart = file.count
        var addresses: [(UInt32, Int)] = []
        for o in objects {
            addresses.append((o.handle, file.count))
            file.append(contentsOf: o.bytes)
        }

        // 2: mapa objektů
        let map = objectMap(addresses: addresses)
        records[2] = (file.count, map.count)
        file.append(contentsOf: map)

        // 3: volné místo objektů
        var free: [UInt8] = []
        free.rl(0)
        free.rl(objects.count)
        free.rl(created.days); free.rl(created.ms)
        free.rl(objectsStart)
        free.rc(4)
        free.rl(0x32); free.rl(0)
        free.rl(0x64); free.rl(0)
        free.rl(0x200); free.rl(0)
        free.rl(UInt32.max); free.rl(0)
        records[3] = (file.count, free.count)
        file.append(contentsOf: free)

        // 4: šablona (umístí se za druhou hlavičku)
        var template: [UInt8] = []
        template.rs(0)      // prázdný popis
        template.rs(1)      // MEASUREMENT: metrické jednotky

        // Druhá hlavička (šablonu v ní AutoCAD vede s nulovou adresou, takže její délka
        // na adrese šablony nezávisí a lze ji spočítat předem).
        let secondAddress = file.count
        let probe = secondHeader(address: secondAddress, records: records, handseed: handseed)
        records[4] = (secondAddress + probe.count, template.count)
        let second = secondHeader(address: secondAddress, records: records, handseed: handseed)
        file.append(contentsOf: second)
        file.append(contentsOf: template)

        // Záznamy sekcí a CRC hlavičky
        var rec: [UInt8] = []
        for (i, r) in records.enumerated() {
            rec.rc(UInt8(i)); rec.rl(r.address); rec.rl(r.size)
        }
        file.replaceSubrange(recordsPos..<recordsPos + rec.count, with: rec)
        let crc = DWGCRC.compute(file[0..<headerCRCPos], seed: 0) ^ 0x8461 // 6 sekcí
        file[headerCRCPos] = UInt8(crc & 0xFF)
        file[headerCRCPos + 1] = UInt8(crc >> 8)
        return file
    }

    func secondHeader(address: Int, records: [(address: Int, size: Int)], handseed: UInt32) -> [UInt8] {
        var s = DWGBits()
        s.BL(address)
        for c in Array("AC1015".utf8) + [0, 0, 0, 0, 0] { s.RC(c) }
        s.RC(maintVersion)
        s.RC(1)
        s.BS(Int(maintVersion) << 8 | Int(dwgVersion))
        s.RS(codepage)
        s.BS(records.count)
        for (i, r) in records.enumerated() {
            s.RC(UInt8(i))
            if i == 4 { s.BL(0); s.BL(0) } else { s.BL(r.address); s.BL(r.size) }
        }
        let handles: [UInt32] = [handseed, Hd.blockControl, Hd.layerControl, Hd.styleControl, Hd.ltypeControl,
                                 Hd.viewControl, Hd.ucsControl, Hd.vportControl, Hd.appidControl,
                                 Hd.dimstyleControl, Hd.vxControl, Hd.namedObjects, Hd.mlinestyleDict, Hd.groupDict]
        s.BS(handles.count)
        for (i, h) in handles.enumerated() {
            var v = h
            var b: [UInt8] = []
            while v > 0 { b.insert(UInt8(v & 0xFF), at: 0); v >>= 8 }
            s.RC(UInt8(b.count))
            s.RC(UInt8(i))
            for c in b { s.RC(c) }
        }
        var out: [UInt8] = Sentinel.secondHeaderBegin
        let sizePos = out.count
        // Velikost: pole velikosti + data + CRC + 8 rezervních bajtů (jako ODA a AutoCAD).
        out.rl(4 + s.bytes.count + 2 + 8)
        out.append(contentsOf: s.bytes)
        out.rs(DWGCRC.compute(out[sizePos...], seed: 0xC0C1))
        out.append(contentsOf: [UInt8](repeating: 0, count: 8))
        out.append(contentsOf: Sentinel.secondHeaderEnd)
        return out
    }
}

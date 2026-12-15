import Foundation
import CoreBluetooth
import Combine

/// Připojení k laserovému dálkoměru Bosch přes Bluetooth Low Energy.
///
/// Postup: vyhledání → připojení → nalezení služby a charakteristiky →
/// zapnutí indikací → zápis příkazu „auto sync“ → měřák posílá každé měření.
/// Po výpadku (měřák se sám vypne) se aplikace automaticky připojí znovu,
/// jakmile měřák zase zapneš.
final class BoschMeter: NSObject, ObservableObject {
    enum Status: Equatable {
        case notStarted
        case bluetoothOff
        case unauthorized
        case unsupported
        case idle
        case scanning
        case connecting(String)
        case waiting(String)
        case connected(String)
        case failed(String)

        var text: String {
            switch self {
            case .notStarted: return "Nepřipojeno"
            case .bluetoothOff: return "Bluetooth na iPadu je vypnutý"
            case .unauthorized: return "Aplikace nemá povolený Bluetooth (Nastavení → Soukromí → Bluetooth)"
            case .unsupported: return "Zařízení nepodporuje Bluetooth LE"
            case .idle: return "Nepřipojeno"
            case .scanning: return "Hledám měřák…"
            case .connecting(let n): return "Připojuji \(n)…"
            case .waiting(let n): return "Čekám na \(n) (zapni měřák a jeho Bluetooth)"
            case .connected(let n): return "Připojeno: \(n)"
            case .failed(let m): return m
            }
        }

        var isConnected: Bool {
            if case .connected = self { return true }
            return false
        }

        var isBusy: Bool {
            switch self {
            case .connecting, .waiting, .scanning: return true
            default: return false
            }
        }
    }

    struct Device: Identifiable, Equatable {
        let id: UUID
        var name: String
        var rssi: Int
        var isBosch: Bool
    }

    struct LogLine: Identifiable {
        let id = UUID()
        let time: Date
        let text: String
    }

    @Published private(set) var status: Status = .notStarted
    @Published private(set) var devices: [Device] = []
    @Published private(set) var lastDistance: Double?
    @Published private(set) var lastDistanceDate: Date?
    @Published private(set) var log: [LogLine] = []
    @Published var showAllDevices = false

    /// Volá se s každou novou naměřenou délkou (v metrech), na hlavním vlákně.
    var onDistance: ((Double) -> Void)?

    private var central: CBCentralManager?
    private var peripherals: [UUID: CBPeripheral] = [:]
    private var current: CBPeripheral?
    private var characteristic: CBCharacteristic?
    private var wantScan = false
    private var autoReconnect = true
    private var lastValue: Double = -1
    private var lastValueTime = Date.distantPast

    private let serviceUUID = CBUUID(string: BoschProtocol.serviceUUID)
    private let characteristicUUID = CBUUID(string: BoschProtocol.characteristicUUID)
    private let legacyServiceUUID = CBUUID(string: BoschProtocol.legacyMTServiceUUID)

    private let savedIDKey = "bosch.lastDeviceID"
    private let savedNameKey = "bosch.lastDeviceName"

    var savedDeviceID: UUID? {
        UserDefaults.standard.string(forKey: savedIDKey).flatMap { UUID(uuidString: $0) }
    }

    var savedDeviceName: String? {
        UserDefaults.standard.string(forKey: savedNameKey)
    }

    // MARK: - Ovládání

    /// Spustí Bluetooth (při prvním volání iPad požádá o povolení).
    /// Je-li uložený dříve použitý měřák, rovnou se k němu zkusí připojit.
    func start() {
        if central == nil {
            central = CBCentralManager(delegate: self, queue: nil)
        } else if central?.state == .poweredOn, current == nil, let id = savedDeviceID {
            connect(id)
        }
    }

    func startScan() {
        wantScan = true
        if central == nil {
            start()
            return
        }
        if central?.state == .poweredOn { beginScan() }
    }

    func stopScan() {
        wantScan = false
        central?.stopScan()
        if status == .scanning { status = .idle }
    }

    private func beginScan() {
        guard let central else { return }
        devices.removeAll()
        // Bez filtru služeb: některé měřáky službu v reklamním paketu neuvádějí.
        central.scanForPeripherals(withServices: nil, options: [CBCentralManagerScanOptionAllowDuplicatesKey: false])
        if !status.isConnected { status = .scanning }
        addLog("Hledám zařízení…")
    }

    func connect(_ id: UUID) {
        guard let central, central.state == .poweredOn else {
            start()
            return
        }
        let peripheral = peripherals[id] ?? central.retrievePeripherals(withIdentifiers: [id]).first
        guard let peripheral else {
            status = .failed("Měřák nenalezen – spusť hledání")
            return
        }
        stopScan()
        if let old = current, old.identifier != peripheral.identifier {
            central.cancelPeripheralConnection(old)
        }
        autoReconnect = true
        current = peripheral
        characteristic = nil
        peripheral.delegate = self
        let name = displayName(peripheral)
        status = .connecting(name)
        addLog("Připojuji \(name)")
        central.connect(peripheral, options: nil)
    }

    func disconnect() {
        autoReconnect = false
        if let p = current { central?.cancelPeripheralConnection(p) }
        current = nil
        characteristic = nil
        status = .idle
        addLog("Odpojeno uživatelem")
    }

    /// Zapomene uložený měřák (příště se nebude připojovat automaticky).
    func forget() {
        disconnect()
        UserDefaults.standard.removeObject(forKey: savedIDKey)
        UserDefaults.standard.removeObject(forKey: savedNameKey)
    }

    /// Vzdálené spuštění laseru / měření (experimentální).
    func triggerMeasurement() {
        write(BoschProtocol.remoteTrigger)
    }

    /// Znovu pošle příkaz pro automatické posílání měření.
    func resync() {
        write(BoschProtocol.enableAutoSync)
    }

    func clearLog() {
        log.removeAll()
    }

    var logText: String {
        let f = DateFormatter()
        f.dateFormat = "HH:mm:ss.SSS"
        return log.map { "\(f.string(from: $0.time))  \($0.text)" }.joined(separator: "\n")
    }

    // MARK: - Pomocné

    private func write(_ bytes: [UInt8]) {
        guard let p = current, let ch = characteristic else {
            addLog("Nelze zapsat – měřák není připojený")
            return
        }
        let type: CBCharacteristicWriteType = ch.properties.contains(.writeWithoutResponse) ? .withoutResponse : .withResponse
        p.writeValue(Data(bytes), for: ch, type: type)
        addLog("→ \(BoschProtocol.hex(bytes))")
    }

    private func displayName(_ p: CBPeripheral) -> String {
        p.name ?? devices.first(where: { $0.id == p.identifier })?.name ?? savedDeviceName ?? "měřák"
    }

    private func addLog(_ text: String) {
        log.append(LogLine(time: Date(), text: text))
        if log.count > 300 { log.removeFirst(log.count - 300) }
    }

    private func handle(bytes: [UInt8]) {
        addLog("← \(BoschProtocol.hex(bytes))")
        switch BoschProtocol.parse(bytes) {
        case .distance(let d):
            let now = Date()
            // Některé modely pošlou stejné měření dvakrát za sebou.
            if abs(d - lastValue) < 1e-6, now.timeIntervalSince(lastValueTime) < 1.0 { return }
            lastValue = d
            lastValueTime = now
            lastDistance = d
            lastDistanceDate = now
            addLog(String(format: "Měření: %.4f m", d))
            onDistance?(d)
        case .notReady, .unknown:
            break
        }
    }
}

// MARK: - CBCentralManagerDelegate

extension BoschMeter: CBCentralManagerDelegate {
    func centralManagerDidUpdateState(_ central: CBCentralManager) {
        switch central.state {
        case .poweredOn:
            addLog("Bluetooth zapnutý")
            if wantScan {
                beginScan()
            } else if current == nil, autoReconnect, let id = savedDeviceID {
                connect(id)
            } else if !status.isConnected {
                status = .idle
            }
        case .poweredOff:
            status = .bluetoothOff
            characteristic = nil
        case .unauthorized:
            status = .unauthorized
        case .unsupported:
            status = .unsupported
        default:
            break
        }
    }

    func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral,
                        advertisementData: [String: Any], rssi RSSI: NSNumber) {
        let advertisedName = advertisementData[CBAdvertisementDataLocalNameKey] as? String
        let name = peripheral.name ?? advertisedName
        let services = advertisementData[CBAdvertisementDataServiceUUIDsKey] as? [CBUUID] ?? []
        let isBosch = services.contains(serviceUUID) || services.contains(legacyServiceUUID) || BoschProtocol.looksLikeBosch(name: name)
        guard isBosch || (showAllDevices && name != nil) else { return }
        peripherals[peripheral.identifier] = peripheral
        let device = Device(id: peripheral.identifier, name: name ?? "Neznámé zařízení", rssi: RSSI.intValue, isBosch: isBosch)
        if let i = devices.firstIndex(where: { $0.id == device.id }) {
            devices[i] = device
        } else {
            devices.append(device)
            addLog("Nalezeno: \(device.name) (\(device.rssi) dBm)")
        }
        devices.sort { a, b in
            if a.isBosch != b.isBosch { return a.isBosch }
            return a.rssi > b.rssi
        }
    }

    func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
        addLog("Připojeno, hledám služby…")
        peripheral.delegate = self
        peripheral.discoverServices(nil)
    }

    func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
        addLog("Připojení selhalo: \(error?.localizedDescription ?? "neznámá chyba")")
        status = .failed("Připojení selhalo – zkus to znovu")
    }

    func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
        characteristic = nil
        addLog("Odpojeno\(error.map { ": \($0.localizedDescription)" } ?? "")")
        if autoReconnect, current?.identifier == peripheral.identifier {
            // Čekající připojení: iOS se připojí samo, jakmile se měřák znovu objeví.
            status = .waiting(displayName(peripheral))
            central.connect(peripheral, options: nil)
        } else {
            current = nil
            status = .idle
        }
    }
}

// MARK: - CBPeripheralDelegate

extension BoschMeter: CBPeripheralDelegate {
    func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
        if let error {
            addLog("Chyba služeb: \(error.localizedDescription)")
        }
        let services = peripheral.services ?? []
        addLog("Služby: " + services.map { $0.uuid.uuidString }.joined(separator: ", "))
        if let s = services.first(where: { $0.uuid == serviceUUID }) {
            peripheral.discoverCharacteristics([characteristicUUID], for: s)
        } else if services.contains(where: { $0.uuid == legacyServiceUUID }) {
            status = .failed("Tento model používá starší protokol (např. GLM 100 C) – zatím není podporován. Pošli log vývojáři.")
        } else {
            status = .failed("Měřák nemá známou službu Bosch – pošli log vývojáři.")
        }
    }

    func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
        if let error {
            addLog("Chyba charakteristik: \(error.localizedDescription)")
        }
        guard let ch = service.characteristics?.first(where: { $0.uuid == characteristicUUID }) else {
            status = .failed("Charakteristika měřáku nenalezena")
            return
        }
        characteristic = ch
        addLog("Charakteristika nalezena, zapínám odběr dat…")
        peripheral.setNotifyValue(true, for: ch)
    }

    func peripheral(_ peripheral: CBPeripheral, didUpdateNotificationStateFor characteristic: CBCharacteristic, error: Error?) {
        if let error {
            addLog("Odběr dat selhal: \(error.localizedDescription)")
            status = .failed("Měřák odmítl odběr dat")
            return
        }
        write(BoschProtocol.enableAutoSync)
        let name = displayName(peripheral)
        status = .connected(name)
        UserDefaults.standard.set(peripheral.identifier.uuidString, forKey: savedIDKey)
        UserDefaults.standard.set(name, forKey: savedNameKey)
        addLog("Připraveno – měř tlačítkem na měřáku")
    }

    func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
        guard error == nil, let data = characteristic.value else { return }
        handle(bytes: [UInt8](data))
    }

    func peripheral(_ peripheral: CBPeripheral, didWriteValueFor characteristic: CBCharacteristic, error: Error?) {
        if let error {
            addLog("Zápis selhal: \(error.localizedDescription)")
        }
    }
}

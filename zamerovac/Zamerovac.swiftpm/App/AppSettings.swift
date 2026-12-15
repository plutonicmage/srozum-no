import SwiftUI

/// Nastavení aplikace, ukládá se do UserDefaults.
final class AppSettings: ObservableObject {
    private let defaults = UserDefaults.standard

    /// Jednotka pro zobrazení a ruční zadávání délek.
    @Published var unit: LengthUnit {
        didSet { defaults.set(unit.rawValue, forKey: "unit") }
    }
    /// Po přiřazení míry automaticky vybrat další nezměřenou stěnu.
    @Published var autoAdvance: Bool {
        didSet { defaults.set(autoAdvance, forKey: "autoAdvance") }
    }
    /// Kreslit i prstem (bez Apple Pencil). Posun/zoom pak dvěma prsty.
    @Published var fingerDraws: Bool {
        didSet { defaults.set(fingerDraws, forKey: "fingerDraws") }
    }
    /// Přichytávat i úhly 45° (jinak jen vodorovně/svisle).
    @Published var snap45: Bool {
        didSet { defaults.set(snap45, forKey: "snap45") }
    }
    @Published var showGrid: Bool {
        didSet { defaults.set(showGrid, forKey: "showGrid") }
    }
    /// Po spuštění se připojit k naposledy použitému měřáku.
    @Published var autoConnect: Bool {
        didSet { defaults.set(autoConnect, forKey: "autoConnect") }
    }

    init() {
        let defaults = UserDefaults.standard
        defaults.register(defaults: [
            "unit": LengthUnit.m.rawValue,
            "autoAdvance": true,
            "fingerDraws": false,
            "snap45": true,
            "showGrid": true,
            "autoConnect": true
        ])
        unit = LengthUnit(rawValue: defaults.string(forKey: "unit") ?? "m") ?? .m
        autoAdvance = defaults.bool(forKey: "autoAdvance")
        fingerDraws = defaults.bool(forKey: "fingerDraws")
        snap45 = defaults.bool(forKey: "snap45")
        showGrid = defaults.bool(forKey: "showGrid")
        autoConnect = defaults.bool(forKey: "autoConnect")
    }
}

struct SettingsView: View {
    @EnvironmentObject var settings: AppSettings
    @Environment(\.dismiss) var dismiss

    var body: some View {
        NavigationStack {
            Form {
                Section("Jednotky") {
                    Picker("Délky zobrazovat v", selection: $settings.unit) {
                        ForEach(LengthUnit.allCases) { u in
                            Text(u.title).tag(u)
                        }
                    }
                    .pickerStyle(.segmented)
                }
                Section {
                    Toggle("Po změření přejít na další stěnu", isOn: $settings.autoAdvance)
                    Toggle("Připojit měřák po spuštění", isOn: $settings.autoConnect)
                } header: {
                    Text("Měření")
                }
                Section {
                    Toggle("Kreslit prstem", isOn: $settings.fingerDraws)
                    Toggle("Přichytávat úhly 45°", isOn: $settings.snap45)
                    Toggle("Zobrazit mřížku", isOn: $settings.showGrid)
                } header: {
                    Text("Kreslení")
                } footer: {
                    Text("S Apple Pencil kreslí tužka a prst posouvá výkres. Když je zapnuté „Kreslit prstem“, kreslí jeden prst a výkres se posouvá a zvětšuje dvěma prsty.")
                }
            }
            .navigationTitle("Nastavení")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Hotovo") { dismiss() }
                }
            }
        }
    }
}

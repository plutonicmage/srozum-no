import SwiftUI
import UIKit

/// Obrazovka připojení měřáku Bosch.
struct MeterView: View {
    @EnvironmentObject var meter: BoschMeter
    @EnvironmentObject var settings: AppSettings
    @Environment(\.dismiss) var dismiss
    @State var showLog = false

    var body: some View {
        NavigationStack {
            List {
                Section("Stav") {
                    HStack(spacing: 12) {
                        MeterBadge(status: meter.status)
                        Text(meter.status.text)
                        Spacer()
                        if meter.status.isBusy { ProgressView() }
                    }
                    if let d = meter.lastDistance {
                        HStack {
                            Text("Poslední měření")
                            Spacer()
                            Text(Units.format(d, unit: settings.unit))
                                .font(.title3.weight(.semibold))
                                .monospacedDigit()
                        }
                    }
                    if meter.status.isConnected {
                        Button { meter.triggerMeasurement() } label: {
                            Label("Změřit z iPadu (zkušební)", systemImage: "scope")
                        }
                        Button { meter.resync() } label: {
                            Label("Znovu zapnout příjem měření", systemImage: "arrow.clockwise")
                        }
                        Button(role: .destructive) { meter.disconnect() } label: {
                            Label("Odpojit", systemImage: "xmark.circle")
                        }
                    } else if let name = meter.savedDeviceName, let id = meter.savedDeviceID {
                        Button { meter.connect(id) } label: {
                            Label("Připojit \(name)", systemImage: "link")
                        }
                    }
                }

                Section {
                    if meter.devices.isEmpty {
                        HStack {
                            Text(meter.status == .scanning ? "Hledám…" : "Žádné zařízení")
                                .foregroundStyle(.secondary)
                            Spacer()
                            if meter.status == .scanning { ProgressView() }
                        }
                    }
                    ForEach(meter.devices) { device in
                        Button {
                            meter.connect(device.id)
                        } label: {
                            HStack {
                                Image(systemName: device.isBosch ? "ruler" : "dot.radiowaves.left.and.right")
                                    .frame(width: 28)
                                VStack(alignment: .leading) {
                                    Text(device.name)
                                        .foregroundStyle(.primary)
                                    Text("Signál \(device.rssi) dBm")
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                                Spacer()
                                if device.isBosch {
                                    Text("Bosch")
                                        .font(.caption.weight(.semibold))
                                        .padding(.horizontal, 8)
                                        .padding(.vertical, 3)
                                        .background(Color.green.opacity(0.2), in: Capsule())
                                }
                            }
                        }
                    }
                    Toggle("Zobrazit i jiná zařízení", isOn: $meter.showAllDevices)
                    Button {
                        meter.startScan()
                    } label: {
                        Label("Hledat znovu", systemImage: "magnifyingglass")
                    }
                } header: {
                    Text("Nalezená zařízení")
                } footer: {
                    Text("Na měřáku zapni Bluetooth (u řady GLM C v menu nebo tlačítkem s ikonou Bluetooth). Měřák nesmí být zároveň připojený k aplikaci Bosch MeasureOn. Po připojení stačí měřit tlačítkem na měřáku – hodnota se zapíše k vybrané stěně.")
                }

                Section {
                    DisclosureGroup("Protokol komunikace (\(meter.log.count))", isExpanded: $showLog) {
                        ForEach(Array(meter.log.suffix(120).reversed())) { line in
                            Text(line.text)
                                .font(.system(.caption, design: .monospaced))
                                .textSelection(.enabled)
                        }
                    }
                    Button {
                        UIPasteboard.general.string = meter.logText
                    } label: {
                        Label("Zkopírovat protokol", systemImage: "doc.on.doc")
                    }
                    Button(role: .destructive) {
                        meter.forget()
                    } label: {
                        Label("Zapomenout uložený měřák", systemImage: "trash")
                    }
                } header: {
                    Text("Pro ladění")
                } footer: {
                    Text("Když se měření nezapisují, zkopíruj protokol a pošli ho – podle něj se doladí podpora tvého modelu.")
                }
            }
            .navigationTitle("Měřák Bosch")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Hotovo") { dismiss() }
                }
            }
            .onAppear {
                if !meter.status.isConnected { meter.startScan() }
            }
            .onDisappear {
                meter.stopScan()
            }
        }
    }
}

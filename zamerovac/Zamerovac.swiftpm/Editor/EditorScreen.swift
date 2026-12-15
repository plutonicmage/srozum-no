import SwiftUI

/// Obrazovka editoru jednoho projektu.
struct EditorScreen: View {
    @StateObject private var model: EditorModel
    @EnvironmentObject var meter: BoschMeter
    @EnvironmentObject var settings: AppSettings
    @EnvironmentObject var store: ProjectStore

    @State var showMeter = false
    @State var showSettings = false
    @State var showHelp = false
    @State var share: ShareItem?
    @State var renaming = false
    @State var newName = ""
    @State var canvasSize: CGSize = .zero

    init(plan: Plan, store: ProjectStore, settings: AppSettings) {
        _model = StateObject(wrappedValue: EditorModel(plan: plan, store: store, settings: settings))
    }

    var body: some View {
        ZStack {
            GeometryReader { geo in
                PlanCanvas(model: model)
                    .onAppear { canvasSize = geo.size }
                    .onChange(of: geo.size) { _, s in canvasSize = s }
            }
            .ignoresSafeArea(.keyboard)

            VStack(spacing: 10) {
                if let pending = model.pendingMeasurement {
                    PendingBanner(value: pending, unit: settings.unit) { model.dismissPending() }
                }
                if model.plan.edges.isEmpty {
                    EmptyHint(fingerDraws: settings.fingerDraws)
                }
                Spacer()
                HStack(alignment: .bottom) {
                    StatusChip(model: model)
                    Spacer()
                    if let edgeID = model.selectedEdge, model.plan.edge(edgeID) != nil {
                        EdgeInspector(model: model, edgeID: edgeID)
                            .id(edgeID)
                            .transition(.move(edge: .trailing).combined(with: .opacity))
                    }
                }
            }
            .padding()

            if let toast = model.toast {
                VStack {
                    Text(toast)
                        .font(.callout.weight(.medium))
                        .padding(.horizontal, 16)
                        .padding(.vertical, 10)
                        .background(.thinMaterial, in: Capsule())
                        .shadow(radius: 4)
                        .padding(.top, model.pendingMeasurement == nil ? 12 : 80)
                    Spacer()
                }
                .transition(.opacity)
                .allowsHitTesting(false)
            }
        }
        .animation(.easeInOut(duration: 0.2), value: model.selectedEdge)
        .animation(.easeInOut(duration: 0.2), value: model.toast)
        .navigationTitle(model.plan.name)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar { toolbarContent }
        .sheet(isPresented: $showMeter) { MeterView() }
        .sheet(isPresented: $showSettings) { SettingsView() }
        .sheet(isPresented: $showHelp) { HelpView() }
        .sheet(item: $share) { item in ActivityView(items: item.urls) }
        .alert("Přejmenovat projekt", isPresented: $renaming) {
            TextField("Název", text: $newName)
            Button("Zrušit", role: .cancel) {}
            Button("Uložit") { model.rename(newName) }
        }
        .onAppear {
            let m = model
            meter.onDistance = { [weak m] d in m?.receiveMeasurement(d, source: .bosch) }
            if settings.autoConnect { meter.start() }
        }
        .onDisappear {
            meter.onDistance = nil
        }
    }

    @ToolbarContentBuilder
    private var toolbarContent: some ToolbarContent {
        ToolbarItemGroup(placement: .topBarLeading) {
            Button { model.undo() } label: { Image(systemName: "arrow.uturn.backward") }
                .disabled(!model.canUndo)
                .keyboardShortcut("z", modifiers: .command)
            Button { model.redo() } label: { Image(systemName: "arrow.uturn.forward") }
                .disabled(!model.canRedo)
                .keyboardShortcut("z", modifiers: [.command, .shift])
        }
        ToolbarItem(placement: .principal) {
            Picker("Nástroj", selection: $model.tool) {
                ForEach(DrawTool.allCases) { t in
                    Label(t.title, systemImage: t.icon).tag(t)
                }
            }
            .pickerStyle(.segmented)
            .frame(width: 300)
        }
        ToolbarItemGroup(placement: .topBarTrailing) {
            Button {
                settings.fingerDraws.toggle()
            } label: {
                Image(systemName: settings.fingerDraws ? "hand.draw.fill" : "hand.draw")
            }
            .accessibilityLabel("Kreslit prstem")

            Button {
                model.zoomToFit(size: canvasSize)
            } label: {
                Image(systemName: "viewfinder")
            }
            .accessibilityLabel("Zobrazit celý výkres")

            Button {
                showMeter = true
            } label: {
                MeterBadge(status: meter.status)
            }

            Menu {
                Button { exportPDF() } label: { Label("PDF výkres", systemImage: "doc.richtext") }
                Button { exportDXF() } label: { Label("DXF pro CAD", systemImage: "square.on.square.dashed") }
                Button { exportJSON() } label: { Label("Záloha projektu (.json)", systemImage: "externaldrive") }
            } label: {
                Image(systemName: "square.and.arrow.up")
            }

            Menu {
                Button { newName = model.plan.name; renaming = true } label: { Label("Přejmenovat", systemImage: "pencil") }
                Button { model.resolveAll() } label: { Label("Přepočítat podle měr", systemImage: "arrow.triangle.2.circlepath") }
                Button { showSettings = true } label: { Label("Nastavení", systemImage: "gearshape") }
                Button { showHelp = true } label: { Label("Nápověda", systemImage: "questionmark.circle") }
            } label: {
                Image(systemName: "ellipsis.circle")
            }
        }
    }

    // MARK: - Export

    private func exportPDF() {
        let data = PDFExporter.export(plan: model.plan, unit: settings.unit)
        if let url = Exports.write(data, name: model.plan.name, ext: "pdf") { share = ShareItem(urls: [url]) }
    }

    private func exportDXF() {
        let text = DXFExporter().export(plan: model.plan)
        if let url = Exports.write(Data(text.utf8), name: model.plan.name, ext: "dxf") { share = ShareItem(urls: [url]) }
    }

    private func exportJSON() {
        guard let data = store.encoded(model.plan) else { return }
        if let url = Exports.write(data, name: model.plan.name, ext: "json") { share = ShareItem(urls: [url]) }
    }
}

// MARK: - Dílčí pohledy

private struct PendingBanner: View {
    let value: Double
    let unit: LengthUnit
    let onDismiss: () -> Void

    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: "ruler")
                .font(.title2)
            VStack(alignment: .leading, spacing: 2) {
                Text("Naměřeno \(Units.format(value, unit: unit))")
                    .font(.headline)
                Text("Klepni na stěnu, ke které míra patří")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }
            Spacer(minLength: 12)
            Button(role: .cancel, action: onDismiss) {
                Image(systemName: "xmark.circle.fill")
                    .font(.title2)
                    .foregroundStyle(.secondary)
            }
        }
        .padding(14)
        .frame(maxWidth: 460)
        .background(Color.orange.opacity(0.18), in: RoundedRectangle(cornerRadius: 14))
        .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 14))
    }
}

private struct EmptyHint: View {
    let fingerDraws: Bool

    var body: some View {
        VStack(spacing: 6) {
            Image(systemName: "pencil.and.ruler")
                .font(.largeTitle)
            Text(fingerDraws ? "Nakresli prstem obrys místnosti" : "Nakresli tužkou obrys místnosti")
                .font(.headline)
            Text("Klidně jedním tahem. Čáry se samy narovnají. Pak klepni na stěnu a změř ji laserem.")
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
        }
        .padding()
        .frame(maxWidth: 420)
        .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 16))
        .padding(.top, 40)
        .allowsHitTesting(false)
    }
}

private struct StatusChip: View {
    @ObservedObject var model: EditorModel

    var body: some View {
        HStack(spacing: 10) {
            Label(model.measuredSummary, systemImage: "ruler")
            if model.analysis.totalArea > 0 {
                Divider().frame(height: 16)
                Text("Plocha \(Units.formatArea(model.analysis.totalArea))")
            }
            if !model.analysis.conflicts.isEmpty {
                Divider().frame(height: 16)
                Label("Rozpory: \(model.analysis.conflicts.count)", systemImage: "exclamationmark.triangle.fill")
                    .foregroundStyle(.red)
            }
        }
        .font(.footnote.weight(.medium))
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .background(.regularMaterial, in: Capsule())
        .padding(.leading, 120) // místo pro měřítko vlevo dole
    }
}

struct MeterBadge: View {
    let status: BoschMeter.Status

    var body: some View {
        HStack(spacing: 4) {
            Image(systemName: "antenna.radiowaves.left.and.right")
            Circle()
                .fill(color)
                .frame(width: 8, height: 8)
        }
        .accessibilityLabel(status.text)
    }

    private var color: Color {
        switch status {
        case .connected: return .green
        case .connecting, .waiting, .scanning: return .orange
        case .failed, .unauthorized, .bluetoothOff, .unsupported: return .red
        default: return .gray
        }
    }
}

/// Panel vybrané čáry: délka, ruční zadání, směr, mazání.
private struct EdgeInspector: View {
    @ObservedObject var model: EditorModel
    @EnvironmentObject var settings: AppSettings
    let edgeID: UUID

    @State var lengthText = ""
    @State var invalidInput = false
    @FocusState var fieldFocused: Bool

    var body: some View {
        if let edge = model.plan.edge(edgeID) {
            VStack(alignment: .leading, spacing: 12) {
                HStack {
                    Text(edge.kind == .wall ? "Stěna" : "Pomocná čára")
                        .font(.headline)
                    Spacer()
                    Button { model.selectedEdge = nil } label: {
                        Image(systemName: "xmark.circle.fill").foregroundStyle(.secondary)
                    }
                }

                lengthView(edge)

                HStack {
                    TextField("Délka (\(settings.unit.title))", text: $lengthText)
                        .keyboardType(.decimalPad)
                        .textFieldStyle(.roundedBorder)
                        .focused($fieldFocused)
                        .onSubmit(applyLength)
                    Button("Zapsat", action: applyLength)
                        .buttonStyle(.borderedProminent)
                        .disabled(lengthText.isEmpty)
                }
                if invalidInput {
                    Text("Zadej číslo, např. 3,85")
                        .font(.caption)
                        .foregroundStyle(.red)
                }

                Picker("Směr", selection: Binding(
                    get: { model.lockOption(for: edgeID) },
                    set: { model.setLock($0, for: edgeID) }
                )) {
                    ForEach(LockOption.allCases, id: \.self) { o in
                        Text(o.title).tag(o)
                    }
                }
                .pickerStyle(.segmented)

                HStack {
                    Button { model.selectPrevious() } label: { Image(systemName: "chevron.left") }
                        .buttonStyle(.bordered)
                    Button { model.selectNext() } label: { Label("Další", systemImage: "chevron.right") }
                        .buttonStyle(.bordered)
                    Spacer()
                    Menu {
                        if edge.measured != nil {
                            Button { model.clearMeasurement(edgeID) } label: { Label("Smazat míru", systemImage: "delete.left") }
                        }
                        Button { model.toggleKind(edgeID) } label: {
                            Label(edge.kind == .wall ? "Změnit na pomocnou" : "Změnit na stěnu", systemImage: "line.diagonal")
                        }
                        Button(role: .destructive) { model.deleteEdge(edgeID) } label: { Label("Smazat čáru", systemImage: "trash") }
                    } label: {
                        Image(systemName: "ellipsis.circle").font(.title3)
                    }
                }
            }
            .padding(16)
            .frame(width: 360)
            .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 18))
            .shadow(color: .black.opacity(0.12), radius: 10, y: 4)
        }
    }

    @ViewBuilder
    private func lengthView(_ edge: PlanEdge) -> some View {
        let current = model.analysis.lengths[edgeID] ?? 0
        if let m = edge.measured {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text(Units.format(m, unit: settings.unit))
                    .font(.system(size: 30, weight: .semibold, design: .rounded))
                    .monospacedDigit()
                Image(systemName: edge.source == .bosch ? "antenna.radiowaves.left.and.right" : "keyboard")
                    .foregroundStyle(.secondary)
            }
            if let diff = model.analysis.conflicts[edgeID] {
                Label("Rozpor \(diff > 0 ? "+" : "")\(Units.format(diff, unit: .cm)) – výkres vychází \(Units.format(current, unit: settings.unit)). Přeměř tuto nebo navazující stěny.",
                      systemImage: "exclamationmark.triangle.fill")
                    .font(.caption)
                    .foregroundStyle(.red)
            }
        } else {
            Text("≈ \(Units.format(current, unit: settings.unit))")
                .font(.system(size: 30, weight: .regular, design: .rounded))
                .monospacedDigit()
                .foregroundStyle(.secondary)
            Text("Nezměřeno – zmáčkni tlačítko na měřáku nebo zadej délku.")
                .font(.caption)
                .foregroundStyle(.secondary)
        }
    }

    private func applyLength() {
        if model.setManualLength(lengthText) {
            lengthText = ""
            invalidInput = false
            fieldFocused = false
        } else {
            invalidInput = true
        }
    }
}

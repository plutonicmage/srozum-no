import SwiftUI
import UniformTypeIdentifiers

/// Úvodní obrazovka: seznam projektů.
struct ProjectListView: View {
    @EnvironmentObject var store: ProjectStore
    @EnvironmentObject var settings: AppSettings
    @EnvironmentObject var meter: BoschMeter

    @State var path: [UUID] = []
    @State var creating = false
    @State var newName = ""
    @State var renamingID: UUID?
    @State var renameText = ""
    @State var showMeter = false
    @State var showSettings = false
    @State var showHelp = false
    @State var importing = false
    @State var importFailed = false

    var body: some View {
        NavigationStack(path: $path) {
            List {
                ForEach(store.projects) { p in
                    NavigationLink(value: p.id) {
                        ProjectRow(summary: p)
                    }
                    .swipeActions(edge: .trailing) {
                        Button(role: .destructive) { store.delete(p.id) } label: { Label("Smazat", systemImage: "trash") }
                    }
                    .contextMenu {
                        Button { renameText = p.name; renamingID = p.id } label: { Label("Přejmenovat", systemImage: "pencil") }
                        Button { store.duplicate(p.id) } label: { Label("Duplikovat", systemImage: "plus.square.on.square") }
                        Button(role: .destructive) { store.delete(p.id) } label: { Label("Smazat", systemImage: "trash") }
                    }
                }
            }
            .overlay {
                if store.projects.isEmpty {
                    ContentUnavailableView {
                        Label("Zatím žádný projekt", systemImage: "pencil.and.ruler")
                    } description: {
                        Text("Založ projekt, nakresli tužkou půdorys a změř stěny laserem Bosch.")
                    } actions: {
                        Button("Nový projekt") { newName = ""; creating = true }
                            .buttonStyle(.borderedProminent)
                    }
                }
            }
            .navigationTitle("Zaměřovač")
            .toolbar {
                ToolbarItemGroup(placement: .topBarTrailing) {
                    Button { showMeter = true } label: { MeterBadge(status: meter.status) }
                    Menu {
                        Button { importing = true } label: { Label("Importovat zálohu (.json)", systemImage: "square.and.arrow.down") }
                        Button { showSettings = true } label: { Label("Nastavení", systemImage: "gearshape") }
                        Button { showHelp = true } label: { Label("Nápověda", systemImage: "questionmark.circle") }
                    } label: {
                        Image(systemName: "ellipsis.circle")
                    }
                    Button { newName = ""; creating = true } label: { Image(systemName: "plus") }
                        .accessibilityLabel("Nový projekt")
                }
            }
            .navigationDestination(for: UUID.self) { id in
                if let plan = store.load(id) {
                    EditorScreen(plan: plan, store: store, settings: settings)
                } else {
                    ContentUnavailableView("Projekt nenalezen", systemImage: "questionmark.folder")
                }
            }
            .alert("Nový projekt", isPresented: $creating) {
                TextField("Např. RD Novák – 1. NP", text: $newName)
                Button("Zrušit", role: .cancel) {}
                Button("Založit") {
                    let plan = store.create(name: newName)
                    path.append(plan.id)
                }
            }
            .alert("Přejmenovat projekt", isPresented: Binding(
                get: { renamingID != nil },
                set: { if !$0 { renamingID = nil } }
            )) {
                TextField("Název", text: $renameText)
                Button("Zrušit", role: .cancel) { renamingID = nil }
                Button("Uložit") {
                    if let id = renamingID { store.rename(id, to: renameText) }
                    renamingID = nil
                }
            }
            .alert("Soubor se nepodařilo načíst", isPresented: $importFailed) {
                Button("OK", role: .cancel) {}
            }
            .fileImporter(isPresented: $importing, allowedContentTypes: [.json]) { result in
                if case .success(let url) = result, store.importProject(from: url) != nil {
                    return
                }
                importFailed = true
            }
            .sheet(isPresented: $showMeter) { MeterView() }
            .sheet(isPresented: $showSettings) { SettingsView() }
            .sheet(isPresented: $showHelp) { HelpView() }
        }
    }
}

private struct ProjectRow: View {
    let summary: PlanSummary

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(summary.name)
                .font(.headline)
            HStack(spacing: 12) {
                Text(summary.modified, format: .dateTime.day().month().year().hour().minute())
                Text("Změřeno \(summary.measuredCount)/\(summary.wallCount)")
                if summary.area > 0 {
                    Text(Units.formatArea(summary.area))
                }
            }
            .font(.caption)
            .foregroundStyle(.secondary)
        }
        .padding(.vertical, 4)
    }
}

struct HelpView: View {
    @Environment(\.dismiss) var dismiss

    var body: some View {
        NavigationStack {
            List {
                Section("Kreslení") {
                    HelpRow(icon: "pencil.line", title: "Kresli tužkou", text: "Tah se rozpozná jako rovné čáry. Obdélník místnosti nakreslíš jedním tahem – konec u začátku obrys uzavře. Čáry se přichytí vodorovně, svisle nebo na 45°.")
                    HelpRow(icon: "point.topleft.down.to.point.bottomright.curvepath", title: "Napojování", text: "Začni nebo skonči tah u existujícího bodu a čáry se spojí. Konec na stěně ji rozdělí (příčka).")
                    HelpRow(icon: "hand.tap", title: "Prsty", text: "Jeden prst posouvá výkres, dva prsty posouvají a zvětšují. Ťuknutí vybere čáru. Tažením bodu prstem ho přesuneš (puštěním na jiný bod se spojí).")
                    HelpRow(icon: "eraser", title: "Guma", text: "V režimu Guma přejeď přes čáry, které chceš smazat. Krok zpět vrací vše.")
                    HelpRow(icon: "line.diagonal", title: "Pomocné čáry", text: "Např. úhlopříčka místnosti – když ji změříš, pomůže zpřesnit křivé místnosti. Do ploch se nepočítá.")
                }
                Section("Měření") {
                    HelpRow(icon: "antenna.radiowaves.left.and.right", title: "Připojení měřáku", text: "Ikona antény nahoře → vyber svůj Bosch. Příště se připojí sám, jakmile ho zapneš.")
                    HelpRow(icon: "ruler", title: "Měření stěn", text: "Vyber stěnu a zmáčkni tlačítko na měřáku. Délka se zapíše a výběr přejde na další stěnu. Nebo nejdřív změř a pak klepni na stěnu.")
                    HelpRow(icon: "arrow.up.left.and.arrow.down.right", title: "Měřítko", text: "První změřená stěna nastaví měřítko celého náčrtu. Další míry tvar upřesní, nezměřené stěny se dopočítají (≈).")
                    HelpRow(icon: "exclamationmark.triangle", title: "Rozpory", text: "Když si míry odporují (např. protilehlé stěny), délka zčervená. Přeměř ji nebo změň zámek směru stěny na Volná.")
                }
                Section("Místnosti, okna a dveře") {
                    HelpRow(icon: "square.split.2x2", title: "Místnosti", text: "Uzavřené obrysy se samy očíslují a spočítá se plocha. Klepni dovnitř místnosti a zadej číslo a název (nebo vyber ze seznamu).")
                    HelpRow(icon: "arrow.up.and.down", title: "Světlá výška", text: "Vyber místnost a změř laserem od podlahy ke stropu – výška se zapíše a dopočítá se objem.")
                    HelpRow(icon: "door.left.hand.open", title: "Dveře, okna, průchody", text: "Vyber stěnu → Přidat: Dveře / Okno / Průchod. Laser pak postupně zapisuje šířku, odsazení od rohu, výšku a u oken parapet.")
                }
                Section("Export") {
                    HelpRow(icon: "doc.richtext", title: "PDF", text: "A4 v měřítku 1:50, 1:100… s popisovým polem, na další straně výkaz místností a výpis otvorů.")
                    HelpRow(icon: "square.on.square.dashed", title: "DWG", text: "Výkres pro AutoCAD (verze 2000, otevře ho každý AutoCAD i BricsCAD, ZWCAD, ProgeCAD…). V milimetrech, hladiny STENY, POMOCNE, OTVORY, KOTY, MISTNOSTI.")
                    HelpRow(icon: "square.on.square", title: "DXF", text: "Stejný výkres v textovém formátu pro programy, které DWG neumí (LibreCAD, ArchiCAD, starší CAD).")
                }
            }
            .navigationTitle("Nápověda")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Hotovo") { dismiss() }
                }
            }
        }
    }
}

private struct HelpRow: View {
    let icon: String
    let title: String
    let text: String

    var body: some View {
        HStack(alignment: .top, spacing: 14) {
            Image(systemName: icon)
                .font(.title3)
                .frame(width: 30)
                .foregroundStyle(.tint)
            VStack(alignment: .leading, spacing: 3) {
                Text(title).font(.headline)
                Text(text).font(.subheadline).foregroundStyle(.secondary)
            }
        }
        .padding(.vertical, 4)
    }
}

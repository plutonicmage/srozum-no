import Foundation
import Combine

struct PlanSummary: Identifiable, Equatable {
    let id: UUID
    var name: String
    var modified: Date
    var wallCount: Int
    var measuredCount: Int
    var area: Double
}

/// Ukládání projektů jako JSON soubory ve složce Dokumenty/Projekty aplikace.
final class ProjectStore: ObservableObject {
    @Published private(set) var projects: [PlanSummary] = []

    let directory: URL
    private let encoder: JSONEncoder
    private let decoder: JSONDecoder

    init() {
        let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        let dir = docs.appendingPathComponent("Projekty", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let enc = JSONEncoder()
        enc.outputFormatting = [.prettyPrinted, .sortedKeys]
        enc.dateEncodingStrategy = .iso8601
        let dec = JSONDecoder()
        dec.dateDecodingStrategy = .iso8601
        directory = dir
        encoder = enc
        decoder = dec
        reload()
    }

    func url(for id: UUID) -> URL {
        directory.appendingPathComponent("\(id.uuidString).json")
    }

    func reload() {
        let files = (try? FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil)) ?? []
        var list: [PlanSummary] = []
        for f in files where f.pathExtension == "json" {
            if let data = try? Data(contentsOf: f), let plan = try? decoder.decode(Plan.self, from: data) {
                list.append(summary(of: plan))
            }
        }
        projects = list.sorted { $0.modified > $1.modified }
    }

    private func summary(of plan: Plan) -> PlanSummary {
        let analysis = PlanAnalysis(plan: plan)
        return PlanSummary(id: plan.id, name: plan.name, modified: plan.modified,
                           wallCount: plan.walls.count, measuredCount: plan.measuredCount,
                           area: analysis.totalArea)
    }

    func load(_ id: UUID) -> Plan? {
        guard let data = try? Data(contentsOf: url(for: id)) else { return nil }
        return try? decoder.decode(Plan.self, from: data)
    }

    func save(_ plan: Plan) {
        var p = plan
        p.modified = Date()
        guard let data = try? encoder.encode(p) else { return }
        try? data.write(to: url(for: p.id), options: .atomic)
        let s = summary(of: p)
        if let i = projects.firstIndex(where: { $0.id == p.id }) {
            projects[i] = s
        } else {
            projects.append(s)
        }
        projects.sort { $0.modified > $1.modified }
    }

    func encoded(_ plan: Plan) -> Data? {
        try? encoder.encode(plan)
    }

    @discardableResult
    func create(name: String) -> Plan {
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        let plan = Plan(name: trimmed.isEmpty ? "Nový projekt" : trimmed)
        save(plan)
        return plan
    }

    func delete(_ id: UUID) {
        try? FileManager.default.removeItem(at: url(for: id))
        projects.removeAll { $0.id == id }
    }

    func rename(_ id: UUID, to name: String) {
        guard var plan = load(id) else { return }
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        plan.name = trimmed
        save(plan)
    }

    func duplicate(_ id: UUID) {
        guard var plan = load(id) else { return }
        plan.id = UUID()
        plan.name += " (kopie)"
        plan.created = Date()
        save(plan)
    }

    /// Import zálohy projektu (.json exportovaný z aplikace).
    @discardableResult
    func importProject(from url: URL) -> Plan? {
        let access = url.startAccessingSecurityScopedResource()
        defer { if access { url.stopAccessingSecurityScopedResource() } }
        guard let data = try? Data(contentsOf: url), var plan = try? decoder.decode(Plan.self, from: data) else { return nil }
        if FileManager.default.fileExists(atPath: self.url(for: plan.id).path) {
            plan.id = UUID()
            plan.name += " (import)"
        }
        save(plan)
        return plan
    }
}

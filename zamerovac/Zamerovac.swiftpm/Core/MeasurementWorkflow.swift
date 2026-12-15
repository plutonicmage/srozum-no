import Foundation

/// Logika přiřazení naměřené délky ke stěně a výběru další stěny k měření.
enum MeasurementWorkflow {
    struct Outcome {
        /// Když šlo o první měření ve výkresu, celý náčrt se tímto faktorem zvětšil/zmenšil.
        var calibrationFactor: Double?
        /// Bod, kolem kterého se měřítko měnilo (a který zůstal na místě).
        var anchor: Vec2
        var report: ConstraintSolver.Report
    }

    /// Zapíše délku `value` (m) k čáře a přepočítá výkres.
    ///
    /// - První měření ve výkresu „zkalibruje“ celý náčrt rovnoměrným zvětšením,
    ///   takže tvar zůstane, jen dostane skutečné rozměry.
    /// - Další měření dopočítá řešič vazeb; pevně drží ten konec čáry,
    ///   který navazuje na už změřené čáry.
    @discardableResult
    static func assign(_ value: Double, source: MeasurementSource, to edgeID: UUID, in plan: inout Plan,
                       solver: ConstraintSolver = ConstraintSolver()) -> Outcome? {
        guard value > 0, value.isFinite, let i = plan.edgeIndex(edgeID) else { return nil }
        let e = plan.edges[i]
        guard let pa = plan.position(e.a), let pb = plan.position(e.b) else { return nil }

        func measuredNeighbors(_ node: UUID) -> Int {
            plan.edges.filter { $0.id != edgeID && $0.touches(node) && $0.measured != nil }.count
        }
        let pinned = measuredNeighbors(e.b) > measuredNeighbors(e.a) ? e.b : e.a
        let anchor = pinned == e.a ? pa : pb

        let calibrated = plan.edges.contains { $0.measured != nil && $0.id != edgeID }
        var factor: Double?
        let len = pa.distance(to: pb)
        if !calibrated, len > 1e-6 {
            let f = value / len
            plan.scale(by: f, about: anchor)
            factor = f
        }
        plan.edges[i].measured = value
        plan.edges[i].source = source
        let report = solver.solve(&plan, fixed: [pinned])
        return Outcome(calibrationFactor: factor, anchor: anchor, report: report)
    }

    /// Další nezměřená stěna: nejdřív ta, která navazuje na konec právě změřené
    /// (pokračování obchůzky místnosti), pak navazující na začátek, pak jakákoli další.
    static func nextEdge(after edgeID: UUID, in plan: Plan) -> UUID? {
        func isCandidate(_ x: PlanEdge) -> Bool { x.measured == nil && x.kind == .wall && x.id != edgeID }
        guard let e = plan.edge(edgeID) else {
            return plan.edges.first(where: isCandidate)?.id
        }
        for node in [e.b, e.a] {
            let cands = plan.edges.filter { $0.touches(node) && isCandidate($0) }
            if let c = cands.first(where: { $0.a == node }) ?? cands.first { return c.id }
        }
        let idx = plan.edgeIndex(edgeID) ?? 0
        let ordered = Array(plan.edges[(idx + 1)...]) + Array(plan.edges[..<idx])
        return ordered.first(where: isCandidate)?.id
    }
}

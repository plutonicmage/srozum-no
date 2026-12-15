import SwiftUI

@main
struct ZamerovacApp: App {
    @StateObject private var store = ProjectStore()
    @StateObject private var meter = BoschMeter()
    @StateObject private var settings = AppSettings()

    var body: some Scene {
        WindowGroup {
            ProjectListView()
                .environmentObject(store)
                .environmentObject(meter)
                .environmentObject(settings)
                .onAppear {
                    if settings.autoConnect, meter.savedDeviceID != nil {
                        meter.start()
                    }
                }
        }
    }
}

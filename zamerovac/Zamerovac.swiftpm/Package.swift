// swift-tools-version: 5.9

// Balíček aplikace pro Swift Playgrounds (iPad) i Xcode (Mac).
// Swift Playgrounds tento soubor může při změně nastavení přepsat – to je v pořádku.

import PackageDescription
import AppleProductTypes

let package = Package(
    name: "Zamerovac",
    platforms: [
        .iOS("17.0")
    ],
    products: [
        .iOSApplication(
            name: "Zamerovac",
            targets: ["AppModule"],
            bundleIdentifier: "cz.zamerovac.app",
            displayVersion: "0.1",
            bundleVersion: "1",
            appIcon: .placeholder(icon: .pencil),
            accentColor: .presetColor(.blue),
            supportedDeviceFamilies: [
                .pad,
                .phone
            ],
            supportedInterfaceOrientations: [
                .portrait,
                .landscapeRight,
                .landscapeLeft,
                .portraitUpsideDown(.when(deviceFamilies: [.pad]))
            ],
            capabilities: [
                .bluetoothAlways(purposeString: "Bluetooth slouží k připojení laserového dálkoměru Bosch a příjmu naměřených délek.")
            ]
        )
    ],
    targets: [
        .executableTarget(
            name: "AppModule",
            path: "."
        )
    ]
)

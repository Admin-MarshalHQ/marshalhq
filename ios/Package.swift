// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "SetruDomain",
    platforms: [.iOS(.v17), .macOS(.v14)],
    targets: [
        .target(name: "SetruDomain", path: "Core"),
        .testTarget(name: "SetruDomainTests", dependencies: ["SetruDomain"], path: "Tests")
    ]
)

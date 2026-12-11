#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
out="${RUNNER_TEMP:-$PWD/DerivedData}/Setru"
device=$(xcrun simctl list devices available --json | python3 -c '
import json,sys
devices=json.load(sys.stdin)["devices"]
for runtime in sorted((r for r in devices if ".iOS-" in r), reverse=True):
    phones=[d for d in devices[runtime] if d["name"].startswith("iPhone")]
    if phones:
        print(next((d for d in phones if d["state"]=="Booted"), phones[0])["udid"])
        break')
test -n "$device" || { echo "Install an iOS simulator runtime in Xcode." >&2; exit 1; }
xcrun simctl boot "$device" 2>/dev/null || true
xcodebuild -quiet -project Setru.xcodeproj -scheme Setru -configuration Debug \
    -destination "platform=iOS Simulator,id=$device" -derivedDataPath "$out" \
    CODE_SIGNING_ALLOWED=NO build
xcrun simctl bootstatus "$device" -b
xcrun simctl install "$device" "$out/Build/Products/Debug-iphonesimulator/Setru.app"
xcrun simctl launch "$device" uk.co.setru.iphone
sleep 4
xcrun simctl io "$device" screenshot "$out/dashboard.png"
xcrun simctl spawn "$device" launchctl list | grep 'uk.co.setru.iphone' | grep '^[0-9]'
if [[ "${1:-}" == "--test" ]]; then
    xcodebuild -quiet -project Setru.xcodeproj -scheme Setru -configuration Debug \
        -destination "platform=iOS Simulator,id=$device" -derivedDataPath "$out" \
        -parallel-testing-enabled NO test
fi

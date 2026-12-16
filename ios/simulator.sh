#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
out="${RUNNER_TEMP:-$PWD/DerivedData}/Setru"
build=(xcodebuild -quiet -project Setru.xcodeproj -scheme Setru -configuration Debug -derivedDataPath "$out")

if [[ "${1:-}" == "--build" ]]; then
    "${build[@]}" -destination 'generic/platform=iOS Simulator' build-for-testing
    exit 0
fi

device=$(xcrun simctl list devices available --json | python3 -c '
import json,sys
devices=json.load(sys.stdin)["devices"]
for runtime in sorted((r for r in devices if ".iOS-" in r), reverse=True):
    phones=[d for d in devices[runtime] if d["name"].startswith("iPhone")]
    if phones:
        print(next((d for d in phones if d["state"]=="Booted"), phones[0])["udid"])
        break')
test -n "$device" || { echo "Install an iOS simulator runtime in Xcode." >&2; exit 1; }
build+=(-destination "platform=iOS Simulator,id=$device")
case "${1:-}" in
    --prepare)
        if ! xcrun simctl list devices booted | grep -Fq "$device"; then
            xcrun simctl boot "$device"
        fi
        ;;
    --test) "${build[@]}" -parallel-testing-enabled NO test ;;
    --run-tests)
        xcrun simctl bootstatus "$device" -b
        "${build[@]}" -parallel-testing-enabled NO -resultBundlePath "$out/Booking.xcresult" test-without-building
        ;;
    "")
        "${build[@]}" build
        xcrun simctl bootstatus "$device" -b
        xcrun simctl install "$device" "$out/Build/Products/Debug-iphonesimulator/Setru.app"
        xcrun simctl launch "$device" uk.co.setru.iphone
        ;;
    *) echo 'Usage: bash simulator.sh [--test | --prepare | --build | --run-tests]' >&2; exit 2 ;;
esac

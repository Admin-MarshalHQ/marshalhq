# Setru for iPhone

Open `ios/Setru.xcodeproj` in Xcode 26 or later, choose the **Setru** scheme and an iPhone simulator, then press Run. The minimum deployment target is iOS 17. SwiftUI provides the screens. The Swift files in `Core/` are shared by the app target and the standalone Swift test package. There are no third-party dependencies. The website and its build version are unchanged.

## Try a booking

1. From Alex’s dashboard, choose **Find shifts**, open **Lockside** and send a sample application. One of the two places is already booked.
2. Go back to the list. Use **Marshal demo** in the toolbar to change to **Manager view**. Open Lockside and choose Alex Brown. Confirm the booking. Robin stays in reserve.
3. Switch back to the marshal. In **My work**, open Lockside to see the manager’s sample contact. Drop out and check that the contact disappears and the place reopens.
4. In the manager view, open **Attendance** and the past **Night Ferry** run. Record each person separately after each call. Try a disputed date. The app keeps this under review. No support ticket is sent.
5. Post a shift from a sample brief. Try three consecutive calls from 20:00 to 06:00. Review the next-day final wrap, then switch roles to apply. The form offers up to seven calls and three places for this demo.

The menu also resets the demo. All examples are fictional and held in memory. Ending the app process restores the starting fixtures. Contact addresses use the reserved example.invalid domain. All times are in Europe/London.

## Run the checks

From `ios/`, run `swift test` for booking, attendance, contact and schedule checks. Run `bash simulator.sh` on macOS with an iPhone simulator installed for a local build and launch. Add `--test` to exercise the native booking journey in XCTest. The script uses the simulator only. The Xcode scheme includes a Release archive action for future signing.

The Setru iPhone workflow also compiles the Release configuration for a generic iOS device with signing disabled. It checks the arm64 executable, bundle identifier, compiled assets and privacy manifest. The simulator test takes screenshots of fictional bookings for review. A successful unsigned build still needs Apple signing before it can run on a physical iPhone.

## Before a real beta

The sample board contains both roles to support this rehearsal. Never populate it with real people. Keep role switching and fixture data out of a live session. The current website relies on server-rendered pages and server actions. Start integration with an authenticated, read-only endpoint for the signed-in user’s next calls, including retained call dates and a server-resolved role. Only request contact details for the entitled pair while the booking is eligible. Clear private state when the session expires or the account changes.

For writes, reuse the service’s ownership, admission, capacity, scheduling, withdrawal and attendance checks in server transactions. Re-read the booking after a stale or failed decision. Include the real review and correction route before recording live outcomes. Revisit the privacy manifest and App Store disclosures when the app communicates with the service or adds an SDK.

`uk.co.setru.iphone` is a proposed bundle identifier. No developer team, provisioning profile, App Store Connect record or signing key is supplied here. A signed device build, real-device checks and a TestFlight submission are separate milestones. This fixture build should stay in development.

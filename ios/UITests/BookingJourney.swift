import XCTest

final class BookingJourney: XCTestCase {
    @MainActor
    func testBookingAcrossBothDemoRoles() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments += ["-AppleLanguages", "(en)", "-AppleLocale", "en_GB"]
        app.launch()

        func tap(_ element: XCUIElement, file: StaticString = #filePath, line: UInt = #line) {
            XCTAssertTrue(element.waitForExistence(timeout: 10), element.description, file: file, line: line)
            element.tap()
        }
        func find(_ id: String) -> XCUIElement {
            app.descendants(matching: .any).matching(identifier: id).firstMatch
        }
        func capture(_ name: String) {
            let screenshot = XCTAttachment(data: app.screenshot().pngRepresentation, uniformTypeIdentifier: "public.png")
            screenshot.name = name
            screenshot.lifetime = .keepAlways
            add(screenshot)
        }

        XCTAssertTrue(app.staticTexts["Welcome back, Alex"].waitForExistence(timeout: 12))
        capture("Marshal home")
        tap(find("findShifts"))
        XCTAssertTrue(find("shift.lockside").waitForExistence(timeout: 10))
        capture("Find shifts")
        tap(find("shift.lockside"))
        XCTAssertFalse(app.staticTexts["ellis@example.invalid"].exists)
        tap(find("apply"))
        tap(app.buttons["Send sample application"])
        XCTAssertTrue(app.staticTexts["Applied"].waitForExistence(timeout: 5))
        XCTAssertFalse(app.staticTexts["ellis@example.invalid"].exists)
        tap(app.navigationBars.buttons.firstMatch)
        tap(find("demoMenu"))
        tap(app.buttons["Manager view"])
        XCTAssertTrue(find("hero.lockside").waitForExistence(timeout: 10))
        capture("Manager home")
        tap(find("hero.lockside"))
        tap(find("applicant.alex"))
        XCTAssertFalse(app.staticTexts["alex@example.invalid"].exists)
        tap(find("accept"))
        tap(app.buttons["Confirm booking"])
        XCTAssertTrue(app.staticTexts["alex@example.invalid"].waitForExistence(timeout: 5))
        capture("Manager booking")
        tap(app.navigationBars.buttons.firstMatch)
        tap(app.navigationBars.buttons.firstMatch)
        tap(find("demoMenu"))
        tap(app.buttons["Marshal view"])
        tap(find("hero.lockside"))
        XCTAssertTrue(app.staticTexts["ellis@example.invalid"].waitForExistence(timeout: 5))
        XCTAssertFalse(app.staticTexts["nell@example.invalid"].exists)
        capture("Marshal booking")
    }
}

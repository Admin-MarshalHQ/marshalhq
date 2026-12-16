import XCTest
@testable import SetruDomain

final class HiringTests: XCTestCase {
    private let now = Date(timeIntervalSince1970: 1_797_000_000)
    private func instant(_ iso: String) -> Date { ISO8601DateFormatter().date(from: iso)! }

    func testRatesKeepExactPenceAndUnit() throws {
        let s = try SampleProduction.lockside.shift(id: "test", first: London.day(now, offset: 1),
            count: 3, start: 1200, wrap: 360, pay: Rate("17.50", unit: .hour), places: 2)
        XCTAssertEqual(s.pay.pence, 1750)
        XCTAssertEqual(s.pay.unit, .hour)
        XCTAssertEqual(try Rate(" 17,5 ", unit: .hour), s.pay)
        XCTAssertNotEqual(try Rate("17.50"), s.pay)
        XCTAssertEqual(try Rate("0.01").pence, 1)
        for invalid in ["", "0", "-1", "17.300", "3.", "1,000", "1..5", "12abc", "99999999999999999999"] {
            XCTAssertThrowsError(try Rate(invalid))
        }
    }

    func testReserveCanReopenUntilTheFirstCall() throws {
        var b = try DemoBoard.sample(now: now)
        let s = try XCTUnwrap(b.shifts.first { $0.id == "lockside" })
        let waiting = try XCTUnwrap(b.application(s.id, .robin))
        try b.apply(s.id, as: .alex, now: now)
        try b.decide(s.id, for: .alex, accept: true, now: now)
        XCTAssertEqual(waiting.status(for: s, booked: b.booked(s.id), now: now), "In reserve")
        XCTAssertNil(b.contact(s.id, for: .robin, viewer: .marshal(.robin), now: now))
        try b.withdraw(s.id, as: .alex, now: now)
        XCTAssertEqual(waiting.status(for: s, booked: b.booked(s.id), now: now), "Applied")
        XCTAssertEqual(waiting.status(for: s, booked: b.booked(s.id), now: s.first), "Recruitment ended")
        XCTAssertThrowsError(try b.decide(s.id, for: .robin, accept: true, now: s.first))
    }

    func testOneRemainingPlaceAndPrivateContact() throws {
        var b = try DemoBoard.sample(now: now)
        try b.apply("lockside", as: .alex, now: now)
        XCTAssertNil(b.contact("lockside", for: .alex, viewer: .manager, now: now))
        XCTAssertThrowsError(try b.apply("lockside", as: .alex, now: now))
        try b.decide("lockside", for: .alex, accept: true, now: now)
        XCTAssertThrowsError(try b.decide("lockside", for: .alex, accept: true, now: now))
        XCTAssertThrowsError(try b.decide("lockside", for: .robin, accept: true, now: now))
        XCTAssertEqual(b.booked("lockside"), 2)
        XCTAssertEqual(b.application("lockside", .robin)?.decision, .pending)
        XCTAssertEqual(b.contact("lockside", for: .alex, viewer: .manager, now: now), "alex@example.invalid")
        XCTAssertEqual(b.contact("lockside", for: .alex, viewer: .marshal(.alex), now: now), "ellis@example.invalid")
        XCTAssertNil(b.contact("lockside", for: .alex, viewer: .marshal(.nell), now: now))
        try b.withdraw("lockside", as: .alex, now: now)
        XCTAssertNil(b.contact("lockside", for: .alex, viewer: .manager, now: now))
        XCTAssertEqual(b.application("lockside", .nell)?.decision, .booked)
        try b.decide("lockside", for: .robin, accept: true, now: now)
        XCTAssertEqual(b.booked("lockside"), 2)
    }

    func testPartialRosterAndExpiry() throws {
        let b = try DemoBoard.sample(now: now)
        let s = try XCTUnwrap(b.shifts.first { $0.id == "night" })
        XCTAssertTrue(b.isOpen(s, now: now))
        let end = s.finalWrap.addingTimeInterval(604800)
        XCTAssertNotNil(b.contact(s.id, for: .alex, viewer: .manager, now: end.addingTimeInterval(-1)))
        XCTAssertNil(b.contact(s.id, for: .alex, viewer: .manager, now: end))
    }

    func testRejectedApplicationCannotBeRebooked() throws {
        var b = try DemoBoard.sample(now: now)
        try b.decide("paper", for: .alex, accept: false, now: now)
        XCTAssertThrowsError(try b.decide("paper", for: .alex, accept: true, now: now))
        XCTAssertNil(b.contact("paper", for: .alex, viewer: .manager, now: now))
        XCTAssertEqual(b.booked("paper"), 0)
    }

    func testAttendanceIsOrderedAndPerPerson() throws {
        var b = try DemoBoard.sample(now: now)
        let s = try XCTUnwrap(b.shifts.first { $0.id == "past" })
        XCTAssertThrowsError(try b.record(.worked, id: s.id, person: .alex, call: s.calls[1].start, now: now))
        XCTAssertThrowsError(try b.record(.worked, id: s.id, person: .alex, call: s.first, now: s.first))
        for (i, call) in s.calls.enumerated() {
            try b.record(i == 1 ? .didNotWork : .worked, id: s.id, person: .alex, call: call.start, now: now)
            XCTAssertThrowsError(try b.record(.worked, id: s.id, person: .alex, call: call.start, now: now))
        }
        XCTAssertEqual(b.application(s.id, .alex)?.recordLabel(for: s), "Worked 2 of 3")
        XCTAssertEqual(b.application(s.id, .robin)?.attendance, [])
        try b.record(.disputed, id: s.id, person: .robin, call: s.first, now: now)
        XCTAssertEqual(b.application(s.id, .robin)?.recordLabel(for: s), "Under review")
        XCTAssertThrowsError(try b.record(.worked, id: s.id, person: .nell, call: s.first, now: now))
    }

    func testOvernightAcrossClockChange() throws {
        let first = instant("2026-03-27T12:00:00Z")
        let calls = try London.calls(first: first, count: 3, start: 1200, wrap: 360)
        XCTAssertEqual(calls[1].wrap.timeIntervalSince(calls[1].start), 9 * 3600)
        XCTAssertEqual(calls.last?.wrap, instant("2026-03-30T05:00:00Z"))
        XCTAssertTrue(calls.allSatisfy(\.overnight))
        XCTAssertThrowsError(try London.calls(first: first, count: 1, start: 300, wrap: 300))
        XCTAssertThrowsError(try London.calls(first: first, count: 3, start: 90, wrap: 300))
        let repeated = try London.calls(first: instant("2026-10-25T12:00:00Z"), count: 1, start: 90, wrap: 300)
        XCTAssertEqual(repeated.first?.start, instant("2026-10-25T00:30:00Z"))
    }

    func testPostApplyAndRecheckClashesAtDecision() throws {
        var b = DemoBoard()
        let first = London.day(now, offset: 2)
        for id in ["a", "b", "c"] {
            let s = try SampleProduction.paper.shift(id: id, first: first, count: 2, start: 1200, wrap: 360, pay: Rate("175"), places: 3)
            try b.post(s, now: now)
            XCTAssertThrowsError(try b.post(s, now: now))
        }
        for id in ["a", "b"] { try b.apply(id, as: .alex, now: now) }
        try b.decide("b", for: .alex, accept: true, now: now)
        XCTAssertThrowsError(try b.decide("a", for: .alex, accept: true, now: now))
        XCTAssertThrowsError(try b.apply("c", as: .alex, now: now))
        XCTAssertThrowsError(try b.withdraw("b", as: .alex, now: b.shifts[0].first))
        XCTAssertEqual(b.booked("a"), 0)
    }
}

import Foundation

struct Call: Identifiable, Equatable {
    let start: Date
    let wrap: Date
    var id: Date { start }
    var overnight: Bool { !London.calendar.isDate(start, inSameDayAs: wrap) }

    func overlaps(_ other: Call) -> Bool {
        start < other.wrap && other.start < wrap
    }
}

enum London {
    static let zone = TimeZone(identifier: "Europe/London")!
    static let calendar: Calendar = {
        var value = Calendar(identifier: .gregorian)
        value.timeZone = zone
        value.locale = Locale(identifier: "en_GB")
        return value
    }()

    static func day(_ date: Date, offset: Int) -> Date {
        calendar.date(byAdding: .day, value: offset, to: calendar.startOfDay(for: date))!
    }

    // Construct each wall time independently. A DST weekend is not a series of 24-hour days.
    private static func instant(_ date: Date, minute: Int) throws -> Date {
        guard (0..<1440).contains(minute),
              let result = calendar.nextDate(after: calendar.startOfDay(for: date).addingTimeInterval(-1),
                  matching: DateComponents(hour: minute / 60, minute: minute % 60, second: 0),
                  matchingPolicy: .nextTime, repeatedTimePolicy: .first),
              calendar.isDate(result, inSameDayAs: date),
              calendar.component(.hour, from: result) == minute / 60,
              calendar.component(.minute, from: result) == minute % 60
        else { throw BookingError.invalidTimes }
        return result
    }

    static func calls(first: Date, count: Int, start: Int, wrap: Int) throws -> [Call] {
        guard count > 0, start != wrap else { throw BookingError.invalidTimes }
        return try (0..<count).map { index in
            let date = day(first, offset: index)
            let endDate = wrap < start ? day(date, offset: 1) : date
            return Call(start: try instant(date, minute: start), wrap: try instant(endDate, minute: wrap))
        }
    }
}

enum BookingError: String, Error, LocalizedError {
    case invalidTimes = "Check the London call and wrap times, including the clock change."
    case invalidBrief = "Enter a future call, a positive rate and at least one place."
    case invalidRate = "Enter a positive rate in pounds and pence, such as 185 or 17.50."
    case unavailable = "This shift is no longer taking applications."
    case clash = "One or more calls overlap an existing booking."
    case duplicate = "This marshal has already applied."
    case stale = "This application has changed. Check the current roster."
    case attendance = "Record each booked call in order after it wraps."
    var errorDescription: String? { rawValue }
}

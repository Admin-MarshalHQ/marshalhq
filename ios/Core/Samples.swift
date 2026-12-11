import Foundation

enum SampleProduction: String, CaseIterable, Identifiable {
    case lockside = "Lockside"
    case paper = "Paper Rooms"
    case weather = "Still Weather"
    case night = "Night Ferry"
    var id: String { rawValue }
    var place: String {
        switch self {
        case .lockside: return "Hackney Wick, London E9"
        case .paper: return "Park Royal, London NW10"
        case .weather: return "Deptford, London SE8"
        case .night: return "Greenwich, London SE10"
        }
    }
    var duties: String {
        switch self {
        case .lockside: return "Meet the crew vans at the blue gate of Lockside Yard, then take a radio to the towpath. Guide walkers between takes."
        case .paper: return "Collect the day list at Stage Four. Check crew in at the stage door and direct deliveries to the loading bay."
        case .weather: return "Meet Locations in Finch Court. Keep shop entrances clear and guide background artists between takes."
        case .night: return "Sign in at the unit desk by the pier. Guide arriving crew to the holding area and hand the radio back to Locations at wrap."
        }
    }
    var travel: String {
        switch self {
        case .lockside: return "No crew parking. Cycle racks inside the blue gate."
        case .paper: return "Allow ten minutes on foot from crew parking."
        case .weather: return "Walk from Deptford station. The courtyard is reserved for unit vehicles."
        case .night: return "Crew parking and a shuttle to the unit base run throughout the night."
        }
    }

    func shift(id: String, first: Date, count: Int, start: Int, wrap: Int, pay: Rate, places: Int) throws -> Shift {
        try Shift(id: id, title: rawValue, location: place, duties: duties, travel: travel,
                  calls: London.calls(first: first, count: count, start: start, wrap: wrap),
                  pay: pay, capacity: places)
    }
}

extension DemoBoard {
    static func sample(now: Date) throws -> DemoBoard {
        var board = DemoBoard()
        let today = London.day(now, offset: 0)
        let advance = (9 - London.calendar.component(.weekday, from: today)) % 7
        let monday = London.day(today, offset: advance == 0 ? 7 : advance)
        let before = London.day(today, offset: -6)
        let shifts = [
            try SampleProduction.night.shift(id: "past", first: London.day(today, offset: -4),
                count: 3, start: 1200, wrap: 360, pay: Rate("210"), places: 2),
            try SampleProduction.lockside.shift(id: "lockside", first: monday,
                count: 1, start: 330, wrap: 930, pay: Rate("185"), places: 2),
            try SampleProduction.paper.shift(id: "paper", first: London.day(monday, offset: 2),
                count: 1, start: 420, wrap: 1020, pay: Rate("180"), places: 2),
            try SampleProduction.weather.shift(id: "weather", first: London.day(monday, offset: 4),
                count: 1, start: 540, wrap: 1080, pay: Rate("175"), places: 1),
            try SampleProduction.night.shift(id: "night", first: London.day(monday, offset: 7),
                count: 3, start: 1200, wrap: 360, pay: Rate("210"), places: 3)
        ]
        for shift in shifts { try board.post(shift, now: before) }
        for (id, person, booked) in [
            ("past", Marshal.alex, true), ("past", .robin, true), ("lockside", .nell, true),
            ("lockside", .robin, false), ("paper", .alex, false), ("night", .alex, true)
        ] {
            try board.apply(id, as: person, now: before)
            if booked { try board.decide(id, for: person, accept: true, now: before) }
        }
        return board
    }
}

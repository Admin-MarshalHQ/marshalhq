import Foundation

enum Marshal: String, CaseIterable, Identifiable {
    case alex, robin, nell
    var id: String { rawValue }
    var name: String {
        switch self {
        case .alex: return "Alex Brown"
        case .robin: return "Robin Vale"
        case .nell: return "Nell Arden"
        }
    }
    var base: String {
        switch self {
        case .alex: return "Bow, East London · 35 miles"
        case .robin: return "Fish Island, East London · 10 miles"
        case .nell: return "Stratford, East London · 25 miles"
        }
    }
    var experience: String {
        switch self {
        case .alex: return "I cover pedestrian holds on towpaths and busy streets. I’m used to short radio cues and keeping residents moving between takes."
        case .robin: return "I’ve met split van calls at unit base, kept loading bays clear and handed over to the next team."
        case .nell: return "I’ve run crew parking, directed technical trucks and covered stage doors on returning dramas."
        }
    }
}

struct Rate: Equatable {
    enum Unit: String, CaseIterable { case day, hour }
    let pence: Int
    let unit: Unit

    init(_ input: String, unit: Unit = .day) throws {
        let amount = input.trimmingCharacters(in: .whitespacesAndNewlines)
            .replacingOccurrences(of: ",", with: ".")
        let parts = amount.components(separatedBy: ".")
        guard parts.count <= 2, !parts[0].isEmpty,
              parts.allSatisfy({ $0.utf8.allSatisfy { (48...57).contains($0) } })
        else { throw BookingError.invalidRate }
        let fraction = parts.count == 2 ? parts[1] : ""
        guard fraction.count <= 2, parts.count == 1 || !fraction.isEmpty,
              let value = Int(parts[0] + String((fraction + "00").prefix(2))), value > 0
        else { throw BookingError.invalidRate }
        pence = value
        self.unit = unit
    }
}

struct Shift: Identifiable, Equatable {
    let id: String
    let title: String
    let location: String
    let duties: String
    let travel: String
    let calls: [Call]
    let pay: Rate
    let capacity: Int

    init(id: String, title: String, location: String, duties: String, travel: String,
         calls: [Call], pay: Rate, capacity: Int) throws {
        guard !calls.isEmpty, capacity > 0, !title.isEmpty, !location.isEmpty,
              !duties.isEmpty, calls.allSatisfy({ $0.start < $0.wrap }),
              zip(calls, calls.dropFirst()).allSatisfy({ $0.wrap <= $1.start })
        else { throw BookingError.invalidBrief }
        self.id = id
        self.title = title
        self.location = location
        self.duties = duties
        self.travel = travel
        self.calls = calls
        self.pay = pay
        self.capacity = capacity
    }

    var first: Date { calls[0].start }
    var finalWrap: Date { calls[calls.count - 1].wrap }
}

enum Decision: String { case pending = "Applied", booked = "Booked", declined = "Not selected", withdrawn = "Withdrawn" }
enum Outcome: String, CaseIterable {
    case worked = "Worked"
    case didNotWork = "Did not work"
    case disputed = "Under review"
}

struct Application: Identifiable, Equatable {
    let shiftID: String
    let marshal: Marshal
    var decision: Decision = .pending
    var attendance: [Outcome] = []
    var id: String { shiftID + "/" + marshal.rawValue }

    func recordLabel(for shift: Shift) -> String {
        guard decision == .booked else { return decision.rawValue }
        if attendance.contains(.disputed) { return "Under review" }
        let worked = attendance.filter { $0 == .worked }.count
        if worked == shift.calls.count { return "Recorded as worked" }
        if attendance.isEmpty { return "Booked" }
        if attendance.count < shift.calls.count { return "Recorded \(attendance.count) of \(shift.calls.count)" }
        return worked == 0 ? "Did not work" : "Worked \(worked) of \(shift.calls.count)"
    }

    func status(for shift: Shift, booked: Int, now: Date) -> String {
        if decision == .pending {
            if now >= shift.first { return "Recruitment ended" }
            if booked >= shift.capacity { return "In reserve" }
        }
        if decision == .booked && shift.finalWrap <= now && attendance.isEmpty { return "Awaiting record" }
        return recordLabel(for: shift)
    }
}

// This value belongs to one synthetic rehearsal. A real client must use server-authorised
// projections and server transactions, never trust local decisions or download a global roster.
struct DemoBoard {
    private(set) var shifts: [Shift] = []
    private(set) var applications: [Application] = []

    func roster(_ id: String) -> [Application] { applications.filter { $0.shiftID == id } }
    func application(_ id: String, _ who: Marshal) -> Application? {
        applications.first { $0.shiftID == id && $0.marshal == who }
    }
    func booked(_ id: String) -> Int { roster(id).filter { $0.decision == .booked }.count }
    func isOpen(_ shift: Shift, now: Date) -> Bool {
        now < shift.first && booked(shift.id) < shift.capacity
    }
    private func clashes(_ shift: Shift, _ person: Marshal) -> Bool {
        shifts.contains { other in
            other.id != shift.id && application(other.id, person)?.decision == .booked &&
            other.calls.contains { call in shift.calls.contains { $0.overlaps(call) } }
        }
    }

    mutating func post(_ shift: Shift, now: Date) throws {
        guard shift.first > now, !shifts.contains(where: { $0.id == shift.id }) else {
            throw BookingError.invalidBrief
        }
        shifts.append(shift)
        shifts.sort { $0.first < $1.first }
    }

    mutating func apply(_ id: String, as person: Marshal, now: Date) throws {
        guard let shift = shifts.first(where: { $0.id == id }), isOpen(shift, now: now) else {
            throw BookingError.unavailable
        }
        guard application(id, person) == nil else { throw BookingError.duplicate }
        guard !clashes(shift, person) else { throw BookingError.clash }
        applications.append(Application(shiftID: id, marshal: person))
    }

    mutating func decide(_ id: String, for person: Marshal, accept: Bool, now: Date) throws {
        guard let shift = shifts.first(where: { $0.id == id }), now < shift.first,
              let i = index(id, person), applications[i].decision == .pending else { throw BookingError.stale }
        if accept {
            guard isOpen(shift, now: now) else { throw BookingError.unavailable }
            guard !clashes(shift, person) else { throw BookingError.clash }
        }
        applications[i].decision = accept ? .booked : .declined
    }

    mutating func withdraw(_ id: String, as person: Marshal, now: Date) throws {
        guard let shift = shifts.first(where: { $0.id == id }), now < shift.first,
              let i = index(id, person), [.pending, .booked].contains(applications[i].decision)
        else { throw BookingError.stale }
        applications[i].decision = .withdrawn
    }

    mutating func record(_ outcome: Outcome, id: String, person: Marshal, call: Date, now: Date) throws {
        guard let shift = shifts.first(where: { $0.id == id }), let i = index(id, person),
              applications[i].decision == .booked else { throw BookingError.attendance }
        let next = applications[i].attendance.count
        guard shift.calls.indices.contains(next), shift.calls[next].start == call, shift.calls[next].wrap <= now
        else { throw BookingError.attendance }
        applications[i].attendance.append(outcome)
    }

    enum Viewer { case manager, marshal(Marshal) }

    func contact(_ id: String, for person: Marshal, viewer: Viewer, now: Date) -> String? {
        guard let shift = shifts.first(where: { $0.id == id }),
              application(id, person)?.decision == .booked,
              now < shift.finalWrap.addingTimeInterval(7 * 86400) else { return nil }
        switch viewer {
        case .manager: return person.rawValue + "@example.invalid"
        case .marshal(let who): return who == person ? "ellis@example.invalid" : nil
        }
    }

    private func index(_ id: String, _ who: Marshal) -> Int? {
        applications.firstIndex { $0.shiftID == id && $0.marshal == who }
    }
}

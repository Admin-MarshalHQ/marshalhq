import SwiftUI

struct Dashboard: View {
    let session: DemoSession
    let now: Date
    let post: () -> Void

    var body: some View {
        let all = session.list(for: 0, now: now)
        let upcoming = all.filter { $0.finalWrap > now }
        let next = upcoming.first { shift in
            if session.manager {
                return session.board.roster(shift.id).contains { $0.decision == .pending }
            }
            return session.board.application(shift.id, .alex)?.decision == .booked
        }
        VStack(alignment: .leading, spacing: 5) {
            Text(session.manager ? "Production dashboard" : "Welcome back, Alex")
                .font(.largeTitle.bold()).tracking(-1.2)
            Text(session.manager ? "Kestrel Yard Locations · Sample data" : "Sample data · All times in London")
                .font(.subheadline).foregroundStyle(.secondary)
        }
        if let shift = next {
            NavigationLink {
                ShiftDetail(session: session, shift: shift)
            } label: {
                Hero(title: session.manager ? "Review applicants" : "Next booking", shift: shift,
                     detail: shift.first.london("EEE d MMM") + " · " +
                       (session.manager ? "\(session.board.booked(shift.id))/\(shift.capacity) booked" : "\(shift.calls.count) " + (shift.calls.count == 1 ? "call" : "calls")))
            }
            .buttonStyle(.plain)
            .accessibilityIdentifier("hero." + shift.id)
        }
        if session.manager {
            Button("Post a sample shift", systemImage: "plus", action: post)
                .buttonStyle(PrimaryButton())
        } else {
            Button("Find shifts", systemImage: "magnifyingglass") { session.tab = 1 }
                .buttonStyle(PrimaryButton())
                .accessibilityIdentifier("findShifts")
        }
        let others = upcoming.filter { $0.id != next?.id }
        if !others.isEmpty {
            Text(session.manager ? "Active shifts" : "Your applications")
                .font(.title3.bold()).padding(.top, 2)
            ForEach(others) { shift in
                ShiftLink(session: session, shift: shift, now: now)
            }
        }
        Text("Use the demo menu to switch roles. Changes stay on this device until you reset the demo or quit the app.")
            .font(.footnote).foregroundStyle(.secondary)
    }
}

struct ShiftLink: View {
    let session: DemoSession
    let shift: Shift
    let now: Date

    private var status: String {
        if session.manager {
            let roster = session.board.roster(shift.id)
            if shift.finalWrap <= now {
                let count = roster.filter { $0.decision == .booked && $0.attendance.count < shift.calls.count }.count
                return count == 0 ? "Recorded" : "\(count) to record"
            }
            let waiting = roster.filter { $0.decision == .pending }.count
            if session.board.booked(shift.id) == shift.capacity { return "Filled" }
            return waiting > 0 ? "\(waiting) to review" : "\(session.board.booked(shift.id))/\(shift.capacity) booked"
        }
        if let item = session.board.application(shift.id, .alex) {
            if item.decision == .pending && !session.board.isOpen(shift, now: now) { return "Recruitment ended" }
            if item.decision == .booked && shift.finalWrap <= now && item.attendance.isEmpty { return "Awaiting record" }
            return item.recordLabel(for: shift)
        }
        return shift.rate
    }

    var body: some View {
        NavigationLink {
            ShiftDetail(session: session, shift: shift)
        } label: {
            VStack(alignment: .leading, spacing: 8) {
                HStack {
                    Text(shift.title).font(.headline)
                    Spacer(minLength: 4)
                    Badge(text: status)
                    Image(systemName: "chevron.right").font(.caption.bold()).foregroundStyle(.tertiary)
                }
                Label(shift.location, systemImage: "mappin")
                Label(shift.schedule, systemImage: "clock")
            }
            .font(.subheadline)
            .panel()
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("shift." + shift.id)
    }
}

struct CallList: View {
    let shift: Shift

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Call and wrap").font(.headline)
            Text("London time · \(shift.calls.count == 1 ? "One call" : "Apply for all \(shift.calls.count) calls")")
                .font(.subheadline).foregroundStyle(.secondary)
            ForEach(shift.calls) { call in
                Divider()
                Text(call.start.london("EEE d MMM yyyy")).font(.subheadline.bold())
                Text(call.start.london("HH:mm") + " to " + call.wrap.london(call.overnight ? "HH:mm · EEE d MMM" : "HH:mm"))
                    .font(.body.monospacedDigit())
            }
        }.panel()
    }
}

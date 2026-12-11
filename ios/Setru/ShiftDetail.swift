import SwiftUI

struct ShiftDetail: View {
    let session: DemoSession
    let shift: Shift
    @State private var confirmWithdrawal = false
    @State private var confirmApplication = false

    var body: some View {
        TimelineView(.periodic(from: .now, by: 60)) { time in
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    Text("SAMPLE SHIFT").font(.caption.bold()).tracking(1.1).foregroundStyle(Brand.action)
                    Text(shift.title).font(.largeTitle.bold())
                    VStack(alignment: .leading, spacing: 8) {
                        Label(shift.location, systemImage: "mappin.and.ellipse")
                        Label(shift.rate, systemImage: "sterlingsign.circle")
                        Label("\(session.board.booked(shift.id)) of \(shift.capacity) booked", systemImage: "person.2")
                    }
                    if session.manager { people(now: time.date) }
                    else { myApplication(now: time.date) }
                    CallList(shift: shift)
                    VStack(alignment: .leading, spacing: 10) {
                        Text("On location").font(.headline)
                        Text(shift.duties)
                        Divider()
                        Text("Travel").font(.headline)
                        Text(shift.travel)
                    }.panel()
                }.padding()
            }
            .background(Brand.paper)
        }
        .navigationTitle(session.manager ? "Manage shift" : "Shift details")
        .navigationBarTitleDisplayMode(.inline)
        .confirmationDialog("Apply for every call on this shift?", isPresented: $confirmApplication, titleVisibility: .visible) {
            Button("Send sample application") {
                session.change { try $0.apply(shift.id, as: .alex, now: Date()) }
            }
        } message: { Text(shift.schedule + " · " + shift.rate) }
        .confirmationDialog("Withdraw from \(shift.title)?", isPresented: $confirmWithdrawal, titleVisibility: .visible) {
            Button("Withdraw", role: .destructive) {
                session.change { try $0.withdraw(shift.id, as: .alex, now: Date()) }
            }
        } message: { Text("This ends your place and removes any booking contact.") }
    }

    @ViewBuilder private func myApplication(now: Date) -> some View {
        if let item = session.board.application(shift.id, .alex) {
            VStack(alignment: .leading, spacing: 10) {
                if item.decision == .pending && !session.board.isOpen(shift, now: now) {
                    Badge(text: "Recruitment ended")
                } else {
                    Badge(text: item.recordLabel(for: shift))
                }
                if let contact = session.board.contact(shift.id, for: .alex, viewer: .marshal(.alex), now: now) {
                    ContactRow(name: "Ellis Wren · Location manager", address: contact)
                } else if item.decision == .pending {
                    Text("You’ll see the manager’s contact if they book you.").font(.subheadline)
                }
                if item.decision == .booked && shift.calls[0].wrap <= now {
                    Attendance(session: session, shift: shift, item: item, now: now)
                }
                if shift.first > now && (item.decision == .pending || item.decision == .booked) {
                    Button(item.decision == .pending ? "Withdraw application" : "Drop out of booking", role: .destructive) {
                        confirmWithdrawal = true
                    }.frame(minHeight: 44)
                }
            }.panel()
        } else if session.board.isOpen(shift, now: now) {
            Button("Apply for this shift", systemImage: "paperplane") { confirmApplication = true }
                .buttonStyle(PrimaryButton())
                .accessibilityIdentifier("apply")
        } else {
            Badge(text: "Recruitment ended")
        }
    }

    @ViewBuilder private func people(now: Date) -> some View {
        let roster = session.board.roster(shift.id)
        Text("Applicants").font(.title3.bold())
        if roster.isEmpty {
            Text("Switch to the marshal demo and apply from Find shifts.").font(.subheadline).panel()
        }
        ForEach(roster) { item in
            NavigationLink {
                ApplicantDetail(session: session, shift: shift, person: item.marshal)
            } label: {
                HStack {
                    VStack(alignment: .leading, spacing: 6) {
                        Text(item.marshal.name).font(.headline)
                        Text(item.marshal.base).font(.footnote).foregroundStyle(.secondary)
                        Badge(text: item.decision == .pending && !session.board.isOpen(shift, now: now)
                              ? "In reserve" : item.recordLabel(for: shift))
                    }
                    Spacer()
                    Image(systemName: "chevron.right").foregroundStyle(.secondary)
                }.panel()
            }.buttonStyle(.plain)
            .accessibilityIdentifier("applicant." + item.marshal.rawValue)
        }
    }
}

struct ContactRow: View {
    let name: String
    let address: String
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Label("Sample booking contact", systemImage: "lock.open").font(.headline)
            Text(name).font(.subheadline)
            Text(verbatim: address).font(.subheadline).foregroundStyle(.secondary)
        }
    }
}

struct ApplicantDetail: View {
    let session: DemoSession
    let shift: Shift
    let person: Marshal
    @State private var decision: Bool?
    var body: some View {
        TimelineView(.periodic(from: .now, by: 60)) { time in
            ScrollView {
                if let item = session.board.application(shift.id, person) {
                    VStack(alignment: .leading, spacing: 16) {
                        Text(shift.title + " · Sample applicant").font(.subheadline).foregroundStyle(.secondary)
                        Text(person.name).font(.largeTitle.bold())
                        Badge(text: item.recordLabel(for: shift))
                        VStack(alignment: .leading, spacing: 10) {
                            Label(person.base, systemImage: "mappin")
                            Text("Experience in their own words").font(.headline)
                            Text(person.experience)
                        }.panel()
                        if let contact = session.board.contact(shift.id, for: person, viewer: .manager, now: time.date) {
                            ContactRow(name: person.name, address: contact).panel()
                        }
                        if item.decision == .pending && time.date < shift.first {
                            if session.board.isOpen(shift, now: time.date) {
                                Button("Accept and book", systemImage: "checkmark") { decision = true }
                                    .buttonStyle(PrimaryButton())
                                    .accessibilityIdentifier("accept")
                            } else { Text("All places are booked. This application is in reserve.") }
                            Button("Decline application", role: .destructive) { decision = false }
                                .frame(maxWidth: .infinity, minHeight: 44)
                        }
                        if item.decision == .booked && shift.calls[0].wrap <= time.date {
                            Attendance(session: session, shift: shift, item: item, now: time.date).panel()
                        }
                    }.padding()
                }
            }
            .background(Brand.paper)
        }
        .navigationTitle("Applicant").navigationBarTitleDisplayMode(.inline)
        .confirmationDialog(decision == true ? "Book \(person.name) for all calls?" : "Decline \(person.name)?",
            isPresented: Binding(get: { decision != nil }, set: { if !$0 { decision = nil } }),
            titleVisibility: .visible, presenting: decision) { accept in
                Button(accept ? "Confirm booking" : "Decline", role: accept ? nil : .destructive) {
                    session.change { try $0.decide(shift.id, for: person, accept: accept, now: Date()) }
                }
            } message: { accept in
                Text(accept ? "Only this pair will see each other’s sample contact details." : "This affects only this application.")
            }
    }
}

struct Attendance: View {
    let session: DemoSession
    let shift: Shift
    let item: Application
    let now: Date
    @State private var selected: Outcome?

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Attendance").font(.headline)
            ForEach(shift.calls.indices, id: \.self) { i in
                let call = shift.calls[i]
                HStack {
                    Text(call.start.london("EEE d MMM"))
                    Spacer()
                    Text(i < item.attendance.count ? item.attendance[i].rawValue : "Unconfirmed")
                        .foregroundStyle(.secondary)
                }.font(.subheadline)
            }
            if item.attendance.contains(.disputed) {
                Text("A disputed call needs a human review. This demo does not send a support request.").font(.footnote)
            }
            if session.manager, item.attendance.count < shift.calls.count,
               shift.calls[item.attendance.count].wrap <= now {
                let call = shift.calls[item.attendance.count]
                Divider()
                Text("Record \(call.start.london("EEE d MMM")) for \(item.marshal.name)").font(.headline)
                ForEach(Outcome.allCases, id: \.rawValue) { result in
                    Button(result.rawValue) { selected = result }
                        .frame(maxWidth: .infinity, minHeight: 44).buttonStyle(.bordered)
                }
                .confirmationDialog("Record this sample outcome?", isPresented: Binding(
                    get: { selected != nil }, set: { if !$0 { selected = nil } }), titleVisibility: .visible,
                    presenting: selected) { result in
                        Button("Record “\(result.rawValue)”") {
                            session.change { try $0.record(result, id: shift.id, person: item.marshal, call: call.start, now: Date()) }
                        }
                    } message: { _ in Text(item.marshal.name + " · " + call.start.london("EEE d MMM")) }
            }
        }
    }
}

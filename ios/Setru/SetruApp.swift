import SwiftUI
import Observation

@main
struct SetruApp: App {
    @State private var session = DemoSession()

    var body: some Scene {
        WindowGroup {
            Workspace(session: session)
                .environment(\.timeZone, London.zone)
                .environment(\.locale, Locale(identifier: "en_GB"))
                .tint(Brand.action)
        }
    }
}

enum Perspective: String { case marshal = "Marshal", manager = "Manager" }

@Observable
final class DemoSession {
    var board = DemoBoard()
    var role: Perspective = .marshal
    var tab = 0
    var error: String?
    var epoch = UUID()

    init() { reset() }

    func reset() {
        do {
            board = try .sample(now: Date())
            role = .marshal
            tab = 0
            epoch = UUID()
            error = nil
        } catch { self.error = error.localizedDescription }
    }

    func change(_ action: (inout DemoBoard) throws -> Void) {
        do { try action(&board) }
        catch { self.error = error.localizedDescription }
    }

    var manager: Bool { role == .manager }

    func list(for tab: Int, now: Date) -> [Shift] {
        let shifts = board.shifts
        if manager {
            if tab == 2 {
                return shifts.filter { $0.calls[0].wrap <= now && board.booked($0.id) > 0 }.reversed()
            }
            return shifts.filter { $0.finalWrap > now }
        }
        if tab == 1 {
            return shifts.filter { board.isOpen($0, now: now) && board.application($0.id, .alex) == nil }
        }
        let mine = shifts.filter { board.application($0.id, .alex) != nil }
        return mine.filter { $0.finalWrap > now } + mine.filter { $0.finalWrap <= now }.reversed()
    }
}

struct Workspace: View {
    @Bindable var session: DemoSession
    @State private var resetPrompt = false
    @State private var posting = false

    var body: some View {
        TabView(selection: $session.tab) {
            screen(0).tag(0).tabItem { Label("Home", systemImage: "house.fill") }
            screen(1).tag(1).tabItem {
                Label(session.manager ? "Shifts" : "Find shifts", systemImage: "calendar")
            }
            screen(2).tag(2).tabItem {
                Label(session.manager ? "Attendance" : "My work", systemImage: "checklist")
            }
        }
        .id(session.epoch)
        .sheet(isPresented: $posting) { PostShift(session: session) }
        .confirmationDialog("Clear the sample bookings and start again?", isPresented: $resetPrompt, titleVisibility: .visible) {
            Button("Reset demo", role: .destructive) { session.reset() }
        }
        .alert("Check this shift", isPresented: Binding(get: { session.error != nil }, set: { if !$0 { session.error = nil } })) {
            Button("OK") { session.error = nil }
        } message: { Text(session.error ?? "") }
    }

    private func screen(_ tab: Int) -> some View {
        NavigationStack {
            TimelineView(.periodic(from: .now, by: 60)) { time in
                ScrollView {
                    VStack(alignment: .leading, spacing: 18) {
                        header
                        if tab == 0 {
                            Dashboard(session: session, now: time.date, post: { posting = true })
                        } else {
                            let items = session.list(for: tab, now: time.date)
                            Text(tab == 1 ? (session.manager ? "Active shifts" : "Find shifts")
                                 : (session.manager ? "Attendance" : "My work")).font(.largeTitle.bold())
                            if tab == 1 && session.manager {
                                Button("Post a sample shift", systemImage: "plus") { posting = true }
                                    .buttonStyle(PrimaryButton())
                            }
                            if items.isEmpty {
                                ContentUnavailableView("No shifts here yet", systemImage: "calendar")
                            }
                            ForEach(items) { shift in
                                ShiftLink(session: session, shift: shift, now: time.date)
                            }
                        }
                    }
                    .padding()
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                .background(Brand.paper)
            }
            // Applying removes the row from Find shifts. Keep its confirmation open.
            .navigationDestination(for: String.self) { id in
                if let shift = session.board.shifts.first(where: { $0.id == id }) {
                    ShiftDetail(session: session, shift: shift)
                        .toolbar(.visible, for: .navigationBar)
                } else {
                    ContentUnavailableView("Shift unavailable", systemImage: "calendar")
                }
            }
            .toolbar(.hidden, for: .navigationBar)
        }
    }

    private var header: some View {
        HStack(spacing: 10) {
            HStack(spacing: 7) {
                Image("Radio").resizable().scaledToFit().frame(width: 23, height: 32)
                    .padding(4).background(Brand.cream, in: RoundedRectangle(cornerRadius: 8))
                Text("Setru").font(.title.weight(.heavy)).tracking(-0.6)
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("Setru")
            Spacer(minLength: 2)
            Menu {
                Button("Marshal view", systemImage: "person") { switchTo(.marshal) }
                Button("Manager view", systemImage: "person.2") { switchTo(.manager) }
                Divider()
                Button("Reset demo", systemImage: "arrow.counterclockwise", role: .destructive) {
                    resetPrompt = true
                }
            } label: {
                HStack(spacing: 6) {
                    Text("\(session.role.rawValue) demo").font(.subheadline.weight(.semibold))
                    Image(systemName: "chevron.down").font(.caption2.bold())
                }
                .padding(.horizontal, 14).padding(.vertical, 8)
                .frame(minHeight: 44)
                .background(Color(uiColor: .secondarySystemGroupedBackground), in: Capsule())
                .overlay(Capsule().stroke(.primary.opacity(0.09), lineWidth: 1))
            }
            .accessibilityHint("Switch between the two sample roles or reset the demo")
            .accessibilityIdentifier("demoMenu")
        }
    }

    private func switchTo(_ role: Perspective) {
        session.role = role
        session.tab = 0
        session.epoch = UUID()
    }
}

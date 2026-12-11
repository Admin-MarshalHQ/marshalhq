import SwiftUI

struct PostShift: View {
    let session: DemoSession
    @Environment(\.dismiss) private var dismiss
    @State private var sample = SampleProduction.weather
    @State private var first = London.day(Date(), offset: 1)
    @State private var days = 1
    @State private var start = London.calendar.date(bySettingHour: 8, minute: 0, second: 0, of: Date())!
    @State private var wrap = London.calendar.date(bySettingHour: 18, minute: 0, second: 0, of: Date())!
    @State private var pounds = "185"
    @State private var unit = Rate.Unit.day
    @State private var places = 2
    @State private var error: String?

    private func minutes(_ date: Date) -> Int {
        London.calendar.component(.hour, from: date) * 60 + London.calendar.component(.minute, from: date)
    }

    private func draft() throws -> Shift {
        try sample.shift(id: UUID().uuidString, first: first, count: days, start: minutes(start),
                         wrap: minutes(wrap), pay: Rate(pounds, unit: unit), places: places)
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("Sample brief") {
                    Picker("Production", selection: $sample) {
                        ForEach(SampleProduction.allCases) { production in
                            Text(production.rawValue).tag(production)
                        }
                    }
                    Text(sample.place).font(.headline)
                    Text(sample.duties)
                    Text(sample.travel).font(.subheadline).foregroundStyle(.secondary)
                }
                Section("London time") {
                    DatePicker("First call", selection: $first, in: London.day(Date(), offset: 0)..., displayedComponents: .date)
                    Stepper("Consecutive calls · \(days)", value: $days, in: 1...7)
                    DatePicker("Call", selection: $start, displayedComponents: .hourAndMinute)
                    DatePicker("Wrap", selection: $wrap, displayedComponents: .hourAndMinute)
                    if let wrapDate = try? London.calls(first: first, count: days, start: minutes(start), wrap: minutes(wrap)).last?.wrap {
                        LabeledContent("Final wrap", value: wrapDate.london("EEE d MMM · HH:mm"))
                    } else {
                        Text(BookingError.invalidTimes.rawValue).foregroundStyle(Brand.action)
                    }
                }
                Section("Same terms for every call") {
                    Picker("Rate unit", selection: $unit) {
                        Text("Per day").tag(Rate.Unit.day)
                        Text("Per hour").tag(Rate.Unit.hour)
                    }.pickerStyle(.segmented)
                    HStack {
                        Text("Rate (£)")
                        TextField("Amount", text: $pounds)
                            .keyboardType(.decimalPad)
                            .multilineTextAlignment(.trailing)
                            .accessibilityLabel("Pounds per " + unit.rawValue)
                    }
                    Stepper("Places · \(places)", value: $places, in: 1...3)
                }
                Section {
                    Button("Post sample shift") {
                        do {
                            let shift = try draft()
                            try session.board.post(shift, now: Date())
                            session.tab = 1
                            dismiss()
                        } catch { self.error = error.localizedDescription }
                    }
                    .frame(maxWidth: .infinity, minHeight: 44)
                } footer: {
                    Text("Only the sample marshal on this iPhone can apply. No vacancy is published online.")
                }
            }
            .scrollDismissesKeyboard(.interactively)
            .navigationTitle("Post a shift")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } } }
            .alert("Check this shift", isPresented: Binding(get: { error != nil }, set: { if !$0 { error = nil } })) {
                Button("OK") { error = nil }
            } message: { Text(error ?? "") }
        }
    }
}

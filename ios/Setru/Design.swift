import SwiftUI

enum Brand {
    static let navy = Color(red: 0.082, green: 0.133, blue: 0.22)
    static let coral = Color(red: 1, green: 0.47, blue: 0.42)
    static let cream = Color(red: 1, green: 0.97, blue: 0.95)
    static let paper = Color(uiColor: UIColor { $0.userInterfaceStyle == .dark
        ? .systemGroupedBackground : UIColor(red: 1, green: 0.97, blue: 0.95, alpha: 1) })
    static let action = Color(uiColor: UIColor { $0.userInterfaceStyle == .dark
        ? UIColor(red: 1, green: 0.57, blue: 0.5, alpha: 1)
        : UIColor(red: 0.65, green: 0.21, blue: 0.18, alpha: 1) })
}

struct PrimaryButton: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.font(.headline).multilineTextAlignment(.center)
            .padding(.horizontal, 14).padding(.vertical, 13)
            .frame(maxWidth: .infinity, minHeight: 50)
            .foregroundStyle(Color.white)
            .background(Color(red: 0.68, green: 0.22, blue: 0.18), in: RoundedRectangle(cornerRadius: 15))
            .opacity(configuration.isPressed ? 0.75 : 1)
    }
}

extension View {
    func panel() -> some View {
        padding(16).frame(maxWidth: .infinity, alignment: .leading)
            .background(Color(uiColor: .secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 18))
            .overlay(RoundedRectangle(cornerRadius: 18).stroke(.primary.opacity(0.09), lineWidth: 1))
    }
}

extension Date {
    func london(_ format: String) -> String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_GB")
        formatter.calendar = London.calendar
        formatter.timeZone = London.zone
        formatter.dateFormat = format
        return formatter.string(from: self)
    }
}

extension Shift {
    var rate: String {
        (Decimal(pay.pence) / 100).formatted(.currency(code: "GBP").locale(Locale(identifier: "en_GB"))
            .precision(.fractionLength(pay.pence % 100 == 0 ? 0 : 2))) + " / " + pay.unit.rawValue
    }
    var schedule: String {
        let firstCall = calls[0]
        let date = first.london("EEE d MMM")
        let times = first.london("HH:mm") + "–" + firstCall.wrap.london("HH:mm")
        let duration = calls.count > 1 ? " · \(calls.count) calls" : ""
        return date + " · " + times + (firstCall.overnight ? " next day" : "") + duration
    }
}

struct Badge: View {
    let text: String
    var body: some View {
        Text(text)
            .font(.caption.bold()).fixedSize(horizontal: false, vertical: true)
            .foregroundStyle(Brand.action)
            .padding(.horizontal, 9).padding(.vertical, 5)
            .background(Brand.action.opacity(0.09), in: Capsule())
    }
}

// A small night skyline drawn with vector shapes, so the card scales with the phone.
struct River: View {
    var body: some View {
        Canvas { context, size in
            let w = size.width, h = size.height
            context.translateBy(x: w - 184, y: h - 124)
            context.fill(Path(ellipseIn: CGRect(x: 64, y: 8, width: 94, height: 94)),
                         with: .linearGradient(Gradient(colors: [.orange, Brand.coral]), startPoint: CGPoint(x: 0, y: 8), endPoint: CGPoint(x: 0, y: 103)))
            let heights: [CGFloat] = [29, 18, 23, 39, 29, 17, 8, 16, 21, 12, 35, 19, 27, 47]
            for (i, height) in heights.enumerated() {
                let x = CGFloat(i) * 14
                context.fill(Path(CGRect(x: x, y: 84 - height, width: 15, height: height)), with: .color(Brand.navy))
                if i % 3 == 0 {
                    context.fill(Path(CGRect(x: x + 7, y: 55 - height, width: 4, height: 30)), with: .color(Brand.navy))
                }
                if i % 2 == 0 {
                    context.fill(Path(CGRect(x: x + 5, y: 80 - height, width: 4, height: 3)), with: .color(.orange.opacity(0.8)))
                }
            }
            context.fill(Path(CGRect(x: 0, y: 84, width: 184, height: 40)), with: .color(Brand.navy))
            for i in 0..<9 {
                let length = CGFloat(34 - i * 3)
                let x = 109 - length / 2 + (i.isMultiple(of: 2) ? 6 : -5)
                context.fill(Path(CGRect(x: x, y: CGFloat(85 + i * 4), width: length, height: 1.5)),
                             with: .color(Brand.coral.opacity(0.85 - Double(i) * 0.08)))
            }
        }
        .accessibilityHidden(true)
    }
}

struct Hero: View {
    let title: String
    let shift: Shift
    let detail: String
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title.uppercased()).font(.caption.bold()).tracking(1.1).foregroundStyle(Color(red: 1, green: 0.72, blue: 0.64))
            Text(shift.title).font(.title.bold()).tracking(-0.7)
            Text(shift.location).font(.subheadline)
            Text(shift.first.london("HH:mm")).font(.system(.largeTitle, design: .rounded, weight: .bold))
                .monospacedDigit().padding(.top, 8)
            Text(detail).font(.subheadline.weight(.semibold))
            Label("View shift", systemImage: "arrow.right").font(.subheadline.bold()).padding(.top, 10)
        }
        .padding(20).frame(maxWidth: .infinity, alignment: .leading)
        .foregroundStyle(.white)
        .background {
            ZStack {
                Brand.navy
                River()
                LinearGradient(colors: [Brand.navy, Brand.navy.opacity(0.85), Brand.navy.opacity(0.08)],
                               startPoint: .leading, endPoint: .trailing)
            }
        }
        .clipShape(RoundedRectangle(cornerRadius: 22))
    }
}

import { disputedRelease } from "./attendance";
import { beforeCall, hasShiftEnded, type Schedule } from "./state";

const outcomes = {
  received: {
    label: "Application received",
    tone: "accent",
    detail: "The manager can review your application. Check here for the outcome.",
  },
  paused: {
    label: "Hiring on hold",
    tone: "accent",
    detail: "Hiring for this shift is paused. Check here for updates.",
  },
  booked: {
    label: "Booked",
    tone: "ok",
    detail: "Your place is confirmed. Open the booking for shift details.",
  },
  filled: {
    label: "Shift filled",
    tone: "booked",
    detail: "Your application can be reviewed again if a place reopens.",
  },
  awaitingAttendance: {
    label: "Attendance pending",
    tone: "neutral",
    detail: "Your last call has ended. Attendance is awaiting confirmation.",
  },
  recruitmentEnded: {
    label: "Recruitment closed",
    tone: "neutral",
    detail: "Recruitment ended before you were booked. Your application closed automatically.",
  },
  managerDropout: {
    label: "Manager reported a dropout",
    tone: "neutral",
    detail: "The manager reported that you could no longer attend. Contact Setru support if this is incorrect.",
  },
  marshalDropout: {
    label: "You dropped out",
    tone: "neutral",
    detail: "You gave up your booking before the first call. The manager was notified.",
  },
  completed: {
    label: "Completed",
    tone: "ok",
    detail: "Your booking was recorded as worked. Contact Support if this needs correcting.",
  },
  shiftCompleted: {
    label: "Shift completed",
    tone: "neutral",
    detail: "The shift has ended. You were not booked.",
  },
  rejected: {
    label: "Rejected",
    tone: "danger",
    detail: "The manager did not accept your application.",
  },
  withdrawn: {
    label: "Withdrawn",
    tone: "neutral",
    detail: "This application is no longer active.",
  },
  cancelled: {
    label: "Booking cancelled",
    tone: "neutral",
    detail: "The shift is closed. You are no longer booked.",
  },
  closed: {
    label: "Shift closed",
    tone: "neutral",
    detail: "This shift is closed and you have no active booking.",
  },
  unavailable: {
    label: "Shift unavailable",
    tone: "neutral",
    detail: "This shift is currently unavailable. Check here for updates.",
  },
} as const;

export function marshalApplicationOutcome(
  status: string,
  shift: Schedule & { status: string; paused: boolean; hiringHeld?: boolean },
  attendance?: string | null,
  now = new Date(),
) {
  // Keep the actual decision visible even when the rest of the shift closes.
  // Do not infer the reporter from a legacy WITHDRAWN row.
  if (status === "MANAGER_REPORTED_DROPOUT") return outcomes.managerDropout;
  if (status === "MARSHAL_DROPOUT") return outcomes.marshalDropout;
  if (status === "RECRUITMENT_ENDED") return outcomes.recruitmentEnded;
  if (status === "SHIFT_ENDED") return outcomes.shiftCompleted;
  if (status === "ACCEPTED" && attendance === disputedRelease) return { label: "Call release under review", tone: "neutral", detail: "Setru is checking the release date. This booking’s completion and reviews are on hold. Contact Support about the disputed calls." } as const;
  if (status === "PRODUCTION_CANCELLED") return { label: "Cancelled by production", tone: "neutral", detail: "Production cancelled your booking. This has no attendance or reliability effect." } as const;
  if (shift.status === "CLOSED") {
    return status === "ACCEPTED" ? outcomes.cancelled : outcomes.closed;
  }
  if (status === "REJECTED") return outcomes.rejected;
  if (status === "WITHDRAWN") return outcomes.withdrawn;
  if (shift.status === "COMPLETED") {
    if (attendance === "UNRESOLVED") return { label: "Attendance under review", tone: "neutral", detail: "Contact support about your booking. Work history is pending." } as const;
    if (attendance === "NOT_WORKED") return { label: "Did not work", tone: "neutral", detail: "This booking has no completion credit. Contact support if this is incorrect." } as const;
    if (status !== "ACCEPTED") return outcomes.shiftCompleted;
    if (attendance === "PARTIAL" || attendance === "PARTIAL_FLAGGED") return { label: "Worked part of the run", tone: "neutral", detail: "Your booking lists the individual calls you worked. This run does not count as fully completed." } as const;
    if (attendance === "WORKED_FLAGGED") return { label: "Worked · feedback withheld", tone: "neutral", detail: "Your work is recorded. Feedback is under review." } as const;
    if (attendance === "WORKED") return outcomes.completed;
    return { label: "Attendance unconfirmed", tone: "neutral", detail: "The shift ended. Individual attendance was not confirmed. This booking has no work-history credit." } as const;
  }
  if (status === "ACCEPTED" && hasShiftEnded(shift, now)) return outcomes.awaitingAttendance;
  if (shift.status === "RECRUITMENT_STOPPED") return status === "ACCEPTED" ? outcomes.booked : outcomes.closed;
  if (shift.status === "OPEN" || shift.status === "FILLED") {
    if (status === "ACCEPTED") return outcomes.booked;
    if (status === "APPLIED") {
      if (!beforeCall(shift, now)) return { label: "Not booked", tone: "neutral", detail: "Call time has passed and you were not booked for this shift." } as const;
      if (shift.paused || shift.hiringHeld) return outcomes.paused;
      return shift.status === "FILLED" ? outcomes.filled : outcomes.received;
    }
  }
  return outcomes.unavailable;
}

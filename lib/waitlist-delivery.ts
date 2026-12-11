import { waitlistSource } from "./waitlist-access";

// Only a current, unconfirmed signup can be retried from the operator panel.
// Keep consent, provider acceptance and inbox receipt separate.
export const unconfirmedWaitlist = {
  source: waitlistSource, withdrawnAt: null, consentToContact: false,
};

export const pendingWaitlist = {
  ...unconfirmedWaitlist,
  delivery: { is: { sentAt: null, notificationId: null, shiftId: null } },
};

// First attempt plus four quick retries. The daily sweep remains a fallback.
export const quickAttemptLimit = 5;

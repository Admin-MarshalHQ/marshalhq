// The staffed window bounds both new accounts and new hiring. Closing
// account registration alone is separate from holding an existing vacancy.
export function utcCutoff(value?: string) {
  if (!value || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)) return null;
  const time = new Date(value);
  // Date silently rolls some impossible dates into the following month.
  const canonical = value.includes(".") ? value : value.replace("Z", ".000Z");
  return Number.isFinite(+time) && time.toISOString() === canonical ? time : null;
}

export function staffedUntil(now = new Date()) {
  const end = utcCutoff(process.env.SETRU_PRIVATE_PILOT_COVER_UNTIL);
  return end && end > now ? end : null;
}

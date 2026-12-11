// Preloaded ONLY in the isolated next start subprocess. No application
// imports or production feature flags. Reject every non-local fetch except
// for the intercepted synthetic mail request.
const assert = require("node:assert/strict");
assert.equal(new URL(process.env.DATABASE_URL).hostname, "127.0.0.1");
assert.equal(new URL(process.env.DATABASE_URL).pathname, "/setru_browser");
assert.equal(new URL(process.env.APP_BASE_URL).hostname, "localhost");
assert.equal(process.env.RESEND_API_KEY, "setru-qa-local");
const localFetch = globalThis.fetch;
// A restart to change operator cover must not restart the provider outage.
let firstConfirmation = true;
let outage = process.env.SETRU_QA_OUTAGE === "1";
globalThis.fetch = async (input, init) => {
  const request = new Request(input, init);
  const target = new URL(request.url);
  if (["localhost", "127.0.0.1", "[::1]"].includes(target.hostname)) return localFetch(request);
  assert.equal(target.href, "https://api.resend.com/emails");
  assert.equal(request.method, "POST");
  assert.equal(request.headers.get("authorization"), "Bearer setru-qa-local");
  const { to, subject, text } = await request.json();
  assert.match(to, /^[a-z]+@example\.invalid$/);
  const bookingFailure = outage && to === "alex@example.invalid" && subject === "You’re booked: QA Future Day";
  if (bookingFailure) outage = false;
  const waitlistFailure = firstConfirmation && to === "retry@example.invalid" && subject === "Confirm your Setru waitlist request";
  if (waitlistFailure) firstConfirmation = false;
  const reject = bookingFailure || waitlistFailure;
  const event = { to, subject, body: text, key: request.headers.get("idempotency-key"), status: reject ? 503 : 200 };
  // Parent captures the pipe in memory. No codes or links go to the test log.
  process.stdout.write("[setru-qa-mail]" + JSON.stringify(event) + "\n");
  return Response.json({}, { status: event.status });
};

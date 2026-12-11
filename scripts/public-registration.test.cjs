const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { AsyncLocalStorage } = require("node:async_hooks");
const url = new URL(process.env.DATABASE_URL);
assert.equal(url.hostname, "127.0.0.1");
assert.equal(url.pathname, "/setru_qa");

const db = new (require("@prisma/client").PrismaClient)();
globalThis.__prisma = db;
const actor = new AsyncLocalStorage();
require.cache[require.resolve("../lib/auth.ts")] = { exports: { auth: async () => ({ user: actor.getStore() }) } };
const { requestPublicCode, signupAction } = require("../app/actions/public-registration.ts");
const { reviewRegistration } = require("../app/actions/registration-review.ts");
const { registrationWindow, publicPack, registrationHash } = require("../lib/beta-registration.ts");
const { requireAgreedRole } = require("../lib/access.ts");
const { GET: download } = require("../app/registration/download/route.ts");
const form = fields => {
  const f = new FormData();
  for (const [key, value] of Object.entries(fields)) f.set(key, value);
  return f;
};
const future = () => new Date(Date.now() + 120000).toISOString();
const pack = { terms: "Synthetic public conditions", notice: "Local test only" };
const email = () => randomUUID() + "@example.invalid";
const config = () => Object.assign(process.env, {
  AUTH_SECRET: randomUUID(), RESEND_API_KEY: "setru-qa-local", EMAIL_FROM: "test@example.invalid",
  SETRU_PUBLIC_REGISTRATION: "1", SETRU_PUBLIC_COVER_UNTIL: future(),
  SETRU_PUBLIC_DOCUMENTS: JSON.stringify(pack),
});
const redirected = async promise => {
  try { return await promise; }
  catch (e) { if (e.digest?.startsWith("NEXT_REDIRECT;")) return e.digest.split(";")[2]; throw e; }
};
const unreadable = { get: () => { throw Error("Closed intake read submitted data"); } };
test.after(() => db.$disconnect());

test("public controls are independent and fail closed before reading any fields", async () => {
  config();
  assert(registrationWindow());
  for (const change of [{ SETRU_PUBLIC_REGISTRATION: "0" }, { SETRU_PUBLIC_DOCUMENTS: "{}" },
    { SETRU_PUBLIC_DOCUMENTS: "bad" }, { SETRU_PUBLIC_COVER_UNTIL: "2099-02-30T12:00:00Z" },
    { SETRU_PUBLIC_COVER_UNTIL: "2020-01-01T00:00:00Z" }, { RESEND_API_KEY: "" },
    { EMAIL_FROM: "" }, { VERCEL_ENV: "preview" }]) {
    config();
    Object.assign(process.env, change);
    assert.equal(registrationWindow(), null);
    assert.match((await requestPublicCode(null, unreadable)).error, /paused/);
    assert.match((await signupAction(null, unreadable)).error, /paused/);
  }
  delete process.env.VERCEL_ENV;
  config();
  // Inspect a production configuration without invoking a live action.
  process.env.VERCEL_ENV = "production";
  process.env.SETRU_PRIVATE_PILOT_ADMISSION = "0";
  process.env.SETRU_WAITLIST_PAUSED = "1";
  assert(registrationWindow());
  delete process.env.VERCEL_ENV;
});

test("public registration, code and decision tables have row security", async () => {
  const rows = await db.$queryRawUnsafe("SELECT relname, relrowsecurity FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relname IN ('BetaSignupCode', 'BetaRegistration', 'BetaDecision')");
  assert.equal(rows.length, 3);
  assert(rows.every(row => row.relrowsecurity));
});

test("failed send, resend, changed terms, private addresses, replay and concurrent account creation", async t => {
  config();
  let fail = false;
  const sent = [];
  t.mock.method(globalThis, "fetch", async (target, opts) => {
    assert.equal(target, "https://api.resend.com/emails");
    sent.push(JSON.parse(opts.body));
    return new Response(null, { status: fail ? 503 : 200 });
  });
  const role = "MARSHAL";
  const request = address => requestPublicCode(null, form({ email: address, role }));
  process.env.FOUNDER_EMAILS = email();
  process.env.PILOT_MANAGER_EMAILS = email();
  process.env.PILOT_PARTICIPANT_EMAILS = email();
  for (const address of [process.env.FOUNDER_EMAILS, process.env.PILOT_MANAGER_EMAILS, process.env.PILOT_PARTICIPANT_EMAILS, "admin@marshalhq.com", "support@setru.co.uk"]) {
    assert.deepEqual(await request(address), { request: { email: address, role } });
  }
  assert.equal(sent.length, 0);
  const address = email();
  const first = await request(address.toUpperCase());
  assert.equal(first.request.email, address);
  const code = sent[0].text.match(/\b\d{8}\b/)[0];
  const inboxHash = registrationHash(address);
  const row = await db.betaSignupCode.findFirstOrThrow({ where: { inboxHash } });
  assert.equal(row.tokenHash, registrationHash(address, role, code));
  assert(+row.expiresAt <= Date.parse(process.env.SETRU_PUBLIC_COVER_UNTIL));
  fail = true;
  assert.deepEqual(await request(address), first);
  assert.equal(await db.betaSignupCode.count({ where: { inboxHash } }), 1);
  fail = false;
  const { termsVersion, noticeVersion } = publicPack();
  const submit = overrides => signupAction(null, form({
    role, email: address, code, termsVersion, noticeVersion, password: "local-rehearsal",
    agreeTerms: "yes", receiveNotice: "yes", ...overrides,
  }));
  for (const fields of [{ role: "MANAGER", companyName: "Test company", displayName: "Test manager" },
    { email: email() }, { termsVersion: "old" }, { noticeVersion: "old" },
    { agreeTerms: "" }, { receiveNotice: "" }, { password: "p".repeat(73) }]) {
    assert((await submit(fields)).error);
  }
  process.env.PILOT_MANAGER_EMAILS = address;
  assert((await submit({})).error);
  delete process.env.PILOT_MANAGER_EMAILS;
  assert.equal(await db.user.count({ where: { email: address } }), 0);
  const results = await Promise.all([redirected(submit({})), redirected(submit({}))]);
  assert.equal(results.filter(r => r === "/login?verified=1&next=/registration").length, 1);
  assert.equal(results.filter(r => r.error).length, 1);
  assert((await submit({})).error);
  assert.equal(await db.betaSignupCode.count({ where: { inboxHash } }), 0);
  assert.equal(sent.filter(s => s.subject === "Your Setru registration").length, 1);
  const count = sent.length;
  assert.deepEqual(await request(address), first);
  assert.equal(sent.length, count);
  const user = await db.user.findUniqueOrThrow({ where: { email: address }, include: { betaRegistration: true } });
  assert.equal(user.betaRegistration.status, "PENDING");
  assert.equal(user.betaRegistration.terms, pack.terms);
  assert.equal(await db.pilotAgreement.count({ where: { userId: user.id } }), 0);
  process.env.PILOT_MARSHAL_EMAILS = address;
  assert.equal(await actor.run(user, () => redirected(requireAgreedRole("MARSHAL"))), "/registration");
  process.env.SETRU_PUBLIC_DOCUMENTS = "{}";
  const receipt = await actor.run(user, download);
  assert((await receipt.text()).includes(pack.notice));
  assert.equal((await actor.run({ id: randomUUID() }, download)).status, 404);
});

test("founder decisions require fresh authorisation, serialise hirer capacity and support holds after cutoff", async t => {
  config();
  t.mock.method(require("next/cache"), "revalidatePath", () => {});
  const founder = { email: email(), id: randomUUID(), founderPasscode: true, founderIssuedAt: Date.now(), emailVerifiedAt: new Date() };
  process.env.FOUNDER_EMAILS = founder.email;
  const accounts = await Promise.all(Array.from({length: 4}, () => db.user.create({
    data: { email: email(), passwordHash: "fixture", role: "MANAGER", emailVerifiedAt: new Date(),
      betaRegistration: { create: { role: "MANAGER", ...publicPack() } } },
  })));
  const decide = (i, key, rev = 0, decision = "APPROVED", by = founder) => actor.run(by, () =>
    redirected(reviewRegistration(accounts[i].id, rev, form({ evidence: "QA-REF", hirerRef: key, decision }))));
  assert.equal(await decide(0, "GB-A", 0, "APPROVED", accounts[0]), "/");
  assert.match(await decide(0, "GB-A", 0, "APPROVED", {...founder, founderIssuedAt: 1}), /login\/founder/);
  assert.match(await decide(0, ""), /result=invalid/);
  assert.match(await decide(0, "gb-a"), /result=saved/);
  assert.match(await decide(0, "GB-A", 0, "HELD"), /result=changed/);
  const race = await Promise.all([decide(1, "GB-B"), decide(2, "GB-C")]);
  assert.equal(race.filter(v => v.endsWith("=saved")).length, 1);
  assert.equal(race.filter(v => v.endsWith("=full")).length, 1);
  assert.match(await decide(3, "GB-A"), /result=saved/);
  const held = race[0].endsWith("=full") ? 1 : 2;
  process.env.SETRU_PUBLIC_COVER_UNTIL = "2020-01-01T00:00:00Z";
  assert.match(await decide(0, "", 1, "HELD"), /result=saved/);
  assert.match(await decide(3, "", 1, "HELD"), /result=saved/);
  assert.match(await decide(held, "GB-D"), /result=uncovered/);
  process.env.SETRU_PUBLIC_COVER_UNTIL = future();
  assert.match(await decide(held, "GB-D"), /result=saved/);
  assert.equal(await db.betaDecision.count({where:{userId:accounts[0].id}}), 2);
  assert.equal(await actor.run(accounts[held], () => redirected(requireAgreedRole("MANAGER"))), "/pilot-access");
});

test("private preparation checks the current decision, supported capacity and draft owner on every write", async t => {
  config();
  t.mock.method(require("next/cache"), "revalidatePath", () => {});
  const { submitBetaDraft, prepareBetaProfile } = require("../app/actions/beta-preparation.ts");
  const manager = await db.user.create({ data: {
    email: email(), passwordHash: "fixture", role: "MANAGER", emailVerifiedAt: new Date(),
    betaRegistration: { create: { ...publicPack(), role: "MANAGER", status: "PENDING" } },
  }});
  const fields = { productionName: "Synthetic beta", location: "London", startDate: "2099-12-01",
    endDate: "2099-12-02", dailyStartTime: "20:00", dailyEndTime: "06:00", marshalsNeeded: 3,
    rate: 27, rateUnit: "HOUR", duties: "Liaise with pedestrians.", engagementTerms: "QA only, direct hire." };
  const save = (revision, overrides = {}) => actor.run(manager, () =>
    redirected(submitBetaDraft(revision, null, form({ ...fields, ...overrides }))));
  assert.match((await save(0)).error, /Access has changed/);
  const update = data => db.betaRegistration.update({ where: { userId: manager.id }, data });
  await update({ revision: 1, status: "APPROVED", hirerRef: "GB-D" });
  assert.match((await save(0)).error, /Access has changed/);
  assert.match((await save(1, { marshalsNeeded: 4 })).error, /three/);
  assert.match((await save(1, { engagementTerms: "" })).error, /engagement terms/);
  assert.match((await actor.run(manager, () => prepareBetaProfile(1, null, unreadable))).error, /Access has changed/);
  const results = await Promise.all([save(1), save(1)]);
  assert.equal(results.filter(r => r === "/registration").length, 1);
  assert.equal(results.filter(r => r.error?.includes("already")).length, 1);
  const drafts = await db.shift.findMany({ where: {managerId: manager.id}, include: {vacancyReleases: true} });
  assert.equal(drafts.length, 1);
  assert.equal(drafts[0].status, "DRAFT");
  assert.equal(drafts[0].vacancyReleases.length, 0);
  await update({ status: "HELD", hirerRef: null, revision: 2 });
  assert.match((await save(1)).error, /Access has changed/);
});


test("expired codes and a closed window cannot create an account, and an inbox has its own send limit", async t => {
  config();
  const sent = [];
  t.mock.method(globalThis, "fetch", async (target, opts) => {
    assert.equal(target, "https://api.resend.com/emails");
    sent.push(JSON.parse(opts.body));
    return new Response(null, {status: 200});
  });
  const address = email();
  const fields = { email: address, role: "MARSHAL" };
  for (let i = 0; i < 4; i++) await requestPublicCode(null, form(fields));
  assert.equal(sent.length, 3);
  const code = sent[0].text.match(/\b\d{8}\b/)[0];
  const {termsVersion, noticeVersion} = publicPack();
  const submit = () => signupAction(null, form({...fields, code, password: "test-password",
    termsVersion, noticeVersion, agreeTerms: "yes", receiveNotice: "yes" }));
  process.env.SETRU_PUBLIC_REGISTRATION = "0";
  assert.match((await submit()).error, /paused/);
  process.env.SETRU_PUBLIC_REGISTRATION = "1";
  await db.betaSignupCode.updateMany({where: { inboxHash: registrationHash(address) }, data: { expiresAt: new Date(0) }});
  assert.match((await submit()).error, /code/);
  assert.equal(await db.user.count({ where: {email:address} }),0);
});

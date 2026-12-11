// The real queue codec, callback and Prisma outbox run against local fixtures.
// No network requests leave this test. Production mode only selects the SDK path.
const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { PrismaClient } = require("@prisma/client");

test("04:47 booking survives an outage, duplicate delivery and a later withdrawal", async t => {
  const url = new URL(process.env.DATABASE_URL);
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/setru_qa");
  const db = new PrismaClient();
  globalThis.__prisma = db;
  t.after(() => db.$disconnect());

  const manager = await db.user.create({ data: {
    email: randomUUID() + "@example.invalid", role: "MANAGER", passwordHash: "unused", emailVerifiedAt: new Date(),
  } });
  const marshal = await db.user.create({ data: {
    email: randomUUID() + "@example.invalid", role: "MARSHAL", passwordHash: "unused", emailVerifiedAt: new Date(),
    marshalProfile: { create: { fullName: "Test marshal", baseLocation: "London", travelRadiusMiles: 10, experienceSummary: "QA" } },
  } });
  const day = new Date("2099-01-12");
  const shift = await db.shift.create({ data: {
    managerId: manager.id, productionName: "Test call", location: "QA", duties: "QA", startDate: day, endDate: day,
    dailyStartTime: "06:00", dailyEndTime: "14:00", rate: 20, status: "FILLED", marshalsNeeded: 1,
  } });
  const app = await db.application.create({ data: { shiftId: shift.id, marshalId: marshal.id, status: "ACCEPTED" } });
  Object.assign(process.env, {
    PILOT_MANAGER_EMAILS: manager.email, PILOT_MARSHAL_EMAILS: marshal.email, AUTH_SECRET: randomUUID(),
    RESEND_API_KEY: "synthetic", VERCEL_ENV: "production", VERCEL_REGION: "iad1",
    VERCEL_DEPLOYMENT_ID: "dpl_synthetic", VERCEL_OIDC_TOKEN: "fixture." + Buffer.from(JSON.stringify({ exp: 4102444800 })).toString("base64url") + ".fixture", NODE_ENV: "production",
  });
  const sent = [], published = [], acknowledgements = [];
  let available = false, queueAvailable = true;
  t.mock.method(globalThis, "fetch", async (input, init) => {
    const endpoint = new URL(input);
    if (endpoint.href === "https://api.resend.com/emails") {
      sent.push({ at: Date.now(), to: JSON.parse(init.body).to, key: new Headers(init.headers).get("idempotency-key") });
      return new Response(null, { status: available ? 200 : 503 });
    }
    if (init.method === "POST" && endpoint.pathname.includes("setru-shift-mail")) {
      if (!queueAvailable) return new Response(null, { status: 503 });
      published.push({ msg: JSON.parse(await new Response(init.body).text()), headers: new Headers(init.headers) });
      return Response.json({ messageId: "msg-1" });
    }
    if (init.method === "DELETE") {
      acknowledgements.push(endpoint.pathname);
      return new Response(null, { status: 204 });
    }
    throw new Error("Unexpected operation in isolated test");
  });
  const { saveNotice, flushNotificationEmails } = require("../lib/notify.ts");
  const { shiftMailTopic, verifiedJob } = require("../lib/shift-mail-retry.ts");
  const { processShiftRetry, retryTiming } = require("../lib/shift-mail-worker.ts");
  const { POST } = require("../app/api/queues/shift-mail/route.ts");
  const metadata = { topicName: shiftMailTopic, deliveryCount: 1 };
  const start = Date.parse("2099-01-12T04:47:00Z");
  t.mock.timers.enable({ apis: ["Date"], now: start });
  const booking = () => saveNotice(db, {
    userId: marshal.id, kind: "APPLICATION_ACCEPTED", subject: "Booked for Test call",
    body: "Synthetic booking", link: "/marshal/applications/" + app.id,
  }, shift.id);
  const id = await booking();
  await flushNotificationEmails([id]);
  assert.equal(sent.length, 1);
  assert.equal(published.length, 1);
  const { msg, headers } = published[0];
  assert.equal(headers.get("vqs-delay-seconds"), "30");
  assert.deepEqual(Object.keys(msg).sort(), ["id", "proof", "until"]);
  assert.equal(verifiedJob(msg), id);
  assert.equal(verifiedJob({ ...msg, until: msg.until + 1000 }), null);
  assert.equal(verifiedJob({ ...msg, id: "other" }), null);
  assert.equal(verifiedJob(null), null);
  const checkDelay = seconds => assert.rejects(processShiftRetry(msg, metadata), err => {
    assert.deepEqual(retryTiming(err, metadata), { afterSeconds: seconds });
    return true;
  });
  await checkDelay(30);
  assert.equal(sent.length, 1);
  t.mock.timers.tick(30000);
  await processShiftRetry(msg, { ...metadata, topicName: "other" });
  await processShiftRetry({ ...msg, proof: "0".repeat(64) }, metadata);
  assert.equal(sent.length, 1);
  for (const delay of [60, 120, 240, 480]) {
    await checkDelay(delay);
    t.mock.timers.tick(delay * 1000);
  }
  available = true;
  const callback = () => POST(new Request("https://example.invalid/api/queues/shift-mail", {
    method: "POST", headers: {
      "ce-type": "com.vercel.queue.v2beta", "ce-vqsqueuename": shiftMailTopic, "ce-vqsconsumergroup": "fixture",
      "ce-vqsmessageid": "msg-1", "ce-vqsreceipthandle": "fixture", "content-type": "application/json",
    }, body: JSON.stringify(msg),
  }));
  const result = await callback();
  assert.equal(result.ok, true, await result.text());
  assert.equal(acknowledgements.length, 1);
  await processShiftRetry(msg, metadata);
  assert.deepEqual(sent.map(x => (x.at - start) / 1000), [0, 30, 90, 210, 450, 930]);
  assert(sent.every(x => x.to === marshal.email && x.key === "setru-" + id));
  assert((await db.mailDelivery.findUniqueOrThrow({ where: { id } })).sentAt);
  assert.equal(published.length, 1);

  available = false;
  const race = await booking();
  await flushNotificationEmails([race]);
  t.mock.timers.tick(30000);
  available = true;
  await Promise.allSettled([processShiftRetry(published[1].msg, metadata), flushNotificationEmails([race], true)]);
  assert.equal(sent.filter(x => x.key === "setru-" + race).length, 2);
  assert((await db.mailDelivery.findUniqueOrThrow({ where: { id: race } })).sentAt);
  available = false;
  const withdrawn = await booking();
  await flushNotificationEmails([withdrawn]);
  await db.application.update({ where: { id: app.id }, data: { status: "WITHDRAWN" } });
  t.mock.timers.tick(30000);
  await processShiftRetry(published[2].msg, metadata);
  assert.equal(sent.filter(x => x.key === "setru-" + withdrawn).length, 1);
  assert.equal(await db.mailDelivery.findUnique({ where: { id: withdrawn } }), null);
  // A queue outage must leave the outbox available for a manual retry.
  queueAvailable = false;
  const cancelled = await saveNotice(db, { userId: marshal.id, kind: "SHIFT_STATUS_CHANGED",
    subject: "Shift cancelled", body: "Synthetic cancellation" }, shift.id);
  await flushNotificationEmails([cancelled]);
  assert.equal((await db.mailDelivery.findUniqueOrThrow({ where: { id: cancelled } })).sentAt, null);
  available = true;
  await flushNotificationEmails([cancelled], true);
  assert((await db.mailDelivery.findUniqueOrThrow({ where: { id: cancelled } })).sentAt);
  assert.equal(published.length, 3);
  assert.equal((await POST(new Request("https://example.invalid", { method: "POST" }))).status, 404);
  await t.test("waitlist confirmation retries without resubmission, then stops on success or withdrawal", async () => {
    const { waitlistSource } = require("../lib/waitlist-access.ts");
    const pending = async role => db.mailDelivery.create({ data: { waitlist: { create: {
      email: "early@example.invalid", role, name: "", location: "", note: "",
      source: waitlistSource, consentToContact: false,
    } } } });
    queueAvailable = true;
    available = false;
    const first = await pending("MANAGER");
    await flushNotificationEmails([first.id]);
    assert.equal(published.length, 4, "waitlist retry must be scheduled without another visit");
    const wake = published[3];
    assert.equal(wake.headers.get("vqs-delay-seconds"), "30");
    assert.equal(verifiedJob(wake.msg), first.id);
    assert.deepEqual(Object.keys(wake.msg).sort(), ["id", "proof", "until"]);
    t.mock.timers.tick(30000);
    await assert.rejects(processShiftRetry(wake.msg, metadata), e => {
      assert.deepEqual(retryTiming(e, metadata), { afterSeconds: 60 });
      return true;
    });
    available = true;
    t.mock.timers.tick(60000);
    await processShiftRetry(wake.msg, metadata);
    await processShiftRetry(wake.msg, metadata);
    assert.equal(sent.filter(s => s.key === "setru-" + first.id).length, 3);
    assert((await db.mailDelivery.findUniqueOrThrow({where:{id:first.id}})).sentAt);
    available = false;
    const second = await pending("MARSHAL");
    await flushNotificationEmails([second.id]);
    const cancelWake = published[4].msg;
    await db.waitlistEntry.update({ where:{id:second.waitlistId}, data:{withdrawnAt:new Date()} });
    t.mock.timers.tick(30000);
    await processShiftRetry(cancelWake, metadata);
    assert.equal(sent.filter(s => s.key === "setru-" + second.id).length, 1);
    assert.equal(await db.mailDelivery.findUnique({where:{id:second.id}}), null);
  });
  process.env.VERCEL_ENV = "preview";
  assert.equal((await callback()).status, 404);
  t.mock.timers.tick(7200000);
  assert.equal(verifiedJob(msg), null);
});

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { AsyncLocalStorage } = require("node:async_hooks");

test("pilot scheduling, attendance and application cutoffs", () => {
  const { validShiftWindow, shiftStartDateTime, classifyWithdraw } = require("../lib/state.ts");
  const { ShiftDraftSchema } = require("../lib/zod.ts");
  const { actionableApplicantCount } = require("../lib/workspace-shifts.ts");
  const { marshalApplicationOutcome } = require("../lib/application-outcome.ts");
  const { formatDate } = require("../lib/format.ts");
  const spring = new Date("2027-03-28"), autumn = new Date("2027-10-31");
  assert.equal(validShiftWindow(spring, spring, "01:30", "02:30"), false);
  assert.equal(validShiftWindow(spring, spring, "00:30", "01:30"), false);
  assert.equal(validShiftWindow(autumn, autumn, "01:30", "02:30"), true);
  assert.equal(shiftStartDateTime(autumn, "01:30").toISOString(), "2027-10-31T00:30:00.000Z");
  const date = new Date("2027-06-01");
  const shift = { startDate: date, endDate: date, dailyStartTime: "00:30", dailyEndTime: "08:00", paused: false,
    status: "OPEN", pendingCount: 2, bookedCount: 0, marshalsNeeded: 1 };
  const call = shiftStartDateTime(date, "00:30");
  assert.match(formatDate(call), /Tue,? 1 Jun/);
  assert.equal(actionableApplicantCount(shift, call), 0);
  assert.equal(marshalApplicationOutcome("APPLIED", shift, null, call).label, "Not booked");
  assert.equal(classifyWithdraw({ status: "APPLIED" }, { ...shift, status: "FILLED" }, new Date(+call - 1)), "allowed");
  assert.equal(classifyWithdraw({ status: "APPLIED" }, shift, call), "stale");
  const { hasShiftEnded, londonCallDate } = require("../lib/state.ts");
  const { schedulesOverlap, shiftConflicts } = require("../lib/availability.ts");
  const { formatShiftBlock } = require("../lib/format.ts");
  const nights = { startDate:new Date("2027-06-01"), endDate:new Date("2027-06-03"), dailyStartTime:"20:00", dailyEndTime:"06:00" };
  const morning = { startDate:new Date("2027-06-04"), endDate:new Date("2027-06-04"), dailyStartTime:"05:59", dailyEndTime:"11:00" };
  assert(schedulesOverlap(nights, morning) && schedulesOverlap(morning, nights));
  assert(!schedulesOverlap(nights, {...morning, dailyStartTime:"06:00"}));
  assert(!schedulesOverlap(nights, {...nights, dailyStartTime:"08:00",dailyEndTime:"16:00"}));
  assert.equal(shiftConflicts(nights,[],[morning]),"marked-unavailable");
  assert.equal(shiftConflicts({...nights,dailyEndTime:"00:00"},[],[morning]),null);
  assert.equal(londonCallDate(new Date("2027-06-01T23:30Z")).toISOString().slice(0,10),"2027-06-02");
  assert(!hasShiftEnded(nights,new Date("2027-06-04T04:59:59Z")));
  assert(hasShiftEnded(nights,new Date("2027-06-04T05:00:00Z")));
  assert.match(formatShiftBlock(nights.startDate,nights.endDate,"20:00","06:00"),/Final wrap Fri,? 4 Jun 2027 at 06:00/);
  assert(!validShiftWindow(new Date("2027-03-26"),new Date("2027-03-29"),"01:30","07:00"));
  assert(!validShiftWindow(new Date("2027-03-27"),new Date("2027-03-27"),"20:00","01:30"));
  assert(validShiftWindow(new Date("2027-03-27"),new Date("2027-03-28"),"20:00","06:00"));
  const draft = { productionName: "QA", location: "London", startDate: "2027-06-01", endDate: "2027-06-01",
    dailyStartTime: "06:00", dailyEndTime: "18:00", marshalsNeeded: 1, rate: 0.01, rateUnit: "HOUR", duties: "Unit base" };
  assert(ShiftDraftSchema.safeParse(draft).success);
  for (const invalid of [{rate:0}, { endDate:"2027-05-31" }, {dailyEndTime:"06:00"}, { startDate:"2027-02-30",endDate:"2027-02-30" }]) {
    assert(!ShiftDraftSchema.safeParse({...draft,...invalid}).success);
  }
});

test("logged workflow regressions against disposable PostgreSQL", async t => {
  const dbUrl = new URL(process.env.DATABASE_URL);
  assert.equal(dbUrl.hostname, "127.0.0.1");
  assert.equal(dbUrl.pathname, "/setru_qa");
  process.env.SETRU_FIXTURE_INTAKE = "1";
  const { PrismaClient } = require("@prisma/client");
  // These scheduling regressions move fixture dates directly. Isolate vacancy
  // clearance; its actual authorisation and stale-brief behaviour have a separate DB suite.
  const clearance = require("../lib/vacancy-brief.ts");
  require.cache[require.resolve("../lib/vacancy-brief.ts")].exports = { ...clearance, clearedFor: () => true, briefVersion: () => "synthetic-brief" };
  const actor = new AsyncLocalStorage();
  let failNotice;
  const db = new PrismaClient().$extends({ query: { mailDelivery: { async create({ args, query }) {
    if (failNotice && args.data.notification?.create?.kind === failNotice) throw new Error("Simulated notice unavailable");
    return query(args);
  } } } });
  globalThis.__prisma = db;
  t.after(() => db.$disconnect());
  require.cache[require.resolve("../lib/auth.ts")] = { exports: { auth: async () => ({ user:actor.getStore() }) } };
  t.mock.method(require("next/cache"), "revalidatePath", () => {});
  const shifts = require("../app/actions/shifts.ts");
  const hiring = require("../app/actions/hiring.ts");
  const { submitReviewAction } = require("../app/actions/reviews.ts");
  const { updateSupportRequestNoteAction, setSupportRequestResolvedAction, correctPilotRoleAction } = require("../app/actions/founder.ts");
  const { saveManagerProfileAction, saveMarshalProfileAction } = require("../app/actions/profile.ts");
  const { submitWaitlistEntryAction } = require("../app/actions/waitlist.ts");
  const { dispatchDelivery } = require("../lib/notify.ts");
  const nonce = randomUUID();
  process.env.AUTH_SECRET = nonce;
  process.env.RESEND_API_KEY = "local-only";
  delete process.env.SUPPORT_NOTIFY_EMAIL;
  let mailOK = true;
  const sent = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://api.resend.com/emails");
    sent.push({ ...JSON.parse(options.body), key: options.headers["Idempotency-Key"] });
    return new Response(null, {status:mailOK ? 200 : 503});
  });
  const user = (name, role) => db.user.create({ data: { email: name+"-"+nonce+"@example.com",
    emailVerifiedAt:new Date(), passwordHash:"fixture", role, phone:"+447700900011",
    ...(role === "MARSHAL" ? {marshalProfile:{create:{fullName:name,baseLocation:"London",travelRadiusMiles:20,experienceSummary:"Location work"}}}
      : {managerProfile:{create:{companyName:"QA",displayName:name}}}) } });
  const [manager, marshal, waiting, founder] = await Promise.all([user("manager","MANAGER"),user("marshal","MARSHAL"),user("waiting","MARSHAL"),user("founder","MANAGER")]);
  process.env.FOUNDER_EMAILS = founder.email;
  process.env.PILOT_PARTICIPANT_EMAILS = [manager, marshal, waiting].map(u=>u.email).join(",");
  await require("./pilot-agreement-fixture.cjs").seedAgreements(db, manager, [marshal,waiting]);
  const fresh = {...founder,founderPasscode:true,founderIssuedAt:Date.now()};
  const run = (u, fn, ...args) => actor.run(u, () => fn(...args));
  const redirectTo = async (u, fn, ...args) => {
    try { await run(u, fn, ...args); } catch(e) { if(e.digest?.startsWith("NEXT_REDIRECT;")) return e.digest.split(";")[2]; throw e; }
    throw Error("Expected redirect");
  };
  const form = obj => { const f=new FormData(); for(const [k,v] of Object.entries(obj)) f.set(k,v); return f; };
  const terms = { productionName:nonce, location:"London", startDate:"2099-05-06",endDate:"2099-05-06",
    dailyStartTime:"07:00",dailyEndTime:"18:00",marshalsNeeded:"1",rate:"20",rateUnit:"HOUR",duties:"Unit base" };
  const makeShift = async (status="OPEN") => db.shift.create({data:{ ...terms, startDate:new Date(terms.startDate),
    endDate:new Date(terms.endDate),marshalsNeeded:1,rate:20,status,managerId:manager.id }});
  const apply = (shift, person, status="APPLIED") => db.application.create({data:{shiftId:shift.id,marshalId:person.id,status,termsVersion:"synthetic-brief"}});
  await t.test("private history includes missing and challenged outcomes without adding completion credit", async () => {
    globalThis.React = require("react");
    const historyPage = require("../app/marshal/history/page.tsx").default;
    const { renderToStaticMarkup } = require("react-dom/server");
    async function record(name, person, attendance) {
      const shift = await makeShift("COMPLETED");
      await db.shift.update({ where: { id: shift.id }, data: { productionName: name } });
      const booking = await apply(shift, person, "ACCEPTED");
      await db.application.update({ where: { id: booking.id }, data: { attendance } });
    }
    await record("Legacy blank call", marshal, null);
    await record("Unsettled call", marshal, "UNRESOLVED");
    await record("Missed call", marshal, "NOT_WORKED");
    await record("Other marshal only", waiting, "WORKED");
    const page = renderToStaticMarkup(await run(marshal, historyPage));
    for (const label of ["Legacy blank call", "Individual attendance unconfirmed", "Unsettled call",
      "Awaiting founder review", "Missed call", "Did not work", "Ask for an attendance correction"]) {
      assert.ok(page.includes(label), label);
    }
    assert.doesNotMatch(page, /Other marshal only/);
    assert.match(page, /Shifts recorded as worked<[^>]+><p[^>]*>0<\/p>/);
  });
  await t.test("publish and book a run of nights, then record and correct individual calls", async () => {
    const fields = {...terms, startDate:"2098-05-01", endDate:"2098-05-03", dailyStartTime:"20:00", dailyEndTime:"06:00"};
    const path = await redirectTo(manager, shifts.saveDraftShiftAction, null, form(fields));
    const runId = path.split("/").at(-1);
    const draft = await db.shift.findUniqueOrThrow({where:{id:runId}});
    await redirectTo(manager,shifts.publishShiftAction,runId,draft.updatedAt.toISOString());
    await redirectTo(marshal,hiring.applyToShiftAction,null,form({shiftId:runId,briefVersion:"synthetic-brief",noticeVersion:clearance.applicationNoticeVersion}));
    const booking = await db.application.findFirstOrThrow({where:{shiftId:runId,marshalId:marshal.id}});
    await redirectTo(manager,hiring.acceptApplicationAction,booking.id);
    const morning = await makeShift();
    await db.shift.update({where:{id:morning.id},data:{startDate:new Date("2098-05-04"),endDate:new Date("2098-05-04"),dailyStartTime:"05:59",dailyEndTime:"09:00"}});
    assert.match((await run(marshal,hiring.applyToShiftAction,null,form({shiftId:morning.id,briefVersion:"synthetic-brief",noticeVersion:clearance.applicationNoticeVersion}))).error,/overlap/);
    const candidate = await apply(morning,marshal);
    assert.match(await redirectTo(manager,hiring.acceptApplicationAction,candidate.id),/conflict/);
    await db.shift.update({where:{id:morning.id},data:{dailyStartTime:"06:00"}});
    assert.match(await redirectTo(manager,hiring.acceptApplicationAction,candidate.id),/booking/);
    await db.shift.update({where:{id:runId},data:{startDate:new Date("2020-05-01"),endDate:new Date("2020-05-03")}});
    const attend = (date, outcome) => form({callDate:date,[booking.id]:outcome});
    assert.match(await redirectTo(manager,shifts.completeShiftAction,runId,attend("2020-05-02","WORKED")),/stale/);
    for (const [date, outcome] of [["2020-05-01","WORKED"],["2020-05-02","NOT_WORKED"],["2020-05-03","WORKED"]]) {
      await redirectTo(manager,shifts.completeShiftAction,runId,attend(date,outcome));
      assert.match(await redirectTo(manager,shifts.completeShiftAction,runId,attend(date,outcome)),/stale/);
    }
    const saved = () => db.application.findUniqueOrThrow({where:{id:booking.id}});
    assert.equal((await saved()).attendance,"PARTIAL");
    assert.equal((await saved()).attendanceDays["2020-05-02"],"NOT_WORKED");
    const corrected = attend("2020-05-02","WORKED");
    corrected.set("previous","NOT_WORKED"); corrected.set("applicationId",booking.id); corrected.set("reason","Confirmed with production");
    await redirectTo(fresh,shifts.resolveAttendanceAction,runId,corrected);
    assert.equal((await saved()).attendance,"WORKED");
    assert.match(await redirectTo(fresh,shifts.resolveAttendanceAction,runId,corrected),/stale/);
    const audit = await db.attendanceChange.findFirstOrThrow({where:{applicationId:booking.id}});
    assert.equal(audit.callDate.toISOString().slice(0,10),"2020-05-02");
  });
  await t.test("mid-run release preserves worked calls and frees dates for replacement bookings", async () => {
    const {dayAfter} = require("../lib/state.ts");
    const today = new Date(new Date().toISOString().slice(0,10));
    const startDate = dayAfter(today,-2), endDate = dayAfter(today,3), released = dayAfter(today,1);
    const shift = await makeShift("FILLED");
    await db.shift.update({where:{id:shift.id},data:{startDate,endDate}});
    const booking = await apply(shift,marshal,"ACCEPTED");
    const attendance = form({callDate:startDate.toISOString().slice(0,10),[booking.id]:"WORKED"});
    await redirectTo(manager,shifts.completeShiftAction,shift.id,attendance);
    assert.match(await redirectTo(manager,shifts.closeShiftAction,shift.id,"FILLED",[booking.id]),/close=attendance/);
    const fields = form({releaseDate:released.toISOString().slice(0,10)});
    await redirectTo(manager,shifts.releaseRemainingCallsAction,shift.id,booking.id,0,fields);
    assert.match(await redirectTo(manager,shifts.releaseRemainingCallsAction,shift.id,booking.id,0,fields),/stale/);
    const saved = await db.application.findUniqueOrThrow({where:{id:booking.id}});
    assert.equal(+saved.releasedFrom,+released);
    assert.equal(saved.attendanceDays[startDate.toISOString().slice(0,10)],"WORKED");
    const next = await makeShift();
    await db.shift.update({where:{id:next.id},data:{startDate:released,endDate:released}});
    const app = await apply(next,marshal);
    assert.match(await redirectTo(manager,hiring.acceptApplicationAction,app.id),/booking/);
  });
  await t.test("fresh pair lookup enforces both accounts, current roster, releases and wrap expiry", async () => {
    const { bookedManagerContact, bookedMarshalContacts, bookingContactEndsAt } = require("../lib/booking-contacts.ts");
    const d = date => new Date(date);
    const shift = await db.shift.update({ where: { id: (await makeShift()).id }, data: {
      status: "RECRUITMENT_STOPPED", startDate: d("2027-03-26"), endDate: d("2027-03-29"),
      dailyStartTime: "20:00", dailyEndTime: "06:00",
    } });
    const a = await apply(shift, marshal, "ACCEPTED");
    const outsiderApp = await apply(shift, waiting);
    const cutoff = d("2027-04-06T05:00Z");
    assert.equal(+bookingContactEndsAt(shift, null), +cutoff);
    const before = new Date(+cutoff-1);
    const asMarshal = (when=before, booking=a) => bookedManagerContact(marshal.id, shift, booking, when);
    const asManager = (when=before, booking=a) => bookedMarshalContacts(manager.id, shift, [booking, outsiderApp], when);
    assert.equal((await asMarshal()).email, manager.email);
    assert.deepEqual((await asManager()).map(x=>x.id), [marshal.id]);
    assert.equal(await asMarshal(cutoff), null);
    assert.deepEqual(await asManager(cutoff), []);
    assert.equal(await bookedManagerContact(waiting.id, shift, a, before), null);
    assert.deepEqual(await bookedMarshalContacts(waiting.id, shift, [a], before), []);
    for (const actor of [manager,marshal]) {
      await db.user.update({where:{id:actor.id},data:{disabledAt:new Date()}});
      assert.equal(await asMarshal(), null);
      assert.deepEqual(await asManager(), []);
      await db.user.update({where:{id:actor.id},data:{disabledAt:null}});
    }
    await db.marshalProfile.update({where:{userId:marshal.id},data:{paused:true}});
    assert.equal(await asMarshal(), null);
    assert.deepEqual(await asManager(), []);
    await db.marshalProfile.update({where:{userId:marshal.id},data:{paused:false}});
    await db.shift.update({where:{id:shift.id},data:{paused:true}});
    assert.deepEqual(await asManager(), []);
    assert.equal(await asMarshal(), null);
    await db.shift.update({where:{id:shift.id},data:{paused:false}});
    const released = await db.application.update({where:{id:a.id},data:{releasedFrom:d("2027-03-28")}});
    const retainedWrap = d("2027-03-28T05:00Z");
    assert.equal(+bookingContactEndsAt(shift, released.releasedFrom), +retainedWrap);
    assert.equal(await asMarshal(new Date(+retainedWrap-1)), null);
    assert.deepEqual(await asManager(new Date(+retainedWrap-1)), []);
    assert.equal((await asMarshal(new Date(+retainedWrap-1),released)).email,manager.email);
    assert.equal(await asMarshal(retainedWrap,released),null);
    assert.deepEqual(await asManager(retainedWrap,released),[]);
    for (const status of ["WITHDRAWN","PRODUCTION_CANCELLED"]) {
      await db.application.update({where:{id:a.id},data:{releasedFrom:null,status}});
      assert.equal(await asMarshal(),null);
      assert.deepEqual(await asManager(),[]);
    }
  });
  await t.test("a challenged elapsed release holds one person's record, counts and reviews", async () => {
    const { reviewElapsedReleaseAction } = require("../app/actions/release-correction.ts");
    const { recordedReviews } = require("../lib/recorded-reviews.ts");
    const { confirmedWork, disputedRelease } = require("../lib/attendance.ts");
    const { renderToStaticMarkup } = require("react-dom/server");
    global.React = require("react");
    const { RunAttendance } = require("../components/RunAttendance.tsx");
    const shift = await makeShift("COMPLETED");
    await db.shift.update({where:{id:shift.id},data:{startDate:new Date("2020-05-01"),endDate:new Date("2020-05-03")}});
    const a = await apply(shift,marshal,"ACCEPTED"), b = await apply(shift,waiting,"ACCEPTED");
    const days = {"2020-05-01":"WORKED","2020-05-02":"NOT_WORKED"};
    await db.application.update({where:{id:a.id},data:{attendance:"WORKED",attendanceDays:days,releasedFrom:new Date("2020-05-02")}});
    await db.application.update({where:{id:b.id},data:{attendance:"WORKED"}});
    for(const person of [marshal,waiting]) {
      await db.review.create({data:{shiftId:shift.id,authorId:manager.id,subjectId:person.id,direction:"MANAGER_ON_MARSHAL",rating:5}});
      await db.review.create({data:{shiftId:shift.id,authorId:person.id,subjectId:manager.id,direction:"MARSHAL_ON_MANAGER",rating:5}});
    }
    const managerReviews = async () => (await recordedReviews(manager.id,"MARSHAL_ON_MANAGER")).filter(r=>r.shiftId===shift.id);
    const marshalReviews = async () => (await recordedReviews(marshal.id,"MANAGER_ON_MARSHAL")).filter(r=>r.shiftId===shift.id);
    assert.equal((await managerReviews()).length,2); assert.equal((await marshalReviews()).length,1);
    const fields = {expectedDate:"2020-05-02",expectedChange:"legacy",decision:"hold",reason:"Synthetic restricted case"};
    const review = (who, obj) => redirectTo(who,reviewElapsedReleaseAction,shift.id,a.id,form(obj));
    assert.match(await review(manager,fields),/^\/$/);
    assert.match(await review(fresh,fields),/releaseReview=held/);
    assert.match(await review(fresh,fields),/releaseReview=stale/);
    const current = await db.application.findUniqueOrThrow({where:{id:a.id}});
    assert.deepEqual(current.attendanceDays,days);
    assert.equal(current.attendance,disputedRelease);
    const html=renderToStaticMarkup(RunAttendance({days:current.attendanceDays,releasedFrom:current.releasedFrom,attendance:current.attendance}));
    assert.match(html,/Release under review/); assert.match(html,/Worked as agreed/); assert.doesNotMatch(html,/Did not work/);
    assert.equal((await marshalReviews()).length,0);
    assert.deepEqual((await managerReviews()).map(r=>r.authorId),[waiting.id]);
    assert.equal(await db.application.count({where:{id:a.id,...confirmedWork}}),0);
    assert.equal(await db.application.count({where:{id:b.id,...confirmedWork}}),1);
    const profile = await db.marshalProfile.findUniqueOrThrow({where:{userId:marshal.id}});
    assert.equal(profile.completedCount,await db.application.count({where:{marshalId:marshal.id,...confirmedWork}}));
    const notices=await db.notification.findMany({where:{subject:"Call release review: "+nonce}});
    assert.deepEqual(notices.map(n=>n.userId).sort(),[manager.id,marshal.id].sort());
    assert(notices.every(n=>!n.body.includes(fields.reason)));
    const log=await db.attendanceChange.findFirstOrThrow({where:{applicationId:a.id,outcome:disputedRelease}});
    assert.equal(log.previous,"WORKED");assert.equal(log.reason,fields.reason);
    // A recorded attendance entry on a released date contradicts confirmation.
    const confirm={...fields,decision:"confirm",confirmed:"yes",expectedChange:log.id};
    assert.match(await review(fresh,confirm),/releaseReview=check/);
    assert.equal((await db.application.findUniqueOrThrow({where:{id:a.id}})).attendance,disputedRelease);

    const inRun=await makeShift();
    await db.shift.update({where:{id:inRun.id},data:{startDate:new Date("2020-04-01"),endDate:new Date("2020-04-02")}});
    const held=await apply(inRun,marshal,"ACCEPTED"), sibling=await apply(inRun,waiting,"ACCEPTED");
    await db.application.update({where:{id:held.id},data:{releasedFrom:new Date("2020-04-02"),attendanceDays:{"2020-04-01":"WORKED"}}});
    const holdFields=form({...fields,expectedDate:"2020-04-02"});
    await redirectTo(fresh,reviewElapsedReleaseAction,inRun.id,held.id,holdFields);
    for(const date of ["2020-04-01","2020-04-02"]) await redirectTo(manager,shifts.completeShiftAction,inRun.id,form({callDate:date,[sibling.id]:"WORKED"}));
    assert.equal((await db.shift.findUniqueOrThrow({where:{id:inRun.id}})).status,"COMPLETED");
    assert.equal((await db.application.findUniqueOrThrow({where:{id:sibling.id}})).attendance,"WORKED");
    assert.equal((await db.application.findUniqueOrThrow({where:{id:held.id}})).attendance,disputedRelease);
    const event=await db.attendanceChange.findFirstOrThrow({where:{applicationId:held.id,outcome:disputedRelease}});
    const final=form({...fields,expectedDate:"2020-04-02",expectedChange:event.id,decision:"confirm",confirmed:"yes"});
    assert.match(await redirectTo(fresh,reviewElapsedReleaseAction,inRun.id,held.id,final),/releaseReview=confirmed/);
    assert.equal((await db.application.findUniqueOrThrow({where:{id:held.id}})).attendance,"PARTIAL");
  });
  await t.test("a mistaken release requires current agreement and a conflict-free future schedule", async () => {
    const { restoreFutureCallsAction } = require("../app/actions/release-correction.ts");
    const { dayAfter, londonCallDate } = require("../lib/state.ts");
    const { callKey } = require("../lib/run-attendance.ts");
    const today = londonCallDate(), start = dayAfter(today,-1), from = dayAfter(today,20);
    const shift = await db.shift.update({where:{id:(await makeShift()).id}, data:{startDate:start,endDate:from}});
    const booking = await apply(shift,marshal,"ACCEPTED");
    const release = (revision = 0) => redirectTo(manager,shifts.releaseRemainingCallsAction,shift.id,booking.id,revision,form({releaseDate:callKey(from)}));
    await release();
    const releaseId = async () => (await db.attendanceChange.findFirstOrThrow({where:{applicationId:booking.id,outcome:"CALLS_RELEASED"},orderBy:{createdAt:"desc"}})).id;
    const request = form({expectedDate:callKey(from),expectedRelease:await releaseId(),reason:"Confirmed synthetic recording error",confirmed:"yes"});
    const restore = () => redirectTo(fresh,restoreFutureCallsAction,shift.id,booking.id,request);
    const clash = await db.shift.update({where:{id:(await makeShift()).id},data:{startDate:from,endDate:from}});
    const b = await apply(clash,marshal,"ACCEPTED");
    assert.match(await restore(),/restore=conflict/);
    await db.application.update({where:{id:b.id},data:{status:"WITHDRAWN"}});
    assert.match(await restore(),/restore=saved/);
    assert.match(await restore(),/restore=stale/);
    assert.equal((await db.application.findUniqueOrThrow({where:{id:booking.id}})).releasedFrom,null);
    const notices = await db.notification.findMany({where:{subject:"Call release corrected: "+nonce}});
    assert.deepEqual(notices.map(n=>n.userId).sort(),[manager.id,marshal.id].sort());
    const before = await db.notification.count();
    assert.match(await release(), /release=stale/);
    assert.equal(await db.notification.count(), before);
    assert.equal(await db.attendanceChange.count({where:{applicationId:booking.id}}), 2);
    assert.equal((await db.application.findUniqueOrThrow({where:{id:booking.id}})).releasedFrom, null);
    assert.doesNotMatch(await release(2), /stale/);
    assert.match(await restore(),/restore=stale/);
  });
  await t.test("stale edits, publication and historical terms", async () => {
    const shift = await makeShift("DRAFT");
    const revision = shift.updatedAt.toISOString();
    assert.match(await redirectTo(manager, shifts.updateDraftShiftAction, shift.id, revision, null, form({...terms,rate:"35"})), /manager\/shifts\//);
    assert.match((await run(manager, shifts.updateDraftShiftAction, shift.id, revision,null,form(terms))).error,/not saved/);
    assert.match(await redirectTo(manager,shifts.publishShiftAction,shift.id,revision),/publishBlocked=changed/);
    const current = await db.shift.findUniqueOrThrow({where:{id:shift.id}});
    await redirectTo(manager, shifts.publishShiftAction, shift.id, current.updatedAt.toISOString());
    await apply(shift, marshal, "REJECTED");
    assert.match(await redirectTo(manager,shifts.unpublishShiftAction,shift.id),/revertBlocked/);
    assert.equal((await db.shift.findUniqueOrThrow({where:{id:shift.id}})).rate,35);
    const revised = await makeShift();
    await apply(revised,marshal);
  });
  await t.test("withdrawal, reopening, booking links and failed mail", async () => {
    const shift = await makeShift();
    const booking = await apply(shift,marshal);
    const bench = await apply(shift,waiting);
    mailOK = false;
    await redirectTo(manager,hiring.acceptApplicationAction,booking.id);
    const job = await db.mailDelivery.findFirstOrThrow({where:{shiftId:shift.id,notification:{kind:"APPLICATION_ACCEPTED"}},include:{notification:true}});
    assert.equal(job.notification.link,"/marshal/applications/"+booking.id);
    assert.equal(job.sentAt,null);
    assert(sent.at(-1).text.includes(job.notification.link));
    assert(!sent.at(-1).text.includes(manager.email));
    mailOK=true;
    await Promise.all([dispatchDelivery(job.id,true),dispatchDelivery(job.id,true)]);
    assert.equal(sent.filter(m=>m.key==="setru-"+job.id).length,2);
    assert((await db.mailDelivery.findUniqueOrThrow({where:{id:job.id}})).sentAt);
    const before = await db.notification.count();
    assert.match(await redirectTo(marshal,hiring.withdrawApplicationAction,booking.id,"APPLIED"), /withdraw=stale/);
    assert.equal(await db.notification.count(), before);
    assert.equal((await db.application.findUniqueOrThrow({where:{id:booking.id}})).status,"ACCEPTED");
    await redirectTo(waiting,hiring.withdrawApplicationAction,bench.id,"APPLIED");
    assert.equal((await db.shift.findUniqueOrThrow({where:{id:shift.id}})).status,"FILLED");
    const standBy = await user("standby","MARSHAL");
    await apply(shift,standBy);
    failNotice="SHIFT_STATUS_CHANGED";
    await assert.rejects(run(marshal,hiring.withdrawApplicationAction,booking.id,"ACCEPTED"),/notice unavailable/);
    assert.equal((await db.application.findUniqueOrThrow({where:{id:booking.id}})).status,"ACCEPTED");
    failNotice=null;
    await redirectTo(marshal,hiring.withdrawApplicationAction,booking.id,"ACCEPTED");
    assert.equal(await db.notification.count({where:{userId:manager.id,subject:"Accepted marshal withdrew: "+nonce}}),1);
    assert.equal(await db.notification.count({where:{userId:standBy.id,subject:"Still under consideration: "+nonce}}),1);
    assert.match(await redirectTo(manager,shifts.reopenAfterDropoutAction,shift.id,booking.id),/dropout=stale/);
    const second=await makeShift();
    const secondBooking=await apply(second,marshal);
    await apply(second,waiting);
    mailOK=false;
    await redirectTo(manager,hiring.acceptApplicationAction,secondBooking.id);
    const lateJob=await db.mailDelivery.findFirstOrThrow({where:{shiftId:second.id,notification:{kind:"APPLICATION_ACCEPTED"}}});
    mailOK=true;
    assert.match(await redirectTo(manager,shifts.reopenAfterDropoutAction,second.id,secondBooking.id),/dropout=saved/);
    await dispatchDelivery(lateJob.id,true);
    assert.equal(sent.filter(m=>m.key==="setru-"+lateJob.id).length,1);
    assert.equal(await db.notification.count({where:{userId:waiting.id,subject:"Still under consideration: "+nonce}}),1);
    await db.shift.update({where:{id:second.id},data:{startDate:new Date("2020-01-01"),endDate:new Date("2020-01-01")}});
    assert.match(await redirectTo(manager,shifts.reopenAfterDropoutAction,second.id,secondBooking.id),/dropout=started/);
  });
  await t.test("only currently eligible parties receive application and booking mail", async () => {
    const shift = await makeShift();
    const runDate = new Date("2096-09-01");
    await db.shift.update({ where: { id: shift.id }, data: { startDate: runDate, endDate: runDate } });
    mailOK = false;
    await redirectTo(waiting, hiring.applyToShiftAction, null, form({ shiftId: shift.id, briefVersion: "synthetic-brief", noticeVersion: clearance.applicationNoticeVersion }));
    const app = await db.application.findFirstOrThrow({ where: { shiftId: shift.id, marshalId: waiting.id } });
    const managerJob = await db.mailDelivery.findFirstOrThrow({ where: {
      shiftId: shift.id, notification: { userId: manager.id, kind: "APPLICATION_SUBMITTED" },
    } });
    const managerEmail = sent.find(message => message.key === "setru-" + managerJob.id);
    assert.ok(managerEmail.text.includes("/applicants/" + app.id));
    assert.ok(!managerEmail.text.includes("waiting"));
    mailOK = true;
    await db.user.update({ where: { id: manager.id }, data: { disabledAt: new Date() } });
    const attemptsBeforeRetry = sent.length;
    await dispatchDelivery(managerJob.id, true);
    assert.equal(sent.length, attemptsBeforeRetry);
    assert.equal(await db.mailDelivery.findUnique({ where: { id: managerJob.id } }), null);
    await db.user.update({ where: { id: manager.id }, data: { disabledAt: null } });

    // An open application alone is insufficient to book a disabled person.
    await db.user.update({ where: { id: waiting.id }, data: { disabledAt: new Date() } });
    assert.match(await redirectTo(manager, hiring.acceptApplicationAction, app.id), /stale/);
    assert.equal((await db.application.findUniqueOrThrow({ where: { id: app.id } })).status, "APPLIED");
    await db.user.update({ where: { id: waiting.id }, data: { disabledAt: null } });

    mailOK = false;
    await redirectTo(manager, hiring.acceptApplicationAction, app.id);
    const acceptedJob = await db.mailDelivery.findFirstOrThrow({ where: {
      shiftId: shift.id, notification: { userId: waiting.id, kind: "APPLICATION_ACCEPTED" },
    } });
    await db.shift.update({ where: { id: shift.id }, data: { paused: true } });
    mailOK = true;
    const afterAcceptance = sent.length;
    await dispatchDelivery(acceptedJob.id, true);
    assert.equal(sent.length, afterAcceptance);
    assert.equal(await db.mailDelivery.findUnique({ where: { id: acceptedJob.id } }), null);

    // A pre-upgrade retry lacks a dependable application reference.
    const legacyJob = await db.mailDelivery.create({ data: { notification: { create: {
      userId: manager.id, kind: "APPLICATION_SUBMITTED", subject: "Legacy alert", body: "Synthetic named applicant",
    } } } });
    await dispatchDelivery(legacyJob.id, true);
    assert.equal(sent.length, afterAcceptance);
    assert.equal(await db.mailDelivery.findUnique({ where: { id: legacyJob.id } }), null);

    // Stopping applications leaves valid, accepted bookings intact.
    await db.shift.update({ where: { id: shift.id }, data: { paused: false, status: "RECRUITMENT_STOPPED" } });
    const newJob = await db.mailDelivery.create({ data: { shiftId: shift.id, notification: { create: {
      userId: waiting.id, kind: "APPLICATION_ACCEPTED", subject: "QA booking", body: "Synthetic confirmation",
      link: "/marshal/applications/" + app.id,
    } } } });
    await dispatchDelivery(newJob.id, true);
    assert.ok((await db.mailDelivery.findUniqueOrThrow({ where: { id: newJob.id } })).sentAt);
    assert.equal(sent.length, afterAcceptance + 1);
    // A manager may still owe attendance after wrap; that does not make a delayed call current.
    await db.shift.update({ where: { id: shift.id }, data: {
      startDate: new Date("2020-01-01"), endDate: new Date("2020-01-02"),
      dailyStartTime: "20:00", dailyEndTime: "06:00",
    } });
    await db.mailDelivery.update({ where: { id: newJob.id }, data: { sentAt: null } });
    await dispatchDelivery(newJob.id, true);
    assert.equal(sent.length, afterAcceptance + 1);
    assert.equal(await db.mailDelivery.findUnique({ where: { id: newJob.id } }), null);
  });
  await t.test("delayed mail follows the individual booking and current vacancy", async () => {
    const shift = await makeShift();
    const booking = await apply(shift, marshal, "ACCEPTED");
    const standby = await apply(shift, waiting);
    const link = "/marshal/applications/";
    async function enqueue(kind, recipient, application, subject, body) {
      return db.mailDelivery.create({data: {shiftId: shift.id, notification: {create: {
        kind, userId: recipient.id, link: link + application.id, subject, body,
      }}}});
    }
    await db.application.update({where:{id:booking.id}, data:{releasedFrom:new Date("2099-05-07")}});
    await db.shift.update({where:{id:shift.id},data:{endDate:new Date("2099-05-08")}});
    const accepted = await enqueue("APPLICATION_ACCEPTED",marshal,booking,"Booked","Original full run");
    const firstStandby = await enqueue("SHIFT_STATUS_CHANGED",waiting,standby,"Still under consideration: QA","A place is open again");
    const before = sent.length;
    await dispatchDelivery(accepted.id,true);
    await dispatchDelivery(firstStandby.id,true); // OPEN, but its last place is occupied.
    assert.equal(sent.length,before);
    assert.equal(await db.mailDelivery.count({where:{id:{in:[accepted.id,firstStandby.id]}}}),0);
    await db.shift.update({where:{id:shift.id},data:{marshalsNeeded:2}});
    const current = await enqueue("SHIFT_STATUS_CHANGED",waiting,standby,"Still under consideration: QA","A place is open again");
    await dispatchDelivery(current.id,true);
    assert.match(sent.at(-1).text,/while your application was pending/);
    assert(sent.at(-1).text.includes(link+standby.id));
    const closed = await enqueue("SHIFT_STATUS_CHANGED",waiting,standby,"Still under consideration: QA","A place is open again");
    await db.application.update({where:{id:standby.id},data:{status:"WITHDRAWN"}});
    await dispatchDelivery(closed.id,true);
    assert.equal(sent.length,before+1);
    const oldDecision = await enqueue("SHIFT_STATUS_CHANGED",marshal,booking,"Call release corrected: QA","All calls have been restored.");
    await dispatchDelivery(oldDecision.id,true);
    assert(sent.at(-1).text.includes(link+booking.id));
    assert(!sent.at(-1).text.includes("All calls have been restored"));
    assert.equal((await db.notification.findUniqueOrThrow({where:{id:oldDecision.notificationId}})).body,"All calls have been restored.");
  });
  await t.test("review and receipt commit together, including ratings without comments", async () => {
    const shift=await makeShift("COMPLETED");
    const app=await apply(shift,marshal,"ACCEPTED");
    await db.application.update({where:{id:app.id},data:{attendance:"WORKED"}});
    const fields=form({shiftId:shift.id,marshalId:marshal.id,rating:"4"});
    failNotice="REVIEW_RECEIVED";
    assert((await run(manager,submitReviewAction,null,fields)).error);
    assert.equal(await db.review.count({where:{shiftId:shift.id}}),0);
    failNotice=null;
    await redirectTo(manager,submitReviewAction,null,fields);
    await redirectTo(marshal,submitReviewAction,null,form({shiftId:shift.id,rating:"5"}));
    const other = await apply(shift,waiting,"ACCEPTED");
    const otherReview = form({shiftId:shift.id,marshalId:waiting.id,rating:"5"});
    assert((await run(manager,submitReviewAction,null,otherReview)).error);
    await db.application.update({where:{id:other.id},data:{attendance:"WORKED"}});
    await redirectTo(manager,submitReviewAction,null,otherReview);
    assert.match((await run(manager,submitReviewAction,null,otherReview)).error,/already reviewed/);
    assert.equal(await db.review.count({where:{shiftId:shift.id,authorId:manager.id}}),2);
    const notes=await db.notification.findMany({where:{kind:"REVIEW_RECEIVED",subject:"New review: "+nonce}});
    for(const review of await db.review.findMany({where:{shiftId:shift.id}})) {
      const base=review.subjectId===manager.id?"/manager/reviews":"/marshal/profile";
      assert(notes.some(n=>n.userId===review.subjectId && n.link===base+"#review-"+review.id));
    }
  });
  await t.test("founder writes require freshness and the expected support revision",async()=>{
    const ticket=await db.supportRequest.create({data:{email:manager.email,category:"OTHER",message:"Synthetic case"}});
    const draft=form({note:"First note",revision:"0"});
    assert((await run({...fresh,founderIssuedAt:0},updateSupportRequestNoteAction,ticket.id,null,draft)).needsLogin);
    assert.equal((await run(fresh,updateSupportRequestNoteAction,ticket.id,null,draft)).savedRevision,1);
    const conflict=await run(fresh,updateSupportRequestNoteAction,ticket.id,null,form({note:"Stale",revision:"0"}));
    assert.equal(conflict.conflict.founderNote,"First note");
    assert.match(await redirectTo(fresh,setSupportRequestResolvedAction,ticket.id,true,0),/triage=conflict/);
    await run(fresh,setSupportRequestResolvedAction,ticket.id,true,1);
    assert((await db.supportRequest.findUniqueOrThrow({where:{id:ticket.id}})).resolvedAt);
  });
  await t.test("participant editors pass only editable fields and preserve old photo links privately", async () => {
    const React = require("react");
    globalThis.React = React;
    const profilePage = require("../app/marshal/profile/edit/page.tsx").default;
    const shiftPage = require("../app/manager/shifts/[id]/edit/page.tsx").default;
    const profileForm = require("../app/marshal/profile/edit/MarshalProfileForm.tsx").default;
    const shiftForm = require("../components/ShiftForm.tsx").default;
    function propsOf(element, component) {
      if (!React.isValidElement(element)) return;
      if (element.type === component) return element.props;
      return React.Children.toArray(element.props.children)
        .map(child => propsOf(child, component)).find(Boolean);
    }

    const savedPhoto = "https://fixture.invalid/legacy-image";
    const privateNote = "QA operator-only note";
    await db.marshalProfile.update({ where: { userId: marshal.id }, data: { photoUrl: savedPhoto, founderNote: privateNote } });
    const profileFields = propsOf(await run(marshal, profilePage), profileForm).profile;
    assert.deepEqual(Object.keys(profileFields).sort(), [
      "fullName", "baseLocation", "travelRadiusMiles", "experienceSummary", "availability",
      "hasTransport", "hasDriversLicence", "training",
    ].sort());
    assert.equal(profileFields.fullName, "marshal");
    const fields = form({ fullName: "Marshal", baseLocation: "London", travelRadiusMiles: "15",
      experienceSummary: "Synthetic location work", availability: "OPEN_TO_WORK",
      photoUrl: "https://fixture.invalid/stale-edit" });
    await redirectTo(marshal, saveMarshalProfileAction, null, fields);
    const stored = await db.marshalProfile.findUniqueOrThrow({ where: { userId: marshal.id } });
    assert.equal(stored.photoUrl, savedPhoto);
    assert.equal(stored.founderNote, privateNote);
    assert.equal(stored.experienceSummary, "Synthetic location work");

    const shift = await makeShift("DRAFT");
    await db.shift.update({ where: { id: shift.id }, data: { founderNote: privateNote } });
    const shiftFields = propsOf(await run(manager, shiftPage, { params: { id: shift.id } }), shiftForm).shift;
    assert.deepEqual(Object.keys(shiftFields).sort(), [
      "productionName", "location", "startDate", "endDate", "dailyStartTime", "dailyEndTime",
      "marshalsNeeded", "rate", "rateUnit", "duties", "engagementTerms", "parkingTravel", "experienceNotes",
    ].sort());
    assert.equal(shiftFields.productionName, shift.productionName);
  });
  await t.test("profile edits preserve booking phones and role correction stops at hiring activity",async subtest=>{
    const initialManagers = process.env.PILOT_MANAGER_EMAILS;
    subtest.after(() => { process.env.PILOT_MANAGER_EMAILS = initialManagers; });
    await redirectTo(manager,saveManagerProfileAction,null,form({companyName:"New studio",displayName:"Manager",phone:"+447700900999"}));
    await redirectTo(marshal,saveMarshalProfileAction,null,form({fullName:"Marshal",baseLocation:"London",travelRadiusMiles:"15",experienceSummary:"Worked on location",availability:"OPEN_TO_WORK",phone:"+447700900999"}));
    for(const u of [manager,marshal]) assert.equal((await db.user.findUniqueOrThrow({where:{id:u.id}})).phone,"+447700900011");
    const novice=await user("new","MARSHAL");
    process.env.PILOT_MANAGER_EMAILS=novice.email;
    const { isPilotParticipant }=require("../lib/pilot-participant.ts");
    assert.equal(isPilotParticipant(novice.email,"MARSHAL"),false);
    const fields=form({companyName:"QA",displayName:"New manager"});
    assert.match(await redirectTo(fresh,correctPilotRoleAction,novice.id,"MARSHAL",fields),/role=saved/);
    assert.equal((await db.user.findUniqueOrThrow({where:{id:novice.id}})).role,"MANAGER");
    assert.match(await redirectTo(fresh,correctPilotRoleAction,manager.id,"MANAGER",fields),/role=blocked/);
  });
  await t.test("failed waitlist mail retries once without duplicating the signup",async()=>{
    const email="wait-"+nonce+"@example.com";
    const fields=form({email,role:"MANAGER",name:"QA"});
    mailOK=false;
    await redirectTo(null,submitWaitlistEntryAction,null,fields);
    mailOK=true;
    await Promise.all([1,2].map(()=>redirectTo(null,submitWaitlistEntryAction,null,fields)));
    const entry=await db.waitlistEntry.findFirstOrThrow({where:{email},include:{delivery:true}});
    assert(entry.delivery.sentAt);
    assert.equal(await db.waitlistEntry.count({where:{email}}),1);
    assert.equal(sent.filter(m=>m.to===email).length,2);
  });
  await t.test("manual confirmation retry is founder-only, scoped to the observed attempt and never targets other mail", async()=>{
    const { retryWaitlistConfirmation: retry } = require("../app/actions/retry-waitlist.ts");
    const email = "queue-" + nonce + "@example.invalid";
    mailOK = false;
    await redirectTo(null, submitWaitlistEntryAction, null, form({email,role:"MARSHAL"}));
    const job = await db.mailDelivery.findFirstOrThrow({ where: {waitlist:{email}} });
    const attempts = () => sent.filter(m=>m.to===email).length;
    await redirectTo(manager, retry, job.id, 1);
    await redirectTo({...fresh, founderIssuedAt:1}, retry, job.id, 1);
    await run(fresh, retry, job.id, 2);
    assert.equal(attempts(), 1);
    await Promise.all([1,2].map(()=>run(fresh, retry, job.id, 1)));
    await run(fresh, retry, job.id, 1);
    assert.equal(attempts(), 2);
    const other = await db.mailDelivery.create({data:{ attempts:1, notification:{ create:{
      userId:manager.id,kind:"SHIFT_STATUS_CHANGED",subject:"Synthetic",body:"Private",
    }}}});
    await run(fresh,retry,other.id,1);
    assert.equal((await db.mailDelivery.findUniqueOrThrow({where:{id:other.id}})).attempts,1);
    const legacy = await db.mailDelivery.create({data:{ attempts:1,waitlist:{create:{
      email, role:"OTHER", name:"", location:"", note:"", source:"landing", consentToContact:false,
    }}}});
    await run(fresh,retry,legacy.id,1);
    assert.equal(attempts(),2);
    mailOK = true;
    await run(fresh,retry,job.id,2);
    await run(fresh,retry,job.id,3);
    assert.equal(attempts(),3);
    assert((await db.mailDelivery.findUniqueOrThrow({where:{id:job.id}})).sentAt);
    await db.mailDelivery.deleteMany({where:{id:{in:[legacy.id,other.id]}}});
  });
  await t.test("verified waitlist withdrawal suppresses all roles and cancels a pending retry", async () => {
    const { withdrawWaitlistByRequest } = require("../app/actions/founder.ts");
    const email = `withdraw-${nonce}@example.invalid`;
    mailOK = false;
    const intake = role => form({ email, name: "Synthetic withdrawal", role });
    await redirectTo(null, submitWaitlistEntryAction, null, intake("MANAGER"));
    const request = await db.supportRequest.create({ data: {
      email, name: "Synthetic", category: "PRIVACY_DELETION", message: "Remove my waitlist request.",
    } });
    await redirectTo(fresh, withdrawWaitlistByRequest, request.id, request.revision);
    const saved = await db.waitlistEntry.findFirstOrThrow({ where: { email }, include: { delivery: true } });
    assert.equal(saved.status, "WITHDRAWN");
    assert(saved.withdrawnAt);
    assert.equal(saved.withdrawalCaseId, request.id);
    assert.equal(saved.delivery, null);
    const mailCount = sent.length;
    mailOK = true;
    await redirectTo(null, submitWaitlistEntryAction, null, intake("MARSHAL"));
    assert.equal(await db.waitlistEntry.count({ where: { email } }), 1);
    assert.equal(sent.length, mailCount);
  });
  await t.test("stopping a partly filled vacancy retains individual bookings and prevents reopening", async () => {
    const shift = await makeShift();
    await db.shift.update({ where: { id: shift.id }, data: { marshalsNeeded: 3 } });
    const booking = await apply(shift, marshal, "ACCEPTED");
    const applicant = await apply(shift, waiting);
    const roster = () => db.shift.findUniqueOrThrow({ where: { id: shift.id }, include: { applications: true } });
    await redirectTo(manager, shifts.stopRecruitmentAction, shift.id);
    const stopped = await roster();
    assert.equal(stopped.status, "RECRUITMENT_STOPPED");
    assert.equal(stopped.applications.find(a => a.id === booking.id).status, "ACCEPTED");
    assert.equal(stopped.applications.find(a => a.id === applicant.id).status, "RECRUITMENT_ENDED");
    assert.match(await redirectTo(manager, hiring.acceptApplicationAction, applicant.id), /stale/);
    assert.match(await redirectTo(manager, shifts.stopRecruitmentAction, shift.id), /close=stale/);
    const other = await makeShift();
    const candidate = await apply(other, marshal);
    assert.match(await redirectTo(manager, hiring.acceptApplicationAction, candidate.id), /conflict/);
    await redirectTo(marshal, hiring.withdrawApplicationAction, booking.id, "ACCEPTED");
    assert.equal((await roster()).status, "CLOSED");
    assert.equal((await roster()).applications.find(a => a.id === booking.id).status, "MARSHAL_DROPOUT");
    assert.equal(await db.notification.count({ where: {userId: waiting.id, subject: `Recruitment closed: ${shift.productionName}`} }), 1);
  });

});

"use client";

import { useEffect, useRef, useState } from "react";
import { BrandLogo } from "@/components/BrandLogo";
import { Icon } from "@/components/Icon";
import { Applicant, ManagerDashboard, ManagerShift, Marketplace, MarshalDashboard, MarshalShift } from "./Screens";
import { initialApplications, makeShifts, transition, viewerMarshal, type Action, type Application } from "./model";

export default function DemoWorkspace({ firstDay, analyticsAvailable }: { firstDay: string; analyticsAvailable: boolean }) {
  const [path, setPath] = useState("");
  const [moves, setMoves] = useState<Action[]>([]);
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState("");
  const [shareDemoActions, setShareDemoActions] = useState(false);
  const screen = useRef<HTMLDivElement>(null);
  const storageKey = `setru-demo-v1:${firstDay.slice(0, 10)}`;
  const shifts = makeShifts(firstDay);
  const applications = moves.reduce<Application[]>(transition, initialApplications);

  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(sessionStorage.getItem(storageKey) || "[]");
      if (Array.isArray(saved)) setMoves(saved.slice(0, 2 * shifts.length));
    } catch { /* Private browsing can disable storage. In-memory actions still work. */ }
    setPath(window.location.hash.slice(1));
    setReady(true);
    function navigate() {
      setPath(window.location.hash.slice(1));
      setNotice("");
      screen.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, [storageKey, shifts.length]);

  useEffect(() => {
    if (ready) {
      try { sessionStorage.setItem(storageKey, JSON.stringify(moves)); } catch { /* In-memory fallback. */ }
    }
  }, [moves, ready, storageKey]);

  function act(move: Action) {
    if (transition(applications, move) === applications) return;
    if (shareDemoActions) {
      void fetch(`/api/demo-analytics?action=${move.type}`, {
        method: "POST",
        credentials: "omit",
        keepalive: true,
        headers: { "X-Setru-Demo": "1" },
      }).catch(() => {});
    }
    setMoves(previous => {
      const current = previous.reduce<Application[]>(transition, initialApplications);
      return transition(current, move) === current ? previous : [...previous, move];
    });
    if (move.type === "accept") {
      window.requestAnimationFrame(() => {
        screen.current?.focus({ preventScroll: true });
        window.scrollTo(0, 0);
      });
    }
  }

  function reset() {
    setMoves([]);
    window.history.replaceState(window.history.state, "", window.location.pathname);
    setPath("");
    setNotice("Demo reset. You’re back on your dashboard.");
    window.scrollTo(0, 0);
  }

  const [role, section, person] = path.split("/");
  const managerView = role === "manager";
  const fromApplications = role === "marshal" && section === "applications";
  const shift = shifts.find(s => s.id === (fromApplications ? person : section));
  const applicantId = person === "kit" ? viewerMarshal : person;
  const application = managerView && shift && applications.find(a => a.shift === shift.id && a.marshal === applicantId);
  const marketplace = role === "marshal" && section === "shifts";
  const dashboard = !managerView && !marketplace && !shift;
  const listProps = { shifts, applications };
  return <div className="setru-demo">
    <header className="demo-masthead"><div className="demo-width flex min-h-14 items-center justify-between gap-2">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3">
        <a href="/" aria-label="Setru home" className="brand-link"><BrandLogo alt="" /></a>
        <span className="demo-sample">Demo · sample data</span>
      </div>
      <a className="demo-waitlist browser-only" href="/#waitlist">Private beta access</a>
      <a className="demo-waitlist installed-only" href="/app">Exit demo</a>
    </div></header>
    <div className="demo-toolbar"><div className="demo-width flex min-h-16 items-center justify-between gap-2">
      <nav aria-label="Demo role" className="demo-roles">
        <a href={managerView || !path ? "#marshal/dashboard" : `#${path}`} aria-current={!managerView ? "true" : undefined}>Marshal view</a>
        <a href={managerView ? `#${path}` : "#manager"} aria-current={managerView ? "true" : undefined}>Manager view</a>
      </nav>
      <button type="button" className="demo-reset" onClick={reset}>Reset demo</button>
    </div></div>
    <div className="demo-width pb-6">
      {!shift && !dashboard && <nav aria-label="Demo workspace" className="demo-nav">
        {managerView ? <a href="#manager" aria-current={!shift ? "page" : undefined}><Icon name="home" />Production dashboard</a> : <>
          <a href="#marshal/dashboard"><Icon name="home" />My dashboard</a>
          <a href="#marshal/shifts" aria-current="page"><Icon name="calendar" />Find shifts</a>
        </>}
      </nav>}
      <div role="status" aria-live="polite">{notice && <p className="demo-notice">{notice}</p>}</div>
      <div ref={screen} tabIndex={-1} className={dashboard ? "demo-screen pt-5" : "demo-screen"}>
        {managerView ? (
          shift ? (application ? <Applicant shift={shift} application={application} applications={applications} act={act} />
            : <ManagerShift shift={shift} applications={applications} />) : <ManagerDashboard {...listProps} />
        ) : shift ? <MarshalShift shift={shift} applications={applications} act={act} fromDashboard={fromApplications} />
          : dashboard ? <MarshalDashboard {...listProps} /> : <Marketplace {...listProps} />}
      </div>
    </div>
    {analyticsAvailable && <label className="demo-width flex items-center gap-2 pb-6 text-sm">
      <input type="checkbox" checked={shareDemoActions} onChange={event => setShareDemoActions(event.target.checked)} />
      Share anonymous counts of my demo applications and bookings with Setru via PostHog.
    </label>}
  </div>;
}

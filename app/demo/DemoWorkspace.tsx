"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { BrandLogo } from "@/components/BrandLogo";
import { Icon } from "@/components/Icon";
import { Applicant, ManagerDashboard, ManagerShift, Marketplace, MarshalDashboard, MarshalShift } from "./Screens";
import { initialApplications, makeShifts, transition, viewerMarshal, type Action, type Application } from "./model";

export default function DemoWorkspace({ firstDay, analyticsAvailable }: { firstDay: string; analyticsAvailable: boolean }) {
  const [path, setPath] = useState("");
  const [moves, setMoves] = useState<Action[]>([]);
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState<{ path: string; message: string } | null>(null);
  const [shareDemoActions, setShareDemoActions] = useState(false);
  const screen = useRef<HTMLDivElement>(null);
  const opening = useRef<HTMLAnchorElement | null>(null);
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
    function showScreen() {
      const next = window.location.hash.slice(1);
      setPath(next);
      setNotice(previous => previous?.path === next ? previous : null);
      screen.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
    // Let the browser own the hash, history and modified clicks. Only a
    // direct card activation has a source to expand into the new screen.
    let active: ViewTransition | undefined;
    function stopExpansion() {
      active?.skipTransition();
      active = undefined;
      screen.current?.style.removeProperty("view-transition-name");
    }
    function navigate() {
      stopExpansion();
      const link = opening.current;
      opening.current = null;
      const card = link?.closest<HTMLElement>(".card-link, [data-demo-card]");
      const panel = screen.current;
      if (!panel || !card?.isConnected || link?.hash !== window.location.hash ||
          !document.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        showScreen();
        return;
      }

      card.style.viewTransitionName = "demo-card";
      const animation = document.startViewTransition(() => {
        card.style.removeProperty("view-transition-name");
        if (active !== animation || !panel.isConnected) return;
        // React must commit the destination before the browser snapshots it.
        flushSync(showScreen);
        panel.style.viewTransitionName = "demo-card";
      });
      active = animation;
      const clear = () => {
        if (active !== animation) return;
        panel.style.removeProperty("view-transition-name");
        active = undefined;
      };
      animation.finished.then(clear, clear);
    }
    window.addEventListener("hashchange", navigate);
    return () => {
      stopExpansion();
      window.removeEventListener("hashchange", navigate);
    };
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
    if (move.type === "apply") {
      const production = shifts.find(s => s.id === move.shift)!.productionName;
      setNotice({ path: "marshal/dashboard", message: `Demo application sent for ${production}.` });
      window.location.hash = "marshal/dashboard";
    } else {
      setNotice({ path, message: "Demo booking confirmed. You can now see contact details." });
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
    setNotice({ path: "", message: "Demo reset. You’re back on your dashboard." });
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
      <a className="demo-waitlist" href="/waitlist">Join waitlist</a>
    </div></header>
    <div className="demo-toolbar"><div className="demo-width flex min-h-16 items-center justify-between gap-2">
      <nav aria-label="Demo role" className="demo-roles">
        <a className="setru-action" href={managerView || !path ? "#marshal/dashboard" : `#${path}`} aria-current={!managerView ? "true" : undefined}>Marshal view</a>
        <a className="setru-action" href={managerView ? `#${path}` : "#manager"} aria-current={managerView ? "true" : undefined}>Manager view</a>
      </nav>
      <button type="button" className="demo-reset setru-action" onClick={reset}>Reset demo</button>
    </div></div>
    <div className="demo-width pb-6">
      {!shift && !dashboard && <nav aria-label="Demo workspace" className="demo-nav">
        {managerView ? <a href="#manager" aria-current={!shift ? "page" : undefined}><Icon name="home" />Production dashboard</a> : <>
          <a href="#marshal/dashboard"><Icon name="home" />My dashboard</a>
          <a href="#marshal/shifts" aria-current="page"><Icon name="calendar" />Find shifts</a>
        </>}
      </nav>}
      <div role="status" aria-live="polite" aria-atomic="true">
        {notice?.path === path && <p key={notice.message} className="demo-notice setru-confirmed">
          <Icon name="check" className="shrink-0" />{notice.message}
        </p>}
      </div>
      <div ref={screen} tabIndex={-1} className={dashboard ? "demo-screen pt-5" : "demo-screen"}
        onClick={event => {
          if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
          opening.current = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href^="#"]') : null;
        }}>
        {managerView ? (
          shift ? (application ? <Applicant shift={shift} application={application} applications={applications} act={act} />
            : <ManagerShift shift={shift} applications={applications} />) : <ManagerDashboard {...listProps} />
        ) : shift ? <MarshalShift shift={shift} applications={applications} act={act} fromDashboard={fromApplications} />
          : dashboard ? <MarshalDashboard {...listProps} /> : <Marketplace {...listProps} />}
      </div>
    </div>
    {analyticsAvailable && <label className="demo-width mb-4 flex min-h-11 cursor-pointer items-center gap-3 text-sm">
      <input type="checkbox" className="size-5 shrink-0" checked={shareDemoActions} onChange={event => setShareDemoActions(event.target.checked)} />
      Share anonymous counts of my demo applications and bookings with Setru via PostHog.
    </label>}
  </div>;
}

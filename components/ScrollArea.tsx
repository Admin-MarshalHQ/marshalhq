"use client";

import { useRef, type ReactNode, type TouchEvent } from "react";

/** Keep scrolling, momentum and zoom native. On touch screens without WebKit's
 * elastic scrolling, give a short pull at either end of a bounded list. */
export function ScrollArea({ children, className = "" }: { children: ReactNode; className?: string }) {
  const edge = useRef<{ x: number; y: number; top: number; max: number } | null>(null);
  const content = useRef<HTMLDivElement>(null);

  function release() {
    edge.current = null;
    if (content.current) {
      content.current.removeAttribute("data-pulling");
      content.current.style.removeProperty("--edge-pull");
    }
  }

  function start(event: TouchEvent<HTMLDivElement>) {
    release();
    if (event.touches.length !== 1 || CSS.supports("-webkit-touch-callout", "none") ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const { scrollHeight, clientHeight, scrollTop } = event.currentTarget;
    if (scrollHeight <= clientHeight) return;
    const { clientX: x, clientY: y } = event.touches[0];
    edge.current = { x, y, top: scrollTop, max: scrollHeight - clientHeight };
  }

  function move(event: TouchEvent<HTMLDivElement>) {
    const origin = edge.current;
    if (!origin) return;
    if (event.touches.length !== 1) return release();
    const dy = event.touches[0].clientY - origin.y;
    if (Math.abs(event.touches[0].clientX - origin.x) > Math.abs(dy)) return release();
    const top = event.currentTarget.scrollTop;
    // Subtract the distance travelled inside the list. A normal swipe
    // should never move the content independently of its scroll position.
    const extra = top <= 0 ? Math.max(0, dy - origin.top)
      : top >= origin.max - 1 ? Math.min(0, dy + origin.max - origin.top) : 0;
    if (!content.current || (!extra && !content.current.hasAttribute("data-pulling"))) return;
    content.current.setAttribute("data-pulling", "");
    content.current.style.setProperty("--edge-pull", `${14 * Math.tanh(extra / 80)}px`);
  }

  return (
    <div className={`setru-scroll ${className}`} onTouchStart={start} onTouchMove={move}
      onTouchEnd={release} onTouchCancel={release}>
      <div className="setru-scroll-body" ref={content}>{children}</div>
    </div>
  );
}

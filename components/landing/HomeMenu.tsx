"use client";

import { useEffect, useRef } from "react";
import { Icon } from "@/components/Icon";

export default function HomeMenu({ items }: { items: { href: string; label: string }[] }) {
  const menu = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const element = menu.current;
    if (!element) return;

    function dismiss(event: Event) {
      if (element?.open && event.target instanceof Node && !element.contains(event.target)) {
        element.open = false;
      }
    }

    function escape(event: KeyboardEvent) {
      if (element?.open && event.key === "Escape") {
        element.open = false;
        element.querySelector("summary")?.focus();
      }
    }

    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, []);

  return (
    <details ref={menu} className="home-mobile-menu">
      <summary className="shell-icon setru-action list-none" aria-label="About Setru menu">
        <span className="home-menu-glyph">
          <Icon name="menu" />
          <Icon name="plus" className="rotate-45" />
        </span>
      </summary>
      <nav aria-label="About Setru" className="home-menu-panel setru-scroll">
        {items.map(({ href, label }) => (
          <a key={href} href={href} className="shell-link" onClick={() => {
            if (menu.current) menu.current.open = false;
          }}>{label}</a>
        ))}
      </nav>
    </details>
  );
}

"use client";

// The URL fragment can hold a private waitlist token or a demo route.
// Move focus without navigating, including when activated with the keyboard.
export function SkipToContent() {
  function skip() {
    const main = document.getElementById("main-content");
    main?.focus({ preventScroll: true });
    main?.scrollIntoView({ block: "start" });
  }

  return <button type="button" className="skip-link skip-link--app" onClick={skip}>Skip to content</button>;
}

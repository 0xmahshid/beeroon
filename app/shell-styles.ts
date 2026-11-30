// Keep the initial site chrome available even when a browser misses a CSS chunk.
export const shellStyles = `
@font-face {
  font-family: "Vazirmatn";
  src: url("/fonts/Vazirmatn.woff2") format("woff2");
  font-weight: 100 900;
  font-style: normal;
  font-display: swap;
}

:root {
  --b-ink: #183754;
  --b-paper: #fffbf4;
  --b-coral: #ee733a;
  --b-coral-dark: #a83c17;
  --b-green: #11614c;
  --b-periwinkle: #e4e9ff;
  --b-gold: #ffecb2;
  --b-line: #ded9cb;
  --b-muted: #505f6d;
  --b-wide: 1184px;
  --b-gutter: clamp(16px, 4vw, 36px);
  --beeroon-red: var(--b-coral-dark);
  --beeroon-red-dark: #852f13;
  --beeroon-plum: var(--b-ink);
  --beeroon-ink: var(--b-ink);
  --beeroon-muted: var(--b-muted);
  --beeroon-line: var(--b-line);
  --beeroon-canvas: var(--b-paper);
  --beeroon-card: #fff;
}

* { box-sizing: border-box; scrollbar-width: thin; scrollbar-color: #b7b4a7 var(--b-paper); }
html { scroll-behavior: smooth; }
body { margin: 0; background: var(--beeroon-canvas); color: var(--beeroon-ink); font-family: "Vazirmatn", Tahoma, sans-serif; font-size: 16px; font-weight: 400; -webkit-font-smoothing: antialiased; }
a { color: inherit; text-decoration: inherit; }
a, button, input, textarea, select { -webkit-tap-highlight-color: transparent; }
button:disabled { cursor: wait; }
input:focus, textarea:focus, select:focus { border-color: var(--b-ink); box-shadow: 0 0 0 3px rgb(24 55 84 / .12); }
::selection { background: var(--b-gold); color: var(--b-ink); }

.b-wrap { width: min(100%, var(--b-wide)); margin-inline: auto; padding-inline: var(--b-gutter); }
.b-skip { position: fixed; z-index: 100; inset-block-start: 8px; inset-inline-start: 8px; padding: 10px 14px; clip-path: inset(50%); background: white; color: var(--b-ink); }
.b-skip:focus { clip-path: none; }
:where(a, button, input, select, textarea, summary):focus-visible { outline: 3px solid #245cbc; outline-offset: 3px; }
.b-header { border-block-end: 1px solid var(--b-line); background: var(--b-paper); }
.b-nav { display: flex; justify-content: space-between; align-items: center; gap: 15px; min-height: 76px; }
.b-brand { display: inline-flex; align-items: center; gap: 8px; align-self: center; font-size: 31px; font-weight: 950; line-height: 1; letter-spacing: -.04em; }
.b-brand-icon { display: grid; width: 42px; height: 42px; border-radius: 13px; place-items: center; color: var(--b-ink); background: var(--b-periwinkle); }
.b-brand-dot { color: var(--b-coral-dark); }
.b-nav-links { display: flex; align-items: center; gap: 9px; margin-inline-start: 22px; margin-inline-end: auto; }
.b-nav-links a, .b-account-link { display: inline-flex; min-height: 44px; align-items: center; justify-content: center; gap: 6px; padding: 7px 15px; border-radius: 100px; font-size: .91rem; font-weight: 760; white-space: nowrap; }
.b-nav-links a svg, .b-account-link svg { width: 18px; height: 18px; flex: none; }
.b-nav-links a:is(:hover, [aria-current]) { background: #f7eddb; }
.b-account-link { border: 1px solid var(--b-ink); background: #fff; }
.b-account-link:is(:hover, [aria-current]) { background: var(--b-periwinkle); }
.b-header-place { display: flex; align-items: center; gap: 12px; padding-block-end: 12px; }
.b-header-place:empty { display: none; }
.b-header-place label { display: flex; flex: none; align-items: center; gap: 6px; min-height: 44px; padding: 4px 10px; border: 1px solid var(--b-line); border-radius: 12px; background: #fff; font-size: .92rem; color: var(--b-ink); }
.b-header-place label svg { width: 17px; height: 17px; color: var(--b-coral-dark); }
.b-header-place select { max-width: 9rem; min-height: 36px; padding-inline: 3px; color: var(--b-ink); background: transparent; border: 0; font: inherit; cursor: pointer; }
.b-header-place label > span { color: var(--b-coral-dark); }
.b-footer { border-block-start: 1px solid var(--b-line); background: #f8f1e7; }
.b-footer-inner { display: flex; align-items: center; justify-content: space-between; gap: 12px 32px; flex-wrap: wrap; min-height: 100px; padding-block: 21px; }
.b-footer-brand { font-size: 21px; }
.b-footer-links { display: flex; align-items: center; gap: 8px 15px; flex-wrap: wrap; color: var(--b-ink); font-weight: 650; font-size: .87rem; }
.b-footer-links a, .b-footer-links button { min-height: 36px; display: inline-flex; align-items: center; }
.b-footer-links button { color: inherit; background: none; border: 0; font: inherit; padding: 0; cursor: pointer; }
.b-footer-links a:hover, .b-footer-links button:hover { text-decoration: underline; text-underline-offset: 4px; }

.b-button { min-height: 48px; display: inline-flex; align-items: center; justify-content: center; gap: 8px; border: 1px solid transparent; border-radius: 13px; padding: 8px 17px; font-size: .92rem; font-weight: 760; text-align: center; }
.b-button svg { width: 19px; height: 19px; flex: none; }
.b-button-dark { color: white; background: var(--b-ink); }
.b-button-dark:hover { background: #23527a; }
.b-button-coral { color: #232018; background: #f98e57; }
.b-button-coral:hover { background: #f7a77f; }
.b-button-outline { border-color: var(--b-ink); background: transparent; color: var(--b-ink); }
.b-button-outline:hover { background: rgb(255 255 255 / .55); }

@media (max-width: 760px) {
  .b-nav { min-height: 66px; gap: 5px; }
  .b-brand { font-size: 25px; gap: 5px; }
  .b-brand-icon { width: 36px; height: 36px; border-radius: 10px; }
  .b-nav-links { margin-inline: auto; gap: 2px; }
  .b-nav-links a, .b-account-link { min-height: 43px; padding-inline: 9px; font-size: .77rem; }
  .b-nav-links a svg { display: none; }
  .b-account-link svg { width: 15px; height: 15px; }
}
@media (max-width: 500px) {
  .b-nav { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 8px; padding-block: 9px 5px; }
  .b-brand { justify-self: start; }
  .b-nav-links { grid-column: 1 / -1; grid-row: 2; justify-content: space-between; width: 100%; }
  .b-nav-links a { flex: 1; padding-inline: 5px; }
  .b-account-link { min-height: 44px; }
}
`;

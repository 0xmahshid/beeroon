export const registrationClasses = {
  shell: "reg-shell",
  body: "reg-body",
  navigation: "reg-navigation",
  intro: "reg-intro",
  heroIcon: "reg-heroIcon",
  entry: "reg-entry",
  form: "reg-form",
  successIcon: "reg-successIcon",
  progress: "reg-progress",
  fields: "reg-fields",
  photo: "reg-photo",
  details: "reg-details",
  choices: "reg-choices",
  hint: "reg-hint",
  textButton: "reg-textButton",
  consent: "reg-consent",
  review: "reg-review",
  error: "reg-error",
  rejection: "reg-rejection",
  actions: "reg-actions",
  primary: "reg-primary",
  secondary: "reg-secondary",
  wide: "reg-wide",
} as const;

// Shipped with the HTML so the registration form stays readable if a stylesheet arrives late.
export const registrationStyles = `
.reg-shell {
  --form-ink: var(--b-ink, #183754);
  --form-paper: var(--b-paper, #fffbf4);
  --form-line: var(--b-line, #e6dfd4);
  --form-muted: var(--b-muted, #526477);
  --form-lavender: var(--b-periwinkle, #e4e9ff);
  --form-green: var(--b-green, #11614c);
  color: var(--form-ink);
  min-height: 69vh;
  padding: clamp(18px, 4vw, 50px) 16px clamp(48px, 8vw, 104px);
}
.reg-body { width: min(100%, 730px); margin-inline: auto; }
.reg-navigation {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 8px 18px;
  margin-block-end: 16px;
  font-weight: 800;
  font-size: .91rem;
  color: var(--form-muted);
}
.reg-navigation a {
  padding-block: 4px;
  text-underline-offset: 4px;
  text-decoration: underline;
  text-decoration-color: transparent;
}
.reg-navigation a:hover { color: var(--form-ink); text-decoration-color: currentColor; }
.reg-intro {
  display: flex;
  gap: clamp(12px, 3vw, 22px);
  align-items: center;
  background: var(--form-lavender);
  border-radius: 24px;
  padding: clamp(14px, 3vw, 28px);
  margin-block-end: clamp(18px, 3vw, 28px);
}
.reg-intro h1 { margin: 0; font-weight: 950; font-size: clamp(1.55rem, 5vw, 2.55rem); line-height: 1.24; }
.reg-intro p { margin: .32em 0 0; line-height: 1.65; font-size: .94rem; max-width: 55ch; }
.reg-heroIcon {
  display: grid;
  place-items: center;
  flex: 0 0 clamp(48px, 11vw, 78px);
  aspect-ratio: 1;
  font-size: clamp(2.1rem, 7vw, 3.35rem);
  border-radius: clamp(18px, 4vw, 32px);
  background: var(--form-paper);
  box-shadow: 0 5px 0 #1a38521c;
}
.reg-entry, .reg-form {
  background: #fff;
  border: 1px solid var(--form-line);
  border-radius: 28px;
  padding: clamp(16px, 4vw, 32px);
  box-shadow: 0 14px 34px -27px #162b5080;
}
.reg-entry { text-align: center; }
.reg-entry h2, .reg-form h2 { margin: 0 0 .55em; font-size: clamp(1.32rem, 4vw, 1.8rem); font-weight: 900; line-height: 1.35; }
.reg-entry p { max-width: 420px; margin: .65rem auto 1.35rem; color: var(--form-muted); line-height: 1.8; }
.reg-successIcon {
  display: grid; place-items: center; width: 70px; height: 70px; margin: 1px auto 16px;
  border-radius: 24px; font-size: 2rem; font-weight: 900; color: var(--form-green); background: #e0f2df;
}
.reg-progress {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px 8px;
  padding: 0;
  list-style: none;
  margin: 0 0 16px;
}
.reg-progress li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding: 7px 7px 9px;
  border-block-end: 3px solid var(--form-line);
  font-size: clamp(.71rem, 2.7vw, .91rem);
  color: var(--form-muted);
  font-weight: 800;
  line-height: 1.2;
}
.reg-progress li span {
  display: inline-grid; place-items: center; min-width: 24px; min-height: 24px;
  border: 1px solid var(--form-line); border-radius: 50%; background: #fff;
}
.reg-progress li[aria-current="step"] { border-color: var(--form-ink); color: var(--form-ink); }
.reg-progress li[aria-current="step"] span { color: #fff; background: var(--form-ink); border-color: var(--form-ink); }
.reg-progress li[data-done="true"] { border-color: var(--form-green); color: var(--form-green); }
.reg-progress li[data-done="true"] span { background: #e0f2df; border-color: #c8e3c6; }
.reg-fields { display: grid; gap: 14px; grid-template-columns: 1fr; }
.reg-fields label, .reg-photo label { display: block; font-weight: 750; font-size: .94rem; }
.reg-fields label small, .reg-photo label small { margin-inline-start: .35em; font-size: .8em; font-weight: 550; color: var(--form-muted); }
.reg-fields input, .reg-fields select, .reg-fields textarea, .reg-photo input {
  width: 100%;
  display: block;
  margin-block-start: 6px;
  border: 1px solid var(--form-line);
  border-radius: 12px;
  min-height: 47px;
  padding: 10px 12px;
  background: var(--form-paper);
  color: var(--form-ink);
  font: inherit;
  font-size: 1rem;
  font-weight: 450;
}
.reg-fields textarea { resize: vertical; }
.reg-fields input::placeholder, .reg-fields textarea::placeholder { color: #667489; opacity: 1; }
.reg-fields input[dir="ltr"]::placeholder { text-align: right; }
.reg-details, .reg-photo, .reg-choices, .reg-hint { margin-block-start: 15px; }
.reg-details {
  border: 1px solid var(--form-line); background: #fafaff; border-radius: 16px; padding: 12px 14px;
}
.reg-details summary, .reg-choices legend { font-weight: 850; cursor: pointer; }
.reg-details .reg-fields { margin-block-start: 12px; }
.reg-details p, .reg-hint { color: var(--form-muted); font-size: .92rem; line-height: 1.75; }
.reg-details + .reg-fields { margin-block-start: 15px; }
.reg-phone-privacy { margin-block-start: 13px; background: #eef6f2; border: 1px solid #d2e7df; padding: 12px 14px; border-radius: 12px; }
.reg-phone-privacy p { margin: 0; font-size: .91rem; line-height: 1.7; color: var(--form-muted); }
.reg-textButton { display: inline-block; padding: 7px 0; color: #404e88; font-weight: 800; text-decoration: underline; text-underline-offset: 4px; }
.reg-choices div { display: flex; flex-wrap: wrap; gap: 8px; margin-block-start: 7px; }
.reg-choices label {
  display: inline-flex; align-items: center; gap: 8px; min-height: 42px; padding: 7px 12px;
  background: var(--form-paper); border: 1px solid var(--form-line); border-radius: 12px; cursor: pointer;
}
.reg-choices input, .reg-consent input { width: 17px; height: 17px; flex: 0 0 17px; accent-color: var(--form-green); }
.reg-photo {
  display: grid; gap: 8px; border: 1px dashed var(--form-line);
  border-radius: 16px; padding: 12px 14px;
}
.reg-photo img { width: min(140px, 100%); aspect-ratio: 16/9; border-radius: 13px; object-fit: cover; }
.reg-photo input::file-selector-button {
  border: 0; padding: 6px 8px;
  border-radius: 8px; background: var(--form-lavender); color: var(--form-ink); font: inherit; cursor: pointer;
}
.reg-review { margin: 0; border: 1px solid var(--form-line); border-radius: 16px; overflow: hidden; }
.reg-review div { display: flex; justify-content: space-between; gap: 10px; padding: 10px 13px; background: var(--form-paper); overflow-wrap: anywhere; }
.reg-review div + div { border-top: 1px solid var(--form-line); }
.reg-review dt { color: var(--form-muted); flex-shrink: 0; }
.reg-review dd { margin: 0; font-weight: 800; }
.reg-consent { display: flex; gap: 8px; align-items: center; font-weight: 750; padding-block: 8px 1px; }
.reg-error, .reg-rejection {
  color: #78232e; background: #fff1f0; border: 1px solid #f2c9ca;
  border-radius: 12px; padding: 10px 13px; margin-block: 14px 0; line-height: 1.65;
}
.reg-error[role="alert"] { margin: 0 0 16px; }
.reg-field-error { font-size: .85rem; line-height: 1.5; font-weight: 750; color: #842535; margin: 5px 0 0; }
.reg-photo-hint { font-size: .79rem; color: var(--form-muted); margin: 5px 0 0; }
.reg-shell [aria-invalid="true"] { border-color: #b24c54; background: #fff5f3; }
.reg-error a { font-weight: 800; text-decoration: underline; }
.reg-rejection { margin: 0 0 16px; }
.reg-rejection strong { display: block; margin-block-end: 4px; }
.reg-actions {
  display: flex; gap: 9px; padding-block-start: 21px; border-top: 1px solid var(--form-line); margin-block-start: 23px;
}
.reg-primary, .reg-secondary {
  display: inline-flex; align-items: center; justify-content: center; gap: 9px;
  min-height: 49px; padding: 8px clamp(12px, 4vw, 22px); border-radius: 13px; font-weight: 850;
  text-align: center; text-decoration: none;
}
.reg-primary { background: var(--form-ink); color: #fff; flex-grow: 1; }
.reg-primary:hover { background: #254f70; }
.reg-secondary { color: var(--form-ink); background: var(--form-lavender); }
.reg-secondary:hover { background: #d2dbff; }
.reg-actions button:disabled { opacity: .68; cursor: wait; }
.reg-primary svg, .reg-secondary svg { width: 18px; height: 18px; flex: 0 0 18px; }
.reg-shell a:focus-visible, .reg-shell input:focus-visible, .reg-shell textarea:focus-visible, .reg-shell select:focus-visible,
.reg-shell summary:focus-visible, .reg-shell button:focus-visible { outline: 3px solid #2d7b9e; outline-offset: 2px; }

@media (max-width: 540px) {
  .reg-actions {
    position: sticky;
    bottom: 0;
    z-index: 1;
    margin-inline: -8px;
    padding: 10px 8px max(10px, env(safe-area-inset-bottom));
    background: #fff;
    border-radius: 0 0 16px 16px;
  }
  .reg-progress li { gap: 4px; }
  .reg-navigation { margin-block-end: 10px; }
}

@media (min-width: 610px) {
  .reg-fields { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .reg-wide { grid-column: 1 / -1; }
  .reg-photo { grid-template-columns: auto 1fr; align-items: center; }
  .reg-photo > div:only-child { grid-column: 1 / -1; }
}
`;

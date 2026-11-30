// Keep checkout readable when a mobile browser misses a separate CSS asset.
export const pinStyles = `
.pin-page { width: min(100%, 56rem); margin-inline: auto; padding: clamp(1.25rem, 5vw, 3.75rem) 1rem 4rem; display: grid; gap: 1rem; color: var(--b-ink, #183754); }
.pin-page h1, .pin-page h2, .pin-page h3, .pin-page p, .pin-page dl, .pin-page dd { margin: 0; }
.pin-page h1 { font-weight: 900; font-size: clamp(1.65rem, 5vw, 2.45rem); line-height: 1.4; }
.pin-page h2 { font-weight: 880; font-size: clamp(1.1rem, 3vw, 1.36rem); }
.pin-page p { line-height: 1.85; }
.pin-page button, .pin-page input { font: inherit; }
.pin-back { justify-self: start; display: inline-flex; gap: .38rem; align-items: center; min-height: 2.75rem; text-decoration: underline; text-underline-offset: .22em; font-weight: 750; }
.pin-intro { display: grid; gap: .35rem; padding: clamp(.9rem, 4vw, 1.55rem); border-radius: 1.3rem; background: var(--b-periwinkle, #e4e9ff); overflow-wrap: anywhere; }
.pin-intro p { font-weight: 750; }
.pin-note { color: var(--b-muted, #505f6d); font-size: .93rem; }
.pin-box { min-width: 0; display: grid; align-content: start; gap: .85rem; padding: clamp(.9rem, 4vw, 1.45rem); border: 1px solid var(--b-line, #ded9cb); border-radius: 1.25rem; background: #fff; }
.pin-columns { display: grid; gap: .9rem; align-items: start; }
.pin-page :is(.pin-primary, .pin-secondary) { display: inline-flex; align-items: center; justify-content: center; min-height: 2.75rem; border: 1px solid transparent; border-radius: .75rem; padding: .6rem .95rem; font-weight: 800; cursor: pointer; text-align: center; }
.pin-primary { background: var(--b-ink, #183754); color: #fff; }
.pin-primary:hover { background: var(--b-green, #11614c); }
.pin-secondary { color: var(--b-ink, #183754); background: #fff; border-color: var(--b-line, #ded9cb); }
.pin-secondary:hover { border-color: var(--b-ink, #183754); }
.pin-page form { display: grid; gap: .65rem; }
.pin-page form > button { justify-self: start; }
.pin-message { padding: .7rem .8rem; border-radius: .75rem; background: #fff3d4; color: #682e12; }
.pin-badge { justify-self: start; padding: .23rem .55rem; background: #fff0c8; color: #573409; border-radius: 100vw; font-weight: 800; font-size: .85rem; }
.pin-badge--approved { color: #164b3c; background: #e4f2e7; }
.pin-badge--rejected, .pin-badge--expired, .pin-badge--ended { background: #f5ebe2; color: #69422b; }
.pin-transfer { display: grid; gap: .55rem; }
.pin-data { min-width: 0; display: grid; gap: .22rem; border-radius: .82rem; padding: .62rem .7rem; background: var(--b-paper, #fffbf4); border: 1px solid var(--b-line, #ded9cb); }
.pin-data dt { color: var(--b-muted, #505f6d); font-size: .88rem; font-weight: 720; }
.pin-data dd { min-width: 0; font-size: 1.02rem; font-weight: 820; align-self: center; overflow-wrap: anywhere; }
.pin-data--copy dd { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .25rem .5rem; }
.pin-data--copy .pin-numeric { display: inline-block; font-variant-numeric: tabular-nums; user-select: all; -webkit-user-select: all; }
.pin-data--copy .pin-card-number { direction: ltr; unicode-bidi: isolate; font-family: inherit; font-size: max(.92rem, min(5vw, 1.05rem)); }
.pin-page .pin-copy { align-self: center; min-height: 2.75rem; padding-inline: .62rem; font-size: .84rem; }
.pin-copy-status { flex-basis: 100%; font-size: .8rem; }
.pin-copy-status[data-hidden="true"] { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.pin-receipt-label { font-weight: 800; }
.pin-receipt { width: 100%; min-width: 0; min-height: 3rem; border: 1px solid var(--b-line, #ded9cb); border-radius: .75rem; padding: .32rem; background: var(--b-paper, #fffbf4); text-overflow: ellipsis; }
.pin-receipt::file-selector-button { margin-inline-end: .38rem; min-height: 2.75rem; padding-inline: .55rem; border: 1px solid var(--b-line, #ded9cb); border-radius: .55rem; background: #fff; color: var(--b-ink, #183754); font: inherit; cursor: pointer; }
.pin-file-error { color: #682e12; font-size: .9rem; }
.pin-file-error:empty { display: none; }
.pin-history summary { cursor: pointer; min-height: 2.75rem; align-content: center; font-weight: 800; }
.pin-history ul { margin: .25rem 0 0; padding: 0; list-style: none; }
.pin-history li { display: flex; flex-wrap: wrap; justify-content: space-between; gap: .4rem; padding-block: .65rem; border-top: 1px solid var(--b-line, #ded9cb); }
.pin-history li p { width: 100%; color: var(--b-muted, #505f6d); overflow-wrap: anywhere; }
.pin-notification section { padding: .85rem; margin-block-start: .55rem; border: 1px solid var(--b-line, #ded9cb); border-radius: .85rem; }
.pin-notification section :is(button, a) { min-height: 2.75rem; margin-block-start: .4rem; padding: .38rem .72rem; border-radius: .7rem; border: 1px solid var(--b-line, #ded9cb); display: inline-flex; align-items: center; font-weight: 750; }
@media (min-width: 43rem) { .pin-columns { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
`;

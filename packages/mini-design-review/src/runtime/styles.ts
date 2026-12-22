const CURSOR = encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><path d="M3 25V9a7 7 0 0 1 7-7h8a7 7 0 0 1 7 7v6a7 7 0 0 1-7 7H8z" fill="#2563eb" stroke="#fff" stroke-width="2"/><path d="M14 8v8M10 12h8" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>',
);

export const NARROW = "(max-width: 640px)";
/** Nothing to hover with, and a finger to hit things with. */
export const TOUCH = "(hover: none), (pointer: coarse)";

export const CSS_TEXT = `
:host {
  --bg: #fff; --fg: #171717; --muted: #6b7280; --line: rgba(0,0,0,.1); --hover: rgba(0,0,0,.06);
  --field: #f5f5f5; --accent: #2563eb; --accent-fg: #fff; --danger: #dc2626; --warn: #b45309; --ok: #16a34a; --ok-fill: #15803d;
  --shadow: 0 0 0 1px rgba(0,0,0,.08), 0 8px 30px rgba(0,0,0,.16);
}
@media (prefers-color-scheme: dark) {
  :host {
    --bg: #1c1c1e; --fg: #ededed; --muted: #a1a1aa; --line: rgba(255,255,255,.14); --hover: rgba(255,255,255,.09);
    --field: #2a2a2d; --accent: #3b82f6; --danger: #f87171; --warn: #fbbf24; --ok: #4ade80;
    --shadow: 0 0 0 1px rgba(255,255,255,.12), 0 8px 30px rgba(0,0,0,.5);
  }
}
*, *::before, *::after { box-sizing: border-box; }
[hidden] { display: none !important; }
.layer { font: 13px/1.5 system-ui, -apple-system, "Segoe UI", "Hiragino Sans", "Noto Sans JP", sans-serif; color: var(--fg); -webkit-font-smoothing: antialiased; }
button { font: inherit; color: inherit; background: none; border: 0; padding: 0; margin: 0; cursor: pointer; }
button:focus-visible, textarea:focus-visible, input:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
svg { display: block; }

.overlay { position: fixed; inset: 0; z-index: 1; cursor: url("data:image/svg+xml,${CURSOR}") 3 25, crosshair; }
.highlight { position: fixed; z-index: 2; pointer-events: none; outline: 2px solid var(--accent); outline-offset: -1px; background: rgba(37,99,235,.08); border-radius: 2px; }
.highlight-label { position: absolute; left: -1px; bottom: 100%; margin-bottom: 4px; max-width: min(520px, 90vw); padding: 2px 6px; border-radius: 4px; background: var(--accent); color: #fff; font: 11px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.highlight-label.below { bottom: auto; top: 100%; margin: 4px 0 0; }

.pins { position: fixed; top: 0; left: 0; z-index: 3; }
.pin { position: fixed; top: 0; left: 0; width: 28px; height: 28px; display: grid; place-items: center; border-radius: 50% 50% 50% 3px; background: var(--accent); color: #fff; font-weight: 600; font-size: 12px; line-height: 1; border: 2px solid #fff; box-shadow: 0 2px 8px rgba(0,0,0,.3); transition: scale .12s ease; transform-origin: 0 100%; }
.pin:hover, .pin.active { scale: 1.12; }
.pin.active { box-shadow: 0 0 0 3px rgba(37,99,235,.35), 0 2px 8px rgba(0,0,0,.3); }
.pin.resolved { background: var(--ok); }
.pin.detached { background: #737373; border-style: dashed; }
.pin.unsure { background: #b45309; border-style: dashed; }
.pin.unsure::after { content: "?"; position: absolute; top: -7px; right: -7px; width: 16px; height: 16px; display: grid; place-items: center; border-radius: 50%; background: #fff; color: #b45309; font-size: 11px; box-shadow: 0 1px 3px rgba(0,0,0,.4); }
.pin.draft { background: #171717; }
.pin svg { width: 14px; height: 14px; stroke-width: 2.5; }

.popover { position: fixed; z-index: 4; top: 0; left: 0; width: 320px; max-width: calc(100vw - 16px); max-height: min(480px, calc(100vh - 16px)); display: flex; flex-direction: column; background: var(--bg); border-radius: 12px; box-shadow: var(--shadow); overflow: hidden; }
.card-head { display: flex; align-items: center; gap: 2px; padding: 6px 6px 6px 10px; border-bottom: 1px solid var(--line); }
.chip { min-width: 0; flex: 0 1 auto; padding: 2px 6px; border-radius: 5px; background: var(--field); color: var(--muted); font: 11px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
button.chip:hover { color: var(--fg); }
.card-head .chip + .chip { margin-left: 4px; }
.chip.id { flex-shrink: 0; }
.card-head.confirming .chip.id { flex-shrink: 1; }
.spacer { flex: 1; }
.icon-btn { flex: none; width: 28px; height: 28px; display: grid; place-items: center; border-radius: 6px; color: var(--muted); }
.icon-btn:hover { background: var(--hover); color: var(--fg); }
.icon-btn svg { width: 16px; height: 16px; }
.text-btn { padding: 2px 6px; border-radius: 5px; color: var(--muted); font-size: 12px; }
.text-btn:hover { background: var(--hover); color: var(--fg); }
.text-btn.danger, .icon-btn.danger { color: var(--danger); }
.confirm { width: auto; padding: 0 8px; font-size: 12px; white-space: nowrap; }

.notice { flex: none; padding: 8px 12px; border-bottom: 1px solid var(--line); color: var(--muted); font-size: 12px; overflow-wrap: anywhere; }
.notice.unsure { color: var(--warn); }

.comments { overflow-y: auto; padding: 4px 0; }
.comment { padding: 8px 12px; }
.comment + .comment { border-top: 1px solid var(--line); }
.meta { display: flex; align-items: center; gap: 6px; min-height: 22px; }
.time { color: var(--muted); font-size: 12px; white-space: nowrap; }
.body { white-space: pre-wrap; overflow-wrap: anywhere; }
.actions { margin-left: auto; display: flex; gap: 2px; opacity: 0; }
.comment:hover .actions, .comment:focus-within .actions { opacity: 1; }
.edit-box { display: grid; gap: 6px; margin-top: 2px; }
.row { display: flex; justify-content: flex-end; gap: 6px; }

.composer { display: flex; align-items: flex-end; gap: 6px; padding: 8px; border-top: 1px solid var(--line); }
.popover.draft .composer { border-top: 0; }
textarea, input[type="text"] { width: 100%; font: inherit; color: var(--fg); background: var(--field); border: 1px solid transparent; border-radius: 8px; padding: 6px 8px; }
textarea { resize: none; min-height: 34px; max-height: 160px; display: block; }
textarea::placeholder, input::placeholder { color: var(--muted); }
.send { flex: none; width: 30px; height: 30px; display: grid; place-items: center; border-radius: 50%; background: var(--accent); color: #fff; }
.send:disabled { background: var(--field); color: var(--muted); cursor: default; }
.send svg { width: 16px; height: 16px; stroke-width: 2.25; }
.btn { padding: 4px 10px; border-radius: 7px; border: 1px solid var(--line); font-size: 12px; }
.btn:hover { background: var(--hover); }
.btn.primary { background: var(--fg); color: var(--bg); border-color: transparent; }
.btn.primary:hover { opacity: .88; }

.inbox { position: fixed; z-index: 5; top: 12px; right: 12px; bottom: 12px; width: clamp(300px, 30vw, 440px); max-width: calc(100vw - 24px); display: flex; flex-direction: column; background: var(--bg); border-radius: 14px; box-shadow: var(--shadow); overflow: hidden; }
.inbox-head { display: flex; align-items: center; gap: 6px; padding: 10px 8px 8px 14px; }
.inbox-title { font-size: 14px; font-weight: 600; }
.tabs { display: flex; gap: 4px; padding: 0 10px 8px; border-bottom: 1px solid var(--line); }
.segment { display: flex; gap: 2px; padding: 2px; border-radius: 999px; background: var(--field); }
.segment .tab { padding: 2px 9px; white-space: nowrap; }
.tab { padding: 3px 9px; border-radius: 999px; color: var(--muted); font-size: 12px; }
.tab:hover { background: var(--hover); }
.tab[aria-pressed="true"] { background: var(--fg); color: var(--bg); }
.list { flex: 1; overflow-y: auto; padding: 4px 0; }
.page-head { padding: 8px 14px 2px; color: var(--muted); font-size: 11px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.item { width: 100%; display: grid; grid-template-columns: 24px 1fr; gap: 0 10px; padding: 8px 14px; text-align: left; }
.item:hover { background: var(--hover); }
.item.current { background: var(--hover); }
.num { width: 22px; height: 22px; display: grid; place-items: center; border-radius: 50% 50% 50% 3px; background: var(--accent); color: #fff; font-size: 11px; font-weight: 600; }
.num.resolved { background: var(--ok); }
.snippet { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
.sub { grid-column: 2; display: flex; flex-wrap: wrap; gap: 2px 8px; color: var(--muted); font-size: 12px; }
.sub .query { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sub .warn { color: var(--danger); }
.sub .mono { font: 11px/18px ui-monospace, SFMono-Regular, Menlo, monospace; }
.empty { padding: 36px 20px; text-align: center; color: var(--muted); }
.empty b { display: block; color: var(--fg); font-weight: 600; margin-bottom: 4px; }
.inbox-foot { display: grid; gap: 8px; padding: 10px 12px 12px; border-top: 1px solid var(--line); }
.foot-row { display: flex; align-items: center; gap: 8px; }
.foot-row .btn.primary { flex: 1; padding: 7px 10px; font-size: 13px; }

.report-in { display: grid; gap: 8px; padding: 4px 12px 10px; border-bottom: 1px solid var(--line); color: var(--muted); font-size: 12px; }
.report-in textarea { height: 112px; overflow-y: auto; font-size: 13px; }
.report-in p { margin: 0; }
.check { grid-template-columns: 18px 1fr; }
.check .box { width: 18px; height: 18px; margin-top: 1px; display: grid; place-items: center; border: 1.5px solid var(--muted); border-radius: 5px; color: transparent; }
.check .box svg { width: 12px; height: 12px; stroke-width: 3; }
.check[aria-checked="true"] .box { background: var(--ok-fill); border-color: var(--ok-fill); color: #fff; }
.btn:disabled { opacity: .45; cursor: default; }

.dock { position: fixed; z-index: 6; display: grid; gap: 8px; pointer-events: none; user-select: none; -webkit-user-select: none; }
[data-slot^="top"] .dock { top: 16px; }
[data-slot^="bottom"] .dock { bottom: 16px; }
[data-slot="top"] .dock, [data-slot="bottom"] .dock { left: 50%; translate: -50% 0; justify-items: center; }
[data-slot$="left"] .dock { left: 16px; }
[data-slot$="right"] .dock { right: 16px; }
[data-slot$="left"] .dock, [data-slot$="right"] .dock { grid-auto-flow: column; align-items: center; }
[data-slot="top"] .hint, [data-slot$="left"] .hint { order: 1; }
[data-slot="top-right"] .inbox { top: 72px; }
[data-slot="bottom-right"] .inbox { bottom: 72px; }
.hint { padding: 4px 10px; border-radius: 999px; background: rgba(17,17,17,.92); color: #fff; font-size: 12px; white-space: nowrap; }
.toolbar { pointer-events: auto; cursor: grab; touch-action: none; display: flex; align-items: center; gap: 2px; padding: 4px; border-radius: 999px; background: #111; color: #fff; box-shadow: 0 0 0 1px rgba(255,255,255,.14), 0 8px 24px rgba(0,0,0,.35); }
.tool { position: relative; width: 36px; height: 36px; display: grid; place-items: center; border-radius: 50%; color: #d4d4d4; }
.tool:hover { background: rgba(255,255,255,.12); color: #fff; }
.tool[aria-pressed="true"] { background: #fff; color: #111; }
.dock.dragging .toolbar, .dock.dragging .tool { cursor: grabbing; }
.badge { position: absolute; top: 1px; right: 0; min-width: 16px; height: 16px; padding: 0 4px; display: grid; place-items: center; border-radius: 999px; background: var(--accent); color: #fff; font-size: 10px; font-weight: 600; line-height: 1; }
.toast { position: fixed; z-index: 7; left: 50%; bottom: 72px; translate: -50% 0; padding: 6px 12px; border-radius: 999px; background: rgba(17,17,17,.94); color: #fff; font-size: 12px; white-space: nowrap; max-width: calc(100vw - 24px); overflow: hidden; text-overflow: ellipsis; pointer-events: none; }
@media (prefers-reduced-motion: reduce) { .pin { transition: none; } }
@media ${NARROW} {
  .layer .inbox { top: auto; left: 8px; right: 8px; bottom: 72px; width: auto; max-width: none; height: min(70vh, 560px); max-height: calc(100vh - 88px); font-size: 15px; }
  [data-slot^="top"] .inbox { bottom: 8px; }
  [data-slot$="left"] .dock, [data-slot$="right"] .dock { grid-auto-flow: row; }
  [data-slot$="left"] .dock { justify-items: start; }
  [data-slot$="right"] .dock { justify-items: end; }
  [data-slot^="bottom"] .hint { order: 0; }
  [data-slot^="top"] .hint { order: 1; }
  .inbox-title { font-size: 16px; }
  .inbox .tab, .inbox .text-btn { padding: 6px 12px; font-size: 14px; }
  .inbox .segment .tab { padding: 5px 12px; }
  .inbox .icon-btn { width: 36px; height: 36px; }
  .item { grid-template-columns: 28px 1fr; gap: 2px 12px; padding: 12px 14px; }
  .check { grid-template-columns: 18px 1fr; }
  .report-in textarea { height: 64px; }
  .num { width: 26px; height: 26px; font-size: 12px; }
  .snippet { -webkit-line-clamp: 3; }
  .sub, .page-head { font-size: 13px; }
  .foot-row .btn.primary { padding: 11px 10px; font-size: 15px; }
}
@media ${TOUCH} {
  .actions { opacity: 1; }
  .icon-btn, .send { width: 36px; height: 36px; }
  .confirm { width: auto; }
  .text-btn { padding: 7px 10px; font-size: 13px; }
  .btn { padding: 8px 12px; }
  /* Under 16px, iOS zooms the page in when a field takes the focus. */
  .layer textarea, .layer input[type="text"] { font-size: 16px; }
}
`;

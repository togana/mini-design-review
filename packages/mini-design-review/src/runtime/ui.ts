import {
  type PinPoint,
  type Target,
  describe,
  findSource,
  pointFor,
  refresh,
  resolve,
} from "./anchor.js";
import { type DockSlot, nearestSlot, parseSlot } from "./dock.js";
import { parentOf, read, rectOf } from "./dom.js";
import { readEnv } from "./env.js";
import { type Guard, guardEvents, isByUser } from "./guard.js";
import { icons } from "./icons.js";
import { type Place, keepInPlace } from "./place.js";
import { buildPrompt, itemId } from "./prompt.js";
import { readReport, type Verdict } from "./report.js";
import { t } from "./text.js";
import { CSS_TEXT, NARROW, TOUCH } from "./styles.js";
import { SOURCE_ATTR } from "../source-attr.js";
import type {
  ReviewAnchor,
  ReviewApp,
  ReviewComment,
  ReviewStore,
  ReviewThread,
} from "./types.js";

type Icon = keyof typeof icons;
type Child = Node | string | null | false | undefined;

interface Pin {
  node: HTMLElement;
  anchor: ReviewAnchor;
  /** The pin's name for screen readers, without what `layout` adds to it. */
  name?: string;
  /** Kept until the page changes, as scrolling lays the pins out every frame. */
  target?: Target | null;
  point?: PinPoint;
}

interface State {
  threads: ReviewThread[];
  path: string;
  mode: "idle" | "comment";
  openId: string | null;
  draft: { anchor: ReviewAnchor; textarea?: HTMLTextAreaElement } | null;
  inbox: boolean;
  filter: "open" | "resolved";
  scope: "page" | "all";
  hidden: boolean;
  editing: string | null;
  confirmDelete: boolean;
  confirmClear: boolean;
  scrollToEnd: boolean;
  /** Open over the inbox while a report is being pasted. */
  report: Report | null;
}

interface Report {
  textarea: HTMLTextAreaElement;
  /** What the user set by hand, by thread id. */
  picked: Map<string, boolean>;
  notes: HTMLElement;
  list: HTMLElement;
  submit: HTMLButtonElement;
}

interface Elements {
  layer: HTMLElement;
  overlay: HTMLElement;
  label: HTMLElement;
  highlight: HTMLElement;
  pins: HTMLElement;
  popover: HTMLElement;
  inbox: HTMLElement;
  report: HTMLElement;
  dock: HTMLElement;
  toast: HTMLElement;
}

const FOCUS_KEY = "mini-design-review:focus";
const FOCUS_TTL_MS = 15_000;
const DOCK_KEY = "mini-design-review:dock";
const DRAG_THRESHOLD = 4;
const PIN = 28;

const normPath = (p: string) =>
  (p.length > 1 ? p.replace(/\/+$/, "") : p) || "/";
const uid = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const clamp = (n: number, min: number, max: number) =>
  Math.max(min, Math.min(max, n));
const composing = (e: KeyboardEvent) => e.isComposing || e.keyCode === 229;

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props?: { icon?: Icon; [key: string]: unknown } | null,
  ...kids: (Child | Child[])[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value == null || value === false) continue;
    if (key === "class") node.className = value as string;
    else if (key === "icon") node.innerHTML = icons[value as Icon];
    else if (key.startsWith("on"))
      node.addEventListener(key.slice(2), value as EventListener);
    else node.setAttribute(key, value === true ? "" : (value as string));
  }
  for (const kid of kids.flat())
    if (kid != null && kid !== false) node.append(kid);
  return node;
}

function shortSource(source: string): string {
  const m = /^(.*):(\d+):\d+$/.exec(source);
  if (!m) return source;
  return `${m[1].split("/").slice(-2).join("/")}:${m[2]}`;
}

export function createApp({
  store,
  shortcuts = true,
}: {
  store: ReviewStore;
  shortcuts?: boolean;
}): ReviewApp {
  const relative = new Intl.RelativeTimeFormat("ja", { numeric: "auto" });
  const state: State = {
    threads: [],
    path: normPath(location.pathname),
    mode: "idle",
    openId: null,
    draft: null,
    inbox: false,
    filter: "open",
    scope: "page",
    hidden: false,
    editing: null,
    confirmDelete: false,
    confirmClear: false,
    scrollToEnd: false,
    report: null,
  };
  const el = {} as Elements;
  const pins = new Map<string | null, Pin>();
  const cleanups: (() => void)[] = [];
  let host: HTMLElement | null = null;
  let root: ShadowRoot | null = null;
  let guard: Guard | null = null;
  let place: Place | null = null;
  let mounted = false;
  let frame = 0;
  let toastTimer: number | ReturnType<typeof setTimeout> = 0;
  let drag: AbortController | null = null;
  let dragged = false;
  let changed = false;
  let inboxFits = "";

  const byTime = (a: ReviewThread, b: ReviewThread) =>
    a.createdAt - b.createdAt;
  const pageThreads = (path = state.path) =>
    state.threads.filter((x) => normPath(x.path) === path).sort(byTime);
  const numberOf = (thread: ReviewThread) =>
    pageThreads(normPath(thread.path)).indexOf(thread) + 1;
  const newComment = (text: string): ReviewComment => ({
    id: uid(),
    text,
    createdAt: Date.now(),
  });
  const scopeThreads = () => {
    if (state.scope === "page") return pageThreads();
    const rank = (x: ReviewThread) =>
      normPath(x.path) === state.path ? "" : normPath(x.path);
    return [...state.threads].sort((a, b) =>
      rank(a) === rank(b) ? byTime(a, b) : rank(a) < rank(b) ? -1 : 1,
    );
  };

  /** Looked up in the page only when the thread is on it. */
  const targetOf = (thread: ReviewThread) =>
    normPath(thread.path) === state.path ? resolve(thread.anchor) : null;

  /**
   * The query the thread was written on, if that is not this one and its
   * element is not here: tabs and filters often live there. A query alone does
   * not make another page, or comments would be lost with every `?utm_source`.
   */
  function otherQuery(thread: ReviewThread, target: Target | null) {
    const { search } = thread;
    if (search === undefined || search === location.search) return null;
    if (normPath(thread.path) !== state.path) return null;
    return !target || target.fit === "unsure" ? search : null;
  }

  function commit() {
    store.save(state.threads);
    render();
  }

  function ago(ts: number) {
    const seconds = Math.round((ts - Date.now()) / 1000);
    const abs = Math.abs(seconds);
    if (abs < 45) return relative.format(0, "second");
    if (abs < 3600) return relative.format(Math.round(seconds / 60), "minute");
    if (abs < 86400) return relative.format(Math.round(seconds / 3600), "hour");
    return relative.format(Math.round(seconds / 86400), "day");
  }

  const iconBtn = (
    icon: Icon,
    label: string,
    onclick: () => void,
    extra = "",
  ) =>
    h("button", {
      class: `icon-btn ${extra}`,
      type: "button",
      title: label,
      "aria-label": label,
      icon,
      onclick,
    });
  const textBtn = (label: string, onclick: () => void, extra = "") =>
    h("button", { class: `text-btn ${extra}`, type: "button", onclick }, label);

  function chip(anchor: ReviewAnchor) {
    if (!anchor.source)
      return h("span", { class: "chip" }, `<${anchor.tag}> · ${t.noSource}`);
    return h(
      "button",
      {
        class: "chip",
        type: "button",
        title: anchor.source,
        onclick: () => copyText(anchor.source!, t.sourceCopied),
      },
      shortSource(anchor.source),
    );
  }

  function idChip(thread: ReviewThread) {
    const id = itemId(thread);
    return h(
      "button",
      {
        class: "chip id",
        type: "button",
        title: t.idTitle(id),
        onclick: () => copyText(id, t.idCopied),
      },
      id,
    );
  }

  function composer({
    placeholder,
    label,
    onSubmit,
    autofocus,
  }: {
    placeholder: string;
    label: string;
    onSubmit: (text: string) => void;
    autofocus?: boolean;
  }) {
    const textarea = h("textarea", {
      rows: "1",
      placeholder,
      "aria-label": placeholder,
    });
    const submit = () => {
      const text = textarea.value.trim();
      if (text) onSubmit(text);
    };
    const send = h("button", {
      class: "send",
      type: "button",
      title: `${label} (⌘/Ctrl+Enter)`,
      "aria-label": label,
      disabled: true,
      icon: "send",
      onclick: submit,
    });
    textarea.addEventListener("input", () => {
      send.disabled = !textarea.value.trim();
      textarea.style.height = "auto";
      textarea.style.height = `${Math.min(160, textarea.scrollHeight + 2)}px`;
      placePopover();
    });
    textarea.addEventListener("keydown", (e) => {
      if (composing(e)) return;
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        submit();
      }
    });
    if (autofocus)
      queueMicrotask(() => textarea.focus({ preventScroll: true }));
    return { node: h("div", { class: "composer" }, textarea, send), textarea };
  }

  function toast(message: string) {
    el.toast.textContent = message;
    el.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (el.toast.hidden = true), 1800);
  }

  function copyText(text: string, done: string) {
    const write = navigator.clipboard?.writeText(text);
    if (!write) return toast(t.copyFailed);
    write.then(
      () => toast(done),
      () => toast(t.copyFailed),
    );
  }

  function renderDock() {
    const tool = (
      icon: Icon,
      label: string,
      key: string,
      onclick: () => void,
      pressed?: boolean,
      count?: number,
    ) =>
      h(
        "button",
        {
          class: "tool",
          type: "button",
          title: shortcuts ? `${label} (${key})` : label,
          "aria-label": label,
          "aria-keyshortcuts": shortcuts && key,
          "aria-pressed": String(!!pressed),
          icon,
          onclick,
        },
        count ? h("span", { class: "badge" }, String(count)) : null,
      );
    const open = pageThreads().filter((x) => !x.resolvedAt).length;
    const scope = state.scope === "page" ? t.thisPage : t.allPages;
    const media = (query: string) => window.matchMedia?.(query).matches;
    // On a narrow screen the inbox is right where the hint would be.
    const hint =
      state.mode === "comment" && !(state.inbox && media(NARROW))
        ? h("div", { class: "hint" }, media(TOUCH) ? t.hintTouch : t.hint)
        : "";
    el.dock.replaceChildren(
      hint,
      h(
        "div",
        { class: "toolbar", role: "toolbar" },
        tool(
          "comment",
          t.commentMode,
          "C",
          toggleMode,
          state.mode === "comment",
        ),
        tool("inbox", t.inbox, "I", toggleInbox, state.inbox, open),
        tool("copy", `${t.copyPrompt} · ${scope}`, "P", copyPrompt),
        tool(
          state.hidden ? "eyeOff" : "eye",
          state.hidden ? t.showPins : t.hidePins,
          "H",
          togglePins,
          state.hidden,
        ),
      ),
    );
    el.overlay.hidden = state.mode !== "comment";
    if (state.mode !== "comment") el.highlight.hidden = true;
  }

  function readSlot() {
    try {
      return parseSlot(globalThis.localStorage?.getItem(DOCK_KEY));
    } catch {
      return parseSlot(null);
    }
  }

  function setSlot(slot: DockSlot) {
    el.layer.dataset.slot = slot;
    try {
      globalThis.localStorage?.setItem(DOCK_KEY, slot);
    } catch {}
  }

  function startDrag(down: PointerEvent) {
    const bar = el.dock.querySelector(".toolbar");
    if (down.button !== 0 || !bar?.contains(down.target as Node)) return;
    drag?.abort();
    drag = new AbortController();
    const start = el.dock.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    let moving = false;
    const move = (e: PointerEvent) => {
      const dx = e.clientX - down.clientX;
      const dy = e.clientY - down.clientY;
      if (!moving && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      moving = true;
      el.dock.classList.add("dragging");
      Object.assign(el.dock.style, {
        left: `${clamp(start.left + dx, 0, vw - start.width)}px`,
        top: `${clamp(start.top + dy, 0, vh - start.height)}px`,
        right: "auto",
        bottom: "auto",
        translate: "none",
      });
    };
    const end = () => {
      drag?.abort();
      drag = null;
      if (!moving) return;
      dragged = true;
      setTimeout(() => (dragged = false));
      const toolbar = el.dock
        .querySelector(".toolbar")!
        .getBoundingClientRect();
      const before = el.dock.getBoundingClientRect();
      el.dock.classList.remove("dragging");
      el.dock.removeAttribute("style");
      setSlot(
        nearestSlot(
          toolbar.left + toolbar.width / 2,
          toolbar.top + toolbar.height / 2,
          vw,
          vh,
        ),
      );
      const after = el.dock.getBoundingClientRect();
      if (!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
        el.dock.animate?.(
          [
            {
              transform: `translate(${before.left - after.left}px, ${before.top - after.top}px)`,
            },
            { transform: "none" },
          ],
          { duration: 180, easing: "ease-out" },
        );
    };
    const options = { signal: drag.signal };
    window.addEventListener("pointermove", move, options);
    // Wherever it is let go, the release is handed here: see guard.ts.
    root!.addEventListener("pointerup", end, options);
    window.addEventListener("pointercancel", end, options);
  }

  const toggleMode = () =>
    setMode(state.mode === "comment" ? "idle" : "comment");

  function setMode(mode: State["mode"]) {
    state.mode = mode;
    if (mode === "idle") state.draft = null;
    render();
  }

  function toggleInbox() {
    state.inbox = !state.inbox;
    state.confirmClear = false;
    closeReport();
    renderDock();
    renderInbox();
    placePopover();
  }

  function togglePins() {
    state.hidden = !state.hidden;
    renderDock();
    renderPins();
  }

  function exportPrompt(scope: State["scope"] = state.scope) {
    const list = (scope === "page" ? pageThreads() : state.threads).filter(
      (x) => !x.resolvedAt,
    );
    const unsure = new Set<string>();
    const movedFrom = new Map<string, string>();
    const current = list.map((thread) => {
      const target = targetOf(thread);
      const anchor = refresh(thread.anchor, target);
      const { source } = thread.anchor;
      if (target?.fit === "unsure") unsure.add(thread.id);
      if (target?.fit === "moved" && source && source !== anchor.source)
        movedFrom.set(thread.id, source);
      return { ...thread, anchor };
    });
    return {
      count: list.length,
      text: buildPrompt(current, {
        origin: location.origin,
        unsure,
        movedFrom,
      }),
    };
  }

  function copyPrompt() {
    const { count, text } = exportPrompt();
    if (!count) return toast(t.nothingToCopy);
    copyText(text, t.copied(count));
  }

  function renderPins() {
    pins.clear();
    const nodes: HTMLElement[] = [];
    pageThreads().forEach((thread, index) => {
      const active = thread.id === state.openId;
      if (!active && (state.hidden || thread.resolvedAt)) return;
      const first = thread.comments[0]?.text ?? "";
      const name = `#${index + 1} ${first.slice(0, 80)}`;
      const node = h(
        "button",
        {
          class: `pin${thread.resolvedAt ? " resolved" : ""}${active ? " active" : ""}`,
          type: "button",
          title: first.slice(0, 120),
          "aria-label": name,
          onclick: () => toggleThread(thread.id),
        },
        String(index + 1),
      );
      pins.set(thread.id, { node, anchor: thread.anchor, name });
      nodes.push(node);
    });
    if (state.draft) {
      const node = h("div", { class: "pin draft", icon: "plus" });
      pins.set("draft", { node, anchor: state.draft.anchor });
      nodes.push(node);
    }
    el.pins.replaceChildren(...nodes);
    layout();
  }

  const scheduleLayout = () => {
    if (!frame) frame = requestAnimationFrame(layout);
  };

  function layout() {
    frame = 0;
    if (!mounted) return;
    // A framework that owns <html> may drop nodes it does not know.
    place!.settle();
    checkPath();
    for (const [id, pin] of pins) {
      if (pin.target === undefined) {
        pin.target = resolve(pin.anchor);
        const unsure = pin.target?.fit === "unsure";
        pin.node.classList.toggle("unsure", unsure);
        if (pin.name)
          pin.node.setAttribute(
            "aria-label",
            unsure ? `${pin.name} (${t.unsure})` : pin.name,
          );
      }
      const point = pointFor(pin.anchor, pin.target);
      pin.point = point;
      // `translate`, not `transform`: the hover/active `scale` is applied
      // after it, so the pin grows in place instead of moving.
      pin.node.style.translate = `${Math.round(point.x)}px ${Math.round(point.y - PIN)}px`;
      pin.node.classList.toggle("detached", point.detached);
      // The pin of a closed menu would cover the button that opens it.
      const shown = id === state.openId || id === "draft";
      pin.node.hidden = point.clipped || (point.detached && !shown);
    }
    if (changed) {
      changed = false;
      updateChip();
      updateInbox();
    }
    updateNotice();
    placePopover();
  }

  // The popover and the inbox are not drawn again on every change in the page:
  // that would drop a half-written reply, the focus and the scroll position.
  function updateChip() {
    const old = el.popover.querySelector(".chip");
    const pin = pins.get(state.openId);
    if (!old || !pin || state.draft) return;
    const now = chip(refresh(pin.anchor, pin.target ?? null));
    if (!old.isEqualNode(now)) old.replaceWith(now);
  }

  const fitsOnPage = () =>
    JSON.stringify(
      pageThreads().map((thread) => {
        const target = targetOf(thread);
        return [
          target?.fit,
          refresh(thread.anchor, target).source,
          otherQuery(thread, target),
        ];
      }),
    );

  function updateInbox() {
    if (!state.inbox || state.report || fitsOnPage() === inboxFits) return;
    const top = el.inbox.querySelector(".list")?.scrollTop ?? 0;
    renderInbox();
    el.inbox.querySelector(".list")?.scrollTo(0, top);
  }

  function pageChanged() {
    changed = true;
    for (const pin of pins.values()) pin.target = undefined;
    scheduleLayout();
  }

  function updateNotice() {
    const notice = el.popover.querySelector<HTMLElement>(".notice");
    const pin = pins.get(state.openId);
    if (!notice || !pin) return;
    const fit = pin.target?.fit;
    notice.hidden = fit !== "unsure" && fit !== "moved";
    notice.classList.toggle("unsure", fit === "unsure");
    const text = fit === "unsure" ? t.unsureNote(pin.anchor.text) : t.movedNote;
    if (notice.textContent !== text) notice.textContent = text;
  }

  function placePopover() {
    const card = el.popover.firstElementChild as HTMLElement | null;
    const pin = pins.get(state.draft ? "draft" : state.openId);
    if (!card) return;
    const width = card.offsetWidth;
    const height = card.offsetHeight;
    const panel = el.report.firstElementChild ?? el.inbox.firstElementChild;
    const vw = panel
      ? Math.max(width + 16, panel.getBoundingClientRect().left)
      : document.documentElement.clientWidth;
    const vh = window.innerHeight;
    let left = (vw - width) / 2;
    let top = (vh - height) / 2;
    if (pin?.point) {
      left = pin.point.x + PIN + 10;
      if (left + width > vw - 8) left = pin.point.x - width - 10;
      top = pin.point.y - PIN;
    }
    card.style.transform = `translate(${Math.round(clamp(left, 8, vw - width - 8))}px, ${Math.round(clamp(top, 8, vh - height - 8))}px)`;
  }

  function renderPopover() {
    let card: HTMLElement | null = null;
    if (state.draft) {
      card = draftCard();
    } else if (state.openId) {
      const thread = state.threads.find((x) => x.id === state.openId);
      if (thread) card = threadCard(thread);
      else state.openId = null;
    }
    el.popover.replaceChildren(...(card ? [card] : []));
    if (!card) guard?.returnFocus();
    if (card && state.scrollToEnd)
      card.querySelector(".comments")?.scrollTo(0, 1e6);
    state.scrollToEnd = false;
    updateNotice();
    placePopover();
  }

  function draftCard() {
    const box = composer({
      placeholder: t.placeholder,
      label: t.post,
      autofocus: true,
      onSubmit: createThread,
    });
    state.draft!.textarea = box.textarea;
    return h(
      "div",
      { class: "popover draft", role: "dialog", "aria-label": t.post },
      h(
        "div",
        { class: "card-head" },
        chip(state.draft!.anchor),
        h("span", { class: "spacer" }),
        iconBtn("close", t.cancel, closePopover),
      ),
      box.node,
    );
  }

  function threadCard(thread: ReviewThread) {
    const resolved = !!thread.resolvedAt;
    const remove = state.confirmDelete
      ? h(
          "button",
          {
            class: "icon-btn confirm danger",
            type: "button",
            onclick: () => removeThread(thread),
          },
          t.confirmDelete,
        )
      : iconBtn("trash", t.deleteThread, () => {
          state.confirmDelete = true;
          renderPopover();
        });
    const box = composer({
      placeholder: t.replyPlaceholder,
      label: t.reply,
      onSubmit: (text) => {
        thread.comments.push(newComment(text));
        state.editing = null;
        state.scrollToEnd = true;
        commit();
      },
    });
    return h(
      "div",
      {
        class: "popover",
        role: "dialog",
        "aria-label": `#${numberOf(thread)}`,
      },
      h(
        "div",
        {
          class: `card-head${state.confirmDelete ? " confirming" : ""}`,
        },
        chip(refresh(thread.anchor, targetOf(thread))),
        idChip(thread),
        h("span", { class: "spacer" }),
        iconBtn(
          resolved ? "reopen" : "check",
          resolved ? t.reopen : t.resolve,
          () => toggleResolved(thread),
        ),
        remove,
        iconBtn("close", t.close, closePopover),
      ),
      h("div", { class: "notice", hidden: true }),
      h(
        "div",
        { class: "comments" },
        thread.comments.map((c) => commentRow(thread, c)),
      ),
      box.node,
    );
  }

  function commentRow(thread: ReviewThread, c: ReviewComment) {
    const editing = state.editing === c.id;
    const time = h(
      "span",
      { class: "time", title: new Date(c.createdAt).toLocaleString("ja") },
      ago(c.createdAt) + (c.editedAt ? ` · ${t.edited}` : ""),
    );
    const actions = editing
      ? null
      : h(
          "span",
          { class: "actions" },
          textBtn(t.edit, () => {
            state.editing = c.id;
            renderPopover();
          }),
          textBtn(t.delete, () => removeComment(thread, c), "danger"),
        );
    return h(
      "div",
      { class: "comment" },
      h("div", { class: "meta" }, time, actions),
      editing ? editBox(c) : h("div", { class: "body" }, c.text),
    );
  }

  function editBox(c: ReviewComment) {
    const textarea = h("textarea", { rows: "3", "aria-label": t.edit });
    textarea.value = c.text;
    const save = () => {
      const text = textarea.value.trim();
      if (!text) return;
      if (text !== c.text) Object.assign(c, { text, editedAt: Date.now() });
      state.editing = null;
      commit();
    };
    textarea.addEventListener("keydown", (e) => {
      if (!composing(e) && e.key === "Enter" && (e.metaKey || e.ctrlKey))
        save();
    });
    queueMicrotask(() => textarea.focus({ preventScroll: true }));
    const cancel = h(
      "button",
      {
        class: "btn",
        type: "button",
        onclick: () => ((state.editing = null), renderPopover()),
      },
      t.cancel,
    );
    return h(
      "div",
      { class: "edit-box" },
      textarea,
      h(
        "div",
        { class: "row" },
        cancel,
        h(
          "button",
          { class: "btn primary", type: "button", onclick: save },
          t.save,
        ),
      ),
    );
  }

  function createThread(text: string) {
    state.threads.push({
      id: uid(),
      path: location.pathname,
      search: location.search,
      title: document.title || "",
      createdAt: Date.now(),
      resolvedAt: null,
      anchor: state.draft!.anchor,
      viewport: { w: window.innerWidth, h: window.innerHeight },
      env: readEnv(window),
      comments: [newComment(text)],
    });
    state.draft = null;
    commit();
  }

  function toggleResolved(thread: ReviewThread) {
    thread.resolvedAt = thread.resolvedAt ? null : Date.now();
    if (thread.resolvedAt) state.openId = null;
    commit();
  }

  function removeThread(thread: ReviewThread) {
    state.threads = state.threads.filter((x) => x !== thread);
    state.openId = null;
    state.confirmDelete = false;
    commit();
  }

  function removeComment(thread: ReviewThread, c: ReviewComment) {
    thread.comments = thread.comments.filter((x) => x !== c);
    if (!thread.comments.length) return removeThread(thread);
    commit();
  }

  function showThread(id: string | null) {
    Object.assign(state, {
      openId: id,
      draft: null,
      editing: null,
      confirmDelete: false,
    });
    renderPins();
    renderPopover();
    renderInbox();
  }

  function closePopover() {
    showThread(null);
  }

  function toggleThread(id: string) {
    showThread(state.openId === id ? null : id);
  }

  function openThread(thread: ReviewThread) {
    const elsewhere =
      normPath(thread.path) !== state.path ||
      otherQuery(thread, targetOf(thread)) !== null;
    if (elsewhere) {
      try {
        sessionStorage.setItem(
          FOCUS_KEY,
          JSON.stringify({ id: thread.id, ts: Date.now() }),
        );
      } catch {}
      // Set part by part, so that no saved path can lead to another site or run
      // as a script.
      const url = new URL(location.href);
      url.pathname = thread.path;
      url.search = thread.search ?? "";
      url.hash = "";
      location.assign(url);
      return;
    }
    revealThread(thread);
  }

  function revealThread(thread: ReviewThread) {
    showThread(thread.id);
    const target = resolve(thread.anchor);
    const rect = target && rectOf(target.el);
    const offscreen =
      rect && (rect.bottom < 0 || rect.top > window.innerHeight);
    if (offscreen || (target && pointFor(thread.anchor, target).clipped))
      read(target!.el, "scrollIntoView").call(target!.el, { block: "center" });
  }

  function stepThread(step: number) {
    if (state.draft?.textarea?.value.trim()) return toast(t.draftInProgress);
    const open = pageThreads().filter((x) => !x.resolvedAt);
    if (!open.length) return toast(t.empty);
    const at = open.findIndex((x) => x.id === state.openId);
    const next =
      at < 0
        ? step > 0
          ? 0
          : open.length - 1
        : (at + step + open.length) % open.length;
    openThread(open[next]);
  }

  function consumeFocus() {
    let focus: { id: string; ts: number } | null = null;
    try {
      focus = JSON.parse(sessionStorage.getItem(FOCUS_KEY) ?? "null");
    } catch {}
    if (!focus) return;
    const thread = state.threads.find((x) => x.id === focus!.id);
    const fresh = Date.now() - focus.ts < FOCUS_TTL_MS;
    if (fresh && thread && normPath(thread.path) !== state.path) return;
    try {
      sessionStorage.removeItem(FOCUS_KEY);
    } catch {}
    // Not openThread(): where the page drops the query, or the element is gone,
    // that would load the page again and again.
    if (fresh && thread)
      setTimeout(() => {
        if (mounted && normPath(thread.path) === state.path)
          revealThread(thread);
      }, 250);
  }

  function renderInbox() {
    if (!state.inbox || state.report) return el.inbox.replaceChildren();
    inboxFits = fitsOnPage();
    const all = scopeThreads();
    const open = all.filter((x) => !x.resolvedAt);
    const done = all.filter((x) => x.resolvedAt);
    const shown = state.filter === "open" ? open : done;
    const tab = (label: string, pressed: boolean, onclick: () => void) =>
      h(
        "button",
        {
          class: "tab",
          type: "button",
          "aria-pressed": String(pressed),
          onclick,
        },
        label,
      );
    const set = (patch: Partial<State>) => () => {
      Object.assign(state, { confirmClear: false }, patch);
      renderDock();
      renderInbox();
    };

    const items: HTMLElement[] = [];
    let lastPath: string | null = null;
    for (const thread of shown) {
      const path = normPath(thread.path);
      if (state.scope === "all" && path !== lastPath) {
        items.push(
          h(
            "div",
            { class: "page-head", title: path },
            thread.title ? `${thread.title} — ${path}` : path,
          ),
        );
        lastPath = path;
      }
      items.push(inboxItem(thread));
    }
    if (!items.length)
      items.push(
        h(
          "div",
          { class: "empty" },
          h("b", null, t.empty),
          state.filter === "open"
            ? shortcuts
              ? t.emptyHintKey
              : t.emptyHint
            : "",
        ),
      );

    const clear = state.confirmClear
      ? textBtn(
          t.confirmDelete,
          () => {
            const gone = new Set(done);
            state.threads = state.threads.filter((x) => !gone.has(x));
            state.confirmClear = false;
            commit();
          },
          "danger",
        )
      : textBtn(t.clearResolved, set({ confirmClear: true }));

    el.inbox.replaceChildren(
      h(
        "div",
        { class: "inbox", role: "dialog", "aria-label": t.inbox },
        h(
          "div",
          { class: "inbox-head" },
          h("span", { class: "inbox-title" }, t.inbox),
          h("span", { class: "spacer" }),
          h(
            "span",
            { class: "segment" },
            tab(t.thisPage, state.scope === "page", set({ scope: "page" })),
            tab(t.allShort, state.scope === "all", set({ scope: "all" })),
          ),
          iconBtn("close", t.close, toggleInbox),
        ),
        h(
          "div",
          { class: "tabs" },
          tab(
            `${t.open} ${open.length}`,
            state.filter === "open",
            set({ filter: "open" }),
          ),
          tab(
            `${t.resolved} ${done.length}`,
            state.filter === "resolved",
            set({ filter: "resolved" }),
          ),
        ),
        h("div", { class: "list" }, items),
        h(
          "div",
          { class: "inbox-foot" },
          h(
            "div",
            { class: "foot-row" },
            h(
              "button",
              { class: "btn primary", type: "button", onclick: copyPrompt },
              `${t.copyPrompt} (${open.length})`,
            ),
          ),
          h(
            "div",
            { class: "foot-row" },
            h(
              "button",
              { class: "btn", type: "button", onclick: openReport },
              t.report,
            ),
            h("span", { class: "spacer" }),
            done.length ? clear : null,
          ),
        ),
      ),
    );
  }

  function openReport() {
    const textarea = h("textarea", {
      placeholder: t.reportPlaceholder,
      "aria-label": t.reportPlaceholder,
    });
    const report: Report = {
      textarea,
      picked: new Map(),
      notes: h("div", { role: "status" }),
      list: h("div", { class: "list" }),
      submit: h("button", {
        class: "btn primary",
        type: "button",
        onclick: resolveReported,
      }),
    };
    textarea.addEventListener("input", () => {
      report.picked.clear();
      renderReport();
    });
    state.report = report;
    renderInbox();
    el.report.replaceChildren(
      h(
        "div",
        { class: "inbox", role: "dialog", "aria-label": t.reportTitle },
        h(
          "div",
          { class: "inbox-head" },
          h("span", { class: "inbox-title" }, t.reportTitle),
          h("span", { class: "spacer" }),
          iconBtn("close", t.close, backToInbox),
        ),
        h("div", { class: "report-in" }, textarea, report.notes),
        report.list,
        h(
          "div",
          { class: "inbox-foot" },
          h("div", { class: "foot-row" }, report.submit),
        ),
      ),
    );
    renderReport();
    textarea.focus({ preventScroll: true });
  }

  function closeReport() {
    if (!state.report) return;
    state.report = null;
    el.report.replaceChildren();
    guard?.returnFocus();
  }

  function backToInbox() {
    closeReport();
    renderInbox();
    placePopover();
  }

  /** The open threads the pasted text names, on any page, and what it says of them. */
  function reported(report: Report) {
    const verdicts = readReport(report.textarea.value);
    const named = state.threads.filter((x) => verdicts.has(itemId(x)));
    const rank: Verdict[] = ["fixed", "unknown", "left"];
    const open = named
      .filter((x) => !x.resolvedAt)
      .map((thread) => {
        const verdict = verdicts.get(itemId(thread))!;
        const picked = report.picked.get(thread.id) ?? verdict === "fixed";
        return { thread, verdict, picked };
      })
      .sort((a, b) => rank.indexOf(a.verdict) - rank.indexOf(b.verdict));
    return {
      open,
      done: named.length - open.length,
      missing: verdicts.size - named.length,
    };
  }

  // Only what follows from the text is drawn again: the field keeps the text,
  // the focus and the selection when the page or the comments change.
  function renderReport() {
    const { report } = state;
    if (!report) return;
    const { open, done, missing } = reported(report);
    const text = report.textarea.value.trim();
    const notes = !text
      ? [t.reportHint]
      : [
          !open.length && !done && !missing ? t.reportNoIds : "",
          done ? t.reportDone(done) : "",
          missing ? t.reportMissing(missing) : "",
          missing && !open.length && !done ? t.reportWrongPlace : "",
        ].filter(Boolean);
    report.notes.replaceChildren(...notes.map((x) => h("p", null, x)));

    const focused = root?.activeElement?.getAttribute("data-id");
    const top = report.list.scrollTop;
    // Not a checkbox: guard.ts hands on a copy of each click, and a checkbox
    // changes on the copy and on the original.
    const rows = open.map(({ thread, verdict, picked }) =>
      h(
        "button",
        {
          class: "item check",
          type: "button",
          role: "checkbox",
          "aria-checked": String(picked),
          "data-id": thread.id,
          onclick: () => {
            report.picked.set(thread.id, !picked);
            renderReport();
          },
        },
        h("span", { class: "box", icon: "check" }),
        h("span", { class: "snippet" }, thread.comments[0]?.text ?? ""),
        h(
          "span",
          { class: "sub" },
          h(
            "span",
            { class: verdict === "fixed" ? "" : "warn" },
            t.verdicts[verdict],
          ),
          h("span", null, normPath(thread.path)),
          h("span", { class: "mono" }, itemId(thread)),
        ),
      ),
    );
    report.list.replaceChildren(...rows);
    report.list.scrollTop = top;
    rows
      .find((x) => focused && x.dataset.id === focused)
      ?.focus({ preventScroll: true });
    const count = open.filter((x) => x.picked).length;
    report.submit.textContent = t.reportResolve(count);
    report.submit.disabled = !count;
  }

  function resolveReported() {
    if (!state.report) return;
    const picked = reported(state.report).open.filter((x) => x.picked);
    if (!picked.length) return;
    for (const { thread } of picked) {
      thread.resolvedAt = Date.now();
      if (state.openId === thread.id) state.openId = null;
    }
    closeReport();
    commit();
    toast(t.reportResolved(picked.length));
  }

  function inboxItem(thread: ReviewThread) {
    const first = thread.comments[0];
    const replies = thread.comments.length - 1;
    const here = normPath(thread.path) === state.path;
    const target = targetOf(thread);
    const { source } = refresh(thread.anchor, target);
    const query = otherQuery(thread, target);
    return h(
      "button",
      {
        class: `item${thread.id === state.openId ? " current" : ""}`,
        type: "button",
        onclick: () => {
          if (window.matchMedia?.(NARROW).matches) toggleInbox();
          openThread(thread);
        },
      },
      h(
        "span",
        { class: `num${thread.resolvedAt ? " resolved" : ""}` },
        String(numberOf(thread)),
      ),
      h("span", { class: "snippet" }, first?.text ?? ""),
      h(
        "span",
        { class: "sub" },
        h("span", null, first ? ago(first.createdAt) : ""),
        replies > 0 ? h("span", null, t.replies(replies)) : null,
        source ? h("span", null, shortSource(source)) : null,
        query !== null
          ? h("span", { class: "query" }, query || t.noQuery)
          : null,
        here && !target && query === null
          ? h("span", { class: "warn" }, t.detached)
          : null,
        target?.fit === "unsure" && query === null
          ? h("span", { class: "warn" }, t.unsure)
          : null,
        h("span", { class: "mono" }, itemId(thread)),
      ),
    );
  }

  function elementUnder(x: number, y: number): Element {
    for (const node of document.elementsFromPoint(x, y)) {
      if (node === host) continue;
      return node === document.documentElement ? document.body : node;
    }
    return document.body;
  }

  function highlight(x: number, y: number) {
    const target = elementUnder(x, y);
    const rect = rectOf(target);
    const box = el.highlight;
    box.hidden = false;
    box.style.transform = `translate(${rect.left}px, ${rect.top}px)`;
    box.style.width = `${rect.width}px`;
    box.style.height = `${rect.height}px`;
    const source = findSource(target);
    const id = read(target, "id");
    const parts = [
      read(target, "localName") + (id ? `#${id}` : ""),
      `${Math.round(rect.width)}×${Math.round(rect.height)}`,
    ];
    if (source) parts.push(shortSource(source.loc));
    el.label.textContent = parts.join(" · ");
    el.label.classList.toggle("below", rect.top < 26);
  }

  function pick(e: MouseEvent) {
    if (!isByUser(e)) return;
    if (state.draft?.textarea?.value.trim()) {
      toast(t.draftInProgress);
      state.draft.textarea.focus();
      return;
    }
    const target = elementUnder(e.clientX, e.clientY);
    closePopover();
    state.draft = { anchor: describe(target, { x: e.clientX, y: e.clientY }) };
    el.highlight.hidden = true;
    renderPins();
    renderPopover();
  }

  function forwardWheel(e: WheelEvent) {
    for (
      let node: Element | null = elementUnder(e.clientX, e.clientY);
      node && node !== document.body && node !== document.documentElement;
      node = parentOf(node)
    ) {
      const style = getComputedStyle(node);
      const y =
        e.deltaY &&
        /auto|scroll/.test(style.overflowY) &&
        read(node, "scrollHeight") > read(node, "clientHeight");
      const x =
        e.deltaX &&
        /auto|scroll/.test(style.overflowX) &&
        read(node, "scrollWidth") > read(node, "clientWidth");
      if (x || y) {
        read(node, "scrollBy").call(node, e.deltaX, e.deltaY);
        e.preventDefault();
        return;
      }
    }
  }

  function escape() {
    if (state.draft || state.openId) {
      closePopover();
      return true;
    }
    if (state.mode === "comment") {
      setMode("idle");
      return true;
    }
    if (state.report) {
      backToInbox();
      return true;
    }
    if (state.inbox) {
      toggleInbox();
      return true;
    }
    return false;
  }

  const isEditable = (node: EventTarget | null) =>
    node instanceof Element &&
    node.closest(
      "input, textarea, select, [contenteditable]:not([contenteditable='false'])",
    ) !== null;

  const KEYS: Record<string, (() => void) | undefined> = {
    c: toggleMode,
    i: toggleInbox,
    h: togglePins,
    p: copyPrompt,
    j: () => stepThread(1),
    k: () => stepThread(-1),
  };

  function shortcut(e: KeyboardEvent) {
    if (
      !shortcuts ||
      e.metaKey ||
      e.ctrlKey ||
      e.altKey ||
      isEditable(e.target)
    )
      return false;
    const run = KEYS[e.key.toLowerCase()];
    if (!run) return false;
    e.preventDefault();
    run();
    return true;
  }

  function handleKey(e: KeyboardEvent) {
    if (composing(e)) return false;
    if (e.key !== "Escape") return shortcut(e);
    const used = escape();
    // Otherwise the browser also closes the dialog or popover this is over.
    if (used) e.preventDefault();
    return used;
  }

  function onKey(e: KeyboardEvent) {
    if (handleKey(e)) e.stopPropagation();
  }

  function checkPath() {
    const path = normPath(location.pathname);
    if (path === state.path) return;
    Object.assign(state, {
      path,
      openId: null,
      draft: null,
      editing: null,
      confirmDelete: false,
    });
    render();
    consumeFocus();
  }

  function render() {
    renderDock();
    renderPins();
    renderPopover();
    renderInbox();
    renderReport();
  }

  function listen<K extends keyof WindowEventMap>(
    target: Window,
    type: K,
    handler: (e: WindowEventMap[K]) => void,
    options?: boolean | AddEventListenerOptions,
  ): void;
  function listen<K extends keyof HTMLElementEventMap>(
    target: HTMLElement | ShadowRoot,
    type: K,
    handler: (e: HTMLElementEventMap[K]) => void,
    options?: boolean | AddEventListenerOptions,
  ): void;
  function listen(
    target: EventTarget,
    type: string,
    handler: EventListener,
    options?: boolean | AddEventListenerOptions,
  ) {
    target.addEventListener(type, handler, options);
    cleanups.push(() => target.removeEventListener(type, handler, options));
  }

  function mount() {
    if (mounted) return;
    mounted = true;
    host = document.createElement("mini-design-review");
    const hostStyle = {
      all: "initial",
      position: "fixed",
      top: "0",
      left: "0",
      width: "0",
      height: "0",
      "z-index": "2147483647",
    };
    for (const [name, value] of Object.entries(hostStyle))
      host.style.setProperty(name, value, "important");
    root = host.attachShadow({ mode: "open" });
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(CSS_TEXT);
      root.adoptedStyleSheets = [sheet];
    } catch {
      root.append(h("style", null, CSS_TEXT));
    }

    el.overlay = h("div", { class: "overlay", hidden: true });
    el.label = h("div", { class: "highlight-label" });
    el.highlight = h("div", { class: "highlight", hidden: true }, el.label);
    el.pins = h("div", { class: "pins" });
    el.popover = h("div");
    el.inbox = h("div");
    el.report = h("div");
    el.dock = h("div", { class: "dock" });
    el.toast = h("div", { class: "toast", role: "status", hidden: true });
    el.layer = h(
      "div",
      { class: "layer", "data-slot": readSlot() },
      el.overlay,
      el.highlight,
      el.pins,
      el.popover,
      el.inbox,
      el.report,
      el.dock,
      el.toast,
    );
    root.append(el.layer);
    // Before the listeners below, so that they do not hear of the UI's events.
    guard = guardEvents(host);
    place = keepInPlace(host);

    listen(el.overlay, "pointermove", (e) => highlight(e.clientX, e.clientY));
    listen(el.overlay, "pointerleave", () => (el.highlight.hidden = true));
    listen(el.overlay, "click", pick);
    listen(el.overlay, "wheel", forwardWheel, { passive: false });
    listen(el.dock, "pointerdown", startDrag);
    listen(
      el.dock,
      "click",
      (e) => {
        if (dragged) e.stopPropagation();
      },
      true,
    );
    listen(root, "keydown", handleKey);
    // A dialog's scroll lock would keep the lists in the UI from scrolling.
    listen(root, "wheel", (e) => e.stopPropagation(), { passive: true });
    listen(root, "touchmove", (e) => e.stopPropagation(), { passive: true });

    listen(window, "keydown", onKey, true);
    listen(
      window,
      "pointerdown",
      (e) => {
        if (state.mode === "idle" && state.openId) closePopover();
      },
      true,
    );
    // Opening a popover changes no attribute, but it is told here.
    const toggled = ({ target }: Event) => {
      if (!mounted || !(target instanceof Element)) return;
      place!.opened(target);
      scheduleLayout();
    };
    listen(window, "toggle", toggled, true);
    // "toggle" may come after the next click. This one comes at once, but just
    // before the popover opens.
    listen(
      window,
      "beforetoggle",
      (e) => queueMicrotask(() => toggled(e)),
      true,
    );
    listen(window, "scroll", scheduleLayout, { capture: true, passive: true });
    listen(window, "resize", scheduleLayout);
    listen(window, "popstate", scheduleLayout);
    for (const method of ["pushState", "replaceState"] as const) {
      const original = history[method];
      const patched = function (
        this: History,
        ...args: Parameters<History["pushState"]>
      ) {
        const result = original.apply(this, args);
        scheduleLayout();
        return result;
      };
      history[method] = patched;
      cleanups.push(() => {
        if (history[method] === patched) history[method] = original;
      });
    }
    // Mutations inside the UI's own shadow root are not reported here.
    const mutations = new MutationObserver((records) => {
      for (const { type, target } of records)
        if (type === "attributes" && target instanceof HTMLDialogElement)
          place!.opened(target);
      place!.settle();
      // Which element a pin is on does not depend on how things are shown.
      if (
        records.some((x) => !x.attributeName || x.attributeName === SOURCE_ATTR)
      )
        pageChanged();
      else scheduleLayout();
    });
    mutations.observe(document.documentElement, {
      childList: true,
      characterData: true,
      attributeFilter: [SOURCE_ATTR, "open", "hidden", "class", "style"],
      subtree: true,
    });
    cleanups.push(() => mutations.disconnect());
    if (typeof ResizeObserver === "function" && document.body) {
      const resizes = new ResizeObserver(scheduleLayout);
      resizes.observe(document.body);
      cleanups.push(() => resizes.disconnect());
    }
    cleanups.push(
      store.subscribe(() => {
        state.threads = store.load();
        const typing = [...el.popover.querySelectorAll("textarea")].some((x) =>
          x.value.trim(),
        );
        if (typing) {
          renderDock();
          renderPins();
          renderInbox();
          renderReport();
        } else render();
      }),
    );

    state.threads = store.load();
    render();
    consumeFocus();
  }

  function destroy() {
    if (!mounted) return;
    mounted = false;
    cancelAnimationFrame(frame);
    clearTimeout(toastTimer);
    drag?.abort();
    for (const cleanup of cleanups.splice(0)) cleanup();
    guard!.stop();
    host!.remove();
    host = root = guard = place = null;
  }

  return {
    mount,
    destroy,
    setMode,
    exportPrompt,
    threads: () => state.threads,
  };
}

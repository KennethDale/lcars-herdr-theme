// Based on Josef Kuepker's LCARS layout for Herdr (MIT): https://github.com/jkuepker/herdr-layouts/tree/main/lcars
// LCARS: the frame of the lcars layout. One mod draws every part; the layout says which with props().part:
// "top" (the upper elbow, arm and title), "side" (spaces and crew as LCARS buttons), "tabs" (the tab pills)
// and "bottom" (the lower elbow and the status arm). As a popup it is "machines" (where a new space goes).
// Right-clicks open Herdr's own menu mod, so rename, close, split and worktrees work as in its other layouts.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { spaces, agents, machines, run, props, setAgentOrder, window, openOverlay, closeOverlay, exec, home, settings } from "herdr";
import * as fs from "fs/promises";

const C = {
  black: "#000000", orange: "#ff9900", peach: "#ff9966", gold: "#ffcc66", tan: "#ffcc99", lilac: "#cc99cc",
  violet: "#9999ff", blue: "#99ccff", sky: "#5599ff", red: "#ff5544", gray: "#666688",
};
// one per space, in order: 20 distinct colours, so up to 20 spaces each get their own (after that they repeat).
// Kept clear of red (blocked), orange (the active space's swoop and title) and gray (no status).
const SPACE_COLORS = [
  C.tan, C.lilac, C.peach, C.blue, C.violet, "#66cc99", "#ff8899", "#ccee66", "#55cccc", "#ffe680", "#cc6699", "#cc8866",
  "#9977aa", "#7799cc", "#aa9966", "#88bbaa", "#99aa55", "#cc9988", "#bbccdd", "#ddaa44",
];
const STATUS = { working: C.blue, blocked: C.red, done: C.gold, idle: C.violet };
const WORD = { working: "WORKING", blocked: "NEEDS YOU", done: "DONE", idle: "STANDING BY" };
const SIDE = 210; // the sidebar's width, which the elbows match
const RADIUS = 10; // inner corners: the pane border, the swoop's inside bend and the top elbow's inside corner
const PAD = 10; // black between the swoop and the panes, and between the panes and the window edge
const ARM = 20; // the thickness of the horizontal arms
const SWOOP = 8; // thickness of the swoop that joins the active space to the tab bar
const TABS_H = 30; // the tab pills
const TOP_PAD = 0; // the work column's top padding, in the layout
// the pills sit midway between the swoop arm and the panes: (the row + the gap below it - pill height) / 2 above and below
const PILL_H = 20;
const PILL_PAD = (TABS_H + 10 - PILL_H) / 2;
const JOIN = 10; // how far the active tab drops to meet the pane's orange border (the tab block ends where the panes begin)
const LIFT = 4; // and how much higher than the other pills it stands
const FOOT = PILL_H / 2; // the concave curve on each side where it lands, the same radius as the pills' ends
const GAP = 4; // black between LCARS blocks

// a space's colour: red when something in it is blocked, otherwise its own from the palette. The active space's swoop wears it too.
const spaceColor = (s, i) => (s.status === "blocked" ? C.red : SPACE_COLORS[i % SPACE_COLORS.length]);
const swoopColor = () => { const l = spaces(); const i = l.findIndex((s) => s.active); return i < 0 ? C.orange : spaceColor(l[i], i); };

// the concave corner where the top arm turns down into the sidebar: concentric with the swoop's outer bend, GAP outside it.
// It straddles the top block and the sidebar block, so each draws its own part (the block edge clips the rest).
const CORNER = () => RADIUS + SWOOP + GAP;
const innerCorner = () => div().w(CORNER()).h(CORNER()).bg(C.orange).child(div().size_full().bg(C.black).rounded_tl(CORNER()));

// the elbow's label: the machine the active space is on, centred in the whole elbow, which is the top block plus the
// sidebar's first ELBOW_TAIL px. Both blocks draw it, each offset by where it starts, and each block edge clips its half.
const TOP_ORANGE = 160, TOP_LILAC = 70, TOP_BLUE = 46; // the top arm's sections; the swoop's arm lines up with them
const SIDE_W = 228; // the sidebar block's width, in the layout
const EDGE = 10; // the right edge block's width, in the layout
const TOP_H = 24; // the top block's height, in the layout
const ELBOW_TAIL = 18;
const machineLabel = (space) => div().absolute().left(0).w(SIDE).h(TOP_H + ELBOW_TAIL).flex().items_center().justify_center()
  .px(10).pb(2).text_color(C.black).text_size(20).font_weight(700).child(up(space?.machine ?? LOCAL));

const LOCAL = "local node"; // what this machine is called in the frame

// anything that needs you (spaces, tabs, agents, Shepherdr) throbs like a warning light: down to nearly dark and back, about once a second
const ALERT = { from: 0.15, to: 1, period: 1100, easing: "ease-in-out" };

const up = (s) => String(s ?? "").toUpperCase();
const two = (n) => String(n).padStart(2, "0");

function stardate(now) {
  // a made-up but steady stardate: year, then the day's fraction of the year
  const d = new Date(now);
  const start = Date.UTC(d.getUTCFullYear(), 0, 1);
  return `${d.getUTCFullYear() - 1920}${(((now - start) / 864e5) * 2.7397).toFixed(1).padStart(6, "0")}`;
}

// a block of LCARS colour with a black label set in its bottom-right corner
function slab(id, color, label, h, extra) {
  let el = div().id(id).w_full().h(h).flex_none().bg(color).flex().items_end().justify_end().px(10).pb(2)
    .text_color(C.black).text_size(15).font_weight(700).child(up(label));
  return extra ? extra(el) : el;
}

// Shepherdr (its web app runs on this computer; its port is in ~/.shepherdr/server.json): what waits on the human, read from
// GET /api/snapshot every POLL ms. null is "not running", never an error; nothing is drawn before the first answer.
const POLL = 12000;
const SHEP_ROWS = 3; // how many tasks the sidebar lists
async function shepherdr() {
  let port = 7787;
  try { port = JSON.parse(await fs.readFile(`${home()}/.shepherdr/server.json`, "utf8")).port || port; } catch {}
  const url = `http://127.0.0.1:${port}`;
  const res = await fetch(`${url}/api/snapshot`);
  if (!res.ok) return null;
  const snap = await res.json();
  const places = new Map((snap.places ?? []).map((p) => [p.id, p]));
  const tasks = (snap.tasks ?? []).filter((t) => places.has(t.place) && !t.archived);
  const asks = Object.keys(snap.asks ?? {}).filter((id) => places.has(id) && snap.asks[id]);
  const count = (...st) => tasks.filter((t) => st.includes(t.status)).length;
  // the rows that wait on the human, the coordinators' questions first, then tasks that need an answer, then ready to merge
  const rows = [
    ...asks.map((id) => ({ key: `ask-${id}`, label: `${places.get(id).home ? "home" : places.get(id).name} · ${places.get(id).machine}`, word: "ASKS YOU", color: C.red })),
    ...tasks.filter((t) => t.status === "need").map((t) => ({ key: t.id, label: `${t.id} · ${t.name}`, word: t.sub || "NEEDS YOU", color: C.red })),
    ...tasks.filter((t) => t.status === "ready").map((t) => ({ key: t.id, label: `${t.id} · ${t.name}`, word: "READY TO MERGE", color: C.gold })),
  ];
  // merging counts as working: Shepherdr is busy with it
  return { url, need: asks.length + count("need"), ready: count("ready"), working: count("work", "merging"), rows };
}
// Chirps for switching space or tab, watched by the sidebar instance. (Herdr itself plays the needs-you and
// finished sounds: settings.json "sounds".) Plays pi-config's sounds/ on this Mac, or a file of the same name in
// ~/.pi/agent/sounds (your own set). Silent when neither exists.
const play = async (name) => {
  for (const f of [`${home()}/.pi/agent/sounds/${name}.wav`, `${home()}/projects/pi-config/sounds/${name}.wav`]) {
    try { await fs.access(f); } catch { continue; }
    return exec("afplay", [f]).catch(() => {});
  }
};
let at; // { space, tab } last seen
function watchCues() {
  const now = spaces().find((s) => s.active);
  if (!now) return;
  const space = now.id;
  const tab = now.tabs?.find((t) => t.active)?.id;
  if (at && space !== at.space) play("space");
  else if (at && tab !== at.tab) play("tab");
  at = { space, tab };
}
const openUrl = (url) => exec(window()?.platform === "macos" ? "open" : "xdg-open", [url]).catch(() => {});

// Herdr's menu mod at the pointer: tab is "space", "tab", "pane" or "global"
const menu = (tab, target) => openOverlay({ mod: "menu", kind: "popup", width: 200, height: 260, props: { tab, target } });
// Herdr's new menu: a terminal, each installed agent, a new space, worktrees
const newMenu = () => openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 });
// a right-click handler that opens one menu; stopping the press keeps the bar behind from opening its own
const onRight = (open) => (_e, cx) => { cx.stop_propagation(); open(); };
const globalMenu = () => menu("global", {});
// where a new space goes, when there is more than this computer
function newSpace() {
  const away = machines().filter((m) => m.name);
  if (!away.length) return run("space.new", {});
  openOverlay({ mod: "lcars", kind: "popup", width: 230, height: 60 + 44 * (away.length + 1),
    frame: "none", props: { part: "machines" } });
}

export default class Lcars extends View {
  init(_props, cx) {
    this.now = Date.now();
    this.widths = new Map(); // tab id -> its pill's width, for dragging
    cx.timer.every(15000, (cx) => { this.now = Date.now(); cx.notify(); });
    // the sidebar and the status arm show Shepherdr; each polls on its own and redraws only when the answer changed
    this.shep = undefined; // undefined: not asked yet, null: not running
    const part = _props?.part ?? props()?.part;
    if (part === "side") cx.timer.every(300, () => { try { watchCues(); } catch {} });
    if (part === "side" || part === "bottom") {
      this.poll(cx);
      cx.timer.every(POLL, (cx) => this.poll(cx));
    }
  }

  poll(cx) {
    if (this.polling && Date.now() - this.polling < 60000) return; // an earlier ask is still out
    this.polling = Date.now();
    cx.spawn(async (cx) => {
      let next = null;
      try { next = await shepherdr(); } catch {}
      this.polling = 0;
      if (JSON.stringify(next) !== JSON.stringify(this.shep)) { this.shep = next; cx.notify(); }
    });
  }

  render() {
    const part = props()?.part;
    if (part === "top") return this.top();
    if (part === "side") { try { watchCues(); } catch {} return this.side(); } // a switch redraws: chirp at once
    if (part === "tabs") return this.tabs();
    if (part === "bottom") return this.bottom();
    if (part === "edge") return div().id("edge").size_full().relative().bg(C.black)
      .child(div().absolute().left(0).right(0).top(TOP_PAD).h(SWOOP).bg(C.blue).rounded_tr(SWOOP / 2).rounded_br(SWOOP / 2));
    if (part === "machines") return this.machines();
    return div().child(`lcars: unknown part ${part}`);
  }

  machines() {
    const close = () => closeOverlay(props()?.overlay);
    const all = [{ name: null, layout: "ready" }, ...machines().filter((m) => m.name)];
    const row = (m, i) => {
      const ready = m.layout === "ready";
      return slab(`new-space-${m.name ?? "local"}`, ready ? SPACE_COLORS[i % SPACE_COLORS.length] : C.gray,
        `${m.name ?? LOCAL}${ready ? "" : " · " + m.layout}`, 40, (el) => el
          .when(ready, (el) => el.cursor_pointer().hover((st) => st.opacity(0.85))
            .on_click(() => { close(); run("space.new", m.name ? { machine: m.name } : {}); })));
    };
    return v_flex().size_full().bg(C.black).rounded(14).p(6).gap(GAP)
      .child(slab("new-space-title", C.orange, "new space on", 30, (el) => el.rounded_tl(12).rounded_tr(12)))
      .children(all.map(row));
  }

  top() {
    const space = spaces().find((s) => s.active);
    const elbow = div().w(SIDE).h_full().flex_none().relative().bg(C.orange).rounded_tl(28)
      .child(machineLabel(space).top(0));
    const arm = h_flex().w_full().h(ARM).flex_none().gap(GAP)
      .child(div().w(TOP_ORANGE).h_full().bg(C.orange))
      .child(div().w(TOP_LILAC).h_full().bg(C.lilac))
      .child(div().flex_1().h_full().bg(C.tan))
      .child(div().w(TOP_BLUE).h_full().bg(C.blue).rounded_tr(10).rounded_br(10));
    return h_flex().id("top").size_full().bg(C.black).on_mouse_down("right", onRight(globalMenu))
      .child(elbow)
      .child(v_flex().flex_1().h_full().child(arm)
        // the concave inner corner under the arm: black with a rounded top-left corner, over the elbow's orange
        .child(div().w_full().flex_1().relative().bg(C.black).child(innerCorner().absolute().left(0).top(0))));
  }

  side() {
    const list = spaces();
    const crew = agents();
    const space = (s, i) => {
      const color = spaceColor(s, i);
      return h_flex().id(`space-${s.id}`).relative().ml(s.active ? 0 : 12).h(26).flex_none().bg(color).items_center().justify_between().px(10)
        .text_color(C.black).font_weight(700).cursor_pointer()
        .hover((st) => st.opacity(0.85))
        .when(s.status === "blocked", (el) => el.loop("opacity", ALERT))
        .on_click(() => run("space.select", { id: s.id }))
        .on_mouse_down("right", onRight(() => menu("space", { id: s.id })))
        .child(div().text_size(12).child(two(s.index)))
        .child(div().text_size(15).truncate().child(up(s.name)))
        // the swoop's join: part of the row, so it lines up however the layout rounds row heights to pixels. It stops halfway
        // into the strip, so rounding can't push its end out past the strip's right edge
        .when(s.active, (el) => el.child(div().absolute().left(SIDE - GAP).top(0).w(2 * GAP + SWOOP / 2).h_full().bg(color)));
    };
    // spaces grouped by the computer they live on: this one first, then each remote in the order it first appears
    const hosts = [...new Set(list.map((s) => s.machine ?? null))].sort((x, y) => (x === null ? -1 : y === null ? 1 : 0));
    const spaceRows = hosts.flatMap((host) => {
      const mine = list.map((s, i) => [s, i]).filter(([s]) => (s.machine ?? null) === host);
      return [
        div().id(`host-${host ?? "local"}`).w_full().h(18).flex_none().mt(6).bg(C.orange).flex().items_end().justify_end().px(10)
          .text_color(C.black).text_size(12).font_weight(700).child(`${up(host ?? LOCAL)} ${two(mine.length)}`),
        ...mine.map(([s, i]) => space(s, i)),
      ];
    });
    // one line per agent; agents are grouped under a header per status, so the status is not repeated on every row
    const multi = list.length > 1;
    // an agent's bar wears its space's colour, the same one the space's button shows
    const colorOf = new Map(list.map((s, i) => [s.id, spaceColor(s, i)]));
    const member = (a) => h_flex().id(`agent-${a.address}`).w_full().h(24).flex_none().gap(6).items_center()
      .cursor_pointer().hover((st) => st.opacity(0.85))
      .on_click(() => run("agent.focus", { terminal: a.address }))
      .on_mouse_down("right", onRight(() => menu("pane", { pane: a.pane, terminal: a.address })))
      .child(div().w(10).h_full().bg(colorOf.get(a.space) ?? STATUS[a.status] ?? C.gray).rounded_l(12)
        .when(a.status === "blocked", (el) => el.loop("opacity", ALERT)))
      .child(div().flex_1().min_w(0).text_size(13).font_weight(700).text_color(a.focused ? C.orange : C.tan).truncate()
        .child(up(`${a.program?.name ?? a.app ?? "agent"} · ${multi ? a.space_name + " · " : ""}${a.tab_index}`)));
    const SECTIONS = [["blocked", "needs you"], ["working", "working"], ["done", "finished"], ["idle", "standing by"]];
    const groups = SECTIONS.map(([st, label]) => [st, label, crew.filter((a) => a.status === st)]);
    const known = SECTIONS.map(([st]) => st);
    const other = crew.filter((a) => !known.includes(a.status));
    if (other.length) groups.push(["unknown", "other", other]);
    setAgentOrder(groups.flatMap(([, , m]) => m.map((a) => a.address)));
    const crewRows = groups.filter(([, , m]) => m.length).flatMap(([st, label, m]) => [
      div().id(`crew-${st}`).w_full().h(18).flex_none().bg(STATUS[st] ?? C.gray).flex().items_end().justify_end().px(10)
        .text_color(C.black).text_size(12).font_weight(700).child(`${up(label)} ${two(m.length)}`),
      ...m.map(member),
    ]);
    // the swoop: from the active space up the gap beside the panes, turning right under the tabs. The join to the active row is
    // drawn by the row itself; the strip is one piece from the elbow down to the bottom of the sidebar, so no row heights are
    // computed here (the layout rounds them to device pixels, which made a computed position drift).
    const barTop = TOP_PAD; // the swoop runs along the top of the tab block, above the pills
    const sc = swoopColor();
    const swoop = !list.some((s) => s.active) ? [] : [
      // an elbow of two concentric arcs: outer RADIUS + SWOOP, inner RADIUS (the same curve as the pane border)
      div().id("swoop-elbow").absolute().left(SIDE + GAP).top(barTop).w(RADIUS + SWOOP).h(RADIUS + SWOOP).bg(sc).rounded_tl(RADIUS + SWOOP),
      div().id("swoop-inner").absolute().left(SIDE + GAP + SWOOP).top(barTop + SWOOP).w(RADIUS).h(RADIUS).bg(C.black).rounded_tl(RADIUS),
      // and on down the gap to the bottom of the sidebar, ending in a rounded tip
      div().id("swoop-down").absolute().left(SIDE + GAP).top(barTop + RADIUS + SWOOP).bottom(GAP).w(SWOOP).bg(sc).rounded_bl(SWOOP / 2).rounded_br(SWOOP / 2),
    ];
    const col = v_flex().id("side-col").w(SIDE).h_full().flex_none().bg(C.black).gap(GAP)
      .child(div().w_full().h(ELBOW_TAIL).flex_none().bg(C.orange)) // carries the top elbow down
      .child(slab("spaces-label", C.orange, `spaces ${two(list.length)}`, 26))
      .child(v_flex().id("spaces").w(SIDE + SWOOP + 2 * GAP).flex_none().flex_initial().min_h(60).gap(2).pr(SWOOP + 3 * GAP).overflow_y_scroll().children(spaceRows))
      .child(div().w_full().flex_1().min_h(10).bg(C.black)) // pushes the agents to the bottom, running into the elbow
      .child(h_flex().id("space-new").w_full().h(20).flex_none().bg(C.gray).items_center().px(10)
        .text_color(C.black).text_size(12).font_weight(700).cursor_pointer()
        .hover((st) => st.bg(C.violet)).on_click(() => newSpace()).on_mouse_down("right", onRight(newSpace))
        .child("+ NEW SPACE"))
      .child(slab("crew-label", C.orange, `agents ${two(crew.length)}`, 26))
      .child(v_flex().id("crew").w_full().flex_initial().min_h(80).gap(2).pr(4).overflow_y_scroll().children(crewRows))
      .children(this.shepherdr())
      ;
    return div().id("side").size_full().relative().bg(C.black).on_mouse_down("right", onRight(globalMenu)).child(col)
      .child(innerCorner().absolute().left(SIDE).top(-GAP))
      .child(machineLabel(spaces().find((s) => s.active)).top(-TOP_H))
      .children(swoop);
  }

  // Shepherdr's blocks for the sidebar: a label slab, three counts, and the first few things waiting on the human.
  // Clicking any of it opens Shepherdr's web app. Not running: one quiet grey slab; not asked yet: nothing.
  shepherdr() {
    const s = this.shep;
    if (s === undefined) return [];
    if (s === null) return [slab("shepherdr-label", C.gray, "shepherdr offline", 26)];
    const open = () => openUrl(s.url);
    const press = (el) => el.cursor_pointer().hover((st) => st.opacity(0.85)).on_click(open);
    const count = (id, n, word, color) => v_flex().id(id).flex_1().h(46).bg(n ? color : C.gray).justify_end()
      .px(8).pb(2).text_color(C.black).font_weight(700)
      .when(id === "shepherdr-need" && n > 0, (el) => el.loop("opacity", ALERT))
      .child(div().text_size(20).child(two(n)))
      .child(div().text_size(10).child(word));
    const row = (r) => h_flex().id(`shepherdr-${r.key}`).w_full().h(36).flex_none().gap(6).items_center()
      .cursor_pointer().hover((st) => st.opacity(0.85)).on_click(open)
      .child(div().w(14).h_full().bg(r.color).rounded_l(15)
        .when(r.color === C.red, (el) => el.loop("opacity", ALERT)))
      .child(v_flex().flex_1().min_w(0)
        .child(div().text_size(12).font_weight(700).text_color(C.tan).truncate().child(up(r.label)))
        .child(div().text_size(10).text_color(r.color).truncate().child(up(r.word))));
    const more = s.rows.length - SHEP_ROWS;
    return [
      slab("shepherdr-label", s.need ? C.red : C.gold, "shepherdr", 26, (el) => press(el)
        .when(s.need > 0, (el) => el.loop("opacity", ALERT))),
      h_flex().id("shepherdr-counts").w_full().flex_none().gap(GAP)
        .child(count("shepherdr-need", s.need, "NEED YOU", C.red))
        .child(count("shepherdr-ready", s.ready, "READY", C.gold))
        .child(count("shepherdr-working", s.working, "WORKING", C.blue)),
      v_flex().id("shepherdr-rows").w_full().flex_none().gap(2).pr(4).children(s.rows.slice(0, SHEP_ROWS).map(row))
        .when(more > 0, (el) => el.child(div().id("shepherdr-more").pl(20).text_size(10).font_weight(700)
          .text_color(C.gray).cursor_pointer().on_click(open).child(`+ ${two(more)} MORE`))),
    ];
  }

  tabs() {
    const space = spaces().find((s) => s.active);
    // the curve at the active tab's foot: orange with a black quarter disc bitten out of its outer top corner. Herdr caps a
    // radius at half the box, so the disc is drawn twice the foot's size and clipped to the quarter that shows.
    const foot = (side) => div().absolute().bottom(0).w(FOOT).h(FOOT).overflow_hidden().bg(C.orange)[side === "left" ? "left" : "right"](-FOOT)
      .child(div().absolute().bottom(0).w(2 * FOOT).h(2 * FOOT)[side === "left" ? "right" : "left"](0).bg(C.black).rounded(FOOT));
    // Dragging a tab: it follows the pointer, the tabs it passes slide over, and letting go moves it there (tab.move).
    // After the drop the picture holds until Herdr's own order has changed, so nothing jumps back in between.
    const shown = (space?.tabs ?? []).filter((t) => !t.settled);
    const order = shown.map((t) => t.id).join();
    if (this.drag && this.drag.order !== order) this.drag = null;
    const d = this.drag?.moving ? this.drag : null;
    const width = (i) => (this.widths.get(shown[i].id) ?? 0) + GAP + 2;
    const place = (i) => { let x = 0; for (let j = 0; j < i; j++) x += width(j); return x; };
    const shift = (i) => (i > d.from && i <= d.to ? -width(d.from) : i < d.from && i >= d.to ? width(d.from) : 0);
    const dragTo = (e, cx) => {
      const g = this.drag;
      if (!g || g.dropped) return;
      if (e.pressed_button !== "left") { this.drag = null; cx.notify(); return; } // released outside the window
      const dx = (e.position.x - g.x) / settings().zoom;
      if (!g.moving && Math.abs(dx) < 5) return;
      const from = shown.findIndex((t) => t.id === g.id);
      const start = place(from), end = place(shown.length);
      const left = Math.max(-start, Math.min(end - width(from) - start, dx));
      let to = from;
      // past the middle of a neighbour takes its place
      for (let j = from + 1; j < shown.length; j++) if (start + left + width(from) > place(j) + width(j) / 2) to = j;
      for (let j = from - 1; j >= 0; j--) if (start + left < place(j) + width(j) / 2) to = j;
      Object.assign(g, { moving: true, from, to, left });
      cx.notify();
    };
    const drop = (cx) => {
      const g = this.drag;
      if (!g || g.dropped) return;
      if (!g.moving) { this.drag = null; return; }
      this.droppedAt = Date.now();
      if (g.to === g.from) { this.drag = null; cx.notify(); return; }
      g.dropped = true;
      g.left = g.to > g.from ? place(g.to + 1) - width(g.from) - place(g.from) : place(g.to) - place(g.from);
      run("tab.move", { id: g.id, index: space.tabs.findIndex((t) => t.id === shown[g.to].id) + 1 });
      play("move");
      cx.notify();
      cx.timer.after(800, (cx) => { if (this.drag === g) { this.drag = null; cx.notify(); } }); // the move was refused
    };
    const pill = (t, i) => {
      const color = t.active ? C.orange : STATUS[t.status] ?? C.tan;
      // the active tab is a folder tab: round on top, running down into the pane border below it
      const shape = (el) => (t.active
        ? el.relative().h(LIFT + PILL_H + JOIN).mt(-LIFT).pb(JOIN + 2 - LIFT).rounded_tl(PILL_H / 2).rounded_tr(PILL_H / 2).child(foot("left")).child(foot("right"))
        : el.h(PILL_H).pb(2).rounded(15));
      return shape(h_flex().id(`tab-${t.id}`).flex_none().px(16).bg(color).items_center())
        .text_color(C.black).text_size(14).font_weight(700).cursor_pointer()
        .hover((st) => st.opacity(0.85))
        .when(t.status === "blocked", (el) => el.loop("opacity", ALERT))
        .on_click(() => { if (!this.drag?.moving && Date.now() - (this.droppedAt ?? 0) > 300) run("tab.select", { id: t.id }); })
        .on_mouse_down("left", (e) => { this.drag = { id: t.id, x: e.position.x, dx: 0, order }; })
        .on_size_change((size) => { this.widths.set(t.id, size.width / settings().zoom); })
        .when(Boolean(d), (el) => el.relative().left(t.id === d.id ? d.left : shift(i)))
        .when(Boolean(d) && t.id !== d.id, (el) => el.transition("left", { duration: 140, easing: "ease-out" }))
        .on_mouse_down("right", onRight(() => menu("tab", { id: t.id, space: space.id })))
        .child(`${two(t.index)} ${up(t.name)}`);
    };
    // pl: the first tab's foot has to land past the pane border's rounded corner, on its straight part
    const row = h_flex().id("tab-bar").flex_1().min_w(0).h_full().pl(RADIUS + FOOT).pt(PILL_PAD).gap(GAP + 2).items_start().overflow_x_scrollbar()
      .on_mouse_down("right", onRight(globalMenu))
      .on_window_mouse_move(dragTo).on_window_mouse_up("left", (_e, cx) => drop(cx))
      .children(shown.map(pill))
      .child(h_flex().id("tab-new").h(PILL_H).flex_none().px(14).pb(8).rounded(15).bg(C.gray).items_center()
        .text_color(C.black).text_size(22).font_weight(700).cursor_pointer().hover((st) => st.bg(C.violet))
        .on_click(() => newMenu()).on_mouse_down("right", onRight(newMenu)).child("+"));
    // the swoop's arm runs under the tabs and out past the right padding to the window edge
    const title = h_flex().id("tab-title").flex_none().h(PILL_H).mt(PILL_PAD).items_center().gap(12).pr(PAD).pl(PAD)
      .child(div().text_color(C.gold).text_size(12).line_height(`${PILL_H}px`).font_weight(700).child(`STARDATE ${stardate(this.now)}`))
      .child(div().text_color(C.orange).text_size(24).line_height(`${PILL_H}px`).mb(6).font_weight(700).child(up(space?.name ?? "HERDR")));
    return v_flex().id("tab-swoop").size_full().relative().pt(SWOOP).child(h_flex().w_full().flex_1().min_h(0).child(row).child(title))
      .child(this.swoopArm());
  }

  // the swoop's arm across the tab block, broken like the top arm: a lilac section under the top arm's lilac one and a blue
  // end under its blue one. The tab block starts SIDE_W in; the top arm starts at SIDE with a TOP_ORANGE-wide first section.
  // The last EDGE px of the blue end are drawn by the edge block.
  swoopArm() {
    const sc = swoopColor();
    return h_flex().id("swoop-arm").absolute().left(0).right(0).top(0).h(SWOOP).gap(GAP)
      .child(div().w(SIDE + TOP_ORANGE + GAP - SIDE_W - GAP).h_full().flex_none().bg(sc))
      .child(div().w(TOP_LILAC).h_full().flex_none().bg(C.lilac))
      .child(div().flex_1().h_full().bg(sc))
      .child(div().w(TOP_BLUE - EDGE).h_full().flex_none().bg(C.blue));
  }

  bottom() {
    const crew = agents();
    const count = (s) => crew.filter((a) => a.status === s).length;
    const away = machines().filter((m) => m.name).length;
    const clock = new Date(this.now).toTimeString().slice(0, 5);
    const elbow = div().id("menu").w(SIDE).h_full().flex_none().bg(C.gray).rounded_bl(40)
      .flex().items_start().justify_end().px(10).pt(4).text_color(C.black).text_size(13).font_weight(700)
      .cursor_pointer().hover((st) => st.bg(C.violet)).on_click(() => menu("global", {}))
      .child(h_flex().gap(10).items_center()
        // the gear opens Herdr's settings; stopping its press keeps the elbow's MENU from opening too
        .child(div().id("settings").cursor_pointer().hover((st) => st.opacity(0.6))
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_mouse_down("right", (_e, cx) => cx.stop_propagation())
          .on_click(() => run("app.settings"))
          .child(svg("mods/lcars/gear.svg").size(16).text_color(C.black)))
        .child("MENU"));
    const status = div().w_full().flex_1().bg(C.gray).child(
      h_flex().size_full().bg(C.black).rounded_bl(22).items_center().gap(18).pl(18).text_size(12).font_weight(700)
        .child(div().text_color(C.blue).child(`${two(count("working"))} WORKING`))
        .child(div().text_color(count("blocked") ? C.red : C.gray).child(`${two(count("blocked"))} NEED YOU`))
        .child(div().text_color(count("idle") ? C.violet : C.gray).child(`${two(count("idle"))} STANDING BY`))
        .child(div().text_color(C.gold).child(`${two(count("done"))} DONE`))
        .child(div().text_color(C.lilac).child(`${two(away + 1)} MACHINES`))
        // Shepherdr: what waits on the human (needs an answer, or is ready to merge); click opens it. Quiet when it is not running
        .when(!!this.shep, (el) => el.child(div().id("shepherdr-status").cursor_pointer().on_click(() => openUrl(this.shep.url))
          .text_color(this.shep.need ? C.red : this.shep.ready ? C.gold : C.gray)
          .child(`${two(this.shep.need + this.shep.ready)} SHEPHERDR`)))
        .child(div().flex_1())
        .child(div().id("palette").text_color(C.tan).cursor_pointer().on_click(() => run("app.palette"))
          .child(`${window()?.platform === "macos" ? "⌘" : "CTRL"} SHIFT P · ${clock}`)));
    const arm = h_flex().w_full().h(16).flex_none().gap(GAP)
      .child(div().w(120).h_full().bg(C.gray))
      .child(div().flex_1().h_full().bg(C.sky))
      .child(div().w(90).h_full().bg(C.peach))
      .child(div().w(46).h_full().bg(C.orange).rounded_tr(8).rounded_br(8));
    return h_flex().id("bottom").size_full().bg(C.black).on_mouse_down("right", onRight(globalMenu))
      .child(elbow)
      .child(v_flex().flex_1().h_full().child(status).child(arm));
  }
}

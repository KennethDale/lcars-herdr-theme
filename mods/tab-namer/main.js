// tab-namer: gives tabs names from what runs in them, with tab.rename.
//   a tab with an agent     -> the agent ("pi", "claude")
//   a tab with a terminal   -> its program and the last command ("zsh · npm run dev")
//   a tab you named         -> your name, then the agent ("fix login · pi")
// The last command comes from the terminal's title, which the shell hook in ~/.zshrc / ~/.bashrc sets.
// It draws nothing: the layout gives it a zero-size block so it keeps running.
import { View, div } from "gpui-kit";
import { spaces, panes, run } from "herdr";

const TICK = 2000; // ms between looks
const MAX_CMD = 28; // longest command shown, in characters
const SHELLS = new Set(["zsh", "bash", "sh", "fish", "dash", "ksh", "nu", "pwsh", "powershell"]);
const KEY = "tab-namer.v2"; // localStorage: { auto: {tab: the last few names we set, newest last}, base: {tab: your own name} }

const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) ?? { auto: {}, base: {} }; } catch { return { auto: {}, base: {} }; } };
const save = (s) => localStorage.setItem(KEY, JSON.stringify(s));

// the short name of an agent: what it reports ("pi", "claude-code" -> "claude"), else the program table's key
function agentName(p) {
  const key = p.program?.key;
  if (key && key !== "agent" && key !== "program" && key !== "shell") return key;
  if (p.app) return p.app.replace(/-code$/, "");
  return (p.program?.name ?? "agent").toLowerCase();
}

// a title that is only the shell's idea of where it is (user@host:dir, a path, the program's own name) says nothing
function commandFrom(p, prog) {
  const t = (p.title ?? "").trim();
  if (!t || t === prog || t === p.terminal || /^([\w.-]+\/)?t\d+$/.test(t) || /^[\w.-]+@[\w.-]+[: ]/.test(t) || t.startsWith("/") || t.startsWith("~")) return null;
  return t.length > MAX_CMD ? t.slice(0, MAX_CMD - 1) + "…" : t;
}

function terminalLabel(p) {
  const prog = (p.program?.name ?? "").split("/").pop().toLowerCase() || "shell";
  const cmd = commandFrom(p, prog);
  if (!cmd) return prog;
  if (!SHELLS.has(prog) && cmd.split(/\s/)[0].endsWith(prog)) return cmd; // "nvim notes.md", not "nvim · nvim notes.md"
  return `${prog} · ${cmd}`;
}

export default class TabNamer extends View {
  init(_props, cx) {
    this.tick();
    cx.timer.every(TICK, () => this.tick());
  }

  tick() {
    const all = panes();
    const state = load();
    let changed = false;
    for (const space of spaces()) {
      for (const tab of space.tabs) {
        const mine = all.filter((p) => p.tab === tab.id && p.terminal);
        if (!mine.length) continue;
        const agent = mine.find((p) => p.status);
        // someone else named it (or renamed it since we did): that is their name, which we keep in front
        // (a rename of ours can still be on its way, so any of our last few names counts as ours)
        const ours = Array.isArray(state.auto[tab.id]) ? state.auto[tab.id] : [];
        if (tab.named && !ours.includes(tab.name) && state.base[tab.id] !== tab.name) { state.base[tab.id] = tab.name; changed = true; }
        if (!tab.named && state.base[tab.id]) { delete state.base[tab.id]; changed = true; } // reset to its number: back to automatic
        const base = state.base[tab.id];
        const auto = agent ? agentName(agent) : terminalLabel(mine.find((p) => p.focused) ?? mine[0]);
        const name = base ? (agent && base !== auto ? `${base} · ${auto}` : base) : auto;
        if (name && name !== tab.name && ours[ours.length - 1] !== name) {
          state.auto[tab.id] = [...ours.filter((n) => n !== name), name].slice(-5);
          changed = true;
          run("tab.rename", { id: tab.id, name });
        }
      }
    }
    // forget tabs that are gone
    const live = new Set(spaces().flatMap((s) => s.tabs.map((t) => t.id)));
    for (const m of [state.auto, state.base]) for (const id of Object.keys(m)) if (!live.has(id)) { delete m[id]; changed = true; }
    if (changed) save(state);
  }

  render() {
    return div().id("tab-namer").w(0).h(0);
  }
}

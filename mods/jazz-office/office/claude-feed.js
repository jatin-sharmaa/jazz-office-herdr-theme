// The agent strip's feed: the focused Claude agent's status-line figures.
import { demoOn, agents, panes } from "../core/source.js";
import { readTextFile, checking, focused, appHome, shared, run, hc, setShared, layoutOptions, exec } from "herdr";
import { deliverCompact } from "../agents/send.js";
import { TRANSCRIPT_SCRIPT, parseTranscriptRead, feedFromTranscript } from "../agents/transcript.js";

// How often the transcript is read again for the same agent (ms), and how far
// behind its transcript a status file may be before it counts as not written
// any more (s): the project's own status line took over.
const TRANSCRIPT_EVERY = 10000;
const STATUS_STALE = 300;

// The agent's Claude Code task list, as "done of total" and the task in hand.
// Tasks are numbered files 1..N in tasks_dir, N in .highwatermark; deleted
// ones are gone or marked deleted. Null when the agent has no list.
async function readTasks(dir) {
  if (typeof dir !== "string" || !dir.startsWith("/") || dir.includes("..")) return null;
  let top = 0;
  try { top = parseInt(await readTextFile(`${dir}/.highwatermark`), 10) || 0; } catch { top = 0; }
  if (top <= 0) return null;
  const ids = Array.from({ length: Math.min(top, 60) }, (_, i) => i + 1);
  const read = await Promise.all(ids.map(async (id) => {
    try { const t = await readTextFile(`${dir}/${id}.json`); return t ? JSON.parse(t) : null; } catch { return null; }
  }));
  const list = read.filter((t) => t && typeof t === "object" && t.status !== "deleted");
  if (!list.length) return null;
  const now = list.find((t) => t.status === "in_progress");
  return {
    total: list.length,
    done: list.filter((t) => t.status === "completed").length,
    current: now ? String(now.activeForm || now.subject || "") : null,
  };
}

export class ClaudeFeed {
  // The Claude sub-banner, always shown under the header: the focused
  // terminal when it runs Claude Code, else the last Claude agent that was
  // focused (marked so), else any running one; with none, an empty state.
  // Data is claude-status/<terminal>.json, written by the status line.
  watchClaude(cx) {
    if (checking() || demoOn()) return;
    const isClaude = (a) => !!a && (a.app === "claude-code" || a.program?.key === "claude");
    const list = agents();
    let focusedAddress = null;
    try { focusedAddress = focused()?.terminal || null; } catch { focusedAddress = null; }
    const here = focusedAddress ? list.find((a) => a.address === focusedAddress) : null;
    let address = null;
    if (isClaude(here)) {
      address = focusedAddress;
    } else {
      const last = this.claudeAddr ? list.find((a) => a.address === this.claudeAddr) : null;
      address = isClaude(last) ? last.address : list.find(isClaude)?.address || null;
    }
    this.claudeAddr = address;
    if (!address || /[^A-Za-z0-9_-]/.test(address)) return this.setClaude({ empty: true });
    const agent = list.find((a) => a.address === address);
    const live = address === focusedAddress;
    // The turn: from the message going in (working) to the answer (done or
    // idle). Asking for permission is still mid-turn. Kept per agent, so a
    // finished turn still shows its time when you come back to it.
    if (!this.turns) this.turns = {};
    const inTurn = agent?.status === "working" || agent?.status === "blocked";
    let turn = this.turns[address];
    if (inTurn && (!turn || turn.end)) {
      // First sight of an agent already mid-turn: the status clock is the best start.
      const since = !turn ? this.peopleNow().find((p) => p.address === address)?.since : null;
      turn = this.turns[address] = { start: Number.isFinite(since) ? since : Date.now(), end: null };
    } else if (!inTurn && turn && !turn.end) {
      turn.end = Date.now();
    }
    if (this.claudeReading) return;
    this.claudeReading = true;
    // Each read has a number: one the refresh button replaced lands nowhere,
    // and a read that throws can't leave the strip stuck "reading".
    const readId = (this.claudeReadId || 0) + 1;
    this.claudeReadId = readId;
    cx.spawn(async (cx2) => {
     try {
      let data = null;
      try {
        const text = await readTextFile(`${appHome()}/claude-status/${address}.json`);
        data = text ? JSON.parse(text) : null;
      } catch {
        data = null;
      }
      // No status file, or one the status line stopped writing (the project
      // has its own): the figures from the session's transcript instead.
      data = await this.transcriptFallback(address, data);
      // The task list changes only as the session does, and the status line
      // writes on every change: re-read it when that file's `updated` moves.
      let tasks = null;
      if (data) {
        const key = `${data.tasks_dir}@${data.updated}`;
        if (this.tasksRead && this.tasksRead.key === key) tasks = this.tasksRead.tasks;
        else {
          tasks = await readTasks(data.tasks_dir);
          this.tasksRead = { key, tasks };
        }
      }
      if (readId !== this.claudeReadId) return;
      const person = this.peopleNow().find((p) => p.address === address);
      const who = {
        address,
        focused: live,
        name: person?.name || address,
        status: agent?.status || null,
        reports: person?.reports?.length || 0,
        parentName: person?.parentName || null,
        turnStart: turn ? turn.start : null,
        turnEnd: turn ? turn.end : null,
        tasks,
      };
      // No file yet: wait for the first reply. A reply has finished and still
      // none: the figures are not coming (the project has its own status
      // line, or ours is not set up).
      const missing = turn && turn.end ? { nofeed: true } : { waiting: true };
      this.setClaude(data && typeof data === "object" ? { ...data, ...who } : { ...who, ...missing });
      cx2.notify();
     } catch {
      /* the next tick reads again */
     } finally {
      if (readId === this.claudeReadId) this.claudeReading = false;
     }
    });
  }

  // The strip's figures from the transcript when the status-line file is
  // missing or stale (agents/transcript.js). Read at most every
  // TRANSCRIPT_EVERY per agent; the refresh button reads at once.
  async transcriptFallback(address, data) {
    const memo = this.transcriptMemo && this.transcriptMemo.address === address ? this.transcriptMemo : null;
    let feed = memo ? memo.feed : null;
    if (!memo || this.claudeForce || Date.now() - memo.at > TRANSCRIPT_EVERY) {
      this.claudeForce = false;
      const cwd = panes().find((p) => p && p.terminal === address)?.cwd || "";
      let read = {};
      try {
        const res = await exec("/bin/sh", ["-c", TRANSCRIPT_SCRIPT, "sh", `${appHome()}/claude-status`, address, cwd], { timeout: 4000 });
        read = parseTranscriptRead(res?.stdout);
      } catch { read = {}; }
      // Without the office hook's note the newest transcript in the folder is
      // a guess: with another Claude agent in the same folder it could be
      // theirs, so show nothing rather than someone else's figures.
      const ambiguous = read.via === "newest" && cwd
        && agents().some((a) => a.address !== address && (a.app === "claude-code" || a.program?.key === "claude")
          && panes().find((p) => p && p.terminal === a.address)?.cwd === cwd);
      feed = ambiguous ? null : feedFromTranscript(read, this.statusFiles || []);
      this.transcriptMemo = { address, at: Date.now(), feed };
    }
    if (!feed) return data;
    const fresh = data && typeof data === "object" && Number(data.updated) >= feed.updated - STATUS_STALE;
    return fresh ? data : feed;
  }

  // The banner's refresh button: re-pick the agent and re-read its feed now,
  // even if a read is still pending. The icon lights up for a second.
  refreshClaude(cx) {
    this.claudeReading = false;
    this.claudeLast = null;
    this.claudeForce = true;
    this.claudeRefreshing = Date.now();
    this.watchClaude(cx);
    cx.notify();
    cx.timer.after(1000, (cx2) => { this.claudeRefreshing = 0; cx2.notify(); });
  }

  // Jump to the agent the banner shows.
  focusClaude() {
    const d = shared("office.claude");
    if (d && d.address && !demoOn()) run("agent.focus", { terminal: d.address });
  }

  // The banner's Compact button. Only when sending is on and the agent is
  // between turns; the banner shows "Compacting…" for a minute after.
  compactClaude(cx) {
    const d = shared("office.claude");
    if (!d || !d.address || d.status === "working" || d.status === "blocked") return;
    if (shared("office.allowSend") !== true || demoOn()) return;
    if (!this.compacting) this.compacting = {};
    this.compacting[d.address] = Date.now();
    if (cx) cx.notify();
    cx.spawn(async (cx2) => {
      let ok = false;
      try { ok = (await deliverCompact(hc, d.address, true)).ok; } catch { ok = false; }
      if (!ok) delete this.compacting[d.address];
      cx2.notify();
    });
    cx.timer.after(60000, (cx2) => { delete this.compacting[d.address]; cx2.notify(); });
  }

  setClaude(value) {
    const next = value ? JSON.stringify(value) : null;
    if (next !== this.claudeLast) {
      this.claudeLast = next;
      setShared("office.claude", value);
    }
    // Always shown: an agent, a placeholder while its status line has not
    // written yet, or the empty state.
    // Unless the layout option turns the agent strip off: then the option
    // hides it, and show/hide commands on it are refused anyway.
    if (layoutOptions().agent_strip === false) { this.claudeShown = false; return; }
    const show = true;
    if (show !== this.claudeShown) {
      this.claudeShown = show;
      run(show ? "layout.show" : "layout.hide", { id: "office-claude" });
    }
  }
}

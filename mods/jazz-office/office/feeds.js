// Background reads: slow refresh, blocked questions, running commands,
// today's cost, archive sweep.
import { demoOn, agents, terminals, panes, spaces } from "../core/source.js";
import { exec, hc, checking, shared, run, notify, setShared, appHome } from "herdr";
import { archiveList, sweep, ARCHIVE_DAYS } from "../floor/archive.js";
import { officeStatus } from "../core/theme.js";
import { cwdKey, helpersByParent } from "../floor/people.js";
import { dirtArgs, countDirt } from "../agents/dirt.js";
import { parseGauge } from "../agents/head.js";
import { readAsk } from "../agents/ask.js";
import { PS_ARGS, parseProcessTable, paneProcesses } from "../agents/ps.js";
import { runningCommand } from "../agents/process.js";
import { stillSameMenu } from "../agents/send.js";
import { readJson, writeJson, ARCHIVE_STORE, COST_STORE } from "./store.js";
import { dayKey } from "../floor/punch.js";

// How long a Claude status file may sit unchanged before it is deleted.
const STATUS_KEEP_DAYS = 3;

// A session's total at midnight (its baseline for TODAY), from what is known:
// - it began today: 0;
// - the office saw it before midnight and it has not dropped since (same
//   session): that total, plus the spend since then split by time, so what
//   was spent before midnight while Herdr was closed stays yesterday's;
// - otherwise (first seen today, or a new session that began yesterday): its
//   total split by time over the session's length.
export function midnightCost(cost, updated, lastCost, seenAt, durationMs, since) {
  const began = updated - durationMs / 1000;
  if (began >= since) return 0;
  if (lastCost != null && cost >= lastCost && seenAt > 0 && seenAt < since && updated > seenAt) {
    return lastCost + (cost - lastCost) * (since - seenAt) / (updated - seenAt);
  }
  if (updated <= began) return 0;
  return cost * (since - began) / (updated - began);
}

export class Feeds {
  async refreshSlow() {
    if (this.refreshing || demoOn()) return;
    this.refreshing = true;
    try {
      const people = this.peopleNow();
      const seen = new Set();
      for (const person of people) {
        if (!person.cwd || seen.has(cwdKey(person.machine, person.cwd))) continue;
        seen.add(cwdKey(person.machine, person.cwd));
        const key = cwdKey(person.machine, person.cwd);
        try {
          const result = await exec("git", dirtArgs(person.cwd), {
            cwd: person.cwd,
            on: person.machine,
            timeout: 4000,
          });
          this.dirt.set(key, result && (result.stdout || result.code === 0) ? countDirt(result.stdout) : null);
        } catch {
          this.dirt.set(key, null);
        }
      }
      for (const person of people.slice(0, 20)) {
        try {
          const result = await hc(["read", person.address, "--lines", "40"]);
          this.storeRead(person, result && result.stdout);
        } catch {
          this.heads.set(person.address, { gauge: null, askFp: null, ask: null });
        }
      }
    } finally {
      this.refreshing = false;
    }
  }

  // One read of a screen: the context gauge for everyone, and for a blocked
  // agent the question, the last few lines and the keys that would answer it.
  storeRead(person, text) {
    const asked = person.status === "blocked" ? readAsk(text || "") : null;
    // An approval menu can push the status bar out of the lines read; keep the
    // last gauge rather than going back to "not read yet".
    const prev = this.heads.get(person.address);
    this.heads.set(person.address, {
      gauge: parseGauge(text) || (prev ? prev.gauge : null),
      askFp: asked ? asked.fp : null,
      ask: asked,
      // Kept until readBlocked reads it again: the agent's own "approve …".
      msg: asked && prev ? prev.msg ?? null : null,
    });
  }

  // A raised hand is read every tick rather than every 30 seconds, so the
  // bubble and the card show the question as soon as it is asked.
  readBlocked(cx) {
    if (this.reading || checking() || demoOn()) return;
    const blocked = agents().filter((a) => officeStatus(a.status) === "blocked").slice(0, 8);
    for (const list of helpersByParent(terminals(), panes(), 12).values()) {
      for (const h of list) if (officeStatus(h.status) === "blocked" && !h.address.includes("/")) blocked.push({ address: h.address });
    }
    if (!blocked.length) return;
    this.reading = true;
    cx.spawn(async (cx2) => {
      try {
        for (const agent of blocked) {
          try {
            const result = await hc(["read", agent.address, "--lines", "40"]);
            this.storeRead({ address: agent.address, status: "blocked" }, result && result.stdout);
            // What the agent itself reports it is asking ("approve Bash: git
            // push"), when it says: the Needs you panel shows it as the command.
            try {
              const got = await hc(["get", agent.address, "--json"]);
              const st = JSON.parse(got?.stdout || "null")?.status;
              const head = this.heads.get(agent.address);
              if (head) head.msg = st && typeof st.msg === "string" ? st.msg : null;
            } catch { /* the screen read is enough */ }
          } catch {
            /* the next tick tries again */
          }
        }
      } finally {
        this.reading = false;
      }
      cx2.notify();
    });
  }

  // What a working desk is running (`npm test`, `git rebase`), so the monitor
  // can say it. One ps for the floor, then each working agent's foreground pid
  // from `hc get`, then herdr-office's tree walk and allowlist. This computer
  // only: pids from another machine's agents mean nothing in this table.
  readCommands(cx) {
    if (this.sniffing || checking() || demoOn()) return;
    const working = this.peopleNow().filter((p) => p.status === "working" && !p.machine).slice(0, 12);
    // Sub-agents too, whatever their status: a helper running a plain command
    // reports none, and its laptop (draw.js) is how you see it is busy.
    for (const list of helpersByParent(terminals(), panes()).values()) {
      for (const helper of list) if (!helper.address.includes("/")) working.push({ address: helper.address });
    }
    if (!working.length) {
      if (this.commands.size) this.commands.clear();
      return;
    }
    this.sniffing = true;
    cx.spawn(async (cx2) => {
      try {
        const ps = await exec("/bin/ps", PS_ARGS, { timeout: 2000 });
        const table = parseProcessTable((ps && ps.stdout) || "");
        const keep = new Set();
        for (const person of working) {
          keep.add(person.address);
          try {
            const got = await hc(["get", person.address, "--json"]);
            const fg = JSON.parse((got && got.stdout) || "{}").foreground;
            const reported = fg && Number.isInteger(fg.pid)
              ? [{ pid: fg.pid, name: fg.name, argv0: fg.name, argv: Array.isArray(fg.argv) ? fg.argv : [] }]
              : [];
            const label = runningCommand(paneProcesses({ foreground_processes: reported }, table));
            if (label) this.commands.set(person.address, label);
            else this.commands.delete(person.address);
          } catch {
            /* keeps what it last said rather than blanking mid-build */
          }
        }
        for (const address of [...this.commands.keys()]) if (!keep.has(address)) this.commands.delete(address);
      } catch {
        /* no table this pass */
      } finally {
        this.sniffing = false;
      }
      cx2.notify();
    });
  }

  // Right before keys go: read the screen again and give the choice only if
  // it is still the prompt the person saw (fp: question and command). A
  // numbered menu's "1" would otherwise approve whatever prompt came next.
  async liveChoice(address, seenFp, stale) {
    const result = await hc(["read", address, "--lines", "40"]);
    const now = readAsk((result && result.stdout) || "");
    if (!now.ask || (seenFp != null && now.fp !== seenFp)) return null;
    return stale?.menu ? stillSameMenu(stale, now.choice) : (now.choice || stale);
  }

  async freshChoice(address, stale) {
    if (!stale?.menu) return stale;
    const result = await hc(["read", address, "--lines", "40"]);
    return stillSameMenu(stale, readAsk((result && result.stdout) || "").choice);
  }

  // Floor copy, every tick: close spaces archived past the limit, bring one
  // back when an agent in it needs you, and keep the list in storage.
  sweepArchive() {
    if (checking() || demoOn()) return;
    const list = archiveList(shared("office.archive"));
    if (list.length) {
      const { expire, wake, deleted, keep } = sweep(list, spaces(), agents(), Date.now());
      for (const entry of expire) run("space.close", { id: entry.id, confirmed: true });
      for (const entry of deleted) {
        notify({ title: "Archived wing deleted", body: `${entry.name || "A wing"} was archived ${ARCHIVE_DAYS} days ago.` });
      }
      for (const entry of wake) {
        this.unsettleSpace(entry.id);
        notify({ title: "Back from the archive", body: `Someone in ${entry.name || "an archived wing"} needs you.`, action: { name: "space.select", args: { id: entry.id } } });
      }
      if (JSON.stringify(keep) !== JSON.stringify(list)) setShared("office.archive", keep);
    }
    const now = JSON.stringify(archiveList(shared("office.archive")));
    if (now !== this.savedArchive) {
      writeJson(ARCHIVE_STORE, JSON.parse(now));
      this.savedArchive = now;
    }
  }

  // Floor copy, every tick: name the hires that have shown up since; give up
  // on one after 30 seconds (the tab failed to start or was closed).
  // What Claude has spent today, from the status-line feed
  // (claude-status/<terminal>.json). Each file's `cost` is its session's
  // running total since the session began, so today's share is that total
  // minus a baseline: the cost last seen before midnight (kept in
  // COST_STORE), 0 for a session that began today, and for one first seen
  // today that began earlier, its total scaled by the part of its run that
  // fell after midnight (an estimate). A cost that drops means a new session
  // in that terminal: baseline 0. Shared as office.costToday.
  readCostToday() {
    if (this.readingCost || demoOn() || checking()) return;
    this.readingCost = true;
    const dir = `${appHome()}/claude-status`;
    // Status files untouched for STATUS_KEEP_DAYS are deleted first: one is
    // written per terminal and nothing else ever removes them.
    // So are the office hook's transcript notes (sessions/<terminal>.txt).
    const script = `find "$1" -maxdepth 1 -name '*.json' -mtime +${STATUS_KEEP_DAYS} -delete 2>/dev/null; `
      + `find "$1/sessions" -maxdepth 1 -name '*.txt' -mtime +${STATUS_KEEP_DAYS} -delete 2>/dev/null; `
      + 'for f in "$1"/*.json; do [ -f "$f" ] && { printf "%s\\t" "${f##*/}"; cat "$f"; echo; }; done';
    exec("/bin/sh", ["-c", script, "sh", dir], { timeout: 4000 })
      .then((res) => {
        const start = new Date();
        start.setHours(0, 0, 0, 0);
        const since = start.getTime() / 1000;
        const day = dayKey();
        const book = readJson(COST_STORE) || {};
        // base: each terminal's total at midnight (what today's spend is
        // counted from). last / seen: its total and the file's time when the
        // office last read it, kept across days.
        const base = book.day === day ? { ...(book.base || {}) } : {};
        const last = { ...(book.last || {}) };
        const seen = { ...(book.seen || {}) };
        let total = 0;
        let sessions = 0;
        const present = new Set();
        // Every status file, for the strip's transcript fallback (limits and context scale).
        const files = [];
        for (const line of String(res?.stdout || "").split("\n")) {
          const tab = line.indexOf("\t");
          if (tab < 0) continue;
          const id = line.slice(0, tab);
          present.add(id);
          let d = null;
          try { d = JSON.parse(line.slice(tab + 1)); } catch { continue; }
          if (!d) continue;
          files.push({ id, d });
          const cost = Number(d.cost) || 0;
          const updated = Number(d.updated) || 0;
          // Not written today: all of it was spent before midnight.
          if (updated < since) { base[id] = cost; last[id] = cost; seen[id] = updated; continue; }
          if (!(id in base) || cost < (last[id] ?? 0)) base[id] = midnightCost(cost, updated, last[id], seen[id], Number(d.duration_ms) || 0, since);
          last[id] = cost;
          seen[id] = updated;
          const spent = Math.max(0, cost - base[id]);
          if (spent > 0) sessions += 1;
          total += spent;
        }
        // Forget terminals whose status file is gone.
        for (const id of Object.keys(last)) if (!present.has(id)) { delete last[id]; delete base[id]; delete seen[id]; }
        this.statusFiles = files;
        writeJson(COST_STORE, { day, base, last, seen });
        setShared("office.costToday", { total, sessions, at: Date.now() });
      })
      .catch(() => {})
      .finally(() => { this.readingCost = false; });
  }
}

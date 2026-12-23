// The agent strip's second source: the Claude Code session transcript.
//
// The strip's figures come from claude/statusline.sh, which writes
// claude-status/<terminal>.json. A project that sets its own statusLine keeps
// it (on purpose), so its agents get no such file. Their transcript still says
// which model answered last and how many tokens that took, and git gives the
// branch. Session and weekly limits are the account's, the same for every
// agent, so they come from any other fresh status file; so does the context
// scale (Claude Code's percentage is of its usable window, not the model's
// whole window). Cost is not in the transcript: it is left out.
//
// Which transcript: the office hook (office-hook.py) writes its path to
// claude-status/sessions/<terminal>.txt; without that (a session started
// before the hook), the newest one in ~/.claude/projects/<cwd as a slug>/,
// used only while no other Claude agent works in that folder (`via`).

// $1 status dir, $2 terminal, $3 the agent's folder. Claude's config dir is
// $CLAUDE_CONFIG_DIR or ~/.claude (exec runs with the person's environment).
// Prints tab-separated lines: path, mtime, first (a timestamp), last (the
// last main-thread reply that has usage, raw JSON), then git: branch, head
// (hash TAB subject), counts (staged modified ahead).
export const TRANSCRIPT_SCRIPT = `
cfg="\${CLAUDE_CONFIG_DIR:-$HOME/.claude}"; ptr="$1/sessions/$2.txt"; tr=""
[ -f "$ptr" ] && tr=$(head -n 1 "$ptr") && via=pointer
if [ -z "$tr" ] || [ ! -f "$tr" ]; then
  via=newest
  slug=$(printf '%s' "$3" | sed 's/[^A-Za-z0-9]/-/g')
  tr=$(ls -t "$cfg/projects/$slug"/*.jsonl 2>/dev/null | head -n 1)
fi
[ -n "$tr" ] && [ -f "$tr" ] || exit 0
printf 'path\\t%s\\n' "$tr"
printf 'cfg\\t%s\\n' "$cfg"
printf 'via\\t%s\\n' "$via"
printf 'mtime\\t%s\\n' "$(stat -f %m "$tr" 2>/dev/null || stat -c %Y "$tr" 2>/dev/null)"
printf 'first\\t%s\\n' "$(head -n 30 "$tr" | grep -m 1 -o '"timestamp":"[^"]*"')"
printf 'last\\t%s\\n' "$(tail -n 400 "$tr" | grep '"type":"assistant"' | grep '"usage"' | grep -v '"isSidechain":true' | tail -n 1)"
cd "$3" 2>/dev/null && git rev-parse --git-dir >/dev/null 2>&1 || exit 0
printf 'branch\\t%s\\n' "$(git rev-parse --abbrev-ref HEAD 2>/dev/null)"
printf 'head\\t%s\\n' "$(git log -1 --format='%h%x09%s' 2>/dev/null)"
st=$(git status --porcelain 2>/dev/null)
printf 'counts\\t%s %s %s\\n' "$(printf '%s\\n' "$st" | grep -c '^[MADRC]')" "$(printf '%s\\n' "$st" | grep -c '^.[MD?]')" "$(git rev-list --count @{u}..HEAD 2>/dev/null || echo 0)"
`;

// The script's output as { key: value }.
export function parseTranscriptRead(stdout) {
  const out = {};
  for (const line of String(stdout || "").split("\n")) {
    const tab = line.indexOf("\t");
    if (tab > 0) out[line.slice(0, tab)] = line.slice(tab + 1);
  }
  return out;
}

// "claude-opus-5-6" -> "Opus 5.6"; "claude-sonnet-4-5-20250929" -> "Sonnet 4.5".
export function modelName(id) {
  const parts = String(id || "").replace(/^claude-/, "").replace(/\[.*\]$/, "").replace(/-\d{8}$/, "").split("-").filter(Boolean);
  if (!parts.length) return null;
  const name = parts[0].charAt(0).toUpperCase() + parts[0].slice(1);
  return parts.length > 1 ? `${name} ${parts.slice(1).join(".")}` : name;
}

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : null;
};

// The strip's figures from a transcript read. `others`: other agents' status
// files ([{ d }]), for the window size, the context scale and the limits.
// Null when the transcript has no reply with usage yet.
export function feedFromTranscript(read, others = [], nowSec = Date.now() / 1000) {
  let last = null;
  try { last = read.last ? JSON.parse(read.last) : null; } catch { last = null; }
  const u = last?.message?.usage;
  if (!u) return null;
  const model = modelName(last.message.model);
  const inLast = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0);
  const files = others.map((o) => o && o.d).filter((d) => d && typeof d === "object");
  const sameModel = files.filter((d) => d.model === model && Number.isFinite(d.ctx_size));
  const ctxSize = sameModel.length ? median(sameModel.map((d) => d.ctx_size)) : null;
  // Tokens per percent in the status files with this window size.
  const scale = median(files
    .filter((d) => d.ctx_size === ctxSize && d.ctx_pct >= 5 && d.in_last > 0)
    .map((d) => d.in_last / (d.ctx_pct / 100)));
  // Limits: the freshest status file written in the last half hour.
  const fresh = files.filter((d) => nowSec - (Number(d.updated) || 0) < 1800)
    .sort((a, b) => (b.updated || 0) - (a.updated || 0))[0] || null;
  const first = /"timestamp":"([^"]+)"/.exec(read.first || "");
  const startMs = first ? Date.parse(first[1]) : NaN;
  const [hash, ...msg] = String(read.head || "").split("\t");
  const [staged, modified, ahead] = String(read.counts || "").split(" ").map((n) => parseInt(n, 10) || 0);
  const branch = read.branch && read.branch !== "HEAD" ? read.branch : (last.gitBranch || null);
  const cwd = String(last.cwd || "");
  return {
    v: 1,
    source: "transcript",
    updated: Number(read.mtime) || Math.floor(nowSec),
    model,
    dir: cwd ? cwd.split("/").pop() : null,
    agent: null,
    branch,
    hash: hash || null,
    msg: msg.join("\t") || null,
    staged: staged || 0,
    modified: modified || 0,
    ahead: ahead || 0,
    ctx_pct: scale ? Math.min(100, Math.round((inLast / scale) * 100)) : null,
    ctx_size: ctxSize,
    over_200k: inLast > 200000,
    five_h: fresh?.five_h ?? null,
    five_h_at: fresh?.five_h_at ?? null,
    seven_d: fresh?.seven_d ?? null,
    seven_d_at: fresh?.seven_d_at ?? null,
    cost: null,
    duration_ms: Number.isFinite(startMs) ? Math.max(0, nowSec * 1000 - startMs) : 0,
    in_last: inLast,
    in_total: null,
    out_last: u.output_tokens || 0,
    out_total: null,
    tasks_dir: last.sessionId && read.cfg ? `${read.cfg}/tasks/${last.sessionId}` : null,
  };
}

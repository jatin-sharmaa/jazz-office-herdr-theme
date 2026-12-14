// Where the office gets its agents, spaces and panes.
//
// Normally Herdr's own. With the floor prop `demo: true` (layouts/office-demo.json)
// it is a made-up floor instead: invented names, folders and questions, and no
// terminal is read, typed into or run. That is what the README screenshots
// are taken from, so a screenshot cannot carry anybody's real screen.

import * as herdr from "herdr";

export const demoOn = () => herdr.shared("office.demo") === true;

const SPACE = "sp-demo-harbor";
const SPACE2 = "sp-demo-lighthouse";
const tab = (id, index, name, active = false) => ({ id, index, name, named: true, active, status: null, panes: 1, zoomed: false, settled: false });

const DEMO_SPACES = [
  {
    id: SPACE, name: "harbor", named: true, folder: "", machine: null, active: true, status: "blocked",
    tabs: [
      tab("tb-api", 1, "api", true), tab("tb-flaky", 2, "flaky-login"),
      tab("tb-docs", 4, "docs"), tab("tb-infra", 5, "infra"), tab("tb-release", 6, "release"), tab("tb-sh", 7, "scratch"),
    ],
  },
  {
    id: SPACE2, name: "lighthouse", named: true, folder: "", machine: null, active: false, status: "working",
    tabs: [tab("tb-ios", 1, "ios", true)],
  },
];

const CLAUDE_ICON = "mods/jazz-office/icons/claude.svg";
const program = (key, name) => ({ key, name, icon: /^claude/.test(key) ? CLAUDE_ICON : null, tint: false, tile: null, color: null, shell: key === "shell", agent: key !== "shell" });

// Seven people, one per look in identity.js, so nobody is drawn twice.
// [address, space, tab, status, program, cwd, branch, minutes in this state]
const ROWS = [
  ["d1", SPACE, "tb-api", "working", program("claude-sonnet", "Claude · Sonnet"), "/demo/harbor-api", "main", 3],
  ["d3", SPACE, "tb-flaky", "blocked", program("codex", "Codex"), "/demo/harbor-web", "main", 1],
  ["d4", SPACE, "tb-docs", "idle", program("claude", "Claude Code"), "/demo/harbor-web", "main", 25],
  ["d5", SPACE, "tb-infra", "working", program("claude", "Claude Code"), "/demo/harbor-api-rate-limits", "feat/rate-limits", 6],
  ["d6", SPACE, "tb-release", "done", program("claude-reviewer", "Claude · Reviewer"), "/demo/harbor-api-rate-limits", "feat/rate-limits", 12],
  ["d7", SPACE, "tb-sh", null, program("shell", "zsh"), "/demo/harbor-api", "main", 0],
  ["d8", SPACE2, "tb-ios", "working", program("claude", "Claude Code"), "/demo/lighthouse-ios-widgets", "feat/widgets", 9],
];

// The repos and worktrees the demo wings show (office.repos, office.wingRepos).
const checkout = (root, top, branch, extra = {}) => ({
  key: root, name: root.split("/").pop(), root, top, linked: top !== root, branch, upstream: true, ahead: 0, behind: 0, files: 0, conflicts: 0, ...extra,
});
const DEMO_CHECKOUTS = [
  checkout("/demo/harbor-api", "/demo/harbor-api", "main", { files: 4 }),
  checkout("/demo/harbor-api", "/demo/harbor-api-rate-limits", "feat/rate-limits", { ahead: 3, files: 2 }),
  checkout("/demo/harbor-web", "/demo/harbor-web", "main", { behind: 1, files: 2 }),
  checkout("/demo/lighthouse-ios", "/demo/lighthouse-ios", "main"),
  checkout("/demo/lighthouse-ios", "/demo/lighthouse-ios-widgets", "feat/widgets", { upstream: false, files: 7 }),
];
const treeId = (root) => JSON.stringify([null, root]);
const DEMO_REPOS = {
  checkouts: Object.fromEntries(DEMO_CHECKOUTS.map((c) => [`\n${c.top}`, c])),
  trees: {
    [treeId("/demo/harbor-api")]: [{ path: "/demo/harbor-api", branch: "main" }, { path: "/demo/harbor-api-rate-limits", branch: "feat/rate-limits" }],
    [treeId("/demo/harbor-web")]: [{ path: "/demo/harbor-web", branch: "main" }],
    [treeId("/demo/lighthouse-ios")]: [{ path: "/demo/lighthouse-ios", branch: "main" }, { path: "/demo/lighthouse-ios-widgets", branch: "feat/widgets" }],
  },
};
const DEMO_WING_REPOS = {
  [SPACE]: [{ machine: null, root: "/demo/harbor-api", name: "harbor-api" }, { machine: null, root: "/demo/harbor-web", name: "harbor-web" }],
  [SPACE2]: [{ machine: null, root: "/demo/lighthouse-ios", name: "lighthouse-ios" }],
};

// Everything else the office would show from this person's own machine:
// the office's name, today's cost, the agent strip, Jira tickets, the
// Salesforce org. Read through look(), so the demo never shows any of it.
function demoShared() {
  const now = Date.now();
  const min = 60000;
  const ticket = (key, text, ago, address) => ({ key, label: null, text, first: now - ago * 3, last: now - ago, agents: { [address]: now - ago }, pinned: false, done: null, removed: null });
  return {
    "office.brand": null,
    "office.repos": DEMO_REPOS,
    "office.wingRepos": DEMO_WING_REPOS,
    "office.wingFold": [],
    "office.costToday": { total: 18.42, sessions: 5, at: now },
    "office.tickets": { seen: 0, tickets: {
      "HAR-214": ticket("HAR-214", "Rate limits for the public API: 429 with Retry-After", 4 * min, "d1"),
      "HAR-198": ticket("HAR-198", "Login test fails one run in ten on CI", 9 * min, "d3"),
      "LH-77": ticket("LH-77", "Home screen widgets for iOS 18", 15 * min, "d8"),
    } },
    "office.sf": { root: "/demo/harbor-crm", name: "harbor-crm", target: "acme-dev", scope: "local", alias: "acme-dev", username: "dev@acme.example" },
    "office.claude": {
      v: 1, updated: Math.floor(now / 1000), tasks_dir: null, model: "Sonnet 4.6", dir: "harbor-api", agent: null,
      branch: "main", hash: "a41c9e2", msg: "Add a token bucket per API key", staged: 1, modified: 3, ahead: 1,
      ctx_pct: 41, ctx_size: 200000, over_200k: false, five_h: 34, five_h_at: Math.floor(now / 1000) + 2 * 3600 + 900,
      seven_d: 18, seven_d_at: Math.floor(now / 1000) + 4 * 86400, cost: 2.86, duration_ms: 47 * min,
      in_last: 81240, in_total: 81240, out_last: 6120, out_total: 6120, address: "d1", focused: true, name: "Dev",
      status: "working", reports: 1, parentName: null, turnStart: now - 3 * min, turnEnd: null, tasks: null,
    },
  };
}

// A shared value, or in the demo its made-up stand-in.
export function look(key) {
  if (demoOn()) {
    const fake = demoShared();
    if (key in fake) return fake[key];
  }
  return herdr.shared(key);
}

function demoAgents() {
  const now = Date.now();
  return ROWS.filter((r) => r[3]).map(([address, space, tabId, status, prog, , , mins]) => {
    const sp = DEMO_SPACES.find((s) => s.id === space);
    const t = sp.tabs.find((x) => x.id === tabId);
    return {
      address, pane: `p-${address}`, space, space_name: sp.name, tab: tabId, tab_index: t.index, tab_name: t.name,
      status, app: /^claude/.test(prog.key) ? "claude-code" : prog.key, program: prog, title: "", pane_name: null, seq: 1, pinned: false, focused: address === "d1",
      since: now - mins * 60000,
    };
  });
}

function demoPanes() {
  return ROWS.map(([address, , tabId, status, prog, cwd, branch]) => ({
    pane: `p-${address}`, terminal: address, tab: tabId, title: "", name: null, cwd, branch,
    status, app: status ? prog.key : null, program: prog, focused: address === "d1", zoomed: false, movable: false,
  }));
}

// What the floor would otherwise read off screens and the process table.
export const DEMO_READS = {
  heads: {
    d1: { gauge: { used: 41, model: "sonnet" } },
    d3: {
      gauge: { used: 63, model: "gpt-5" },
      ask: {
        ask: "Run Command requires approval",
        command: ["Shell npm test -- --run login.spec.ts"],
        bubble: "Run Command requires approval",
        said: [],
        choice: { shape: "cursor", approve: ["enter"], deny: ["down", "enter"], always: { keys: ["down", "down", "enter"], label: "Create allow rule" }, menu: ["Yes", "No", "Create allow rule"] },
        fp: 1,
      },
    },
    d5: { gauge: { used: 58, model: "opus" } },
    d8: { gauge: { used: 22, model: "sonnet" } },
  },
  commands: { d1: "npm test", d8: "xcodebuild", d1s: "eslint" },
  dirt: Object.fromEntries(DEMO_CHECKOUTS.map((c) => [c.top, { files: c.files, conflicts: 0 }])),
};

// One helper the demo api agent started with `hc run`.
const DEMO_TERMINALS = [
  { address: "d1s", parent: "d1", state: "live", status: null, program: program("claude", "Claude Code"), labels: {} },
];

export const terminals = () => (demoOn() ? DEMO_TERMINALS : (typeof herdr.terminals === "function" ? herdr.terminals() : []));
export const agents = () => (demoOn() ? demoAgents() : herdr.agents());
export const spaces = () => (demoOn() ? DEMO_SPACES : herdr.spaces());
export const panes = () => (demoOn() ? demoPanes() : herdr.panes());

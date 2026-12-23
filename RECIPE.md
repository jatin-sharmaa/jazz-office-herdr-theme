# Jazz Office

Your coding agents as staff of a 1920s jazz-club office. Each Herdr space is a
coloured **wing**, each git repo a room inside it, each worktree an alcove, and
every agent sits at a desk with a monitor that shows what it is doing. Idle
agents go to a small lounge, agents that need you stand up and wave, and a
Tickets panel tracks the Jira keys your agents are on, open until a PR is created.
Under it, Needs you lists every agent waiting on you, with Yes / No / Always
and Open chat, so you answer without leaving the agent you are in. The terminal sits beside
or below the office.

![Jazz Office](preview.png)

## What you see

Top to bottom (terminal on the right; it can also sit at the bottom):

- **Header**, `office-header`, 74px (Full) or 48px (Compact), `chrome`
  background, 2px accent line below. Rockwell title "JAZZ INCORPORATION" in
  `#ffd9a8` (Full adds the tagline "— CREATING PRS SINCE 2015 —" in accent,
  letter-spaced to the title's width). Counters QUESTIONS / UNREAD / WORKING / IDLE
  (tiles, or pills when compact; QUESTIONS and UNREAD light up when >0; a click
  filters the floor). WINGS: a
  pill per wing (status dot, name, people, repos), `+` for a new wing.
  Today's Claude cost for all agents, clock. (The filter box is on the rail.)
- **Agent strip**, `office-claude`, 52px (optional): the focused Claude agent's
  name and model, context / session / weekly rings, a turn progress bar,
  branch, last commit, staged/modified/unpushed counts, cost and tokens.
- **Office floor**, `office-floor`, left: a column with the **Lounge** (256px:
  coffee machine with steam, bookshelf, couch) and the **Tickets** panel below
  it. Right of it, one framed **wing** per space (10px padding, wing colour
  from a six-tone club palette: felt, burgundy, brass, teal, plum, olive). Inside a
  wing, **repo rooms** in a grid (up to 3 columns, ≥440px each, a repo spans
  one column per worktree), all one neutral colour. Inside a repo, the main
  checkout (open) and linked worktrees (dashed boxes), each with branch,
  ahead/behind, a "N changed" chip, and its desks. Agents without a repo go in
  a "NO REPO" room.
- **Terminal**, `office-work`: the active tab's panes, radius 10, 1px border,
  no coloured focus ring.
- **Rail**, `office-rail`, 34px: wing / tab, filter, + Hire, Standup, desk
  count, Terminal [Bottom | Right], and (terminal at bottom) a collapse
  chevron. With the terminal on the right it runs the full width like a
  status bar.

Themes: `jazz` (near-black green `#050805`, cream text `#d6ecd2`, orange
accent `#ff8c1a`) and `jazz-light` (cream paper `#fbf7ef`, espresso ink,
accent `#d9700a`), following the system's appearance.

## How it behaves

- **working**: at the desk typing; the monitor shows the running command
  (`git`, `npm test`) or a waveform; green.
- **blocked** (needs you): stands at the front of its repo room waving, a
  speech bubble with the question; amber; its card opens with Y / N / words
  buttons (keys Y, N, S work while the card has focus).
- **done / idle**: walks to the lounge (couch, coffee, floor spots; silent
  errands to the shelf); the desk says "☕ in the lounge" and shows Zzz. No
  small talk: only a **done** (unread) agent speaks, a reminder that you
  haven't looked yet; click it to open the terminal. Several take turns.
  With the lounge hidden they doze at their desks.
- Click a desk: focuses that agent's pane. Double-click (or ⌘⇧I): the agent
  card (status, clock, tab, look, hire/talk permissions, branch, changes,
  context, End agent). The card is a drawer on the floor's right edge (the
  floor reflows) or floating.
- Drag a desk to another wing: its terminal moves there.
- Desks show what runs there: a Claude Code desk has a terracotta trim and
  Claude's spark on its front, a plain terminal a steel front with `>_`,
  another agent its program's icon.
- Drag a wing by its name onto another wing, or Move up / Move down in its
  ⋯: it moves in Herdr's space order (`space.move`, 1 = first).
- The card's quick actions type a ready prompt into that agent (Run tests,
  Review changes, Commit, Open PR, Summarise; disabled while it asks you).
- Click the title to rename the office (title and tagline, per person).
- "N changed" chip or a worktree's ⋯ → View changes: a window with the diff
  (Uncommitted / vs the base branch, Refresh, Close).
- A wing's ⋯: Show this wing, Hire…, + Add repo…, Rename…, Move up / down,
  Archive, Close wing…; a repo's ⋯: + New worktree…, Prune gone branches…,
  Fold, Remove from wing (files stay); a worktree's ⋯: Hire…, terminal here,
  View changes, Remove worktree.
- A newer version on GitHub (`version.js` on `main`, read about once a day):
  one toast per version and an Update chip in the header (✕ hides it until
  the next one) whose popup shows `git pull && ./install.sh --update` for the
  person's copy. Nothing is installed for them.
- When an agent finishes with uncommitted files, a toast "Review <name>'s
  changes" opens the diff when clicked.
- Settings › Look options: Terminal (bottom/right), Lounge (compact/hidden),
  Tickets panel, Header (full/compact), Agent strip, Agent card
  (drawer/floating), Claude agents (chat/terminal), Chat text
  (small/normal/large/larger, also A− / A+ in the chat), Desk size
  (normal/small/smaller: the floor's scale), Update check
  (on/off), Helpers (off/2/4/6),
  Talk (off/family/wing/anyone),
  Animations (full/calm/off; calm by default, see
  `core/motion.js`). The office's own buttons write the same options.
- Keys (this layout only): ⌘⇧N Hire, ⌘⇧S Standup, ⌘⇧C view changes of the
  focused agent, ⌘⇧O collapse floor, ⌘⇧T Tickets, ⌘⇧R terminal side, ⌘⇧I
  agent card, ⌘⇧K close or open shop.

## Built from

- **Layout** `layouts/jazz-office.json`: root column → `office-header`
  (block, `jazz-office` role `header`) → `office-claude` (role `claude`) →
  `office-body` (column or row) → `office-top` (`office-floor`, the floor) |
  `office-work-frame` (`office-work` tab block + `office-work-foot`) →
  `office-rail` (role `rail`; inside `office-top` when the terminal is at
  the bottom). `options` declares the look options; `header` and
  `agent_strip` use `set` on node sizes / visibility. `theme` is
  `{ light: "jazz-light", dark: "jazz" }`; nodes use theme colour names.
- **Mod `jazz-office`**: one mod, one view per `props.role` (header, claude,
  floor, rail, pane, hire, standup, spaces, desks, roommenu, ticketmenu,
  ticketadd, addrepo, diffbar, ...; the table is `roles/index.js`). `main.js` holds the view class (methods grouped in `office/*.js`),
  `floor/place.js` lays out the floor, `draw/*.js`
  draws it, `core/theme.js` maps Herdr's `theme()` colours to the palette
  (`applyTheme`), `core/collapse.js` moves the terminal (`layout.set`), `floor/wings.js`
  / `floor/repos.js` read git (`exec git`, never taking locks). Uses `agents()`,
  `spaces()`, `panes()`, `terminals()`, `layout()`, `layoutOptions()`,
  `setAgentOrder`, `setBadge`, `setWindowTitle`, `notify`, `openOverlay`,
  commands `agent.focus`, `tab.new`, `pane.close`, `terminal.keep`,
  `layout.set`, `layout.resize`.
- **Mod `jazz-worktree`**: New / Remove worktree dialog; checkouts in
  `<main checkout>/.claude/worktrees/<branch>`, fetching origin first.
- **Mod `office-peek`**: Herdr's `peek` (Apache-2.0) with "Promote to desk".
- **Mod `git-diff`** (not bundled, not shipped with Herdr): the View changes
  window shows it.
- **Programs run**: `git` (also `fetch` and, in Prune, `branch -D` once
  confirmed), `sf` (Salesforce orgs), `/bin/ps` (what a desk is running),
  `open` (Jira links), `sh`. Files read: `<herdr home>/claude-status/*.json`,
  `<herdr home>/data/office-tickets.jsonl`.
- **Agent presets** (optional): `programs.json` adds four Claude entries to
  the Hire menu (entries with `run`); `templates/*.md` are herdr-core
  templates (frontmatter `name`, `description`, `command`; body =
  instructions) for helpers started with `hc run <template> "<task>"`.
- **Helpers and Talk**: layout options `helpers` (default 2) and `talk`
  (default `space`, "Wing") grant every top-level agent N helpers and whom it
  may message (`office/perms.js` `applyHelperDefault`, card records marked
  `byDefault`). Claude agents with the office hook (`office-hook.py`,
  SessionStart + UserPromptSubmit) get these rules in their context; other
  agents get them typed in.
  A helper asks to go home with the label `office.done=1` (`office/home.js`):
  bubble, toast, card box with its last words (`hc read`), Send home =
  `pane.close` (or `hc kill` + `hc rm`) plus a note to its parent.
- **Salesforce default org**: `integrations/sforg.js` (project = nearest `sfdx-project.json`
  above the focused cwd; `target-org` from `.sf/config.json`, then
  `~/.sf/config.json`; `sf org list --skip-connection-status --json`),
  `office/sforg.js` (rail timer, picker steps), `draw/sforg.js` (bar item,
  dialog role `sforg`).
- **Standup**: a dialog with one list of agents under their wings (idle and
  done ticked; helpers and archived wings left out; a wing's box ticks all of
  it) and two tabs.
  Ask for status asks each to answer with `hc label` (did / next / blocked,
  tagged with the round), and shows a board of the answers, blockers in red,
  with Reply on each answer (a box under it; Enter types into that agent
  only), Copy summary and New round; a toast when all have answered. Give a
  job types one line into each.
- **Chat**: the focused Claude agent shows as a conversation in place of its
  terminal (Settings › Look › Claude agents, or the palette's "Show Claude
  agents as a chat or as their terminal"). Your messages, its replies, its
  steps as rows that open (edits in colour, with +added −removed), the
  question card (Yes, Always…, No; a question with choices as buttons,
  then Submit answers), and a box
  with + (a file, @), ▣ (an image from the clipboard), / (commands and
  skills), the model (this session
  only), the mode (Shift-Tab), Stop and Send. ◷ opens earlier
  conversations read only; + starts a new one (/clear, asked first).
  Terminal in its header shows the terminal; Chat on the terminal's header
  goes back. Other agents show their terminal.
- **Setup checklist**: a card bottom right of the floor, "Finish setting up",
  lists what is missing for the parts that are on (jq, our status line, the
  Tickets hook, the office hook, the Jira site, a git-diff mod), each with its fix where the
  office can do it (copy `brew install jq`, Set site) and Hide. Gone once
  everything is done or hidden; the palette's "Show the setup checklist"
  brings hidden items back.
- **Prune branches**: the bottom bar's Prune button (dimmed outside a git
  repo) and a repo's ⋯ menu run `git fetch -p` and list the local branches
  whose remote branch is gone: name, short SHA, last commit subject, a
  checkbox each, Delete all / Cancel. A warning says gone isn't merged; the
  help says --no-track branches never show. The current branch, worktree
  branches and main/master/develop are listed as kept. Afterwards it lists
  `git branch <name> <sha>` for each deleted branch.
- **Claude Code side** (optional): `claude/statusline.sh` as the status line
  feeds the agent strip (in a project with its own status line, the strip
  reads the session transcript instead, without cost); `mods/jazz-office/ticket-hook.py` as a
  `UserPromptSubmit` hook feeds Tickets and, as a `PostToolUse` hook on Bash,
  sees `gh pr create` and marks the ticket done (keys in the command, else
  the agent's latest ticket). The panel lists open tickets, then a folded
  DONE list of the week's, each with its PR link. Under the key each card
  shows the ticket's title (a name given with Rename first, else the prompt):
  the PR's title, or one set by a tickets-file line { keys, at, title }.
  On Jira tools the same hook notes which keys are epics (issue type
  `hierarchyLevel` 1), and the panel leaves those out.
- **Art**: SVG characters (Ada, Bo, Cass, Dev, Ede, Fen, Gus × sit / type /
  doze / hand / wave), coffee machine, shelf; desks, monitors and couch are
  drawn from shapes.

## Watch out

- Every command is `jazz-office.<x>`; `office.<x>` reaches Herdr's original
  `office` mod. Only the rail copy listens (it is on screen in every
  arrangement).
- Layout options are written to `settings.json` (`layouts.jazz-office`) by
  the mod; there is no command for options.
- The last row of rooms stretches to the floor's bottom edge, except a
  folded wing (`floor/place.js`, `bottomRow`).
- The lounge is positioned up from the floor's bottom edge; the world is
  drawn exactly `worldH` tall for that.
- `overflow_y_scrollbar()` on the absolutely placed drawer card makes it
  invisible; use `overflow_y_scroll()`.
- The Jira site is per person (`data/jazz-office-jira.json`, `integrations/jira.js`);
  with none set, opening a ticket asks for it.
- Never call `.loop()` or `.frames()` directly: use `.map(pulse(...))` and
  `.map(ticks(...))` from `core/motion.js`, so the Animations option governs them.
  A loop keeps the whole window redrawing at about 30 fps while on screen.
- Colours: add palette keys in `core/theme.js` (`JAZZ` and the derived branch),
  never hex in `draw/*.js`. Art stays fixed.
- Collapse only works with the terminal at the bottom.
- The View changes window does not auto-refresh; its bar warns when files
  changed since shown (git-diff only watches in
  the tab on screen).

## Done when

- The layout switches with `layout.switch {"name":"jazz-office"}` and
  `herdr-app status` shows no errors; `herdr-app check mods/jazz-office`
  passes.
- Each space shows as a coloured wing with its repos and worktrees, and each
  agent sits at a desk in its worktree.
- An agent that asks a question stands up waving with its question in a
  bubble, and Y on its card answers it.
- An idle agent walks to the lounge; with Lounge set to Hidden it dozes at
  its desk.
- Terminal [Right] moves the terminal beside the floor and the rail to a
  full-width bottom bar; [Bottom] puts both back.
- Switching the system to light mode shows Jazz Light with pale wings.
- Clicking "N changed" opens the diff window for that worktree.
- Close shop (⌘⇧K) rolls the shutter down over the floor, then hides the
  terminal pane; Open shop shows it again and rolls the shutter up.

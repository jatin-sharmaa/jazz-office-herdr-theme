# Jazz Office: notes for changing the mod

How the mod is put together, for people (and agents) who want to change it.
What it looks like and what "done" means is in `RECIPE.md` at the repo root;
installing is in `README.md`.

Check every change with `herdr-app check <path to this folder>` and
`herdr-app status` (it lists runtime errors). The check writes
`gpui-kit.d.ts` and `jsconfig.json`; they are not part of the mod.

## Words on screen

- **wing**: a Herdr space. Say "space" only where it is Herdr's own word
  (its sidebar, `space.*` commands, text sent to agents about `hc`).
- **room**: a git repo inside a wing; a worktree is an alcove in it.
- **person** / **people**: who sits at a desk, so headcounts say "3 people".
  **agent** is the program: "Hire an agent", "End agent…".
- **desk**: the seat. "N desks ▾" is the picker that lists them.
- **Hire**: "+ Hire" on the bottom bar, "Hire…" on every other button and
  menu row (they all open the Hire dialog).

## Roles

One mod draws several parts of the layout. Each node of
`layouts/jazz-office.json` that uses it passes `props.role`. The table in
`roles/index.js` gives each role its `setup` (fields and inputs; runs under
`herdr-app check` too), `start` (timers and reads; skipped under check) and
`draw`. The code for each lives in `roles/floor.js`, `roles/bars.js`
(header, strip, rail) and `roles/dialogs.js`. A new role is a row there:

- `header`: title, tagline, counters, wing badges (`draw/header.js`).
- `claude`: the agent strip with context and usage rings (`draw/strip.js`).
  It reads `claude-status/<terminal>.json`, which only
  `claude/statusline.sh` writes. A project whose committed
  `.claude/settings.json` sets its own `statusLine` beats the user's, and
  that is on purpose: a project's own status line always wins. For agents in
  such projects (no file, or one more than 5 minutes behind the transcript)
  the strip reads the session transcript instead (`agents/transcript.js`):
  model, context and turn tokens from the last reply, branch from git, and
  the session and weekly limits and context scale from the other agents'
  status files. Cost is not in the transcript, so it shows "—" and is not in
  TODAY. The office hook notes each terminal's transcript in
  `claude-status/sessions/<terminal>.txt`; without it, the newest transcript
  in `~/.claude/projects/<folder as a slug>/`, but only while no other Claude
  agent works in that folder (else it could be theirs: no figures). Each
  read has a number (`claudeReadId`), so one replaced by Refresh is dropped
  and one that throws can't leave the strip stuck. Earlier versions
  overrode it with a SessionStart hook; `claude/keep-statusline.sh` is now
  the version that takes those overrides back out, and `install.sh` only
  refreshes it where it is already set up.
- `floor` (the default when no role is given): the office itself (`draw/floor.js`, `draw/desk.js`,
  `draw/card.js`, `draw/tickets-panel.js`, `draw/needs.js`, `draw/shutter.js`).
  Needs you (`office/needs.js`, `draw/needs.js`) is drawn on the floor's
  root by `needsDock`, outside the scrolling world, at the bottom of the left
  column (bottom left with no column). `needsBox` works out its height first
  so the Tickets panel stops above it; the list takes at most ~45% of the
  window, then scrolls. Rows: blocked agents and helpers (from
  `model.helpers`) by wing, longest wait first. Its buttons call `answer` /
  `armTrust` with `stay`, so nothing is focused. Every answer re-reads the
  screen first (`liveChoice` in `office/feeds.js`) and sends nothing if the
  prompt's fingerprint (question and command, `readAsk`) changed; a second
  click while one is on its way is ignored (`isSending`). Messages carry
  their agent (`tell` → `note` / `noteFor`): a card and a row show only
  their own. `noteSent` keeps "Sent Yes" on the row for `SENT_GRACE_MS`,
  then, if the same question is still up, says so. The command line is the
  agent's own status message (`hc get` → `status.msg`, "approve Bash: …",
  read in `readBlocked`), else the lines read off its screen.
- `rail`: the bottom bar (`draw/rail.js`, `draw/sforg.js`).
- `pane`: the terminal pane's header (`drawPane` in `draw/rail.js`; a
  Claude agent's has a Chat button); `foot`: the strip under the terminal.
- `chat` (`office/chat.js`, `draw/chat.js`, `agents/chat.js`,
  `agents/chat-read.pl`): the focused Claude agent as a conversation, in
  place of its terminal. The rail's `syncChatView` (every 300ms) selects
  `office-chat` or `office-work` in the `office-view` stack: the chat while
  the focused terminal is Claude and the `agent_view` option is Chat (the
  default). The chat copy reads every second: `chat-read.pl` (perl, which
  macOS has, with JSON::PP) finds the transcript like the strip does (the
  office hook's note, else the newest for the folder), reads only the bytes
  since the last offset (at most the last 3 MB the first time), and prints
  short events; transcript lines can be megabytes, so they never reach JS.
  Like the strip, it skips "the newest for the folder" while another Claude
  agent's pane is in the same folder. A focus change is followed before the
  busy check, a read that hasn't come back in 20s is dropped, and the
  question card goes as soon as the agent is no longer `blocked`.
  Then `hc read` gives the mode, effort and "working" line (`screenFacts`)
  and, while it is blocked, the question (`readAsk`, answered with
  `liveChoice` like the card). Typing goes through `deliverAsPerson` in
  `agents/send.js`: `hc send` run through `sh` without `HC_TERMINAL_ID`, so
  it arrives as typed (an `hc send` from the mod itself arrives wrapped as
  `<hc from="office">`, and a slash command in it would not run). Keys go
  through `deliverChatKeys` (Esc, Shift-Tab, the /model menu's walk). The
  model chip sends `/model`, reads Claude Code's menu, and picks a row
  with `s` ("this session only"): `/model <name>` would also change the
  person's default. Switching mid-conversation asks again ("the full
  history gets re-read"), and the chat shows that question too.
- + Add repo on this machine: the system folder picker always runs in the
  rail copy (`askPickRepo` sets shared `office.pickRepo`, the rail's
  `watchPickRepo` opens it). A popup that opened it closed as the picker
  came up and took the chosen folder with it. A repo already in the wing
  says so instead of doing nothing.
- Hire's folder (`hireFolderFor` in `office/agent.js`): from a worktree
  (an alcove, its ⋯ menu, a repo's "Hire into…" row, MAIN being the repo
  itself) or a repo chip in the dialog, that folder. From the wing (its
  Hire…, its ⋯ menu, the bottom bar, the palette): no folder, which is the
  home folder given outright, never the space's own folder.
- popups: the ⋯ menus, spaces and desks pickers (`draw/menus.js`), Hire
  (`draw/hire.js`), Standup (`draw/standup.js`), office name, new ticket and + Add repo
  (`draw/editors.js`), the diff window's bar (`draw/diffbar.js`), the
  Salesforce org picker (`draw/sforg.js`), Prune (`draw/prune.js`) and the
  Jira site editor (`integrations/jira.js`).

Each role is its own copy of the Office view. They talk through shared
state (`shared` / `setShared`). Every `jazz-office.<command>` (palette,
keys, toast actions) is handled by the **rail** copy only, in
`office/commands.js`, because the rail is on screen in every arrangement.
The rail does not run `tick()`; it has its own timers.

## Files

- `main.js`: the `Office` view (`init`, `tick`, `floorModel`, `render`...).
  `init` sets the fields every copy has, then runs its role's `setup` and
  `start` from `roles/`.
  At the end, `mix(Office, ...)` copies in the methods from `office/*.js`
  (`office/mix.js` throws if a name is defined twice). Inside those
  methods `this` is the Office.
- `office/*.js`: one file per area: `commands`, `layout` (layout options,
  floor collapse, terminal side, shutter), `tickets`, `brand`, `repos`,
  `diff`, `drag`, `helpers`, `home`, `claude-feed`, `hire`, `spaces`,
  `agent`, `perms`, `feeds`, `sforg`, `setup`, `store`, `update`.
- `version.js`: this package's `VERSION` and where to read the newest one.
- `draw/*.js`: everything drawn. `draw/ui.js` has the small shared pieces.
- Plain helpers (no `this`), by concern:
  - `core/`: what everything else leans on: `source.js` (Herdr's data, or
    demo data, and `look()`), `theme.js` colours, `text.js`, `scale.js`
    (imported first by `main.js`), `motion.js` (the Animations option),
    `collapse.js` (the layout tree and terminal side).
  - `floor/`: the office model: `people.js` (agents to people), `place.js`
    (where everybody stands), `seats.js`, `wander.js`,
    `props.js`, `screens.js`, `identity.js`, `rooms.js` / `wings.js` /
    `repos.js` (wings and repos), `filter.js`, `archive.js`,
    `spacenames.js`, `punch.js`.
  - `agents/`: reading and typing into agents' terminals: `ask.js`,
    `head.js`, `dirt.js`, `ps.js`, `process.js`, `send.js` (the only path
    that types), `quick.js`, `permissions.js`.
  - `integrations/`: outside tools: `jira.js`, `tickets.js`, `sforg.js`
    (Salesforce), `prune.js` (git branches), `setup.js` (what setup is
    missing).
  A helper imports others by relative path (`../core/text.js`); keep
  `office/` and `draw/` out of these folders' imports.
- `assets/`: `people/` (each cast member's poses, `<cast>-<pose>.svg`),
  `furniture/`, `ui/` (small icons), `rings/`. Referenced by full path,
  `mods/jazz-office/assets/...`.
- Kept at the root because paths outside the mod point at them:
  `icons/claude.svg` (`programs.json`), `ticket-hook.py` and
  `office-hook.py` (the Claude Code hooks in people's
  `~/.claude/settings.json`).

## Layout tree

`office-root` (column): `office-header` → `office-claude` (agent strip) →
`office-body`. With the terminal at the bottom, `office-body` is a column
of `office-top` (floor + `office-rail`) above `office-work-frame`, whose
`office-view` stack holds the chat (`office-chat`) and Herdr's terminal
tabs (`office-work`). A personal layout saved before the chat gets the
stack once (`chatStack` in `core/collapse.js`, from the rail). With the terminal on the right it is a row, and
`office-rail` moves to the root as a full-width bar. `sideLayout()` in
`core/collapse.js` builds both; it is applied with `layout.set`.

Layout options (Settings > Look: terminal side, lounge, tickets, header,
agent strip, card, Claude agents (chat or terminal), chat text, helpers, talk,
animations) live in `settings.json`. The office's own
controls write them with `setLayoutOption()` in `office/layout.js`, so the
office and Settings always agree. Don't keep these choices in shared state.

## Colours

`C` / `STATUS` in `core/theme.js` are filled by `applyTheme(theme())` at the top
of every render. With the Jazz themes the tuned `JAZZ` table is used;
other themes get colours derived from Herdr's named colours. **Don't add
hex literals to `draw/*.js`**: add a key to `JAZZ` and to the derived
branch, or to `ART` for paint on things in the room (couch, shutter, sign,
desk badges) that looks the same in every theme. `scripts/check.sh` fails
on a hex colour in `draw/` and runs `herdr-app check` on every mod. Don't use `"transparent"` as a colour; use
`.when(cond, el => el.bg(...))`.

The header, the strip and the bottom bar measure their own width
(`measure()` / `fits()` in `draw/ui.js`) and drop their least needed parts
in a narrow window instead of clipping the right end. Each draw function
says what goes first. Widths are in zoomed points, not screen pixels.

Small round shapes (the rings) are SVGs (`assets/rings/ring-<1..100>.svg`), not
paths: `paint_path` has no anti-aliasing.

## Wings, desks and the lounge

- Wings are Herdr spaces, each with its own colour (`RUGS` in `floor/rooms.js`).
  The wing name is a drag handle (`drawWingHead` in `draw/floor.js` →
  `pressRoom` / `overRoom` / `moveRoom` in `office/drag.js`), which runs
  `space.move` (index is 1-based). The ⋯ menu's Move up / Move down use
  `moveSpaceBy`.
- A folded wing or repo keeps its idle and done people (`lounging` in
  `main.js`), so they still sit in the lounge.
- The lounge has no chatter. Only unread agents (Herdr status `done`) speak,
  one at a time (`UNREAD_TURN_MS`), with the time since `agent.since`.
  Clicking the bubble focuses that agent.
- Desk kinds (`deskKind` in `draw/desk.js`): Claude (`agent.app ===
  "claude-code"` or a `claude*` program) gets a terracotta trim and the
  spark badge; a shell gets a steel front and `>_`; other agents get their
  program icon or initial.

## The shutter

`draw/shutter.js`, drawn last on the floor root. Shared `office.shutter`
true = down; it persists. The panel's `top` transitions between `-height`
and `0`, and while down it swallows clicks and scroll. Toggles: the rail's
Close shop / Open shop, `jazz-office.shutter` (⌘⇧K), the sign's button, a
click on the bottom bar.

The terminal pane is Herdr's, so the mod can't draw over it.
`syncShutterTerminal` in `office/layout.js` (rail timer, 200ms) runs
`layout.hide office-work-frame` 1150ms after closing (once the roll has
finished) and `layout.show` at once on opening.

## Other features

- **Brand**: title and tagline come from `data/jazz-office-brand.json`
  (shared `office.brand`), then the layout's props, then the defaults in
  `draw/header.js`.
- **Quick actions** (`agents/quick.js`): type a prompt into an agent through
  `deliver` in `agents/send.js`. Overrides in `data/jazz-office-actions.json`,
  re-read every 20s.
- **Jira site** (`integrations/jira.js`): per person, in `data/jazz-office-jira.json`,
  shared as `office.jira`.
- **Helpers and Talk by default** (`applyHelperDefault` in
  `office/perms.js`, every floor tick): the layout options set how many
  helpers each top-level agent may start (default 2) and whom it may message
  (default `space`, shown as Wing); a change on the agent's card wins.
- **Office hook** (`office-hook.py`, a Claude Code hook on SessionStart and
  UserPromptSubmit): reads the agent's `office.*` labels with `hc get` and
  adds its rules to its context (at start, then only when they change),
  plus the go-home instruction for a helper. When the floor's setup check
  sees it in `~/.claude/settings.json`, `hookTells()` is true for Claude
  agents and the office types neither the permission notice nor the
  go-home notice into them. Other agent programs still get both typed.
- **Standup** (`office/standup.js`, `agents/standup.js`, `draw/standup.js`):
  one list of agents grouped by wing (not helpers, not archived wings; idle
  and done ticked at first; a wing's box ticks all of it) and two tabs. *Give a job* types one line into
  each. *Ask for status* starts a round (shared `office.standup`: round id,
  time, who was asked) and asks each agent to answer with
  `hc label $HC_TERMINAL_ID office.standup=<round> office.standup.did=…
  office.standup.next=… office.standup.blocked=…`. The board reads those
  labels; the round id keeps an older answer from showing. An agent that
  answers in words instead shows what it printed after the question
  (`screenAfterAsk`, then `lastWords`). The floor posts one toast when all
  have answered, or after five minutes. Copy summary puts it on the
  clipboard as plain text. Each answer's Reply opens one shared box
  (`standupReplyInput`) under it; Enter types it into that agent only, and
  what was sent stays under the answer as YOU for this round.
- **Going home** (`office/home.js`): a helper says it is finished with
  `hc label $HC_TERMINAL_ID office.done=1`; Send home closes its terminal.
- **Salesforce org** (`integrations/sforg.js`, `office/sforg.js`, `draw/sforg.js`): the
  nearest `sfdx-project.json` above the focused terminal; default from
  `.sf/config.json`; rail timer, 2s.
- **Prune branches** (`integrations/prune.js`, `office/prune.js`, `draw/prune.js`): the
  rail's Prune button (off when the focused terminal isn't in a git repo;
  rail timer, 2s), a repo's ⋯ menu and `jazz-office.prune` open the dialog
  (role `prune`). It runs `git fetch -p` and lists branches whose upstream
  is `[gone]` (for-each-ref, not `git branch -vv | awk`, which also matches
  commit subjects); a failed fetch stops it. Never deleted: the current
  branch, any worktree's, main/master/develop, one tracking a remote the
  fetch didn't update, one that moved since the preview (checked again
  before `git branch -D`). The result lists `git branch <name> <sha>` to
  restore each.
- **Terminal menu**: the layout's `terminal_menu` is `mods/jazz-menu`, a copy
  of Herdr's shipped `menu` with Copy (when there is a selection) and Paste.
  When Herdr updates its `menu`, compare and carry the changes over.
- **Today's cost** (`readCostToday` in `office/feeds.js`): each status file's
  `cost` is a session total, so the header shows it minus a per-terminal
  baseline (local storage `office.cost.v1`), not the raw totals.
- **Setup checklist** (`integrations/setup.js`, `office/setup.js`,
  `draw/setup.js`): a card bottom right of the floor listing what is missing
  for the parts that are on: jq, our status line, the Tickets hook, the office hook, the Jira
  site, a git-diff mod. The floor reads the machine with one shell run, at
  start and every minute. Hidden items are kept in
  `data/jazz-office-setup.json` (shared `office.setupHidden`);
  `jazz-office.setup` brings them back. Never shown in demo mode or while
  the card is open.
- **Update check** (`office/update.js`, `draw/update.js`,
  `core/versions.js`): the rail reads `version.js` from GitHub's `main`
  (`LATEST_URL`) at start and then hourly, at most once a day per success.
  State is `data/jazz-office-update.json` (`checked`, `latest`, `told`,
  `hidden`), written with `writeTextFile`'s expected text so only one copy
  posts the toast. `data/jazz-office-source.json` is where `install.sh` ran,
  for the command the popup shows. Shared `office.update` feeds the header
  chip; `updateNow()` drops it once this copy's `VERSION` caught up.
  The popup's Update with Claude (`updateWithAgent`, only when the source
  folder is known) starts a Claude agent there with `tab.new` and
  `updateTask` as its first message; the agent follows the repo's CLAUDE.md.
  The bottom bar's Check for updates (`updateButton` in `draw/rail.js`)
  opens the popup with a fresh read, or "Update 0.x" once one is known.
  Commands: `jazz-office.update` (toast, chip) and `jazz-office.updateCheck`
  (palette: reads now). **Raise `VERSION` with every change meant for
  people**; `scripts/check.sh` warns when you didn't.
- **Review toasts** (`watchFinished` in `office/diff.js`): an agent that
  finishes with uncommitted files posts "Review <name>'s changes".

## Demo mode and the preview image

`jazz-office.demo` swaps in fake agents, spaces and panes from
`core/source.js`. Reads of personal shared values (brand, repos, wingRepos,
wingFold, costToday, tickets, the agent strip, the Salesforce org) go
through `look(key)`, which returns made-up values in demo mode. **New
display reads of personal data must use `look()`**, or they leak into
screenshots.

To remake `preview.png`: turn demo on, `herdr-app do layout.hide --id
office-work-frame`, `herdr-app shot preview.png`, then `layout.show` the
frame and turn demo off.

## Tests

`tests/chat.test.mjs` (at the repo root, `node --test tests/`; `scripts/check.sh`
runs it) checks how the chat reads Claude Code: the footer (mode, effort,
working line), the `/model` menu, approval prompts, questions with choices
and the transcript reader. The screens in `tests/fixtures/` are real ones
copied from Claude Code. When an update changes a screen and the chat stops
reading it, copy the new screen in with `hc read <agent> --lines 40`, see the
test fail, then fix the reading in `agents/chat.js` or `agents/ask.js`.

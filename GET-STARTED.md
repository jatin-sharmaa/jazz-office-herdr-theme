# Get started with Jazz Office

A Herdr layout that shows your coding agents as staff of a 1920s jazz-club
office. Each space is a wing, each repo a room, each agent a person at a desk.
This page walks you through what to do after installing, what to configure,
and everything the office can do.

![Jazz Office](preview.png)

```sh
./install.sh
```

Run it from this folder. It asks before each optional extra, backs up anything
it changes, and is safe to run again. To update later: pull, then
`./install.sh --update`.

**Contents:** [After install](#after-you-install) ·
[Configure](#what-to-configure) · [Features](#everything-the-office-does) ·
[Shortcuts](#keyboard-shortcuts) ·
[Requirements and undo](#requirements)

## After you install

The installer copies files and merges settings. These are the things it can't
do for you. The office lists the ones it can see are missing (jq, the status
line, the Tickets hook, the office hook, the Jira site, a git-diff mod) in a
**Finish setting up** card on the floor; Hide removes an item (Hide all, the
lot), and "Show the setup checklist" in the command palette brings them back.

### Must do

- [ ] **Read the `!` lines in the installer's output.** Each is a file of yours
      that differs from this package and was left alone: a mod, theme,
      template or `~/.claude/statusline.sh`. Keep yours, or run
      `./install.sh --update` to replace it (the old copy is backed up).
- [ ] **Switch to the layout** if you didn't at the end: ⌘⇧L in Herdr cycles
      layouts, or `herdr-app do layout.switch --name jazz-office`.
- [ ] **Check that Herdr is happy:** `herdr-app status` shows no errors. If the
      office doesn't appear, restart Herdr.
- [ ] **Restart your Claude Code sessions**, only if you added the agent strip,
      the Tickets hook or the office hook. Sessions that were already open don't pick them up;
      new ones do.

### If you added the Claude Code extras

- [ ] **Install `jq`** if it was missing (`brew install jq`), then run
      `./install.sh` again: without jq it didn't set the status line, so the
      agent strip stays empty until it does.
- [ ] **Pick a status line.** If the installer said Claude Code already has
      one, decide which you want. To use this one, set the `statusLine` it
      printed in `~/.claude/settings.json`.
- [ ] **Set your Jira site.** Click the small **JIRA** in the Tickets panel, or
      "Set the Jira site" in the command palette. Saved for you only.

### If you added the presets

- [ ] **Check the templates' permission mode.** `implementer`, `tester` and
      `quickfix` start Claude Code in auto permission mode. If your team uses
      another, change `command` in each file in `~/.config/herdr-core/templates/`.
- [ ] **Check they're there:** `hc templates` lists the templates; **+ Hire**
      in the bottom bar shows the Claude presets.

### Optional

- [ ] **Add a `git-diff` mod for View changes.** It isn't part of this package
      and doesn't ship with Herdr. Without one in `~/.config/herdr-app/mods/`,
      the View changes window has nothing to show.
- [ ] **Install the Salesforce CLI (`sf`)**, only for Salesforce projects: it
      shows and switches the default org in the bottom bar.
- [ ] **Name your office:** click the title in the header.
- [ ] **Pick your look** in Settings › Look (see [below](#settings--look)).
- [ ] **Add your own quick actions** (see [below](#quick-actions)).
- [ ] **Learn the [shortcuts](#keyboard-shortcuts).**

### Quick check that it works

- [ ] Your spaces appear as coloured wings with their repos, and each agent
      sits at a desk.
- [ ] An agent that asks you something stands up waving with its question in a
      bubble; Y on its card answers.
- [ ] An idle agent walks to the lounge (with the lounge hidden, it dozes at
      its desk).
- [ ] Switching macOS to light mode shows Jazz Light with pale wings.

## What to configure

Most of the office works with no setup. These are the choices that are yours.

### Your Jira site

The Tickets panel links each key to its Jira issue, so it needs your site.
Click the small **JIRA** in the Tickets panel, or run "Set the Jira site" from
the command palette. Until it's set, opening a ticket asks for it. Saved for
you only, in `data/jazz-office-jira.json`.

### Your office's name

The header says "JAZZ INCORPORATION — creating PRs since 2015" until you
change it. Click the title, or run "Rename the office" from the palette. Saved
for you only, in `data/jazz-office-brand.json`. The team default is `title` /
`tagline` in the layout's `office-header` props.

### Quick actions

The agent card has buttons that type a ready prompt into that agent: Run
tests, Review changes, Commit, Open PR, Summarise. Add your own in
`~/.config/herdr-app/data/jazz-office-actions.json`:

```json
[{ "label": "Lint", "prompt": "Run the linter and fix what it finds." }]
```

### Hire presets and helper templates (optional)

The **Hire** menu can offer Claude · Sonnet, Claude · Haiku (quick fixes),
Claude · Plan first and Claude · Reviewer (Opus, review only), from
`~/.config/herdr-app/programs.json`. The helper templates `reviewer`,
`implementer`, `tester` and `quickfix` live in `~/.config/herdr-core/templates/`;
three of them use Claude Code's auto permission mode, so change `command` in
each if your team uses another.

### Claude Code agent strip (optional)

The strip under the header shows the focused Claude agent's context, limits
and cost. It's fed by `~/.claude/statusline.sh`, set as `statusLine` in
`~/.claude/settings.json`, and needs `jq`. If you already had your own status
line, the installer left it alone: you pick one. A project that sets its own
status line in its `.claude/settings.json` keeps it: for agents in that
project the strip reads the session's transcript instead, so it shows their
context, tokens and branch, but not their cost, and they don't count towards
TODAY. Session and weekly limits are your account's, so they show while any
other agent runs our status line.

### Claude Code Tickets hook (optional)

Hooks (`mods/jazz-office/ticket-hook.py`) put the Jira keys your agents work
on in the Tickets panel. They see three things:
- the prompts you type (`UserPromptSubmit`), for the keys you name;
- every Bash command an agent runs and its output (`PostToolUse` on Bash), to
  spot `gh pr create` and mark the ticket done;
- replies from Jira tools (`PostToolUse` on Jira MCP tools), to leave epics out.

Nothing leaves your machine: the hook only appends lines to
`data/office-tickets.jsonl` in Herdr's home.

### Claude Code office hook (optional)

Each agent may start helpers and message other agents as Settings › Look ›
Helpers and Talk (or its card) allow. Without this hook the office types
those rules into the agent's prompt, so they show up in your conversation.
With it (`mods/jazz-office/office-hook.py`), Claude Code adds them to the
agent's context instead:
- when a session starts (`SessionStart`), and
- before a prompt (`UserPromptSubmit`), only when they changed since.

It reads the agent's `office.*` labels with `hc get`; a helper is also told
how to ask to go home. It also notes the session's transcript path in
`claude-status/sessions/`, for the agent strip, and keeps a small state file
per session in your temp folder. Other agent programs (no hooks)
still get the rules typed in.

### Settings › Look

With Jazz Office shown. Defaults in **bold**. The office's own buttons
(Terminal Bottom | Right, the lounge and Tickets toggles) change the same
settings.

| Setting | Choices | What it does |
| --- | --- | --- |
| Terminal | **Bottom** · Right | Where the terminal sits next to the floor. With Right, the rail becomes a full-width status bar at the bottom. |
| Desk size | **Normal** · Small · Smaller | How big the floor is drawn: desks, people and their names. Smaller fits more desks in a row. |
| Lounge | **Compact** · Hidden | The lounge above the Tickets panel, or none: idle agents doze at their desks. Also "Show or hide the lounge" in the palette. |
| Tickets panel | **On** · Off | The Jira keys your agents are working on, in the left column. |
| Header | **Full** · Compact | Full: title, tagline and big counters (74px). Compact: one 48px line, counters as pills. |
| Agent strip | **On** · Off | The focused Claude agent's context, limits and cost under the header. |
| Agent card | **Drawer** · Floating | Drawer docks on the floor's right edge and the floor moves aside. Floating sits over the floor. |
| Claude agents | **Chat** · Terminal | Chat: a Claude agent shows as a conversation where its terminal was. Terminal: as it runs. |
| Chat text | Small · **Normal** · Large · Larger | The size of the chat's text. A− and A+ in the chat's header change it too. |
| Update check | **On** · Off | Once a day, read Jazz Office's version from GitHub; when a newer one is out, a toast and an Update chip in the header show how to update. |
| Helpers | Off · **2** · 4 · 6 | How many helper agents each agent may start with `hc run`, unless its card says otherwise. |
| Talk | Off · Family · **Wing** · Anyone | Who each agent may message with `hc send`, unless its card says otherwise. Family: its parent and helpers. |
| Animations | Full · **Calm** · Off | Calm saves battery: people stay still unless they need you (they still wave), and desk screens change every few seconds. Full moves everything, which keeps Herdr redrawing about 30 times a second. Off: nothing moves. |

## Everything the office does

Each Herdr space is a coloured **wing**, each git repo a **room** inside it,
each worktree an **alcove**, and every agent sits at a **desk** with a monitor
that shows what it is doing. How a person looks tells you their state:

| State | What you see |
| --- | --- |
| **Working** (green) | At the desk, typing. The monitor shows the running command, such as `git` or `npm test`, or lines of code scrolling by. |
| **Needs you** (amber) | Stands at the front of the room waving, with the question in a speech bubble. Its card opens with Y / N / words buttons; Y, N and S work while the card has focus. |
| **Done or idle** | Walks to the lounge: the couch, the coffee machine, the bookshelf. The desk says "in the lounge" and shows Zzz. |

**The office floor.** One framed wing per Herdr space, in a six-tone club
palette: felt, burgundy, brass, teal, plum and olive.
- Inside a wing, repo rooms in a grid of up to three columns; a repo spans one
  column per worktree.
- The main checkout and each linked worktree show the branch, ahead/behind and
  an "N changed" chip.
- Agents without a repo sit in a "NO REPO" room.
- The floor shrinks to fit a short pane and grows back when there's room.

**Desks.** Every agent and terminal gets a desk with a monitor.
- A Claude Code desk has a terracotta trim and Claude's spark on its front; a
  plain terminal a steel front with `>_`; another agent its program's icon.
- Click a desk to focus that agent's pane; double-click (or ⌘⇧I) to open its
  card.
- Drag a desk to another wing to move its terminal there.
- Home desks stick: a new agent takes the next free seat in its wing.

**The lounge.** Where idle and finished agents go.
- Nobody chats. Only an agent that finished while you were elsewhere speaks:
  "I'm done, you haven't looked · 12m". Click the bubble to open its terminal.
- Several unread agents take turns; once you've looked, they go quiet.
- Idle people of a folded wing still sit in the lounge.

**Header.** Rockwell title and tagline, the counters and your wings.
- QUESTIONS, UNREAD, WORKING and IDLE counters. QUESTIONS (waiting on you)
  and UNREAD (finished, not looked at yet) light up; click one to show only
  those agents.
- A pill per wing with its status, people and repos, and `+` for a new wing.
- Today's Claude cost for all agents, and a clock. The filter box is in the
  bottom bar.

**Agent strip** (optional). The focused Claude agent at a glance.
- Name and model; context, session and weekly limit rings.
- A turn progress bar, the branch, last commit, and staged / modified /
  unpushed counts.
- Cost and tokens for the session.

**Agent card.** Everything about one agent: double-click its desk or press ⌘⇧I.
- Status, clock, tab, look, hire and talk permissions, branch, changes and
  context.
- Quick actions that type a ready prompt into the agent: Run tests, Review
  changes, Commit, Open PR, Summarise (disabled while it asks you).
- End agent.

**Tickets panel.** The Jira keys your agents are working on.
- Filled by the Claude Code hook from the prompts you send; add keys by hand
  with **+ Add**.
- Each ticket shows which agents have it and how long ago. Its ⋯: Open in
  Jira, Rename, Pin, Open PR, Mark done / Reopen, Remove (it comes back if
  mentioned again). Tickets done this week fold into a DONE list.
- **Clear** (press twice) empties the panel, like "Clear all tickets" in the
  palette.
- No Jira access needed: the site is only used to open links.

**Needs you.** At the bottom of the left column, under Tickets, every agent
and helper waiting on you, grouped by wing, longest wait first. It stays in
view however far you scroll the floor (with no left column, it sits bottom
left).
- Each row shows the question and the command, with **Yes**, **No**,
  **Always…** (asks you to confirm) and **Open chat**. The keys each button
  sends are written under it.
- Yes, No and Always answer in place: the terminal stays on the agent you
  are working with. The row goes once the agent stops asking.
- With sending to agents off, or a question the office can't read, the row
  only has Open chat. The header folds the panel.

**Chat.** Click a Claude agent and its conversation shows where its
terminal was; the terminal keeps running underneath.
- Your messages, its replies, and each step it took (read a file, ran a
  command, edited a file) as a row; click a row for the command or what
  came back. An edit shows its lines added and removed (+12 −3), and opens
  in colour: removed lines on red, added on green.
- A question it asks shows as a card with **Yes**, **Always…** (asks you to
  confirm) and **No**. A question with choices shows its options as
  buttons, one question at a time: pick one answers at once; pick any is
  ticked, then **Next**; at the end **Submit answers**. To write your own
  answer, the card opens the terminal. Questions the office can't read go
  to the terminal.
- The box: **+** adds a file (`@`), **/** lists commands and your skills,
  the model chip switches the model for this conversation only (never your
  default), the mode chip goes to the next mode (like Shift-Tab), and
  **Stop** (Esc) shows while it works.
- ◷ lists earlier conversations in this folder, read only. + starts a new
  one (`/clear`), after asking.
- **Terminal** in the header shows the terminal, **Chat** on the
  terminal's header comes back. Commands that open a menu of their own
  (`/config`, `/permissions`, `/resume`) show the terminal. Replies word
  by word are not possible in the chat.
- **▣** adds the image on your clipboard (copy a screenshot first:
  Cmd-Ctrl-Shift-4). It is saved in Herdr's `data/chat-images` folder
  (kept a week) and the message points Claude to it; your bubble shows
  "1 image". Up to five in one message; ✕ on a chip takes one off.
- Shells and other agents always show their terminal.

**Worktrees.** New and Remove worktree dialogs (the `jazz-worktree` mod).
- Checkouts go in `<main checkout>/.claude/worktrees/<branch>`, fetching
  origin first.
- A worktree's ⋯: Hire…, terminal here, View changes, Remove worktree.
- A repo's ⋯: + New worktree…, Prune gone branches…, Fold into one strip,
  Remove from wing (your files stay).

**View changes.** A diff window for any checkout.
- Click "N changed", or a worktree's ⋯ › View changes, or ⌘⇧C for the focused
  agent.
- Uncommitted, or against the base branch; Refresh and Close. It warns when
  files changed since shown.
- When an agent finishes with uncommitted files, a toast "Review <name>'s
  changes" opens it.
- Needs a `git-diff` mod (not bundled).

**Hire and Standup.** Start agents, ask them how it's going, and brief
everyone who is free.
- **+ Hire** (⌘⇧N) lists the agents you have installed, plus the Claude
  presets if you added them.
- **Standup** (⌘⇧S) lists your agents under their wings, with the idle and
  finished ones ticked (helpers aren't listed; a wing's box ticks all of it). Needs sending
  turned on in the layout.
  - **Ask for status**: each picked agent says what it did, what's next and
    what blocks it. The answers fill in as a board, blockers in red, and a
    toast says when everyone has answered. **Reply** on an answer writes to
    that agent alone (Enter sends). Copy summary gives you the board as text
    to paste into a chat.
  - **Give a job**: types the same line into each picked agent.

**Helpers and going home.** Agents can start helper agents with `hc run`.
- Each agent may start as many as Settings › Look › Helpers allows (default
  2), and message whom Talk allows (default: agents in its wing); helpers get
  neither by default. With the office hook, Claude agents learn these rules
  without anything typed into their prompt.
- A finished helper asks to go home: its desk says "Done · can I go home?" and
  a toast asks you.
- **Send home** closes its terminal and tells its parent; **Not yet** keeps it.
  Nothing closes without your press.

**Wings.** Arrange and tidy your wings.
- Drag a wing by its name onto another to move it, or Move up / Move down in
  its ⋯; the sidebar and ⌃1–⌃9 follow.
- A wing's ⋯: Show this wing, Hire…, + Add repo…, Rename…, Move up / down,
  Archive, Close wing… (ends its terminals). Fold a wing to just its strip;
  it unfolds if someone in it needs you.

**Closing the shop.** Roll a metal shutter down over the floor.
- Close shop in the bottom bar or ⌘⇧K; the terminal pane hides too.
- The sign says how many agents are still working and how many need you.
- Agents keep running; the shutter remembers its state across restarts.

**Salesforce default org.** Like VS Code's status bar, in Salesforce projects.
- The bottom bar shows the project's default org; click it for a quick pick to
  switch.
- Authorize an org or Dev Hub, create a scratch org, and remove deleted or
  expired orgs.
- Needs the Salesforce CLI; nothing shows outside a Salesforce project.

**Prune branches.** Clean up local branches whose remote branch is gone.
- **Prune** in the bottom bar (for the focused terminal's repo), a repo's ⋯, or
  the command palette.
- It runs `git fetch -p`, then lists the branches; nothing is deleted until you
  confirm. The current branch, any worktree's, and main / master / develop are
  never deleted, and the result lists how to restore each.

**Terminal menu.** Right-click a terminal for **Copy** (when text is
selected) and **Paste**, plus Herdr's own items. If a program takes the mouse,
Shift+right-click still opens it.

**Office peek.** Herdr's peek, with **Promote to desk**: look at a terminal
without switching to it, and give it a desk on the floor.

**Themes.** Jazz and Jazz Light, following macOS.
- Jazz: near-black green, cream text, orange accent. Jazz Light: cream paper,
  espresso ink.
- With any other Herdr theme, the office derives its colours from that theme.

**Battery-friendly by default.** Animations are Calm unless you choose Full.
- Any looping animation makes Herdr redraw the whole window about 30 times a
  second.
- Measured on one Mac: about 40% CPU with Full, about 15–20% with Calm or Off
  while two agents were working.

## Keyboard shortcuts

They work only in this layout. If you already used one of these keys for
something else, the installer kept yours.

| Key | Does |
| --- | --- |
| ⌘⇧N | Hire an agent |
| ⌘⇧S | Standup |
| ⌘⇧C | View changes of the focused agent |
| ⌘⇧O | Collapse the floor (terminal at the bottom) |
| ⌘⇧T | Tickets panel |
| ⌘⇧R | Terminal side |
| ⌘⇧I | Agent card |
| ⌘⇧K | Close or open shop |
| ⌘⇧L | Cycle layouts (Herdr) |

## Requirements

| Needs | For |
| --- | --- |
| Herdr, with `herdr-app` on your PATH | everything |
| git | repo rooms, worktrees, changes |
| python3 | the installer, to merge settings files |
| jq (optional) | the Claude Code agent strip |
| Salesforce CLI, `sf` (optional) | the default org in Salesforce projects |
| A `git-diff` mod (optional) | the View changes window |
| Rockwell font (comes with macOS) | the header; elsewhere another serif |

**What it runs and reads.** The mods run:
- `git`: status reads take no locks; the worktree dialog fetches, adds and
  removes worktrees when you ask; **Prune** fetches, then deletes local
  branches whose remote branch is gone, after you confirm;
- the Salesforce CLI `sf`, to list and open orgs;
- `/bin/ps` to show what a desk is running, `open` for Jira links, `sh` to
  read the agent-strip files and run small git scripts, `perl` to read
  session transcripts for the chat, and `hc` to read, answer and message
  agents.

They read Herdr's home and `~/.claude` (its settings, for the setup
checklist, and session transcripts, for the chat and the agent strip). The only network
use is `git fetch` and `sf`, and only when you ask for them.

## Undo or update

Everything the installer changed is backed up in
`~/.config/herdr-app/backups/jazz-office-<time>/`.

**To update:** pull the new version and run `./install.sh --update`. The
office tells you when there is one: a toast, and an **Update** chip in the
header that shows the command for your copy. Files of
yours that differ are replaced only with `--update`, and backed up first. Your
own files in `~/.claude` and the helper templates are replaced only while you
haven't edited them.

| Installer option | |
| --- | --- |
| `--yes` | install every extra without asking |
| `--core` | only the layout, themes, mods and shortcuts |
| `--update` | replace files from an older copy (backed up first) |
| `--no-switch` | don't offer to switch the layout at the end |
| `--uninstall` | remove Jazz Office (backed up first) |

**To remove Jazz Office**, run `./install.sh --uninstall`. It takes out the
layout, themes and mods, the `layout:jazz-office` shortcuts, the Hire presets,
the Claude Code status line and hooks it added, the office's data files, and
the templates and status line script while you haven't changed them. Everything
is backed up first, and files you edited are left in place. It asks first;
without a terminal (as when Claude runs it for you) pass `--yes` as well, or
it removes nothing.

---

The screenshot is from the demo floor: the people, repos and tickets in it are
made up.

# Jazz Office for Herdr

A Herdr layout that shows your coding agents as staff of a jazz-club office.
New here? Read `GET-STARTED.md`: the after-install checklist,
what to configure, and every feature explained. See `RECIPE.md` for what it
does and `preview.png` for how it looks. To change
the mod, start with `mods/jazz-office/NOTES.md`.

## Requirements

- **Herdr** (the desktop app), with its `herdr-app` command on your PATH.
- **git** and **python3** (the installer merges settings files with it;
  macOS has both once the Xcode command line tools are installed).
- Optional:
  - `jq`, for the Claude Code agent strip.
  - The Salesforce CLI (`sf`), for the default org in Salesforce projects.
  - A `git-diff` mod in `~/.config/herdr-app/mods/`, for the View changes
    window. It is not part of this package and does not ship with Herdr.
- The header uses the Rockwell font (comes with macOS); elsewhere it falls
  back to another serif.

## Install

```sh
./install.sh
```

It checks the requirements, copies the layout, themes and mods into Herdr,
adds the shortcuts to `keys.json` (a key you already use is kept), then asks
about each optional extra: the Hire presets, the helper templates, and the
Claude Code agent strip, Tickets hook and office hook. Last it checks the mods
and offers to switch Herdr to the layout.

It never overwrites anything of yours that differs: it says so and leaves it.
(One exception: `~/.claude/hooks/keep-statusline.sh`, where it was set up
before, is refreshed on every run; the old one is backed up.)
Anything it does change is backed up first in
`~/.config/herdr-app/backups/jazz-office-<time>/`. Running it again is safe.

| Option | |
| --- | --- |
| `--yes` | install every extra without asking |
| `--core` | only the layout, themes, mods and shortcuts (and no layout switch) |
| `--update` | replace files from an older copy of this package (backed up first) |
| `--no-switch` | don't offer to switch the layout at the end |
| `--uninstall` | remove Jazz Office: everything it added, backed up first |

**To update**, pull the new version and run `./install.sh --update`. Your own
files in `~/.claude` and the helper templates are replaced only while you
haven't edited them.

**To remove it**, run `./install.sh --uninstall` in a terminal (it asks
first). Without a terminal, as when Claude runs it for you, add `--yes`:
otherwise it removes nothing.

**After installing**, go through the checklist in `GET-STARTED.md`: the few things the
installer can't do for you (Jira site, restarting Claude Code sessions,
files it left alone). If you install by asking Claude, it gives you that
list, trimmed to what applies.

**By hand** (Herdr's home is `~/.config/herdr-app`):

1. Copy `layouts/jazz-office.json` to `~/.config/herdr-app/layouts/`.
2. Copy `themes/jazz.json` and `themes/jazz-light.json` to
   `~/.config/herdr-app/themes/`.
3. Copy `mods/jazz-office`, `mods/jazz-worktree`, `mods/office-peek` and `mods/jazz-menu` to
   `~/.config/herdr-app/mods/`. If a folder with that name exists, stop and
   rename first: don't overwrite someone's mod.
4. Merge `keys.json` into `~/.config/herdr-app/keys.json` (add the
   `layout:jazz-office` section; those keys only act in this layout).
5. Run `herdr-app check ~/.config/herdr-app/mods/jazz-office`, then
   `herdr-app do layout.switch --name jazz-office`
   (or ⌘⇧L to cycle layouts).

## Optional: Claude Code extras

`install.sh` sets these up when you say yes; by hand:

- **Agent strip** (context, limits and cost under the header): use
  `claude/statusline.sh` as Claude Code's status line. Copy it to
  `~/.claude/statusline.sh` (needs `jq`) and in `~/.claude/settings.json`:
  `"statusLine": { "type": "command", "command": "~/.claude/statusline.sh", "refreshInterval": 15 }`
- **Tickets panel** (Jira keys your agents are working on): add the hook to
  `~/.claude/settings.json`, on prompts (the keys you name) and after Bash and
  Jira tools (a created PR marks the ticket done; epics are left out):
  `"hooks": { "UserPromptSubmit": [ { "hooks": [ { "type": "command", "command": "~/.config/herdr-app/mods/jazz-office/ticket-hook.py", "timeout": 5 } ] } ], "PostToolUse": [ { "matcher": "Bash|mcp__.*([Aa]tlassian|[Jj]ira).*", "hooks": [ { "type": "command", "command": "~/.config/herdr-app/mods/jazz-office/ticket-hook.py", "timeout": 5 } ] } ] }`
  Then set your Jira site: the small "JIRA" in the Tickets panel, or
  "Set the Jira site" in the command palette (saved for you only).
- **Office hook** (agents learn their helper and talk rules without them
  being typed into their prompt): in `~/.claude/settings.json`,
  `"hooks": { "SessionStart": [ { "hooks": [ { "type": "command", "command": "~/.config/herdr-app/mods/jazz-office/office-hook.py", "timeout": 5 } ] } ], "UserPromptSubmit": [ { "hooks": [ { "type": "command", "command": "~/.config/herdr-app/mods/jazz-office/office-hook.py", "timeout": 5 } ] } ] }`

## What it runs

The mods run `git` (status reads without taking locks; the worktree dialog
also fetches, adds and removes worktrees when you ask it to; Prune fetches,
then deletes local branches whose remote branch is gone once you confirm),
`sf` (Salesforce orgs), `/bin/ps` (to show what a desk is running), `open`
(Jira links) and `sh` (to read the agent-strip files and run small git
scripts, and the worktree dialog asks a remote machine's shell for its home
folder; `powershell.exe` on Windows), `perl` (to read session transcripts
for the chat), and `hc` to read, answer and message agents (the chat types
what you write into the agent). They read Herdr's home (`claude-status/`,
`data/office-tickets.jsonl`) and `~/.claude`: its settings, for the setup
checklist, and session transcripts, for the chat and for the agent strip of
a project with its own status line. The only network
use is `git fetch` and `sf`, when you ask for them.

The Tickets hook sees the prompts you type, the Bash commands your agents run
with their output, and Jira tool replies; it only writes to
`data/office-tickets.jsonl`.

## Your office's name

Click the title in the header (or run "Rename the office" from the command
palette) to set your own title and tagline. It is saved for you only, in
`~/.config/herdr-app/data/jazz-office-brand.json`. The team default is the
`title` / `tagline` in `office-header`'s props in the layout.

## Agent presets (optional)

**Hire menu** (`programs.json`): Claude · Sonnet, Claude · Haiku (quick
fixes), Claude · Plan first (plans before editing), Claude · Reviewer (Opus,
review only). Merge the entries under `programs` into
`~/.config/herdr-app/programs.json` (create it if missing). They use the Claude
icon in `mods/jazz-office/icons/` (from Herdr's built-in agents mod, Apache 2.0).

**Helper templates** (`templates/`): `reviewer` (Opus, plan mode, read-only),
`implementer` (Opus), `tester` (Sonnet), `quickfix` (Haiku). Copy them to
`~/.config/herdr-core/templates/`. `hc templates` lists them; an agent (or
you) starts one with
`hc run --bg --name review reviewer "check the diff on this branch"`.
The `implementer`, `tester` and `quickfix` templates use Claude Code's auto
permission mode; change `command` in each file if your team uses another.

## Helpers (sub-agents)

**Settings > Look > Helpers** (Off / 2 / 4 / 6, default 2): every agent may
start that many helper agents with `hc run`, unless its card says otherwise.
Helpers themselves don't hire by default.

**Going home.** When a helper is finished it runs
`hc label $HC_TERMINAL_ID office.done=1` (the office tells every new helper
this once; the templates say it too). Its desk then shows "Done · can I go
home?", a toast asks you, and its card shows what it last said with
**Send home** (closes its terminal, and tells its parent) or **Not yet**.
Nothing is closed without your press. Palette: "Answer a helper who wants to
go home" and "Send home the helper who asked to go home".

## Salesforce default org

In a Salesforce project (a folder with `sfdx-project.json`), the bottom bar
shows the default org, like VS Code's status bar: Open Default Org, then the
org's alias. Click it (or palette "Salesforce: Set a Default Org") for VS
Code's quick pick: type to filter, ↑/↓, Enter. Picking an org runs
`sf config set target-org=<alias>` in that project. Authorize an Org /
a Dev Hub, Create a Default Scratch Org and Remove Deleted and Expired Orgs
run in a new terminal tab. Needs the Salesforce CLI (`sf`); without a
Salesforce project nothing shows.

## Wings and the lounge

Drag a wing by its name onto another wing to move it there, or use Move up /
Move down in its ⋯ menu. The order is Herdr's own space order, so the sidebar
and ⌃1–⌃9 follow it.

Nobody chats in the lounge. The only one who speaks is an agent that finished
while you were in another terminal (unread, Herdr's "done"): "I'm done, you
haven't looked · 12m". Click the bubble to open its terminal; once you have
looked it goes quiet. Several unread agents take turns. Idle people of a
folded wing still sit in the lounge.

## Closing the shop

Close shop in the bottom bar (or ⌘⇧K) rolls a metal shutter down over the
floor, then hides the terminal pane so the shutter covers the whole body.
The sign on it says how many agents are still working inside and how many
need you. Open shop, ⌘⇧K, the sign's button or a click on the bottom bar
brings the terminal back and rolls the shutter up. Agents keep running the
whole time; it remembers its state across restarts.

## Quick actions

The agent card has buttons that type a ready prompt into that agent (Run
tests, Review changes, Commit, Open PR, Summarise). Your own list goes in
`~/.config/herdr-app/data/jazz-office-actions.json`:
`[{ "label": "Lint", "prompt": "Run the linter and fix what it finds." }]`

## Settings

Settings › Look, with Jazz Office shown: Terminal (bottom / right), Desk size
(normal / small / smaller), Lounge,
Tickets panel, Header (full / compact), Agent strip, Agent card (drawer /
floating), Claude agents (chat / terminal), Chat text (small to larger), Update check, Helpers, Talk, Animations (full /
calm / off).

**Battery.** Animations is Calm by default: people stay still unless they need
you (they still wave), and desk screens change every few seconds. Full makes
everything bob, type and steam, but any looping animation on screen makes
Herdr redraw the whole window about 30 times a second: on one Mac that was
about 40% CPU for Full against about 15–20% for Calm or Off with two agents
working. Off stops the rest, including the waving.

## Updates

About once a day the office reads the version on GitHub's `main` branch
(`mods/jazz-office/version.js`). When a newer one is out you get one toast,
and an **Update** chip in the header until you update or hide it (✕ hides it
until the next version). The chip shows the command to run in your copy:
`git pull && ./install.sh --update`. Nothing is installed for you, and nothing
about you is sent. Turn it off with Settings › Look › Update check, or check
now with "Check for Jazz Office updates" in the palette.

**Releasing a change:** raise `VERSION` in `mods/jazz-office/version.js`
before it reaches `main`. `scripts/check.sh` reminds you when the installed
files changed and the version didn't.

## Licence

MIT, see `LICENSE`, except these parts from Herdr, under the Apache License
2.0:
- `mods/office-peek`: Herdr's `peek` mod with Promote to desk (its `LICENSE`);
- `mods/jazz-menu`: Herdr's `menu` mod with Copy and Paste (its `LICENSE` and
  `NOTICE`);
- `mods/jazz-office`: began as Herdr's `office` mod (its `LICENSE` and
  `NOTICE`), including `icons/claude.svg` (see its `NOTICE`).

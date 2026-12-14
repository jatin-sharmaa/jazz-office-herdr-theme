# After installing Jazz Office

`install.sh` copies files and merges settings. A few things it can't do for
you. Go down this list once.

## Must do

- [ ] **Read the `!` lines in the installer's output.** Each one is a file of
      yours that differs from this package and was left alone (a mod, theme,
      template or `~/.claude/statusline.sh`). Either keep yours, or run
      `./install.sh --update` to replace it (the old copy goes to
      `~/.config/herdr-app/backups/jazz-office-<time>/`).
- [ ] **Switch to the layout** if you didn't at the end: ⌘⇧L in Herdr cycles
      layouts, or `herdr-app do layout.switch --name jazz-office`.
- [ ] **Check that Herdr is happy:** `herdr-app status` shows no errors. If the
      office doesn't appear, restart Herdr.
- [ ] **Restart your Claude Code sessions** (only if you said yes to the agent
      strip or the Tickets hook). Sessions that were already open don't pick
      up the new status line or hook; new ones do.

## If you installed the Claude Code extras

- [ ] **Agent strip:** install `jq` if the installer said it was missing
      (`brew install jq`); without it the strip stays empty.
- [ ] **Agent strip:** if the installer said "Claude Code already has a status
      line: left alone", decide which one you want. To use this one, set the
      `statusLine` it printed in `~/.claude/settings.json`.
- [ ] **Tickets panel:** set your Jira site. Click the small **JIRA** in the
      Tickets panel, or run "Set the Jira site" from the command palette. It
      is saved for you only.

## If you installed the presets

- [ ] **Helper templates:** `implementer`, `tester` and `quickfix` start Claude
      Code in auto permission mode. If your team uses another mode, change
      `command` in each file in `~/.config/herdr-core/templates/`.
- [ ] Check they're there: `hc templates` lists the templates, and **+ Hire**
      in the bottom bar shows the Claude presets.

## Optional

- [ ] **View changes window:** needs a `git-diff` mod in
      `~/.config/herdr-app/mods/`. It isn't part of this package and doesn't
      ship with Herdr; without it the window has nothing to show.
- [ ] **Salesforce projects:** install the Salesforce CLI (`sf`) to see and
      switch the default org in the bottom bar.
- [ ] **Name your office:** click the title in the header (or palette "Rename
      the office") to set your own title and tagline.
- [ ] **Pick your look:** Settings › Look, with Jazz Office shown: terminal
      bottom or right, lounge, Tickets panel, header full or compact, agent
      strip, agent card drawer or floating, and how many helpers each agent
      may start (Off / 2 / 4 / 6).
- [ ] **Your own quick actions** on the agent card: put them in
      `~/.config/herdr-app/data/jazz-office-actions.json`, e.g.
      `[{ "label": "Lint", "prompt": "Run the linter and fix what it finds." }]`
- [ ] **Learn the keys** (this layout only): ⌘⇧N Hire, ⌘⇧S Standup, ⌘⇧C view
      changes, ⌘⇧O collapse floor, ⌘⇧T Tickets, ⌘⇧R terminal side, ⌘⇧I agent
      card, ⌘⇧K close shop. A key you already used elsewhere was kept, so one
      of these may do something else for you.

## Quick check that it works

- Each Herdr space shows as a coloured wing with its repos, and each agent
  sits at a desk.
- An agent that asks you something stands up and waves; Y on its card answers.
- An idle agent walks to the lounge.
- Switching macOS to light mode switches to Jazz Light.

## Undo

Everything the installer changed is backed up in
`~/.config/herdr-app/backups/jazz-office-<time>/`. To remove Jazz Office,
delete `layouts/jazz-office.json`, `themes/jazz*.json` and the `jazz-office`,
`jazz-worktree` and `office-peek` mods from `~/.config/herdr-app/`, the
`layout:jazz-office` section from its `keys.json`, and (if you added them) the
`statusLine` and `ticket-hook.py` hook from `~/.claude/settings.json`.

# Jazz Office for Herdr

## When someone asks you to install it

1. Run `./install.sh`. It asks yes/no questions, so run it where the person
   can answer, or ask them first which extras they want and pass `--yes` or
   `--core` (see `README.md` for the options). Don't pass `--update` unless
   they agree to replace their own differing files.
2. Read its output: note every `!` line (a file left alone because theirs
   differs), every `·` line about something missing (`jq`, `sf`, `git-diff`
   mod), and whether the layout was switched.
3. Then give them the checklist from "After you install" in `GET-STARTED.md`,
   keeping only the items that apply to what was installed and what the
   output reported, with the reported problems first. Do the items you can do yourself only when
   they say so (for example `brew install jq`); the Jira site, the office
   name and the look are theirs to pick in Herdr.

## When someone asks you to remove it

Run `./install.sh --uninstall --yes`, after they agree: without a terminal,
`--uninstall` alone asks nobody and removes nothing.

## When changing the mod

Start with `mods/jazz-office/NOTES.md`. `RECIPE.md` describes what it does.

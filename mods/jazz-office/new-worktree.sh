#!/bin/zsh -l
# "+ New worktree" in jazz-office: asks for a branch, makes the checkout with
# git in this terminal, then leaves you in a shell inside it.
# Started in the space's folder (any checkout of the repo).
# Checkouts go to <main repo>/.claude/worktrees/<branch, / and odd chars as ->.

shell_here() { exec "${SHELL:-/bin/zsh}" -l; }

if ! git rev-parse --git-dir >/dev/null 2>&1; then
  print -P "%F{red}$(pwd) is not in a git repository.%f"
  shell_here
fi
common=$(cd "$(git rev-parse --git-common-dir)" && pwd)
main=${common%/.git}
cd "$main" || shell_here

print -P "%BNew worktree of ${main:t}%b  (empty to cancel)"
read -r "branch?Branch: "
branch=${branch## }; branch=${branch%% }
[[ -z $branch ]] && { echo "Cancelled."; shell_here; }

dir="$main/.claude/worktrees/${branch//[^A-Za-z0-9._-]/-}"
if [[ -e $dir ]]; then
  print -P "%F{yellow}$dir already exists; opening it.%f"
  cd "$dir" && shell_here
fi

echo "+ git fetch origin"
git fetch origin || print -P "%F{yellow}fetch failed; using local refs.%f"

if git show-ref --verify --quiet "refs/heads/$branch"; then
  cmd=(git worktree add "$dir" "$branch")
elif git show-ref --verify --quiet "refs/remotes/origin/$branch"; then
  cmd=(git worktree add --track -b "$branch" "$dir" "origin/$branch")
else
  base=$(git symbolic-ref --short refs/remotes/origin/HEAD 2>/dev/null || echo HEAD)
  cmd=(git worktree add --no-track -b "$branch" "$dir" "$base")
fi
echo "+ ${cmd[*]}"
if "${cmd[@]}"; then
  cd "$dir"
  print -P "%F{green}Ready: $dir%f"
else
  print -P "%F{red}git worktree add failed (see above).%f"
fi
shell_here

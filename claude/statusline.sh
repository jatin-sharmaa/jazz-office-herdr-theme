#!/bin/bash
# Claude Code status line: compact 3-row session summary.
#
# Row 1: Model | 📁 dir | 🌿 branch hash "msg…" · N staged · N modified · N unpushed | 🧩 agent
# Row 2: context: N% ⚠ >200k | session: N% (↻ Xh Ym) | weekly: N% (↻ Xd Xh)
# Row 3: $X | in: last / Σ total · out: last / Σ total | elapsed
#
# Inside Herdr ($HC_TERMINAL_ID set) it also writes the same figures as JSON to
# <herdr app home>/claude-status/<terminal>.json, which the Jazz Incorporation
# office banner reads for the focused agent.

# Temp folder and file age. Our own: nothing is loaded from the project, so a
# repo can't run code through your status line.
claude_tmp_dir() { printf '%s' "${TMPDIR:-/tmp}"; }
portable_mtime() { stat -f %m "$1" 2>/dev/null || stat -c %Y "$1" 2>/dev/null; }

INPUT=$(cat)

# Everything below reads Claude Code's JSON with jq.
if ! command -v jq >/dev/null 2>&1; then
    echo "status line needs jq (brew install jq)"
    exit 0
fi

# ── JSON fields (single jq call, one field per line; bash 3 compatible) ──────
F=()
while IFS= read -r line; do F+=("$line"); done < <(printf '%s' "$INPUT" | jq -r '
    .model.display_name // "?",
    .cost.total_cost_usd // 0,
    (.context_window.used_percentage | if . == null then "" else floor end),
    .cost.total_duration_ms // 0,
    .context_window.total_input_tokens // 0,
    .context_window.total_output_tokens // 0,
    ((.context_window.current_usage.input_tokens // 0)
      + (.context_window.current_usage.cache_read_input_tokens // 0)
      + (.context_window.current_usage.cache_creation_input_tokens // 0)),
    .context_window.current_usage.output_tokens // 0,
    .workspace.current_dir // .cwd // "",
    .session_id // "fallback",
    .agent.name // "",
    .rate_limits.five_hour.used_percentage // "",
    .rate_limits.seven_day.used_percentage // "",
    .exceeds_200k_tokens // false,
    .rate_limits.five_hour.resets_at // "",
    .rate_limits.seven_day.resets_at // ""
')

MODEL=${F[0]};        COST=${F[1]};        PCT=${F[2]}
DURATION_MS=${F[3]};  INPUT_TOK=${F[4]};   OUTPUT_TOK=${F[5]}
LAST_IN=${F[6]};      LAST_OUT=${F[7]};    CURRENT_DIR=${F[8]}
SESSION_ID=${F[9]};   AGENT_NAME=${F[10]}; FIVE_H=${F[11]}
SEVEN_D=${F[12]};     EXCEEDS_200K=${F[13]}
FIVE_H_AT=${F[14]};   SEVEN_D_AT=${F[15]}

# ── Colors ────────────────────────────────────────────────────────────────────
# Real escape characters, so rows print with %s: text from the repo (commit
# subject, branch, folder) is never read for backslash escapes.
CYAN=$'\033[36m'; GREEN=$'\033[32m'; YELLOW=$'\033[33m'; RED=$'\033[31m'
DIM=$'\033[2m'; RESET=$'\033[0m'
SEP=" ${DIM}|${RESET} "

# Drops control characters (escape sequences, newlines) from repo text.
plain() { printf '%s' "$1" | tr -d '\000-\037\177'; }

# ── Formatting ────────────────────────────────────────────────────────────────
COST_FMT=$(printf '$%.4f' "$COST")

fmt_duration_ms() {
    local ms=$1
    local total_s=$((ms / 1000))
    local h=$((total_s / 3600))
    local m=$(((total_s % 3600) / 60))
    local s=$((total_s % 60))
    if [ "$h" -gt 0 ]; then printf '%dh %dm' "$h" "$m"
    elif [ "$m" -gt 0 ]; then printf '%dm %ds' "$m" "$s"
    else printf '%ds' "$s"; fi
}
DURATION_FMT=$(fmt_duration_ms "$DURATION_MS")

# 1_000_000 → "1M", 360_000 → "360k"
fmt_tokens() {
    local n=$1
    if   [ "$n" -ge 1000000 ]; then
        awk -v v="$n" 'BEGIN { m = v / 1000000; if (m == int(m)) printf "%dM", m; else printf "%.1fM", m }'
    elif [ "$n" -ge 1000 ]; then echo "$((n / 1000))k"
    else echo "$n"; fi
}

# >80 red, >60 yellow, else green.
pct_color() {
    local n
    n=$(printf '%.0f' "$1")
    if   [ "$n" -gt 80 ]; then echo "$RED"
    elif [ "$n" -gt 60 ]; then echo "$YELLOW"
    else                        echo "$GREEN"; fi
}

reset_in() {
    local at="$1"
    [ -z "$at" ] && return
    local now secs h m d
    now=$(date +%s)
    secs=$((at - now))
    [ "$secs" -le 0 ] && { echo "now"; return; }
    d=$((secs / 86400))
    h=$(((secs % 86400) / 3600))
    m=$(((secs % 3600) / 60))
    if   [ "$d" -gt 0 ]; then printf '%dd %dh' "$d" "$h"
    elif [ "$h" -gt 0 ]; then printf '%dh %dm' "$h" "$m"
    else                       printf '%dm' "$m"; fi
}

DIR_NAME=$(plain "${CURRENT_DIR##*/}"); [ -z "$DIR_NAME" ] && DIR_NAME="?"
MODEL=$(plain "$MODEL"); AGENT_NAME=$(plain "$AGENT_NAME")

# ── Cached git status (5s TTL, keyed by session_id) ──────────────────────────
GIT_CACHE="$(claude_tmp_dir 2>/dev/null || printf '/tmp')/statusline-git-v2-${SESSION_ID}"
GIT_DIR_ARG="${CURRENT_DIR:-.}"

git_stale() {
    [ ! -f "$GIT_CACHE" ] || \
    [ $(( $(date +%s) - $(portable_mtime "$GIT_CACHE" 2>/dev/null || printf '0') )) -gt 5 ]
}

if git_stale; then
    if git -C "$GIT_DIR_ARG" rev-parse --git-dir > /dev/null 2>&1; then
        # One status call for branch, head, ahead and the counts. Optional
        # locks off: it never takes index.lock from under an agent's commit,
        # and it counts files without diffing their contents.
        _STATUS=$(git -C "$GIT_DIR_ARG" --no-optional-locks status --porcelain=v2 --branch 2>/dev/null)
        _BR=$(printf '%s\n' "$_STATUS" | awk '$1 == "#" && $2 == "branch.head" && $3 != "(detached)" { print $3 }')
        _HASH=$(printf '%s\n' "$_STATUS" | awk '$1 == "#" && $2 == "branch.oid" && $3 != "(initial)" { print substr($3, 1, 7) }')
        _AH=$(printf '%s\n' "$_STATUS" | awk '$1 == "#" && $2 == "branch.ab" { sub(/^\+/, "", $3); print $3 }')
        _ST=$(printf '%s\n' "$_STATUS" | awk '($1 == "1" || $1 == "2") && substr($2, 1, 1) != "." { n++ } END { print n + 0 }')
        _MD=$(printf '%s\n' "$_STATUS" | awk '(($1 == "1" || $1 == "2") && substr($2, 2, 1) != ".") || $1 == "u" { n++ } END { print n + 0 }')
        _AH=${_AH:-0}
        # Last commit subject, cut at a word boundary (max 30 chars) with an ellipsis.
        _MSG=$(git -C "$GIT_DIR_ARG" --no-optional-locks log -1 --format="%s" 2>/dev/null | tr -d '\000-\011\013-\037\177' | awk -v max=30 '{
            if (length($0) > max) {
                out = substr($0, 1, max)
                for (i = length(out); i > 0; i--) {
                    if (substr(out, i, 1) == " ") { out = substr(out, 1, i-1); break }
                }
                print out "…"
            } else print
        }')
        printf '%s\n%s\n%s\n%s\n%s\n%s\n' "$_BR" "$_HASH" "$_ST" "$_MD" "$_AH" "$_MSG" > "$GIT_CACHE"
    else
        printf '\n\n0\n0\n0\n\n' > "$GIT_CACHE"
    fi
fi

BRANCH=$(plain "$(sed -n '1p' "$GIT_CACHE")")
HASH=$(sed -n '2p' "$GIT_CACHE")
STAGED=$(sed -n '3p' "$GIT_CACHE");     STAGED=${STAGED:-0}
MODIFIED=$(sed -n '4p' "$GIT_CACHE");   MODIFIED=${MODIFIED:-0}
AHEAD=$(sed -n '5p' "$GIT_CACHE");      AHEAD=${AHEAD:-0}
LAST_MSG=$(plain "$(sed -n '6p' "$GIT_CACHE")")

# ── Feed for the Herdr office banner (only inside Herdr) ─────────────────────
if [ -n "$HC_TERMINAL_ID" ]; then
    FEED_DIR="${HERDR_APP_HOME:-$HOME/.config/herdr-app}/claude-status"
    mkdir -p "$FEED_DIR" 2>/dev/null
    FEED="$FEED_DIR/${HC_TERMINAL_ID}.json"
    printf '%s' "$INPUT" | jq -c \
        --arg branch "$BRANCH" --arg hash "$HASH" --arg msg "$LAST_MSG" \
        --argjson staged "${STAGED:-0}" --argjson modified "${MODIFIED:-0}" --argjson ahead "${AHEAD:-0}" \
        --argjson last_in "${LAST_IN:-0}" --argjson last_out "${LAST_OUT:-0}" \
        --arg tasks_dir "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/tasks/${CLAUDE_CODE_TASK_LIST_ID:-$SESSION_ID}" \
        --argjson now "$(date +%s)" '{
            v: 1, updated: $now, tasks_dir: $tasks_dir,
            model: (.model.display_name // null),
            dir: ((.workspace.current_dir // .cwd // "") | split("/") | last),
            agent: (.agent.name // null),
            branch: $branch, hash: $hash, msg: $msg,
            staged: $staged, modified: $modified, ahead: $ahead,
            ctx_pct: (.context_window.used_percentage // null),
            ctx_size: (.context_window.context_window_size // null),
            over_200k: (.exceeds_200k_tokens // false),
            five_h: (.rate_limits.five_hour.used_percentage // null),
            five_h_at: (.rate_limits.five_hour.resets_at // null),
            seven_d: (.rate_limits.seven_day.used_percentage // null),
            seven_d_at: (.rate_limits.seven_day.resets_at // null),
            cost: (.cost.total_cost_usd // 0),
            duration_ms: (.cost.total_duration_ms // 0),
            in_last: $last_in, in_total: (.context_window.total_input_tokens // 0),
            out_last: $last_out, out_total: (.context_window.total_output_tokens // 0)
        }' > "$FEED.tmp" 2>/dev/null && mv -f "$FEED.tmp" "$FEED"
fi

BRANCH=${BRANCH:-—}

# ── Git status indicators (conditional, joined with " · ") ───────────────────
GIT_EXTRAS=""
[ "$STAGED"   -gt 0 ] && GIT_EXTRAS="${GIT_EXTRAS} ${DIM}·${RESET} ${GREEN}${STAGED} staged${RESET}"
[ "$MODIFIED" -gt 0 ] && GIT_EXTRAS="${GIT_EXTRAS} ${DIM}·${RESET} ${YELLOW}${MODIFIED} modified${RESET}"
[ "$AHEAD"    -gt 0 ] && GIT_EXTRAS="${GIT_EXTRAS} ${DIM}·${RESET} ${YELLOW}${AHEAD} unpushed${RESET}"

# ══════════════════════════════════════════════════════════════════════════════
# OUTPUT
# ══════════════════════════════════════════════════════════════════════════════

# Row 1: model | dir | branch + last commit (+ git counts) | agent
ROW1="${CYAN}${MODEL}${RESET}${SEP}📁 ${DIR_NAME}${SEP}🌿 ${BRANCH}"
[ -n "$HASH" ]     && ROW1="${ROW1} ${DIM}${HASH}${RESET}"
[ -n "$LAST_MSG" ] && ROW1="${ROW1} ${LAST_MSG}"
ROW1="${ROW1}${GIT_EXTRAS}"
[ -n "$AGENT_NAME" ] && ROW1="${ROW1}${SEP}🧩 ${AGENT_NAME}"
printf '%s\n' "$ROW1"

# Row 2: context window | 5-hour session window | weekly window
if [ -n "$PCT" ]; then
    if   [ "$PCT" -ge 90 ]; then CTX_COLOR="$RED"
    elif [ "$PCT" -ge 70 ]; then CTX_COLOR="$YELLOW"
    else                          CTX_COLOR="$GREEN"; fi
    ROW2="${DIM}context:${RESET} ${CTX_COLOR}${PCT}%${RESET}"
else
    ROW2="${DIM}context:${RESET} --%"
fi
[ "$EXCEEDS_200K" = "true" ] && ROW2="${ROW2} ${YELLOW}⚠ >200k${RESET}"

rate_part() {
    local label="$1" pct="$2" at="$3" reset
    reset=$(reset_in "$at")
    printf '%s' "${DIM}${label}:${RESET} $(pct_color "$pct")$(printf '%.0f' "$pct")%${RESET}"
    [ -n "$reset" ] && printf '%s' " ${DIM}(↻ ${reset})${RESET}"
}
[ -n "$FIVE_H" ]  && ROW2="${ROW2}${SEP}$(rate_part session "$FIVE_H" "$FIVE_H_AT")"
[ -n "$SEVEN_D" ] && ROW2="${ROW2}${SEP}$(rate_part weekly "$SEVEN_D" "$SEVEN_D_AT")"
printf '%s\n' "  $ROW2"

# Row 3: cost | tokens (last call / Σ session) | elapsed
ROW3="${YELLOW}${COST_FMT}${RESET}${SEP}"
ROW3="${ROW3}${DIM}in:${RESET} $(fmt_tokens "$LAST_IN") ${DIM}/ Σ${RESET} $(fmt_tokens "$INPUT_TOK")"
ROW3="${ROW3} ${DIM}·${RESET} ${DIM}out:${RESET} $(fmt_tokens "$LAST_OUT") ${DIM}/ Σ${RESET} $(fmt_tokens "$OUTPUT_TOK")"
ROW3="${ROW3}${SEP}${DURATION_FMT}"
printf '%s\n' "  $ROW3"

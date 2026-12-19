#!/usr/bin/env bash
# SysPet - the guard dog
# Every INTERVAL seconds, run four defensive checks on the machine and add a
# "guard|SCARED" line to alerts.log for every NEW suspicious thing it finds:
#   1. failed logins        (auth log)
#   2. new listening ports  (ss -tuln)
#   3. unknown processes using a lot of CPU (/proc/<pid>/stat)
#   4. changed files        (sha256sum)
# The first run only LEARNS what is normal (the baseline) and raises no alert.
#
# Usage: ./guard.sh          -> runs forever
#        ./guard.sh --once   -> one round of checks, then exit (for testing)
#        ./guard.sh --reset  -> forget the baseline (learn again on the next run)

set -euo pipefail

# ---------- settings (each one can be overridden with an environment variable) ----------
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT_DIR="${OUT_DIR:-$HERE/../data}"           # alerts.log goes here
STATE_DIR="${STATE_DIR:-$OUT_DIR/guard}"      # what the dog remembers between rounds
INTERVAL="${INTERVAL:-30}"                    # seconds between two rounds

# check 1: the first of these files that we can read is the auth log
AUTH_LOGS="${AUTH_LOGS:-/var/log/auth.log /var/log/secure}"
FAIL_PATTERN="${FAIL_PATTERN:-Failed password|authentication failure|Invalid user|FAILED LOGIN}"

# check 3: a process is "high CPU" above this % of ONE core, measured over SAMPLE seconds
PROC_CPU_LIMIT="${PROC_CPU_LIMIT:-50}"
SAMPLE="${SAMPLE:-3}"
# names we know and trust (kworker/0:1 matches "kworker": the part before "/" counts)
ALLOWED_PROCS="${ALLOWED_PROCS:-dockerd containerd containerd-shim-runc-v2 buildkitd com.docker.backend vpnkit-bridge kworker ksoftirqd kswapd0 rcu_sched systemd init nginx}"

# check 4: files and folders to fingerprint; folders named in SKIP_DIRS are not entered
WATCH="${WATCH:-$HERE/..}"
SKIP_DIRS="${SKIP_DIRS:-.git data evidence}"

ALERTS="$OUT_DIR/alerts.log"
mkdir -p "$OUT_DIR" "$STATE_DIR"

# ---------- one alert = one line in alerts.log + one line on the screen ----------
alert() {   # $1 reason
  local line
  line="$(date '+%Y-%m-%d %H:%M:%S')|guard|SCARED|$1"
  echo "$line" >> "$ALERTS"
  echo "[guard] ALERT $line"
}

# lines of file $2 that are not in file $1 (both files: one item per line)
new_lines() {
  awk 'NR == FNR { seen[$0] = 1; next } !($0 in seen)' "$1" "$2"
}

# ---------- check 1: failed logins ----------
# We count the "failed" lines in the auth log and remember the count.
# More lines than last time = someone typed a wrong password (or is guessing).
check_logins() {
  local log="" f count last newest
  for f in $AUTH_LOGS; do
    if [[ -r "$f" ]]; then log="$f"; break; fi
  done
  if [[ -z "$log" ]]; then
    echo "[guard] logins: no readable auth log ($AUTH_LOGS), check skipped"
    return 0
  fi

  count=$(grep -cE "$FAIL_PATTERN" "$log" || true)    # grep -c exits 1 when it finds 0 lines
  if [[ ! -f "$STATE_DIR/logins.count" ]]; then        # first run: just learn
    echo "$count" > "$STATE_DIR/logins.count"
    echo "[guard] logins: learned, $count old failed login line(s) in $log"
    return 0
  fi

  last=$(cat "$STATE_DIR/logins.count")
  if (( count > last )); then
    newest=$(grep -E "$FAIL_PATTERN" "$log" | tail -n 1 | cut -c 1-120)
    alert "$((count - last)) new failed login(s): $newest"
  fi
  # count < last means the log was rotated (emptied): start counting again from here
  echo "$count" > "$STATE_DIR/logins.count"
  echo "[guard] logins: $count failed line(s) in $log"
}

# ---------- check 2: new listening ports ----------
# "ss -Htuln" = no header, tcp + udp, listening only, numbers instead of names.
# Column 1 is the protocol, column 5 the local address:port, e.g. "tcp 0.0.0.0:8080".
list_ports() {
  ss -Htuln | awk '{ print $1, $5 }' | sort -u
}

check_ports() {
  local now="$STATE_DIR/ports.now" known="$STATE_DIR/ports.known" port
  list_ports > "$now"
  if [[ ! -f "$known" ]]; then
    cp "$now" "$known"
    echo "[guard] ports: learned $(wc -l < "$known") listening port(s)"
    return 0
  fi
  while read -r port; do
    alert "new listening port: $port"
    echo "$port" >> "$known"         # remember it, so we alert only once per port
  done < <(new_lines "$known" "$now")
  echo "[guard] ports: $(wc -l < "$now") listening"
}

# ---------- check 3: unknown processes using a lot of CPU ----------
# /proc/<pid>/stat: field 1 = pid, field 2 = (name), fields 14 + 15 = CPU time used
# so far, in "ticks" (100 per second). Two snapshots SAMPLE seconds apart give the CPU %.
# The name is inside ( ) and may contain spaces, so we cut it out with sub() first.
cpu_snapshot() {   # prints: pid ticks name
  cat /proc/[0-9]*/stat 2>/dev/null | awk '{
    rest = $0; sub(/^.*\) /, "", rest)              # rest starts at field 3 (state)
    name = $0; sub(/^[0-9]+ \(/, "", name); sub(/\) [^)]*$/, "", name)
    split(rest, f, " ")
    print $1, f[12] + f[13], name                   # f[12] = field 14, f[13] = field 15
  }'
}

check_procs() {
  local before pid pct name uid
  before=$(cpu_snapshot)
  sleep "$SAMPLE"
  touch "$STATE_DIR/procs.alerted"

  while read -r pid pct name; do
    # alert only once for the same process (same pid and name)
    grep -qxF "$pid $name" "$STATE_DIR/procs.alerted" && continue
    uid=$(awk '/^Uid:/ { print $2 }' "/proc/$pid/status" 2>/dev/null || echo "?")
    alert "unknown process '$name' (pid $pid, uid $uid) is using ${pct}% CPU (limit ${PROC_CPU_LIMIT}%)"
    echo "$pid $name" >> "$STATE_DIR/procs.alerted"
  done < <(cpu_snapshot | awk -v before="$before" -v secs="$SAMPLE" -v lim="$PROC_CPU_LIMIT" -v ok="$ALLOWED_PROCS" '
    BEGIN {
      n = split(before, lines, "\n")
      for (i = 1; i <= n; i++) { split(lines[i], b, " "); old[b[1]] = b[2] }
      split(ok, list, " "); for (i in list) allowed[list[i]] = 1
    }
    ($1 in old) {
      name = $0; sub(/^[0-9]+ [0-9]+ /, "", name)
      pct = ($2 - old[$1]) / (100 * secs) * 100     # ticks used / ticks available on one core
      base = name; sub(/\/.*/, "", base)              # kworker/0:1 -> kworker
      if (pct >= lim && !(base in allowed)) printf "%s %.0f %s\n", $1, pct, name
    }')
  echo "[guard] procs: checked (limit ${PROC_CPU_LIMIT}% of one core)"
}

# ---------- check 4: changed files ----------
# sha256sum gives every file a fingerprint; if even one byte changes, the fingerprint changes.
fingerprint() {   # prints: hash  path   (sorted by path)
  local skip=() d
  # build:  ( -name .git -o -name data -o -name evidence ) -prune -o
  # (busybox find has no -false, so the list must not end with -o)
  for d in $SKIP_DIRS; do skip+=(-o -name "$d"); done
  (( ${#skip[@]} )) && skip=( \( "${skip[@]:1}" \) -prune -o )
  # 2>/dev/null: files we may not read (e.g. root-only) are skipped, not fatal
  # shellcheck disable=SC2086  # WATCH is a list of paths on purpose
  find $WATCH "${skip[@]}" -type f -exec sha256sum {} + 2>/dev/null | sort -k 2
}

check_files() {
  local now="$STATE_DIR/files.now" known="$STATE_DIR/files.known" changes total
  fingerprint > "$now"
  if [[ ! -f "$known" ]]; then
    cp "$now" "$known"
    echo "[guard] files: learned $(wc -l < "$known") file fingerprint(s)"
    return 0
  fi

  # compare old and new by path: changed, new or deleted
  changes=$(awk 'NR == FNR { old[$2] = $1; next }
                 { now[$2] = 1
                   if (!($2 in old))       print "new file " $2
                   else if (old[$2] != $1) print "changed " $2 }
                 END { for (p in old) if (!(p in now)) print "deleted " p }' "$known" "$now")
  if [[ -n "$changes" ]]; then
    total=$(wc -l <<< "$changes")
    while read -r line; do alert "file $line"; done < <(head -n 5 <<< "$changes")
    (( total > 5 )) && alert "... and $((total - 5)) more file change(s)"
    cp "$now" "$known"               # accept the new state, so each change alerts once
  fi
  echo "[guard] files: $(wc -l < "$now") watched"
}

# ---------- one round = all four checks; one broken check must not stop the others ----------
round() {
  local c
  for c in check_logins check_ports check_procs check_files; do
    "$c" || echo "[guard] $c failed"
  done
}

case "${1:-}" in
  --once)  round ;;
  --reset) rm -f "$STATE_DIR"/*.count "$STATE_DIR"/*.known "$STATE_DIR"/*.now "$STATE_DIR"/procs.alerted
           echo "[guard] baseline forgotten" ;;
  *)       while true; do round; sleep "$INTERVAL"; done ;;
esac

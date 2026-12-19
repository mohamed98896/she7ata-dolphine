#!/usr/bin/env bash
# SysPet - the senses
# Every INTERVAL seconds: read CPU, memory, disk, load, temperature and zombie
# processes, append ONE line to history.csv, and raise an alert when a
# threshold is crossed.
#
# Usage: ./collector.sh          -> runs forever
#        ./collector.sh --once   -> one measurement, then exit (for testing)

set -euo pipefail

# ---------- settings (each one can be overridden with an environment variable) ----------
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT_DIR="${OUT_DIR:-$HERE/../data}"       # history.csv and alerts.log go here
INTERVAL="${INTERVAL:-10}"                # seconds between two lines
DISK_PATH="${DISK_PATH:-/}"               # which disk we watch

# Thresholds: PLACEHOLDERS - replace with the values from the stress diary (DESIGN.md)
CPU_LIMIT="${CPU_LIMIT:-70}"              # tired
LOAD_LIMIT="${LOAD_LIMIT:-4}"             # tired
DISK_LIMIT="${DISK_LIMIT:-90}"            # hungry   (disk USED %, so 90 = only 10% free)
TEMP_LIMIT="${TEMP_LIMIT:-80}"            # feverish (real PC only)
ZOMBIE_LIMIT="${ZOMBIE_LIMIT:-1}"         # feverish in a VM: our extra metric

HISTORY="$OUT_DIR/history.csv"
ALERTS="$OUT_DIR/alerts.log"
mkdir -p "$OUT_DIR"

# ---------- one function per sense ----------

# CPU: /proc/stat counts time spent in each state since boot.
# We read it twice, INTERVAL seconds apart: busy% = 1 - (idle time / total time) in between.
read_cpu_times() {
  # line "cpu  user nice system idle iowait irq softirq steal ..."
  awk '/^cpu / { idle = $5 + $6; total = 0; for (i = 2; i <= 9; i++) total += $i; print idle, total }' /proc/stat
}

# Memory: used % = (MemTotal - MemAvailable) / MemTotal
read_mem() {
  awk '/^MemTotal:/ {t = $2} /^MemAvailable:/ {a = $2} END {printf "%.1f", (t - a) * 100 / t}' /proc/meminfo
}

# Disk: used % of DISK_PATH ("df -P" = one line per disk, column 5 is "63%")
read_disk() {
  df -P "$DISK_PATH" | awk 'NR == 2 {gsub("%", "", $5); print $5}'
}

# Load: first number of /proc/loadavg = average runnable processes over 1 minute
read_load() {
  cut -d' ' -f1 /proc/loadavg
}

# Temperature: thermal_zone gives millidegrees; a VM usually has none -> NA
read_temp() {
  local f
  for f in /sys/class/thermal/thermal_zone*/temp; do
    if [[ -r "$f" ]]; then
      awk '{printf "%.1f", $1 / 1000}' "$f"
      return
    fi
  done
  echo "NA"
}

# Extra metric: zombie processes (finished, but their parent never collected them)
read_zombies() {
  grep -s '^State:[[:space:]]*Z' /proc/[0-9]*/status | wc -l || true
}

# ---------- alerts: only when the mood CHANGES, so the log is not spammed ----------
LAST_MOOD="HAPPY"
check_alert() {   # $1 cpu  $2 load  $3 disk  $4 temp  $5 zombies
  local mood="HAPPY" reason="all good"
  # awk does the decimal comparisons (bash can only compare whole numbers)
  if awk -v c="$1" -v l="$2" -v cl="$CPU_LIMIT" -v ll="$LOAD_LIMIT" 'BEGIN { exit !(c >= cl || l >= ll) }'; then
    mood="TIRED";    reason="cpu ${1}% / load ${2} (limits ${CPU_LIMIT}% / ${LOAD_LIMIT})"
  fi
  if (( $3 >= DISK_LIMIT )); then
    mood="HUNGRY";   reason="disk ${3}% used (limit ${DISK_LIMIT}%)"
  fi
  if [[ "$4" != "NA" ]] && awk -v t="$4" -v tl="$TEMP_LIMIT" 'BEGIN { exit !(t >= tl) }'; then
    mood="FEVERISH"; reason="temperature ${4}C (limit ${TEMP_LIMIT}C)"
  fi
  if (( $5 >= ZOMBIE_LIMIT )); then
    mood="FEVERISH"; reason="${5} zombie process(es) (limit ${ZOMBIE_LIMIT})"
  fi

  if [[ "$mood" != "$LAST_MOOD" ]]; then
    local line
    line="$(date '+%Y-%m-%d %H:%M:%S')|senses|$mood|$reason"
    echo "$line" >> "$ALERTS"
    echo "[senses] ALERT $line"        # the "screen" part of the alert
    LAST_MOOD="$mood"
  fi
}

# ---------- one measurement = one line ----------
measure() {
  local idle1 total1 idle2 total2 cpu mem disk load temp zombies
  read -r idle1 total1 < <(read_cpu_times)
  sleep "$INTERVAL"                    # the wait IS the measuring period
  read -r idle2 total2 < <(read_cpu_times)
  cpu=$(awk -v i="$((idle2 - idle1))" -v t="$((total2 - total1))" 'BEGIN {printf "%.1f", (t > 0) ? 100 * (1 - i / t) : 0}')

  mem=$(read_mem)
  disk=$(read_disk)
  load=$(read_load)
  temp=$(read_temp)
  zombies=$(read_zombies)

  # write the header once, when the file is new
  [[ -s "$HISTORY" ]] || echo "timestamp,cpu,mem,disk,load,temp,zombies" > "$HISTORY"
  echo "$(date +%s),$cpu,$mem,$disk,$load,$temp,$zombies" >> "$HISTORY"
  echo "[senses] cpu=$cpu% mem=$mem% disk=$disk% load=$load temp=$temp zombies=$zombies"

  check_alert "$cpu" "$load" "$disk" "$temp" "$zombies"
}

if [[ "${1:-}" == "--once" ]]; then
  measure
else
  while true; do measure; done
fi

#!/usr/bin/env bash
# SysPet - the brain
# Reads the history CSV, learns what "normal" looks like, and predicts
# whether the pet will be in trouble HORIZON_MIN minutes from now.
#
# Usage: ./brain.sh          -> one prediction, then exit
#        ./brain.sh --loop   -> a prediction every INTERVAL seconds (used in Docker)

set -euo pipefail

# ---------- settings (each one can be overridden with an environment variable) ----------
HERE="$(cd "$(dirname "$0")" && pwd)"      # folder this script is in, so it works from anywhere
HISTORY="${HISTORY:-$HERE/../data/history.csv}"  # file written by the collector (senses)
OUT_DIR="${OUT_DIR:-$HERE/../data}"            # where prediction.json and alerts.log go
WINDOW_MIN="${WINDOW_MIN:-15}"              # how many recent minutes we learn the trend from
HORIZON_MIN="${HORIZON_MIN:-30}"            # how far ahead we predict
INTERVAL="${INTERVAL:-60}"                  # seconds between predictions in --loop mode

# Thresholds: PLACEHOLDERS - replace with the values from our stress diary (DESIGN.md)
CPU_LIMIT="${CPU_LIMIT:-70}"
MEM_LIMIT="${MEM_LIMIT:-85}"
DISK_LIMIT="${DISK_LIMIT:-90}"

# Column names in the history header - change these if the collector uses other names
COL_TIME="${COL_TIME:-timestamp}"
COL_CPU="${COL_CPU:-cpu}"
COL_MEM="${COL_MEM:-mem}"
COL_DISK="${COL_DISK:-disk}"

# ---------- the prediction itself (awk) ----------
# Prints 2 lines:  1) MOOD<TAB>reason   2) the JSON for the web page
predict() {
  awk -F',' \
    -v win="$WINDOW_MIN" -v hz="$HORIZON_MIN" \
    -v cpu_lim="$CPU_LIMIT" -v mem_lim="$MEM_LIMIT" -v disk_lim="$DISK_LIMIT" \
    -v ct="$COL_TIME" -v cc="$COL_CPU" -v cm="$COL_MEM" -v cd="$COL_DISK" '

  # text for a metric that follows a straight line (used for mem and disk)
  function trend_text(name, now, slope, lim) {
    if (now >= lim) return sprintf("%s is already at %.0f%% (limit %d%%)", name, now, lim)
    return sprintf("%s rising %.2f%%/min, will reach %d%% in ~%.0f min", name, slope, lim, (lim - now) / slope)
  }

  { sub(/\r$/, "") }                 # tolerate Windows line endings
  /^#/ || NF == 0 { next }           # skip comments and empty lines

  # first real line = header: remember which column number holds each name
  !header {
    for (i = 1; i <= NF; i++) col[$i] = i
    if (!(ct in col) || !(cc in col) || !(cm in col) || !(cd in col)) {
      print "ERROR: header must contain " ct "," cc "," cm "," cd > "/dev/stderr"
      bad = 1; exit 1
    }
    header = 1
    next
  }

  # every other line = one measurement, kept in arrays
  {
    n++
    t[n] = $col[ct]; cpu[n] = $col[cc]; mem[n] = $col[cm]; disk[n] = $col[cd]
  }

  END {
    if (bad) exit 1
    if (n < 3) { print "ERROR: need at least 3 measurements, found " n > "/dev/stderr"; exit 1 }

    # 1) learn "normal" from the WHOLE history: mean and standard deviation of CPU
    for (i = 1; i <= n; i++) { s += cpu[i]; ss += cpu[i] * cpu[i] }
    cpu_mean = s / n
    var = ss / n - cpu_mean * cpu_mean
    cpu_sd = (var > 0) ? sqrt(var) : 0

    # 2) keep only the last WINDOW_MIN minutes; x = minutes relative to now (-15 ... 0)
    tlast = t[n]
    for (i = 1; i <= n; i++) {
      if (t[i] < tlast - win * 60) continue
      x = (t[i] - tlast) / 60
      k++; sx += x; sxx += x * x
      if (k == 1) span = -x                    # minutes between the oldest line in the window and now
      cs += cpu[i]
      ms += mem[i];  mxy += x * mem[i]
      ds += disk[i]; dxy += x * disk[i]
    }
    den = k * sxx - sx * sx
    if (k < 3 || den == 0) { print "ERROR: not enough recent data in the window" > "/dev/stderr"; exit 1 }

    # 3) CPU -> moving average (CPU jumps up and down; a line would overreact to one spike)
    cpu_avg = cs / k

    # 4) MEM and DISK -> least-squares straight line, extended HORIZON_MIN minutes ahead
    m_slope = (k * mxy - sx * ms) / den        # % per minute
    m_now   = (ms - m_slope * sx) / k          # the line value at x = 0 (now)
    d_slope = (k * dxy - sx * ds) / den
    d_now   = (ds - d_slope * sx) / k

    # with too little history, small wiggles look like a steep trend:
    # until we have half a window, assume "no trend" (prediction = average now)
    learning = (span < win / 2)
    if (learning) { m_slope = 0; d_slope = 0; m_now = ms / k; d_now = ds / k }

    m_pred  = m_now + m_slope * hz
    d_pred  = d_now + d_slope * hz
    if (m_pred > 100) m_pred = 100; if (m_pred < 0) m_pred = 0
    if (d_pred > 100) d_pred = 100; if (d_pred < 0) d_pred = 0

    # 5) decide; checked from least to most serious, so the most serious reason wins
    mood = "OK"
    reason = sprintf("nothing crosses a limit in the next %d min", hz)
    if (learning) reason = sprintf("still learning: only %.0f min of history, no trend yet", span)
    if (cpu_avg > cpu_mean + 2 * cpu_sd)
      reason = sprintf("OK, but CPU (%.0f%%) is unusually high compared to normal (%.0f%%)", cpu_avg, cpu_mean)
    if (cpu_avg >= cpu_lim) {
      mood = "WORRIED"
      reason = sprintf("CPU averaged %.0f%% for %d min (normal is %.0f%%), likely still above %d%%", cpu_avg, win, cpu_mean, cpu_lim)
    }
    if (m_pred >= mem_lim) { mood = "WORRIED"; reason = trend_text("memory", m_now, m_slope, mem_lim) }
    if (d_pred >= disk_lim) { mood = "WORRIED"; reason = trend_text("disk", d_now, d_slope, disk_lim) }

    print mood "\t" reason
    printf "{\"time\":%d,\"mood\":\"%s\",\"reason\":\"%s\",\"horizon_min\":%d,", tlast, mood, reason, hz
    printf "\"cpu_avg\":%.1f,\"cpu_normal\":%.1f,\"cpu_sd\":%.1f,", cpu_avg, cpu_mean, cpu_sd
    printf "\"mem_pred\":%.1f,\"mem_slope\":%.3f,\"disk_pred\":%.1f,\"disk_slope\":%.3f}\n", m_pred, m_slope, d_pred, d_slope
  }' "$HISTORY"
}

# ---------- run one prediction and save the results ----------
run_once() {
  if [[ ! -f "$HISTORY" ]]; then
    echo "[brain] waiting: $HISTORY does not exist yet"
    return 0
  fi

  local result line1 json mood reason last
  result=$(predict) || return 1
  line1=$(head -n 1 <<< "$result")
  json=$(tail -n 1 <<< "$result")
  mood=${line1%%$'\t'*}               # text before the tab
  reason=${line1#*$'\t'}              # text after the tab

  mkdir -p "$OUT_DIR"
  # write to a temp file, then rename: the web page never reads a half-written file
  printf '%s\n' "$json" > "$OUT_DIR/prediction.json.tmp"
  mv "$OUT_DIR/prediction.json.tmp" "$OUT_DIR/prediction.json"

  echo "[brain] $(date '+%H:%M:%S') $mood - $reason"

  # add an alert only when the mood CHANGES to WORRIED (no spam every minute)
  last=$(cat "$OUT_DIR/.brain_last_mood" 2>/dev/null || echo OK)
  if [[ "$mood" == "WORRIED" && "$last" != "WORRIED" ]]; then
    echo "$(date '+%Y-%m-%d %H:%M:%S')|brain|WORRIED|$reason" >> "$OUT_DIR/alerts.log"
  fi
  echo "$mood" > "$OUT_DIR/.brain_last_mood"
}

if [[ "${1:-}" == "--loop" ]]; then
  while true; do
    run_once || echo "[brain] prediction failed, retrying in ${INTERVAL}s"
    sleep "$INTERVAL"
  done
else
  run_once
fi

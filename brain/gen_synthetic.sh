#!/usr/bin/env bash
# SysPet - FAKE history generator (for testing the brain only!)
# Real grading uses our stress-diary data; delete this file's output once
# the collector writes the real history.csv.
#
# Usage: ./gen_synthetic.sh [calm|disk-filling|cpu-stress|mem-leak] [output-file]

set -euo pipefail

SCENARIO="${1:-disk-filling}"
HERE="$(cd "$(dirname "$0")" && pwd)"   # folder this script is in
OUT="${2:-$HERE/../data/history.csv}"
POINTS=240          # 240 lines ...
STEP=30             # ... one every 30 s  = the last 2 hours
END=$(date +%s)     # the last line is "now"

mkdir -p "$(dirname "$OUT")"

awk -v s="$SCENARIO" -v n="$POINTS" -v step="$STEP" -v end="$END" 'BEGIN {
  srand(42)                                   # fixed seed: same file every run
  print "timestamp,cpu,mem,disk,load,temp"    # header (CSV)
  for (i = 0; i < n; i++) {
    t   = end - (n - 1 - i) * step            # time of this line
    ago = (n - 1 - i) * step / 60             # minutes before now

    # a healthy, mostly idle machine
    cpu  = 8 + rand() * 6
    mem  = 41 + rand() * 2
    disk = 63 + rand() * 0.1

    # every scenario: one short CPU stress 60 min ago (like "yes > /dev/null" for 2 min)
    if (ago >= 60 && ago < 62) cpu = 95 + rand() * 4

    if (s == "disk-filling" && ago < 20) disk = 63 + (20 - ago) * 0.6     # +0.6 %/min
    if (s == "cpu-stress"   && ago < 12) cpu  = 85 + rand() * 10          # still running
    if (s == "mem-leak"     && ago < 25) mem  = 41 + (25 - ago) * 0.9     # +0.9 %/min

    load = cpu / 25
    temp = 45 + cpu * 0.3
    printf "%d,%.1f,%.1f,%.1f,%.2f,%.1f\n", t, cpu, mem, disk, load, temp
  }
}' > "$OUT"

echo "wrote $POINTS synthetic lines ($SCENARIO) to $OUT"

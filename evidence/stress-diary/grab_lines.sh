#!/usr/bin/env bash
# Print the history.csv lines between two clock times (today), with the header,
# so they can be pasted into the stress diary.
#
# Usage: bash evidence/stress-diary/grab_lines.sh 17:40 17:43
#        bash evidence/stress-diary/grab_lines.sh 17:40 17:43 > evidence/stress-diary/cpu-lines.csv

set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
HISTORY="${HISTORY:-$HERE/../../data/history.csv}"

if [[ $# -ne 2 ]]; then
  echo "usage: $0 START END   (times like 17:40)" >&2
  exit 1
fi

from=$(date -d "$1" +%s)          # "17:40" -> Unix seconds today
to=$(date -d "$2" +%s)

# NR == 1: the header; after that, only lines whose timestamp is inside [from, to]
awk -F',' -v from="$from" -v to="$to" 'NR == 1 || ($1 >= from && $1 <= to)' "$HISTORY"

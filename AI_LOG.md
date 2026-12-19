# AI-use log

Every use of an AI tool: what I asked, what I kept, what I changed.

| Date       | Tool   | What I asked | What I kept | What I changed myself |
|------------|--------|--------------|-------------|-----------------------|
| 2026-12-19 | Claude | Write the brain in bash + awk: learn "normal" from history and predict the mood 30 min ahead | `brain/brain.sh` (moving average for CPU, least-squares line for mem/disk), `brain/Dockerfile` | TODO |
| 2026-12-19 | Claude | A synthetic history generator to test the brain before real data | `brain/gen_synthetic.sh` | TODO |
| 2026-12-19 | Claude | Fix: scripts wrote files relative to the current folder instead of the script folder | the `HERE=...` line in both scripts | - |
| 2026-12-19 | Claude | Write the collector reading /proc, df, /sys; alert on threshold change | `collector/collector.sh`, `collector/Dockerfile` | TODO |
| 2026-12-19 | Claude | Disk showed 1% inside Docker | watch `/data` (mounted from C:) instead of `/` | - |
| 2026-12-19 | Claude | Bug: with 1 min of data the brain predicted memory 60% (really 40%) - noise looked like a trend | "learning" rule: no trend until half a window of history | - |
| 2026-12-19 | Claude | Build the web page: 7 faces, live numbers, last 5 alerts, chart, whistle sound on mood change | `web/index.html`, `web/style.css`, `web/app.js`, `web/Dockerfile` | TODO |
| 2026-12-19 | Claude | docker-compose.yml with collector, brain, web (non-root, read-only) | `docker-compose.yml` | TODO |
| 2026-12-19 | Claude | Build the guard dog in bash: failed logins, new ports, unknown high-CPU processes, changed files (sha256sum); learn a baseline first, alert once per event | `guard/guard.sh`, `guard/Dockerfile`, `guard` service in `docker-compose.yml` | TODO |
| 2026-12-19 | Claude | Bug: file check learned 0 files - busybox `find` has no `-false`, and `2>/dev/null` hid the error | build the `-prune` list without `-false` | - |
| 2026-12-19 | Claude | Build the HTML report of the last hour: tiles, CPU/memory/disk charts with hover, numbers table, time in each mood, alerts | `web/report.html`, `web/report.js`, report part of `web/style.css`; limits and parsers moved to `web/common.js` | TODO |
| 2026-12-19 | Claude | Charts had huge text on a wide screen (SVG viewBox scales with the page) | draw the SVG at its real pixel width, redraw on resize | - |

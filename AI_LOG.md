# AI-use log

Every use of an AI tool: what I asked, what I kept, what I changed.

| Date       | Tool   | What I asked | What I kept | What I changed myself |
|------------|--------|--------------|-------------|-----------------------|
| 2026-12-19 | Claude | Write the brain in bash + awk: learn "normal" from history and predict the mood 30 min ahead | `brain/brain.sh` (moving average for CPU, least-squares line for mem/disk), `brain/Dockerfile` | TODO |
| 2026-12-19 | Claude | A synthetic history generator to test the brain before real data | `brain/gen_synthetic.sh` | TODO |
| 2026-12-19 | Claude | Fix: scripts wrote files relative to the current folder instead of the script folder | the `HERE=...` line in both scripts | - |
| 2026-12-19 | Claude | Write the collector reading /proc, df, /sys; alert on threshold change | `collector/collector.sh`, `collector/Dockerfile` | TODO |
| 2026-12-19 | Claude | Disk showed 1% inside Docker | watch `/data` (mounted from C:) instead of `/` | - |

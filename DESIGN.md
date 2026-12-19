# SysPet - Design Choices

## The creature: Sh7ata the dolphin

**Sh7ata** is a dolphin who lives inside the computer. When the machine is healthy
the sea is calm and Sh7ata swims happily; when the machine struggles, the sea gets rough.

- **Body in every face:** `~` is the tail, `( )` the head, `>` the snout.
- **The way it talks:** Egyptian Franco-Arabic mixed with English, always about the sea.
- **Habit (sound):** Sh7ata **whistles every time its mood changes**.
  Good moods give a high, rising whistle; bad moods a low, falling one.
  When it gets **Scared**, it does sonar clicks ("tik-tik-tik") to look for the danger.
  (Browsers only allow sound after one click on the page, so the page has a "wake Sh7ata" button.)

## The seven moods (draft - redraw them in your own style)

| Mood     | Face          | Sentence                                         | Condition (Part)                         |
|----------|---------------|--------------------------------------------------|------------------------------------------|
| Happy    | `~(^v^)>`     | "El ba7r hady! The sea is calm."                 | nothing above a limit (face)             |
| Tired    | `~(-_-)>zz`   | "Ana ta3ban... swimming against the current."    | CPU >= CPU_LIMIT or load >= LOAD_LIMIT (senses) |
| Hungry   | `~(o_o)>...`  | "3ayez samak! The disk is almost full."          | disk used >= DISK_LIMIT (senses)         |
| Feverish | `~(>_<)>`     | "El maya s5na! The water is boiling."            | temp >= TEMP_LIMIT, or zombies >= ZOMBIE_LIMIT in a VM (senses) |
| Scared   | `~(O_O)>!`    | "Fi shark! Something strange is in the water."   | any guard-dog event (guard dog)          |
| Worried  | `~(._.)>?`    | "Fi 3asifa gaya... a storm in 30 minutes."       | brain predicts trouble (brain)           |
| Sleeping | `~(u_u)>`     | "Shhh... Sh7ata is sleeping on the sea floor."   | low activity for several minutes (face)  |

## A. Log format

`data/history.csv` - CSV with a header, one line every `INTERVAL` seconds (default 10):

```
timestamp,cpu,mem,disk,load,temp,zombies
1797692340,99.7,37.5,69,1.47,NA,0
```

| Field     | Meaning                                    | Source              |
|-----------|--------------------------------------------|---------------------|
| timestamp | Unix seconds (`date +%s`)                  | date                |
| cpu       | % busy during the last interval            | /proc/stat (2 reads)|
| mem       | % used = (MemTotal - MemAvailable)/MemTotal| /proc/meminfo       |
| disk      | % used of the watched disk                 | df -P               |
| load      | 1-minute load average                      | /proc/loadavg       |
| temp      | degrees C, `NA` when there is no sensor    | /sys/class/thermal  |
| zombies   | number of zombie processes                 | /proc/*/status      |

`data/alerts.log` - one line per alert, pipe separated: `date time|part|MOOD|reason`

## B. Thresholds

**TODO - fill in from the stress diary.** Current values are placeholders:
CPU 70%, load 4, disk 90% used, temp 80C, zombies 1, memory (brain) 85%.
First real measurement: idle CPU ~0.5%, memory ~37%, disk 69% (C:), 16 cores.

## C. Personality

See "The creature" above.

## D. Extra metric

**Zombie processes.** Docker runs in a VM, so there is no temperature sensor (`temp=NA`).
A zombie is a finished process whose parent never collected its exit status;
many zombies mean a buggy program, so Sh7ata gets **Feverish**.

## F. Guard dog

`guard/guard.sh` runs every 30 s. The **first round only learns** what is normal
(stored in `data/guard/`), later rounds alert on anything new, **once** per thing:
`date time|guard|SCARED|reason` in `data/alerts.log`. The page then shows Sh7ata **Scared** for 5 minutes.

| Check | How | Alerts when |
|-------|-----|-------------|
| Failed logins | count lines matching `Failed password\|authentication failure\|Invalid user\|FAILED LOGIN` in `/var/log/auth.log` (or `/var/log/secure`) | the count grows |
| New listening ports | `ss -Htuln` (protocol + address:port) | a port that is not in `ports.known` |
| Unknown high-CPU process | two reads of `/proc/<pid>/stat` (utime + stime), 3 s apart | a process uses >= 50% of one core and its name is not in `ALLOWED_PROCS` |
| Changed files | `sha256sum` of our own code (`/watch`) and the host's `/etc/passwd`, `/etc/group` | a file is new, changed or deleted |

Container hardening: runs as user `guard` (uid 1000, not root), `read_only: true`, every host
folder mounted `:ro`; the only writable folder is `data/`. It needs `pid: host` (to see the processes)
and `network_mode: host` (to see the machine's ports, not only its own).

Notes: Docker Desktop's VM has no auth log, so check 1 says "skipped" there; it works on real
Linux (the container joins group `adm`, gid 4, to read the log). Processes started inside WSL
are not seen by check 3 on Docker Desktop (different PID namespace); processes in containers are.

## E. Report style

`web/report.html` - **Sh7ata's logbook**, the hour that ends at the newest line of `history.csv`
(so it also works on old data). Light background (it is meant to be read and printed, not to show a mood),
built once when the page opens; "Print / save as PDF" prints it without the buttons.

1. **Tiles:** average CPU, peak CPU (and when), average memory, disk now, number of alerts, the mood of most of the hour.
2. **Chart:** three small line charts (CPU, memory, disk), all 0-100 % on the same time axis, with the
   limit as a dashed line. One chart per metric instead of three lines in one chart, so no colours to tell apart.
   Moving the mouse over any of them shows the same moment on all three. A gap in the line = the collector was stopped.
3. **Table:** min / average / max / limit / minutes over the limit for every metric.
4. **Time in each mood:** every line of history counts for one interval, with the same rules as the live page.
   Worried is a forecast, so it is shown as the number of brain warnings.
5. **Alerts of the hour**, the brain's latest prediction, and all raw lines (folded).

The limits live in `web/common.js`, shared by the live page and the report.

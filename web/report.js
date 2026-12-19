// Sh7ata - the report of the last hour
// Reads the same files as the live page, keeps the last 60 minutes of history.csv
// (the hour that ENDS at the newest line, so it also works on old data) and draws:
// headline tiles, three small charts, a numbers table, time in each mood, the alerts
// of the hour, the brain's prediction and the raw lines.
// CONFIG, MOODS, $, getText, parseHistory, parseAlerts come from common.js.

const HOUR = 3600;                                  // seconds
const SERIES = [                                    // the three charts, top to bottom
  { key: "cpu",  label: "CPU",    limit: CONFIG.cpu },
  { key: "mem",  label: "Memory", limit: CONFIG.mem },
  { key: "disk", label: "Disk",   limit: CONFIG.disk },
];

const clock = (ts) => new Date(ts * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const clockSec = (ts) => new Date(ts * 1000).toLocaleTimeString();
const round1 = (v) => Math.round(v * 10) / 10;

// make an element with text (textContent: text from a file is never run as HTML)
function el(tag, text, className) {
  const e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  if (className) e.className = className;
  return e;
}

// fill a <table>: first array = header, the rest = rows (a cell may be a string or an element)
function fillTable(table, header, rows) {
  table.innerHTML = "";
  const tr = el("tr");
  header.forEach((h) => tr.appendChild(el("th", h)));
  table.appendChild(el("thead")).appendChild(tr);
  const body = table.appendChild(el("tbody"));
  rows.forEach((cells) => {
    const r = body.appendChild(el("tr"));
    cells.forEach((c) => {
      const td = r.appendChild(el("td"));
      if (c instanceof Node) td.appendChild(c); else td.textContent = c;
    });
  });
}

// ---------- the mood of ONE line (same rules and order as decideMood in app.js) ----------
function moodAt(rows, i, alerts) {
  const r = rows[i];
  const t = r.timestamp * 1000;
  const scared = alerts.some((a) => a.part === "guard" && a.date <= t && t - a.date < CONFIG.scaredMin * 60000);
  if (scared) return "scared";
  if (r.temp !== null && r.temp >= CONFIG.temp) return "feverish";
  if (r.zombies >= CONFIG.zombies) return "feverish";
  if (r.disk >= CONFIG.disk) return "hungry";
  if (r.cpu >= CONFIG.cpu || r.load >= CONFIG.load) return "tired";

  // sleeping: every line of the sleepMin minutes before this one is under sleepCpu
  const since = r.timestamp - CONFIG.sleepMin * 60;
  if (rows[0].timestamp <= since) {
    let calm = true;
    for (let j = i; j >= 0 && rows[j].timestamp >= since; j--) if (rows[j].cpu >= CONFIG.sleepCpu) calm = false;
    if (calm) return "sleeping";
  }
  return "happy";
}

// ---------- 1. headline tiles ----------
function showTiles(hour, moodSeconds, alerts) {
  const avg = (k) => hour.reduce((s, r) => s + r[k], 0) / hour.length;
  const peak = hour.reduce((best, r) => (r.cpu > best.cpu ? r : best), hour[0]);
  const top = Object.entries(moodSeconds).sort((a, b) => b[1] - a[1])[0][0];
  const tiles = [
    { label: "Average CPU", value: round1(avg("cpu")) + "%", note: `limit ${CONFIG.cpu}%` },
    { label: "Peak CPU", value: peak.cpu + "%", note: "at " + clockSec(peak.timestamp) },
    { label: "Average memory", value: round1(avg("mem")) + "%", note: `limit ${CONFIG.mem}%` },
    { label: "Disk now", value: hour[hour.length - 1].disk + "%", note: `limit ${CONFIG.disk}%` },
    { label: "Alerts", value: String(alerts.length), note: "in this hour" },
    { label: "Mostly", value: MOODS[top].face, note: MOODS[top].name, face: true },
  ];
  $("tiles").innerHTML = "";
  tiles.forEach((t) => {
    const div = el("div", undefined, "tile");
    div.append(el("span", t.label, "label"), el("span", t.value, t.face ? "value face-small" : "value"), el("span", t.note, "small"));
    $("tiles").appendChild(div);
  });
}

// ---------- 2. three small charts (SVG) with one shared crosshair ----------
const H = 120, LEFT = 40, RIGHT = 10, TOP = 8, BOTTOM = 20;   // chart size in pixels
let W = 640;                                                  // set to the real width before drawing
const SVG = "http://www.w3.org/2000/svg";

function svgEl(tag, attrs) {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}

function drawCharts(hour, start, end, step) {
  W = Math.max(320, $("charts").clientWidth);      // 1 SVG unit = 1 pixel, so text keeps its size
  const x = (ts) => LEFT + ((ts - start) / (end - start || 1)) * (W - LEFT - RIGHT);
  const y = (v) => TOP + (1 - v / 100) * (H - TOP - BOTTOM);
  const crosshairs = [];
  $("charts").innerHTML = "";

  SERIES.forEach((s) => {
    const wrap = el("div", undefined, "chart");
    wrap.appendChild(el("div", s.label + " %", "chart-title"));
    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `${s.label} over the hour` });

    // recessive grid at 0 / 50 / 100 % with labels
    [0, 50, 100].forEach((v) => {
      svg.appendChild(svgEl("line", { x1: LEFT, x2: W - RIGHT, y1: y(v), y2: y(v), class: "grid" }));
      svg.appendChild(svgEl("text", { x: LEFT - 6, y: y(v) + 4, class: "axis", "text-anchor": "end" })).textContent = v;
    });
    // time labels: start, middle, end
    [start, (start + end) / 2, end].forEach((ts, i) => {
      const anchor = ["start", "middle", "end"][i];
      svg.appendChild(svgEl("text", { x: x(ts), y: H - 4, class: "axis", "text-anchor": anchor })).textContent = clock(ts);
    });

    // the limit, dashed, with its number
    svg.appendChild(svgEl("line", { x1: LEFT, x2: W - RIGHT, y1: y(s.limit), y2: y(s.limit), class: "limit" }));
    svg.appendChild(svgEl("text", { x: W - RIGHT, y: y(s.limit) - 4, class: "axis", "text-anchor": "end" })).textContent = `limit ${s.limit}%`;

    // the line; a jump of more than 3 steps in time = the collector was off -> start a new piece
    let d = "";
    hour.forEach((r, i) => {
      const gap = i === 0 || r.timestamp - hour[i - 1].timestamp > 3 * step;
      d += `${gap ? "M" : "L"}${x(r.timestamp).toFixed(1)},${y(r[s.key]).toFixed(1)} `;
    });
    svg.appendChild(svgEl("path", { d, class: "series" }));

    // crosshair (hidden until hover)
    const line = svgEl("line", { y1: TOP, y2: H - BOTTOM, class: "cross", visibility: "hidden" });
    const dot = svgEl("circle", { r: 4, class: "dot", visibility: "hidden" });
    svg.append(line, dot);
    crosshairs.push({ s, line, dot });

    // a transparent rectangle over the plot catches the mouse
    const hit = svgEl("rect", { x: LEFT, y: 0, width: W - LEFT - RIGHT, height: H, class: "hit" });
    svg.appendChild(hit);
    wrap.appendChild(svg);
    $("charts").appendChild(wrap);
  });

  // hover on any chart: find the nearest line in time and show it on all three
  const tip = $("tooltip");
  const move = (ev) => {
    const rect = ev.currentTarget.ownerSVGElement.getBoundingClientRect();
    const sx = ((ev.clientX - rect.left) / rect.width) * W;             // mouse x in SVG units
    const ts = start + ((sx - LEFT) / (W - LEFT - RIGHT)) * (end - start);
    const r = hour.reduce((best, row) => (Math.abs(row.timestamp - ts) < Math.abs(best.timestamp - ts) ? row : best));
    crosshairs.forEach(({ s, line, dot }) => {
      line.setAttribute("x1", x(r.timestamp)); line.setAttribute("x2", x(r.timestamp));
      dot.setAttribute("cx", x(r.timestamp)); dot.setAttribute("cy", y(r[s.key]));
      line.setAttribute("visibility", "visible"); dot.setAttribute("visibility", "visible");
    });
    tip.innerHTML = "";
    tip.appendChild(el("b", clockSec(r.timestamp)));
    SERIES.forEach((s) => tip.appendChild(el("div", `${s.label}: ${r[s.key]}%`)));
    tip.appendChild(el("div", `Load: ${r.load}`));
    tip.hidden = false;
    tip.style.left = ev.clientX + 14 + "px";
    tip.style.top = ev.clientY + 14 + "px";
  };
  const leave = () => {
    tip.hidden = true;
    crosshairs.forEach(({ line, dot }) => { line.setAttribute("visibility", "hidden"); dot.setAttribute("visibility", "hidden"); });
  };
  document.querySelectorAll("#charts .hit").forEach((h) => {
    h.addEventListener("mousemove", move);
    h.addEventListener("mouseleave", leave);
  });
}

// ---------- 3. numbers table: min / average / max and minutes over the limit ----------
function showSummary(hour, step) {
  const metrics = [
    { key: "cpu", name: "CPU %", limit: CONFIG.cpu },
    { key: "mem", name: "Memory %", limit: CONFIG.mem },
    { key: "disk", name: "Disk used %", limit: CONFIG.disk },
    { key: "load", name: "Load (1 min)", limit: CONFIG.load },
    { key: "temp", name: "Temperature C", limit: CONFIG.temp },
    { key: "zombies", name: "Zombies", limit: CONFIG.zombies },
  ];
  const rows = metrics.map((m) => {
    const values = hour.map((r) => r[m.key]).filter((v) => v !== null);
    if (values.length === 0) return [m.name, "n/a", "n/a", "n/a", String(m.limit), "n/a (VM)"];
    const over = values.filter((v) => v >= m.limit).length * step / 60;
    return [
      m.name,
      String(round1(Math.min(...values))),
      String(round1(values.reduce((a, b) => a + b, 0) / values.length)),
      String(round1(Math.max(...values))),
      String(m.limit),
      over ? round1(over) + " min" : "never",
    ];
  });
  fillTable($("summary"), ["Metric", "Min", "Average", "Max", "Limit", "Time over limit"], rows);
}

// ---------- 4. time in each mood: a bar per mood, longest first ----------
function showMoodTime(moodSeconds, total, worriedCount) {
  const rows = Object.entries(moodSeconds)
    .sort((a, b) => b[1] - a[1])
    .map(([mood, sec]) => {
      const pct = total ? (sec / total) * 100 : 0;
      const bar = el("div", undefined, "hbar");
      bar.appendChild(el("div")).style.width = pct + "%";
      return [el("code", MOODS[mood].face), MOODS[mood].name, bar, `${round1(sec / 60)} min (${Math.round(pct)}%)`];
    });
  rows.push([el("code", MOODS.worried.face), MOODS.worried.name, "", `${worriedCount} warning(s) from the brain`]);
  fillTable($("moodTime"), ["Face", "Mood", "", "Time"], rows);
}

// ---------- 5. alerts table ----------
function showAlerts(alerts) {
  if (alerts.length === 0) {
    fillTable($("alertTable"), ["Time", "Part", "Mood", "Reason"], [["-", "-", "-", "No alerts in this hour. Calm sea!"]]);
    return;
  }
  fillTable($("alertTable"), ["Time", "Part", "Mood", "Reason"],
    alerts.slice().reverse().map((a) => [a.time, a.part, el("span", a.mood, "tag " + a.mood), a.reason]));
}

// ---------- 6. prediction ----------
function showPrediction(p) {
  if (!p) return;
  $("prediction").textContent = `${p.mood === "WORRIED" ? "Storm coming ~(._.)>?" : "Calm sea ahead ~(^v^)>"} - ${p.reason}. ` +
    `In ${p.horizon_min} min: memory ${p.mem_pred}%, disk ${p.disk_pred}%. CPU now ${p.cpu_avg}% (normal ${p.cpu_normal}%).`;
}

// ---------- 7. raw lines ----------
function showRaw(hour) {
  $("rowCount").textContent = hour.length;
  fillTable($("rawTable"), ["Time", "CPU %", "Mem %", "Disk %", "Load", "Temp", "Zombies"],
    hour.map((r) => [clockSec(r.timestamp), r.cpu, r.mem, r.disk, r.load, r.temp === null ? "NA" : r.temp, r.zombies].map(String)));
}

// ---------- build the whole report once ----------
async function buildReport() {
  try {
    const [historyText, alertsText, predictionText] = await Promise.all([
      getText("data/history.csv"), getText("data/alerts.log"), getText("data/prediction.json"),
    ]);
    const rows = parseHistory(historyText);
    if (rows.length < 2) { $("period").textContent = "Not enough measurements yet. Is the collector running?"; return; }

    const end = rows[rows.length - 1].timestamp;
    const start = end - HOUR;
    const firstIndex = rows.findIndex((r) => r.timestamp >= start);
    const hour = rows.slice(firstIndex);
    const allAlerts = parseAlerts(alertsText);
    const alerts = allAlerts.filter((a) => a.date / 1000 >= start && a.date / 1000 <= end + 60);

    // the usual time between two lines (the median ignores the gaps when the collector was off)
    const diffs = hour.slice(1).map((r, i) => r.timestamp - hour[i].timestamp).sort((a, b) => a - b);
    const step = diffs[Math.floor(diffs.length / 2)] || 10;

    // every line counts for "step" seconds of its mood
    const moodSeconds = {};
    for (let i = firstIndex; i < rows.length; i++) {
      const m = moodAt(rows, i, allAlerts);
      moodSeconds[m] = (moodSeconds[m] || 0) + step;
    }
    const covered = hour.length * step;

    const minutes = Math.round((end - hour[0].timestamp) / 60);
    $("period").textContent = `From ${clock(hour[0].timestamp)} to ${clock(end)}: ${hour.length} measurements, one every ${step} s` +
      (minutes < 59 ? ` (only ${minutes} min of history so far)` : "");

    showTiles(hour, moodSeconds, alerts);
    drawCharts(hour, hour[0].timestamp, end, step);
    window.onresize = () => drawCharts(hour, hour[0].timestamp, end, step);   // new width = draw again
    showSummary(hour, step);
    showMoodTime(moodSeconds, covered, alerts.filter((a) => a.mood === "WORRIED").length);
    showAlerts(alerts);
    showPrediction(predictionText ? JSON.parse(predictionText) : null);
    showRaw(hour);
    $("generated").textContent = "Report made " + new Date().toLocaleString() + " from data/history.csv and data/alerts.log";
  } catch (err) {
    console.error(err);
    $("period").textContent = "I can't read my logbook: " + err.message;
  }
}

$("printBtn").addEventListener("click", () => window.print());
buildReport();

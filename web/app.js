// Sh7ata - the face
// Every few seconds: read the data files, decide the mood, update the page,
// and whistle when the mood changes.

// ---------- settings: keep the limits the same as in collector.sh ----------
const CONFIG = {
  refreshMs: 5000,   // how often the page reads the files
  staleSec: 60,      // no new line for 60 s = the collector is probably stopped
  cpu: 70,           // tired
  load: 4,           // tired
  disk: 90,          // hungry (disk used %)
  temp: 80,          // feverish
  zombies: 1,        // feverish (extra metric)
  sleepCpu: 2,       // sleeping: CPU under 2% ...
  sleepMin: 5,       // ... for 5 minutes
  scaredMin: 5,      // scared for 5 minutes after a guard-dog alert
};

// ---------- the seven moods: face, sentence, and which sound to play ----------
const MOODS = {
  happy:    { name: "Happy",    face: "~(^v^)>",    say: "El ba7r hady! The sea is calm.",                sound: "up" },
  tired:    { name: "Tired",    face: "~(-_-)>zz",  say: "Ana ta3ban... swimming against the current.",   sound: "down" },
  hungry:   { name: "Hungry",   face: "~(o_o)>...", say: "3ayez samak! The disk is almost full.",         sound: "down" },
  feverish: { name: "Feverish", face: "~(>_<)>",    say: "El maya s5na! The water is boiling.",           sound: "down" },
  scared:   { name: "Scared",   face: "~(O_O)>!",   say: "Fi shark! Something strange is in the water.",  sound: "clicks" },
  worried:  { name: "Worried",  face: "~(._.)>?",   say: "Fi 3asifa gaya... a storm in 30 minutes.",      sound: "down" },
  sleeping: { name: "Sleeping", face: "~(u_u)>",    say: "Shhh... Sh7ata is sleeping on the sea floor.",  sound: "sleep" },
};

const $ = (id) => document.getElementById(id);   // short helper
let lastMood = null;
let audio = null;                                 // created after the button click

// ---------- reading the files ----------
// "?t=..." and no-store make sure the browser never shows an old copy
async function getText(url) {
  const res = await fetch(url + "?t=" + Date.now(), { cache: "no-store" });
  if (!res.ok) return "";                         // file does not exist yet
  return res.text();
}

// history.csv -> array of objects, e.g. { timestamp: 1797692340, cpu: 99.7, ... }
function parseHistory(text) {
  const lines = text.trim().split("\n").filter((l) => l && !l.startsWith("#"));
  if (lines.length < 2) return [];
  const header = lines[0].trim().split(",");
  return lines.slice(1).map((line) => {
    const values = line.trim().split(",");
    const row = {};
    header.forEach((name, i) => (row[name] = values[i] === "NA" ? null : Number(values[i])));
    return row;
  });
}

// alerts.log line "2026-12-19 14:59:00|senses|TIRED|reason" -> object
function parseAlerts(text) {
  return text.trim().split("\n").filter(Boolean).map((line) => {
    const [time, part, mood, reason] = line.split("|");
    return { time, part, mood, reason, date: new Date(time.replace(" ", "T")) };
  });
}

// ---------- deciding the mood (most serious first) ----------
function decideMood(rows, alerts, prediction) {
  const now = rows[rows.length - 1];

  const lastGuard = alerts.filter((a) => a.part === "guard").pop();
  if (lastGuard && Date.now() - lastGuard.date < CONFIG.scaredMin * 60000)
    return { mood: "scared", why: lastGuard.reason };

  if (now.temp !== null && now.temp >= CONFIG.temp) return { mood: "feverish", why: `temperature ${now.temp} C` };
  if (now.zombies >= CONFIG.zombies) return { mood: "feverish", why: `${now.zombies} zombie process(es)` };
  if (now.disk >= CONFIG.disk) return { mood: "hungry", why: `disk ${now.disk}% used` };
  if (now.cpu >= CONFIG.cpu || now.load >= CONFIG.load) return { mood: "tired", why: `CPU ${now.cpu}%, load ${now.load}` };

  if (prediction && prediction.mood === "WORRIED") return { mood: "worried", why: prediction.reason };

  // sleeping: every line of the last sleepMin minutes is under sleepCpu
  const since = now.timestamp - CONFIG.sleepMin * 60;
  const recent = rows.filter((r) => r.timestamp >= since);
  const coversWindow = rows[0].timestamp <= since;  // we really have sleepMin minutes of data
  if (coversWindow && recent.every((r) => r.cpu < CONFIG.sleepCpu))
    return { mood: "sleeping", why: `CPU under ${CONFIG.sleepCpu}% for ${CONFIG.sleepMin} minutes` };

  return { mood: "happy", why: "everything is below the limits" };
}

// ---------- drawing ----------
function showMood(mood, why) {
  const m = MOODS[mood];
  document.body.dataset.mood = mood;              // CSS changes the sea colour
  $("face").textContent = m.face;
  $("sentence").textContent = m.say;
  $("moodName").textContent = m.name;
  $("why").textContent = why;
  document.title = `${m.face} Sh7ata is ${m.name.toLowerCase()}`;
  document.querySelectorAll(".mood").forEach((el) => el.classList.toggle("active", el.dataset.mood === mood));

  if (lastMood !== null && mood !== lastMood) playSound(m.sound);   // the habit: whistle on change
  lastMood = mood;
}

function showNumbers(now) {
  const percent = (id, value, limit) => {
    $(id).textContent = value + "%";
    $(id + "Bar").style.width = value + "%";
    $(id + "Bar").classList.toggle("high", value >= limit);
  };
  percent("cpu", now.cpu, CONFIG.cpu);
  percent("mem", now.mem, 85);
  percent("disk", now.disk, CONFIG.disk);
  $("load").textContent = now.load;
  $("temp").textContent = now.temp === null ? "n/a (VM)" : now.temp + " C";
  $("zombies").textContent = now.zombies;
  $("updated").textContent = "updated " + new Date(now.timestamp * 1000).toLocaleTimeString();
}

function showAlerts(alerts) {
  const last5 = alerts.slice(-5).reverse();       // newest first
  if (last5.length === 0) return;
  $("alerts").innerHTML = "";
  last5.forEach((a) => {
    const li = document.createElement("li");
    li.innerHTML = `<span class="tag ${a.mood}"></span><span class="time"></span><br><span class="reason"></span>`;
    li.querySelector(".tag").textContent = a.mood;
    li.querySelector(".time").textContent = `${a.time} - ${a.part}`;
    li.querySelector(".reason").textContent = a.reason;   // textContent: never run text from a file as HTML
    $("alerts").appendChild(li);
  });
}

function showPrediction(p) {
  if (!p) return;
  $("prediction").innerHTML = "";
  const title = document.createElement("b");
  title.textContent = p.mood === "WORRIED" ? "Storm coming ~(._.)>?" : "Calm sea ahead ~(^v^)>";
  const reason = document.createElement("p");
  reason.textContent = p.reason;
  const numbers = document.createElement("p");
  numbers.className = "small";
  numbers.textContent = `in ${p.horizon_min} min: memory ${p.mem_pred}%, disk ${p.disk_pred}% | CPU now ${p.cpu_avg}% (normal ${p.cpu_normal}%)`;
  $("prediction").append(title, reason, numbers);
}

// line chart of CPU and memory for the last 30 minutes (plain canvas, no library)
function drawChart(rows) {
  const canvas = $("chart");
  const ctx = canvas.getContext("2d");
  const w = canvas.width, h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const end = rows[rows.length - 1].timestamp;
  const start = Math.max(end - 30 * 60, rows[0].timestamp);   // less than 30 min of data: use what we have
  const data = rows.filter((r) => r.timestamp >= start);
  if (data.length < 2 || end === start) return;
  const x = (t) => ((t - start) / (end - start)) * w;
  const y = (v) => h - (v / 100) * h;

  // grid lines at 25, 50, 75 %
  ctx.strokeStyle = "#e1e8ee";
  ctx.lineWidth = 1;
  [25, 50, 75].forEach((v) => { ctx.beginPath(); ctx.moveTo(0, y(v)); ctx.lineTo(w, y(v)); ctx.stroke(); });

  const line = (key, color) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    data.forEach((r, i) => (i === 0 ? ctx.moveTo(x(r.timestamp), y(r[key])) : ctx.lineTo(x(r.timestamp), y(r[key]))));
    ctx.stroke();
  };
  line("mem", "#1a8fd0");
  line("cpu", "#e07a1f");
}

// ---------- sound: Sh7ata's whistle (Web Audio API, no sound files needed) ----------
function tone(from, to, start, length, type = "sine") {
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, start);
  osc.frequency.exponentialRampToValueAtTime(to, start + length);   // the pitch slides = a whistle
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(0.3, start + 0.03);        // fade in
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);   // fade out
  osc.connect(gain).connect(audio.destination);
  osc.start(start);
  osc.stop(start + length);
}

function playSound(kind) {
  if (!audio) return;                             // sound is off until the button is clicked
  const t = audio.currentTime;
  if (kind === "up")     { tone(900, 1800, t, 0.35); tone(1200, 2400, t + 0.4, 0.3); }   // happy rising whistle
  if (kind === "down")   { tone(1600, 700, t, 0.5); }                                    // sad falling whistle
  if (kind === "sleep")  { tone(600, 400, t, 1.2); }                                     // slow, quiet, low
  if (kind === "clicks") { for (let i = 0; i < 6; i++) tone(3000, 2500, t + i * 0.09, 0.03, "square"); }  // sonar tik-tik
}

$("soundBtn").addEventListener("click", () => {
  if (!audio) {
    audio = new AudioContext();                   // browsers allow sound only after a click
    $("soundBtn").textContent = "Sh7ata is awake (sound on)";
    $("soundBtn").classList.add("on");
    playSound("up");
  }
});

// ---------- the main loop ----------
function buildMoodList() {
  for (const [key, m] of Object.entries(MOODS)) {
    const div = document.createElement("div");
    div.className = "mood";
    div.dataset.mood = key;
    div.innerHTML = `<pre></pre><span></span>`;
    div.querySelector("pre").textContent = m.face;
    div.querySelector("span").textContent = m.name;
    $("moods").appendChild(div);
  }
}

async function update() {
  try {
    const [historyText, alertsText, predictionText] = await Promise.all([
      getText("data/history.csv"),
      getText("data/alerts.log"),
      getText("data/prediction.json"),
    ]);
    const rows = parseHistory(historyText);
    const alerts = parseAlerts(alertsText);
    const prediction = predictionText ? JSON.parse(predictionText) : null;

    if (rows.length === 0) {
      $("sentence").textContent = "Waiting for the first measurement...";
      return;
    }
    const now = rows[rows.length - 1];
    const { mood, why } = decideMood(rows, alerts, prediction);
    showMood(mood, why);
    showNumbers(now);
    showAlerts(alerts);
    showPrediction(prediction);
    drawChart(rows);
    $("stale").hidden = Date.now() / 1000 - now.timestamp < CONFIG.staleSec;
  } catch (err) {
    console.error(err);
    $("sentence").textContent = "I can't read my data files: " + err.message;
  }
}

buildMoodList();
update();
setInterval(update, CONFIG.refreshMs);

// Sh7ata - shared by the live page (app.js) and the report (report.js):
// the limits, the seven moods, and reading the data files.

// ---------- settings: keep the limits the same as in collector.sh and brain.sh ----------
const CONFIG = {
  refreshMs: 5000,   // how often the page reads the files
  staleSec: 60,      // no new line for 60 s = the collector is probably stopped
  cpu: 70,           // tired
  load: 4,           // tired
  mem: 85,           // brain: memory limit (MEM_LIMIT in brain.sh)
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

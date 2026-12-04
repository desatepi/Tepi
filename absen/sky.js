// Latar langit halaman masuk: mengikuti jam dan cuaca Pangandaran saat ini (Open-Meteo, tanpa kunci API).
const LAT = -7.69, LON = 108.65, KEY = "tepi-sky", TTL = 30 * 60e3;

const PH = {
  malam: { s: ["#0A1430", "#1B2A55", "#33406E"], sea: ["#14284A", "#0A1A30"], ink: "#E9EEF8", body: "moon" },
  subuh: { s: ["#28305E", "#A0607A", "#F2A37A"], sea: ["#3D4C78", "#1F2C4E"], ink: "#FFF4EA", body: "sun" },
  pagi: { s: ["#6CB8E6", "#A9D9F1", "#F3E6CF"], sea: ["#3E9BC2", "#1E6F93"], ink: "#123047", body: "sun" },
  siang: { s: ["#3E97D6", "#7DC0EA", "#CDE9F7"], sea: ["#2C8FBF", "#16648C"], ink: "#0F2B44", body: "sun" },
  sore: { s: ["#5C9ED0", "#A9C9DE", "#F4D3A0"], sea: ["#3A8CB0", "#1C5F80"], ink: "#132E44", body: "sun" },
  senja: { s: ["#2E3470", "#C0606A", "#F2A66A"], sea: ["#4A4D7E", "#232A55"], ink: "#FFF1E6", body: "sun" }
};
const phaseOf = (h) => h < 4.5 || h >= 19.25 ? "malam" : h < 6.25 ? "subuh" : h < 10 ? "pagi" : h < 15 ? "siang" : h < 17.25 ? "sore" : "senja";
const WX = (c) => c == null ? ["cerah", ""] : c === 0 ? ["cerah", "Cerah"] : c <= 2 ? ["berawan", "Cerah berawan"] : c === 3 ? ["mendung", "Mendung"] : c <= 48 ? ["kabut", "Berkabut"] : c <= 57 ? ["gerimis", "Gerimis"] : c <= 67 ? ["hujan", "Hujan"] : c <= 77 ? ["hujan", "Hujan"] : c <= 82 ? (c === 80 ? ["gerimis", "Hujan ringan"] : ["hujan", "Hujan deras"]) : ["badai", "Hujan petir"];

let el, wx = null, timer = 0, last = "";
const now = () => { const d = new Date(); return d.getHours() + d.getMinutes() / 60; };

function stars() {
  let r = 7, g = [];
  const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 70; i++) { const s = rnd() < 0.15 ? 2 : 1; g.push(`radial-gradient(${s}px ${s}px at ${(rnd() * 100).toFixed(1)}% ${(rnd() * 62).toFixed(1)}%, rgba(255,255,255,${(0.45 + rnd() * 0.5).toFixed(2)}), transparent)`); }
  return g.join(",");
}

function paint() {
  if (!el) return;
  const h = now(), ph = phaseOf(h), P = PH[ph], [kind, label] = WX(wx?.code);
  const gloom = { cerah: 0, berawan: 0.05, mendung: 0.32, kabut: 0.25, gerimis: 0.35, hujan: 0.48, badai: 0.6 }[kind];
  const clouds = { cerah: 1, berawan: 3, mendung: 5, kabut: 3, gerimis: 5, hujan: 6, badai: 6 }[kind];
  const key = [ph, kind, Math.round(h * 4), wx?.temp].join();
  if (key === last) return; last = key;
  // posisi matahari / bulan mengikuti jam
  let t = P.body === "sun" ? (h - 5.75) / 12.5 : ((h < 12 ? h + 24 : h) - 18.5) / 11.5;
  t = Math.min(Math.max(t, 0.04), 0.96);
  const bx = 10 + t * 80, by = 24 - Math.sin(t * Math.PI) * 14;
  const dark = ph === "malam";
  el.className = `sky ${ph} ${kind}`;
  el.style.cssText = `--s1:${P.s[0]};--s2:${P.s[1]};--s3:${P.s[2]};--w1:${P.sea[0]};--w2:${P.sea[1]};--ink:${P.ink};--gloom:${gloom};--bx:${bx}%;--by:${by}%`;
  el.innerHTML = `
    ${dark && gloom < 0.3 ? `<i class="stars" style="background:${stars()}"></i>` : ""}
    <i class="orb ${P.body}" style="opacity:${gloom > 0.3 ? 0.25 : 1}"></i>
    <i class="gloom"></i>
    ${Array.from({ length: clouds }, (_, i) => `<i class="cloud" style="--y:${6 + ((i * 37) % 44)}%;--d:${70 + ((i * 23) % 60)}s;--o:${-((i * 41) % 70)}s;--z:${0.7 + ((i * 13) % 6) / 10}"></i>`).join("")}
    ${kind === "gerimis" || kind === "hujan" || kind === "badai" ? `<i class="rain ${kind}"></i>` : ""}
    ${kind === "badai" ? '<i class="flash"></i>' : ""}
    ${kind === "kabut" ? '<i class="fog"></i>' : ""}
    <svg class="sea" viewBox="0 0 1200 200" preserveAspectRatio="none"><path class="w1" d="M0 60 Q150 30 300 60 T600 60 T900 60 T1200 60 T1500 60 T1800 60 V200 H0Z"/><path class="w2" d="M0 95 Q150 70 300 95 T600 95 T900 95 T1200 95 T1500 95 T1800 95 V200 H0Z"/></svg>
    ${label ? `<span class="wx">Pangandaran · ${wx.temp != null ? Math.round(wx.temp) + "° · " : ""}${label}</span>` : ""}`;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (document.body.classList.contains("islogin")) { meta?.setAttribute("content", P.s[0]); document.documentElement.style.background = P.sea[1]; }
}

async function load() {
  try { const c = JSON.parse(localStorage.getItem(KEY) || "null"); if (c && Date.now() - c.t < TTL) { wx = c; paint(); return; } } catch {}
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}&current=temperature_2m,weather_code&timezone=Asia%2FJakarta`);
    const j = await r.json();
    wx = { code: j.current?.weather_code, temp: j.current?.temperature_2m, t: Date.now() };
    try { localStorage.setItem(KEY, JSON.stringify(wx)); } catch {}
  } catch {}
  paint();
}

function sync() {
  const on = document.body.classList.contains("islogin");
  if (on && !timer) { last = ""; paint(); load(); timer = setInterval(() => { paint(); if (!wx || Date.now() - wx.t > TTL) load(); }, 60e3); }
  if (!on && timer) {
    clearInterval(timer); timer = 0;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", "#F6F1E8");
    document.documentElement.style.background = "";
  }
}

export function initSky() {
  el = document.createElement("div");
  el.id = "sky"; el.setAttribute("aria-hidden", "true");
  document.body.prepend(el);
  new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && timer) { last = ""; paint(); } });
  sync();
}

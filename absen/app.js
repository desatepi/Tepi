import { initSky } from "./sky.js";
import { SO_ITEMS, soNum } from "./so-data.js";
import { NAMA_KEDAI } from "./config.js";
import { createBackend } from "./data.js";
import { liburOf, LIBUR } from "./libur.js";
import { gasCode } from "./gas.js";

/* ================= utilitas ================= */
const $ = (s) => document.querySelector(s);
const ST = [["H", "Hadir"], ["I", "Izin"], ["S", "Sakit"], ["C", "Cuti"], ["L", "Libur"], ["A", "Alpa"]];
const SL = Object.fromEntries(ST);
const HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const BLN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const UNITS = ["shot", "cup", "porsi", "scoop", "pcs", "gr", "kg", "ml", "liter", "botol", "pack", "sachet"];
const REASONS = ["Kalibrasi / QC", "Basi / Tidak Layak", "Tumpah", "Pecah", "Icing", "Squad Drinks", "Photo Shoot", "Compliment", "Talent/Band", "Content"];
// alasan lama -> alasan baru (tombol cepat yang sudah tersimpan)
const reasonOf = (r) => REASONS.includes(r) ? r : ({ Kalibrasi: "Kalibrasi / QC", Basi: "Basi / Tidak Layak", Konten: "Content", "Icing / tester": "Icing", "Tumpah / jatuh": "Tumpah", "Basi / rusak": "Basi / Tidak Layak", Kadaluarsa: "Basi / Tidak Layak" })[r] || REASONS[0];
const DEF_CFG = {
  off: [], jam: "08:00", tol: 5, geoOn: false, loc: null, rad: 100, picOn: false,
  shifts: [{ id: "pagi", name: "Pagi", start: "09:30", end: "17:30", days: { 6: { start: "08:30", end: "16:30" }, 0: { start: "08:30", end: "16:30" } }, color: "#F0A04B" }, { id: "sore", name: "Sore", start: "14:30", end: "22:00", days: { 6: { start: "15:30", end: "23:00" }, 0: { start: "14:30", end: "22:00" } }, color: "#1F5C5A" }],
  presets: [{ label: "Espresso", name: "Hot Coffee - Espresso", unit: "pcs", reason: "Kalibrasi / QC" }, { label: "Susu UHT", name: "UHT Milk Diamond (Bar)", unit: "ml", reason: "Tumpah" }, { label: "Fresh milk", name: "Fresh Milk Indomilk", unit: "ml", reason: "Tumpah" }],
  sdQuota: 1, sdPrice: 0, price: {}, otRate: 10000, remindAt: "20:00", remindOn: true, vendorAuto: true, hbWa: "", vendorGroup: "", vendorGroupName: ""
};
const pad = (n) => String(n).padStart(2, "0");
const fmt = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const prs = (s) => { const [a, b, c] = s.split("-").map(Number); return new Date(a, b - 1, c); };
const addD = (s, n) => { const d = prs(s); d.setDate(d.getDate() + n); return fmt(d); };
const nice = (s) => { const d = prs(s); return d.getDate() + " " + BLN[d.getMonth()].slice(0, 3) + " " + d.getFullYear(); };
const dm = (s) => { const d = prs(s); return d.getDate() + " " + BLN[d.getMonth()].slice(0, 3); };
const short = (s) => { const d = prs(s); return HARI[d.getDay()].slice(0, 3) + " " + d.getDate() + " " + BLN[d.getMonth()].slice(0, 3); };
const longD = (s) => { const d = prs(s); return HARI[d.getDay()] + ", " + d.getDate() + " " + BLN[d.getMonth()] + " " + d.getFullYear(); };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const rp = (n) => "Rp " + Math.round(+n || 0).toLocaleString("id-ID");
const qn = (n) => (+n || 0).toLocaleString("id-ID", { maximumFractionDigits: 2 });
const today = () => fmt(new Date());
const hm = (ms) => { const d = new Date(ms); return pad(d.getHours()) + ":" + pad(d.getMinutes()); };
const mins = (t) => { const [a, b] = String(t).split(":").map(Number); return a * 60 + (b || 0); };
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const range = (a, b) => { if (a > b) [a, b] = [b, a]; const o = []; for (let d = a; d <= b && o.length < 370; d = addD(d, 1)) o.push(d); return o; };
const monday = (s) => { const d = prs(s), w = (d.getDay() + 6) % 7; return addD(s, -w); };
const ymOf = (s) => s.slice(0, 7);
const prevYm = (ym) => { const [y, m] = ym.split("-").map(Number); return fmt(new Date(y, m - 2, 1)).slice(0, 7); };
const shiftYm = (ym, n) => { const [y, m] = ym.split("-").map(Number); return fmt(new Date(y, m - 1 + n, 1)).slice(0, 7); };
const haversine = (a, b) => { const R = 6371000, r = (x) => x * Math.PI / 180, dLa = r(b.lat - a.lat), dLo = r(b.lng - a.lng); const h = Math.sin(dLa / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
const meters = (m) => m >= 1000 ? (m / 1000).toLocaleString("id-ID", { maximumFractionDigits: 1 }) + " km" : Math.round(m) + " m";

/* ================= state ================= */
let api = null, user = null, role = "load", view = "";
let people = {}, hr = {}, attM = {}, attC = {}, req = {}, wst = {}, order = {}, sched = {}, ot = {}, shop = {}, waMap = {}, piket = {}, soM = {}, inv = {}, mates = {}, bWk = null, pay = {}, payYm = (+today().slice(8) >= 25 ? shiftYm(ymOf(today()), 1) : ymOf(today())), sugg = null, cfg = structuredClone(DEF_CFG);
let swaps = {}, cals = {}, kasM = {}, sd = {}, ice = {};
let mon = ymOf(today()), wMon = mon, oDay = today(), jWeek = monday(today()), dWeek = monday(today()), wReason = REASONS[0], cType = "C";
let installEvt = null, tTab = "tim";

const toast = (m) => { const t = $("#toast"); t.textContent = m; t.classList.remove("out"); t.hidden = false; clearTimeout(toast.t); clearTimeout(toast.h); toast.t = setTimeout(() => { t.classList.add("out"); toast.h = setTimeout(() => { t.hidden = true; t.classList.remove("out"); }, 220); }, 3200); };
const buzz = (p) => { try { navigator.vibrate?.(p); } catch {} };
const fail = (e) => { console.error(e); buzz(60); toast(e?.code === "permission-denied" ? "Tidak punya izin untuk itu." : "Gagal: " + (e?.message || e?.code || e)); };
const isOff = (d) => (cfg.off || []).includes(prs(d).getDay());
const editing = (el) => el && el.contains(document.activeElement) && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName);
const nm = (id) => people[id]?.name || mates[id]?.name || (String(id).startsWith("inv:") ? inv[String(id).slice(4)]?.name : "") || "Barista";
// tim untuk penjadwalan: barista aktif + nama terdaftar yang belum daftar (id "inv:<nama>")
const isInv = (id) => String(id).startsWith("inv:");
const schedTeam = () => role === "bar" ? Object.keys(mates) : role === "hb" ? [...team(), ...Object.values(inv).filter((x) => !x.uid).sort((a, b) => a.name.localeCompare(b.name)).map((x) => "inv:" + x.id)] : team();
const allTeam = () => Object.keys(people).filter((id) => people[id].role !== "pending").sort((a, b) => (people[a].t || 0) - (people[b].t || 0));
const pendingStaff = () => Object.keys(people).filter((id) => people[id].role === "pending");
const team = () => allTeam().filter((id) => hr[id]?.active !== false);
const dayOf = (id, d) => attM[id + "_" + d] || attC[id + "_" + d] || null;
const tIn = (v) => (v?.ts ? hm(v.ts) : v?.in || "");
const tOut = (v) => (v?.outTs ? hm(v.outTs) : v?.out || "");
const shiftById = (sid) => (cfg.shifts || []).find((s) => s.id === sid) || null;
// jam shift bisa berbeda per hari: days[6] = Sabtu, days[0] = Minggu, selainnya = Senin–Jumat
const shiftAt = (s, d) => { if (!s || s === "off") return s; const o = s.days?.[prs(d).getDay()]; return o?.start ? { ...s, start: o.start, end: o.end || s.end } : s; };
const shiftOf = (id, d) => { const v = sched[ymOf(d)]?.d?.[d]?.[id]; return v === "off" ? "off" : shiftAt(shiftById(v), d); };
const shiftTimesTxt = (s) => { const w = `${s.start}–${s.end}`, sa = s.days?.[6]?.start ? `${s.days[6].start}–${s.days[6].end}` : w, mi = s.days?.[0]?.start ? `${s.days[0].start}–${s.days[0].end}` : w; return sa === w && mi === w ? w : `Sen–Jum ${w} · Sab ${sa} · Min ${mi}`; };
const startTime = (id, d) => { const s = shiftOf(id, d); return s && s !== "off" ? s.start : cfg.jam; };
const lateMin = (v, id, d) => { if (v?.s !== "H" || !tIn(v)) return 0; const st = startTime(id, d); if (!st) return 0; const m = mins(tIn(v)) - mins(st); return m > (+cfg.tol || 0) ? m : 0; };
const priceOf = (n) => +(cfg.price || {})[String(n).trim().toLowerCase()] || 0;
// harga waste dari Item List (Purchasing Form), khusus head bar: [kategori, unit, detail, ml/gr per pcs, ml|gr, harga, pcs per unit]
const wCat = (n) => hbc.witem?.[n] || null;
const costOf = (i) => { const e = wCat(i.name); if (e) { const ppp = (+e[5] || 0) / (+e[6] || 1), q = +i.qty || 0; return Math.round(/^(ml|gr)$/.test(i.unit) ? (e[3] ? q / e[3] * ppp : 0) : q * ppp); } return (+i.qty || 0) * priceOf(i.name); };
const avatar = (id, sm) => { let x = 0; for (const c of String(id)) x = (x * 31 + c.charCodeAt(0)) % 360; const w = nm(id).trim().split(/\s+/); return `<span class="av ${sm ? "sm" : ""}" style="--h:${x}" aria-hidden="true">${esc((((w[0] || "")[0] || "") + ((w[1] || "")[0] || "")).toUpperCase())}</span>`; };
const KI = { ok: '<path d="m5 12 4 4 10-10"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>', bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/>', trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h1M3 12h1M3 18h1"/>', bean: '<ellipse cx="12" cy="12" rx="6" ry="9" transform="rotate(30 12 12)"/><path d="M9 5c2 4 4 10 6 14"/>', tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.5"/>', warn: '<path d="M12 3 2 21h20zM12 10v5M12 18v.5"/>', pin: '<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>' };
const svg = (k, s = 19) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${KI[k]}</svg>`;
const kpi = (ic, c, val, lab, hot) => `<div class="kpi ${hot ? "hot" : ""}" style="--c:${c}"><i class="ki">${svg(ic)}</i><b>${val}</b><span>${lab}</span></div>`;

/* ================= cuti ================= */
function months(a, b) { const A = prs(a), B = prs(b); let m = (B.getFullYear() - A.getFullYear()) * 12 + B.getMonth() - A.getMonth(); if (B.getDate() < A.getDate()) m--; return Math.max(0, m); }
function plusMonths(a, n) { const A = prs(a), y = A.getFullYear(), m = A.getMonth() + n, last = new Date(y, m + 1, 0).getDate(); return fmt(new Date(y, m, Math.min(A.getDate(), last))); }
const startOf = (id) => hr[id]?.start || (people[id]?.t > 1e12 ? fmt(new Date(people[id].t)) : today());
function cuti(id) {
  const start = startOf(id), t = today(), earned = start <= t ? months(start, t) : 0, saldo = +hr[id]?.saldo || 0;
  const used0 = +hr[id]?.used0 || 0;
  let usedApp = 0; for (const v of Object.values(attC)) if (v.uid === id && v.s === "C" && v.date >= start) usedApp++;
  const used = usedApp + used0;
  return { start, earned, saldo, used, used0, usedApp, quota: saldo + earned, sisa: saldo + earned - used, next: plusMonths(start, earned + 1) };
}
/* ---------- lembur ---------- */
const otRate = () => +cfg.otRate || 10000;
const isBu = (o) => o.kind === "bu";
const otAmt = (o) => isBu(o) ? +o.rate || 0 : Math.round(((+o.minutes || 0) / 60) * (+o.rate || otRate()));
// gaji pokok & uang makan per barista (diatur head bar) -> nilai 1 shift back up
const dayDiv = () => Math.max(20, +cfg.dayDiv || 26);
const baseOf = (id) => +hr[id]?.base || 0;
// gaji dihitung per hari: hr.day (lama: gaji pokok ÷ pembagi)
const dailyOf = (id) => +hr[id]?.day || (baseOf(id) ? Math.round(baseOf(id) / dayDiv()) : 0);
const mealOf = (id) => +hr[id]?.meal || +cfg.mealRate || 0;
const buRate = (id) => (dailyOf(id) ? dailyOf(id) + mealOf(id) : 0);
const otTxt = (o) => isBu(o) ? "Back up 1 shift" : jamTxt(+o.minutes);
// rekap lembur; bisa per bulan (ym) atau rentang tanggal (periode gaji 25-24)
const otOf = (id, ym, from, to) => { const r = { okMin: 0, okRp: 0, hRp: 0, bu: 0, buRp: 0, waitMin: 0, waitRp: 0, n: 0 }; for (const o of Object.values(ot)) { if (o.uid !== id || (ym && o.ym !== ym) || (from && (o.date < from || o.date > to))) continue; if (o.status === "ok") { r.okRp += otAmt(o); if (isBu(o)) { r.bu++; r.buRp += otAmt(o); } else { r.okMin += +o.minutes; r.hRp += otAmt(o); } } else if (o.status === "wait") { r.waitMin += +o.minutes; r.waitRp += otAmt(o); r.n++; } } return r; };
const jamTxt = (m) => { if (m % 60 === 0) return m / 60 + " jam"; const h = Math.floor(m / 60), r = m % 60; return (h ? h + " j" : "") + (h && r ? " " : "") + (r || !h ? r + " m" : ""); };
const normWa = (s) => { let d = String(s || "").replace(/\D/g, ""); if (d.startsWith("0")) d = "62" + d.slice(1); else if (d.startsWith("8")) d = "62" + d; return /^62\d{8,14}$/.test(d) ? d : null; };
const showWa = (d) => (d ? "0" + String(d).slice(2) : "");
const workDays = (a, b) => range(a, b).filter((d) => !isOff(d));
const reqsOf = (id) => Object.values(req).filter((r) => !id || r.uid === id).sort((a, b) => (b.t || 0) - (a.t || 0));
const ST_TXT = { wait: "Menunggu", ok: "Disetujui", no: "Ditolak", x: "Dibatalkan" };
function count(id, ym) {
  const c = { H: 0, I: 0, S: 0, C: 0, L: 0, A: 0, T: 0 };
  for (const v of Object.values(attM)) if (v.uid === id && v.ym === ym && c[v.s] !== undefined) { c[v.s]++; if (lateMin(v, id, v.date)) c.T++; }
  return c;
}

/* ================= menu & render ================= */
const IC = { ice: '<path d="M8 11a4 4 0 0 1 8 0z"/><path d="M8 11l4 10 4-10"/><path d="M10 7.5a2 2 0 0 1 4 0"/>', squad: '<path d="M6 8h11l-1.2 12H7.2z"/><path d="M17 11h1.4a2.5 2.5 0 0 1 0 5H16.6"/><path d="M9 3.5c0 1.4 1.4 1.4 1.4 2.8M12.8 3.5c0 1.4 1.4 1.4 1.4 2.8"/>', stok: '<path d="M4 7.5 12 3l8 4.5v9L12 21l-8-4.5z"/><path d="M4 7.5 12 12l8-4.5M12 12v9"/>', absen: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="m8 12 3 3 5-6"/>', cuti: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>', waste: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', dash: '<rect x="3" y="3" width="8" height="10" rx="1.5"/><rect x="13" y="3" width="8" height="6" rx="1.5"/><rect x="13" y="11" width="8" height="10" rx="1.5"/><rect x="3" y="15" width="8" height="6" rx="1.5"/>', belanja: '<path d="M5 8h14l-1 12H6zM9 8a3 3 0 0 1 6 0"/>', tim: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20a7 7 0 0 1 14 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a7 7 0 0 1 4 6"/>', jadwal: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 13h3M13 13h3M8 17h3"/>' };
const MENUS = { bar: [["babsen", "Absen", "absen"], ["bso", "Stok", "stok"], ["bbelanja", "Belanja", "belanja"], ["bcuti", "Cuti", "cuti"], ["bwaste", "Waste", "waste"], ["bsquad", "Squad", "squad"], ["bice", "Es krim", "ice"]], hb: [["hdash", "Dashboard", "dash"], ["habsen", "Absen", "absen"], ["hjadwal", "Jadwal", "jadwal"], ["hwaste", "Waste", "waste"], ["hice", "Es krim", "ice"], ["hbelanja", "Belanja", "belanja"], ["htim", "Tim", "tim"]] };
let menuHtml = "";
// Menu Stok hanya untuk barista yang kebagian piket Stock Opname hari ini
const canSo = () => role === "bar" && !!user && pkWho("so", today()) === user.uid;
// Menu Belanja hanya muncul mulai jam pengingat (default 20.00) untuk barista yang bertugas di jam itu
function canShop() {
  if (role !== "bar" || !user) return false;
  const t = today(), at = mins(cfg.remindAt || "20:00"), now = new Date().getHours() * 60 + new Date().getMinutes();
  if (now < at) return false;
  const sh = shiftOf(user.uid, t);
  if (sh && sh !== "off" && sh.start && sh.end) { const a = mins(sh.start); let b = mins(sh.end); if (b <= a) b += 1440; return at >= a && at < b; }
  const v = dayOf(user.uid, t); return !sh && v?.s === "H" && !!tIn(v);
}
const allowed = (v) => (v !== "bso" || canSo()) && (v !== "bbelanja" || canShop());
{ let last = null; setInterval(() => { if (role !== "bar") return; const k = canShop() + "|" + canSo(); if (last !== null && k !== last) render(); last = k; }, 30000); }
function renderMenu() {
  const m = (MENUS[role] || []).filter(([v]) => allowed(v)), pend = role === "hb" ? reqsOf().filter((r) => r.status === "wait").length : 0;
  const html = m.map(([v, l, i]) => `<a href="#${v}" ${v === view || (v === "hwaste" && view === "hsquad") ? 'aria-current="page"' : ""} aria-label="${l}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">${IC[i]}</svg><span class="lb">${l}</span>${v === "hdash" && pend ? `<span class="badge">${pend}</span>` : ""}</a>`).join("");
  if (html !== menuHtml) { menuHtml = html; $("#menu").innerHTML = html; }
}
const VIEWS = { bar: ["babsen", "bso", "bbelanja", "bcuti", "bwaste", "bsquad", "bice"], hb: ["hdash", "habsen", "hjadwal", "hwaste", "hsquad", "hice", "hbelanja", "htim", "hgaji"] };
let rq = 0;
const toTop = () => { document.body.scrollTop = 0; scrollTo(0, 0); };
function render() { if (rq) return; rq = requestAnimationFrame(() => { rq = 0; doRender(); }); }
function doRender() {
  { const k = (cfg.iceAdd || []).join("|"); if (WBASE.length && k !== wKey) { wKey = k; wBuild(); } }
  const vs = (VIEWS[role] || []).filter(allowed);
  if (vs.includes(location.hash.slice(1))) view = location.hash.slice(1);
  else if (vs.length && !vs.includes(view)) view = vs[0];
  for (const s of document.querySelectorAll("main>section")) s.hidden = s.id !== "v-" + (vs.length ? (view === "hice" ? "bice" : view) : role);
  renderMenu(); renderPushBar(); if (role !== "load") hideSplash();
  if (role === "bar") maybeInstall();
  document.body.classList.toggle("noside", !vs.length);
  document.body.classList.toggle("islogin", role === "login");
  document.body.classList.toggle("r-bar", role === "bar" || role === "wait");
  document.body.classList.toggle("r-hb", role === "hb");
  $("#sideFoot").hidden = !user;
  $("#whoami").textContent = role === "hb" ? "Head bar" : role === "bar" && user ? "Barista · " + nm(user.uid) : "Absensi & operasional";
  if (user && vs.length) try {
    ({ babsen: renderBAbsen, bso: renderBSo, bbelanja: renderBBelanja, bcuti: renderBCuti, bwaste: renderBWaste, bsquad: renderBSquad, hsquad: renderHSquad, bice: renderIce, hice: renderIce, hdash: renderHDash, habsen: renderHAbsen, hjadwal: renderJadwal, hwaste: renderHWaste, hbelanja: renderHBelanja, htim: renderHTim, hgaji: renderHGaji }[view] || (() => {}))();
  } catch (e) { console.error(e); }
  const names = new Set((cfg.presets || []).map((p) => p.name)), wh = new Set();
  for (const i of Object.values(wst)) names.add(i.name);
  for (const d in order) for (const i of order[d].items || []) { names.add(i.name); if (i.where) wh.add(i.where); }
  $("#dlItems").innerHTML = [...names].sort().map((n) => `<option value="${esc(n)}">`).join("");
  $("#dlWhere").innerHTML = [...wh].sort().map((n) => `<option value="${esc(n)}">`).join("");
}
addEventListener("hashchange", () => { view = location.hash.slice(1); document.body.classList.remove("navmin"); render(); toTop(); });
// bar bawah mengecil saat scroll ke bawah, membesar lagi saat scroll ke atas / sampai atas
{ let lastY = 0, acc = 0;
  const onScroll = (y) => { const d = y - lastY; lastY = y; if (y < 40) { acc = 0; document.body.classList.remove("navmin"); return; } acc = (Math.sign(d) === Math.sign(acc) ? acc : 0) + d; if (acc > 24) document.body.classList.add("navmin"); else if (acc < -18) document.body.classList.remove("navmin"); };
  document.body.addEventListener("scroll", () => onScroll(document.body.scrollTop), { passive: true });
  addEventListener("scroll", () => onScroll(scrollY), { passive: true });
  document.addEventListener("click", (e) => { if (e.target.closest(".menu") && document.body.classList.contains("navmin") && !e.target.closest("a[aria-current]")) document.body.classList.remove("navmin"); }); }


/* ================= kesan profesional: splash, status jaringan, tarik untuk refresh, tanda berhasil ================= */
const T0 = performance.now(); let splashDone = false;
function hideSplash(now) {
  if (splashDone) return; splashDone = true;
  const go = () => { const s = $("#splash"); if (!s) return; s.classList.add("gone"); setTimeout(() => s.remove(), 600); };
  const wait = now ? 0 : Math.max(0, 650 - (performance.now() - T0)); setTimeout(go, wait);
}
setTimeout(() => hideSplash(true), 9000);
function showDone(title, time) {
  buzz([18, 40, 18]);
  document.querySelector("#done")?.remove();
  const d = document.createElement("div"); d.id = "done"; d.setAttribute("role", "status");
  d.innerHTML = `<div class="dn"><svg viewBox="0 0 96 96" aria-hidden="true"><circle cx="48" cy="48" r="46"/><path d="M29 49l13 13 25-27"/></svg><b>${esc(title)}</b>${time ? `<small>${esc(time)}</small>` : ""}</div>`;
  document.body.appendChild(d);
  const bye = () => { if (!d.isConnected) return; d.classList.add("out"); setTimeout(() => d.remove(), 260); };
  d.onclick = bye; setTimeout(bye, 1250);
}
(() => {
  const n = $("#net"); let t = 0;
  const show = (on) => { clearTimeout(t); n.textContent = on ? "Kembali online" : "Kamu sedang offline"; n.classList.toggle("ok", on); n.classList.add("show"); if (on) t = setTimeout(() => n.classList.remove("show"), 2200); };
  addEventListener("offline", () => { buzz(40); show(false); });
  addEventListener("online", () => { show(true); render(); });
  if (navigator.onLine === false) show(false);
})();
(() => {
  if (!matchMedia("(pointer: coarse)").matches) return;
  const p = $("#ptr"), ic = p.querySelector("svg"), sc = () => document.body.scrollTop || document.documentElement.scrollTop || 0;
  let y0 = null, dy = 0, busy = false;
  const set = (v) => { const k = Math.min(v, 90); p.style.transform = `translateY(${k - 50}px)`; p.style.opacity = Math.min(1, k / 50); ic.style.transform = `rotate(${k * 4}deg)`; };
  document.addEventListener("touchstart", (e) => { if (busy || !sheet.hidden || sc() > 0 || e.touches.length > 1 || e.target.closest("input,textarea,select,.pane,.menu")) { y0 = null; return; } y0 = e.touches[0].clientY; dy = 0; p.style.transition = "none"; }, { passive: true });
  document.addEventListener("touchmove", (e) => { if (y0 == null) return; if (sc() > 0) { y0 = null; set(0); return; } dy = Math.max(0, (e.touches[0].clientY - y0) * 0.5); set(dy); }, { passive: true });
  document.addEventListener("touchend", () => {
    if (y0 == null) return; y0 = null; p.style.transition = "transform .3s var(--ease),opacity .3s";
    if (dy >= 64) { busy = true; buzz(12); set(70); p.classList.add("go"); setTimeout(() => location.reload(), 450); }
    else set(0);
  }, { passive: true });
})();
/* ================= sheet ================= */
const sheet = $("#sheet"), pane = $("#pane"); let lastFocus = null, onClose = null, sheetLock = false;
const touch = matchMedia("(pointer: coarse)").matches;
function open(html, init) {
  sheetLock = false; onClose?.(); onClose = null; lastFocus = document.activeElement; sheet.classList.remove("mid"); pane.innerHTML = html;
  // tombol kembali (Android) / gesture back menutup lembar, bukan pindah halaman
  if (!history.state?.sheet) { try { history.pushState({ sheet: 1 }, ""); } catch {} }
  sheet.hidden = false; init?.();
  // tombol tutup di pojok kanan atas semua lembar (kecuali lembar wajib)
  if (!sheetLock) pane.insertAdjacentHTML("afterbegin", '<button type="button" class="pxclose" data-close aria-label="Tutup"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>');
  // di HP jangan langsung munculkan keyboard; fokus ke lembar saja
  const f = pane.querySelector("[autofocus]") || (touch ? null : pane.querySelector("input,select,button,textarea"));
  if (f) f.focus(); else { pane.tabIndex = -1; pane.focus({ preventScroll: true }); }
}
// salinan lembar yang meluncur turun saat ditutup; lembar aslinya langsung tersembunyi supaya alur kode tetap sama
const calm = matchMedia("(prefers-reduced-motion: reduce)");
function ghostSheet() {
  if (calm.matches || sheet.hidden) return;
  document.querySelectorAll(".sheet.ghost").forEach((g) => g.remove());
  const g = sheet.cloneNode(true); g.removeAttribute("id"); g.classList.add("ghost"); g.setAttribute("aria-hidden", "true");
  g.querySelectorAll("[id]").forEach((e) => e.removeAttribute("id")); g.querySelectorAll("video").forEach((v) => v.remove());
  document.body.appendChild(g); setTimeout(() => g.remove(), 240);
}
function close(force) {
  if (sheetLock && force !== true) return; // lembar wajib (keterangan tidak masuk) tidak bisa ditutup
  sheetLock = false; onClose?.(); onClose = null; ghostSheet(); sheet.hidden = true; sheet.classList.remove("mid"); pane.innerHTML = "";
  if (!touch) lastFocus?.focus?.();
}
addEventListener("popstate", () => { if (!sheet.hidden) { if (sheetLock) { try { history.pushState({ sheet: 1 }, ""); } catch {} } else close(); } });
// keyboard HP terbuka → sembunyikan bar bawah supaya tidak menutupi isian
document.addEventListener("focusin", (e) => { if (touch && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && !/checkbox|radio|date|time|file/.test(e.target.type || "")) document.body.classList.add("kbd"); });
document.addEventListener("focusout", () => setTimeout(() => { const a = document.activeElement; if (!a || !/INPUT|TEXTAREA|SELECT/.test(a.tagName)) document.body.classList.remove("kbd"); }, 60));
sheet.addEventListener("click", (e) => { if (e.target === sheet || e.target.closest("[data-close]")) close(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !sheet.hidden) close(); });
async function copy(t, ok) { try { await navigator.clipboard.writeText(t); toast(ok); } catch { open(`<h2>Salin manual</h2><p class="sub">Tekan lama teks di bawah lalu pilih Salin.</p><textarea rows="10" readonly>${esc(t)}</textarea><div class="acts"><button class="btn" data-close>Tutup</button></div>`); } }
function download(name, text, type = "text/csv") { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }

/* ================= GPS & kamera ================= */
function geoHelp() {
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent), app = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  const li = ios ? [
    "Buka <b>Pengaturan</b> iPhone → <b>Privasi & Keamanan</b> → <b>Layanan Lokasi</b>, pastikan <b>menyala</b>.",
    "Di daftar yang sama, pilih <b>Situs Web Safari</b> → <b>Saat Menggunakan App</b>, dan nyalakan <b>Lokasi Tepat</b>.",
    app ? "Tutup aplikasi Tepi Absen (geser ke atas), lalu buka lagi." : "Di Safari, ketuk ikon <b>aA</b> di bilah alamat → <b>Pengaturan Situs Web</b> → <b>Lokasi</b> → <b>Izinkan</b>.",
  ] : [
    "Pastikan <b>Lokasi/GPS</b> HP menyala (tarik menu cepat dari atas layar).",
    "Di Chrome, ketuk ikon di kiri alamat situs → <b>Izin</b> → <b>Lokasi</b> → <b>Izinkan</b>.",
    "Muat ulang halaman, lalu coba lagi.",
  ];
  return `<ol class="steps geoh">${li.map((x) => `<li>${x}</li>`).join("")}</ol>`;
}
function getPos() {
  return new Promise((res, rej) => {
    if (!navigator.geolocation) return rej({ code: "nogeo", message: "HP ini tidak mendukung lokasi." });
    navigator.geolocation.getCurrentPosition((p) => res({ lat: p.coords.latitude, lng: p.coords.longitude, acc: Math.round(p.coords.accuracy) }), (e) => rej({ code: e.code === 1 ? "denied" : "geo", message: e.code === 1 ? "Izin lokasi ditolak. Aktifkan izin lokasi untuk situs ini di pengaturan browser, lalu coba lagi." : "Lokasi belum didapat. Pastikan GPS menyala dan coba lagi di tempat terbuka." }), { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
  });
}
function shrink(src, size = 360) {
  const c = document.createElement("canvas"); c.width = c.height = size; const x = c.getContext("2d");
  const w = src.videoWidth || src.naturalWidth || src.width, h = src.videoHeight || src.naturalHeight || src.height, s = Math.min(w, h);
  if (src.tagName === "VIDEO") { x.translate(size, 0); x.scale(-1, 1); }
  x.drawImage(src, (w - s) / 2, (h - s) / 2, s, s, 0, 0, size, size);
  return c.toDataURL("image/jpeg", 0.62);
}
// mengembalikan dataURL selfie, atau null kalau dibatalkan
function takeSelfie(host) {
  return new Promise((resolve) => {
    let stream = null, shot = null;
    const stop = () => stream?.getTracks().forEach((t) => t.stop());
    onClose = () => { stop(); resolve(null); };
    const finish = (v) => { onClose = null; stop(); resolve(v); };
    const live = async () => {
      host.innerHTML = `<div class="cam"><video playsinline autoplay muted></video><div class="ring"></div></div><button class="btn pri" id="snap" style="min-height:52px">Ambil foto</button><p class="calc" style="text-align:center">Pastikan wajah terlihat jelas di dalam lingkaran.</p>`;
      const v = host.querySelector("video");
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 720 }, height: { ideal: 720 } }, audio: false });
        v.srcObject = stream; await v.play().catch(() => {});
        host.querySelector("#snap").onclick = () => { if (!v.videoWidth) return; shot = shrink(v); preview(); };
      } catch { fileMode(); }
    };
    const fileMode = () => {
      host.innerHTML = `<p class="calc">Kamera langsung tidak bisa dibuka di browser ini. Ambil foto dengan kamera depan:</p><label class="btn pri" style="min-height:52px;display:flex;color:#fff">Buka kamera<input type="file" accept="image/*" capture="user" hidden id="fileCam"></label>`;
      host.querySelector("#fileCam").onchange = (e) => { const f = e.target.files?.[0]; if (!f) return; const img = new Image(); img.onload = () => { shot = shrink(img); URL.revokeObjectURL(img.src); preview(); }; img.src = URL.createObjectURL(f); };
    };
    const preview = () => {
      stop(); stream = null;
      host.innerHTML = `<div class="cam"><img alt="Selfie" src="${shot}"></div><div class="two"><button class="btn" id="redo">Ulangi</button><button class="btn pri" id="useIt">Pakai foto ini</button></div>`;
      host.querySelector("#redo").onclick = live; host.querySelector("#useIt").onclick = () => finish(shot);
    };
    live();
  });
}

/* ================= BARISTA ================= */
let stampNext = "";
function renderBAbsen() {
  renderBPiket(); renderBSlip(); renderBScore(); renderBSwap(); renderBKas(); renderBCalib();
  const id = user.uid, t = today(), v = dayOf(id, t), c = $("#clock"), h = new Date().getHours(), sh = shiftOf(id, t);
  c.innerHTML = bxHero(id, t, v, sh, h); stampNext = ""; bxTick(); bxLoc();

  const ym = ymOf(t), k = count(id, ym);
  $("#bSum").innerHTML = [["H", "Hadir", k.H], ["S", "Telat", k.T], ["I", "Izin/sakit", k.I + k.S], ["C", "Cuti", k.C]].map(([s, l, n]) => `<div style="--c:var(--${s})"><b>${n}</b><span>${l}</span></div>`).join("");
  const mon0 = monday(t);
  renderBWeek(); renderBCal();
  const wa = waMap[id]?.wa;
  $("#bWaBar").hidden = !!wa;
  $("#bWaBar").innerHTML = `<i>${svg("bell", 18)}</i><span>Isi nomor WhatsApp-mu untuk pengingat penting (cadangan kalau notifikasi aplikasi belum aktif).</span><button class="btn sm" id="bWaSet">Isi</button>`;
  const pp = payPeriod(curPayYm()), o = otOf(id, null, pp.from, pp.to);
  $("#bOt").innerHTML = `<button class="otl" id="bOtOpen"><small>Total lembur · ${dm(pp.from)} – ${dm(pp.to)}</small><b>${rp(o.okRp)}</b><span class="otsplit"><span>Back up <b>${o.bu}×</b> · ${rpN(o.buRp)}</span><span>Per jam <b>${jamTxt(o.okMin)}</b> · ${rpN(o.hRp)}</span></span>${o.n ? `<em>${o.n} menunggu persetujuan</em>` : ""}</button><button class="btn sm pri" id="bOtNew">+ Lembur</button>`;
}
function openHist() {
  const id = user.uid, ym = ymOf(today()), rows = Object.values(attM).filter((x) => x.uid === id && x.ym === ym).sort((a, b) => (b.date < a.date ? -1 : 1));
  open(`<h2>Riwayat absen</h2><p class="sub" style="margin-top:-8px">${BLN[+ym.slice(5) - 1]} ${ym.slice(0, 4)}</p>${rows.length ? `<ul class="hist" style="padding:0 4px;border:0">${rows.map((x) => `<li style="--sc:var(--${x.s})"><b>${short(x.date)}</b><span>${SL[x.s]}${x.n ? ` <small>· ${esc(String(x.n).replace(/^\[(.*)\]$/, "$1"))}</small>` : ""}</span><span class="num">${tIn(x) ? esc(tIn(x)) + (tOut(x) ? "–" + esc(tOut(x)) : "") : ""}${lateMin(x, id, x.date) ? ' <span class="tag" style="--c:var(--acc)">telat</span>' : ""}</span></li>`).join("")}</ul>` : '<p class="calc" style="padding:14px 0">Belum ada absen bulan ini.</p>'}<div class="acts"><button class="btn" data-close>Tutup</button></div>`);
}
function otPrompt(id, t) {
  const mine = Object.values(ot).filter((o) => o.uid === id && o.date === t && o.status !== "x" && o.status !== "no");
  return mine.length ? `<p class="calc">Lembur hari ini: ${mine.map((o) => otTxt(o) + (o.status === "wait" ? " (menunggu)" : " ✓")).join(", ")}</p>` : "";
}
function openOt() {
  const id = user.uid, t = today(), y = addD(t, -1);
  let h = 1, kind = "jam";
  const bu = buRate(id), daily = dailyOf(id);
  const draw = () => {
    $("#otKind").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.k === kind));
    $("#otJam").hidden = kind !== "jam"; $("#otJ").textContent = h;
    $("#otPick").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", +b.dataset.h === h));
    $("#otSum").innerHTML = kind === "jam" ? `<span>${h} jam × ${rp(otRate())}</span><b>${rp(h * otRate())}</b>` : bu ? `<span>1 hari gaji ${rpN(daily)} + uang makan ${rpN(mealOf(id))}</span><b>${rp(bu)}</b>` : `<span style="color:var(--terra)">Gaji harianmu belum diatur head bar, back up belum bisa diajukan.</span>`;
    $("#otOk").disabled = kind === "bu" && !bu;
  };
  open(`<h2>Ajukan lembur</h2>
  <div class="durpick otkind" id="otKind"><button data-k="jam">Per jam</button><button data-k="bu">Back up 1 shift</button></div>
  <label>Tanggal<select id="otD"><option value="${t}">Hari ini · ${short(t)}</option><option value="${y}">Kemarin · ${short(y)}</option></select></label>
  <div id="otJam" style="display:grid;gap:12px"><div><span class="calc">Berapa jam? (dihitung per jam penuh)</span><div class="durpick" id="otPick" style="margin-top:6px">${[1, 2, 3, 4, 5, 6].map((x) => `<button data-h="${x}">${x} jam</button>`).join("")}</div></div>
  <div class="stepper"><button class="btn" id="otMin" aria-label="Kurangi 1 jam">−</button><span><b id="otJ">1</b> jam</span><button class="btn" id="otPlus" aria-label="Tambah 1 jam">+</button></div></div>
  <div class="otsum" id="otSum"></div>
  <label>Keterangan<input id="otN" placeholder="mis. bantu closing & stok opname"></label>
  <p class="calc">Masuk ke total lemburmu setelah disetujui head bar.</p>
  <div class="acts"><button class="btn" data-close>Batal</button><button class="btn pri" id="otOk">Ajukan</button></div>`, () => {
    $("#otKind").onclick = (e) => { const b = e.target.closest("[data-k]"); if (b) { kind = b.dataset.k; draw(); } };
    $("#otPick").onclick = (e) => { const b = e.target.closest("[data-h]"); if (b) { h = +b.dataset.h; draw(); } };
    $("#otMin").onclick = () => { h = Math.max(1, h - 1); draw(); };
    $("#otPlus").onclick = () => { h = Math.min(12, h + 1); draw(); };
    draw();
    $("#otOk").onclick = async () => {
      $("#otOk").disabled = true;
      const b = kind === "bu";
      try { await api.set("ot/" + newId(), { uid: id, date: $("#otD").value, ym: $("#otD").value.slice(0, 7), kind, minutes: b ? 0 : h * 60, note: $("#otN").value.trim(), rate: b ? bu : otRate(), status: "wait", t: Date.now() }); close(); toast(b ? "Back up 1 shift diajukan ke head bar" : `Lembur ${h} jam diajukan ke head bar`); }
      catch (e) { $("#otOk").disabled = false; fail(e); }
    };
  });
}
function openOtList() {
  const id = user.uid, list = Object.values(ot).filter((o) => o.uid === id).sort((a, b) => (b.date + b.t > a.date + a.t ? 1 : -1)).slice(0, 30), pp = payPeriod(curPayYm()), o = otOf(id, null, pp.from, pp.to);
  open(`<h2>Lemburku</h2><div class="otsum"><span>Periode ${short(pp.from)} – ${short(pp.to)}<br><small>Back up ${o.bu}× ${rpN(o.buRp)} · per jam ${jamTxt(o.okMin)} ${rpN(o.hRp)}</small></span><b>${rp(o.okRp)}</b></div>
  <ul class="otlist">${list.length ? list.map((x) => `<li><span><b>${short(x.date)} · ${otTxt(x)}</b><br><small>${esc(x.note || "—")}${x.hnote ? " · head bar: " + esc(x.hnote) : ""}</small></span><span style="text-align:right"><b class="num">${rp(otAmt(x))}</b><br><span class="tag st-${x.status}">${ST_TXT[x.status]}</span>${x.status === "wait" ? `<br><button class="linkbtn" data-otx="${esc(x.id)}" style="font-size:12.5px">Batalkan</button>` : ""}</span></li>`).join("") : '<li class="calc">Belum ada lembur.</li>'}</ul>
  <div class="acts"><button class="btn" data-close>Tutup</button><button class="btn pri" id="otNew">Ajukan lembur</button></div>`, () => {
    $("#otNew").onclick = () => openOt();
    pane.querySelector(".otlist").onclick = (e) => { const b = e.target.closest("[data-otx]"); if (b) api.set("ot/" + b.dataset.otx, { status: "x" }, true).then(() => { toast("Dibatalkan"); openOtList(); }, fail); };
  });
}
function openWa() {
  const id = user.uid;
  open(`<h2>Nomor WhatsApp</h2><p class="sub" style="margin-top:-6px">Untuk pengingat penting (telat absen, lupa absen, tukar shift) kalau notifikasi aplikasi belum aktif. Hanya bisa diisi sekali, perubahan lewat head bar.</p><label>Nomor WA<input id="waN" type="tel" inputmode="tel" placeholder="08xxxxxxxxxx" value="${esc(showWa(waMap[id]?.wa))}" autofocus></label><div class="acts"><button class="btn" data-close>Batal</button><button class="btn pri" id="waOk">Simpan</button></div>`, () => {
    $("#waOk").onclick = async () => { const w = normWa($("#waN").value); if (!w) { toast("Nomor WA belum benar, contoh 081234567890"); return; } try { await api.set("wa/" + id, { wa: w }); waMap[id] = { wa: w }; close(); toast("Nomor WA tersimpan"); render(); } catch (e) { fail(e); } };
  });
}
document.addEventListener("click", (e) => {
  const id = e.target.closest("button")?.id;
  if (id === "bOtOpen") openOtList();
  if (id === "bOtNew") openOt();
  if (id === "bWaSet" && !waMap[user.uid]?.wa) openWa();
  if (id === "bHistOpen") openHist();
});

/* ---------- list belanja barista ---------- */
const SB_KEY = () => "tepi-sb-" + (user?.uid || "");
let sbRows = null;
const sbLoad = () => { if (sbRows) return; try { sbRows = JSON.parse(localStorage.getItem(SB_KEY()) || "null"); } catch {} if (!Array.isArray(sbRows) || !sbRows.length) sbRows = [{ name: "", qty: 1, unit: "pcs" }]; };
const sbSave = () => { try { localStorage.setItem(SB_KEY(), JSON.stringify(sbRows)); } catch {} };
// Bahan baku yang otomatis dikirim ke grup vendor (selain ini hanya ke head bar)
const VENDOR = [
  { name: "Pisang", unit: "ikat", alias: ["pisang raja buluh", "pisang raja"] }, { name: "Strawberry", unit: "pcs", alias: ["stroberi", "strawberi"] },
  { name: "Jeruk Sitrus", unit: "kg", alias: ["jeruk citrus", "jeruk peras", "sitrus"] }, { name: "Jeruk Sunkist", unit: "pcs", alias: ["sunkist", "jeruk sunkiss", "sunkiss"] },
  { name: "Lemon", unit: "kg" }, { name: "Trash Bag", unit: "pack", alias: ["trashbag", "plastik sampah besar 60 x 100", "plastik sampah besar"] },
  { name: "Kresek Sampah uk 35", unit: "pack", alias: ["kresek sampah 35", "kresek 35", "plastik sampah kuping uk35"] }, { name: "Kresek Sampah uk 25", unit: "pack", alias: ["kresek sampah 25", "kresek 25"] },
  { name: "Hydro Coco", unit: "pcs", alias: ["hydrococo"] }, { name: "Susu Kental Manis", unit: "kaleng", alias: ["skm", "skm carnation"] },
  { name: "Gula Pasir", unit: "kg", alias: ["gula"] }, { name: "Keju", unit: "pcs", alias: ["cheese chedar kraft", "keju kraft"] },
  { name: "Stick Ice Cream Panjang", unit: "pack", alias: ["stik ice cream panjang", "stick es krim panjang", "stik es krim panjang"] },
  { name: "Sendok Ice Cream Pendek", unit: "pack", alias: ["sendok es krim pendek"] },
  { name: "Sunquick Lemon", unit: "pcs", alias: ["lemon sunquick"] }, { name: "Sunquick Jeruk", unit: "pcs", alias: ["sunquick orange"] }, { name: "Mangga", unit: "buah", alias: ["mangga harum manis"] }
];
const vKey = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const vMatch = (n) => VENDOR.find((v) => [v.name, ...(v.alias || [])].some((x) => vKey(x) === vKey(n)));
let sbV = null;
// nota vendor mingguan: minggu Selasa–Senin, nota dibuat otomatis tiap Selasa
const tueOf = (d) => addD(d, -((prs(d).getDay() + 5) % 7));
const doneWeek = () => addD(tueOf(today()), -7);
let nWeek = null, orderReady = false, hbc = {}; // hbc = pengaturan khusus head bar (tidak terbaca barista)
const saveHb = () => { render(); api.set("cfg/hb", hbc).catch(fail); };
const VKEY = () => SB_KEY() + "-v";
const sbVLoad = () => { if (sbV) return; try { sbV = JSON.parse(localStorage.getItem(VKEY()) || "null"); } catch {} if (!sbV || typeof sbV !== "object") sbV = {}; };
const sbVSave = () => { try { localStorage.setItem(VKEY(), JSON.stringify(sbV)); } catch {} };
const qFmt = (q) => (+q ? String(Math.round(+q * 100) / 100).replace(".", ",") : "");
function sbVDraw() {
  const R = $("#sbVend"); if (editing(R)) return;
  R.innerHTML = VENDOR.map((v, i) => { const q = +sbV[v.name] || 0; return `<div class="vrow ${q ? "on" : ""}"><span>${esc(v.name)}<small>${q ? qFmt(q) + " " : ""}${esc(v.unit)}</small></span><div class="qstp"><button type="button" data-vm="${i}" aria-label="Kurangi ${esc(v.name)}">−</button><input data-vq="${i}" inputmode="decimal" placeholder="0" value="${qFmt(q)}" aria-label="Jumlah ${esc(v.name)}"><button type="button" data-vp="${i}" aria-label="Tambah ${esc(v.name)}">+</button></div></div>`; }).join("");
}
const sbCount = () => VENDOR.filter((v) => +sbV[v.name] > 0).length + sbRows.filter((r) => r.name.trim()).length;
$("#sbVend").addEventListener("click", (e) => {
  const b = e.target.closest("[data-vm],[data-vp]"); if (!b) return;
  const v = VENDOR[+(b.dataset.vm ?? b.dataset.vp)], q = +sbV[v.name] || 0;
  const n = b.dataset.vp != null ? Math.floor(q) + 1 : Math.max(0, Math.ceil(q) - 1);
  if (n) sbV[v.name] = n; else delete sbV[v.name];
  sbVSave(); sbVDraw(); sbDraw();
});
$("#sbVend").addEventListener("change", (e) => {
  const i = e.target.dataset.vq; if (i == null) return;
  const v = VENDOR[+i], n = Math.max(0, Math.min(999, +String(e.target.value).replace(",", ".") || 0));
  if (n) sbV[v.name] = Math.round(n * 100) / 100; else delete sbV[v.name];
  sbVSave(); sbVDraw(); sbDraw();
});
const SB_UNITS = ["pcs", "kg", "gr", "liter", "ml", "pack", "dus", "botol", "sachet", "ikat", "karung", "galon"];
function sbDraw() {
  const R = $("#sbRows"); if (editing(R)) return;
  R.innerHTML = sbRows.map((r, i) => `<div class="sbrow" data-i="${i}"><input data-f="name" list="dlItems" placeholder="Nama barang" value="${esc(r.name)}" aria-label="Nama barang"><input data-f="qty" type="number" step="any" min="0" inputmode="decimal" value="${esc(r.qty)}" aria-label="Jumlah"><select data-f="unit" aria-label="Satuan">${[...new Set([...SB_UNITS, r.unit].filter(Boolean))].map((u) => `<option ${u === r.unit ? "selected" : ""}>${esc(u)}</option>`).join("")}</select><button class="x" data-rm="${i}" aria-label="Hapus">×</button></div>`).join("");
  const n = sbCount(); $("#sbSend").textContent = n ? `Kirim ${n} barang` : "Kirim list belanja";
}
function renderBBelanja() {
  sbLoad(); sbVLoad();
  if (!$("#sbDate").value) $("#sbDate").value = addD(today(), 1);
  const d = $("#sbDate").value;
  $("#sbSub").textContent = `Untuk ${longD(d)}. ` + "Semua terkirim ke WA head bar; bahan baku juga otomatis ke grup vendor.";
  if (sugg === null) { sugg = []; api.fn("shop_items").then((j) => { sugg = j.items || []; $("#dlItems").innerHTML += sugg.map((s) => `<option value="${esc(s.name)}">`).join(""); render(); }).catch(() => {}); }
  const have = new Set(sbRows.map((r) => r.name.trim().toLowerCase()));
  $("#sbSug").innerHTML = (sugg || []).filter((s) => !have.has(s.name.toLowerCase()) && !vMatch(s.name)).slice(0, 10).map((s, i) => `<button data-s="${i}">${esc(s.name)}</button>`).join("") || "";
  sbVDraw(); sbDraw();
  const mine = Object.values(shop).filter((s) => s.uid === user.uid).sort((a, b) => (b.t || 0) - (a.t || 0)).slice(0, 8);
  const st = (v) => v === "ok" ? '<span class="tag st-ok">terkirim</span>' : `<span class="tag st-wait" title="${esc(v || "")}">${esc(v === "menunggu head bar" ? "menunggu head bar" : "belum terkirim")}</span>`;
  $("#sbHist").innerHTML = mine.length ? mine.map((s) => `<li class="it"><div style="grid-column:1/-1"><b>${longD(s.date)} · ${s.items.length} barang</b><small style="display:block">${esc(s.items.map((i) => i.name + " " + qn(i.qty) + " " + i.unit).join(", "))}</small><div class="sent"><span class="calc">Head bar</span>${st(s.sent?.head)}<span class="calc">Vendor</span>${st(s.sent?.vendor)}</div></div></li>`).join("") : '<li class="empty">Belum ada kiriman.</li>';
}
$("#sbRows").addEventListener("input", (e) => { const r = e.target.closest("[data-i]"); if (!r) return; const x = sbRows[+r.dataset.i]; x[e.target.dataset.f] = e.target.dataset.f === "qty" ? e.target.value : e.target.value; if (e.target.dataset.f === "name") { const s = (sugg || []).find((s) => s.name.toLowerCase() === e.target.value.trim().toLowerCase()); if (s) { x.unit = s.unit || x.unit; r.querySelector("[data-f=unit]").value = x.unit; } } sbSave(); const n = sbCount(); $("#sbSend").textContent = n ? `Kirim ${n} barang` : "Kirim list belanja"; });
$("#sbRows").addEventListener("change", (e) => { const r = e.target.closest("[data-i]"); if (r) { sbRows[+r.dataset.i][e.target.dataset.f] = e.target.value; sbSave(); } });
$("#sbRows").addEventListener("click", (e) => { const b = e.target.closest("[data-rm]"); if (!b) return; sbRows.splice(+b.dataset.rm, 1); if (!sbRows.length) sbRows.push({ name: "", qty: 1, unit: "pcs" }); sbSave(); render(); });
$("#sbAdd").onclick = () => { sbRows.push({ name: "", qty: 1, unit: "pcs" }); sbSave(); render(); setTimeout(() => $("#sbRows").querySelector(".sbrow:last-child [data-f=name]")?.focus(), 50); };
$("#sbSug").onclick = (e) => { const b = e.target.closest("[data-s]"); if (!b) return; const s = (sugg || []).filter((s) => !new Set(sbRows.map((r) => r.name.trim().toLowerCase())).has(s.name.toLowerCase()))[+b.dataset.s]; if (!s) return; const empty = sbRows.findIndex((r) => !r.name.trim()); const row = { name: s.name, qty: s.qty || 1, unit: s.unit || "pcs" }; if (empty >= 0) sbRows[empty] = row; else sbRows.push(row); sbSave(); render(); };
$("#sbDate").onchange = () => render();
$("#sbSend").onclick = async () => {
  const items = [...VENDOR.filter((v) => +sbV[v.name] > 0).map((v) => ({ name: v.name, qty: +sbV[v.name], unit: v.unit, note: "" })), ...sbRows.filter((r) => r.name.trim()).map((r) => { const v = vMatch(r.name); return { name: v ? v.name : r.name.trim(), qty: +r.qty || 0, unit: v ? v.unit : r.unit, note: "" }; })];
  if (!items.length) { toast("Isi minimal 1 barang"); return; }
  const b = $("#sbSend"); b.disabled = true; b.textContent = "Mengirim…"; $("#sbInfo").textContent = "";
  try {
    const j = await api.fn("shop_submit", { items, note: $("#sbNote").value.trim(), date: $("#sbDate").value });
    sbRows = [{ name: "", qty: 1, unit: "pcs" }]; sbSave(); sbV = {}; sbVSave(); $("#sbNote").value = "";
    const ok = (v) => v === "ok";
    $("#sbInfo").innerHTML = `<b style="color:var(--H)">✓ List untuk ${esc(longD(j.date))} tersimpan.</b> Head bar: ${ok(j.sent?.head) ? "terkirim" : esc(j.sent?.head || "-")} · Grup vendor: ${ok(j.sent?.vendor) ? `terkirim (${j.nVendor} bahan)` : esc(j.sent?.vendor || "-")}`;
    toast("List belanja terkirim");
  } catch (e) { $("#sbInfo").textContent = e.message; fail(e); }
  b.disabled = false; render();
};

$("#clock").addEventListener("click", (e) => { if (e.target.id === "pIn") punch("in"); if (e.target.id === "pOut") punch("out"); });
setInterval(() => { const t = $("#tick"); if (t) t.textContent = hm(Date.now()); }, 10000);

/* ---------- belum absen sampai sore (default 17.30) ---------- */
// di sekitar kafe → ingatkan absen; di luar kafe / lokasi tak diketahui → wajib isi keterangan (tercatat otomatis)
let missBusy = false, missNear = "";
function missDue() {
  if (role !== "bar" || !user || cfg.missOn === false) return false;
  const t = today(), sh = shiftOf(user.uid, t), now = new Date().getHours() * 60 + new Date().getMinutes();
  return !!sh && sh !== "off" && !isOff(t) && !dayOf(user.uid, t) && now >= mins(cfg.missAt || "17:30");
}
async function maybeMiss() {
  if (missBusy || !missDue() || (!sheet.hidden && sheetLock)) return;
  const t = today(); if (missNear === t && !sheet.hidden) return;
  missBusy = true;
  let geo = null, dist = null;
  try { geo = await getPos(); if (cfg.loc) dist = Math.round(haversine(geo, cfg.loc)); } catch {}
  missBusy = false; if (!missDue()) return;
  const near = dist != null && dist - Math.min(geo.acc || 0, 60) <= (+cfg.rad || 100);
  if (near) { if (missNear === t) return; missNear = t; openMissNear(); } else openMissForm(geo, dist);
}
function missShift() { const sh = shiftOf(user.uid, today()); return sh && sh !== "off" ? `${sh.name} ${sh.start}–${sh.end}` : ""; }
function openMissNear() {
  open(`<div style="display:grid;gap:12px;text-align:center"><div style="font-size:44px">⏰</div><h2 style="margin:0">Kamu sudah di kafe, tapi belum absen</h2><p class="sub" style="margin:-4px 0 0">Shift ${esc(missShift())}. Absen masuk sekarang ya.</p><div class="acts"><button class="btn" data-close>Nanti</button><button class="btn pri" id="mnIn" style="flex:1">Absen sekarang</button></div></div>`, () => { $("#mnIn").onclick = () => { close(); punch("in"); }; });
}
function openMissForm(geo, dist) {
  let kind = "";
  open(`<div style="display:grid;gap:12px"><div style="font-size:40px;text-align:center">📝</div><h2 style="margin:0;text-align:center">Kamu belum absen hari ini</h2>
  <p class="sub" style="margin:-4px 0 0;text-align:center">Shift ${esc(missShift())}${dist != null ? ` · kamu sekitar ${dist >= 1000 ? (dist / 1000).toFixed(1) + " km" : dist + " m"} dari kafe` : ""}. Wajib isi keterangan kenapa tidak masuk.</p>
  <div class="fld"><span class="lbl">Keterangan</span><div class="pills rsn" id="msK" style="grid-template-columns:1fr 1fr"><button data-k="S">🤒 Sakit</button><button data-k="I">🙏 Izin</button></div></div>
  <label>Alasan<textarea id="msN" rows="3" maxlength="300" placeholder="mis. demam sejak pagi / ada urusan keluarga"></textarea></label>
  <p class="calc" id="msInfo">Tercatat otomatis di rekap absenmu dan dikirim ke head bar.</p>
  <button class="btn pri" id="msOk" disabled>Kirim keterangan</button>
  <button class="linkbtn" id="msHere" style="justify-self:center">Saya sudah di kafe, absen sekarang</button></div>`, () => {
    sheetLock = true;
    const upd = () => { $("#msK").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.k === kind)); $("#msOk").disabled = !kind || $("#msN").value.trim().length < 3; $("#msInfo").textContent = kind === "S" ? "Sakit: tetap digaji, tanpa uang makan. Tercatat otomatis & dikirim ke head bar." : kind === "I" ? "Izin: tidak digaji & tanpa uang makan. Tercatat otomatis & dikirim ke head bar." : "Tercatat otomatis di rekap absenmu dan dikirim ke head bar."; };
    $("#msK").onclick = (e) => { const b = e.target.closest("[data-k]"); if (b) { kind = b.dataset.k; upd(); } };
    $("#msN").oninput = upd;
    $("#msHere").onclick = () => { close(true); punch("in"); };
    $("#msOk").onclick = async () => {
      $("#msOk").disabled = true;
      try { await api.explain(kind, $("#msN").value.trim(), geo); close(true); toast(`Keterangan ${kind === "S" ? "sakit" : "izin"} tercatat. Semoga lekas beres ya 🙏`); if (api.mode !== "demo") api.fn("miss_note").catch(() => {}); render(); }
      catch (e) { $("#msOk").disabled = false; fail(e); }
    };
  });
}
setInterval(() => maybeMiss(), 60000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) setTimeout(maybeMiss, 800); });

async function punch(kind) {
  if (kind === "in" && shiftOf(user.uid, today()) === "off") { toast("Hari ini kamu libur, tidak bisa absen"); render(); return; }
  const id = user.uid, t = today(), docId = id + "_" + t, needGeo = cfg.geoOn && cfg.loc, needPic = cfg.picOn, needQr = !!cfg.qrOn;
  open(`<h2>${kind === "in" ? "Absen masuk" : "Absen pulang"}</h2><div id="steps" style="display:grid;gap:8px"></div><div id="camHost" style="display:grid;gap:12px"></div><div class="acts"><button class="btn" data-close>Batal</button></div>`);
  const steps = [needQr && ["qr", "Scan QR di bar"], needGeo && ["geo", "Cek lokasi di kafe"], needPic && ["pic", "Ambil selfie"], ["save", "Simpan absen"]].filter(Boolean);
  const draw = (st) => { $("#steps").innerHTML = steps.map(([k, l]) => `<div class="step ${st[k] || ""}"><i>${st[k] === "ok" ? "✓" : st[k] === "bad" ? "!" : steps.findIndex((s) => s[0] === k) + 1}</i><span>${l}${st[k + "Msg"] ? `<br><small style="color:var(--mute);font-weight:500">${st[k + "Msg"]}</small>` : ""}</span></div>`).join(""); };
  const st = {}; draw(st);
  let geo = null, pic = null, qr = null;
  if (needQr) {
    st.qr = "run"; st.qrMsg = "Arahkan kamera ke QR yang ditempel di bar"; draw(st);
    qr = await scanQr($("#camHost"));
    if (!qr) return;
    st.qr = "ok"; st.qrMsg = ""; draw(st); $("#camHost").innerHTML = "";
  }
  if (needGeo) {
    st.geo = "run"; st.geoMsg = "Mencari sinyal GPS…"; draw(st);
    try {
      const p = await getPos(); if (sheet.hidden) return;
      const dist = Math.round(haversine(p, cfg.loc)); geo = { ...p, dist };
      if (dist - Math.min(p.acc, 60) > (+cfg.rad || 100)) {
        st.geo = "bad"; st.geoMsg = `Kamu sekitar ${meters(dist)} dari kafe. Absen hanya bisa di kafe (radius ${cfg.rad} m).`; draw(st);
        $("#camHost").innerHTML = '<button class="btn pri" id="retry">Coba lagi</button>'; $("#retry").onclick = () => punch(kind); return;
      }
      st.geo = "ok"; st.geoMsg = `${meters(dist)} dari kafe · akurasi ±${p.acc} m`; draw(st);
    } catch (e) {
      if (sheet.hidden) return;
      if (api.mode === "demo") { geo = { lat: cfg.loc.lat, lng: cfg.loc.lng, acc: 10, dist: 12 }; st.geo = "ok"; st.geoMsg = "12 m dari kafe · lokasi disimulasikan (mode demo)"; draw(st); }
      else { st.geo = "bad"; st.geoMsg = e.code === "denied" ? "Izin lokasi ditolak. Buka izinnya dulu:" : esc(e.message); draw(st);
      $("#camHost").innerHTML = (e.code === "denied" ? geoHelp() : "") + '<button class="btn pri" id="retry">Coba lagi</button>'; $("#retry").onclick = () => punch(kind); return; }
    }
  }
  if (needPic) {
    st.pic = "run"; draw(st);
    pic = await takeSelfie($("#camHost"));
    if (!pic) return;
    st.pic = "ok"; draw(st); $("#camHost").innerHTML = "";
  }
  st.save = "run"; draw(st);
  try {
    await api.punch(kind, geo, pic, qr);
    stampNext = kind; close(); showDone(kind === "in" ? "Absen masuk tercatat" : "Absen pulang tercatat", hm(Date.now())); render();
    // setelah absen masuk: pop-up piket (kalau ada), lalu pengingat squad drink
    if (kind === "in") setTimeout(() => { if (myPiket(user.uid, today()).length) { openPiketPop(); onClose = () => setTimeout(openSquadPop, 350); } else openSquadPop(); }, 1500);
    if (kind === "out" && FEAT_KAS && cfg.kasOn !== false && !myKasToday().length) setTimeout(() => openKas(true), 700);
  } catch (e) { st.save = "bad"; st.saveMsg = esc(e.message || e.code); draw(st); }
}

/* ---------- QR absen ---------- */
const QR_PRE = "TEPI-ABSEN:";
const loadJs = (src, name) => window[name] ? Promise.resolve(window[name]) : new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = () => res(window[name]); s.onerror = () => rej(new Error("Gagal memuat pemindai, cek internet")); document.head.append(s); });
async function scanQr(host) {
  host.innerHTML = `<div class="qrcam"><video playsinline muted></video><i></i></div><p class="calc" style="text-align:center;margin:0">Scan QR "Absen Tepi" yang ditempel di bar</p>`;
  const v = host.querySelector("video"); let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false }); }
  catch { host.innerHTML = '<p class="err">Kamera tidak bisa dibuka. Izinkan akses kamera lalu coba lagi.</p>'; return null; }
  v.srcObject = stream; await v.play().catch(() => {});
  const stop = () => stream.getTracks().forEach((t) => t.stop());
  let det = null; try { if ("BarcodeDetector" in window) det = new BarcodeDetector({ formats: ["qr_code"] }); } catch {}
  let jsQR = null; if (!det) { try { jsQR = await loadJs("https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js", "jsQR"); } catch (e) { stop(); host.innerHTML = `<p class="err">${esc(e.message)}</p>`; return null; } }
  const c = document.createElement("canvas"), x = c.getContext("2d", { willReadFrequently: true });
  return await new Promise((resolve) => {
    const tick = async () => {
      if (sheet.hidden || !v.isConnected) { stop(); return resolve(null); }
      try {
        let txt = "";
        if (det) { const r = await det.detect(v); txt = r[0]?.rawValue || ""; }
        else if (v.videoWidth) { const w = 480, h = Math.round((v.videoHeight / v.videoWidth) * w); c.width = w; c.height = h; x.drawImage(v, 0, 0, w, h); txt = jsQR(x.getImageData(0, 0, w, h).data, w, h)?.data || ""; }
        if (txt.startsWith(QR_PRE)) { stop(); try { navigator.vibrate?.(60); } catch {} return resolve(txt.slice(QR_PRE.length)); }
      } catch {}
      setTimeout(tick, 220);
    };
    tick();
  });
}
// QR bergaya: titik membulat, mata QR berbingkai, logo "T" di tengah (koreksi error tinggi supaya tetap terbaca)
function qrMatrix(q, text) { const g = q(0, "H"); g.addData(text); g.make(); const n = g.getModuleCount(); return { n, dark: (r, c) => g.isDark(r, c) }; }
function qrSvg(m, px) {
  const n = m.n, q = 4, N = n + q * 2, s = px / N, eye = (r, c) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
  const lc = Math.floor(n / 2) - 2, inLogo = (r, c) => r >= lc && r < lc + 5 && c >= lc && c < lc + 5;
  let d = "";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (m.dark(r, c) && !eye(r, c) && !inLogo(r, c)) { const x = (c + q) * s, y = (r + q) * s; d += `<rect x="${(x + s * 0.03).toFixed(2)}" y="${(y + s * 0.03).toFixed(2)}" width="${(s * 0.94).toFixed(2)}" height="${(s * 0.94).toFixed(2)}" rx="${(s * 0.24).toFixed(2)}"/>`; }
  const eyeSvg = (r, c) => { const x = (c + q) * s, y = (r + q) * s; return `<rect x="${x + s * 0.5}" y="${y + s * 0.5}" width="${s * 6}" height="${s * 6}" rx="${s * 1.3}" fill="none" stroke="#0F2B2D" stroke-width="${s}"/><rect x="${x + s * 2}" y="${y + s * 2}" width="${s * 3}" height="${s * 3}" rx="${s * 0.7}" fill="#0F2B2D"/>`; };
  const lx = (lc + q) * s, lw = 5 * s;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${px} ${px}" width="${px}" height="${px}"><rect width="${px}" height="${px}" fill="#fff"/><g fill="#0F2B2D">${d}</g>${eyeSvg(0, 0)}${eyeSvg(0, n - 7)}${eyeSvg(n - 7, 0)}<rect x="${lx + s * 0.35}" y="${lx + s * 0.35}" width="${lw - s * 0.7}" height="${lw - s * 0.7}" rx="${s * 1.2}" fill="#0F2B2D"/><text x="${lx + lw / 2}" y="${lx + lw / 2 + s * 1.15}" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-style="italic" font-weight="600" font-size="${s * 3.4}" fill="#F0A04B">T</text></svg>`;
}
// poster siap cetak (A4) — dipakai untuk cetak dan unduh gambar
function qrPosterHtml(svg) {
  return `<div class="qp"><div class="qp-top"><div class="qp-brand"><b>Tepi</b><span>PANGANDARAN</span></div><div class="qp-tag">ABSEN STAF</div></div>
  <h1>Scan untuk <em>absen</em></h1><p class="qp-sub">Masuk & pulang shift, langsung dari aplikasi Tepi Absen</p>
  <div class="qp-qr"><i class="c1"></i><i class="c2"></i><i class="c3"></i><i class="c4"></i>${svg}</div>
  <ol class="qp-steps"><li><b>1</b><span>Buka aplikasi<br>Tepi Absen</span></li><li><b>2</b><span>Tekan Absen<br>masuk / pulang</span></li><li><b>3</b><span>Arahkan kamera<br>ke QR ini</span></li></ol>
  <div class="qp-foot"><span>Khusus barista Tepi · jangan difoto atau disebar</span><span>tepipangandaran.web.id/absen</span></div></div>`;
}
const QP_CSS = `.qp{width:100%;max-width:560px;margin:0 auto;background:#F6F1E8;border-radius:28px;padding:30px 30px 22px;box-sizing:border-box;font-family:Figtree,system-ui,sans-serif;color:#1B2524;text-align:center;border:10px solid #0F2B2D}
.qp-top{display:flex;justify-content:space-between;align-items:center;margin-bottom:22px}.qp-brand{display:flex;align-items:baseline;gap:10px}.qp-brand b{font-family:Fraunces,Georgia,serif;font-style:italic;font-weight:500;font-size:40px;color:#0F2B2D;line-height:1}.qp-brand span{font-size:11px;font-weight:800;letter-spacing:.22em;color:#B9502D}
.qp-tag{font-size:11px;font-weight:800;letter-spacing:.14em;background:#0F2B2D;color:#F6F1E8;padding:7px 12px;border-radius:99px}
.qp h1{font-family:Fraunces,Georgia,serif;font-weight:500;font-size:44px;margin:0;line-height:1.05}.qp h1 em{font-style:italic;color:#B9502D}.qp-sub{margin:8px 0 22px;color:#5B6664;font-size:15px;font-weight:600}
.qp-qr{position:relative;background:#fff;border-radius:24px;padding:16px;margin:0 auto;width:78%;box-shadow:0 18px 40px -18px rgba(15,43,45,.35)}.qp-qr svg{width:100%;height:auto;display:block}
.qp-qr i{position:absolute;width:30px;height:30px;border:5px solid #F0A04B}.qp-qr .c1{top:-9px;left:-9px;border-right:0;border-bottom:0;border-radius:14px 0 0 0}.qp-qr .c2{top:-9px;right:-9px;border-left:0;border-bottom:0;border-radius:0 14px 0 0}.qp-qr .c3{bottom:-9px;left:-9px;border-right:0;border-top:0;border-radius:0 0 0 14px}.qp-qr .c4{bottom:-9px;right:-9px;border-left:0;border-top:0;border-radius:0 0 14px 0}
.qp-steps{list-style:none;padding:0;margin:26px 0 18px;display:grid;grid-template-columns:repeat(3,1fr);gap:10px}.qp-steps li{display:grid;justify-items:center;gap:6px;font-size:13px;font-weight:700;color:#2C3634;line-height:1.3}.qp-steps b{width:30px;height:30px;border-radius:50%;background:#0F2B2D;color:#F0A04B;display:grid;place-items:center;font-size:15px}
.qp-foot{display:flex;justify-content:space-between;gap:10px;border-top:1px dashed #CFC6B6;padding-top:12px;font-size:11px;font-weight:700;color:#7A8481}`;
async function qrPosterPng(m) {
  try { await document.fonts.ready; } catch {}
  const W = 1240, H = 1754, c = document.createElement("canvas"); c.width = W; c.height = H; const x = c.getContext("2d");
  const rr = (X, Y, w, h, r, f) => { x.beginPath(); x.roundRect(X, Y, w, h, r); x.fillStyle = f; x.fill(); };
  rr(0, 0, W, H, 0, "#0F2B2D"); rr(40, 40, W - 80, H - 80, 48, "#F6F1E8");
  x.fillStyle = "#0F2B2D"; x.font = "italic 500 92px Fraunces, Georgia, serif"; x.fillText("Tepi", 110, 200);
  x.fillStyle = "#B9502D"; x.font = "800 24px Figtree, sans-serif"; x.fillText("P A N G A N D A R A N", 330, 192);
  rr(W - 330, 140, 220, 64, 32, "#0F2B2D"); x.fillStyle = "#F6F1E8"; x.font = "800 24px Figtree, sans-serif"; x.textAlign = "center"; x.fillText("ABSEN STAF", W - 220, 182);
  x.fillStyle = "#1B2524"; x.font = "500 104px Fraunces, Georgia, serif"; const t1 = "Scan untuk ", w1 = x.measureText(t1).width; x.font = "italic 500 104px Fraunces, Georgia, serif"; const w2 = x.measureText("absen").width;
  x.textAlign = "left"; x.font = "500 104px Fraunces, Georgia, serif"; x.fillText(t1, (W - w1 - w2) / 2, 380); x.fillStyle = "#B9502D"; x.font = "italic 500 104px Fraunces, Georgia, serif"; x.fillText("absen", (W - w1 - w2) / 2 + w1, 380);
  x.textAlign = "center"; x.fillStyle = "#5B6664"; x.font = "600 34px Figtree, sans-serif"; x.fillText("Masuk & pulang shift, langsung dari aplikasi Tepi Absen", W / 2, 450);
  const qs = 760, qx = (W - qs) / 2, qy = 520;
  x.save(); x.shadowColor = "rgba(15,43,45,.25)"; x.shadowBlur = 50; x.shadowOffsetY = 24; rr(qx - 34, qy - 34, qs + 68, qs + 68, 44, "#fff"); x.restore();
  const img = new Image(); img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(qrSvg(m, qs).replace('font-family="Fraunces, Georgia, serif"', 'font-family="Georgia, serif"'));
  await new Promise((r) => { img.onload = r; img.onerror = r; }); x.drawImage(img, qx, qy, qs, qs);
  x.strokeStyle = "#F0A04B"; x.lineWidth = 12; x.lineCap = "round"; const L = 70, o = 56;
  for (const [cx, cy, dx, dy] of [[qx - o, qy - o, 1, 1], [qx + qs + o, qy - o, -1, 1], [qx - o, qy + qs + o, 1, -1], [qx + qs + o, qy + qs + o, -1, -1]]) { x.beginPath(); x.moveTo(cx, cy + dy * L); x.lineTo(cx, cy); x.lineTo(cx + dx * L, cy); x.stroke(); }
  const steps = [["1", "Buka aplikasi", "Tepi Absen"], ["2", "Tekan Absen", "masuk / pulang"], ["3", "Arahkan kamera", "ke QR ini"]];
  steps.forEach(([n, a, b], i) => { const cx = W / 2 + (i - 1) * 340, cy = 1440; x.beginPath(); x.arc(cx, cy, 34, 0, Math.PI * 2); x.fillStyle = "#0F2B2D"; x.fill(); x.fillStyle = "#F0A04B"; x.font = "800 34px Figtree, sans-serif"; x.fillText(n, cx, cy + 12); x.fillStyle = "#2C3634"; x.font = "700 30px Figtree, sans-serif"; x.fillText(a, cx, cy + 82); x.fillText(b, cx, cy + 120); });
  x.strokeStyle = "#CFC6B6"; x.lineWidth = 2; x.setLineDash([8, 8]); x.beginPath(); x.moveTo(110, 1630); x.lineTo(W - 110, 1630); x.stroke(); x.setLineDash([]);
  x.fillStyle = "#7A8481"; x.font = "700 24px Figtree, sans-serif"; x.textAlign = "left"; x.fillText("Khusus barista Tepi · jangan difoto atau disebar", 110, 1676); x.textAlign = "right"; x.fillText("tepipangandaran.web.id/absen", W - 110, 1676);
  return await new Promise((r) => c.toBlob(r, "image/png"));
}
async function openQrCard(rotate) {
  let code; try { code = await api.qrGet(rotate); } catch (e) { fail(e); return; }
  let q; try { q = await loadJs("https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js", "qrcode"); } catch (e) { fail(e); return; }
  const m = qrMatrix(q, QR_PRE + code), svg = qrSvg(m, 600);
  open(`<h2>QR absen kafe</h2><p class="sub" style="margin-top:-6px">Cetak lalu tempel di bar${cfg.qrOn ? "" : ' · aktifkan dulu "Wajib scan QR"'}.</p><style>${QP_CSS}</style><div class="qpwrap">${qrPosterHtml(svg)}</div><div class="acts"><button class="btn" id="qrRot">Ganti kode</button><button class="btn" id="qrPng">Unduh gambar</button><button class="btn pri" id="qrPrintBtn">Cetak</button></div>`, () => {
    $("#qrPrintBtn").onclick = () => { const w = window.open("", "_blank"); if (!w) { toast("Izinkan pop-up untuk mencetak"); return; } w.document.write(`<!doctype html><meta charset="utf-8"><title>QR Absen Tepi</title><link href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,500;1,9..144,500;1,9..144,600&family=Figtree:wght@600;700;800&display=swap" rel="stylesheet"><style>@page{size:A4;margin:12mm}body{margin:0;display:grid;place-items:center;min-height:100vh;-webkit-print-color-adjust:exact;print-color-adjust:exact}${QP_CSS}.qp{max-width:170mm}</style>${qrPosterHtml(svg)}<script>document.fonts.ready.then(()=>setTimeout(()=>print(),300))<\/script>`); w.document.close(); };
    $("#qrPng").onclick = async () => { try { const b = await qrPosterPng(m), f = new File([b], "qr-absen-tepi.png", { type: "image/png" }); if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f], title: "QR Absen Tepi" }); } catch {} return; } const u = URL.createObjectURL(b), a = document.createElement("a"); a.href = u; a.download = f.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 3000); } catch (e) { fail(e); } };
    $("#qrRot").onclick = () => open(`<h2>Ganti kode QR?</h2><p class="sub" style="margin-top:-6px">QR lama yang sudah dicetak tidak bisa dipakai lagi. Cetak dan tempel QR yang baru.</p><div class="acts"><button class="btn" id="qrNo">Batal</button><button class="btn danger" id="qrYes">Ganti kode</button></div>`, () => { $("#qrNo").onclick = () => openQrCard(false); $("#qrYes").onclick = () => openQrCard(true); });
  });
}

/* cuti barista */
$("#cType").innerHTML = [["C", "Cuti"], ["I", "Izin"], ["S", "Sakit"]].map(([k, l]) => `<button data-k="${k}" aria-pressed="${k === cType}">${l}</button>`).join("");
$("#cType").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; cType = b.dataset.k; $("#cType").querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b)); cInfo(); };
// lama cuti/izin/sakit: 1–3 hari mulai tanggal yang dipilih
let cLen = 1;
function cInfo() {}
$("#cLen").onclick = (e) => { const b = e.target.closest("[data-n]"); if (!b) return; cLen = +b.dataset.n; $("#cLen").querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b)); };
$("#cSend").onclick = async () => {
  const a = $("#cA").value; if (!a) { toast("Pilih tanggal mulai dulu"); return; } const b = addD(a, Math.min(3, Math.max(1, cLen)) - 1);
  const n = $("#cN").value.trim(); if (!n && cType !== "S") { $("#cN").focus(); toast("Tulis alasannya dulu"); return; }
  $("#cSend").disabled = true;
  try { await api.set("req/" + newId(), { uid: user.uid, type: cType, from: a, to: b, note: n, t: api.now(), status: "wait" }); $("#cN").value = ""; toast("Pengajuan terkirim ke head bar"); } catch (e) { fail(e); }
  $("#cSend").disabled = false;
};
$("#cList").onclick = (e) => { const b = e.target.closest("[data-cancel]"); if (!b) return; api.set("req/" + b.dataset.cancel, { status: "x" }, true).then(() => toast("Pengajuan dibatalkan"), fail); };
function reqLine(r, mine) {
  return `<li class="it req"><div class="who">${mine ? "" : avatar(r.uid)}<div><b>${mine ? "" : esc(nm(r.uid)) + " · "}${SL[r.type]} · ${r.from === r.to ? nice(r.from) : nice(r.from) + " – " + nice(r.to)}</b><br><small>${workDays(r.from, r.to).length} hari kerja${r.note ? " · " + esc(r.note) : ""}${r.hnote ? " · head bar: " + esc(r.hnote) : ""}</small></div></div><span class="tag st-${r.status}">${ST_TXT[r.status] || r.status}</span>${mine && r.status === "wait" ? `<div class="acts"><button class="btn ghost" data-cancel="${esc(r.id)}" style="min-height:36px">Batalkan</button></div>` : ""}</li>`;
}
function renderBCuti() {
  const cu = cuti(user.uid);
  $("#cJatah").innerHTML = `<b class="${cu.sisa < 0 ? "neg" : ""}">${cu.sisa}</b><span><strong>hari cuti tersisa</strong><small>+1 hari pada ${short(cu.next)}</small></span>`;
  $("#cCalc").hidden = true; $("#cCalc").textContent = `${cu.earned} bulan kerja sejak ${nice(cu.start)} = ${cu.earned} hari${cu.saldo ? ` + kuota awal ${cu.saldo}` : ""} − terpakai ${cu.used}${cu.used0 ? ` (${cu.used0} sebelum aplikasi)` : ""}. Tambah 1 hari pada ${nice(cu.next)}.`;
  if (!$("#cA").value) $("#cA").value = addD(today(), 1);
  cInfo();
  const rs = reqsOf(user.uid); $("#cList").innerHTML = rs.length ? rs.map((r) => reqLine(r, true)).join("") : '<li class="empty">Belum ada pengajuan.</li>';
}

/* waste barista */
$("#wUnit").innerHTML = $("#oUnit").innerHTML = UNITS.map((u) => `<option>${u}</option>`).join("");
$("#wReason").innerHTML = REASONS.filter((r) => r !== "Squad Drinks").map((r) => `<button data-r="${r}" aria-pressed="${r === wReason}">${r}</button>`).join("");
const pickReason = (r) => { wReason = r; $("#wReason").querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x.dataset.r === r)); };
$("#wReason").onclick = (e) => { const b = e.target.closest("button"); if (b) pickReason(b.dataset.r); };
$("#wPre").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; const p = (cfg.presets || [])[+b.dataset.i]; if (!p) return; if (!wSelect(p.name)) { toast("Barang ini tidak ada di Item List"); return; } if ([...$("#wUnit").options].some((o) => o.value === p.unit)) $("#wUnit").value = p.unit; pickReason(reasonOf(p.reason)); $("#wQty").focus(); $("#wQty").select(); };
// daftar barang Bar dari Item List (tanpa harga)
let WITEMS = [], WMAP = {};
// dikelompokkan per kategori: menu minuman per seri ("Hot Coffee - Latte"), lalu Bahan Bar, Ice Cream, Supplies
const WCAT_NAME = { "Bev. Ingredient": "Bahan Bar" };
let WGROUPS = [];
function wGroup(x) { const i = x.n.indexOf(" - "); return /^bev/i.test(x.c || "") && i > 0 ? { cat: x.n.slice(0, i).trim(), label: x.n.slice(i + 3).trim() } : { cat: WCAT_NAME[x.c] || x.c || "Lainnya", label: x.n }; }
let WBASE = [], wKey = "";
function wBuild() {
  const a = [...WBASE, ...(cfg.iceAdd || []).filter((n) => !WBASE.some((x) => x.n === n)).map((n) => ({ n, c: "Ice Cream", u: "Bucket", d: "3100gr", m: 3100, k: "gr" }))];
  WITEMS = a; WMAP = Object.fromEntries(a.map((x) => [x.n.toLowerCase(), x]));
  const g = new Map();
  for (const x of a) { const { cat, label } = wGroup(x); if (!g.has(cat)) g.set(cat, []); g.get(cat).push({ n: x.n, label }); }
  const tail = ["Bahan Bar", "Ice Cream", "Supplies"];
  WGROUPS = [...g.entries()].sort((p, q) => (tail.indexOf(p[0]) - tail.indexOf(q[0])) || 0);
  for (const [, l] of WGROUPS) l.sort((p, q) => p.label.localeCompare(q.label));
  $("#wCat").innerHTML = '<option value="">Pilih kategori</option>' + WGROUPS.map(([c, l]) => `<option value="${esc(c)}">${esc(c)}</option>`).join("");
  wItemSync();
}
fetch("items.json?v=1").then((r) => r.json()).then((a) => { WBASE = a; wKey = (cfg.iceAdd || []).join("|"); wBuild(); render(); }).catch(() => {});
const wFind = (n) => WMAP[String(n || "").trim().toLowerCase()] || null;
function wFillItems(cat, pick = "") {
  const S = $("#wItem"), l = (WGROUPS.find((x) => x[0] === cat) || [])[1] || [];
  S.disabled = !cat;
  S.innerHTML = `<option value="">${cat ? "Pilih barang" : "Pilih kategori dulu"}</option>` + l.map((x) => `<option value="${esc(x.n)}">${esc(x.label)}</option>`).join("");
  S.value = l.some((x) => x.n === pick) ? pick : "";
}
function wSelect(name) { const it = wFind(name); if (!it) return false; const { cat } = wGroup(it); $("#wCat").value = cat; wFillItems(cat, it.n); wItemSync(); return true; }
$("#wCat").addEventListener("change", () => { wFillItems($("#wCat").value); wItemSync(); });
function wItemSync() {
  const it = wFind($("#wItem").value), U = $("#wUnit"), cur = U.value;
  const opts = it ? (it.m ? [it.k, "pcs"] : ["pcs"]) : UNITS;
  U.innerHTML = opts.map((u) => `<option value="${u}">${u}</option>`).join("");
  U.value = opts.includes(cur) ? cur : opts[0];
  $("#wInfo").innerHTML = it && it.m ? `Bisa diisi dalam ${esc(it.k)} atau pcs` : ""; $("#wInfo").hidden = !(it && it.m);
}
$("#wItem").addEventListener("input", wItemSync); $("#wItem").addEventListener("change", wItemSync);
$("#wAdd").onclick = async () => {
  let name = $("#wItem").value.trim(); if (!name) { ($("#wCat").value ? $("#wItem") : $("#wCat")).focus(); toast("Pilih barang dulu"); return; }
  const it = wFind(name); if (it) name = it.n;
  const t = today();
  try {
    await api.set("wst/" + newId(), { uid: user.uid, date: t, ym: ymOf(t), y: t.slice(0, 4), name, qty: +$("#wQty").value || 0, unit: $("#wUnit").value, reason: wReason, note: $("#wNote").value.trim(), t: api.now() });
    $("#wItem").value = ""; $("#wNote").value = ""; $("#wQty").value = 1; wItemSync(); toast("Waste dicatat");
  } catch (e) { fail(e); }
};
$("#wMine").onclick = (e) => { const b = e.target.closest("[data-del]"); if (b) api.del("wst/" + b.dataset.del).catch(fail); };
function renderBWaste() {
  $("#wPre").innerHTML = (cfg.presets || []).map((p, i) => `<button data-i="${i}">${esc(p.label || p.name)}</button>`).join(""); $("#wPreF").hidden = !(cfg.presets || []).length;
  const it = Object.values(wst).filter((i) => i.uid === user.uid && i.date === today() && !String(i.id).startsWith("sd_")).sort((a, b) => (b.t || 0) - (a.t || 0));
  $("#wMyN").textContent = it.length ? it.length + " catatan" : "";
  $("#wMine").innerHTML = it.length ? it.map((i) => `<li class="it"><b>${esc(i.name)} · ${qn(i.qty)} ${esc(i.unit)}</b><small>${esc(i.reason)}${i.note ? " · " + esc(i.note) : ""}${i.t ? " · " + hm(i.t) : ""}</small><span></span><button class="x" data-del="${esc(i.id)}" aria-label="Hapus ${esc(i.name)}">×</button></li>`).join("") : '<li class="empty">Belum ada waste hari ini.</li>';
}

/* ================= SQUAD DRINK =================
   Jatah minuman gratis barista: 1 minuman apa saja per hari (cfg.sdQuota). Daftar minuman diambil dari
   Item List form waste (kategori "Bev. Ingredient" yang bernama "Kategori - Minuman"), dikelompokkan per kategori.
   Kelebihan jatah ditandai dan bisa dipotong dari gaji (cfg.sdPrice per gelas, 0 = tidak dipotong). */
const sdQ = () => Math.max(0, Math.round(Number(cfg.sdQuota ?? 1) || 0));
const sdPrice = () => Math.max(0, Math.round(+cfg.sdPrice || 0));
// minuman dari Item List waste, dikelompokkan per kategori (prefiks sebelum " - ")
const SD_SKIP = /^(package)$/i;
function sdDrinks() {
  const g = {};
  for (const x of WITEMS) {
    if (!/^bev/i.test(x.c || "")) continue;
    const i = x.n.indexOf(" - "); if (i < 1) continue;
    const cat = x.n.slice(0, i).trim(), name = x.n.slice(i + 3).trim();
    if (SD_SKIP.test(cat) || !name) continue;
    (g[cat] = g[cat] || []).push({ full: x.n, name });
  }
  return g;
}
const sdShort = (n) => { const i = String(n).indexOf(" - "); return i > 0 ? n.slice(i + 3) + " · " + n.slice(0, i) : n; };
function sdMark(list) {
  const by = {}, over = {};
  for (const i of list) (by[i.uid + "|" + i.date] = by[i.uid + "|" + i.date] || []).push(i);
  for (const arr of Object.values(by)) {
    arr.sort((a, b) => (a.t || 0) - (b.t || 0) || String(a.id).localeCompare(String(b.id)));
    let left = sdQ();
    for (const i of arr) { const q = +i.qty || 1, inQ = Math.min(left, q); left -= inQ; over[i.id] = q - inQ; }
  }
  return over;
}
// gelas lewat jatah dalam satu periode gaji (25 bulan lalu – 24 bulan ini)
function sdOverIn(id, ym) {
  const pp = payPeriod(ym), list = Object.values(sd).filter((i) => i.uid === id && i.date >= pp.from && i.date <= pp.to);
  const o = sdMark(list); return list.reduce((a, i) => a + (o[i.id] || 0), 0);
}
let sqPick = "", sqBuilt = 0, sqMore = false;
const first = (id) => nm(id).split(" ")[0];
const sdLeftToday = () => { const t = today(); return Math.max(0, sdQ() - Object.values(sd).filter((i) => i.uid === user.uid && i.date === t).reduce((a, i) => a + (+i.qty || 1), 0)); };
function openSquadPop() {
  if (!VIEWS.bar.includes(view) || !sdQ() || sdLeftToday() <= 0) return;
  clearTimeout(toast.t); $("#toast").hidden = true; // jangan tertutup notifikasi absen
  const jam = tIn(dayOf(user.uid, today()));
  open(`<div class="sqpop"><div class="sqpop-ic">🥤</div>${jam ? `<p class="sqpop-ok">✓ Absen masuk ${jam}</p>` : ""}<h2>Jangan lupa input jatah squad drink mu ya</h2><div class="sqpop-acts"><button class="btn" data-close>Nanti</button><button class="btn pri" id="sqGo">Input sekarang</button></div></div>`,
    () => { sheet.classList.add("mid"); pane.querySelector(".pxclose")?.remove(); $("#sqGo").onclick = () => { close(); location.hash = "#bsquad"; }; });
  pane.querySelector(".pxclose")?.remove(); sheet.classList.add("mid");
}
// kartu jatah pribadi: ringkas, satu kartu
function renderBSquad() {
  const t = today(), price = sdPrice(), u = user.uid;
  const mine = Object.values(sd).filter((i) => i.uid === u).sort((a, b) => (b.t || 0) - (a.t || 0)), over = sdMark(mine);
  const left = sdLeftToday(), todayL = mine.filter((i) => i.date === t);
  const tick = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 4 4 10-10"/></svg>';
  const cup = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">${IC.squad}</svg>`;
  $("#sqCard").className = "sqcard " + (left ? "on" : "used");
  $("#sqTop").innerHTML = `<span class="sqc-ic">${left ? cup : tick}</span><span><small>Jatah hari ini</small><b>${left ? (left > 1 ? left + " gratis" : "1 gratis") : "Sudah diambil"}</b></span><span class="sqc-date">${esc(short(t))}</span>`;
  $("#sqUsed").innerHTML = todayL.map((i) => `<span class="${over[i.id] ? "x2" : ""}"><b>${esc(sdShort(i.name))}</b><small>${over[i.id] ? "tambahan" : i.t ? hm(i.t) : ""}</small><button class="x" data-sddel="${esc(i.id)}" aria-label="Batalkan ${esc(i.name)}">×</button></span>`).join("");
  const showForm = left > 0 || sqMore;
  $("#sqForm").hidden = !showForm; $("#sqMoreBtn").hidden = showForm;
  const S = $("#sqDrink");
  if (sqBuilt !== WITEMS.length) {
    const g = sdDrinks(), cats = Object.keys(g);
    S.innerHTML = cats.length ? '<option value="">Pilih minuman…</option>' + cats.map((c) => `<optgroup label="${esc(c)}">${g[c].map((d) => `<option value="${esc(d.full)}">${esc(d.name)}</option>`).join("")}</optgroup>`).join("") : '<option value="">Memuat…</option>';
    S.disabled = !cats.length; sqBuilt = WITEMS.length; if (sqPick) S.value = sqPick;
  }
  $("#sqAdd").textContent = left ? "Ambil" : "Catat";
  $("#sqXtra").textContent = left ? "" : price ? `Di luar jatah · −${rp(price)}` : "Di luar jatah";
  const past = mine.filter((i) => i.date !== t);
  $("#sqHist").hidden = !past.length;
  $("#sqN").textContent = past.length ? past.reduce((a, i) => a + (+i.qty || 1), 0) + "×" : "";
  $("#sqList").innerHTML = past.map((i) => `<li class="it"><b>${esc(sdShort(i.name))}</b><small>${esc(short(i.date))}</small><span class="rp num sq ${over[i.id] ? "over" : ""}">${over[i.id] ? (price ? "−" + rp(price * over[i.id]) : "tambahan") : "gratis"}</span><span></span></li>`).join("");
}
$("#sqDrink").addEventListener("change", (e) => { sqPick = e.target.value; });
$("#sqMoreBtn").onclick = () => { sqMore = true; render(); setTimeout(() => $("#sqDrink").focus(), 50); };
$("#sqAdd").onclick = async (e) => {
  const name = ($("#sqDrink").value || "").slice(0, 60);
  if (!name) { $("#sqDrink").focus(); toast("Pilih minuman dulu"); return; }
  const t = today(); e.target.disabled = true;
  try {
    await api.set("sd/" + newId(), { uid: user.uid, by: user.uid, date: t, ym: ymOf(t), name, qty: 1, t: api.now() });
    $("#sqDrink").value = ""; sqPick = ""; sqMore = false; toast("Selamat menikmati!"); render();
  } catch (er) { fail(er); } finally { e.target.disabled = false; }
};
$("#sqCard").onclick = (e) => { const b = e.target.closest("[data-sddel]"); if (b) api.del("sd/" + b.dataset.sddel).then(() => toast("Dibatalkan"), fail); };


/* ================= stok es krim ================= */
const ICE_BUCKET = 3100;
let iceMode = "in";
const iceModes = () => (role === "hb" ? ["in", "adj", "take"] : ["take"]);
const iceFlavors = () => WITEMS.filter((x) => x.c === "Ice Cream" && x.u === "Bucket" && !(cfg.iceDel || []).includes(x.n)).map((x) => x.n).sort((p, q) => p.localeCompare(q));
const iceShort = (n) => n.replace(/^Ice Cream\s+/i, "");
const iceMin = () => +cfg.iceMin || ICE_BUCKET;
function iceStock() { const s = {}; for (const r of Object.values(ice)) s[r.flavor] = (s[r.flavor] || 0) + r.g; return s; }
function iceTxt(g) { g = Math.round(g); const neg = g < 0, a = Math.abs(g), b = Math.floor(a / ICE_BUCKET), r = a % ICE_BUCKET; return (neg ? "−" : "") + (b ? b + " bucket" : "") + (b && r ? " + " : "") + (r || !b ? r + " gr" : ""); }
function iceHave() { const b = +String($("#iceB").value).replace(",", ".") || 0, g = +$("#iceG").value || 0; return Math.round(b * ICE_BUCKET + g); }
function renderIce() {
  const hb = role === "hb";
  if (!iceModes().includes(iceMode)) iceMode = iceModes()[0];
  $("#iceMode").hidden = !hb; $("#iceRepBox").hidden = !hb; $("#iceManage").hidden = !hb; $("#iceHistBox").hidden = !hb;
  const fl = iceFlavors(), st = iceStock(), S = $("#iceFl");
  if (S.dataset.n !== String(fl.length)) { const cur = S.value; S.innerHTML = '<option value="">Pilih rasa…</option>' + fl.map((n) => `<option value="${esc(n)}">${esc(iceShort(n))}</option>`).join(""); S.dataset.n = fl.length; S.value = cur; }
  $("#iceMode").querySelectorAll("[data-m]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.m === iceMode)));
  $("#iceGo").textContent = iceMode === "in" ? "Catat barang datang" : iceMode === "adj" ? "Simpan hitungan" : "Catat keluar freezer";
  const sel = S.value, have = iceHave();
  $("#iceHint").textContent = iceMode === "adj" ? (sel ? `Di sistem: ${iceTxt(st[sel] || 0)}${have ? ` · selisih ${iceTxt(have - (st[sel] || 0))}` : ""}` : "Isi hasil hitung di freezer") : sel ? `Stok: ${iceTxt(st[sel] || 0)}` : "";
  const mn = iceMin(); let low = 0, tot = 0;
  const seen = new Set(Object.values(ice).map((r) => r.flavor));
  const rows = fl.map((n) => ({ n, g: st[n] || 0, seen: seen.has(n) })).sort((p, q) => (q.seen - p.seen) || (p.g - q.g));
  for (const r of rows) { tot += Math.max(0, r.g); if (r.seen && r.g < mn) low++; }
  $("#iceTot").textContent = iceTxt(tot);
  $("#iceSub").textContent = low ? `${low} rasa menipis` : seen.size ? "Semua rasa aman" : hb ? "Mulai dengan Hitung" : "";
  const shown = rows.filter((r) => r.seen && r.g > 0);
  const hue = (n) => { let h = 0; for (const c of n) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
  const cone = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 11a4 4 0 0 1 8 0z"/><path d="M8 11l4 10 4-10"/></svg>';
  $("#iceList").innerHTML = shown.map((r) => { const b = Math.floor(r.g / ICE_BUCKET), rm = Math.round(r.g % ICE_BUCKET), lw = r.g < mn, pct = Math.min(100, Math.round(r.g / (ICE_BUCKET * 5) * 100)); return `<div class="icecard ${lw ? "low" : ""}" style="--h:${hue(r.n)}"><div class="ic-top"><i class="ic-dot">${cone}</i>${lw ? '<u>Menipis</u>' : ""}</div><span class="ic-name">${esc(iceShort(r.n))}</span><div class="ic-qty"><b>${b ? b : rm}</b><small>${b ? "bucket" : "gr"}</small>${b && rm ? `<em>+ ${rm} gr</em>` : ""}</div><div class="ic-meter"><i style="width:${Math.max(4, pct)}%"></i></div></div>`; }).join("") || `<p class="empty calc">${seen.size ? "Semua stok habis." : "Belum ada stok."}</p>`;
  const h = Object.values(ice).sort((p, q) => (q.t || 0) - (p.t || 0)).slice(0, 25);
  const lb = { in: "Datang", adj: "Hitung", out: "Waste", take: "Keluar" };
  $("#iceHist").innerHTML = h.length ? h.map((r) => { const mine = r.kind !== "out" && (hb || r.kind === "take") && (hb || (r.uid === user.uid && r.date === today())); return `<li class="it"><b>${esc(iceShort(r.flavor))} · ${r.g > 0 ? "+" : ""}${esc(iceTxt(r.g))}</b><small>${lb[r.kind]} · ${esc(nm(r.uid))} · ${esc(short(r.date))}${r.t ? " " + hm(r.t) : ""}</small><span></span>${mine ? `<button class="x" data-icedel="${esc(r.id)}" aria-label="Hapus">×</button>` : "<span></span>"}</li>`; }).join("") : '<li class="empty">Belum ada catatan.</li>';
  if (hb) {
    const M = $("#iceMon"), yms = [...new Set([ymOf(today()), ...Object.values(ice).map((r) => r.ym)])].sort().reverse();
    if (M.dataset.k !== yms.join()) { const cur = M.value; M.innerHTML = yms.map((y) => { const [yy, mm] = y.split("-").map(Number); return `<option value="${y}">${BLN[mm - 1]} ${yy}</option>`; }).join(""); M.dataset.k = yms.join(); if (cur && yms.includes(cur)) M.value = cur; }
  }
}
$("#iceMode").addEventListener("click", (e) => { const b = e.target.closest("[data-m]"); if (!b) return; iceMode = b.dataset.m; renderIce(); });
for (const id of ["#iceFl", "#iceB", "#iceG"]) $(id).addEventListener("input", renderIce);
$("#iceHist").addEventListener("click", (e) => { const b = e.target.closest("[data-icedel]"); if (b) api.del("ice/" + b.dataset.icedel).then(() => toast("Dihapus"), fail); });
$("#iceGo").onclick = async (e) => {
  const fl = $("#iceFl").value; if (!fl) { $("#iceFl").focus(); toast("Pilih rasa dulu"); return; }
  const have = iceHave(), cur = iceStock()[fl] || 0;
  if (iceMode !== "adj" && have <= 0) { toast("Isi jumlahnya dulu"); return; }
  if (iceMode === "adj" && !$("#iceB").value && !$("#iceG").value) { toast("Isi hasil hitungan (boleh 0)"); return; }
  const g = iceMode === "in" ? have : iceMode === "take" ? -have : have - cur;
  if (iceMode === "adj" && g === 0) { toast("Sama dengan stok sistem"); return; }
  e.target.disabled = true; const t = today();
  try {
    await api.set("ice/" + newId(), { uid: user.uid, date: t, ym: ymOf(t), flavor: fl, kind: iceMode, g, note: "", t: api.now() });
    $("#iceB").value = ""; $("#iceG").value = ""; toast(iceMode === "in" ? "Barang datang dicatat" : iceMode === "take" ? "Keluar freezer dicatat" : "Hitungan disimpan"); buzz?.();
  } catch (er) { fail(er); } finally { e.target.disabled = false; renderIce(); }
};
/* kelola varian rasa (head bar) */
function iceManage() {
  const draw = () => {
    const st = iceStock(), fl = iceFlavors();
    $("#iceMng").innerHTML = fl.map((n) => `<li class="it"><b>${esc(iceShort(n))}</b><small>${st[n] > 0 ? esc(iceTxt(st[n])) : "stok kosong"}</small><span></span><button class="x" data-rm="${esc(n)}" aria-label="Hapus ${esc(iceShort(n))}">×</button></li>`).join("") || '<li class="empty">Belum ada rasa.</li>';
  };
  open(`<div style="display:grid;gap:12px"><h2 style="margin:0">Varian rasa</h2><div class="icein" style="grid-template-columns:1fr auto"><input id="iceNew" maxlength="60" placeholder="Nama rasa baru" autocomplete="off"><button class="btn pri" id="iceAddBtn">Tambah</button></div><ul class="items" id="iceMng" style="max-height:48vh;overflow:auto"></ul></div>`, () => {
    draw();
    const add = () => {
      const raw = $("#iceNew").value.trim().replace(/^ice\s*cream\s+/i, "").replace(/\s+/g, " "); if (!raw) { $("#iceNew").focus(); return; }
      const name = "Ice Cream " + raw, have = iceFlavors().find((n) => n.toLowerCase() === name.toLowerCase()); if (have) { toast("Rasa sudah ada"); return; }
      const base = WBASE.find((x) => x.n.toLowerCase() === name.toLowerCase());
      if (base) cfg.iceDel = (cfg.iceDel || []).filter((n) => n !== base.n); else cfg.iceAdd = [...(cfg.iceAdd || []), name];
      saveCfg(); $("#iceNew").value = ""; toast("Rasa ditambahkan"); draw();
    };
    $("#iceAddBtn").onclick = add; $("#iceNew").onkeydown = (e) => { if (e.key === "Enter") add(); };
    $("#iceMng").onclick = (ev) => {
      const b = ev.target.closest("[data-rm]"); if (!b) return; const n = b.dataset.rm, g = iceStock()[n] || 0;
      if (g > 0 && !b.dataset.sure) { b.dataset.sure = 1; b.textContent = "Hapus?"; b.classList.add("sure"); setTimeout(() => { b.dataset.sure = ""; b.textContent = "×"; b.classList.remove("sure"); }, 3000); toast("Stok masih " + iceTxt(g) + ". Ketuk lagi untuk hapus"); return; }
      if ((cfg.iceAdd || []).includes(n)) cfg.iceAdd = cfg.iceAdd.filter((x) => x !== n); else cfg.iceDel = [...(cfg.iceDel || []), n];
      saveCfg(); toast("Rasa dihapus"); draw();
    };
  });
}
$("#iceManage").onclick = iceManage;
/* laporan bulanan PDF (jsPDF dimuat saat dibutuhkan) */
const bk = (g) => (g / ICE_BUCKET).toLocaleString("id-ID", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
$("#iceRep").onclick = async (e) => {
  const ym = $("#iceMon").value || ymOf(today()); e.target.disabled = true; const old = e.target.textContent; e.target.textContent = "Membuat…";
  try {
    if (!window.jspdf) { await loadJs("vendor/jspdf.umd.min.js", "jspdf"); await loadJs("vendor/jspdf.plugin.autotable.min.js", "__at"); }
    const { jsPDF } = window.jspdf, doc = new jsPDF({ unit: "mm", format: "a4" }), W = 210, [yy, mm] = ym.split("-").map(Number), first = ym + "-01";
    const rows = Object.values(ice), fl = iceFlavors();
    const per = Object.fromEntries(fl.map((n) => [n, { open: 0, in: 0, take: 0, out: 0, adj: 0 }]));
    for (const r of rows) { const p = per[r.flavor]; if (!p) continue; if (r.date < first) p.open += r.g; else if (r.ym === ym) p[r.kind] += r.g; }
    const used = fl.filter((n) => { const p = per[n]; return p.open || p.in || p.take || p.out || p.adj; });
    doc.setFont("helvetica", "bold"); doc.setFontSize(18); doc.setTextColor(31, 92, 90); doc.text("Tepi Pangandaran", 14, 18);
    doc.setFontSize(13); doc.setTextColor(30, 30, 30); doc.text("Laporan Stok Es Krim", 14, 26);
    doc.setFont("helvetica", "normal"); doc.setFontSize(10); doc.setTextColor(110, 110, 110);
    doc.text(`${BLN[mm - 1]} ${yy}`, W - 14, 18, { align: "right" }); doc.text(`Dicetak ${longD(today())} · ${nm(user.uid)}`, W - 14, 24, { align: "right" });
    doc.setDrawColor(31, 92, 90); doc.setLineWidth(0.6); doc.line(14, 30, W - 14, 30);
    let T = { open: 0, in: 0, take: 0, out: 0, adj: 0 }; for (const n of used) for (const k in T) T[k] += per[n][k];
    const end = (n) => { const p = per[n]; return p.open + p.in + p.take + p.out + p.adj; };
    const sum = [["Stok awal", T.open], ["Barang datang", T.in], ["Keluar freezer", -T.take], ["Waste", -T.out], ["Koreksi hitung", T.adj], ["Stok akhir", T.open + T.in + T.take + T.out + T.adj]];
    doc.setFontSize(9); sum.forEach(([l, v], i) => { const x = 14 + i * 31; doc.setTextColor(110, 110, 110); doc.text(l, x, 38); doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.setTextColor(30, 30, 30); doc.text(bk(i === 4 ? v : Math.abs(v)) + (i === 4 && v > 0 ? "" : ""), x, 45); doc.setFont("helvetica", "normal"); doc.setFontSize(9); });
    doc.setTextColor(140, 140, 140); doc.text("Semua angka dalam bucket (1 bucket = 3.100 gr).", 14, 51);
    const fmt = (g, sign) => (g === 0 ? "-" : (sign && g > 0 ? "+" : "") + bk(g));
    doc.autoTable({ startY: 56, theme: "grid", styles: { font: "helvetica", fontSize: 9, cellPadding: 2.2, lineColor: [225, 228, 228], lineWidth: 0.2, textColor: [40, 40, 40] }, headStyles: { fillColor: [31, 92, 90], textColor: 255, halign: "center" }, alternateRowStyles: { fillColor: [247, 249, 249] },
      head: [["Rasa", "Stok awal", "Datang", "Keluar freezer", "Waste", "Koreksi", "Stok akhir"]],
      body: used.map((n) => { const p = per[n]; return [iceShort(n), fmt(p.open), fmt(p.in), fmt(-p.take), fmt(-p.out), fmt(p.adj, true), bk(end(n))]; }).concat([["TOTAL", bk(T.open), fmt(T.in), fmt(-T.take), fmt(-T.out), fmt(T.adj, true), bk(T.open + T.in + T.take + T.out + T.adj)]]),
      columnStyles: { 0: { cellWidth: 52 }, 1: { halign: "right" }, 2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right" }, 5: { halign: "right" }, 6: { halign: "right", fontStyle: "bold" } },
      didParseCell: (d) => { if (d.section === "body" && d.row.index === used.length) { d.cell.styles.fontStyle = "bold"; d.cell.styles.fillColor = [226, 238, 237]; } if (d.section === "body" && d.column.index === 6 && d.row.index < used.length && end(used[d.row.index]) < iceMin()) d.cell.styles.textColor = [200, 50, 40]; } });
    if (!used.length) { doc.setTextColor(130, 130, 130); doc.text("Belum ada catatan stok es krim di bulan ini.", 14, 64); }
    const lg = rows.filter((r) => r.ym === ym).sort((p, q) => (p.date + String(p.t || 0).padStart(14, "0")).localeCompare(q.date + String(q.t || 0).padStart(14, "0")));
    if (lg.length) {
      doc.addPage(); doc.setFont("helvetica", "bold"); doc.setFontSize(13); doc.setTextColor(30, 30, 30); doc.text(`Rincian catatan · ${BLN[mm - 1]} ${yy}`, 14, 18);
      const lb = { in: "Datang", adj: "Koreksi hitung", out: "Waste", take: "Keluar freezer" };
      doc.autoTable({ startY: 24, theme: "grid", styles: { font: "helvetica", fontSize: 8.5, cellPadding: 1.9, lineColor: [225, 228, 228], lineWidth: 0.2 }, headStyles: { fillColor: [31, 92, 90], textColor: 255 }, alternateRowStyles: { fillColor: [247, 249, 249] },
        head: [["Tanggal", "Rasa", "Jenis", "Jumlah", "Oleh"]], body: lg.map((r) => [short(r.date), iceShort(r.flavor), lb[r.kind], (r.g > 0 ? "+" : "-") + bk(Math.abs(r.g)) + " bucket", nm(r.uid)]), columnStyles: { 3: { halign: "right" } } });
    }
    const n = doc.getNumberOfPages(); for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(150, 150, 150); doc.text(`Tepi Pangandaran · Stok es krim · Halaman ${i}/${n}`, W / 2, 289, { align: "center" }); }
    doc.save(`Laporan Stok Es Krim ${BLN[mm - 1]} ${yy}.pdf`); toast("Laporan diunduh");
  } catch (er) { fail(er); } finally { e.target.disabled = false; e.target.textContent = old; }
};

function renderHSquad() {
  const [y, m] = wMon.split("-").map(Number); $("#hsTitle").textContent = BLN[m - 1] + " " + y;
  const all = Object.values(sd).filter((i) => i.ym === wMon).sort((a, b) => (b.t || 0) - (a.t || 0)), over = sdMark(Object.values(sd)), price = sdPrice();
  const per = {}; let n = 0, o = 0;
  let val = 0; const sdCost = (i) => costOf({ name: i.name, qty: +i.qty || 1, unit: "pcs" }) || 0;
  for (const i of all) { const q = +i.qty || 1, x = over[i.id] || 0; n += q; o += x; val += sdCost(i); const p = (per[i.uid] = per[i.uid] || { n: 0, o: 0, names: {} }); p.n += q; p.o += x; p.names[i.name] = (p.names[i.name] || 0) + q; }
  $("#hsKpi").innerHTML = kpi("list", "var(--band)", n, "Gelas bulan ini") + kpi("ok", "var(--H)", n - o, "Gratis (jatah)") + kpi("warn", "var(--A)", o, "Lewat jatah", o) + kpi("tag", "var(--C)", price ? rp(o * price) : "–", price ? "Potongan gaji" : "Potongan nonaktif") + (val ? kpi("bean", "var(--S)", rp(val), "Nilai bahan (Item List)") : "");
  const ids = Object.keys(per).sort((a, b) => per[b].n - per[a].n);
  $("#hsPeople").innerHTML = "<h2>Per crew</h2>" + (ids.length ? `<div class="sqt"><div class="sqh"><span>Crew</span><span>Gelas</span><span>Lewat</span><span>Potongan</span></div>${ids.map((id) => { const p = per[id], top = Object.entries(p.names).sort((a, b) => b[1] - a[1])[0]; return `<div class="sqr">${avatar(id, 1)}<span class="who"><b>${esc(nm(id))}</b><small>paling sering: ${esc(sdShort(top[0]))}</small></span><b class="num">${p.n}</b><b class="num ${p.o ? "bad" : ""}">${p.o}</b><b class="num">${price && p.o ? rp(p.o * price) : "–"}</b></div>`; }).join("")}</div><p class="calc">Potongan masuk otomatis ke slip gaji (periode 25–24). Bulan di sini dihitung per tanggal 1–akhir bulan.</p>` : '<p class="calc">Belum ada squad drink bulan ini.</p>');
  const S = $("#hsSet");
  if (!editing(S)) S.innerHTML = `<h2>Aturan squad drink</h2>
    <div class="two"><label>Jatah gratis / barista / hari<input type="number" min="0" max="10" step="1" id="sdQ" value="${sdQ()}" inputmode="numeric"></label>
    <label>Potongan per gelas lewat jatah<span class="unit">Rp <input type="number" min="0" step="1000" id="sdP" value="${price || ""}" placeholder="0" inputmode="numeric"></span></label></div>
    <p class="calc">Isi potongan 0 kalau kelebihan cukup ditandai tanpa memotong gaji. Daftar minuman otomatis dari Item List form waste (per kategori).</p>`;
  const byD = {}; for (const i of all) (byD[i.date] = byD[i.date] || []).push(i);
  $("#hsAll").innerHTML = Object.keys(byD).sort().reverse().map((d) => `<div class="grp"><h3><span>${longD(d)}</span><span class="num">${byD[d].reduce((a, i) => a + (+i.qty || 1), 0)} gelas</span></h3><ul class="items" style="margin:0">${byD[d].map((i) => `<li class="it"><b>${esc(sdShort(i.name))} · ${esc(nm(i.uid))}</b><small>${i.by && i.by !== i.uid ? "dicatat " + esc(first(i.by)) + " · " : ""}${i.t ? hm(i.t) : ""}</small><span class="rp num sq ${over[i.id] ? "over" : ""}">${over[i.id] ? (price ? "−" + rp(price * over[i.id]) : "lewat jatah") : "gratis"}</span><button class="x" data-sddel="${esc(i.id)}" aria-label="Hapus">×</button></li>`).join("")}</ul></div>`).join("") || '<p class="calc">Belum ada catatan.</p>';
}
$("#hsSet").addEventListener("change", (e) => {
  const id = e.target.id;
  if (id === "sdQ") cfg.sdQuota = Math.max(0, Math.min(10, Math.round(+e.target.value || 0)));
  else if (id === "sdP") cfg.sdPrice = Math.max(0, Math.round(+e.target.value || 0));
  else return;
  saveCfg(); toast("Aturan squad drink disimpan");
});
$("#hsAll").addEventListener("click", (e) => { const b = e.target.closest("[data-sddel]"); if (b) api.del("sd/" + b.dataset.sddel).then(() => toast("Dihapus"), fail); });
$("#hsPrev").onclick = () => { wMon = shiftYm(wMon, -1); syncSubs(); render(); };
$("#hsNext").onclick = () => { wMon = shiftYm(wMon, 1); syncSubs(); render(); };

/* ================= HEAD BAR ================= */
const wasteOn = (pre) => Object.values(wst).filter((i) => i.date?.startsWith(pre)).sort((a, b) => (b.t || 0) - (a.t || 0));
const workMin = (v) => { const i = tIn(v), o = tOut(v); if (!i || !o) return 0; let m = mins(o) - mins(i); if (m < 0) m += 1440; return m; };
const fmtH = (m) => (m / 60).toLocaleString("id-ID", { maximumFractionDigits: 1 });
const durTxt = (m) => (m >= 60 ? Math.floor(m / 60) + " j " : "") + (m % 60) + " m";
const rpShort = (n) => n >= 1e6 ? "Rp " + (n / 1e6).toLocaleString("id-ID", { maximumFractionDigits: 1 }) + " jt" : n >= 1e3 ? "Rp " + Math.round(n / 1e3) + " rb" : rp(n);
const AL_IC = { ot: ["var(--sun)", "clock"], req: ["var(--C)", "cal"], staff: ["var(--sea)", "list"], noshow: ["var(--A)", "clock"], noout: ["var(--S)", "clock"], minus: ["var(--A)", "warn"], price: ["var(--terra)", "tag"], setup: ["var(--sea)", "pin"], sched: ["var(--sea)", "cal"], swap: ["var(--C)", "cal"] };
function monthStats(id, ym) {
  let H = 0, T = 0, tMin = 0, work = 0, inSum = 0, inN = 0; const c = { I: 0, S: 0, C: 0, L: 0, A: 0 };
  for (const v of Object.values(attM)) {
    if (v.uid !== id || v.ym !== ym) continue;
    if (v.s === "H") { H++; const lm = lateMin(v, id, v.date); if (lm) { T++; tMin += lm; } work += workMin(v); if (tIn(v)) { const st = startTime(id, v.date); if (st) { inSum += mins(tIn(v)) - mins(st); inN++; } } }
    else if (c[v.s] !== undefined) c[v.s]++;
  }
  const av = inN ? Math.round(inSum / inN) : null, avgIn = av == null ? "-" : av === 0 ? "tepat" : (av > 0 ? "+" : "−") + Math.abs(av) + " m";
  return { H, T, tMin, work, avgIn, ...c, ontime: H ? Math.round(((H - T) / H) * 100) : null };
}
function renderHDash() {
  const t = today(), tm = team(), ym = ymOf(t), pym = prevYm(ym), nowMin = new Date().getHours() * 60 + new Date().getMinutes(), hh = new Date().getHours();
  $("#hGreet").textContent = (hh < 11 ? "Selamat pagi" : hh < 15 ? "Selamat siang" : hh < 18 ? "Selamat sore" : "Selamat malam") + " · " + longD(t) + (isOff(t) ? " · kafe tutup" : "");
  // KPI
  let hadir = 0, telat = 0, sched = 0;
  for (const id of tm) { const v = dayOf(id, t), s = shiftOf(id, t); if (s !== "off" && !(v && v.s !== "H")) sched++; if (v?.s === "H") { hadir++; if (lateMin(v, id, t)) telat++; } }
  const agg = (m) => { let H = 0, T = 0, W = 0, D = new Set(); for (const id of allTeam()) { const s = monthStats(id, m); H += s.H; T += s.T; W += s.work; } for (const v of Object.values(attM)) if (v.ym === m && v.s === "H" && workMin(v)) D.add(v.uid + v.date); return { H, T, W, D: D.size, ot: H ? Math.round(((H - T) / H) * 100) : null }; };
  const cur = agg(ym), prev = agg(pym), diff = cur.ot != null && prev.ot != null ? cur.ot - prev.ot : null;
  const wM = wasteOn(ym).reduce((a, i) => a + costOf(i), 0), wT = wasteOn(t).reduce((a, i) => a + costOf(i), 0);
  const pct = sched ? Math.min(100, (hadir / sched) * 100) : 0;
  $("#hKpi").innerHTML =
    `<div class="kc"><small>Hadir hari ini</small><b>${hadir}<sub>/ ${sched || tm.length}</sub></b><div class="prog"><i style="width:${pct - (sched ? (telat / sched) * 100 : 0)}%;background:var(--H)"></i><i style="width:${sched ? (telat / sched) * 100 : 0}%;background:var(--sun)"></i></div><span class="meta">${telat ? telat + " telat" : "semua tepat waktu"}</span></div>` +
    `<div class="kc"><small>Tepat waktu · bulan ini</small><b>${cur.ot ?? "-"}<sub>%</sub></b><span class="meta">${diff == null ? "dari " + cur.H + " absen" : `<span class="${diff >= 0 ? "up" : "down"}">${diff >= 0 ? "▲" : "▼"} ${Math.abs(diff)}%</span> vs bulan lalu`}</span></div>` +
    `<div class="kc"><small>Jam kerja · bulan ini</small><b>${fmtH(cur.W)}<sub>jam</sub></b><span class="meta">rata-rata ${cur.D ? fmtH(cur.W / cur.D) : "0"} jam/shift</span></div>` +
    `<div class="kc"><small>Waste · bulan ini</small><b>${rpShort(wM)}</b><span class="meta">hari ini ${rp(wT)}</span></div>`;
  if (!allTeam().length && !pendingStaff().length && !Object.keys(inv).length) { $("#hAct").innerHTML = inviteHtml(); $("#hNow").hidden = $("#hWeek").hidden = $("#hPiket").hidden = $("#hTrend").hidden = $("#hRank").hidden = true; renderHSo(); return; }
  $("#hNow").hidden = $("#hWeek").hidden = $("#hPiket").hidden = $("#hTrend").hidden = $("#hRank").hidden = false;
  // Perlu tindakan
  const al = [];
  for (const r of reqsOf().filter((r) => r.status === "wait")) { const n = workDays(r.from, r.to).length, cu = cuti(r.uid);
    al.push(["req", `${esc(nm(r.uid))} minta ${SL[r.type].toLowerCase()} ${n} hari`, `${r.from === r.to ? nice(r.from) : nice(r.from) + " – " + nice(r.to)}${r.note ? " · " + esc(r.note) : ""}${r.type === "C" ? ` · jatah ${cu.sisa} → ${cu.sisa - n}` : ""}`, `<button class="btn sm danger" data-no="${esc(r.id)}">Tolak</button><button class="btn sm pri" data-ok="${esc(r.id)}">Setujui</button>`]); }
  for (const o of Object.values(ot).filter((o) => o.status === "wait").sort((a, b) => (a.t || 0) - (b.t || 0))) al.push(["ot", `${esc(nm(o.uid))} ${isBu(o) ? "back up 1 shift" : "lembur " + jamTxt(+o.minutes)} · ${rp(otAmt(o))}`, `${short(o.date)}${o.note ? " · " + esc(o.note) : ""}`, `<button class="btn sm danger" data-otno="${esc(o.id)}">Tolak</button><button class="btn sm pri" data-otok="${esc(o.id)}">Setujui</button>`]);
  for (const w of Object.values(swaps).filter((w) => w.status === "hb").sort((a, b) => (a.t || 0) - (b.t || 0))) al.push(["swap", `Tukar shift ${esc(nm(w.from).split(" ")[0])} ⇄ ${esc(nm(w.to).split(" ")[0])}`, `${short(w.date)} · ${esc(swapTxt(w))}${w.note ? " · " + esc(w.note) : ""} · rekan sudah setuju`, `<button class="btn sm danger" data-swno="${esc(w.id)}">Tolak</button><button class="btn sm pri" data-swok="${esc(w.id)}">Setujui</button>`]);
  for (const id of pendingStaff()) al.push(["staff", `${esc(nm(id))} mendaftar sebagai staf`, esc(people[id]?.email || ""), `<button class="btn sm danger" data-role="${esc(id)}|remove">Tolak</button><button class="btn sm pri" data-role="${esc(id)}|barista">Setujui</button>`]);
  for (const id of tm) { const s = shiftOf(id, t), v = dayOf(id, t); if (s && s !== "off" && !v) { const late = nowMin - mins(s.start); if (late > (+cfg.tol || 0) && nowMin < mins(s.end)) al.push(["noshow", `${esc(nm(id))} belum absen`, `Shift ${esc(s.name)} mulai ${esc(s.start)} · lewat ${durTxt(late)}`, `<button class="btn sm" data-cell="${esc(id)}|${t}">Tandai</button>`]); } }
  const y = addD(t, -1); for (const id of tm) { const v = dayOf(id, y); if (v?.s === "H" && tIn(v) && !tOut(v)) al.push(["noout", `${esc(nm(id))} lupa absen pulang`, `Kemarin, masuk ${esc(tIn(v))}`, `<button class="btn sm" data-cell="${esc(id)}|${y}">Isi jam</button>`]); }
  const noStart = tm.filter((id) => !hr[id]?.start); if (noStart.length) al.push(["setup", `${noStart.length} barista belum diatur tanggal mulai kerja`, "Jatah cuti baru dihitung setelah tanggal mulai diisi", `<a class="btn sm" href="#htim">Atur</a>`]);
  for (const id of tm) { const s = cuti(id).sisa; if (s < 0) al.push(["minus", `Jatah cuti ${esc(nm(id))} minus ${-s} hari`, "Periksa kuota cuti di tab Tim", `<a class="btn sm" href="#htim">Lihat</a>`]); }
  const noP = [...new Set(wasteOn(ym).map((i) => i.name))].filter((n) => !priceOf(n) && !wCat(n)).length;
  if (noP) al.push(["price", `${noP} item waste belum ada harga`, "Total rugi belum lengkap", `<a class="btn sm" href="#hwaste">Isi harga</a>`]);
  { const w = doneWeek(), n = notaCalc(w); if (n.byDay.length && !hbc.vnota?.[w]?.dl) al.push(["price", n.missing ? `Nota vendor ${dm(w)} – ${dm(addD(w, 6))}: ${n.missing} hari belum diisi` : `Report vendor ${dm(w)} – ${dm(addD(w, 6))} siap`, n.missing ? "Isi total nota vendor supaya report untuk purchasing lengkap" : `Bayar vendor ${today() === payDay(w) ? "hari ini" : short(payDay(w))}: ${rp(n.total)} · kirim ke purchasing`, `<a class="btn sm pri" href="#hbelanja" data-notaw="${w}">${n.missing ? "Isi nota" : "Lihat report"}</a>`]); }
  if (!cfg.loc) al.push(["setup", "Lokasi kafe belum diatur", "Absen GPS belum aktif", `<a class="btn sm" href="#htim">Atur</a>`]);
  const wk = range(monday(t), addD(monday(t), 6)); if (tm.length && !wk.some((d) => tm.some((id) => shiftOf(id, d)))) al.push(["sched", "Jadwal minggu ini masih kosong", "Telat dihitung dari jam masuk default", `<a class="btn sm" href="#hjadwal">Buat jadwal</a>`]);
  $("#hAct").innerHTML = `<h2><span>Perlu tindakan${al.length ? `<span class="cnt">${al.length}</span>` : ""}</span></h2>` + (al.length ? al.map(([k, b, s, a]) => { const [c, ic] = AL_IC[k]; return `<div class="al"><span class="ic" style="--c:${c}">${svg(ic)}</span><div><b>${b}</b><small>${s}</small></div><div class="acts">${a}</div></div>`; }).join("") : `<div class="allgood"><i>${svg("ok", 22)}</i><b style="color:var(--ink)">Semua beres</b>Tidak ada yang perlu kamu putuskan sekarang.</div>`);
  // Di kafe sekarang
  const working = [], done = [], notYet = [], away = [];
  for (const id of tm) { const v = dayOf(id, t), s = shiftOf(id, t); if (v?.s === "H" && tIn(v) && !tOut(v)) working.push(id); else if (v?.s === "H" && tOut(v)) done.push(id); else if (v) away.push(id); else if (s !== "off") notYet.push(id); else away.push(id); }
  const chip = (id, sub) => `<button class="pchip" data-cell="${esc(id)}|${t}">${avatar(id, 1)}${esc(nm(id))}${sub ? ` <small>${sub}</small>` : ""}</button>`;
  $("#hNow").innerHTML = `<h2>Di kafe sekarang <small>${working.length} bekerja</small></h2>` +
    (working.length ? working.map((id) => { const v = dayOf(id, t), m = Math.max(0, nowMin - mins(tIn(v))), lm = lateMin(v, id, t), s = shiftOf(id, t); return `<div class="nowrow" data-cell="${esc(id)}|${t}"><div class="who"><span class="dotl">${avatar(id)}</span><div><b>${esc(nm(id))}</b><small style="display:block;color:var(--mute);font-size:12.5px">Masuk ${esc(tIn(v))}${s && s !== "off" ? " · shift " + esc(s.name) : ""}${lm ? ` · <span style="color:var(--terra)">telat ${lm}m</span>` : ""}</small></div></div><div class="dur">${durTxt(m)}<small>sudah bekerja</small></div></div>`; }).join("") : '<p class="calc">Belum ada yang sedang bekerja.</p>') +
    (notYet.length ? `<div class="grp2"><h3>Belum datang</h3><div class="chipset">${notYet.map((id) => { const s = shiftOf(id, t); return chip(id, s ? s.start : ""); }).join("")}</div></div>` : "") +
    (done.length ? `<div class="grp2"><h3>Sudah pulang</h3><div class="chipset">${done.map((id) => chip(id, durTxt(workMin(dayOf(id, t))))).join("")}</div></div>` : "") +
    (away.length ? `<div class="grp2"><h3>Libur / cuti / izin</h3><div class="chipset">${away.map((id) => { const v = dayOf(id, t); return chip(id, v ? SL[v.s] : "libur"); }).join("")}</div></div>` : "");
  renderHWeek(); renderHPiket(); renderHSo(); renderHCuti(); renderHKas(); renderHCal(); renderHSpecial(); autoSched();
  // Tren 14 hari
  const days = range(addD(t, -13), t), n = Math.max(1, tm.length);
  let cols = "", labs = "";
  for (const d of days) { let on = 0, lt = 0, off = 0; for (const id of tm) { const v = dayOf(id, d); if (v?.s === "H") lateMin(v, id, d) ? lt++ : on++; else if (v) off++; }
    cols += `<div class="tcol ${d === t ? "today" : ""}" title="${short(d)}: ${on} tepat, ${lt} telat, ${off} izin/cuti/libur"><i style="height:${(on / n) * 100}%;background:var(--sea)"></i><i style="height:${(lt / n) * 100}%;background:var(--sun)"></i><i style="height:${(off / n) * 100}%;background:#CFC4B0"></i></div>`;
    const wd = prs(d).getDay(); labs += `<span class="${wd === 0 ? "we" : ""}">${HARI[wd][0]}<br>${+d.slice(8)}</span>`; }
  $("#hTrend").innerHTML = `<h2>Tren kehadiran <small>14 hari terakhir</small></h2><div class="trend">${cols}</div><div class="tlab">${labs}</div><div class="tleg" style="margin-top:10px"><span style="--c:var(--sea)">Tepat waktu</span><span style="--c:var(--sun)">Telat</span><span style="--c:#CFC4B0">Izin / sakit / cuti / libur</span></div>`;
  // Rapor & Barista of the Month
  renderRapor(ym);
}
/* ================= piket ================= */
const PIKET = [
  { id: "so", name: "Stock Opname", ic: "📋" },
  { id: "freezer", name: "Bersihkan Freezer", ic: "🧊" },
  { id: "chiller", name: "Bersihkan Chiller/Showcase", ic: "🥤" },
  { id: "storage", name: "Bersihkan Storage/Property Cafe", ic: "📦" }
];
// piket per minggu (hasil acak) mengalahkan piket tetap
function pkWho(task, d) { const w = cfg.piketW?.[monday(d)]; return (w ? w[task]?.[prs(d).getDay()] : cfg.piket?.[task]?.[prs(d).getDay()]) || ""; }
const pkSrc = (mon) => cfg.piketW?.[mon] ? "week" : "tetap";
const pkDone = (task, d) => piket[d + "_" + task] || null;
const myPiket = (uid, d) => PIKET.filter((p) => pkWho(p.id, d) === uid);
const doneTxt = (x) => `Selesai ${hm(x.t || Date.now())}${x.uid && x.uid !== user?.uid ? " · " + esc(nm(x.uid)) : ""}`;
function pkRow(p, d, canTick) {
  const x = pkDone(p.id, d), w = pkWho(p.id, d);
  return `<div class="pki ${x ? "done" : ""}"><span class="ic">${p.ic}</span><span><b>${esc(p.name)}</b><small>${x ? doneTxt(x) : w ? esc(nm(w)) : "Belum ada petugas"}</small></span>${x ? (canTick && (x.uid === user?.uid || role === "hb") ? `<button class="linkbtn" data-pkundo="${p.id}|${d}">Batal</button>` : '<span class="ok">✓</span>') : canTick ? (p.id === "so" && role === "bar" ? `<button class="btn sm pri" data-goso="1">Isi form</button>` : `<button class="btn sm pri" data-pkdo="${p.id}|${d}">Selesai</button>`) : '<span class="ok" style="color:var(--mute)">Belum</span>'}</div>`;
}
async function pkMark(task, d, undo) {
  const k = d + "_" + task;
  try {
    if (undo) { const old = piket[k]; delete piket[k]; render(); drawPkPop(); try { await api.del("piket/" + k); } catch (e) { piket[k] = old; render(); throw e; } }
    else { piket[k] = { id: k, date: d, ym: ymOf(d), task, uid: user.uid, t: Date.now() }; render(); drawPkPop(); await api.set("piket/" + k, { date: d, ym: ymOf(d), task, uid: user.uid, t: Date.now() }); toast("Piket selesai ✓"); }
  } catch (e) { delete piket[k]; render(); drawPkPop(); fail(e); }
}
document.addEventListener("click", (e) => {
  if (e.target.closest("[data-goso]")) { close(); if (canSo()) location.hash = "#bso"; else toast("Stock opname hanya untuk petugas piket hari ini"); return; }
  const a = e.target.closest("[data-pkdo],[data-pkundo]"); if (!a) return;
  const [t, d] = (a.dataset.pkdo || a.dataset.pkundo).split("|"); pkMark(t, d, !!a.dataset.pkundo);
});
function drawPkPop() { const L = $("#pkPop"); if (L) L.innerHTML = myPiket(user.uid, today()).map((p) => pkRow(p, today(), true)).join(""); }
function openPiketPop() {
  const t = today(), mine = myPiket(user.uid, t); if (!mine.length) return;
  open(`<div class="pkpop" style="display:grid;gap:12px"><div class="pkem">🧹</div><h2 style="text-align:center;margin:0">Jangan lupa piket hari ini</h2><p class="sub" style="text-align:center;margin:-6px 0 0">${longD(t)} · ${mine.length} tugas untukmu</p><div class="pkl" id="pkPop"></div><div class="acts"><button class="btn pri" data-close style="flex:1">Siap!</button></div></div>`, drawPkPop);
}
function renderBPiket() {
  const t = today(), mine = myPiket(user.uid, t), el = $("#bPiket");
  el.hidden = !mine.length; if (!mine.length) return;
  const n = mine.filter((p) => pkDone(p.id, t)).length;
  el.innerHTML = `<h2>Piket hari ini <small>${n}/${mine.length} selesai</small></h2><div class="pkl">${mine.map((p) => pkRow(p, t, true)).join("")}</div>`;
}
function renderHPiket() {
  const t = today(), n = PIKET.filter((p) => pkDone(p.id, t)).length;
  $("#hPiket").innerHTML = `<h2>Piket hari ini <small>${n}/${PIKET.length} selesai · <a href="#hjadwal" class="linkbtn" style="padding:0">Atur</a></small></h2><div class="pkl">${PIKET.map((p) => pkRow(p, t, false)).join("")}</div>`;
}
function renderPkTable() {
  const days = [1, 2, 3, 4, 5, 6, 0], t = today(), mon = jWeek, wk = pkSrc(mon) === "week", src = wk ? cfg.piketW[mon] : cfg.piket || {};
  const dOf = (g) => addD(mon, g === 0 ? 6 : g - 1);
  $("#pkInfo").innerHTML = wk ? `Piket khusus ${wkTitle(mon)} (hasil acak). <button class="linkbtn" id="pkBack" style="padding:0">Kembali ke piket tetap</button>` : "Piket tetap: berulang tiap minggu sesuai hari. Tekan Acak piket untuk membagi rata minggu ini sesuai jadwal.";
  let g = "<div></div>" + days.map((d) => `<div class="hd ${dOf(d) === t ? "now" : ""}">${HARI[d].slice(0, 3)}</div>`).join("");
  for (const p of PIKET) {
    g += `<div class="nm" title="${esc(p.name)}"><span>${p.ic}</span><span>${esc(p.name)}</span></div>`;
    g += days.map((d) => { const w = src?.[p.id]?.[d] || ""; return w && (people[w] || (isInv(w) && inv[w.slice(4)])) ? `<button class="wkc s" style="--c:var(--sea)" data-pkset="${p.id}|${d}" aria-label="${esc(p.name)} ${HARI[d]}: ${esc(nm(w))}">${avatar(w, 1)}</button>` : `<button class="wkc" data-pkset="${p.id}|${d}" aria-label="${esc(p.name)} ${HARI[d]}: kosong">+</button>`; }).join("");
  }
  $("#pkTable").innerHTML = g;
}
document.addEventListener("click", (e) => {
  if (e.target.id === "pkBack") { const w = { ...(cfg.piketW || {}) }; delete w[jWeek]; cfg.piketW = w; saveCfg(); toast("Kembali ke piket tetap"); }
  if (e.target.id === "pkAcak") openPkAcak();
});
/* ---------- acak piket adil ---------- */
// Tiap tugas dikerjakan di hari yang dipilih. Petugasnya hanya barista yang masuk hari itu (tidak libur),
// dibagi rata jumlahnya per orang, dan sebisa mungkin satu orang maksimal satu piket per hari.
const PK_DAYS0 = { so: [1], freezer: [2], chiller: [3, 6], storage: [4, 0] };
function pkDays(task) { const c = cfg.piketDays?.[task]; if (Array.isArray(c) && c.length) return c; const t = Object.keys(cfg.piket?.[task] || {}).map(Number); return t.length ? t : PK_DAYS0[task]; }
function genPiket(mon, ids) {
  const rnd = (arr) => { const x = [...arr]; for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };
  const cnt = {}, perDay = {}; for (const id of ids) cnt[id] = 0;
  const slots = rnd(PIKET.flatMap((p) => pkDays(p.id).map((g) => ({ task: p.id, g, d: addD(mon, g === 0 ? 6 : g - 1) }))));
  // hari yang sedikit orang masuknya diisi duluan
  const workers = (d) => ids.filter((id) => { const s = shiftOf(id, d); return s && s !== "off" && !(isInv(id) ? false : dayOf(id, d) && dayOf(id, d).s !== "H"); });
  slots.sort((a, b) => workers(a.d).length - workers(b.d).length);
  const out = {}, miss = [];
  for (const s of slots) {
    let cand = workers(s.d); if (!cand.length) cand = ids.filter((id) => shiftOf(id, s.d) !== "off");
    if (!cand.length) { miss.push(s); continue; }
    const pick = rnd(cand).sort((x, y) => ((perDay[s.d] || []).includes(x) - (perDay[s.d] || []).includes(y)) || cnt[x] - cnt[y])[0];
    (out[s.task] = out[s.task] || {})[s.g] = pick; cnt[pick]++; (perDay[s.d] = perDay[s.d] || []).push(pick);
  }
  return { out, cnt, miss };
}
function applyPiket(mon, out) {
  const w = { ...(cfg.piketW || {}), [mon]: out };
  for (const k of Object.keys(w)) if (k < addD(monday(today()), -28)) delete w[k];
  cfg.piketW = w; saveCfg();
}
function openPkAcak() {
  const mon = jWeek, all = schedTeam(), ids0 = acakPick(all);
  const days = [1, 2, 3, 4, 5, 6, 0], sel = Object.fromEntries(PIKET.map((p) => [p.id, new Set(pkDays(p.id))]));
  const empty = !range(mon, addD(mon, 6)).some((d) => all.some((id) => sched[ymOf(d)]?.d?.[d]?.[id]));
  open(`<h2>🎲 Acak piket adil</h2><p class="sub" style="margin-top:-8px">${wkTitle(mon)}</p>
  <div class="rules"><div><b>Adil</b><span>jumlah piket dibagi rata per orang, hanya untuk yang masuk hari itu (tidak libur), maksimal 1 piket per hari kalau bisa</span></div></div>
  ${empty ? '<p class="calc" style="color:var(--A)">Jadwal minggu ini masih kosong, acak jadwal dulu supaya piket tidak jatuh di hari libur.</p>' : ""}
  <div style="display:grid;gap:10px">${PIKET.map((p) => `<div><b style="font-size:13.5px">${p.ic} ${esc(p.name)}</b><div class="pkdays" data-t="${p.id}">${days.map((g) => `<button type="button" class="${sel[p.id].has(g) ? "on" : ""}" data-g="${g}">${HARI[g].slice(0, 3)}</button>`).join("")}</div></div>`).join("")}</div>
  <div class="acts"><button class="btn" data-close>Batal</button><button class="btn pri" id="pkGo">Acak piket</button></div>`, () => {
    pane.querySelectorAll(".pkdays").forEach((row) => { row.onclick = (e) => { const b = e.target.closest("[data-g]"); if (!b) return; const s = sel[row.dataset.t], g = +b.dataset.g; s.has(g) ? s.delete(g) : s.add(g); b.classList.toggle("on", s.has(g)); }; });
    $("#pkGo").onclick = () => {
      cfg.piketDays = Object.fromEntries(PIKET.map((p) => [p.id, [...sel[p.id]]]));
      const r = genPiket(mon, ids0); applyPiket(mon, r.out);
      open(`<h2>Piket teracak ✓</h2><p class="sub" style="margin-top:-8px">Jumlah piket per orang ${wkTitle(mon)}</p><div class="cug" style="grid-template-columns:minmax(0,1fr) 70px"><span></span><span>Piket</span>${ids0.map((id) => `<div class="cur"><span class="who">${avatar(id, 1)}<b>${esc(nm(id).split(" ")[0])}</b></span><span>${r.cnt[id]}</span></div>`).join("")}</div>${r.miss.length ? `<p class="calc" style="color:var(--A)">${r.miss.length} piket tidak terisi karena semua libur di hari itu.</p>` : ""}<div class="acts"><button class="btn" id="pkAgain">Acak ulang</button><button class="btn pri" data-close>Selesai</button></div>`, () => { $("#pkAgain").onclick = () => openPkAcak(); });
    };
  });
}
$("#pkTable").addEventListener("click", (e) => {
  const b = e.target.closest("[data-pkset]"); if (!b) return;
  const [task, d] = b.dataset.pkset.split("|"), p = PIKET.find((x) => x.id === task), wk = pkSrc(jWeek) === "week";
  const base = wk ? cfg.piketW[jWeek] : cfg.piket || {}, cur = base?.[task]?.[d] || "";
  const put = (v) => {
    const o = structuredClone(base || {}); o[task] = o[task] || {}; if (v) o[task][d] = v; else delete o[task][d];
    if (wk) cfg.piketW = { ...(cfg.piketW || {}), [jWeek]: o }; else cfg.piket = o;
    close(); saveCfg(); toast("Piket tersimpan");
  };
  open(`<h2>${p.ic} ${esc(p.name)}</h2><p class="sub" style="margin-top:-8px">${wk ? `${HARI[+d]}, ${nice(addD(jWeek, +d === 0 ? 6 : +d - 1))}` : `Setiap hari ${HARI[+d]}`}</p><div class="shpick">${schedTeam().map((id) => `<button class="${cur === id ? "on" : ""}" data-v="${esc(id)}"><span style="--c:var(--sea)">${esc(nm(id))}</span></button>`).join("")}${cur ? '<button data-v=""><span style="--c:transparent">Kosongkan</span></button>' : ""}</div><div class="acts"><button class="btn" data-close>Tutup</button></div>`, () => {
    for (const x of document.querySelectorAll(".shpick [data-v]")) x.onclick = () => put(x.dataset.v);
  });
});
/* ================= stock opname ================= */
const soKey = () => "tepi-so-" + (user?.uid || "");
let soD = null;
const soLoad = () => { if (soD) return; try { soD = JSON.parse(localStorage.getItem(soKey()) || "null"); } catch {} if (!soD || typeof soD !== "object") soD = { kind: "w", v: {} }; soD.v = soD.v || {}; };
const soSave = () => { try { localStorage.setItem(soKey(), JSON.stringify(soD)); } catch {} };
const soList = (k) => SO_ITEMS.filter((i) => i[k]);
const soVal = (s) => { const x = String(s ?? "").trim().replace(",", "."); return x === "" || isNaN(+x) ? null : +x; };
const isLow = (it, q) => { const mn = soNum(it.min, it.unit); return q != null && mn != null && q < mn; };
const soNumTxt = (n) => String(Math.round(n * 100) / 100).replace(".", ",");
let soOpen = new Set();
function renderBSo() {
  soLoad();
  const list = soList(soD.kind), q = $("#soQ").value.trim().toLowerCase();
  $("#soKind").querySelectorAll("[data-k]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.k === soD.kind)));
  const filled = list.filter((i) => soVal(soD.v[i.id]) != null).length;
  $("#soSub").textContent = `${longD(today())} · ${soD.kind === "w" ? "Mingguan" : "Bulanan"} · ${filled}/${list.length} terisi`;
  $("#soBar").style.width = (list.length ? (filled / list.length) * 100 : 0) + "%";
  $("#soSend").textContent = filled ? `Kirim stock opname (${filled})` : "Kirim stock opname";
  const L = $("#soList");
  if (!editing(L)) {
    const cats = [...new Set(list.map((i) => i.cat))];
    L.innerHTML = cats.map((c) => {
      const its = list.filter((i) => i.cat === c && (!q || i.name.toLowerCase().includes(q))); if (!its.length) return "";
      const n = list.filter((i) => i.cat === c && soVal(soD.v[i.id]) != null).length, tot = list.filter((i) => i.cat === c).length;
      return `<details class="socat" data-cat="${esc(c)}" ${q || soOpen.has(c) ? "open" : ""}><summary>${esc(c)}<small class="${n === tot ? "full" : ""}">${n}/${tot}</small></summary>${its.map((i) => { const v = soD.v[i.id] ?? "", low = isLow(i, soVal(v)); return `<div class="sorow ${low ? "low" : ""}"><span><b>${esc(i.name)}</b><small>${i.min || i.max ? `min ${esc(i.min || "-")} · max ${esc(i.max || "-")}` : "jumlah fisik"}${low ? " · di bawah min" : ""}</small></span><span class="qin"><input data-so="${i.id}" inputmode="decimal" value="${esc(v)}" placeholder="0" aria-label="${esc(i.name)} (${esc(i.unit)})"><span>${esc(i.unit)}</span></span></div>`; }).join("")}</details>`;
    }).join("") || '<p class="calc">Barang tidak ditemukan.</p>';
  }
  const mine = Object.values(soM).filter((s) => s.uid === user.uid).sort((a, b) => (b.t || 0) - (a.t || 0)).slice(0, 8);
  $("#soHist").innerHTML = mine.length ? mine.map((s) => `<li class="it"><div style="grid-column:1/-1"><b>${longD(s.date)} · ${s.kind === "m" ? "Bulanan" : "Mingguan"}</b><small style="display:block">${Object.keys(s.items).length} barang · ${soLowOf(s).length} di bawah min</small></div></li>`).join("") : '<li class="calc" style="padding:14px">Belum ada stock opname.</li>';
}
const soItemsOf = (s) => SO_ITEMS.filter((i) => s.items[i.name] != null || (s.kind === "m" ? i.m : i.w));
const soLowOf = (s) => SO_ITEMS.filter((i) => s.items[i.name] != null && isLow(i, +s.items[i.name]));
$("#soList").addEventListener("toggle", (e) => { const d = e.target.closest?.("details[data-cat]"); if (d) d.open ? soOpen.add(d.dataset.cat) : soOpen.delete(d.dataset.cat); }, true);
$("#soList").addEventListener("input", (e) => {
  const id = e.target.dataset.so; if (!id) return;
  const v = e.target.value.replace(/[^\d.,]/g, ""); if (v !== e.target.value) e.target.value = v;
  if (v === "") delete soD.v[id]; else soD.v[id] = v; soSave();
  const it = SO_ITEMS.find((i) => i.id === id), row = e.target.closest(".sorow"), low = isLow(it, soVal(v));
  row.classList.toggle("low", low);
  const list = soList(soD.kind), filled = list.filter((i) => soVal(soD.v[i.id]) != null).length;
  $("#soBar").style.width = (filled / list.length) * 100 + "%";
  $("#soSend").textContent = filled ? `Kirim stock opname (${filled})` : "Kirim stock opname";
});
$("#soList").addEventListener("change", () => render());
$("#soQ").addEventListener("input", () => render());
$("#soKind").addEventListener("click", (e) => { const b = e.target.closest("[data-k]"); if (!b) return; soD.kind = b.dataset.k; soSave(); render(); });
$("#soSend").onclick = () => {
  soLoad();
  const list = soList(soD.kind), items = {};
  for (const i of list) { const v = soVal(soD.v[i.id]); if (v != null) items[i.name] = v; }
  const n = Object.keys(items).length, miss = list.length - n;
  if (!n) { toast("Isi minimal 1 barang"); return; }
  const go = async () => {
    const b = $("#soSend"); b.disabled = true; b.textContent = "Mengirim…";
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6), rec = { date: today(), ym: ymOf(today()), uid: user.uid, kind: soD.kind, items, note: $("#soNote").value.trim(), t: Date.now() };
    try {
      await api.set("so/" + id, rec);
      soM[id] = { id, ...rec };
      if (!pkDone("so", today())) api.set("piket/" + today() + "_so", { date: today(), ym: ymOf(today()), task: "so", uid: user.uid, t: Date.now() }).then(() => { piket[today() + "_so"] = { id: today() + "_so", date: today(), task: "so", uid: user.uid, t: Date.now() }; render(); }).catch(() => {});
      const low = soLowOf(soM[id]);
      soD = { kind: soD.kind, v: {} }; soSave(); $("#soNote").value = "";
      // barang menipis langsung masuk list belanja besok (bahan baku vendor otomatis ke grup)
      let buy = null;
      if (low.length && cfg.soToBuy !== false) {
        const it = low.map((i) => { const m = String(i.moq || "").replace(",", ".").match(/^([\d.]+)\s*([a-z]*)/i); if (m && +m[1] > 0) return { name: i.name, qty: +m[1], unit: m[2] || i.unit, note: "" }; const mx = soNum(i.max, i.unit); return { name: i.name, qty: mx != null ? Math.max(0, Math.round((mx - items[i.name]) * 100) / 100) : 0, unit: i.unit, note: "isi sampai max" }; });
        buy = await api.fn("shop_submit", { items: it, note: "Otomatis dari stock opname " + short(today()), date: addD(today(), 1) }).catch((e) => ({ err: e.message }));
      }
      open(`<div style="display:grid;gap:12px"><div class="pkem" style="font-size:40px;text-align:center">✅</div><h2 style="text-align:center;margin:0">Stock opname terkirim</h2><p class="sub" style="text-align:center;margin:-6px 0 0">${n} barang tercatat${miss ? ` · ${miss} dilewati` : ""}. Piket Stock Opname otomatis selesai.</p>${buy ? `<p class="calc" style="text-align:center;margin:0;color:${buy.err ? "var(--A)" : "var(--H)"}">${buy.err ? "Gagal masuk list belanja: " + esc(buy.err) : `🛒 ${low.length} barang menipis masuk list belanja ${short(buy.date || addD(today(), 1))}${buy.nVendor ? ` · ${buy.nVendor} bahan baku terkirim ke grup vendor` : ""}`}</p>` : ""}${low.length ? `<p style="margin:4px 0 0;font-weight:800;color:var(--A)">${low.length} barang di bawah min stock</p><table class="sotab"><tbody>${low.map((i) => `<tr class="low"><td>${esc(i.name)}</td><td class="n">${soNumTxt(items[i.name])} ${esc(i.unit)}</td><td class="n" style="color:var(--mute)">min ${esc(i.min)}</td></tr>`).join("")}</tbody></table>` : '<p class="calc" style="text-align:center">Semua stok di atas batas minimum 👍</p>'}<div class="acts"><button class="btn pri" data-close style="flex:1">Oke</button></div></div>`);
      render();
    } catch (e) { fail(e); }
    b.disabled = false; render();
  };
  if (miss) open(`<h2>${miss} barang belum diisi</h2><p class="sub" style="margin-top:-6px">Barang yang kosong tidak ikut tercatat. Kirim sekarang?</p><div class="acts"><button class="btn" data-close>Lanjut isi</button><button class="btn pri" id="soGo">Kirim</button></div>`, () => { $("#soGo").onclick = () => { close(); go(); }; });
  else go();
};
function soCsv(s) {
  const qq = (v) => (/[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v));
  const rows = [["Tanggal", "PIC", "Jenis", "Kategori", "Nama Barang", "Unit", "Min. Stock", "Max. Stock", "Stock", "MOQ", "Status"].join(",")];
  for (const i of soItemsOf(s)) { const v = s.items[i.name]; rows.push([s.date, nm(s.uid), s.kind === "m" ? "Bulanan" : "Mingguan", i.cat, i.name, i.unit, i.min, i.max, v ?? "", i.moq, v == null ? "tidak diisi" : isLow(i, +v) ? "di bawah min" : ""].map(qq).join(",")); }
  return rows.join("\n");
}
function openSo(id) {
  const all = Object.values(soM).sort((a, b) => (b.t || 0) - (a.t || 0)), s = soM[id] || all[0]; if (!s) return;
  const its = soItemsOf(s), low = soLowOf(s), cats = [...new Set(its.map((i) => i.cat))];
  open(`<h2>Stock opname</h2><p class="sub" style="margin-top:-8px">${longD(s.date)} · ${s.kind === "m" ? "Bulanan" : "Mingguan"} · ${esc(nm(s.uid))}</p>
  ${all.length > 1 ? `<label>Riwayat<select id="soPick">${all.slice(0, 30).map((x) => `<option value="${esc(x.id)}" ${x.id === s.id ? "selected" : ""}>${short(x.date)} · ${x.kind === "m" ? "Bulanan" : "Mingguan"} · ${esc(nm(x.uid))}</option>`).join("")}</select></label>` : ""}
  ${s.note ? `<p class="calc">Catatan: ${esc(s.note)}</p>` : ""}
  <p style="margin:0;font-weight:800;color:${low.length ? "var(--A)" : "var(--H)"}">${low.length ? `${low.length} barang di bawah min stock` : "Semua stok di atas minimum"}</p>
  <div style="max-height:52vh;overflow:auto;border:1px solid var(--line);border-radius:14px"><table class="sotab"><tbody>${(low.length ? `<tr><th class="c" colspan="3">Perlu dibeli (MOQ)</th></tr>` + low.map((i) => `<tr class="low"><td>${esc(i.name)}</td><td class="n">${soNumTxt(+s.items[i.name])} ${esc(i.unit)}</td><td class="n">${esc(i.moq || "-")}</td></tr>`).join("") : "") + cats.map((c) => `<tr><th class="c" colspan="3">${esc(c)}</th></tr>` + its.filter((i) => i.cat === c).map((i) => { const v = s.items[i.name]; return `<tr class="${v != null && isLow(i, +v) ? "low" : ""}"><td>${esc(i.name)}</td><td class="n">${v == null ? '<span style="color:var(--mute)">–</span>' : soNumTxt(+v) + " " + esc(i.unit)}</td><td class="n" style="color:var(--mute);font-weight:600">${esc(i.min || "")}</td></tr>`; }).join("")).join("")}</tbody></table></div>
  <div class="acts"><button class="btn" id="soCsv">Unduh CSV</button><button class="btn pri" data-close>Tutup</button></div>`, () => {
    $("#soPick")?.addEventListener("change", (e) => openSo(e.target.value));
    $("#soCsv").onclick = () => { const blob = new Blob(["\ufeff" + soCsv(s)], { type: "text/csv" }), u = URL.createObjectURL(blob), a = document.createElement("a"); a.href = u; a.download = `stock-opname-${s.date}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(u), 2000); };
  });
}
function renderHSo() {
  const all = Object.values(soM).sort((a, b) => (b.t || 0) - (a.t || 0)), s = all[0];
  if (!s) { const w = pkWho("so", today()); $("#hSo").innerHTML = `<h2>Hasil stock opname</h2><div class="pki"><span class="ic">📋</span><span><b>Belum ada hasil</b><small>${w && people[w] ? `Petugas hari ini: ${esc(nm(w))}` : 'Atur petugas di <a href="#hjadwal" class="linkbtn" style="padding:0">Jadwal → Piket</a>'}</small></span></div>`; return; }
  const low = soLowOf(s);
  $("#hSo").innerHTML = `<h2>Hasil stock opname <small>${short(s.date)} · ${esc(nm(s.uid))}</small></h2>
  <div class="pki ${low.length ? "" : "done"}" style="cursor:pointer" data-sopen="${esc(s.id)}"><span class="ic">📋</span><span><b>${s.kind === "m" ? "Bulanan" : "Mingguan"} · ${Object.keys(s.items).length} barang</b><small>${low.length ? `<span style="color:var(--A)">${low.length} di bawah min stock</span>` : "Semua di atas minimum"}</small></span><span class="ok" style="color:var(--sea-deep)">Lihat ›</span></div>
  ${low.length ? `<div class="chipset" style="margin-top:4px">${low.slice(0, 8).map((i) => `<span class="pchip" style="cursor:default">${esc(i.name)} <small>${soNumTxt(+s.items[i.name])} ${esc(i.unit)}</small></span>`).join("")}${low.length > 8 ? `<span class="calc">+${low.length - 8} lagi</span>` : ""}</div>` : ""}`;
}
$("#hCuti").addEventListener("click", (e) => { const r = e.target.closest("[data-cuti]"); if (r) openCutiEdit(r.dataset.cuti); });
$("#hSo").addEventListener("click", (e) => { const b = e.target.closest("[data-sopen]"); if (b) openSo(b.dataset.sopen); });
function renderHCuti() {
  const ids = team();
  if (!ids.length) { $("#hCuti").hidden = true; return; }
  $("#hCuti").hidden = false;
  $("#hCuti").innerHTML = `<h2>Kuota cuti <small>ketuk untuk isi cuti terpakai</small></h2><div class="cug"><span></span><span>Kuota</span><span>Terpakai</span><span>Sisa</span>${ids.map((id) => { const c = cuti(id); return `<button class="cur" data-cuti="${esc(id)}"><span class="who">${avatar(id, 1)}<span><b>${esc(nm(id).split(" ").slice(0, 2).join(" "))}</b>${hr[id]?.start ? "" : '<small class="need">atur tanggal mulai</small>'}</span></span><span>${c.quota}</span><span>${c.used}${c.used0 ? `<small>${c.used0} sblm app</small>` : ""}</span><span><b style="color:${c.sisa < 0 ? "var(--A)" : "var(--sea-deep)"}">${c.sisa}</b></span></button>`; }).join("")}</div>`;
}
function openCutiEdit(id) {
  const h = hr[id] || {}, c = cuti(id);
  open(`<div class="hrhead">${avatar(id)}<div><h2 style="margin:0">${esc(nm(id))}</h2><p class="sub" style="margin:0">Kuota ${c.quota} · terpakai ${c.used} · sisa ${c.sisa} hari</p></div></div>
  <label>Mulai kerja<input type="date" id="cuS" value="${startOf(id)}"></label>
  <label>Cuti terpakai sebelum aplikasi (hari)<div class="qstp" style="grid-template-columns:44px 1fr 44px"><button type="button" data-vm="1" style="width:44px;height:44px">−</button><input id="cuU" inputmode="numeric" value="${+h.used0 || 0}" style="height:44px"><button type="button" data-vp="1" style="width:44px;height:44px">+</button></div></label>
  <p class="calc" id="cuCalc"></p>
  <div class="acts"><button class="btn" data-close>Batal</button><button class="btn pri" id="cuOk">Simpan</button></div>`, () => {
    const calc = () => { const u = Math.max(0, Math.round(+$("#cuU").value || 0)), s = $("#cuS").value || today(), e = s <= today() ? months(s, today()) : 0, q = (+h.saldo || 0) + e; $("#cuCalc").textContent = `Kuota ${q} hari (${e} bulan kerja${+h.saldo ? ` + ${+h.saldo} kuota awal` : ""}) − terpakai ${u + c.usedApp} (${u} sebelum aplikasi + ${c.usedApp} di aplikasi) = sisa ${q - u - c.usedApp} hari.`; };
    calc();
    $("#cuS").oninput = calc; $("#cuU").oninput = calc;
    pane.querySelector("[data-vm]").onclick = () => { $("#cuU").value = Math.max(0, (+$("#cuU").value || 0) - 1); calc(); };
    pane.querySelector("[data-vp]").onclick = () => { $("#cuU").value = (+$("#cuU").value || 0) + 1; calc(); };
    $("#cuOk").onclick = () => { const d = { ...h, start: $("#cuS").value || today(), saldo: +h.saldo || 0, birth: h.birth || null, used0: Math.min(365, Math.max(0, Math.round(+$("#cuU").value || 0))), active: true }; hr[id] = d; render(); api.set("hr/" + id, d).then(() => toast("Cuti tersimpan"), fail); close(); };
  });
}
// daftar jadwal per hari (dipakai head bar & barista)
function shiftPS() { const sh = cfg.shifts || []; return [sh.find((s) => /pagi/i.test(s.name)) || sh[0], sh.find((s) => /sore/i.test(s.name)) || sh[1]]; }
function weekRows(d, tm) {
  const [P, S] = shiftPS(), by = { p: [], s: [], o: [], n: [] };
  for (const id of tm) { const x = shiftOf(id, d); if (x === "off") by.o.push(id); else if (x && P && x.id === P.id) by.p.push(id); else if (x) by.s.push(id); else by.n.push(id); }
  return { by, ps: P ? shiftAt(P, d) : null, ss: S ? shiftAt(S, d) : null };
}
function weekHtml(mon, tm, edit, dayEdit) {
  const t = today(), ds = range(mon, addD(mon, 6)), me = role === "bar" ? user?.uid : null;
  const chip = (id, d, cls) => { const v = edit ? dayOf(id, d) : null, dot = v ? `<i class="st" style="--sc:var(--${v.s === "H" && lateMin(v, id, d) ? "sun" : v.s === "H" ? "H" : "I"})"></i>` : ""; const lab = esc(nm(id).split(" ")[0]) + (id === me ? " (kamu)" : ""); return edit ? `<button class="dchip ${cls}" data-wk="${esc(id)}|${d}">${lab}${dot}</button>` : `<span class="dchip ${cls} ${id === me ? "me" : ""}">${lab}</span>`; };
  const row = (d) => {
    const dd = prs(d), now = d === t, hol = liburOf(d), hb = hol ? `<div class="hol ${hol[0] === "C" ? "cb" : ""}">🇮🇩 ${esc(hol[1])}</div>` : "";
    if (isOff(d)) return `<div class="drow cl"><div class="dday"><span>${HARI[dd.getDay()].slice(0, 3)}</span><b>${dd.getDate()}</b></div><div class="dbody"><span class="calc">Kafe tutup</span></div></div>`;
    const { by, ps, ss } = weekRows(d, tm), mine = me && [...by.p, ...by.s].includes(me);
    return `<div class="drow ${now ? "now" : ""} ${mine ? "mine" : ""}"><div class="dday"><span>${HARI[dd.getDay()].slice(0, 3)}</span><b>${dd.getDate()}</b>${now ? "<em>hari ini</em>" : ""}${dayEdit ? `<button class="dedit" data-dayedit="${d}">Ubah</button>` : ""}</div><div class="dbody">${hb}
      <div class="dl pg"><span class="lab">Pagi<small>${ps ? esc(ps.start) : ""}</small></span><span class="names">${by.p.map((id) => chip(id, d, "p")).join("") || '<span class="empty">belum ada</span>'}</span></div>
      <div class="dl sr"><span class="lab">Sore<small>${ss ? esc(ss.start) : ""}</small></span><span class="names">${by.s.map((id) => chip(id, d, "s")).join("") || '<span class="empty">belum ada</span>'}</span></div>
      ${by.o.length || (edit && by.n.length) ? `<div class="dl lb"><span class="lab">${by.o.length ? "Libur" : "Belum"}</span><span class="names">${by.o.map((id) => chip(id, d, "o")).join("")}${edit && by.n.length ? `${by.o.length ? '<span class="sep">belum diatur:</span>' : ""}${by.n.map((id) => chip(id, d, "n")).join("")}` : ""}</span></div>` : ""}
    </div></div>`;
  };
  const wd = ds.filter((d) => !WEEKEND.includes(prs(d).getDay())), we = ds.filter((d) => WEEKEND.includes(prs(d).getDay()));
  return `<div class="dgrp"><div class="dgh">Senin–Kamis <small>1 orang pagi, sisanya sore</small></div>${wd.map(row).join("")}</div><div class="dgrp"><div class="dgh">Jumat–Minggu <small>pagi & sore berdua-berdua</small></div>${we.map(row).join("")}</div>`;
}
const wkTitle = (mon) => { const d0 = prs(mon), d6 = prs(addD(mon, 6)); return `${d0.getDate()}${d0.getMonth() !== d6.getMonth() ? " " + BLN[d0.getMonth()].slice(0, 3) : ""} – ${d6.getDate()} ${BLN[d6.getMonth()].slice(0, 3)} ${d6.getFullYear()}`; };
const SHARE_IC = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg>';
function weekHead(mon, isNow, pre) { return `<div class="wkh"><div class="wkt"><h2>Jadwal mingguan</h2><small>${wkTitle(mon)}${isNow ? " · minggu ini" : ""}</small></div><div class="wkn">${isNow ? "" : `<button class="btn sm" id="${pre}Now">Minggu ini</button>`}<button class="nav" id="${pre}Prev" aria-label="Minggu sebelumnya">‹</button><button class="nav" id="${pre}Next" aria-label="Minggu berikutnya">›</button></div></div>`; }
function renderHWeek() {
  const tm = schedTeam();
  $("#hWeek").innerHTML = weekHead(dWeek, dWeek === monday(today()), "wk") +
    (tm.length ? weekHtml(dWeek, tm, true) + `<div class="wkf"><button class="btn sm" data-wkshare="${dWeek}">${SHARE_IC} Bagikan gambar</button><a class="btn sm" href="#hjadwal" id="wkEdit">Atur & acak</a></div>` : '<p class="calc">Belum ada barista.</p>');
}
/* ===== hero absen barista (gaya aplikasi absensi) ===== */
const BXI = {
  hand: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V11"/><path d="M12 10.5V9a1.5 1.5 0 0 1 3 0v2"/><path d="M15 11a1.5 1.5 0 0 1 3 0v3.5A6.5 6.5 0 0 1 11.5 21h-.6a6 6 0 0 1-4.6-2.2L3.6 15.5a1.6 1.6 0 0 1 2.3-2.2L9 15.5"/><path d="M6.5 4.5a4 4 0 0 1 8 0" opacity=".55"/></svg>',
  cin: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  cout: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 1 1-3-6.2"/><path d="M14 9h6V3"/><path d="M12 8v4l2.5 1.5"/></svg>',
  hrs: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m8.5 12 2.5 2.5 4.5-5"/></svg>',
  days: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>',
  pin: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-6-5.6-6-11a6 6 0 0 1 12 0c0 5.4-6 11-6 11z"/><circle cx="12" cy="10" r="2.2"/></svg>'
};
const RING = 2 * Math.PI * 92;
function workSpan(id, t, v) {
  if (!tIn(v)) return null;
  const sh = shiftOf(id, t), a = mins(tIn(v)), end = tOut(v) ? mins(tOut(v)) : new Date().getHours() * 60 + new Date().getMinutes();
  let el = end - a; if (el < 0) el += 1440;
  let dur = 480; if (sh && sh !== "off" && sh.start && sh.end) { dur = mins(sh.end) - mins(sh.start); if (dur <= 0) dur += 1440; }
  return { el, dur, p: Math.min(1, el / dur) };
}
const hmm = (m) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
function bxHero(id, t, v, sh, h) {
  const bd = hr[id]?.birth && hr[id].birth.slice(5) === t.slice(5);
  const hi = bd ? `🎂 Selamat ulang tahun, ${esc(nm(id).split(" ")[0])}!` : (h < 11 ? "Selamat pagi" : h < 15 ? "Selamat siang" : h < 18 ? "Selamat sore" : "Selamat malam") + ", " + esc(nm(id).split(" ")[0]) + (liburOf(t) ? ` · ${esc(liburOf(t)[1])}` : "");
  const d = new Date(), tm = hm(Date.now());
  let mid = "";
  const shName = sh === "off" ? "Libur" : sh ? "Shift " + esc(sh.name) : "Absen masuk", shTime = sh && sh !== "off" ? `${esc(sh.start)} – ${esc(sh.end)}` : "";
  if (v && v.s !== "H") mid = `<div class="bx-ring"><svg viewBox="0 0 200 200"><circle class="tr" cx="100" cy="100" r="92"/></svg><div class="in"><b style="font-size:28px;font-weight:600">${SL[v.s]}</b><span>${esc(v.n || "dicatat head bar")}</span></div></div>`;
  else if (!tIn(v) && sh === "off") mid = `<div class="bx-ring"><svg viewBox="0 0 200 200"><circle class="tr" cx="100" cy="100" r="92"/></svg><div class="in"><b style="font-size:28px;font-weight:600">Libur</b><span>Selamat istirahat 🌴</span></div></div><p class="bx-note">Tidak perlu absen hari ini.<br>Kalau ternyata masuk, minta head bar ubah jadwalmu.</p>`;
  else if (!tIn(v)) mid = `<button class="bx-btn pulse" id="pIn" aria-label="Absen masuk">${BXI.hand}<b>${shName}</b>${shTime ? `<small>${shTime}</small>` : ""}</button>`;
  else {
    const w = workSpan(id, t, v), lm = lateMin(v, id, t), done = !!tOut(v);
    mid = `<div class="bx-ring"><svg viewBox="0 0 200 200"><defs><linearGradient id="bxg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#B4D4D6"/><stop offset="1" stop-color="#3F6E72"/></linearGradient></defs><circle class="tr" cx="100" cy="100" r="92"/><circle class="pr" id="bxPr" cx="100" cy="100" r="92" stroke-dasharray="${RING}" stroke-dashoffset="${RING * (1 - w.p)}"/></svg><div class="in"><b id="bxEl">${hmm(w.el)}</b><span>${done ? "Total kerja" : "Waktu kerja"}</span></div></div>
    <p class="bx-note ${lm ? "late" : ""}">${done ? "Shift selesai, terima kasih! 🙌" : lm ? `Telat ${lm} menit dari ${esc(startTime(id, t))}` : "Tepat waktu. Semangat! ☕"}</p>
    ${done ? otPrompt(id, t) : '<button class="bx-end" id="pOut">AKHIRI SHIFT</button>'}`;
  }
  const w = workSpan(id, t, v);
  return `<div class="bx-hi">${hi}</div><div class="bx-time"><span id="tick">${tm}</span><small>WIB</small></div><div class="bx-date">${HARI[d.getDay()]}, ${d.getDate()} ${BLN[d.getMonth()].slice(0, 3)} ${d.getFullYear()}</div>
  ${mid}
  <div class="bx-loc" id="bxLoc">${BXI.pin}<span>${cfg.geoOn && cfg.loc ? "Lokasi dicek saat absen" : sh === "off" ? "Hari ini kamu libur" : shTime ? `Jadwal ${shName.toLowerCase()} ${shTime}` : "Belum ada jadwal hari ini"}</span></div>
  <div class="bx-stats"><div><i>${BXI.cin}</i><b>${tIn(v) ? esc(tIn(v)) : "--:--"}</b><span>Masuk</span></div><div><i>${BXI.cout}</i><b>${tOut(v) ? esc(tOut(v)) : "--:--"}</b><span>Pulang</span></div><div><i>${BXI.hrs}</i><b id="bxHrs">${w ? hmm(w.el) : "--:--"}</b><span>Jam kerja</span></div><div><i>${BXI.days}</i><b>${payStats(id, curPayYm()).H}<small>hari</small></b><span>Hari kerja</span></div></div>`;
}
function bxTick() {
  if (role !== "bar" || !user) return;
  const v = dayOf(user.uid, today()), w = workSpan(user.uid, today(), v); if (!w || tOut(v)) return;
  const el = $("#bxEl"), pr = $("#bxPr"), hr = $("#bxHrs");
  if (el) el.textContent = hmm(w.el); if (hr) hr.textContent = hmm(w.el); if (pr) pr.setAttribute("stroke-dashoffset", RING * (1 - w.p));
}
setInterval(bxTick, 20000);
let bxGeo = null, bxGeoAt = 0;
async function bxLoc() {
  const el = $("#bxLoc"); if (!el || !(cfg.geoOn && cfg.loc)) return;
  const show = () => { if (!bxGeo || !$("#bxLoc")) return; const ok = bxGeo.dist - Math.min(bxGeo.acc, 60) <= (+cfg.rad || 100); $("#bxLoc").className = "bx-loc " + (ok ? "ok" : "bad"); $("#bxLoc").innerHTML = `${BXI.pin}<span>${ok ? "Kamu di area kafe" : "Kamu di luar area kafe"} · ${meters(bxGeo.dist)}</span>`; };
  show();
  if (Date.now() - bxGeoAt < 120000) return;
  try { const p = await navigator.permissions?.query({ name: "geolocation" }); if (p?.state !== "granted") return; } catch { return; }
  bxGeoAt = Date.now();
  try { const p = await getPos(); bxGeo = { ...p, dist: Math.round(haversine(p, cfg.loc)) }; show(); } catch {}
}
/* ===== kalender shift saya ===== */
let bCalYm = null;
function renderBCal() {
  const el = $("#bCal"); if (!el) return; const id = user.uid, ym = bCalYm || ymOf(today()), t = today(), [P] = shiftPS();
  const first = prs(ym + "-01"), end = monthEnd(ym), lead = (first.getDay() + 6) % 7, k = count(id, ym), n = { p: 0, s: 0, l: 0 };
  let g = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"].map((x) => `<span class="dw">${x}</span>`).join("") + "<span></span>".repeat(lead);
  for (const d of range(ym + "-01", end)) {
    const x = shiftOf(id, d), v = dayOf(id, d), dd = prs(d), hol = liburOf(d);
    let c = "", lab = "";
    if (v && ["C", "I", "S"].includes(v.s)) { c = "c"; lab = SL[v.s]; }
    else if (x === "off") { c = "l"; lab = "Libur"; n.l++; }
    else if (x && P && x.id === P.id) { c = "p"; lab = "Pagi"; n.p++; }
    else if (x) { c = "s"; lab = "Sore"; n.s++; }
    g += `<div class="bxc-d ${c} ${d === t ? "now" : ""} ${d < t ? "past" : ""} ${dd.getDay() === 0 || hol?.[0] === "L" ? "red" : ""}" ${hol ? `title="${esc(hol[1])}"` : ""}><b>${dd.getDate()}</b>${lab ? `<small>${lab}</small>` : ""}${hol ? "<i></i>" : ""}</div>`;
  }
  const hols = Object.entries(LIBUR).filter(([d]) => d.startsWith(ym));
  el.innerHTML = `<div class="bxc-h"><h2>Kalender shift</h2><div class="bxc-nav"><button id="bcPrev" aria-label="Bulan sebelumnya">‹</button><button id="bcNext" aria-label="Bulan berikutnya">›</button></div></div>
  <div class="bxc-m">${ymTxt(ym)}<small>${n.p} pagi · ${n.s} sore · ${n.l} libur</small></div>
  <div class="bxc-g">${g}</div>
  <div class="bxc-leg"><span class="p">Pagi</span><span class="s">Sore</span><span class="l">Libur</span><span class="c">Cuti/izin</span>${hols.length ? '<span class="h">Tanggal merah</span>' : ""}</div>
  ${hols.length ? `<div class="bxc-hol">${hols.map(([d, [kk, nn]]) => `<span>${+d.slice(8)} ${BLN[+d.slice(5, 7) - 1].slice(0, 3)} · ${esc(nn)}</span>`).join("")}</div>` : ""}
  <p class="bxc-sum">Hadir ${k.H} · telat ${k.T} · izin/sakit ${k.I + k.S} · cuti ${k.C}</p>`;
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("#bcPrev,#bcNext"); if (!b) return;
  const ym = bCalYm || ymOf(today()); bCalYm = b.id === "bcPrev" ? prevYm(ym) : shiftYm(ym, 1); if (bCalYm === ymOf(today())) bCalYm = null;
  syncSubs(); render();
});
function renderBScore() {
  const el = $("#bScore"); if (!el) return; const r = scoreOf(user.uid, ymOf(today()));
  el.hidden = r.score == null; if (r.score == null) return;
  el.innerHTML = `<div class="otl" style="display:grid;gap:1px"><small style="font-size:11.5px;font-weight:800;color:var(--ink-2)">Skor kedisiplinan ${ymTxt(ymOf(today()))}</small><b style="font-family:var(--display);font-weight:500;font-size:22px">${r.score}<span style="font-family:var(--body);font-size:12.5px;font-weight:700;color:var(--mute);margin-left:6px">tepat waktu ${r.ontime ?? "-"}% · piket ${r.pkD}/${r.pkN}</span></b></div><span style="font-size:26px">${r.score >= 90 ? "🏆" : r.score >= 75 ? "👍" : "💪"}</span>`;
}
// slip barista: muncul mulai tgl gajian (28) dan hanya kalau sudah diterbitkan head bar
function renderBSlip() {
  const list = Object.values(pay).filter((p) => p.uid === user.uid && p.extra?.snap && released(p.ym)).sort((a, b) => (a.ym < b.ym ? 1 : -1)), mine = list[0], el = $("#bSlip");
  if (!el) return; el.hidden = !mine; if (!mine) return;
  const s = mine.extra.snap;
  el.innerHTML = `<button class="otl" data-myslip="${mine.ym}" style="display:grid;gap:1px;text-align:left;background:none;border:0;padding:0;width:100%"><small style="font-size:11.5px;font-weight:800;color:var(--ink-2)">Slip gaji · gajian ${nice(s.payDate)}</small><b style="font-family:var(--display);font-weight:500;font-size:22px">${rpN(s.total)}</b>${list.length > 1 ? `<em style="color:var(--mute)">${list.length} slip tersedia</em>` : ""}</button><button class="btn sm" data-myslip="${mine.ym}">Lihat</button>`;
}
function openMySlips() {
  const list = Object.values(pay).filter((p) => p.uid === user.uid && p.extra?.snap && released(p.ym)).sort((a, b) => (a.ym < b.ym ? 1 : -1));
  open(`<h2>Slip gaji saya</h2><div class="mlist" style="padding:0">${list.map((p) => `<button class="mrow" data-myslip1="${p.ym}" style="grid-template-columns:minmax(0,1fr) auto 14px"><span><b>Gajian ${nice(p.extra.snap.payDate)}</b><small>Periode ${esc(p.extra.snap.per)}</small></span><span class="q" style="font-size:15px">${rpN(p.extra.snap.total)}</span><span>›</span></button>`).join("")}</div><div class="acts"><button class="btn pri" data-close>Tutup</button></div>`);
}
document.addEventListener("click", (e) => {
  const one = e.target.closest("[data-myslip1]"); if (one) { openSlip(user.uid, one.dataset.myslip1, false); return; }
  const b = e.target.closest("[data-myslip]"); if (!b) return;
  const n = Object.values(pay).filter((p) => p.uid === user.uid && p.extra?.snap && released(p.ym)).length;
  if (n > 1 && b.tagName === "BUTTON" && b.classList.contains("otl")) openMySlips(); else openSlip(user.uid, b.dataset.myslip, false);
});
let bxMode = "me", bxDay = null;
function renderBWeek() {
  const el = $("#bWeekCard"); if (!el) return;
  const t = today(), sel = bxDay || t, mon = monday(sel), tm = schedTeam(), me = user.uid, [P, S] = shiftPS(); let swBtn = "";
  const has = (d) => bxMode === "me" ? (() => { const x = shiftOf(me, d); return x && x !== "off"; })() : tm.some((id) => { const x = shiftOf(id, d); return x && x !== "off"; });
  const strip = range(mon, addD(mon, 6)).map((d) => { const dd = prs(d); return `<button class="${d === sel ? "sel" : ""} ${has(d) ? "has" : ""}" data-bxd="${d}"><small>${HARI[dd.getDay()].slice(0, 3)}</small><b>${dd.getDate()}</b><i></i></button>`; }).join("");
  const avs = (ids) => `<span class="bxs-av">${ids.slice(0, 3).map((id) => avatar(id, 1)).join("")}${ids.length > 3 ? `<span class="more">+${ids.length - 3}</span>` : ""}</span>`;
  const { by, ps, ss } = weekRows(sel, tm), items = [];
  const dur = (s) => { if (!s) return ""; let m = mins(s.end) - mins(s.start); if (m <= 0) m += 1440; return ` (${Math.round(m / 60)} jam)`; };
  const shiftCard = (s, ids, bg, dot) => `<div class="bxs-it" style="--bg2:${bg};--dot:${dot}"><div><b>Shift ${esc(s?.name || "")}</b><small>${s ? `${esc(s.start)} – ${esc(s.end)}${dur(s)}` : ""}${bxMode === "all" ? " · " + ids.map((id) => esc(nm(id).split(" ")[0])).join(", ") : ""}</small></div>${avs(ids)}</div>`;
  const hol = liburOf(sel); if (hol) items.push(`<div class="bxs-it" style="--bg2:#FBE9E5;--dot:#D0573D"><div><b>🇮🇩 ${esc(hol[1])}</b><small>${hol[0] === "C" ? "Cuti bersama" : "Libur nasional"} · biasanya kafe ramai</small></div></div>`);
  if (isOff(sel)) items.push('<div class="bxs-empty">Kafe tutup.</div>');
  else if (bxMode === "me") {
    const x = shiftOf(me, sel);
    if (x === "off") items.push(`<div class="bxs-it" style="--bg2:#F3F1EC;--dot:#C9C2B5"><div><b>Libur</b><small>Selamat istirahat 🌴</small></div></div>`);
    else if (x) { const mates = (P && x.id === P.id ? by.p : by.s); items.push(shiftCard(P && x.id === P.id ? ps : ss, mates, P && x.id === P.id ? "#EAF3F3" : "#E8EAEA", P && x.id === P.id ? "#94BCBE" : "#1C1F1F")); }
    if (x && sel >= t && !isOff(sel)) { const pend = Object.values(swaps).find((w) => w.date === sel && (w.from === me || w.to === me) && ["mate", "hb"].includes(w.status)); if (pend) items.push(`<div class="bxs-empty" style="text-align:left">⇄ Tukar shift dengan ${esc(nm(pend.from === me ? pend.to : pend.from).split(" ")[0])} ${pend.status === "mate" ? "menunggu rekan" : "menunggu head bar"}</div>`); else swBtn = `<button class="btn sm" data-swnew="${sel}">⇄ Tukar shift</button>`; }
    else items.push('<div class="bxs-empty">Belum ada jadwal.</div>');
    for (const p of myPiket(me, sel)) { const dn = pkDone(p.id, sel); items.push(`<div class="bxs-it" style="--bg2:#FBF3E4;--dot:#E2B66B"><div><b>${p.ic} ${esc(p.name)}</b><small>Piket${dn ? " · selesai ✓" : ""}</small></div></div>`); }
  } else {
    if (by.p.length) items.push(shiftCard(ps, by.p, "#EAF3F3", "#94BCBE"));
    if (by.s.length) items.push(shiftCard(ss, by.s, "#E8EAEA", "#1C1F1F"));
    if (by.o.length) items.push(`<div class="bxs-it" style="--bg2:#F3F1EC;--dot:#C9C2B5"><div><b>Libur</b><small>${by.o.map((id) => esc(nm(id).split(" ")[0])).join(", ")}</small></div>${avs(by.o)}</div>`);
    for (const p of PIKET) { const w = pkWho(p.id, sel); if (w) items.push(`<div class="bxs-it" style="--bg2:#FBF3E4;--dot:#E2B66B"><div><b>${p.ic} ${esc(p.name)}</b><small>Piket · ${esc(nm(w).split(" ")[0])}${w === me ? " (kamu)" : ""}${pkDone(p.id, sel) ? " · selesai ✓" : ""}</small></div>${avs([w])}</div>`); }
    if (!items.length) items.push('<div class="bxs-empty">Belum ada jadwal.</div>');
  }
  const sd = prs(sel);
  el.innerHTML = `<div class="bxc-h"><h2>Minggu ini</h2><div class="bxc-nav"><button id="bxPrev" aria-label="Minggu sebelumnya">‹</button><button id="bxNext" aria-label="Minggu berikutnya">›</button></div></div>
  <div class="bxs-tg"><button class="${bxMode === "me" ? "on" : ""}" data-bxm="me">Hanya saya</button><button class="${bxMode === "all" ? "on" : ""}" data-bxm="all">Semua</button></div>
  <div class="bxs-wk">${strip}</div>
  <div class="bxs-day"><div><b>${sd.getDate()}</b>${HARI[sd.getDay()].slice(0, 3)}</div><div class="bxs-list">${items.join("")}</div></div>
  <div class="bxs-f"><span class="bxs-fb">${swBtn}<button class="btn sm" data-wkshare="${mon}">${SHARE_IC} Bagikan</button></span><button class="linkbtn" id="bHistOpen">Riwayat</button></div>`;
}
document.addEventListener("click", (e) => {
  const d = e.target.closest("[data-bxd]"), m = e.target.closest("[data-bxm]"), nv = e.target.closest("#bxPrev,#bxNext");
  if (d) { bxDay = d.dataset.bxd === today() ? null : d.dataset.bxd; renderBWeek(); return; }
  if (m) { bxMode = m.dataset.bxm; renderBWeek(); return; }
  if (nv) { const sel = bxDay || today(); bxDay = addD(sel, nv.id === "bxPrev" ? -7 : 7); bWk = monday(bxDay); if (bWk === monday(today())) bWk = null; syncSubs(); render(); }
});
document.addEventListener("click", (e) => {
  const sh = e.target.closest("[data-wkshare]"); if (sh) return shareWeek(sh.dataset.wkshare);
  const id = e.target.closest("button")?.id; if (!id || !/^bw(Prev|Next|Now)$/.test(id)) return;
  const m0 = monday(today()), w = bWk || m0;
  bWk = id === "bwNow" ? null : addD(w, id === "bwPrev" ? -7 : 7); if (bWk === m0) bWk = null;
  syncSubs(); render();
});
/* gambar jadwal untuk dibagikan ke grup WhatsApp */
async function weekPng(mon) {
  try { await document.fonts.ready; } catch {}
  const tm = schedTeam(), ds = range(mon, addD(mon, 6)), W = 1080, pad = 56, rowH = 196, gh = 58;
  const H = 270 + ds.length * (rowH + 16) + gh * 2 + 110;
  const c = document.createElement("canvas"); c.width = W; c.height = H; const x = c.getContext("2d");
  const F = (w, s, fam = "Figtree") => `${w} ${s}px ${fam}, system-ui, sans-serif`;
  const rr = (X, Y, w, h, r, fill, stroke) => { x.beginPath(); x.roundRect(X, Y, w, h, r); if (fill) { x.fillStyle = fill; x.fill(); } if (stroke) { x.strokeStyle = stroke; x.lineWidth = 2; x.stroke(); } };
  x.fillStyle = "#F3EEE5"; x.fillRect(0, 0, W, H);
  x.fillStyle = "#0F2B2D"; x.fillRect(0, 0, W, 230);
  x.fillStyle = "#F0A04B"; x.font = "italic 500 64px Fraunces, Georgia, serif"; x.fillText("Tepi", pad, 104);
  x.fillStyle = "#FFFFFF"; x.font = F(800, 26); x.fillText("PANGANDARAN · JADWAL SHIFT", pad + 150, 98);
  x.font = "500 52px Fraunces, Georgia, serif"; x.fillText(wkTitle(mon), pad, 178);
  let y = 262;
  const chips = (ids, X, Y, bg, fg) => { x.font = F(700, 28); let cx = X; for (const id of ids) { const t = nm(id).split(" ")[0], w = x.measureText(t).width + 40; if (cx + w > W - pad - 16) { cx = X; Y += 52; } rr(cx, Y - 32, w, 46, 23, bg); x.fillStyle = fg; x.fillText(t, cx + 20, Y); cx += w + 10; } };
  for (const [gi, grp] of [["Senin–Kamis", "1 orang pagi, sisanya sore"], ["Jumat–Minggu", "pagi & sore berdua-berdua"]].entries()) {
    x.fillStyle = "#4A5553"; x.font = F(800, 24); x.fillText(grp[0].toUpperCase(), pad, y + 30); const gw = x.measureText(grp[0].toUpperCase()).width; x.fillStyle = "#8A928F"; x.font = F(600, 22); x.fillText(grp[1], pad + gw + 16, y + 30); y += gh;
    for (const d of ds.filter((d) => (gi === 0) !== WEEKEND.includes(prs(d).getDay()))) {
      const dd = prs(d); rr(pad, y, W - pad * 2, rowH, 24, "#FFFFFF", "#E7E0D4");
      x.fillStyle = "#8A928F"; x.font = F(800, 24); x.textAlign = "center"; x.fillText(HARI[dd.getDay()].slice(0, 3), pad + 62, y + 70);
      x.fillStyle = "#1B2524"; x.font = "500 56px Fraunces, Georgia, serif"; x.fillText(String(dd.getDate()), pad + 62, y + 132); x.textAlign = "left";
      if (isOff(d)) { x.fillStyle = "#8A928F"; x.font = F(700, 28); x.fillText("Kafe tutup", pad + 140, y + 105); y += rowH + 16; continue; }
      const { by, ps, ss } = weekRows(d, tm), L = pad + 140, N = pad + 290;
      const line = (lab, tm2, ids, col, bg, fg, Y) => { x.fillStyle = col; x.font = F(800, 28); x.fillText(lab, L, Y); if (tm2) { x.fillStyle = "#8A928F"; x.font = F(600, 22); x.fillText(tm2, L + x.measureText(lab).width * 0 + 0, Y + 26); } if (ids.length) chips(ids, N, Y + 4, bg, fg); else { x.fillStyle = "#B33A2E"; x.font = F(700, 24); x.fillText("belum ada", N, Y + 4); } };
      line("Pagi", ps?.start, by.p, "#B86E1E", "#FCE9D2", "#6B3E0C", y + 52);
      line("Sore", ss?.start, by.s, "#1F5C5A", "#D7E8E6", "#123B39", y + 116);
      if (by.o.length) { x.fillStyle = "#8A928F"; x.font = F(800, 22); x.fillText("Libur: " + by.o.map((id) => nm(id).split(" ")[0]).join(", "), L, y + 178); }
      y += rowH + 16;
    }
    y += 8;
  }
  x.fillStyle = "#8A928F"; x.font = F(600, 22); x.fillText("Dibuat dari aplikasi Tepi Absen · tepipangandaran.web.id/absen", pad, H - 40);
  return await new Promise((r) => c.toBlob(r, "image/png"));
}
async function shareWeek(mon) {
  try {
    toast("Menyiapkan gambar…");
    const blob = await weekPng(mon), name = `jadwal-tepi-${mon}.png`, file = new File([blob], name, { type: "image/png" });
    if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: "Jadwal Tepi " + wkTitle(mon), text: "Jadwal shift Tepi Pangandaran " + wkTitle(mon) }); } catch (e) { if (e?.name !== "AbortError") throw e; } return; }
    const u = URL.createObjectURL(blob), a = document.createElement("a"); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 3000);
    toast("Gambar jadwal tersimpan, kirim ke grup dari galeri");
  } catch (e) { fail(e); }
}
function openShiftPick(id, d) {
  const raw = sched[ymOf(d)]?.d?.[d]?.[id] || "";
  const put = (v) => { sched[ymOf(d)] = sched[ymOf(d)] || { d: {} }; sched[ymOf(d)].d = sched[ymOf(d)].d || {}; sched[ymOf(d)].d[d] = { ...(sched[ymOf(d)].d[d] || {}), [id]: v }; render(); api.set("sched/" + ymOf(d), { d: { [d]: { [id]: v } } }, true).catch(fail); close(); };
  open(`<h2>${esc(nm(id))}</h2><p class="sub" style="margin-top:-8px">${longD(d)}</p><div class="shpick">${(cfg.shifts || []).map((s) => { const x = shiftAt(s, d); return `<button class="${raw === s.id ? "on" : ""}" data-v="${esc(s.id)}"><span style="--c:${esc(s.color || "var(--sea)")}">${esc(s.name)}</span><small>${esc(x.start)}–${esc(x.end)}</small></button>`; }).join("")}<button class="${raw === "off" ? "on" : ""}" data-v="off"><span style="--c:var(--L)">Libur</span></button>${raw ? '<button data-v=""><span style="--c:transparent">Kosongkan</span></button>' : ""}</div><div class="acts"><button class="btn" data-close>Tutup</button></div>`, () => {
    for (const b of document.querySelectorAll(".shpick [data-v]")) b.onclick = () => put(b.dataset.v);
  });
}
$("#hWeek").addEventListener("click", (e) => {
  const c = e.target.closest("[data-wk]"); if (c) return openShiftPick(...c.dataset.wk.split("|"));
  const id = e.target.closest("button,a")?.id;
  if (id === "wkPrev") dWeek = addD(dWeek, -7); else if (id === "wkNext") dWeek = addD(dWeek, 7); else if (id === "wkNow") dWeek = monday(today()); else if (id === "wkEdit") { jWeek = dWeek; return; } else return;
  syncSubs(); render();
});
/* ================= rapor & barista of the month ================= */
// Skor 0–100: tepat waktu 50%, kehadiran (tidak alpa) 30%, piket selesai 20%. Komponen tanpa data tidak dihitung.
function scoreOf(id, ym) {
  const st = monthStats(id, ym), alpa = st.A + missDays(id, ym), t = today();
  let pkN = 0, pkD = 0;
  for (const p of PIKET) for (const d of range(ym + "-01", monthEnd(ym))) { if (d > t) break; if (pkWho(p.id, d) === id) { pkN++; if (pkDone(p.id, d)) pkD++; } }
  const parts = [[st.H ? (st.H - st.T) / st.H : null, 50], [st.H + alpa ? st.H / (st.H + alpa) : null, 30], [pkN ? pkD / pkN : null, 20]].filter(([v]) => v != null);
  const w = parts.reduce((s, [, k]) => s + k, 0), score = w ? Math.round(parts.reduce((s, [v, k]) => s + v * k, 0) / w * 100) : null;
  return { id, score, H: st.H, T: st.T, alpa, pkN, pkD, ontime: st.H ? Math.round(((st.H - st.T) / st.H) * 100) : null };
}
function monthEnd(ym) { return fmt(new Date(+ym.slice(0, 4), +ym.slice(5, 7), 0)); }
function raporRows(ym) { return allTeam().map((id) => scoreOf(id, ym)).sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || b.H - a.H); }
function renderRapor(ym) {
  const rows = raporRows(ym), top = rows.find((r) => r.score != null && r.H > 0);
  $("#hRank").innerHTML = `<h2>Rapor & Barista of the Month <small>${ymTxt(ym)}</small></h2>
  ${top ? `<div class="botm"><span class="crown">🏆</span>${avatar(top.id)}<div><small>Barista of the Month (sementara)</small><b>${esc(nm(top.id))}</b><span>Skor ${top.score} · tepat waktu ${top.ontime ?? "-"}% · piket ${top.pkD}/${top.pkN}</span></div></div>` : '<p class="calc">Skor muncul setelah ada absen bulan ini.</p>'}
  <div class="rlist">${rows.map((r, i) => `<div class="rrow"><span class="rk">${r.score != null ? i + 1 : "–"}</span>${avatar(r.id, 1)}<span class="rn"><b>${esc(nm(r.id).split(" ").slice(0, 2).join(" "))}</b><small>hadir ${r.H} · telat ${r.T}${r.alpa ? ` · <span style="color:var(--A)">alpa ${r.alpa}</span>` : ""} · piket ${r.pkD}/${r.pkN}</small></span><span class="rs"><i style="width:${r.score ?? 0}%"></i></span><b class="rv">${r.score ?? "–"}</b></div>`).join("")}</div>
  <div class="wkf"><span class="calc">Bobot: tepat waktu 50 · hadir 30 · piket 20</span><button class="btn sm" id="rpShare">${SHARE_IC} Bagikan</button></div>`;
}
document.addEventListener("click", (e) => { if (e.target.closest("#rpShare")) shareRapor(ymOf(today())); });
async function shareRapor(ym) {
  try { await document.fonts.ready; } catch {}
  const rows = raporRows(ym).filter((r) => r.score != null), top = rows[0];
  if (!top) { toast("Belum ada skor bulan ini"); return; }
  const W = 1080, H = 640 + rows.length * 96 + 80, c = document.createElement("canvas"); c.width = W; c.height = H; const x = c.getContext("2d");
  x.fillStyle = "#F3EEE5"; x.fillRect(0, 0, W, H); x.fillStyle = "#0F2B2D"; x.fillRect(0, 0, W, 520);
  x.fillStyle = "#F0A04B"; x.font = "italic 500 60px Fraunces, Georgia, serif"; x.fillText("Tepi", 56, 100);
  x.fillStyle = "#fff"; x.font = "800 24px Figtree, sans-serif"; x.fillText("BARISTA OF THE MONTH · " + ymTxt(ym).toUpperCase(), 56, 150);
  x.font = "120px serif"; x.textAlign = "center"; x.fillText("🏆", W / 2, 300);
  x.font = "500 64px Fraunces, Georgia, serif"; x.fillText(nm(top.id), W / 2, 400);
  x.fillStyle = "#F0A04B"; x.font = "800 30px Figtree, sans-serif"; x.fillText(`Skor ${top.score} · tepat waktu ${top.ontime ?? "-"}% · piket ${top.pkD}/${top.pkN}`, W / 2, 458); x.textAlign = "left";
  let y = 600; x.fillStyle = "#4A5553"; x.font = "800 24px Figtree, sans-serif"; x.fillText("PERINGKAT", 56, y - 24);
  rows.forEach((r, i) => {
    x.fillStyle = "#fff"; x.beginPath(); x.roundRect(40, y, W - 80, 80, 18); x.fill();
    x.fillStyle = i === 0 ? "#B9502D" : "#8A928F"; x.font = "800 32px Figtree, sans-serif"; x.fillText(String(i + 1), 72, y + 52);
    x.fillStyle = "#1B2524"; x.font = "700 32px Figtree, sans-serif"; x.fillText(nm(r.id).split(" ").slice(0, 2).join(" "), 130, y + 52);
    x.fillStyle = "#E7E0D4"; x.fillRect(600, y + 34, 300, 14); x.fillStyle = "#1F5C5A"; x.fillRect(600, y + 34, 3 * r.score, 14);
    x.fillStyle = "#1B2524"; x.font = "800 32px Figtree, sans-serif"; x.textAlign = "right"; x.fillText(String(r.score), W - 72, y + 52); x.textAlign = "left";
    y += 96;
  });
  x.fillStyle = "#8A928F"; x.font = "600 22px Figtree, sans-serif"; x.fillText("Skor: tepat waktu 50% · hadir 30% · piket 20% — Tepi Absen", 56, H - 36);
  const blob = await new Promise((r) => c.toBlob(r, "image/png")), file = new File([blob], `barista-of-the-month-${ym}.png`, { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: "Barista of the Month " + ymTxt(ym) }); } catch (e) { if (e?.name !== "AbortError") fail(e); } return; }
  const u = URL.createObjectURL(blob), a = document.createElement("a"); a.href = u; a.download = file.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 3000); toast("Gambar rapor tersimpan");
}
function payrollCsv() {
  const ym = ymOf(today()), q = (v) => (/[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v));
  const out = [["Nama", "Email", "Hadir", "Telat (kali)", "Total telat (menit)", "Tepat waktu (%)", "Rata-rata datang vs jam shift", "Jam kerja", "Lembur (jam)", "Lembur (Rp)", "Izin", "Sakit", "Cuti", "Libur", "Alpa", "Sisa cuti"].join(",")];
  for (const id of allTeam()) { const s = monthStats(id, ym); out.push([nm(id), people[id]?.email || "", s.H, s.T, s.tMin, s.ontime ?? "", s.avgIn, fmtH(s.work).replace(",", "."), otOf(id, ym).okMin / 60, otOf(id, ym).okRp, s.I, s.S, s.C, s.L, s.A, cuti(id).sisa].map(q).join(",")); }
  return out.join("\n");
}
$("#hExport").onclick = () => openPayroll();
/* ================= rekap & slip gaji ================= */
// Periode gaji = tgl 25 bulan lalu – 24 bulan ini, ditransfer tgl 28. Kunci periode = bulan gajian (yyyy-mm).
const rpN = (n) => (n < 0 ? "−" : "") + "Rp " + Math.abs(Math.round(+n || 0)).toLocaleString("id-ID");
const PAYDAY = 28;
const payPeriod = (ym) => { const from = prevYm(ym) + "-25", to = ym + "-24"; return { from, to, pay: ym + "-" + PAYDAY }; };
const payYmOf = (d) => (+d.slice(8) >= 25 ? shiftYm(ymOf(d), 1) : ymOf(d));
const ymTxt = (ym) => `${BLN[+ym.slice(5) - 1]} ${ym.slice(0, 4)}`;
const perTxt = (ym) => { const p = payPeriod(ym); return `${nice(p.from)} – ${nice(p.to)}`; };
const payOf = (id, ym) => pay[ym + "_" + id] || null;
function missDays(id, ym) {
  let n = 0; const t = today();
  for (const [d, m] of Object.entries(sched[ym]?.d || {})) { const x = m[id]; if (!x || x === "off" || d >= t || isOff(d)) continue; if (!dayOf(id, d)) n++; }
  return n;
}
const lastPay = (id, ym) => Object.values(pay).filter((p) => p.uid === id && p.ym < ym && p.base).sort((a, b) => (a.ym < b.ym ? 1 : -1))[0] || null;
const payCfg = () => ({ meal: +cfg.mealRate || 0, div: +cfg.dayDiv || 26, t15: cfg.late15 ?? 15000, t30: cfg.late30 ?? 30000, alpa: +cfg.alpaPenalty || 0 });
// periode gaji berjalan (tgl 25 ke atas -> periode bulan depan)
const curPayYm = () => { const t = today(); return +t.slice(8) >= 25 ? shiftYm(ymOf(t), 1) : ymOf(t); };
async function saveHr(id, patch) { const h = hr[id] || {}; const d = { start: startOf(id), saldo: +h.saldo || 0, used0: +h.used0 || 0, birth: h.birth || null, base: +h.base || 0, day: +h.day || 0, meal: +h.meal || 0, active: h.active !== false, ...patch }; hr[id] = d; render(); await api.set("hr/" + id, d); }
const released = (ym) => today() >= payPeriod(ym).pay;
// terbilang Indonesia
function terbilang(n) {
  n = Math.floor(Math.abs(n)); const s = ["", "satu", "dua", "tiga", "empat", "lima", "enam", "tujuh", "delapan", "sembilan", "sepuluh", "sebelas"];
  const f = (x) => x < 12 ? s[x] : x < 20 ? f(x - 10) + " belas" : x < 100 ? f(Math.floor(x / 10)) + " puluh" + (x % 10 ? " " + f(x % 10) : "") : x < 200 ? "seratus" + (x - 100 ? " " + f(x - 100) : "") : x < 1000 ? f(Math.floor(x / 100)) + " ratus" + (x % 100 ? " " + f(x % 100) : "") : x < 2000 ? "seribu" + (x - 1000 ? " " + f(x - 1000) : "") : x < 1e6 ? f(Math.floor(x / 1000)) + " ribu" + (x % 1000 ? " " + f(x % 1000) : "") : x < 1e9 ? f(Math.floor(x / 1e6)) + " juta" + (x % 1e6 ? " " + f(x % 1e6) : "") : f(Math.floor(x / 1e9)) + " miliar" + (x % 1e9 ? " " + f(x % 1e9) : "");
  return n ? (f(n).trim() + " rupiah").replace(/^./, (c) => c.toUpperCase()) : "Nol rupiah";
}
// hitung otomatis dari absen periode
function payStats(id, ym) {
  const { from, to } = payPeriod(ym), t = today(), r = { H: 0, I: 0, S: 0, C: 0, L: 0, A: 0, t15: 0, t30: 0, otMin: 0, otRp: 0, bu: 0, buRp: 0, long: 0 };
  for (const d of range(from, to)) {
    const v = dayOf(id, d), sh = shiftOf(id, d);
    if (v?.s === "H") { r.H++; const lm = lateMin(v, id, d); if (lm) lm <= 15 ? r.t15++ : r.t30++; if (workMin(v) >= 12 * 60) r.long++; }
    else if (v && r[v.s] != null) r[v.s]++;
    else if (!v && sh === "off") r.L++;
    else if (!v && sh && d < t && !isOff(d)) r.A++;
  }
  const o = otOf(id, null, from, to); r.otMin = o.okMin; r.otRp = o.hRp; r.bu = o.bu; r.buRp = o.buRp;
  return r;
}
// slip: kalau sudah disimpan & diterbitkan head bar → pakai salinan tersimpan (tidak berubah lagi)
function slipOf(id, ym, live) {
  const p = payOf(id, ym), x = p?.extra || {};
  if (p?.extra?.snap && !live) return { ...p.extra.snap, saved: true };
  const c = payCfg(), st = payStats(id, ym);
  const daily = +p?.base || dailyOf(id) || 0, base = daily;
  const meal = x.meal ?? mealOf(id);
  const backup = x.backup ?? st.bu, kasbon = x.kasbon ?? (p ? +p.cut || 0 : 0);
  const mealDays = x.mealDays ?? st.H, paidDays = st.H + st.S;
  // aturan: dibayar per hari masuk; sakit tetap digaji tanpa uang makan; izin & cuti tidak digaji & tanpa uang makan
  const earn = [
    ["Gaji harian", `${paidDays} hari × ${rpN(daily)}${st.S ? ` (${st.H} hadir + ${st.S} sakit)` : ""}`, paidDays * daily],
    ["Uang makan", `${mealDays} hari × ${rpN(meal)}`, mealDays * meal],
    ["Lembur", `${jamTxt(st.otMin)} × ${rpN(otRate())}/jam`, st.otRp],
    ["Back up 1 shift", `${backup} × (${rpN(daily)} gaji + ${rpN(meal)} makan)`, backup * (daily + meal)],
    ...(+p?.bonus ? [["Bonus", x.bonusNote || "", +p.bonus]] : [])
  ];
  const ded = [
    ["Potongan kasbon", x.kasbonNote || "", kasbon],
    ...(st.t15 && c.t15 ? [["Telat ≤ 15 menit", `${st.t15} × ${rpN(c.t15)}`, st.t15 * c.t15]] : []),
    ...(st.t30 && c.t30 ? [["Telat > 15 menit", `${st.t30} × ${rpN(c.t30)}`, st.t30 * c.t30]] : []),
    ...(st.A && c.alpa ? [["Tidak masuk tanpa keterangan", `${st.A} hari × ${rpN(c.alpa)}`, st.A * c.alpa]] : []),
    ...((x.sdOver ?? sdOverIn(id, ym)) && sdPrice() ? [["Squad drink lewat jatah", `${x.sdOver ?? sdOverIn(id, ym)} gelas × ${rpN(sdPrice())}`, (x.sdOver ?? sdOverIn(id, ym)) * sdPrice()]] : [])
  ];
  const gross = earn.reduce((a, e) => a + e[2], 0), cut = ded.reduce((a, e) => a + e[2], 0);
  return { id, ym, name: nm(id), title: titleOf(id) || "Barista", per: perTxt(ym), payDate: payPeriod(ym).pay, base, meal, daily, paidDays, dayPay: paidDays * daily, backup, kasbon, mealDays, st, earn, ded, gross, cut, total: gross - cut, note: p?.note || "", saved: !!p, autoBackup: st.bu };
}
const PYI = { chev: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>', dl: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11m0 0-4-4m4 4 4-4M5 20h14"/></svg>' };
const pyRow = (r) => {
  const pub = !!payOf(r.id, payYm)?.extra?.snap, st = r.st || {};
  const meta = r.daily ? [`${rpN(r.daily)}/hari`, `${st.H || 0} hadir`, st.S ? `${st.S} sakit` : "", st.I ? `${st.I} izin` : "", st.C ? `${st.C} cuti` : "", r.backup ? `back up ${r.backup}` : ""].filter(Boolean).join(" · ") : "";
  return `${avatar(r.id)}<span class="py-who"><b>${esc(nm(r.id))}</b><small${r.daily ? "" : ' class="need"'}>${r.daily ? esc(meta) : "Gaji per hari belum diisi"}</small></span><span class="py-amt"><b${r.daily ? "" : ' class="nil"'}>${r.daily ? rpN(r.total) : "—"}</b><i class="py-st${pub ? " on" : ""}">${pub ? "Terbit" : "Draf"}</i></span>${PYI.chev}`;
};
const openPayroll = () => { if (location.hash !== "#hgaji") location.hash = "#hgaji"; else render(); };
let gOpen = { set: null, rule: false };
function renderHGaji() {
  const pg = $("#v-hgaji"), ae = document.activeElement;
  if (ae && pg.contains(ae) && ae.matches("input")) { pg.dataset.dirty = 1; return; }
  const cur = curPayYm(); if (payYm > cur) payYm = cur;
  const ids = allTeam(), rows = ids.map((id) => slipOf(id, payYm)), ok = rows.filter((r) => r.daily), c = payCfg();
  const sum = ok.reduce((t, r) => t + r.total, 0), dayT = ok.reduce((t, r) => t + r.dayPay, 0), cutT = ok.reduce((t, r) => t + r.cut, 0), addT = ok.reduce((t, r) => t + r.gross - r.dayPay, 0);
  const pubN = ids.filter((id) => payOf(id, payYm)?.extra?.snap).length, pp = payPeriod(payYm), live = payYm === cur, noDay = ids.filter((i) => !dailyOf(i)).length;
  const state = live ? "Periode berjalan" : today() >= pp.pay ? "Sudah gajian" : "Menunggu gajian";
  $("#gTitle").textContent = `${dm(pp.from)} – ${nice(pp.to)}`;
  $("#gState").textContent = state;
  $("#gNext").disabled = live;
  const setOpen = gOpen.set ?? !!noDay;
  $("#gBody").innerHTML = `<div class="tools"><button class="btn" id="pyCsv">${PYI.dl}Unduh CSV</button><button class="btn pri" id="pyPub">${pubN === ids.length && ids.length ? "Perbarui semua slip" : "Terbitkan semua slip"}</button></div>
  <div class="gwrap">
  <section class="py-sum"><small>Total gaji dibayarkan</small><b>${rpN(sum)}</b><p>Gajian ${longD(pp.pay)}</p>
  <div class="py-brk"><div><span>Gaji harian</span><b>${rpN(dayT)}</b></div><div><span>Makan & lembur</span><b>${addT ? "+" + rpN(addT) : "Rp 0"}</b></div><div><span>Potongan</span><b>${cutT ? "−" + rpN(cutT) : "Rp 0"}</b></div></div>
  <div class="py-prog"><span>Slip terbit</span><i><em style="width:${ids.length ? (pubN / ids.length) * 100 : 0}%"></em></i><b>${pubN}/${ids.length}</b></div></section>
  <div class="py-lh"><span>Barista · ${ids.length}</span><span>Gaji bersih</span></div>
  <div class="py-list">${rows.length ? rows.map((r) => `<button class="py-row" data-slip="${esc(r.id)}">${pyRow(r)}</button>`).join("") : '<p class="calc" style="padding:14px">Belum ada barista.</p>'}</div>
  <p class="py-hint">Gaji = hari masuk × gaji per hari. Sakit tetap digaji tanpa uang makan; izin & cuti tidak digaji. Ketuk nama untuk rincian slip.</p>
  <details class="pyset" data-g="set" ${setOpen ? "open" : ""}><summary><span><b>Gaji per hari</b><small>${noDay ? `${noDay} barista belum diisi` : "Gaji & uang makan per hari"}</small></span>${PYI.chev}</summary>
  <div class="pygrid"><span></span><small>Gaji / hari</small><small>Uang makan / hari</small>${ids.map((i) => `<b>${esc(nm(i).split(" ")[0])}</b><input type="number" min="0" step="1000" inputmode="numeric" aria-label="Gaji per hari ${esc(nm(i))}" data-pyb="${esc(i)}" value="${dailyOf(i) || ""}" placeholder="0"><input type="number" min="0" step="1000" inputmode="numeric" aria-label="Uang makan ${esc(nm(i))}" data-pym="${esc(i)}" value="${+hr[i]?.meal || ""}" placeholder="${c.meal || 0}">`).join("")}</div>
  <p class="calc">Back up 1 shift = gaji 1 hari + uang makan 1 hari.</p></details>
  <details class="pyset" data-g="rule" ${gOpen.rule ? "open" : ""}><summary><span><b>Aturan perhitungan</b><small>Uang makan default · denda telat · alpa</small></span>${PYI.chev}</summary>
  <div class="two"><label>Uang makan default / hari<span class="unit">Rp <input type="number" min="0" step="1000" id="pyMeal" value="${c.meal || ""}" placeholder="0" inputmode="numeric"></span></label><label>Potongan per alpa<span class="unit">Rp <input type="number" min="0" step="5000" id="pyAlpa" value="${c.alpa}" inputmode="numeric"></span></label></div>
  <div class="two"><label>Denda telat ≤ 15 mnt<span class="unit">Rp <input type="number" min="0" step="1000" id="pyT15" value="${c.t15}" inputmode="numeric"></span></label><label>Denda telat > 15 mnt<span class="unit">Rp <input type="number" min="0" step="1000" id="pyT30" value="${c.t30}" inputmode="numeric"></span></label></div>
  <p class="calc">Lembur memakai tarif di Pengaturan (${rpN(otRate())}/jam).</p></details>
  </div>`;
  const b = $("#gBody");
  b.querySelectorAll("details[data-g]").forEach((d) => d.addEventListener("toggle", () => { gOpen[d.dataset.g] = d.open; }));
  for (const [id, k] of [["pyMeal", "mealRate"], ["pyT15", "late15"], ["pyT30", "late30"], ["pyAlpa", "alpaPenalty"]]) $("#" + id).onchange = (e) => { cfg[k] = Math.max(0, Math.round(+e.target.value || 0)); saveCfg(); render(); };
  b.querySelectorAll("[data-pyb],[data-pym]").forEach((inp) => (inp.onchange = () => { const i = inp.dataset.pyb || inp.dataset.pym, k = inp.dataset.pyb ? "day" : "meal", v = Math.max(0, Math.round(+inp.value || 0)); saveHr(i, { [k]: v }).then(() => toast(`${k === "day" ? "Gaji per hari" : "Uang makan"} ${nm(i).split(" ")[0]} tersimpan`), fail); }));
  $("#pyCsv").onclick = () => { download(`rekap-gaji-${payYm}.csv`, "﻿" + payCsv(payYm)); toast("Rekap gaji diunduh"); };
  $("#pyPub").onclick = async (e) => {
    const miss = ids.filter((id) => !slipOf(id, payYm, true).daily);
    if (miss.length) { toast(`Isi gaji per hari dulu: ${miss.map((id) => nm(id).split(" ")[0]).join(", ")}`); return; }
    e.target.disabled = true; try { for (const id of ids) await savePay(id, payYm, {}, true); toast(`${ids.length} slip diterbitkan · barista bisa melihat mulai ${nice(payPeriod(payYm).pay)}`); } catch (er) { fail(er); e.target.disabled = false; }
  };
  b.querySelectorAll("[data-slip]").forEach((x) => (x.onclick = () => openSlip(x.dataset.slip, payYm, true)));
}
$("#gPrev").onclick = () => { payYm = prevYm(payYm); syncSubs(); render(); };
$("#gNext").onclick = () => { if (payYm >= curPayYm()) return; payYm = shiftYm(payYm, 1); syncSubs(); render(); };
$("#v-hgaji").addEventListener("focusout", () => setTimeout(() => { const pg = $("#v-hgaji"); if (pg.dataset.dirty && !(document.activeElement && pg.contains(document.activeElement) && document.activeElement.matches("input"))) { delete pg.dataset.dirty; render(); } }, 250));
// simpan isian head bar; publish=true menyimpan salinan slip final yang dilihat barista
async function savePay(id, ym, patch, publish) {
  const key = ym + "_" + id, p = payOf(id, ym) || {}, x = { ...(p.extra || {}) }; delete x.snap;
  for (const [k, v] of Object.entries(patch.extra || {})) { if (v === undefined) delete x[k]; else x[k] = v; }
  const base = patch.base ?? (+p.base || 0);
  const d = { base, bonus: patch.bonus ?? (+p.bonus || 0), cut: x.kasbon ?? (+p.cut || 0), note: patch.note ?? (p.note || "") };
  pay[key] = { id: key, ym, uid: id, ...d, extra: x };
  if (publish) { const s = slipOf(id, ym, true); x.snap = { ...s, pubAt: Date.now() }; pay[key] = { ...pay[key], extra: x }; }
  render();
  await api.set("pay/" + key, { ...d, ym, uid: id, extra: x });
}
function payCsv(ym) {
  const q = (v) => (/[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v));
  const out = [["Periode", "Gajian", "Nama", "Hadir", "Sakit", "Izin", "Cuti", "Gaji per hari", "Hari dibayar", "Gaji harian (Rp)", "Uang makan", "Lembur (jam)", "Lembur (Rp)", "Back up (shift)", "Back up (Rp)", "Bonus", "Kasbon", "Denda telat", "Potongan alpa", "Total diterima", "Catatan"].join(",")];
  for (const id of allTeam()) {
    const s = slipOf(id, ym), g = (l) => (s.earn.find((e) => e[0] === l) || [0, 0, 0])[2], dl = (re) => s.ded.filter((e) => re.test(e[0])).reduce((a, e) => a + e[2], 0);
    out.push([s.per, s.payDate, nm(id), s.st.H, s.st.S, s.st.I, s.st.C, s.daily, s.paidDays ?? s.st.H, g("Gaji harian") || g("Gaji pokok"), g("Uang makan"), s.st.otMin / 60, g("Lembur"), s.backup, g("Back up 1 shift"), g("Bonus"), s.kasbon, dl(/^Telat/), dl(/^Tidak masuk/), s.total, s.note].map(q).join(","));
  }
  return out.join("\n");
}
function slipHtml(s) {
  const row = (e, neg) => `<div class="sl2r"><span>${esc(e[0])}${e[1] ? `<small>${esc(e[1])}</small>` : ""}</span><b class="${neg ? "neg" : ""}">${e[2] ? (neg ? "− " : "") + rpN(e[2]) : "–"}</b></div>`;
  const st = s.st;
  return `<div class="sl2">
  <div class="sl2h"><div><b>Tepi</b><span>PANGANDARAN</span></div><div class="sl2t">SLIP GAJI<small>${esc(s.per)}</small></div></div>
  <div class="sl2i"><div><small>Nama</small><b>${esc(s.name)}</b></div><div><small>Jabatan</small><b>${esc(s.title)}</b></div><div><small>Tanggal transfer</small><b>${nice(s.payDate)}</b></div><div><small>Kehadiran</small><b>${st.H} hari</b></div></div>
  <div class="sl2s"><span>Hadir <b>${st.H}</b></span><span>Off <b>${st.L}</b></span><span>Izin <b>${st.I}</b></span><span>Sakit <b>${st.S}</b></span><span>Cuti <b>${st.C}</b></span><span>Telat <b>${st.t15 + st.t30}</b></span>${st.A ? `<span>Alpa <b>${st.A}</b></span>` : ""}</div>
  <div class="sl2g"><h4>Pendapatan</h4>${s.earn.map((e) => row(e)).join("")}<div class="sl2r sub"><span>Total pendapatan</span><b>${rpN(s.gross)}</b></div></div>
  <div class="sl2g"><h4>Potongan</h4>${s.ded.map((e) => row(e, true)).join("")}<div class="sl2r sub"><span>Total potongan</span><b class="neg">${s.cut ? "− " + rpN(s.cut) : "–"}</b></div></div>
  <div class="sl2tot"><span>Gaji bersih diterima</span><b>${rpN(s.total)}</b><small>${esc(terbilang(s.total))}</small></div>
  ${s.note ? `<p class="sl2n">Catatan: ${esc(s.note)}</p>` : ""}
  <div class="sl2f"><span>Dibuat otomatis oleh Tepi Absen</span><span>Head Bar · Tepi Pangandaran</span></div></div>`;
}
function openSlip(id, ym, edit) {
  const s = slipOf(id, ym, edit), p = payOf(id, ym), x = p?.extra || {}, pub = !!x.snap;
  open(`<h2 style="margin-bottom:0">Slip gaji</h2>${edit && pub ? '<p class="calc" style="margin:4px 0 0;color:var(--H)">Sudah diterbitkan. Ubah isian lalu Terbitkan lagi untuk memperbarui.</p>' : ""}${slipHtml(s)}
  ${edit ? `<div class="two"><label>Gaji per hari<input type="number" min="0" step="1000" id="slB" value="${+p?.base || ""}" inputmode="numeric" placeholder="${dailyOf(id) || 0}"></label><label>Hari uang makan<input type="number" min="0" step="1" id="slMd" value="${x.mealDays ?? ""}" inputmode="numeric" placeholder="${s.st.H}"></label></div>
  <div class="two"><label>Back up 1 shift (kali)<input type="number" min="0" step="1" id="slBu" value="${x.backup ?? ""}" inputmode="numeric" placeholder="${s.autoBackup}"></label><span></span></div>
  <p class="calc" style="margin-top:-4px">Kosongkan untuk pakai angka otomatis (gaji per hari dari pengaturan, back up ${s.autoBackup}× dari pengajuan yang disetujui).</p>
  <div class="two"><label>Potongan kasbon<input type="number" min="0" step="10000" id="slK" value="${x.kasbon ?? (p?.cut || "")}" inputmode="numeric" placeholder="0"></label><label>Keterangan kasbon<input id="slKn" maxlength="80" value="${esc(x.kasbonNote || "")}" placeholder="mis. cicilan ke-2"></label></div>
  <div class="two"><label>Bonus (opsional)<input type="number" min="0" step="10000" id="slBo" value="${+p?.bonus || ""}" inputmode="numeric" placeholder="0"></label><label>Catatan di slip<input id="slN" maxlength="300" value="${esc(p?.note || "")}" placeholder="opsional"></label></div>` : ""}
  <div class="acts">${edit ? '<button class="btn" id="slBack">‹ Rekap</button><button class="btn" id="slSave">Simpan draf</button>' : ""}<button class="btn" id="slImg">⬇ Unduh</button>${edit ? `<button class="btn pri" id="slPub">${pub ? "Terbitkan lagi" : "Terbitkan"}</button>` : '<button class="btn pri" data-close>Tutup</button>'}</div>`, () => {
    if (edit) {
      const num = (sel) => { const v = $(sel).value.trim(); return v === "" ? undefined : Math.max(0, Math.round(+v || 0)); };
      const patch = () => ({ base: num("#slB") ?? 0, bonus: num("#slBo") ?? 0, note: $("#slN").value.trim(), extra: { daily: undefined, backup: num("#slBu"), mealDays: num("#slMd"), kasbon: num("#slK") ?? 0, kasbonNote: $("#slKn").value.trim() } });
      $("#slSave").onclick = async () => { try { await savePay(id, ym, patch(), false); toast("Draf tersimpan (belum terlihat barista)"); openSlip(id, ym, true); } catch (e) { fail(e); } };
      $("#slPub").onclick = async () => { const pt = patch(); if (!pt.base && !dailyOf(id)) { toast("Isi gaji per hari dulu"); return; } try { await savePay(id, ym, pt, true); toast(released(ym) ? "Slip diterbitkan, barista sudah bisa melihat" : `Slip diterbitkan · terlihat oleh barista mulai ${nice(payPeriod(ym).pay)}`); openSlip(id, ym, true); } catch (e) { fail(e); } };
      $("#slBack").onclick = () => close();
    }
    $("#slImg").onclick = () => shareSlip(slipOf(id, ym, edit));
  });
}
// gambar slip (PNG) untuk diunduh / dibagikan
async function shareSlip(s) {
  try { await document.fonts.ready; } catch {}
  const W = 1080, P = 64, st = s.st, rows = s.earn.length + s.ded.length;
  const H = 640 + rows * 100 + 2 * 120 + 260 + (s.note ? 70 : 0);
  const c = document.createElement("canvas"); c.width = W; c.height = H; const x = c.getContext("2d");
  const T = (t, X, Y, f, col, al = "left") => { x.font = f; x.fillStyle = col; x.textAlign = al; x.fillText(t, X, Y); x.textAlign = "left"; };
  x.fillStyle = "#FFFFFF"; x.fillRect(0, 0, W, H);
  x.fillStyle = "#244547"; x.fillRect(0, 0, W, 210);
  T("Tepi", P, 112, "italic 500 76px Fraunces, Georgia, serif", "#B4D4D6");
  T("PANGANDARAN", P + 4, 156, "800 22px Figtree, sans-serif", "#DCEBEC");
  T("SLIP GAJI", W - P, 108, "800 44px Figtree, sans-serif", "#FFFFFF", "right");
  T(s.per, W - P, 152, "600 26px Figtree, sans-serif", "#DCEBEC", "right");
  // info
  let y = 270; const info = [["Nama", s.name], ["Jabatan", s.title], ["Tanggal transfer", nice(s.payDate)], ["Kehadiran", st.H + " hari"]];
  info.forEach(([l, v], i) => { const X = P + (i % 2) * ((W - 2 * P) / 2), Y = y + Math.floor(i / 2) * 84; T(l.toUpperCase(), X, Y, "700 20px Figtree, sans-serif", "#8A9393"); T(v, X, Y + 38, "700 32px Figtree, sans-serif", "#1C2626"); });
  y += 190;
  x.fillStyle = "#F1F6F6"; x.beginPath(); x.roundRect(P, y, W - 2 * P, 70, 16); x.fill();
  const chips = [["Hadir", st.H], ["Off", st.L], ["Izin", st.I], ["Sakit", st.S], ["Cuti", st.C], ["Telat", st.t15 + st.t30], ...(st.A ? [["Alpa", st.A]] : [])], cw = (W - 2 * P) / chips.length;
  chips.forEach(([l, v], i) => { T(`${l} ${v}`, P + cw * i + cw / 2, y + 45, "700 24px Figtree, sans-serif", "#3F6E72", "center"); });
  y += 120;
  const sect = (title, list, neg, sum, sumLabel) => {
    T(title.toUpperCase(), P, y, "800 22px Figtree, sans-serif", neg ? "#B33A2E" : "#3F6E72"); y += 22;
    for (const e of list) {
      y += 54; T(e[0], P, y, "600 28px Figtree, sans-serif", "#1C2626");
      if (e[1]) T(e[1], P, y + 28, "500 20px Figtree, sans-serif", "#8A9393");
      T(e[2] ? (neg ? "− " : "") + rpN(e[2]) : "–", W - P, y, "700 28px Figtree, sans-serif", neg && e[2] ? "#B33A2E" : "#1C2626", "right");
      y += e[1] ? 46 : 24; x.fillStyle = "#EDF1F0"; x.fillRect(P, y, W - 2 * P, 2);
    }
    y += 52; T(sumLabel, P, y, "800 28px Figtree, sans-serif", "#1C2626"); T(sum ? (neg ? "− " : "") + rpN(sum) : "–", W - P, y, "800 30px Figtree, sans-serif", neg && sum ? "#B33A2E" : "#1C2626", "right"); y += 70;
  };
  sect("Pendapatan", s.earn, false, s.gross, "Total pendapatan");
  sect("Potongan", s.ded, true, s.cut, "Total potongan");
  x.fillStyle = "#244547"; x.beginPath(); x.roundRect(P - 16, y, W - 2 * P + 32, 150, 24); x.fill();
  T("Gaji bersih diterima", P + 16, y + 58, "700 28px Figtree, sans-serif", "#DCEBEC");
  T(rpN(s.total), W - P - 16, y + 64, "800 48px Figtree, sans-serif", "#FFFFFF", "right");
  T(terbilang(s.total), P + 16, y + 112, "italic 500 22px Figtree, sans-serif", "#B4D4D6");
  y += 190;
  if (s.note) { T("Catatan: " + s.note, P, y, "500 22px Figtree, sans-serif", "#4A5553"); y += 60; }
  T("Dibuat otomatis oleh Tepi Absen", P, H - 48, "500 20px Figtree, sans-serif", "#8A9393");
  T("Head Bar · Tepi Pangandaran", W - P, H - 48, "700 20px Figtree, sans-serif", "#3F6E72", "right");
  const blob = await new Promise((r) => c.toBlob(r, "image/png")), name = `slip-gaji-${s.name.split(" ")[0].toLowerCase()}-${s.ym}.png`, file = new File([blob], name, { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: "Slip gaji " + s.per }); } catch (e) { if (e?.name !== "AbortError") fail(e); } return; }
  const u = URL.createObjectURL(blob), a = document.createElement("a"); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 3000); toast("Slip gaji diunduh");
}
$("#hAct").addEventListener("click", (e) => {
  { const nw = e.target.closest("[data-notaw]"); if (nw) { nWeek = nw.dataset.notaw; return; } }
  const ok = e.target.closest("[data-ok]"), no = e.target.closest("[data-no]"), rl = e.target.closest("[data-role]"), c = e.target.closest("[data-cell]");
  if (ok) decide(ok.dataset.ok, "ok"); if (no) decide(no.dataset.no, "no");
  if (rl) { const [id, r] = rl.dataset.role.split("|"); api.setRole(id, r).then(() => toast(r === "remove" ? "Pendaftaran ditolak" : nm(id) + " disetujui"), fail); }
  if (c) openCell(...c.dataset.cell.split("|").reverse());
  const ok2 = e.target.closest("[data-otok]"), no2 = e.target.closest("[data-otno]");
  const sok = e.target.closest("[data-swok]"), sno = e.target.closest("[data-swno]");
  if (sok) swapDecide(sok.dataset.swok, true); if (sno) swapDecide(sno.dataset.swno, false);
  if (ok2) api.set("ot/" + ok2.dataset.otok, { status: "ok", at: api.now() }, true).then(() => toast("Lembur disetujui"), fail);
  if (no2) open(`<h2>Tolak lembur?</h2><label>Alasan (dilihat barista)<input id="otNoN" autofocus></label><div class="acts"><button class="btn" data-close>Batal</button><button class="btn danger" id="otNoOk">Tolak</button></div>`, () => { $("#otNoOk").onclick = () => { api.set("ot/" + no2.dataset.otno, { status: "no", hnote: $("#otNoN").value.trim(), at: api.now() }, true).then(() => toast("Lembur ditolak"), fail); close(); }; });
});
$("#hNow").addEventListener("click", (e) => { const r = e.target.closest("[data-cell]"); if (r) openCell(...r.dataset.cell.split("|").reverse()); });
setInterval(() => { if (view === "hdash" && sheet.hidden) render(); }, 60000);
function decide(rid, st) {
  const r = req[rid]; if (!r) return;
  if (st === "no") {
    open(`<h2>Tolak pengajuan ${esc(nm(r.uid))}?</h2><label>Alasan (dilihat barista)<input id="noN" placeholder="mis. jadwal sudah penuh" autofocus></label><div class="acts"><button class="btn" data-close>Batal</button><button class="btn danger" id="noOk">Tolak</button></div>`, () => {
      $("#noOk").onclick = () => { api.decide(rid, "no", $("#noN").value.trim()).then(() => toast("Pengajuan ditolak"), fail); close(); };
    }); return;
  }
  const ds = workDays(r.from, r.to);
  api.decide(rid, "ok").then(() => toast(`${nm(r.uid)}: ${SL[r.type]} ${ds.length} hari disetujui`), fail);
}

/* rekap absen */
const monthDays = (ym) => { const [y, m] = ym.split("-").map(Number); return Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => ym + "-" + pad(i + 1)); };
const monthTeam = (ds) => allTeam().filter((id) => hr[id]?.active !== false || ds.some((d) => dayOf(id, d)));
function renderHAbsen() {
  const [y, m] = mon.split("-").map(Number); $("#rTitle").textContent = BLN[m - 1] + " " + y;
  $("#legend").innerHTML = ST.map(([k, l]) => `<span><i style="--c:var(--${k})">${k}</i>${l}</span>`).join("");
  const ds = monthDays(mon), t = today(), list = monthTeam(ds);
  if (!list.length) { $("#grid").innerHTML = '<tr><td style="padding:24px;color:var(--mute)">Belum ada barista terdaftar.</td></tr>'; return; }
  const hd = ds.map((d) => `<th class="${isOff(d) ? "off" : ""} ${d === t ? "td" : ""}">${HARI[prs(d).getDay()][0]}<br>${+d.slice(8)}</th>`).join("");
  const rows = list.map((id) => { const c = { H: 0, I: 0, S: 0, C: 0, L: 0, A: 0 }; const cells = ds.map((d) => { const v = dayOf(id, d); if (v && c[v.s] !== undefined) c[v.s]++;
    return `<td class="${isOff(d) ? "off" : ""}"><button class="cell ${lateMin(v, id, d) ? "late" : ""}" data-d="${d}" data-id="${esc(id)}" aria-label="${esc(nm(id))} ${+d.slice(8)}: ${v ? SL[v.s] : "kosong"}"><span${v ? ` style="background:var(--${v.s})"` : ""}>${v ? v.s : ""}</span></button></td>`; }).join("");
    return `<tr><th class="nm" scope="row">${esc(nm(id))}</th>${cells}${ST.map(([k]) => `<td class="tot" style="--c:var(--${k})">${c[k]}</td>`).join("")}</tr>`; }).join("");
  const foot = ds.map((d) => { let n = 0; for (const id of list) if (dayOf(id, d)?.s === "H") n++; return `<td class="${isOff(d) ? "off" : ""}">${n || ""}</td>`; }).join("");
  $("#grid").innerHTML = `<thead><tr><th class="nm">Nama</th>${hd}${ST.map(([k]) => `<th class="tot" style="--c:var(--${k})">${k}</th>`).join("")}</tr></thead><tbody>${rows}</tbody><tfoot><tr><td class="nm">Jumlah hadir</td>${foot}<td colspan="6"></td></tr></tfoot>`;
}
$("#grid").addEventListener("click", (e) => { const b = e.target.closest(".cell"); if (b) openCell(b.dataset.d, b.dataset.id); });
$("#rPrev").onclick = () => { mon = shiftYm(mon, -1); syncSubs(); render(); };
$("#rNext").onclick = () => { mon = shiftYm(mon, 1); syncSubs(); render(); };
function table(sep) {
  const ds = monthDays(mon), list = monthTeam(ds), q = (v) => sep === "," && /[",\n]/.test(v) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v).replace(/[\t\n]/g, " ");
  const out = [["Nama", ...ds.map((d) => +d.slice(8)), ...ST.map((x) => x[1]), "Telat", "Jatah cuti saat ini"].map(q).join(sep)];
  for (const id of list) { const c = count(id, mon); out.push([nm(id), ...ds.map((d) => { const v = dayOf(id, d); return v ? v.s + (tIn(v) ? " " + tIn(v) + (tOut(v) ? "-" + tOut(v) : "") : "") : ""; }), ...ST.map(([k]) => c[k]), c.T, cuti(id).sisa].map(q).join(sep)); }
  return out.join("\n");
}
$("#copyTsv").onclick = () => copy(table("\t"), "Tersalin. Tempel di Google Sheets / Excel.");
$("#dlCsv").onclick = () => download(`absen-${NAMA_KEDAI.toLowerCase().replace(/\s+/g, "-")}-${mon}.csv`, "﻿" + table(","));

async function openCell(d, id) {
  const v = dayOf(id, d), s = shiftOf(id, d), lm = lateMin(v, id, d);
  open(`<h2>${esc(nm(id))}</h2><p class="sub" style="margin-top:-6px">${longD(d)}${s && s !== "off" ? ` · shift ${esc(s.name)} ${esc(s.start)}–${esc(s.end)}` : s === "off" ? " · jadwal libur" : ""}</p>
  ${v && (v.ts || v.geo || v.pic) ? `<div class="detail"><div>Masuk<b>${esc(tIn(v)) || "-"}${lm ? ` <span class="tag" style="--c:var(--acc)">telat ${lm}m</span>` : ""}</b>${v.geo ? `<a href="https://maps.google.com/?q=${+v.geo.lat},${+v.geo.lng}" target="_blank" rel="noopener">${meters(v.geo.dist ?? 0)} dari kafe</a>` : ""}</div><div>Pulang<b>${esc(tOut(v)) || "-"}</b>${v.outGeo ? `<a href="https://maps.google.com/?q=${+v.outGeo.lat},${+v.outGeo.lng}" target="_blank" rel="noopener">${meters(v.outGeo.dist ?? 0)} dari kafe</a>` : ""}</div></div><div class="two" id="pics"></div>` : ""}
  <div class="chips">${ST.map(([k, l]) => `<button class="chip" style="--c:var(--${k})" data-s="${k}" aria-pressed="${v?.s === k}">${k}<small>${l}</small></button>`).join("")}</div>
  <div class="two"><label>Jam masuk<input type="time" id="eIn" value="${esc(tIn(v))}"></label><label>Jam pulang<input type="time" id="eOut" value="${esc(tOut(v))}"></label></div>
  <label>Keterangan<input id="eN" value="${esc(v?.n || "")}" placeholder="opsional"></label>
  <div class="acts">${v ? '<button class="btn danger" id="eClr">Kosongkan</button>' : ""}<button class="btn" data-close>Batal</button><button class="btn pri" id="eOk">Simpan koreksi</button></div>`, () => {
    let sel = v?.s || null;
    pane.querySelector(".chips").onclick = (e) => { const b = e.target.closest(".chip"); if (!b) return; sel = b.dataset.s; pane.querySelectorAll(".chip").forEach((x) => x.setAttribute("aria-pressed", x === b)); };
    $("#eOk").onclick = () => {
      if (!sel) { toast("Pilih status"); return; }
      const inV = $("#eIn").value, outV = $("#eOut").value, data = { uid: id, date: d, ym: ymOf(d), y: d.slice(0, 4), s: sel, n: $("#eN").value.trim(), edited: api.now() };
      if (inV !== tIn(v)) { data.in = inV || null; data.ts = null; }
      if (outV !== tOut(v)) { data.out = outV || null; data.outTs = null; }
      api.set(`att/${id}_${d}`, data, true).then(() => toast("Koreksi tersimpan"), fail); close();
    };
    if (v) $("#eClr").onclick = () => { api.batch([{ del: `att/${id}_${d}` }, { del: `pics/${id}_${d}_in` }, { del: `pics/${id}_${d}_out` }]).catch(fail); close(); };
    if (v?.pic || v?.outPic) (async () => {
      const [a, b] = await Promise.all([v.pic ? api.get(`pics/${id}_${d}_in`).catch(() => null) : null, v.outPic ? api.get(`pics/${id}_${d}_out`).catch(() => null) : null]);
      const box = $("#pics"); if (!box) return;
      const ok = (x) => x?.d && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(x.d);
      box.innerHTML = (ok(a) ? `<figure style="margin:0"><img class="photo" alt="Selfie masuk" src="${a.d}"><figcaption class="calc">Selfie masuk</figcaption></figure>` : "") + (ok(b) ? `<figure style="margin:0"><img class="photo" alt="Selfie pulang" src="${b.d}"><figcaption class="calc">Selfie pulang</figcaption></figure>` : "");
    })();
  });
}

/* jadwal shift */
const weekDays = () => range(jWeek, addD(jWeek, 6));
function shiftOpts(cur) { return `<option value="">—</option>${(cfg.shifts || []).map((s) => `<option value="${esc(s.id)}" ${cur === s.id ? "selected" : ""}>${esc(s.name)}</option>`).join("")}<option value="off" ${cur === "off" ? "selected" : ""}>Libur</option>`; }
function renderJadwal() {
  renderPkTable();
  const ds = weekDays(), tm = schedTeam();
  $("#jTitle").textContent = `${prs(ds[0]).getDate()} ${BLN[prs(ds[0]).getMonth()].slice(0, 3)} – ${nice(ds[6])}`;
  const filled = ds.reduce((n, d) => n + tm.filter((id) => sched[ymOf(d)]?.d?.[d]?.[id]).length, 0), need = ds.filter((d) => !isOff(d)).length * tm.length;
  $("#jSum").textContent = tm.length ? (filled ? `${filled}/${need} terisi · ketuk Ubah di tiap hari untuk mengatur` : "Minggu ini masih kosong. Tekan Acak adil, atau ketuk Ubah di tiap hari.") : "";
  $("#schedList").innerHTML = tm.length ? weekHtml(jWeek, tm, true, true) : '<p class="calc">Belum ada barista aktif atau nama terdaftar.</p>';
}
$("#schedList").addEventListener("click", (e) => {
  const de = e.target.closest("[data-dayedit]"); if (de) return openDayEdit(de.dataset.dayedit);
  const c = e.target.closest("[data-wk]"); if (c) openShiftPick(...c.dataset.wk.split("|"));
});
// atur satu hari sekaligus: tiap barista pilih Pagi / Sore / Libur / kosong
function openDayEdit(d) {
  const tm = schedTeam(), [P, S] = shiftPS(), ym = ymOf(d);
  const cur = (id) => sched[ym]?.d?.[d]?.[id] || "";
  const draw = () => {
    const by = weekRows(d, tm).by, wend = WEEKEND.includes(prs(d).getDay());
    const warn = !by.p.length ? "Belum ada yang shift pagi" : !by.s.length ? "Belum ada yang shift sore" : wend && (by.p.length < 2 || by.s.length < 2) ? "Jumat–Minggu sebaiknya pagi & sore berdua-berdua" : !wend && by.p.length > 1 ? "Senin–Kamis biasanya 1 orang pagi" : "";
    $("#deList").innerHTML = tm.map((id) => { const v = cur(id); return `<div class="pr"><b>${esc(nm(id))}</b><div class="seg4" data-id="${esc(id)}"><button type="button" class="p ${v === P?.id ? "on" : ""}" data-v="${esc(P?.id || "")}">Pagi</button><button type="button" class="s ${v === S?.id ? "on" : ""}" data-v="${esc(S?.id || "")}">Sore</button><button type="button" class="o ${v === "off" ? "on" : ""}" data-v="off">Libur</button><button type="button" class="${!v ? "on" : ""}" data-v="">–</button></div></div>`; }).join("");
    $("#deWarn").textContent = warn;
  };
  const ps = P ? shiftAt(P, d) : null, ss = S ? shiftAt(S, d) : null;
  open(`<h2>${longD(d)}</h2><p class="sub" style="margin-top:-8px">${ps ? `Pagi ${esc(ps.start)}–${esc(ps.end)}` : ""}${ss ? ` · Sore ${esc(ss.start)}–${esc(ss.end)}` : ""}</p><div class="dayed" id="deList"></div><p class="warn" id="deWarn" style="margin:0;color:var(--A);font-size:12.5px;font-weight:700"></p><div class="acts"><button class="btn pri" data-close style="flex:1">Selesai</button></div>`, () => {
    draw();
    $("#deList").onclick = (e) => {
      const b = e.target.closest("[data-v]"), g = e.target.closest("[data-id]"); if (!b || !g) return;
      const id = g.dataset.id, v = b.dataset.v;
      sched[ym] = sched[ym] || { d: {} }; sched[ym].d = sched[ym].d || {}; sched[ym].d[d] = { ...(sched[ym].d[d] || {}), [id]: v };
      draw(); render(); api.set("sched/" + ym, { d: { [d]: { [id]: v } } }, true).catch(fail);
    };
  });
}
// kosongkan jadwal satu minggu
function openReset() {
  const mon = jWeek, tm = schedTeam(), ds = range(mon, addD(mon, 6));
  const n = ds.reduce((k, d) => k + tm.filter((id) => sched[ymOf(d)]?.d?.[d]?.[id]).length, 0);
  if (!n) { toast("Jadwal minggu ini sudah kosong"); return; }
  open(`<h2>Reset jadwal?</h2><p class="sub" style="margin-top:-6px">Semua shift ${wkTitle(mon)} (${n} isian) akan dikosongkan. Piket mingguan tidak ikut terhapus.</p><div class="acts"><button class="btn" data-close>Batal</button><button class="btn danger" id="rsOk">Reset jadwal</button></div>`, () => {
    $("#rsOk").onclick = async () => { const plan = {}; for (const d of ds) { plan[d] = {}; for (const id of tm) if (sched[ymOf(d)]?.d?.[d]?.[id]) plan[d][id] = ""; } close(); try { await applyWeek(mon, plan); toast("Jadwal minggu ini dikosongkan"); } catch (e) { fail(e); } };
  });
}
$("#jMore").onclick = () => open(`<h2>Jadwal ${wkTitle(jWeek)}</h2><div class="shpick"><button data-act="copy"><span style="--c:var(--sea)">Salin dari minggu lalu</span></button><button data-act="text"><span style="--c:var(--sea)">Salin jadwal sebagai teks (WhatsApp)</span></button><button data-act="sheet"><span style="--c:var(--sea)">Salin rumus Google Sheet (otomatis)</span></button><button data-act="reset"><span style="--c:var(--A)">Reset jadwal minggu ini</span></button></div><div class="acts"><button class="btn" data-close>Tutup</button></div>`, () => {
  pane.querySelector(".shpick").onclick = (e) => { const b = e.target.closest("[data-act]"); if (!b) return; const k = b.dataset.act; close(); if (k === "copy") $("#jCopy").click(); else if (k === "text") $("#jShare").click(); else if (k === "sheet") copyJadwalSheet(); else openReset(); };
});
// rumus untuk Google Sheet "jadwal mingguan": minggu ini + minggu depan, diperbarui otomatis oleh Google
async function copyJadwalSheet() {
  try {
    const j = api.mode === "demo" ? { key: "demo", url: "https://contoh/functions/v1/tepi-absen/sheet" } : await api.fn("sheet_info");
    const url = j.url.replace(/\/tepi-absen\/sheet$/, "/tepi-jadwal") + "?key=" + encodeURIComponent(j.key);
    await copy(`=IMPORTDATA("${url}")`, "Rumus jadwal tersalin. Tempel di sel A1 tab kosong di Google Sheet.");
  } catch (er) { fail(er); }
}
$("#jPrev").onclick = () => { jWeek = addD(jWeek, -7); syncSubs(); render(); };
$("#jNext").onclick = () => { jWeek = addD(jWeek, 7); syncSubs(); render(); };
/* ---------- acak jadwal adil ---------- */
// Pola kafe:
// • Senin–Kamis: 1 orang shift pagi (sendiri), sisanya sore, libur digilir 1 hari per orang.
// • Jumat–Minggu: pagi & sore berdua-berdua, pasangan yang sama 3 hari, bergantian tiap minggu (minggu ini pagi → minggu depan sore).
const WEEKEND = [5, 6, 0];
function genWeek(mon, ids, opt) {
  const sh = cfg.shifts || [], P = (sh.find((s) => /pagi/i.test(s.name)) || sh[0])?.id, S = (sh.find((s) => /sore/i.test(s.name)) || sh[1])?.id;
  if (!P || !S || P === S) throw new Error("Butuh 2 shift (Pagi & Sore) di Pengaturan");
  const days = range(mon, addD(mon, 6)), open = days.filter((d) => !isOff(d));
  const we = open.filter((d) => WEEKEND.includes(prs(d).getDay())), wd = open.filter((d) => !WEEKEND.includes(prs(d).getDay()));
  const rnd = (arr) => { const x = [...arr]; for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };
  const raw = (id, d) => sched[ymOf(d)]?.d?.[d]?.[id] || "";
  const away = (id, d) => { const v = isInv(id) ? null : dayOf(id, d); return v && v.s !== "H"; };
  // 1. Jumat–Minggu: kebalikan minggu lalu
  const grp = {}, noHist = [];
  for (const id of ids) { const l = [5, 6, 0].map((g) => raw(id, addD(mon, g === 0 ? -1 : g - 8))).find((x) => x === P || x === S); grp[id] = l === P ? S : l === S ? P : null; if (!grp[id]) noHist.push(id); }
  const half = Math.ceil(ids.length / 2);
  let nP = ids.filter((id) => grp[id] === P).length;
  for (const id of rnd(noHist)) { grp[id] = nP < half ? P : S; if (grp[id] === P) nP++; }
  // jaga berdua-berdua kalau jumlahnya timpang
  while (nP > half) { const x = rnd(ids.filter((id) => grp[id] === P && noHist.includes(id)))[0] || rnd(ids.filter((id) => grp[id] === P))[0]; grp[x] = S; nP--; }
  while (nP < ids.length - half) { const x = rnd(ids.filter((id) => grp[id] === S && noHist.includes(id)))[0] || rnd(ids.filter((id) => grp[id] === S))[0]; grp[x] = P; nP++; }
  // 2. libur Senin–Kamis, satu per hari kalau bisa, tidak sama dengan minggu lalu
  const offDay = {};
  if (opt.libur && wd.length) {
    const used = {};
    for (const id of rnd(ids)) {
      const lastOff = range(addD(mon, -7), addD(mon, -1)).find((d) => raw(id, d) === "off"), same = lastOff ? addD(lastOff, 7) : null;
      const cand = rnd(wd.filter((d) => !away(id, d))).sort((x, y) => (used[x] || 0) - (used[y] || 0) || ((x === same) - (y === same)));
      if (cand[0]) { offDay[id] = cand[0]; used[cand[0]] = (used[cand[0]] || 0) + 1; }
    }
  }
  // 3. Senin–Kamis: 1 pagi. Utamakan yang Jumat–Minggu-nya sore, yang paling jarang pagi, dan bukan habis sore kemarin.
  const cnt = {}; for (const id of ids) cnt[id] = { p: 0, s: 0 };
  for (const id of ids) for (const d of we) if (!away(id, d)) grp[id] === P ? cnt[id].p++ : cnt[id].s++;
  const plan = {};
  let prev = {};
  for (const d of days) {
    plan[d] = {};
    if (isOff(d)) { prev = {}; continue; }
    const isWe = we.includes(d), work = [];
    for (const id of ids) {
      if (away(id, d) || offDay[id] === d) { plan[d][id] = "off"; continue; }
      if (isWe) { plan[d][id] = grp[id]; continue; }
      work.push(id);
    }
    if (!isWe && work.length) {
      const nPg = Math.min(work.length, Math.max(1, +opt.pagiWd || 1));
      const sc = (id) => cnt[id].p + (prev[id] === S ? 0.1 : 0);
      const order = rnd(work).sort((x, y) => sc(x) - sc(y));
      order.forEach((id, i) => { plan[d][id] = i < nPg ? P : S; });
      for (const id of work) plan[d][id] === P ? cnt[id].p++ : cnt[id].s++;
    }
    prev = plan[d];
  }
  return { plan, cnt, P, S };
}
async function applyWeek(mon, plan) {
  const ops = {};
  for (const [d, m] of Object.entries(plan)) { const ym = ymOf(d); ops[ym] = ops[ym] || { d: {} }; ops[ym].d[d] = { ...(ops[ym].d[d] || {}), ...m }; for (const [id, v] of Object.entries(m)) { sched[ym] = sched[ym] || { d: {} }; sched[ym].d = sched[ym].d || {}; (sched[ym].d[d] = sched[ym].d[d] || {})[id] = v; } }
  render();
  await api.batch(Object.entries(ops).map(([ym, data]) => ({ set: "sched/" + ym, data, merge: true })));
}
// pilihan barista yang ikut diacak (nama terdaftar yang sudah daftar tetap terbawa)
const ttlOf = (id) => titleOf(id) || (isInv(id) ? inv[id.slice(4)]?.title || "" : "");
function acakPick(all) {
  const keep = cfg.acakIds || [], invOf = (id) => { const x = Object.values(inv).find((v) => v.uid === id); return x ? "inv:" + x.id : ""; };
  const r = keep.length ? all.filter((id) => keep.includes(id) || keep.includes(invOf(id))) : [];
  return r.length >= 2 ? r : all;
}
function openAcak() {
  const mon = jWeek, ids0 = schedTeam();
  if (ids0.length < 2) { toast("Minimal 2 barista untuk diacak"); return; }
  const filled = range(mon, addD(mon, 6)).some((d) => ids0.some((id) => sched[ymOf(d)]?.d?.[d]?.[id]));
  const sel = new Set(acakPick(ids0));
  if (sel.size < 2) ids0.forEach((id) => sel.add(id));
  open(`<h2>🎲 Acak jadwal adil</h2><p class="sub" style="margin-top:-8px">${prs(mon).getDate()} ${BLN[prs(mon).getMonth()].slice(0, 3)} – ${nice(addD(mon, 6))}</p>
  <div class="rules"><div><b>Senin–Kamis</b><span>1 orang pagi (sendiri), sisanya sore · libur digilir 1 hari per orang</span></div><div><b>Jumat–Minggu</b><span>Pagi & sore berdua-berdua · pasangan bergantian tiap minggu (minggu ini pagi → minggu depan sore)</span></div><div><b>Cuti/izin</b><span>yang sudah disetujui otomatis libur</span></div></div>
  <div><span class="calc">Ikut diacak</span><div class="shpick" id="acIds" style="margin-top:6px">${ids0.map((id) => `<button type="button" class="${sel.has(id) ? "on" : ""}" data-id="${esc(id)}"><span style="--c:${sel.has(id) ? "var(--sea)" : "var(--line)"}">${esc(nm(id))}</span><small>${esc(titleOf(id) || (isInv(id) ? inv[id.slice(4)]?.title || "" : ""))}</small></button>`).join("")}</div></div>
  <label class="tg" style="display:flex;justify-content:space-between;align-items:center;gap:10px"><span>Libur 1 hari per orang (Senin–Kamis)</span><input type="checkbox" id="acLib" ${cfg.acakLibur !== false ? "checked" : ""}></label>
  <label class="tg" style="display:flex;justify-content:space-between;align-items:center;gap:10px"><span>Acak piket juga (sesuai jadwal baru)</span><input type="checkbox" id="acPk" ${cfg.acakPk !== false ? "checked" : ""}></label>
  <label class="tg" style="display:flex;justify-content:space-between;align-items:center;gap:10px"><span>Acak otomatis tiap minggu<br><small class="calc">Jadwal minggu depan dibuat sendiri mulai Kamis kalau masih kosong</small></span><input type="checkbox" id="acAuto" ${cfg.acakAuto !== false ? "checked" : ""}></label>
  ${filled ? '<p class="calc" style="color:var(--terra)">Jadwal minggu ini untuk barista terpilih akan ditimpa.</p>' : ""}
  <div class="acts"><button class="btn" data-close>Batal</button><button class="btn pri" id="acGo">Acak sekarang</button></div>`, () => {
    $("#acIds").onclick = (e) => { const b = e.target.closest("[data-id]"); if (!b) return; const id = b.dataset.id; sel.has(id) ? sel.delete(id) : sel.add(id); b.classList.toggle("on", sel.has(id)); b.querySelector("span").style.setProperty("--c", sel.has(id) ? "var(--sea)" : "var(--line)"); };
    $("#acGo").onclick = async () => {
      const ids = ids0.filter((id) => sel.has(id)); if (ids.length < 2) { toast("Pilih minimal 2 barista"); return; }
      try {
        const lib = $("#acLib").checked, g = genWeek(mon, ids, { libur: lib });
        cfg.acakIds = ids; cfg.acakLibur = lib; cfg.acakAuto = $("#acAuto").checked; saveCfg();
        await applyWeek(mon, g.plan);
        if ($("#acPk")?.checked !== false) { cfg.acakPk = true; applyPiket(mon, genPiket(mon, ids).out); } else { cfg.acakPk = false; saveCfg(); }
        open(`<h2>Jadwal teracak ✓</h2><p class="sub" style="margin-top:-8px">Jumlah shift per orang minggu ini</p><div class="cug" style="grid-template-columns:minmax(0,1fr) 54px 54px 54px"><span></span><span>Pagi</span><span>Sore</span><span>Libur</span>${ids.map((id) => `<div class="cur"><span class="who">${avatar(id, 1)}<b>${esc(nm(id).split(" ")[0])}</b></span><span>${g.cnt[id].p}</span><span>${g.cnt[id].s}</span><span>${Object.values(g.plan).filter((m) => m[id] === "off").length}</span></div>`).join("")}</div><div class="acts"><button class="btn" id="acAgain">Acak ulang</button><button class="btn pri" data-close>Selesai</button></div>`, () => { $("#acAgain").onclick = () => openAcak(); });
      } catch (err) { fail(err); }
    };
  });
}
$("#jAuto").onclick = openAcak;
$("#jImg").onclick = () => shareWeek(jWeek);
// otomatis: mulai Kamis, kalau jadwal minggu depan masih kosong, acak dengan pengaturan terakhir
let autoTried = false;
function autoSched() {
  if (autoTried || role !== "hb" || cfg.acakAuto === false) return;
  const t = today(), dow = prs(t).getDay(); if (![4, 5, 6, 0].includes(dow)) return;
  autoTried = true;
  setTimeout(async () => {
    const mon = addD(monday(today()), 7), all = schedTeam();
    const ids = acakPick(all);
    if (ids.length < 2) return;
    const any = range(mon, addD(mon, 6)).some((d) => all.some((id) => sched[ymOf(d)]?.d?.[d]?.[id]));
    if (any) return;
    try { const g = genWeek(mon, ids, { libur: cfg.acakLibur !== false }); await applyWeek(mon, g.plan); if (cfg.acakPk !== false) applyPiket(mon, genPiket(mon, ids).out); toast(`Jadwal minggu depan (${short(mon)}) sudah diacak otomatis`); } catch (e) { console.error(e); }
  }, 4000);
}
$("#jCopy").onclick = () => {
  const ops = {}; let n = 0;
  for (const d of weekDays()) { const p = addD(d, -7), src = sched[ymOf(p)]?.d?.[p] || {}; for (const id of schedTeam()) if (src[id]) { const ym = ymOf(d); ops[ym] = ops[ym] || { d: {} }; (ops[ym].d[d] = ops[ym].d[d] || {})[id] = src[id]; n++; } }
  if (!n) { toast("Minggu lalu belum ada jadwal"); return; }
  api.batch(Object.entries(ops).map(([ym, data]) => ({ set: "sched/" + ym, data, merge: true }))).then(() => toast("Jadwal minggu lalu disalin"), fail);
};
$("#jShare").onclick = () => {
  let t = `*Jadwal shift ${NAMA_KEDAI}*\n${$("#jTitle").textContent}\n`;
  for (const d of weekDays()) { t += `\n*${short(d)}*\n`; const lines = schedTeam().map((id) => { const s = shiftOf(id, d); return s ? `- ${nm(id)}: ${s === "off" ? "Libur" : `${s.name} ${s.start}–${s.end}`}` : null; }).filter(Boolean); t += (lines.join("\n") || "- belum dijadwalkan") + "\n"; }
  copy(t, "Jadwal tersalin. Tempel di grup WhatsApp.");
};

/* waste head bar */
const bars = (title, map, f, color) => { const e = Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, 6), max = e[0]?.[1] || 1; return e.length ? `<div class="bars"><h3>${title}</h3>${e.map(([k, v]) => `<div class="bar" style="--w:${Math.max(3, (v / max) * 100)}%${color ? ";--bc:" + color : ""}"><span>${esc(k)}</span><b class="num">${f(v)}</b><i></i></div>`).join("")}</div>` : ""; };
function renderHWaste() {
  const [y, m] = wMon.split("-").map(Number); $("#hwTitle").textContent = BLN[m - 1] + " " + y;
  const all = wasteOn(wMon); let tot = 0; const byI = {}, byR = {}, byB = {}, names = new Set();
  for (const i of all) { const c = costOf(i); tot += c; byI[i.name] = (byI[i.name] || 0) + c; byR[i.reason] = (byR[i.reason] || 0) + 1; byB[nm(i.uid)] = (byB[nm(i.uid)] || 0) + 1; names.add(i.name); }
  const kal = all.filter((i) => reasonOf(i.reason) === "Kalibrasi / QC").reduce((a, i) => a + costOf(i), 0), noP = [...names].filter((n) => !priceOf(n) && !wCat(n));
  $("#hwKpi").innerHTML = kpi("trash", "var(--A)", rp(tot), "Total rugi") + kpi("list", "var(--band)", all.length, "Catatan") + kpi("bean", "var(--S)", rp(kal), "Dari kalibrasi") + kpi("tag", "var(--C)", names.size, "Jenis item") + (noP.length ? kpi("warn", "var(--acc)", noP.length, "Item belum ada harga", noP.length) : "");
  $("#hwBars").innerHTML = "<h2>Ringkasan</h2>" + (all.length ? bars("Rugi terbesar per item", byI, rp) + bars("Alasan", byR, (v) => v + "×", "var(--band)") + bars("Dicatat oleh", byB, (v) => v + "×", "var(--C)") : '<p class="calc">Belum ada waste bulan ini.</p>');
  const P = $("#hwPrice"); if (!editing(P)) P.innerHTML = [...names].filter((n) => !wCat(n)).sort().map((n) => `<label class="price"><span style="color:var(--ink)">${esc(n)} <small style="color:var(--mute)">/ ${esc(all.find((i) => i.name === n)?.unit || "")}</small></span><input type="number" min="0" inputmode="numeric" data-p="${esc(n)}" value="${priceOf(n) || ""}" placeholder="Rp" aria-label="Harga ${esc(n)}"></label>`).join("") || '<p class="calc">Harga waste otomatis dari Item List (Purchasing Form). Barang di luar Item List muncul di sini untuk diisi harganya.</p>';
  const byD = {}; for (const i of all) (byD[i.date] = byD[i.date] || []).push(i);
  $("#hwAll").innerHTML = Object.keys(byD).sort().reverse().map((d) => `<div class="grp"><h3><span>${longD(d)}</span><span class="num">${rp(byD[d].reduce((a, i) => a + costOf(i), 0))}</span></h3><ul class="items" style="margin:0">${byD[d].map((i) => `<li class="it"><b>${esc(i.name)} · ${qn(i.qty)} ${esc(i.unit)}</b><small>${esc(i.reason)} · ${esc(nm(i.uid))}${i.note ? " · " + esc(i.note) : ""}</small><span class="rp num">${costOf(i) ? rp(costOf(i)) : ""}</span><button class="x" data-wdel="${esc(i.id)}" aria-label="Hapus">×</button></li>`).join("")}</ul></div>`).join("") || '<p class="calc">Kosong.</p>';
}
$("#hwPrice").addEventListener("change", (e) => { const n = e.target.dataset.p; if (!n) return; cfg.price = { ...(cfg.price || {}), [n.toLowerCase()]: +e.target.value || 0 }; saveCfg(); });
$("#hwAll").addEventListener("click", (e) => { const b = e.target.closest("[data-wdel]"); if (b) api.del("wst/" + b.dataset.wdel).then(() => toast("Dihapus"), fail); });
$("#hwSheet").onclick = async (e) => {
  e.target.disabled = true;
  try {
    const j = api.mode === "demo" ? { key: "demo", url: "https://contoh/functions/v1/tepi-absen/sheet" } : await api.fn("sheet_info");
    const url = j.url.replace(/\/sheet$/, "/waste.csv") + "?key=" + encodeURIComponent(j.key) + "&m=" + wMon;
    await copy(`=IMPORTDATA("${url}")`, `Rumus ${BLN[+wMon.slice(5) - 1]} tersalin. Tempel di sel B4 sheet Waste - Bar.`);
  } catch (er) { fail(er); }
  e.target.disabled = false;
};
$("#hwPrev").onclick = () => { wMon = shiftYm(wMon, -1); syncSubs(); render(); };
$("#hwNext").onclick = () => { wMon = shiftYm(wMon, 1); syncSubs(); render(); };

/* belanja */
const putOrder = (d, items) => { order[d] = { ...(order[d] || {}), items }; render(); api.set("order/" + d, { y: d.slice(0, 4), ym: ymOf(d), items }).catch(fail); };
const oItems = () => structuredClone(order[oDay]?.items || []);
const vPrice = (n) => +(hbc.vprice || {})[n] || 0;
const vName = () => hbc.vendorName || "AGUS / ISAH";
// total nota vendor per hari (diisi head bar dari nota yang dibawa vendor); harga satuan hanya perkiraan
const billOf = (d) => hbc.vbill?.[d] || null;
// belanja vendor yang diinput manual oleh head bar (di luar list belanja barista)
const manOn = (d) => (hbc.vman || []).filter((x) => x.d === d);
const vItemsOn = (d) => (order[d]?.items || []).filter((i) => vMatch(i.name) && +i.qty > 0);
const estOn = (d) => Math.round(vItemsOn(d).reduce((a, i) => a + +i.qty * vPrice(vMatch(i.name).name), 0));
function notaCalc(w) {
  const lines = {}, days = range(w, addD(w, 6));
  for (const d of days) for (const i of vItemsOn(d)) { const v = vMatch(i.name), unit = i.unit || v.unit, k = v.name + "|" + unit; (lines[k] = lines[k] || { name: v.name, unit, qty: 0 }).qty += +i.qty; }
  const items = VENDOR.flatMap((v) => Object.values(lines).filter((l) => l.name === v.name)).map((l) => ({ ...l, qty: Math.round(l.qty * 100) / 100 }));
  const byDay = days.map((d) => {
    const b = billOf(d), man = manOn(d), skip = !!b?.skip, n = skip ? 0 : vItemsOn(d).length, bill = !skip && b && b.total != null ? +b.total : null, mSum = man.reduce((a, x) => a + (+x.total || 0), 0);
    return { d, n, bill, man: man.length, mSum, sum: (bill || 0) + mSum, miss: n > 0 && bill == null, photo: (!skip && b?.photo) || "", est: skip ? 0 : estOn(d) };
  }).filter((x) => x.n || x.bill != null || x.man);
  const missing = byDay.filter((x) => x.miss).length;
  return { from: w, to: addD(w, 6), items, byDay, total: byDay.reduce((a, x) => a + x.sum, 0), est: byDay.reduce((a, x) => a + x.sum + (x.miss ? x.est : 0), 0), missing };
}
const notaOf = notaCalc;
function autoNota() {}
const notaNo = (w) => "RV-" + addD(w, 7).replace(/-/g, "");
const payDay = (w) => addD(w, 7);
const notaTxt = (n, w) => `*Report belanja vendor ${NAMA_KEDAI}*\nVendor: ${vName()}\nPeriode ${nice(n.from)} – ${nice(n.to)}\nDibayar ${longD(payDay(w))}\n\n${n.byDay.map((x) => `• ${longD(x.d)}: ${x.miss ? (x.mSum ? rp(x.mSum) + " + nota belum diisi" : "nota belum diisi") : rp(x.sum)}`).join("\n")}\n\n*Total dibayar ke vendor: ${rp(n.total)}*${n.missing ? `\n(${n.missing} hari nota belum diisi)` : ""}`;
function renderNota() {
  const w = nWeek || doneWeek(), n = notaOf(w), live = w > doneWeek(), C = $("#oNota"), pd = payDay(w);
  C.innerHTML = `<div class="nt-h"><div><h2 style="margin:0">Report vendor mingguan</h2><small>Vendor ${esc(vName())} · untuk purchasing</small></div><div class="nt-nav"><button class="nav" id="ntPrev" aria-label="Minggu sebelumnya">‹</button><button class="nav" id="ntNext" aria-label="Minggu berikutnya" ${live ? "disabled" : ""}>›</button></div></div>
  <div class="nt-per"><span>${dm(n.from)} – ${nice(n.to)}</span><span>${live ? "Minggu berjalan · " : ""}Dibayar ${short(pd)}</span></div>
  ${n.byDay.length ? `<div class="nt-tot"><span>Total dibayar ke vendor</span><b>${rp(n.total)}</b></div>
  ${n.missing ? `<p class="nt-warn">${n.missing} hari nota belum diisi${n.est > n.total ? ` · perkiraan total ${rp(n.est)}` : ""}</p>` : ""}
  <div class="nt-dl">${n.byDay.map((x) => `<button class="nt-day" data-oday="${x.d}"><span><b>${short(x.d)}</b><small>${[x.n ? `${x.n} barang` : "", x.man ? `${x.man} manual` : "", x.photo ? "ada foto nota" : ""].filter(Boolean).join(" · ")}</small></span>${!x.miss ? `<b>${rpN(x.sum)}</b>` : `<i>Isi nota${x.est ? `<small>± ${rpN(x.est)}</small>` : ""}</i>`}${PYI.chev}</button>`).join("")}</div>
  ${n.items.length ? `<details class="nt-days"><summary>Barang dipesan minggu ini · ${n.items.length} jenis</summary>${n.items.map((i) => `<div><span>${esc(i.name)}</span><span></span><b>${qn(i.qty)} ${esc(i.unit)}</b></div>`).join("")}</details>` : ""}` : '<div class="nt-empty"><i>🧾</i><span>Belum ada belanja vendor minggu ini.</span></div>'}
  <div class="nt-act"><button class="btn" id="ntPrice">Atur harga</button><button class="btn pri" id="ntPdf" ${n.byDay.length ? "" : "disabled"}>Kirim ke purchasing</button></div>
  <div class="nt-act2"><button class="linkbtn" id="ntMan">＋ Input belanja manual</button>${n.byDay.length ? `<button class="linkbtn" id="ntCopy">Salin sebagai teks</button>` : ""}</div>`;
  $("#ntMan").onclick = () => openManBill(today() >= n.from && today() <= n.to ? today() : n.from);
  $("#ntPrev").onclick = () => { nWeek = addD(w, -7); syncSubs(); render(); };
  $("#ntNext").onclick = () => { if (live) return; nWeek = addD(w, 7); syncSubs(); render(); };
  $("#ntPrice").onclick = openVPrice;
  $("#ntPdf").onclick = (e) => notaImg(w, e.target);
  C.querySelectorAll("[data-oday]").forEach((b) => (b.onclick = () => { goO(b.dataset.oday); scrollTo({ top: 0, behavior: "smooth" }); }));
  if ($("#ntCopy")) $("#ntCopy").onclick = () => copy(notaTxt(n, w), "Report tersalin. Tempel di chat purchasing.");
}
// kartu nota vendor untuk tanggal yang sedang dibuka di menu Belanja
let billBlob = null;
function renderBill() {
  const C = $("#oBill"), d = oDay, b = billOf(d), n = vItemsOn(d).length, est = estOn(d), man = manOn(d);
  if (editing(C)) return;
  C.hidden = !n && !b && !man.length;
  if (C.hidden) return;
  const manHtml = man.length ? `<div class="bl-man"><span class="lbl">Belanja manual</span>${man.map((x) => `<div><span><b>${rpN(x.total)}</b><small>${esc(x.note || "Tanpa keterangan")}</small></span><button class="iconbtn" data-medit="${esc(x.id)}" aria-label="Ubah">✎</button></div>`).join("")}</div>` : "";
  if (!n && !b) { C.innerHTML = `<div class="bl-h"><div><h2 style="margin:0">Belanja vendor ${esc(short(d))}</h2><small>${esc(vName())} · input manual</small></div><span class="tag st-ok">${rp(man.reduce((a, x) => a + (+x.total || 0), 0))}</span></div>${manHtml}<button class="linkbtn" id="blMan" style="justify-self:start">＋ Tambah belanja manual</button>`; manBind(C, d); return; }
  if (b?.skip) { C.innerHTML = `<div class="bl-h"><div><h2 style="margin:0">Nota vendor ${esc(short(d))}</h2><small>Ditandai tidak ada kiriman / digabung ke hari lain · tidak masuk report</small></div><span class="tag">Dilewati</span></div><button class="linkbtn" id="blUn" style="justify-self:start">Batalkan, isi nota hari ini</button>`; $("#blUn").onclick = () => { const m = { ...(hbc.vbill || {}) }; delete m[d]; hbc.vbill = m; saveHb(); }; return; }
  C.innerHTML = `<div class="bl-h"><div><h2 style="margin:0">Nota vendor ${esc(short(d))}</h2><small>${esc(vName())} · ${n} barang dipesan${est ? ` · perkiraan ± ${rp(est)}` : ""}</small></div>${b?.total != null ? '<span class="tag st-ok">Terisi</span>' : '<span class="tag st-wait">Belum</span>'}</div>
  <label>Total di nota vendor<span class="unit" style="width:100%"><span>Rp</span><input type="number" min="0" step="500" inputmode="numeric" id="blTot" value="${b?.total ?? ""}" placeholder="mis. 187500" style="flex:1;width:auto"></span></label>
  <div class="bl-ph" id="blPh">${b?.photo ? '<span class="calc">Memuat foto nota…</span>' : ""}</div>
  <div class="bl-act"><label class="btn" for="blF">${b?.photo ? "Ganti foto" : "📷 Foto nota"}</label><input type="file" id="blF" accept="image/*" capture="environment" hidden><button class="btn pri" id="blOk">Simpan nota</button></div>
  ${manHtml}
  <div class="nt-act2">${b?.total == null ? `<button class="linkbtn" id="blSkip" style="font-size:13px">Tidak ada kiriman / digabung</button>` : "<span></span>"}<button class="linkbtn" id="blMan" style="font-size:13px">＋ Belanja manual</button></div>`;
  manBind(C, d);
  if ($("#blSkip")) $("#blSkip").onclick = () => { const m = { ...(hbc.vbill || {}) }; m[d] = { skip: true, t: Date.now() }; hbc.vbill = m; saveHb(); toast(`${short(d)} tidak masuk report`); };
  billBlob = null;
  if (b?.photo) api.kasUrl(b.photo).then((u) => { const P = $("#blPh"); if (P && oDay === d) P.innerHTML = `<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="Foto nota vendor"></a>`; }).catch(() => { const P = $("#blPh"); if (P) P.innerHTML = '<span class="calc">Foto nota tidak bisa dimuat</span>'; });
  $("#blF").onchange = async (e) => { const f = e.target.files?.[0]; if (!f) return; try { billBlob = await compressImg(f); $("#blPh").innerHTML = `<img src="${URL.createObjectURL(billBlob)}" alt="Foto nota baru"><small class="calc">Foto baru, ketuk Simpan nota</small>`; } catch (er) { billBlob = null; toast(er.message); } };
  $("#blOk").onclick = async (e) => {
    const v = $("#blTot").value.trim(); if (v === "" && !billBlob) { $("#blTot").focus(); toast("Isi total nota dulu"); return; }
    e.target.disabled = true;
    try {
      let photo = b?.photo || "";
      if (billBlob) { photo = `nota/${d}-${Date.now().toString(36)}.jpg`; await api.kasUpload(photo, billBlob); }
      const m = { ...(hbc.vbill || {}) }; m[d] = { total: v === "" ? null : Math.max(0, Math.round(+v || 0)), photo, t: Date.now() }; hbc.vbill = m; saveHb(); billBlob = null;
      toast(`Nota ${short(d)} tersimpan`);
    } catch (er) { fail(er); }
    e.target.disabled = false;
  };
}
function manBind(C, d) {
  const b = C.querySelector("#blMan"); if (b) b.onclick = () => openManBill(d);
  C.querySelectorAll("[data-medit]").forEach((x) => (x.onclick = () => openManBill(d, x.dataset.medit)));
}
function openManBill(d, id) {
  const ex = id ? (hbc.vman || []).find((x) => x.id === id) : null; let blob = null;
  open(`<h2>${ex ? "Ubah" : "Input"} belanja vendor manual</h2><p class="sub" style="margin-top:-6px">Untuk belanja ke ${esc(vName())} yang tidak lewat list belanja barista. Ikut dijumlah di report mingguan.</p>
  <label>Tanggal<input type="date" id="mbD" value="${ex?.d || d}"></label>
  <label>Total belanja<span class="unit" style="width:100%"><span>Rp</span><input type="number" min="0" step="500" inputmode="numeric" id="mbT" value="${ex?.total ?? ""}" placeholder="mis. 85000" style="flex:1;width:auto"></span></label>
  <label>Barang yang dibeli<textarea id="mbN" rows="3" placeholder="mis. Lemon 2 kg, Pisang 1 ikat">${esc(ex?.note || "")}</textarea></label>
  <div class="bl-ph" id="mbPh"></div>
  <div class="bl-act"><label class="btn" for="mbF">${ex?.photo ? "Ganti foto" : "📷 Foto nota"}</label><input type="file" id="mbF" accept="image/*" capture="environment" hidden><button class="btn pri" id="mbOk">Simpan</button></div>
  ${ex ? '<button class="linkbtn" id="mbDel" style="justify-self:start;color:var(--A)">Hapus belanja ini</button>' : ""}`, () => {
    if (ex?.photo) api.kasUrl(ex.photo).then((u) => { const P = $("#mbPh"); if (P) P.innerHTML = `<img src="${esc(u)}" alt="Foto nota">`; }).catch(() => {});
    $("#mbF").onchange = async (e) => { const f = e.target.files?.[0]; if (!f) return; try { blob = await compressImg(f); $("#mbPh").innerHTML = `<img src="${URL.createObjectURL(blob)}" alt="Foto nota baru">`; } catch (er) { blob = null; toast(er.message); } };
    $("#mbOk").onclick = async (e) => {
      const dd = $("#mbD").value, t = $("#mbT").value.trim();
      if (!dd) { toast("Pilih tanggal dulu"); return; } if (t === "" || !(+t > 0)) { $("#mbT").focus(); toast("Isi total belanja dulu"); return; }
      e.target.disabled = true;
      try {
        let photo = ex?.photo || "";
        if (blob) { photo = `nota/${dd}-m${Date.now().toString(36)}.jpg`; await api.kasUpload(photo, blob); }
        const row = { id: ex?.id || "m" + Date.now().toString(36), d: dd, total: Math.round(+t), note: $("#mbN").value.trim().slice(0, 300), photo, t: Date.now() };
        hbc.vman = [...(hbc.vman || []).filter((x) => x.id !== row.id), row]; saveHb(); close(); toast(`Belanja manual ${short(dd)} tersimpan`);
      } catch (er) { fail(er); e.target.disabled = false; }
    };
    if ($("#mbDel")) $("#mbDel").onclick = () => { hbc.vman = (hbc.vman || []).filter((x) => x.id !== id); saveHb(); close(); toast("Belanja manual dihapus"); };
  });
}
function openVPrice() {
  open(`<h2>Harga perkiraan</h2><p class="sub" style="margin-top:-6px">Hanya untuk perkiraan sebelum nota diisi. Total yang dibayar selalu dari nota vendor.</p>
  <label>Nama vendor<input id="vpName" value="${esc(vName())}" placeholder="AGUS / ISAH"></label>
  <div class="vp-list">${VENDOR.map((v) => `<label class="vp"><span>${esc(v.name)}<small>per ${esc(v.unit)}</small></span><span class="unit">Rp <input type="number" min="0" step="500" inputmode="numeric" data-vp="${esc(v.name)}" value="${vPrice(v.name) || ""}" placeholder="0"></span></label>`).join("")}</div>
  <div class="acts"><button class="btn pri" id="vpOk" style="flex:1">Simpan</button></div>`, () => {
    $("#vpOk").onclick = () => { const m = { ...(hbc.vprice || {}) }; pane.querySelectorAll("[data-vp]").forEach((i) => { const x = Math.max(0, Math.round(+i.value || 0)); if (x) m[i.dataset.vp] = x; else delete m[i.dataset.vp]; }); hbc.vprice = m; hbc.vendorName = $("#vpName").value.trim() || "AGUS / ISAH"; saveHb(); close(); toast("Tersimpan"); };
  });
}
// report vendor sebagai gambar PNG (dikirim ke purchasing lewat WhatsApp)
async function notaImg(w, btn) {
  const n = notaOf(w); if (!n.items.length) return; if (btn) btn.disabled = true;
  try {
    try { await document.fonts.ready; } catch {}
    const days = n.byDay || [], S = 2, W = 1080, P = 64, RH = 78, head = 250, top = head + 150, H = top + 60 + Math.max(1, days.length) * RH + 230;
    const cv = document.createElement("canvas"); cv.width = W * S; cv.height = H * S; const c = cv.getContext("2d"); c.scale(S, S);
    const F = (wt, sz, fam = "Figtree") => (c.font = `${wt} ${sz}px ${fam}, system-ui, sans-serif`);
    const T = (t, x, y, al = "left", col = "#1C2626") => { c.fillStyle = col; c.textAlign = al; c.fillText(t, x, y); };
    const money = (x) => "Rp " + Math.round(x).toLocaleString("id-ID");
    const rr = (x, y, w, h, r, col) => { c.fillStyle = col; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); };
    c.fillStyle = "#fff"; c.fillRect(0, 0, W, H);
    const g = c.createLinearGradient(0, 0, W, head); g.addColorStop(0, "#3F6E72"); g.addColorStop(1, "#16302F"); c.fillStyle = g; c.fillRect(0, 0, W, head);
    F("italic 500", 64, "Fraunces"); T("Tepi", P, 112, "left", "#DCEBEC");
    F(800, 17); c.letterSpacing = "6px"; T("PANGANDARAN", P + 2, 148, "left", "#B4D4D6"); c.letterSpacing = "0px";
    F(800, 34); T("REPORT BELANJA VENDOR", W - P, 100, "right", "#fff");
    F(600, 22); T(notaNo(w), W - P, 140, "right", "#DCEBEC"); T(`${nice(n.from)} – ${nice(n.to)}`, W - P, 174, "right", "#DCEBEC");
    const info = [["UNTUK", "Purchasing"], ["VENDOR", vName()], ["DIBAYAR", longD(payDay(w))]];
    info.forEach(([k, v], i) => { const x = P + i * 330; F(800, 15); c.letterSpacing = "2px"; T(k, x, head + 52, "left", "#7E8989"); c.letterSpacing = "0px"; F(700, 23); let t = v; while (c.measureText(t).width > 310 && t.length > 4) t = t.slice(0, -2); T(t === v ? v : t + "…", x, head + 88); });
    let y = top; rr(P, y, W - 2 * P, 56, 14, "#EEF5F5"); F(800, 16); c.letterSpacing = "1.5px";
    T("TANGGAL", P + 20, y + 35, "left", "#465151"); T("BARANG", 720, y + 35, "right", "#465151"); T("JUMLAH", W - P - 20, y + 35, "right", "#465151");
    c.letterSpacing = "0px"; y += 56;
    if (!days.length) { F(600, 22); T("Tidak ada belanja vendor minggu ini", P + 20, y + RH / 2 + 8, "left", "#7E8989"); y += RH; }
    for (const x of days) {
      const cy = y + RH / 2 + 9;
      F(700, 25); T(longD(x.d), P + 20, cy); F(500, 22); T(x.n ? `${x.n} barang${x.man ? " + manual" : ""}` : "manual", 720, cy, "right", "#7E8989");
      if (!x.miss) { F(800, 25); T(money(x.sum), W - P - 20, cy, "right"); } else { F(700, 21); T("nota belum diisi", W - P - 20, cy, "right", "#B9472F"); }
      y += RH; c.fillStyle = "#E3ECEC"; c.fillRect(P, y - 1, W - 2 * P, 1.5);
    }
    y += 30; rr(P, y, W - 2 * P, 100, 20, "#244547");
    F(700, 22); T(`Total dibayar ke vendor · ${days.length} hari`, P + 30, y + 60, "left", "#DCEBEC");
    F(800, 42); T(money(n.total), W - P - 30, y + 65, "right", "#fff");
    y += 100 + 52; F(500, 17); T(n.missing ? `${n.missing} hari nota belum diisi · total belum lengkap` : "Total sesuai nota vendor · dibuat otomatis oleh Tepi Absen", W / 2, y, "center", n.missing ? "#B9472F" : "#9AA3A3");
    const blob = await new Promise((ok) => cv.toBlob(ok, "image/png")), name = `Report vendor ${notaNo(w)}.png`, f = new File([blob], name, { type: "image/png" });
    if (w <= doneWeek() && !n.missing && !hbc.vnota?.[w]?.dl) { hbc.vnota = { ...(hbc.vnota || {}), [w]: { dl: Date.now(), total: n.total } }; saveHb(); }
    if (touch && navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f], title: name }); } catch (e) { if (e?.name !== "AbortError") throw e; } }
    else { const u = URL.createObjectURL(blob), a = document.createElement("a"); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); }
    toast("Report vendor siap dikirim ke purchasing");
  } catch (e) { fail(e); }
  if (btn) btn.disabled = false;
}
function renderHBelanja() {
  renderNota(); renderBill();
  const subs2 = Object.values(shop).filter((s) => s.date === oDay).sort((a, b) => (a.t || 0) - (b.t || 0));
  $("#oShop").hidden = !subs2.length;
  $("#oShop").innerHTML = `<h2>Kiriman barista <small>${subs2.length} list</small></h2>` + subs2.map((s) => `<div class="al" style="grid-template-columns:36px minmax(0,1fr)"><span>${avatar(s.uid, 1)}</span><div><b>${esc(nm(s.uid))} · ${s.items.length} barang · ${s.t ? hm(s.t) : ""}</b><small>${s.sent?.head === "ok" ? "✓ WA head bar" : "✗ WA head bar"} · ${s.sent?.vendor === "ok" ? "✓ grup vendor" : esc(s.sent?.vendor || "")}${s.note ? " · " + esc(s.note) : ""}</small></div></div>`).join("");
  $("#oVendor").hidden = !cfg.vendorGroup;
  $("#oTitle").textContent = short(oDay) + " " + oDay.slice(0, 4); const diff = Math.round((prs(oDay) - prs(today())) / 864e5);
  $("#oRel").textContent = "Belanja · " + (diff === 0 ? "hari ini" : diff === -1 ? "kemarin" : diff === 1 ? "besok" : diff < 0 ? -diff + " hari lalu" : diff + " hari lagi"); $("#oPick").value = oDay;
  const items = order[oDay]?.items || [], done = items.filter((i) => i.done), tot = items.reduce((a, i) => a + (+i.price || 0), 0), totD = done.reduce((a, i) => a + (+i.price || 0), 0);
  $("#oKpi").innerHTML = kpi("ok", "var(--H)", done.length + "/" + items.length, "Sudah dibeli") + kpi("tag", "var(--band)", rp(tot), "Perkiraan" + (totD ? " · terbeli " + rp(totD) : ""));
  const L = $("#oList");
  if (!editing(L)) {
    if (!items.length) L.innerHTML = '<p class="empty">Belum ada belanjaan untuk tanggal ini.</p>';
    else { const g = {}; for (const i of items) (g[i.where || "Lainnya"] = g[i.where || "Lainnya"] || []).push(i);
      L.innerHTML = Object.entries(g).map(([w, arr]) => `<div class="grp"><h3><span>${esc(w)}</span><span class="num">${rp(arr.reduce((a, i) => a + (+i.price || 0), 0))}</span></h3><ul class="items" style="margin:0">${arr.map((i) => `<li class="it ob ${i.done ? "done" : ""}" data-id="${esc(i.id)}"><input type="checkbox" class="ck" ${i.done ? "checked" : ""} aria-label="Sudah dibeli ${esc(i.name)}"><b>${esc(i.name)}${i.by ? `<span class="byt">${esc(i.by)}</span>` : ""}</b><small>${qn(i.qty)} ${esc(i.unit)}${i.note ? " · " + esc(i.note) : ""}</small><input class="pr num" type="number" min="0" inputmode="numeric" value="${+i.price || ""}" placeholder="Rp" aria-label="Harga ${esc(i.name)}"><button class="x" data-del="${esc(i.id)}" aria-label="Hapus ${esc(i.name)}">×</button></li>`).join("")}</ul></div>`).join(""); }
  }
  const ym = ymOf(oDay), [y, m] = ym.split("-").map(Number); let sum = 0, cnt = 0; const byW = {};
  for (const d in order) if (d.startsWith(ym)) for (const i of order[d].items || []) if (i.done) { sum += +i.price || 0; cnt++; byW[i.where || "Lainnya"] = (byW[i.where || "Lainnya"] || 0) + (+i.price || 0); }
  $("#oMonth").innerHTML = `<h2>Belanja ${BLN[m - 1]} ${y} <small>${cnt} barang terbeli</small></h2><div><b style="font-size:26px;font-weight:800">${rp(sum)}</b><p class="calc">Total barang yang sudah dicentang dibeli</p></div>${bars("Per tempat beli", byW, rp, "var(--band)")}`;
}
const goO = (d) => { oDay = d; syncSubs(); render(); };
$("#oDPrev").onclick = () => goO(addD(oDay, -1)); $("#oDNext").onclick = () => goO(addD(oDay, 1)); $("#oPick").onchange = (e) => { if (e.target.value) goO(e.target.value); };
$("#oAdd").onclick = () => { const name = $("#oItem").value.trim(); if (!name) { $("#oItem").focus(); toast("Isi nama barang dulu"); return; }
  putOrder(oDay, [...oItems(), { id: newId(), name, qty: +$("#oQty").value || 0, unit: $("#oUnit").value, where: $("#oWhere").value.trim(), price: +$("#oPrice").value || 0, done: false, t: Date.now() }]); $("#oItem").value = ""; $("#oPrice").value = ""; $("#oQty").value = 1; $("#oItem").focus(); };
$("#oItem").onchange = () => { const n = $("#oItem").value.trim().toLowerCase(); for (const d of Object.keys(order).sort().reverse()) { const f = (order[d].items || []).find((x) => x.name.toLowerCase() === n); if (f) { $("#oUnit").value = f.unit; if (!$("#oWhere").value) $("#oWhere").value = f.where || ""; break; } } };
$("#oList").addEventListener("click", (e) => { const b = e.target.closest("[data-del]"); if (b) putOrder(oDay, oItems().filter((i) => i.id !== b.dataset.del)); });
$("#oList").addEventListener("change", (e) => { const r = e.target.closest("[data-id]"); if (!r) return; const items = oItems(), it = items.find((i) => i.id === r.dataset.id); if (!it) return; if (e.target.classList.contains("ck")) it.done = e.target.checked; else it.price = +e.target.value || 0; e.target.blur(); putOrder(oDay, items); });
$("#oPrev").onclick = () => { const prev = Object.keys(order).filter((d) => d < oDay).sort().pop(), src = prev ? (order[prev].items || []).filter((i) => !i.done) : []; if (!src.length) { toast("Tidak ada sisa belanjaan sebelumnya"); return; }
  const items = oItems(), have = new Set(items.map((i) => i.name.toLowerCase())); let n = 0; for (const i of src) if (!have.has(i.name.toLowerCase())) { items.push({ ...i, id: newId(), done: false, t: Date.now() }); n++; } putOrder(oDay, items); toast(n + " barang diambil dari " + nice(prev)); };
$("#oVendor").onclick = async () => { const b = $("#oVendor"); b.disabled = true; try { const j = await api.fn("vendor_send", { date: oDay }); toast(`${j.count} barang terkirim ke ${cfg.vendorGroupName || "grup vendor"}`); } catch (e) { toast(e.message); } b.disabled = false; };
$("#oCopy").onclick = () => { const items = order[oDay]?.items || []; if (!items.length) { toast("Daftar masih kosong"); return; } const g = {}; for (const i of items) (g[i.where || "Lainnya"] = g[i.where || "Lainnya"] || []).push(i);
  let t = `*Belanja ${NAMA_KEDAI}*\n${longD(oDay)}\n`; for (const w in g) t += `\n*${w}*\n` + g[w].map((i) => `${i.done ? "✓" : "-"} ${i.name} ${qn(i.qty)} ${i.unit}${i.price ? " (" + rp(i.price) + ")" : ""}`).join("\n") + "\n";
  copy(t + `\nTotal perkiraan: ${rp(items.reduce((a, i) => a + (+i.price || 0), 0))}`, "Daftar tersalin. Tempel di WhatsApp."); };

/* tim & pengaturan */
const appUrl = () => location.origin + location.pathname;
function inviteHtml() { return `<h2>Ajak barista bergabung</h2><ol class="steps"><li>Kirim alamat ini ke barista: <b>${esc(appUrl())}</b></li><li>Barista membuka alamat itu, pilih <b>Daftar barista</b>, isi <b>nama lengkap</b> dan nomor WhatsApp, lalu masukkan kode yang dikirim ke WhatsApp-nya.</li><li>Kalau namanya ada di <b>Nama terdaftar</b> (huruf besar/kecil bebas), akunnya <b>langsung aktif</b>. Kalau tidak, namanya muncul di tab Tim sebagai <b>menunggu persetujuan</b>.</li><li>Atur tanggal mulai kerja supaya jatah cutinya benar. Sarankan barista memasang aplikasi ke layar utama HP.</li></ol><button class="btn" id="copyLink">Salin alamat aplikasi</button>`; }
document.addEventListener("click", (e) => { if (e.target.id === "copyLink") copy(appUrl(), "Alamat aplikasi tersalin"); });
$("#inviteHelp").onclick = () => open(inviteHtml() + '<div class="acts"><button class="btn pri" data-close>Mengerti</button></div>');
/* ---------- nama terdaftar (undangan) ---------- */
const invKey = (n) => String(n || "").trim().replace(/\s+/g, " ").toLowerCase();
const titleOf = (uid) => Object.values(inv).find((x) => x.uid === uid)?.title || "";
const TITLES = ["Head Bar", "Senior Barista", "Junior Barista", "Barista"];
function renderInv() {
  const L = Object.values(inv).sort((a, b) => TITLES.indexOf(a.title) - TITLES.indexOf(b.title) || a.name.localeCompare(b.name));
  $("#tInv").innerHTML = L.length ? L.map((x) => `<div class="invrow"><span class="av" style="--h:${[...x.id].reduce((s, c) => (s * 31 + c.charCodeAt(0)) % 360, 0)}">${esc(x.name.split(" ").slice(0, 2).map((w) => w[0]).join("").toUpperCase())}</span><span><b>${esc(x.name)}</b><small>${esc(x.title)} · ${x.uid ? '<span class="st ok">✓ Terhubung</span>' : '<span class="st wait">Belum daftar</span>'}</small></span><button class="x" data-invdel="${esc(x.id)}" aria-label="Hapus ${esc(x.name)}">×</button></div>`).join("") : '<p class="calc" style="padding:14px">Belum ada nama terdaftar.</p>';
}
$("#tInv").addEventListener("click", (e) => {
  const b = e.target.closest("[data-invdel]"); if (!b) return; const x = inv[b.dataset.invdel];
  open(`<h2>Hapus ${esc(x.name)} dari daftar?</h2><p class="sub" style="margin-top:-6px">${x.uid ? "Akun barista yang sudah tersambung tetap ada di tim." : "Kalau nanti mendaftar, ia harus disetujui manual."}</p><div class="acts"><button class="btn" data-close>Batal</button><button class="btn danger" id="invDelOk">Hapus</button></div>`, () => {
    $("#invDelOk").onclick = async () => { try { await api.del("invite/" + x.id); delete inv[x.id]; close(); render(); } catch (err) { fail(err); } };
  });
});
$("#invAdd").onclick = () => open(`<h2>Tambah nama barista</h2><p class="sub" style="margin-top:-6px">Saat daftar lewat WhatsApp, barista harus mengetik nama lengkap ini supaya langsung tersambung.</p><label>Nama lengkap<input id="invN" maxlength="60" autocomplete="off" placeholder="mis. Dandi Reynaldi"></label><label>Jabatan<select id="invT">${TITLES.map((t) => `<option>${t}</option>`).join("")}</select></label><div class="acts"><button class="btn" data-close>Batal</button><button class="btn pri" id="invOk">Simpan</button></div>`, () => {
  $("#invOk").onclick = async () => {
    const n = $("#invN").value.trim().replace(/\s+/g, " "), k = invKey(n);
    if (n.length < 2) { toast("Isi nama lengkap"); return; }
    if (inv[k]) { toast("Nama itu sudah ada"); return; }
    try { await api.set("invite/" + k, { name: n, title: $("#invT").value }); inv[k] = { id: k, name: n, title: $("#invT").value, uid: null }; close(); render(); toast("Nama tersimpan"); } catch (err) { fail(err); }
  };
});
function renderHTim() {
  renderInv();
  const ids = allTeam(), ym = ymOf(today());
  const pend = pendingStaff();
  $("#tPending").hidden = !pend.length;
  $("#tPending").innerHTML = `<h2>Menunggu persetujuan <small>${pend.length} orang</small></h2><ul class="team">${pend.map((id) => `<li><div class="who">${avatar(id)}<div><b>${esc(nm(id))}</b><br><small>${esc(people[id]?.email || "")}</small></div></div><span style="display:flex;gap:6px"><button class="btn danger" data-role="${esc(id)}|remove" style="min-height:38px">Tolak</button><button class="btn pri" data-role="${esc(id)}|barista" style="min-height:38px">Setujui</button></span></li>`).join("")}</ul>`;
  $("#tSub").textContent = `${ids.filter((id) => hr[id]?.active !== false).length} aktif` + (pend.length ? ` · ${pend.length} menunggu persetujuan` : "") + (ids.some((id) => hr[id]?.active === false) ? ` · ${ids.filter((id) => hr[id]?.active === false).length} nonaktif` : "");
  $("#tPaneTim").hidden = tTab !== "tim"; $("#tPaneSet").hidden = tTab !== "set";
  $("#tSeg").querySelectorAll("button").forEach((b) => b.setAttribute("aria-selected", b.dataset.t === tTab));
  $("#tList").hidden = !ids.length && !!pend.length;
  $("#tList").innerHTML = ids.length ? ids.map((id) => { const cu = cuti(id), off = hr[id]?.active === false;
    return `<button class="mrow ${off ? "off" : ""}" data-edit="${esc(id)}">${avatar(id)}<span><b>${esc(nm(id))}${titleOf(id) ? `<span class="ttl">${esc(titleOf(id))}</span>` : ""}</b>${hr[id]?.start ? `<small>Mulai ${nice(cu.start)}${off ? " · nonaktif" : ""}</small>` : '<small class="need">Atur tanggal mulai kerja</small>'}</span><span class="q ${cu.sisa < 0 ? "neg" : ""}">${cu.sisa}<small>hari cuti</small></span><svg class="chev" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button>`; }).join("") : `<div style="padding:14px 0">${inviteHtml()}</div>`;
  if (document.activeElement !== $("#cfgJam")) $("#cfgJam").value = cfg.jam || "";
  if (document.activeElement !== $("#cfgTol")) $("#cfgTol").value = cfg.tol ?? 5;
  if (document.activeElement !== $("#cfgRad")) $("#cfgRad").value = cfg.rad || 100;
  $("#cfgGeoOn").checked = !!cfg.geoOn; $("#cfgPicOn").checked = !!cfg.picOn; $("#cfgQrOn").checked = !!cfg.qrOn;
  if (document.activeElement !== $("#cfgHbWa")) $("#cfgHbWa").value = showWa(cfg.hbWa);
  if (document.activeElement !== $("#cfgOtRate")) $("#cfgOtRate").value = otRate();
  if (document.activeElement !== $("#cfgRemindAt")) $("#cfgRemindAt").value = cfg.remindAt || "20:00";
  for (const [id, k, dv] of [["cfgTmrAt", "tmrAt", "19:00"], ["cfgReportAt", "reportAt", "08:00"], ["cfgLateAfter", "lateAfter", 15], ["cfgMissAt", "missAt", "17:30"], ["cfgOffAt", "offAt", "08:00"]]) if (document.activeElement !== $("#" + id)) $("#" + id).value = cfg[k] ?? dv;
  $("#cfgTmrOn").checked = cfg.tmrOn !== false; $("#cfgLateOn").checked = cfg.lateOn !== false; $("#cfgMissOn").checked = cfg.missOn !== false; $("#cfgOffOn").checked = cfg.offOn !== false; $("#cfgReportOn").checked = cfg.reportOn !== false; $("#cfgSoBuy").checked = cfg.soToBuy !== false;
  $("#cfgKgName").textContent = cfg.kasGroup ? (cfg.kasGroupName || cfg.kasGroup) : "belum dipilih";
  $("#cfgKasOn").closest(".sgroup").hidden = !FEAT_KAS; $("#cfgKasOn").checked = cfg.kasOn !== false; $("#cfgKasFonnte").checked = cfg.kasFonnte === true; $("#cfgKasPhoto").hidden = cfg.kasFonnte !== true; $("#cfgKasRecap").checked = cfg.kasRecapOn !== false; $("#cfgBdayOn").checked = cfg.bdayOn !== false;
  $("#cfgVgName").textContent = cfg.vendorGroup ? (cfg.vendorGroupName || cfg.vendorGroup) : "belum dipilih";
  $("#cfgVendorAuto").checked = cfg.vendorAuto !== false; $("#cfgRemindOn").checked = cfg.remindOn !== false;
  $("#cfgLoc").textContent = cfg.loc ? `${(+cfg.loc.lat).toFixed(5)}, ${(+cfg.loc.lng).toFixed(5)} · radius ${cfg.rad || 100} m` : "Belum diatur. Tekan tombol saat berada di kafe.";
  $("#cfgOff").innerHTML = HARI.map((h, i) => `<label><input type="checkbox" value="${i}" ${(cfg.off || []).includes(i) ? "checked" : ""}>${h}</label>`).join("");
  const tm2 = (s, k, f) => esc(k === "w" ? s[f] : s.days?.[k]?.[f] || s[f]);
  const SH = $("#cfgShifts"); if (!editing(SH)) SH.innerHTML = (cfg.shifts || []).map((s, i) => `<div class="shcard" data-i="${i}"><div class="shtop"><input type="color" data-f="color" value="${esc(s.color || "#1F5C5A")}" aria-label="Warna"><input data-f="name" value="${esc(s.name)}" aria-label="Nama shift"><button class="x" data-rm="${i}" aria-label="Hapus shift">×</button></div>${[["w", "Senin–Jumat"], ["6", "Sabtu"], ["0", "Minggu"]].map(([k, l]) => `<div class="shday"><span>${l}</span><input type="time" data-k="${k}" data-f="start" value="${tm2(s, k, "start")}" aria-label="${esc(s.name)} ${l} mulai"><span class="sdash">–</span><input type="time" data-k="${k}" data-f="end" value="${tm2(s, k, "end")}" aria-label="${esc(s.name)} ${l} selesai"></div>`).join("")}</div>`).join("") || '<p class="calc" style="padding:12px 0">Belum ada shift.</p>';
  const P = $("#cfgPre"); if (!editing(P)) P.innerHTML = (cfg.presets || []).map((p, i) => `<div class="prow" data-i="${i}"><input data-f="name" value="${esc(p.name)}" aria-label="Nama item"><select data-f="unit" aria-label="Satuan">${UNITS.map((u) => `<option ${u === p.unit ? "selected" : ""}>${u}</option>`).join("")}</select><select data-f="reason" aria-label="Alasan">${REASONS.map((r) => `<option ${r === reasonOf(p.reason) ? "selected" : ""}>${r}</option>`).join("")}</select><button class="x" data-rm="${i}" aria-label="Hapus tombol">×</button></div>`).join("");
}
document.querySelectorAll("#tSeg [data-t]").forEach((b) => b.addEventListener("click", (e) => { e.preventDefault(); document.activeElement?.blur?.(); tTab = b.dataset.t; doRender(); toTop(); }));
$("#tList").addEventListener("click", (e) => { const b = e.target.closest("[data-edit]"); if (b) openHr(b.dataset.edit); });
$("#tPending").addEventListener("click", (e) => { const b = e.target.closest("[data-role]"); if (!b) return; const [id, r] = b.dataset.role.split("|"); api.setRole(id, r).then(() => toast(r === "remove" ? "Pendaftaran ditolak" : nm(id) + " disetujui sebagai barista"), fail); });
function saveCfg() { render(); api.set("cfg/main", cfg).catch(fail); }
$("#cfgHbWa").onchange = (e) => { const w = normWa(e.target.value); if (e.target.value && !w) { toast("Nomor WA belum benar, contoh 081234567890"); return; } cfg.hbWa = w || ""; saveCfg(); toast("Nomor WA head bar tersimpan"); };
$("#cfgOtRate").onchange = (e) => { cfg.otRate = Math.max(0, Math.round(+e.target.value || 0)); saveCfg(); };
$("#cfgRemindAt").onchange = (e) => { cfg.remindAt = e.target.value || "20:00"; saveCfg(); };
$("#cfgVendorAuto").onchange = (e) => { cfg.vendorAuto = e.target.checked; saveCfg(); };
$("#cfgRemindOn").onchange = (e) => { cfg.remindOn = e.target.checked; saveCfg(); };
for (const [id, k] of [["cfgKasFonnte", "kasFonnte"], ["cfgKasOn", "kasOn"], ["cfgKasRecap", "kasRecapOn"], ["cfgBdayOn", "bdayOn"], ["cfgTmrOn", "tmrOn"], ["cfgLateOn", "lateOn"], ["cfgMissOn", "missOn"], ["cfgOffOn", "offOn"], ["cfgReportOn", "reportOn"], ["cfgSoBuy", "soToBuy"]]) $("#" + id).onchange = (e) => { cfg[k] = e.target.checked; saveCfg(); };
$("#cfgTmrAt").onchange = (e) => { cfg.tmrAt = e.target.value || "19:00"; saveCfg(); };
$("#cfgReportAt").onchange = (e) => { cfg.reportAt = e.target.value || "08:00"; saveCfg(); };
$("#cfgOffAt").onchange = (e) => { if (/^\d{2}:\d{2}$/.test(e.target.value)) { cfg.offAt = e.target.value; saveCfg(); } };
$("#cfgMissAt").onchange = (e) => { if (/^\d{2}:\d{2}$/.test(e.target.value)) { cfg.missAt = e.target.value; saveCfg(); } };
$("#cfgLateAfter").onchange = (e) => { cfg.lateAfter = Math.min(120, Math.max(5, Math.round(+e.target.value || 15))); saveCfg(); };
$("#cfgTmrNow").onclick = async (e) => { e.target.disabled = true; try { const j = await api.fn("tmr_now"); const s = Object.entries(j.sent || {}); toast(s.length ? s.map(([k, v]) => k + ": " + v).join(" · ") : "Belum ada jadwal untuk besok"); } catch (er) { fail(er); } e.target.disabled = false; };
$("#cfgReportNow").onclick = async (e) => { e.target.disabled = true; try { const j = await api.fn("report_now"); toast(j.ok ? "Laporan minggu lalu terkirim ke WA head bar" : j.skipped || "Gagal"); } catch (er) { fail(er); } e.target.disabled = false; };
$("#cfgWaTest").onclick = async (e) => { e.target.disabled = true; try { const j = await api.fn("test"); toast(`WA head bar: ${j.head === "ok" ? "terkirim ✓" : j.head} · Grup vendor: ${j.vendor === "ok" ? "terkirim ✓" : j.vendor}`); } catch (er) { toast(er.message); } e.target.disabled = false; };
$("#cfgRemindNow").onclick = async (e) => { e.target.disabled = true; try { const j = await api.fn("remind_now"); const s = Object.entries(j.sent || {}); toast(s.length ? s.map(([k, v]) => k + ": " + v).join(" · ") : "Tidak ada barista yang bertugas di jam pengingat"); } catch (er) { toast(er.message); } e.target.disabled = false; };
$("#cfgSheet").onclick = async (e) => {
  e.target.disabled = true;
  try {
    const j = api.mode === "demo" ? { key: "demo", url: "https://contoh/functions/v1/tepi-absen/sheet" } : await api.fn("sheet_info"), code = gasCode(j.url, j.key);
    open(`<h2>Spreadsheet otomatis</h2><p class="sub" style="margin-top:-6px">Sekali pasang, data absen masuk sendiri tiap jam.</p>
    <ol class="steps"><li>Buka file <b>Recap Absen - Bar</b> di Google Drive. Karena masih format Excel (.xlsx), pilih <b>File → Simpan sebagai Google Spreadsheet</b>, lalu pakai file Google Sheets yang baru itu.</li>
    <li>Di file itu buka <b>Ekstensi → Apps Script</b>, hapus isi yang ada, lalu tempel kode di bawah (tombol <b>Salin kode</b>).</li>
    <li>Klik ikon <b>Simpan</b>, pilih fungsi <b>pasangOtomatis</b> di atas, klik <b>Jalankan</b>, lalu izinkan aksesnya (Lanjutan → Buka proyek).</li>
    <li>Selesai. Sheet periode berjalan (mis. <b>November - Desember 2026</b>) dibuat dan diperbarui otomatis tiap jam. Isian yang kamu ubah manual (mis. lembur "1 Shift") tidak akan ditimpa.</li></ol>
    <textarea rows="6" readonly style="font:12px/1.4 ui-monospace,monospace">${esc(code)}</textarea>
    <p class="calc">Kode ini berisi kunci rahasia. Jangan dibagikan ke orang lain.</p>
    <div class="acts"><button class="btn" data-close>Tutup</button><button class="btn pri" id="gasCopy">Salin kode</button></div>`, () => { $("#gasCopy").onclick = () => copy(code, "Kode Apps Script disalin"); });
  } catch (er) { fail(er); }
  e.target.disabled = false;
};
$("#cfgKasTest").onclick = async (e) => { e.target.disabled = true; try { const j = await api.fn("test", { kas: true }); toast(`Grup pemasukan: ${j.kas === "ok" ? "terkirim ✓" : j.kas || "belum dipilih"}`); } catch (er) { toast(er.message); } e.target.disabled = false; };
$("#cfgKasPhoto").onclick = async (e) => { e.target.disabled = true; try { const j = await api.fn("kas_photo_test"); open(`<div style="display:grid;gap:10px;text-align:center"><div class="pkem">📨</div><h2 style="margin:0">Pesan tes dikirim</h2><p class="sub" style="margin:0">Buka WA head bar dan lihat pesan "Tes foto setoran kas":</p><div style="text-align:left;display:grid;gap:6px;font-size:14px"><div>🖼️ <b>Ada gambar + teks</b> → kirim foto bisa.</div><div>💬 <b>Hanya teks, tanpa gambar</b> → paket Fonnte belum mendukung lampiran.</div><div>🚫 <b>Tidak ada pesan sama sekali</b> → cek riwayat pesan di dashboard Fonnte.</div></div><p class="calc">Jawaban Fonnte: ${esc(j.detail || "-")}</p><div class="acts"><button class="btn pri" data-close style="flex:1">Oke</button></div></div>`); } catch (er) { toast(er.message); } e.target.disabled = false; };
$("#cfgKasRecapNow").onclick = async (e) => { e.target.disabled = true; try { const j = await api.fn("kas_recap_now", { kind: "week" }); toast(j.mingguan === "ok" ? "Rekap minggu lalu terkirim ke grup ✓" : j.skipped || "Gagal"); } catch (er) { toast(er.message); } e.target.disabled = false; };
$("#cfgKgPick").onclick = () => pickGroup("kasGroup", "kasGroupName", "Pilih grup pemasukan", "Grup tujuan foto amplop setoran & rekap pemasukan harian, mingguan, bulanan.");
$("#cfgVgPick").onclick = () => {
  const load = async (refresh) => { $("#vgList").innerHTML = '<p class="calc">Memuat grup dari WhatsApp…</p>'; try { const j = await api.fn("groups", { refresh }); $("#vgList").innerHTML = (j.groups || []).map((g) => `<button class="mrow" data-g="${esc(g.id)}" data-n="${esc(g.name)}" style="grid-template-columns:minmax(0,1fr) auto"><span><b>${esc(g.name)}</b><small>${esc(g.id)}</small></span>${g.id === cfg.vendorGroup ? '<span class="tag st-ok">dipilih</span>' : "<span></span>"}</button>`).join("") || '<p class="calc">Belum ada grup. Pastikan nomor WA Fonnte sudah masuk grup vendor, lalu ketuk Muat ulang.</p>'; } catch (e) { $("#vgList").innerHTML = `<p class="err">${esc(e.message)}</p>`; } };
  open(`<h2>Pilih grup vendor</h2><p class="sub" style="margin-top:-6px">Daftar grup WhatsApp yang diikuti nomor pengirim Fonnte Tepi.</p><div id="vgList" class="mlist" style="padding:0"></div><div class="acts"><button class="btn" id="vgRef">Muat ulang</button><button class="btn" data-close>Tutup</button></div>`, () => {
    load(false); $("#vgRef").onclick = () => load(true);
    $("#vgList").onclick = (e) => { const b = e.target.closest("[data-g]"); if (!b) return; cfg.vendorGroup = b.dataset.g; cfg.vendorGroupName = b.dataset.n; saveCfg(); close(); toast("Grup vendor: " + b.dataset.n); };
  });
};
$("#cfgJam").onchange = (e) => { cfg.jam = e.target.value; saveCfg(); };
$("#cfgTol").onchange = (e) => { cfg.tol = Math.max(0, +e.target.value || 0); saveCfg(); };
$("#cfgRad").onchange = (e) => { cfg.rad = Math.max(20, +e.target.value || 100); saveCfg(); };
$("#cfgGeoOn").onchange = (e) => { if (e.target.checked && !cfg.loc) { e.target.checked = false; toast("Atur lokasi kafe dulu: tekan tombol di bawahnya saat kamu berada di kafe"); return; } cfg.geoOn = e.target.checked; saveCfg(); };
$("#cfgPicOn").onchange = (e) => { cfg.picOn = e.target.checked; saveCfg(); };
$("#cfgQrOn").onchange = async (e) => { const on = e.target.checked; if (on) { try { await api.qrGet(false); } catch (er) { e.target.checked = false; fail(er); return; } } cfg.qrOn = on; saveCfg(); if (on) openQrCard(false); };
$("#cfgQrShow").onclick = () => openQrCard(false);
$("#cfgHere").onclick = async () => { const b = $("#cfgHere"); b.disabled = true; b.textContent = "Mencari lokasi…"; try { const p = await getPos(); cfg.loc = { lat: p.lat, lng: p.lng }; saveCfg(); toast(`Lokasi kafe tersimpan (akurasi ±${p.acc} m)`); } catch (e) { if (api.mode === "demo") { cfg.loc = { lat: -7.6966, lng: 108.6555 }; saveCfg(); toast("Mode demo: lokasi kafe disimulasikan di Pangandaran"); } else openLocSet(e); } b.disabled = false; b.textContent = "Atur di sini"; };
// lokasi kafe: petunjuk izin lokasi + isi manual dari Google Maps
function parseLoc(t) {
  t = String(t || "").replace(/%2C/gi, ",");
  const m = t.match(/@(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/) || t.match(/[?&](?:q|query|ll|destination)=(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/) || t.match(/(-?\d{1,2}\.\d{3,})\s*,\s*(-?\d{1,3}\.\d{3,})/);
  if (!m) return null; const lat = +m[1], lng = +m[2];
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}
function openLocSet(e) {
  open(`<h2>Atur lokasi kafe</h2>
  ${e?.code === "denied" ? `<p class="sub" style="margin-top:-6px">Izin lokasi untuk situs ini ditolak. Buka izinnya dulu:</p>${geoHelp()}<button class="btn pri" id="lsRetry">Coba lagi</button><div class="orline"><span>atau isi manual</span></div>` : `<p class="sub" style="margin-top:-6px">${esc(e?.message || "Lokasi belum didapat.")}</p><button class="btn pri" id="lsRetry">Coba lagi</button><div class="orline"><span>atau isi manual</span></div>`}
  <label>Koordinat / link Google Maps<input id="lsIn" placeholder="mis. -7.69661, 108.65548" autocomplete="off" inputmode="text"></label>
  <p class="calc">Di Google Maps: tekan lama titik kafe → koordinat muncul di kolom cari → salin dan tempel di sini.</p>
  <div class="acts"><button class="btn" data-close>Batal</button><button class="btn pri" id="lsOk" disabled>Simpan lokasi</button></div>`, () => {
    $("#lsIn").oninput = () => { $("#lsOk").disabled = !parseLoc($("#lsIn").value); };
    $("#lsOk").onclick = () => { const l = parseLoc($("#lsIn").value); if (!l) return; cfg.loc = l; saveCfg(); close(); toast("Lokasi kafe tersimpan ✓"); };
    $("#lsRetry").onclick = async () => { const b = $("#lsRetry"); b.disabled = true; b.textContent = "Mencari lokasi…"; try { const p = await getPos(); cfg.loc = { lat: p.lat, lng: p.lng }; saveCfg(); close(); toast(`Lokasi kafe tersimpan (akurasi ±${p.acc} m)`); } catch (er) { b.disabled = false; b.textContent = "Coba lagi"; toast(er.code === "denied" ? "Izin lokasi masih ditolak" : er.message); } };
  });
}
$("#cfgOff").addEventListener("change", () => { cfg.off = [...$("#cfgOff").querySelectorAll("input:checked")].map((i) => +i.value); saveCfg(); });
$("#cfgShifts").addEventListener("change", (e) => { const r = e.target.closest("[data-i]"); if (!r) return; const s = structuredClone(cfg.shifts || []), sh = s[+r.dataset.i], f = e.target.dataset.f, k = e.target.dataset.k, v = e.target.value.trim();
  if (k && k !== "w") { sh.days = sh.days || {}; sh.days[k] = { start: sh.days[k]?.start || sh.start, end: sh.days[k]?.end || sh.end, [f]: v }; } else sh[f] = v;
  cfg.shifts = s.filter((x) => x.name); e.target.blur(); saveCfg(); });
$("#cfgShifts").addEventListener("click", (e) => { const b = e.target.closest("[data-rm]"); if (!b) return; const s = structuredClone(cfg.shifts || []); s.splice(+b.dataset.rm, 1); cfg.shifts = s; saveCfg(); });
$("#shAdd").onclick = () => { cfg.shifts = [...(cfg.shifts || []), { id: newId(), name: "Shift baru", start: "10:00", end: "18:00", days: {}, color: "#B9502D" }]; saveCfg(); };
$("#cfgPre").addEventListener("change", (e) => { const r = e.target.closest("[data-i]"); if (!r) return; const p = structuredClone(cfg.presets || []); p[+r.dataset.i][e.target.dataset.f] = e.target.value.trim(); cfg.presets = p.filter((x) => x.name); e.target.blur(); saveCfg(); });
$("#cfgPre").addEventListener("click", (e) => { const b = e.target.closest("[data-rm]"); if (!b) return; const p = structuredClone(cfg.presets || []); p.splice(+b.dataset.rm, 1); cfg.presets = p; saveCfg(); });
$("#preAdd").onclick = () => open(`<h2>Tombol waste cepat</h2><label>Item<input id="pN" placeholder="mis. Susu steam" autofocus></label><div class="two"><label>Satuan<select id="pU">${UNITS.map((u) => `<option>${u}</option>`).join("")}</select></label><label>Alasan<select id="pR">${REASONS.map((r) => `<option>${r}</option>`).join("")}</select></label></div><div class="acts"><button class="btn" data-close>Batal</button><button class="btn pri" id="pOk">Tambah</button></div>`, () => {
  $("#pOk").onclick = () => { const n = $("#pN").value.trim(); if (!n) return; cfg.presets = [...(cfg.presets || []), { name: n, unit: $("#pU").value, reason: $("#pR").value }]; close(); saveCfg(); };
});
function openHr(id) {
  const h = hr[id] || {};
  const cu = cuti(id), c = count(id, ymOf(today()));
  open(`<div class="hrhead">${avatar(id)}<div><h2 style="margin:0">${esc(nm(id))}</h2><p class="sub" style="margin:0;word-break:break-all">${esc(people[id]?.email || "")}${waMap[id]?.wa ? " · WA " + esc(showWa(waMap[id].wa)) : " · WA belum diisi"}</p></div></div>
  <div class="hrstats"><div><b style="color:${cu.sisa < 0 ? "var(--A)" : "var(--sea-deep)"}">${cu.sisa}</b>Sisa cuti</div><div><b>${c.H}</b>Hadir</div><div><b>${c.T}</b>Telat</div><div><b>${c.I + c.S}</b>Izin/sakit</div></div>${(() => { const pp = payPeriod(curPayYm()), o = otOf(id, null, pp.from, pp.to); return `<div class="otsum" style="padding:10px 12px"><span>Lembur periode ini · back up ${o.bu}× · ${jamTxt(o.okMin)}</span><b style="font-size:20px">${rp(o.okRp)}</b></div>`; })()}
  <p class="calc" style="margin-top:-4px">Bulan ini. Cuti: ${cu.earned} bulan kerja = ${cu.earned} hari${cu.saldo ? ` + kuota awal ${cu.saldo}` : ""} − terpakai ${cu.used}${cu.used0 ? ` (${cu.used0} sebelum aplikasi)` : ""}${hr[id]?.start ? ` · +1 pada ${nice(cu.next)}` : ""}.</p>
  <div class="two"><label>Nama<input id="hN" value="${esc(nm(id))}" maxlength="60"></label><label>No. WhatsApp<input id="hW" inputmode="tel" value="${esc(waMap[id]?.wa ? showWa(waMap[id].wa) : "")}" placeholder="08…"></label></div>
  <div class="two"><label>Mulai kerja<input type="date" id="hS" value="${startOf(id)}"></label><label>Kuota cuti awal<input type="number" step="1" id="hQ" value="${+h.saldo || 0}" inputmode="numeric"></label></div>
  <div class="two"><label>Cuti terpakai sblm aplikasi<input type="number" step="1" min="0" id="hU" value="${+h.used0 || 0}" inputmode="numeric"></label><label>Tanggal lahir<input type="date" id="hB" value="${esc(h.birth || "")}"></label></div>
  <p class="calc">Kalau cuti lama dicatat di spreadsheet: isi tanggal mulai = hari ini, kuota cuti awal = sisa cuti sekarang.</p>
  <div class="acts"><button class="btn danger" id="hDel">Hapus</button><button class="btn" data-close>Batal</button><button class="btn pri" id="hOk">Simpan</button></div>`, () => {
    const save = (x) => { const d = { ...h, start: startOf(id), saldo: +h.saldo || 0, used0: +h.used0 || 0, birth: h.birth || null, active: true, ...x }; hr[id] = d; render(); api.set("hr/" + id, d).catch(fail); };
    $("#hOk").onclick = () => {
      const n = $("#hN").value.trim(), wv = $("#hW").value.trim(), w = wv ? normWa(wv) : "";
      if (!n) { toast("Nama tidak boleh kosong"); return; }
      if (wv && !w) { toast("Nomor WA belum benar"); return; }
      if (n !== nm(id)) { people[id] = { ...(people[id] || {}), name: n }; api.set("people/" + id, { name: n }, true).catch(fail); }
      if (w && w !== waMap[id]?.wa) { waMap[id] = { wa: w }; api.set("wa/" + id, { wa: w }).catch(fail); }
      save({ start: $("#hS").value || today(), saldo: Math.round(+$("#hQ").value || 0), used0: Math.max(0, Math.round(+$("#hU").value || 0)), birth: $("#hB").value || null }); close(); toast("Tersimpan"); };
    $("#hDel").onclick = () => open(`<h2>Hapus ${esc(nm(id))}?</h2><p class="sub" style="margin-top:-6px">Akun barista ini dihapus dari tim dan tidak bisa absen lagi. Kalau mendaftar ulang, harus disetujui lagi.</p><div class="acts"><button class="btn" data-close>Batal</button><button class="btn danger" id="hDelOk">Hapus barista</button></div>`, () => {
      $("#hDelOk").onclick = async () => { const b = $("#hDelOk"), n0 = nm(id); b.disabled = true; try { await api.setRole(id, "remove"); api.del("wa/" + id).catch(() => {}); api.del("hr/" + id).catch(() => {}); delete people[id]; delete waMap[id]; close(); toast(`${n0} dihapus`); render(); } catch (e) { b.disabled = false; fail(e); } };
    });
  });
}

/* ================= grup WA (pemilih umum) ================= */
function pickGroup(key, nameKey, title, sub) {
  const load = async (refresh) => { $("#kgList").innerHTML = '<p class="calc">Memuat grup dari WhatsApp…</p>'; try { const j = await api.fn("groups", { refresh }); $("#kgList").innerHTML = (j.groups || []).map((g) => `<button class="mrow" data-g="${esc(g.id)}" data-n="${esc(g.name)}" style="grid-template-columns:minmax(0,1fr) auto"><span><b>${esc(g.name)}</b><small>${esc(g.id)}</small></span>${g.id === cfg[key] ? '<span class="tag st-ok">dipilih</span>' : "<span></span>"}</button>`).join("") || '<p class="calc">Belum ada grup. Pastikan nomor WA Fonnte sudah masuk grup itu, lalu ketuk Muat ulang.</p>'; } catch (e) { $("#kgList").innerHTML = `<p class="err">${esc(e.message)}</p>`; } };
  open(`<h2>${esc(title)}</h2><p class="sub" style="margin-top:-6px">${esc(sub)}</p><div id="kgList" class="mlist" style="padding:0"></div><div class="acts"><button class="btn" id="kgRef">Muat ulang</button><button class="btn" data-close>Tutup</button></div>`, () => {
    load(false); $("#kgRef").onclick = () => load(true);
    $("#kgList").onclick = (e) => { const b = e.target.closest("[data-g]"); if (!b) return; cfg[key] = b.dataset.g; cfg[nameKey] = b.dataset.n; saveCfg(); close(); toast("Grup dipilih: " + b.dataset.n); };
  });
}

/* ================= tukar shift ================= */
const shName = (id, d) => { const x = shiftOf(id, d); return x === "off" ? "Libur" : x ? x.name : "Belum dijadwal"; };
const swapTxt = (w) => `${nm(w.from).split(" ")[0]} (${w.fromShift || "?"}) ⇄ ${nm(w.to).split(" ")[0]} (${w.toShift || "?"})`;
const SW_ST = { mate: ["Menunggu rekan", "var(--sun)"], hb: ["Menunggu head bar", "var(--C)"], ok: ["Disetujui", "var(--H)"], no: ["Ditolak", "var(--A)"], cancel: ["Dibatalkan", "var(--mute)"] };
const swapNotify = (id) => api.fn("swap_notify", { id }).catch((e) => console.warn("WA tukar shift:", e));
function openSwap(d) {
  const me = user.uid, mine = shiftOf(me, d);
  const opts = Object.keys(mates).filter((id) => id !== me).map((id) => ({ id, sh: shName(id, d) })).filter((o) => o.sh !== (mine && mine !== "off" ? mine.name : "Libur"));
  open(`<h2>Tukar shift</h2><p class="sub" style="margin-top:-6px">${longD(d)} · shift kamu: <b>${esc(mine === "off" ? "Libur" : mine?.name || "-")}</b></p>
  <div class="mlist" id="swList" style="padding:0">${opts.map((o) => `<button class="mrow" data-swto="${esc(o.id)}" style="grid-template-columns:auto minmax(0,1fr) auto">${avatar(o.id)}<span><b>${esc(nm(o.id))}</b><small>Hari itu: ${esc(o.sh)}</small></span><span class="tag">pilih</span></button>`).join("") || '<p class="calc">Tidak ada rekan dengan shift berbeda di hari itu.</p>'}</div>
  <label>Alasan (opsional)<input id="swNote" maxlength="200" placeholder="mis. ada acara keluarga"></label>
  <p class="calc">Rekan harus setuju dulu, lalu head bar menyetujui. Jadwal & piket otomatis pindah setelah disetujui.</p>
  <div class="acts"><button class="btn" data-close>Batal</button><button class="btn pri" id="swOk" disabled>Ajukan</button></div>`, () => {
    let to = null;
    $("#swList").onclick = (e) => { const b = e.target.closest("[data-swto]"); if (!b) return; to = b.dataset.swto; $("#swList").querySelectorAll("[data-swto]").forEach((x) => { const on = x === b; x.classList.toggle("sel", on); x.lastElementChild.textContent = on ? "✓ dipilih" : "pilih"; }); $("#swOk").disabled = false; };
    $("#swOk").onclick = async () => {
      if (!to) return; const b = $("#swOk"); b.disabled = true;
      const id = newId(), data = { date: d, ym: ymOf(d), from: me, to, fromShift: shName(me, d), toShift: shName(to, d), note: $("#swNote").value.trim(), status: "mate", t: Date.now() };
      try { await api.set("swap/" + id, data); swaps[id] = { id, ...data }; close(); render(); toast(`Ajakan tukar shift terkirim ke ${nm(to).split(" ")[0]}`); swapNotify(id); }
      catch (e) { b.disabled = false; fail(e); }
    };
  });
}
async function swapAnswer(id, ok) {
  try { const st = await api.swapAnswer(id, ok); if (swaps[id]) swaps[id].status = st; render(); toast(st === "hb" ? "Setuju. Menunggu persetujuan head bar" : st === "cancel" ? "Ajakan dibatalkan" : "Ajakan ditolak"); swapNotify(id); }
  catch (e) { fail(e); }
}
async function swapDecide(id, ok) {
  const w = swaps[id];
  try {
    await api.swapDecide(id, ok);
    if (ok && w) { // piket ikut pindah
      const mon = monday(w.date), dw = prs(w.date).getDay(); let moved = false;
      const wk = structuredClone(cfg.piketW?.[mon] || Object.fromEntries(PIKET.map((p) => [p.id, { ...(cfg.piket?.[p.id] || {}) }])));
      for (const p of PIKET) { const cur = wk[p.id]?.[dw]; if (cur === w.from || cur === w.to) { wk[p.id] = wk[p.id] || {}; wk[p.id][dw] = cur === w.from ? w.to : w.from; moved = true; } }
      if (moved) { cfg.piketW = { ...(cfg.piketW || {}), [mon]: wk }; saveCfg(); }
    }
    if (w) w.status = ok ? "ok" : "no"; render(); toast(ok ? "Tukar shift disetujui. Jadwal sudah diperbarui" : "Tukar shift ditolak"); swapNotify(id);
  } catch (e) { fail(e); }
}
function renderBSwap() {
  const el = $("#bSwap"); if (!el) return; const me = user.uid, t = today();
  const list = Object.values(swaps).filter((w) => w.date >= t && (["mate", "hb"].includes(w.status) || (w.at && Date.now() - w.at < 3 * 864e5))).sort((a, b) => (a.date < b.date ? -1 : 1));
  el.hidden = !list.length; if (!list.length) return;
  el.innerHTML = `<h2>Tukar shift</h2>${list.map((w) => { const [lab, c] = SW_ST[w.status] || ["", "var(--mute)"], inc = w.to === me;
    const act = w.status === "mate" ? (inc ? `<button class="btn sm danger" data-swans="${esc(w.id)}|0">Tolak</button><button class="btn sm pri" data-swans="${esc(w.id)}|1">Setuju</button>` : `<button class="btn sm" data-swans="${esc(w.id)}|0">Batalkan</button>`) : w.status === "hb" && !inc ? `<button class="btn sm" data-swans="${esc(w.id)}|0">Batalkan</button>` : "";
    return `<div class="swr"><div><b>${short(w.date)} · ${inc ? `${esc(nm(w.from).split(" ")[0])} mengajak tukar` : `Ke ${esc(nm(w.to).split(" ")[0])}`}</b><small>Kamu ${esc(inc ? w.toShift : w.fromShift)} → ${esc(inc ? w.fromShift : w.toShift)}${w.note ? " · " + esc(w.note) : ""}</small><span class="tag" style="--c:${c}">${lab}</span></div>${act ? `<div class="acts">${act}</div>` : ""}</div>`; }).join("")}`;
}
document.addEventListener("click", (e) => {
  const n = e.target.closest("[data-swnew]"); if (n) { openSwap(n.dataset.swnew); return; }
  const a = e.target.closest("[data-swans]"); if (a) { const [id, ok] = a.dataset.swans.split("|"); swapAnswer(id, ok === "1"); }
});

/* ================= setoran kas ================= */
// Fitur setoran kas dimatikan sementara (uji coba). Ubah ke true untuk menyalakan lagi.
const FEAT_KAS = false;
const myKasToday = () => Object.values(kasM).filter((k) => k.uid === user?.uid && k.date === today());
const digits = (s) => +String(s || "").replace(/\D/g, "") || 0;
const rpIn = (n) => (n ? n.toLocaleString("id-ID") : "");
function compressImg(file, max = 1280) {
  return new Promise((res, rej) => {
    const img = new Image(), u = URL.createObjectURL(file);
    img.onload = () => { const r = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement("canvas"); c.width = Math.round(img.width * r); c.height = Math.round(img.height * r); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u); c.toBlob((b) => b ? res(b) : rej(new Error("Gagal memproses foto")), "image/jpeg", 0.8); };
    img.onerror = () => { URL.revokeObjectURL(u); rej(new Error("Foto tidak bisa dibaca, coba ambil ulang")); };
    img.src = u;
  });
}
const kasShareMode = () => cfg.kasFonnte !== true; // gratis: barista membagikan foto sendiri lewat WhatsApp
const kasOk = (s) => kasShareMode() ? s?.share === "ok" || (s?.head === "ok" && s?.group === "ok") : s?.head === "ok" && (!cfg.kasGroup || s?.group === "ok");
const sentTxt = (s) => { if (kasShareMode() && s?.head !== "ok") return s?.share === "ok" ? "Foto sudah dibagikan ke WhatsApp ✓" : "Foto belum dibagikan ke WhatsApp"; const f = (v) => v === "ok" ? "✓" : v ? "✗" : "…"; return `WA head bar ${f(s?.head)} · Grup pemasukan ${f(s?.group)}`; };
// bagikan foto amplop lewat menu Bagikan HP (WhatsApp) — harus dipanggil langsung dari ketukan tombol
async function shareKas(id, blob) {
  const file = new File([blob], `setoran-${today()}.jpg`, { type: "image/jpeg" });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); }
    catch (e) { if (e?.name === "AbortError") { toast("Batal dibagikan. Ketuk lagi untuk mengirim foto"); return false; } throw e; }
    if (kasM[id]) kasM[id].sent = { ...(kasM[id].sent || {}), share: "ok" };
    api.fn("kas_send", { id, shared: true }).catch(() => {}); render(); toast("Foto setoran dibagikan ✓"); return true;
  }
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = file.name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  toast("HP ini tidak bisa membagikan langsung. Foto diunduh, kirim manual lewat WhatsApp"); return false;
}
function openKasShare(id, blob, amount) {
  open(`<div style="display:grid;gap:12px;text-align:center"><div class="pkem">✅</div><h2 style="margin:0">Setoran ${rp(amount)} tercatat</h2>
  <p class="sub" style="margin:0">Langkah terakhir: kirim foto amplop ke WhatsApp.</p>
  <ol class="steps" style="text-align:left;margin:0"><li>Ketuk <b>Kirim foto ke WhatsApp</b>, lalu pilih <b>WhatsApp</b>.</li><li>Centang <b>head bar</b> dan grup <b>${esc(cfg.kasGroupName || "pemasukan")}</b>, lalu kirim.</li></ol>
  <button class="btn pri" id="kShare" style="min-height:52px">📤 Kirim foto ke WhatsApp</button>
  <div class="acts"><button class="btn" data-close style="flex:1">Nanti</button></div></div>`, () => {
    $("#kShare").onclick = async () => { try { if (await shareKas(id, blob)) close(); } catch (er) { fail(er); } };
  });
}
// buka lagi foto yang sudah tersimpan untuk dibagikan (dua langkah: ambil foto dulu, lalu ketuk bagikan)
async function reshareKas(id) {
  const k = kasM[id]; if (!k) return;
  open(`<h2>Kirim foto setoran</h2><p class="sub">${rp(k.amount)} · ${short(k.date)}</p><div class="kasimg" id="kImg"><small class="calc">Memuat foto…</small></div><div class="acts"><button class="btn" data-close>Tutup</button><button class="btn pri" id="kShare" disabled>📤 Kirim ke WhatsApp</button></div>`, async () => {
    try { const u = await api.kasUrl(k.photo); const b = await (await fetch(u)).blob(); if (!$("#kShare")) return; $("#kImg").innerHTML = `<img src="${URL.createObjectURL(b)}" alt="Foto amplop">`; $("#kShare").disabled = false; $("#kShare").onclick = async () => { try { if (await shareKas(id, b)) close(); } catch (er) { fail(er); } }; }
    catch (e) { if ($("#kImg")) $("#kImg").innerHTML = `<small class="err">${esc(e.message)}</small>`; }
  });
}
function openKas(auto) {
  const me = user.uid, t = today(), sh = shiftOf(me, t), shn = sh && sh !== "off" ? sh.name : "";
  open(`<h2>Setoran kas</h2><p class="sub" style="margin-top:-6px">${auto ? "Shift selesai. " : ""}${longD(t)}${shn ? " · shift " + esc(shn) : ""}</p>
  <label class="kasph" id="kPh"><input type="file" accept="image/*" capture="environment" id="kF" hidden><span id="kPrev"><i>📷</i><b>Foto amplop pendapatan</b><small>Wajib · ketuk untuk buka kamera</small></span></label>
  <label>Jumlah setoran<span class="rpin"><span>Rp</span><input id="kAmt" inputmode="numeric" placeholder="0" autocomplete="off"></span></label>
  <label>Penjualan di kasir (opsional)<span class="rpin"><span>Rp</span><input id="kSales" inputmode="numeric" placeholder="untuk cek selisih" autocomplete="off"></span></label>
  <p class="calc" id="kDiff" hidden></p>
  <label>Catatan (opsional)<input id="kNote" maxlength="300" placeholder="mis. ada uang kembalian kurang"></label>
  <p class="calc">${kasShareMode() ? `Setelah disimpan, kamu kirim foto amplop ke WA head bar & grup ${esc(cfg.kasGroupName || "pemasukan")} lewat tombol Bagikan.` : `Foto amplop otomatis terkirim ke WA head bar, lalu ke grup ${esc(cfg.kasGroupName || "pemasukan")}.`} Jumlahnya tercatat di aplikasi.</p>
  <div class="acts"><button class="btn" data-close>${auto ? "Nanti" : "Batal"}</button><button class="btn pri" id="kOk" disabled>Kirim setoran</button></div>`, () => {
    let blob = null;
    const chk = () => { const a = digits($("#kAmt").value), s = digits($("#kSales").value); $("#kOk").disabled = !(blob && a > 0); const d = $("#kDiff"); d.hidden = !(a && s); if (a && s) { const x = a - s; d.innerHTML = x === 0 ? '<b style="color:var(--H)">Pas, tidak ada selisih ✓</b>' : `<b style="color:var(--A)">Selisih ${x > 0 ? "lebih" : "kurang"} ${rp(Math.abs(x))}</b>`; } };
    for (const id of ["kAmt", "kSales"]) $("#" + id).oninput = (e) => { const n = digits(e.target.value); e.target.value = rpIn(n); chk(); };
    $("#kF").onchange = async (e) => { const f = e.target.files?.[0]; if (!f) return; $("#kPrev").innerHTML = '<small>Memproses foto…</small>'; try { blob = await compressImg(f); const u = URL.createObjectURL(blob); $("#kPrev").innerHTML = `<img src="${u}" alt="Foto amplop"><small class="re">Ketuk untuk ambil ulang</small>`; $("#kPh").classList.add("has"); } catch (er) { blob = null; $("#kPrev").innerHTML = `<i>📷</i><b>Foto amplop pendapatan</b><small class="err">${esc(er.message)}</small>`; } chk(); };
    $("#kOk").onclick = async () => {
      const b = $("#kOk"); b.disabled = true; b.textContent = "Mengunggah foto…";
      const id = newId(), path = `${me}/${t}_${id}.jpg`, amount = digits($("#kAmt").value), sv = digits($("#kSales").value);
      try {
        await api.kasUpload(path, blob);
        b.textContent = "Menyimpan…";
        const data = { date: t, ym: ymOf(t), uid: me, shift: shn, amount, sales: sv || null, note: $("#kNote").value.trim(), photo: path, sent: {}, t: Date.now() };
        await api.set("kas/" + id, data); kasM[id] = { id, ...data }; render();
        if (kasShareMode()) { openKasShare(id, blob, amount); return; }
        b.textContent = "Mengirim ke WhatsApp…";
        let sent = {}; try { sent = (await api.fn("kas_send", { id })).sent || {}; } catch (er) { sent = { head: er.message }; }
        if (kasM[id]) kasM[id].sent = sent; render();
        open(`<div style="display:grid;gap:12px;text-align:center"><div class="pkem">${sent.head === "ok" ? "✅" : "⚠️"}</div><h2 style="margin:0">Setoran ${rp(amount)} tercatat</h2><p class="sub" style="margin:0">${sentTxt(sent)}</p>${sent.head !== "ok" || sent.group !== "ok" ? `<p class="calc">${esc([sent.head !== "ok" ? sent.head : "", sent.group !== "ok" ? sent.group : ""].filter(Boolean).join(" · ") || "")}<br>Head bar bisa mengirim ulang dari dashboard.</p>` : ""}<div class="acts"><button class="btn pri" data-close style="flex:1">Selesai</button></div></div>`);
      } catch (er) { b.disabled = false; b.textContent = "Kirim setoran"; fail(er); }
    };
  });
}
function renderBKas() {
  const el = $("#bKas"); if (!el) return;
  if (!FEAT_KAS) { el.hidden = true; return; }
  const mine = myKasToday(), v = dayOf(user.uid, today()), need = cfg.kasOn !== false && v?.s === "H";
  el.hidden = !mine.length && !need; if (el.hidden) return;
  const tot = mine.reduce((a, k) => a + (+k.amount || 0), 0);
  el.innerHTML = `<div class="otl"><small>Setoran kas hari ini</small><b>${mine.length ? rp(tot) : "Belum setor"}${mine.length ? `<span>${mine.length}× · ${sentTxt(mine[mine.length - 1].sent).replace("WA ", "")}</span>` : ""}</b>${!mine.length && tOut(v) ? "<em>Wajib setor sebelum pulang</em>" : ""}</div>${(() => { const un = kasShareMode() && mine.find((k) => !kasOk(k.sent)); return un ? `<button class="btn sm pri" data-kshare="${esc(un.id)}">📤 Kirim foto</button>` : `<button class="btn sm pri" id="bKasNew">${mine.length ? "+ Setor lagi" : "Setor kas"}</button>`; })()}`;
}
document.addEventListener("click", (e) => { if (e.target.closest("#bKasNew")) openKas(false); const s = e.target.closest("[data-kshare]"); if (s) reshareKas(s.dataset.kshare); });
function renderHKas() {
  const el = $("#hKas"); if (!el) return; el.hidden = !FEAT_KAS; const sg = $("#cfgKasOn")?.closest(".sgroup"); if (sg) sg.hidden = !FEAT_KAS; if (!FEAT_KAS) return; const t = today(), ym = ymOf(t);
  const all = Object.values(kasM), td = all.filter((k) => k.date === t).sort((a, b) => (a.t || 0) - (b.t || 0)), mo = all.filter((k) => k.ym === ym);
  const sum = (a) => a.reduce((s, k) => s + (+k.amount || 0), 0), wk = all.filter((k) => k.date >= monday(t) && k.date <= t);
  const bad = all.filter((k) => k.date >= addD(t, -2) && !kasOk(k.sent));
  el.innerHTML = `<h2>Setoran kas <small>${cfg.kasGroup ? esc(cfg.kasGroupName || "grup pemasukan") : '<a href="#htim" class="linkbtn" style="padding:0">pilih grup pemasukan</a>'}</small></h2>
  <div class="kas3"><div><small>Hari ini</small><b>${rpShort(sum(td))}</b></div><div><small>Minggu ini</small><b>${rpShort(sum(wk))}</b></div><div><small>${BLN[+ym.slice(5) - 1]}</small><b>${rpShort(sum(mo))}</b></div></div>
  ${td.length ? td.map((k) => kasRow(k)).join("") : '<p class="calc" style="padding:6px 0">Belum ada setoran hari ini.</p>'}
  ${bad.filter((k) => k.date !== t).map((k) => kasRow(k)).join("")}
  <div class="pkfoot"><button class="linkbtn" id="hKasAll">Riwayat setoran</button></div>`;
}
function kasRow(k) {
  const diff = k.sales != null ? k.amount - k.sales : null, ok = kasOk(k.sent);
  return `<button class="kasr" data-kas="${esc(k.id)}"><span class="ic">💵</span><span><b>${esc(nm(k.uid).split(" ")[0])} · ${rp(k.amount)}</b><small>${k.date === today() ? "" : short(k.date) + " · "}${k.shift ? "Shift " + esc(k.shift) + " · " : ""}${hm(k.t || Date.now())}${diff ? ` · <span style="color:var(--A)">selisih ${diff > 0 ? "+" : "−"}${rp(Math.abs(diff))}</span>` : ""}</small></span><span class="tag" style="--c:${ok ? "var(--H)" : "var(--A)"}">${ok ? (kasShareMode() ? "dibagikan" : "terkirim") : (kasShareMode() ? "belum dibagikan" : "gagal kirim")}</span></button>`;
}
async function openKasPhoto(id) {
  const k = kasM[id]; if (!k) return;
  open(`<h2>Setoran ${rp(k.amount)}</h2><p class="sub" style="margin-top:-6px">${esc(nm(k.uid))} · ${longD(k.date)}${k.shift ? " · shift " + esc(k.shift) : ""} · ${hm(k.t || Date.now())}</p>
  <div class="kasimg" id="kImg"><small class="calc">Memuat foto…</small></div>
  ${k.sales != null ? `<p class="calc">Penjualan kasir ${rp(k.sales)} · selisih ${k.amount - k.sales === 0 ? "0 ✓" : (k.amount - k.sales > 0 ? "+" : "−") + rp(Math.abs(k.amount - k.sales))}</p>` : ""}${k.note ? `<p class="calc">Catatan: ${esc(k.note)}</p>` : ""}
  <p class="calc">${sentTxt(k.sent)}</p>
  <div class="acts"><button class="btn danger" id="kDel">Hapus</button>${kasShareMode() ? "" : '<button class="btn" id="kRe">Kirim ulang WA</button>'}<button class="btn pri" data-close>Tutup</button></div>`, async () => {
    try { const u = await api.kasUrl(k.photo); if ($("#kImg")) $("#kImg").innerHTML = u ? `<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="Foto amplop"></a>` : '<small class="calc">Foto tidak ditemukan</small>'; } catch (e) { if ($("#kImg")) $("#kImg").innerHTML = `<small class="err">${esc(e.message)}</small>`; }
    if ($("#kRe")) $("#kRe").onclick = async (e) => { e.target.disabled = true; try { const j = await api.fn("kas_send", { id, resend: true }); k.sent = j.sent || {}; toast(sentTxt(k.sent)); render(); } catch (er) { fail(er); } e.target.disabled = false; };
    $("#kDel").onclick = () => open(`<h2>Hapus setoran ini?</h2><p class="sub">${esc(nm(k.uid))} · ${rp(k.amount)} · ${short(k.date)}. Pesan WA yang sudah terkirim tidak ikut terhapus.</p><div class="acts"><button class="btn" data-close>Batal</button><button class="btn danger" id="kDelOk">Hapus</button></div>`, () => { $("#kDelOk").onclick = () => { delete kasM[id]; render(); api.del("kas/" + id).then(() => toast("Setoran dihapus"), fail); close(); }; });
  });
}
function openKasAll() {
  const rows = Object.values(kasM).sort((a, b) => (b.t || 0) - (a.t || 0)), by = {};
  for (const k of rows) (by[k.date] = by[k.date] || []).push(k);
  open(`<h2>Riwayat setoran kas</h2><p class="sub" style="margin-top:-6px">2 bulan terakhir</p>${Object.entries(by).map(([d, l]) => `<div class="grp2"><h3>${short(d)} <span style="float:right">${rp(l.reduce((s, k) => s + k.amount, 0))}</span></h3>${l.map(kasRow).join("")}</div>`).join("") || '<p class="calc">Belum ada setoran.</p>'}<div class="acts"><button class="btn" id="kCsv">Unduh CSV</button><button class="btn pri" data-close>Tutup</button></div>`, () => {
    $("#kCsv").onclick = () => download(`setoran-kas-${today()}.csv`, "Tanggal,Jam,Barista,Shift,Setoran,Penjualan kasir,Selisih,Catatan\n" + rows.map((k) => [k.date, hm(k.t || 0), nm(k.uid), k.shift, k.amount, k.sales ?? "", k.sales != null ? k.amount - k.sales : "", k.note].map((x) => `"${String(x ?? "").replace(/"/g, '""')}"`).join(",")).join("\n"));
  });
}
document.addEventListener("click", (e) => { const k = e.target.closest("[data-kas]"); if (k) { openKasPhoto(k.dataset.kas); return; } if (e.target.closest("#hKasAll")) openKasAll(); });

/* ================= kalibrasi espresso ================= */
const calT = () => ({ dose: 18, rMin: 1.8, rMax: 2.2, tMin: 25, tMax: 32, ...(cfg.calT || {}) });
function calEval(c) {
  const T = calT(), r = c.yld / c.dose, tips = [];
  if (c.secs < T.tMin) tips.push("terlalu cepat → haluskan gilingan"); else if (c.secs > T.tMax) tips.push("terlalu lambat → kasarkan gilingan");
  if (r < T.rMin) tips.push("rasio rendah → tambah yield"); else if (r > T.rMax) tips.push("rasio tinggi → kurangi yield");
  return { r, ok: !tips.length, tips };
}
const ratioTxt = (r) => "1:" + r.toLocaleString("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const calLine = (c) => `${qn(c.dose)} g → ${qn(c.yld)} g · ${c.secs} dtk · ${ratioTxt(c.yld / c.dose)}${c.grind ? " · grind " + esc(c.grind) : ""}`;
function openCal() {
  const T = calT(); let last = {}; try { last = JSON.parse(localStorage.getItem("tepi-cal-last") || "{}"); } catch {}
  open(`<h2>Kalibrasi espresso</h2><p class="sub" style="margin-top:-6px">${longD(today())} · target ${ratioTxt(T.rMin)}–${ratioTxt(T.rMax).slice(2)} dalam ${T.tMin}–${T.tMax} dtk</p>
  <label>Biji kopi<input id="calB" maxlength="60" value="${esc(last.beans || "")}" placeholder="mis. House blend" list="dlBeans"></label><datalist id="dlBeans">${[...new Set(Object.values(cals).map((c) => c.beans).filter(Boolean))].map((b) => `<option value="${esc(b)}">`).join("")}</datalist>
  <div class="cal4"><label>Dose (g)<input id="calD" inputmode="decimal" value="${esc(last.dose || T.dose)}"></label><label>Yield (g)<input id="calY" inputmode="decimal" placeholder="36"></label><label>Waktu (dtk)<input id="calS" inputmode="numeric" placeholder="28"></label><label>Grind<input id="calG" maxlength="20" value="${esc(last.grind || "")}" placeholder="mis. 2.5"></label></div>
  <div class="calres" id="calR"><small>Isi dose, yield & waktu</small></div>
  <label>Catatan rasa (opsional)<input id="calN" maxlength="200" placeholder="mis. agak asam, body tipis"></label>
  <div class="acts"><button class="btn" data-close>Batal</button><button class="btn pri" id="calOk" disabled>Simpan</button></div>`, () => {
    const val = () => ({ dose: +String($("#calD").value).replace(",", "."), yld: +String($("#calY").value).replace(",", "."), secs: Math.round(+$("#calS").value) });
    const upd = () => { const v = val(), good = v.dose > 0 && v.dose < 100 && v.yld > 0 && v.yld < 300 && v.secs > 0 && v.secs < 300; $("#calOk").disabled = !good; if (!good) { $("#calR").className = "calres"; $("#calR").innerHTML = "<small>Isi dose, yield & waktu</small>"; return; } const e = calEval(v); $("#calR").className = "calres " + (e.ok ? "ok" : "bad"); $("#calR").innerHTML = `<b>${ratioTxt(e.r)}</b><span>${e.ok ? "Masuk target ✓" : esc(e.tips.join(" · "))}</span>`; };
    for (const id of ["calD", "calY", "calS"]) $("#" + id).oninput = upd; upd();
    $("#calOk").onclick = async () => {
      const v = val(), id = newId(), data = { date: today(), ym: ymOf(today()), uid: user.uid, beans: $("#calB").value.trim(), ...v, grind: $("#calG").value.trim(), note: $("#calN").value.trim(), t: Date.now() };
      $("#calOk").disabled = true;
      try { await api.set("cal/" + id, data); cals[id] = { id, ...data }; try { localStorage.setItem("tepi-cal-last", JSON.stringify({ beans: data.beans, dose: data.dose, grind: data.grind })); } catch {} close(); render(); const e = calEval(v); toast(e.ok ? `Kalibrasi ${ratioTxt(e.r)} masuk target ✓` : "Tersimpan. " + e.tips[0]); }
      catch (e) { $("#calOk").disabled = false; fail(e); }
    };
  });
}
function renderBCalib() {
  const el = $("#bCalib"); if (!el) return;
  const td = Object.values(cals).filter((c) => c.date === today()).sort((a, b) => (b.t || 0) - (a.t || 0)), c = td[0], e = c && calEval(c);
  el.innerHTML = `<div class="otl"><small>Kalibrasi espresso hari ini</small><b>${c ? ratioTxt(e.r) : "Belum ada"}${c ? `<span>${qn(c.dose)}→${qn(c.yld)} g · ${c.secs} dtk ${e.ok ? "✓" : "⚠️"}</span>` : ""}</b>${c ? `<em style="color:var(--mute)">${esc(nm(c.uid).split(" ")[0])} · ${hm(c.t)}${td.length > 1 ? ` · ${td.length}× hari ini` : ""}</em>` : "<em>Catat sebelum buka bar</em>"}</div><button class="btn sm ${c ? "" : "pri"}" id="bCalNew">+ Catat</button>`;
}
document.addEventListener("click", (e) => { if (e.target.closest("#bCalNew")) openCal(); });
function renderHCal() {
  const el = $("#hCal"); if (!el) return;
  const all = Object.values(cals).sort((a, b) => (b.t || 0) - (a.t || 0)), td = all.filter((c) => c.date === today());
  const okN = all.filter((c) => calEval(c).ok).length;
  el.innerHTML = `<h2>Kalibrasi espresso <small>${all.length ? `${Math.round((okN / all.length) * 100)}% masuk target` : "belum ada data"}</small></h2>
  ${(td.length ? td : all.slice(0, 3)).slice(0, 4).map((c) => { const e = calEval(c); return `<div class="pki ${e.ok ? "done" : ""}"><span class="ic">☕</span><span><b>${ratioTxt(e.r)} · ${c.secs} dtk${c.beans ? " · " + esc(c.beans) : ""}</b><small>${c.date === today() ? "" : short(c.date) + " · "}${esc(nm(c.uid).split(" ")[0])} ${hm(c.t)} · ${calLine(c)}${e.ok ? "" : ` · <span style="color:var(--A)">${esc(e.tips[0])}</span>`}</small></span><span class="ok">${e.ok ? "✓" : "⚠️"}</span></div>`; }).join("") || '<p class="calc">Barista belum mencatat kalibrasi.</p>'}
  ${!td.length && all.length ? '<p class="calc" style="color:var(--A)">Belum ada kalibrasi hari ini.</p>' : ""}
  <div class="pkfoot"><button class="linkbtn" id="hCalAll">Riwayat</button><button class="linkbtn" id="hCalT">Atur target</button></div>`;
}
document.addEventListener("click", (e) => {
  if (e.target.closest("#hCalAll")) {
    const rows = Object.values(cals).sort((a, b) => (b.t || 0) - (a.t || 0));
    open(`<h2>Riwayat kalibrasi</h2><div class="mlist" style="padding:0">${rows.map((c) => { const ev = calEval(c); return `<div class="pki ${ev.ok ? "done" : ""}"><span class="ic">☕</span><span><b>${short(c.date)} ${hm(c.t)} · ${esc(nm(c.uid).split(" ")[0])}${c.beans ? " · " + esc(c.beans) : ""}</b><small>${calLine(c)}${c.note ? " · " + esc(c.note) : ""}</small></span><span class="ok">${ev.ok ? "✓" : "⚠️"}</span></div>`; }).join("") || '<p class="calc">Belum ada.</p>'}</div><div class="acts"><button class="btn pri" data-close>Tutup</button></div>`);
  }
  if (e.target.closest("#hCalT")) {
    const T = calT();
    open(`<h2>Target kalibrasi</h2><div class="cal4"><label>Dose (g)<input id="tD" inputmode="decimal" value="${T.dose}"></label><label>Rasio min<input id="tR1" inputmode="decimal" value="${T.rMin}"></label><label>Rasio maks<input id="tR2" inputmode="decimal" value="${T.rMax}"></label><label>Waktu min<input id="tT1" inputmode="numeric" value="${T.tMin}"></label><label>Waktu maks<input id="tT2" inputmode="numeric" value="${T.tMax}"></label></div><p class="calc">Rasio = yield ÷ dose. Contoh 18 g → 36 g = 1:2,0.</p><div class="acts"><button class="btn" data-close>Batal</button><button class="btn pri" id="tOk">Simpan</button></div>`, () => {
      $("#tOk").onclick = () => { const n = (id) => +String($("#" + id).value).replace(",", "."); const x = { dose: n("tD") || 18, rMin: n("tR1") || 1.8, rMax: n("tR2") || 2.2, tMin: n("tT1") || 25, tMax: n("tT2") || 32 }; if (x.rMin > x.rMax || x.tMin > x.tMax) { toast("Nilai min harus lebih kecil dari maks"); return; } cfg.calT = x; saveCfg(); close(); toast("Target tersimpan"); };
    });
  }
});

/* ================= hari spesial ================= */
function specialList(from, days) {
  const out = [], end = addD(from, days);
  for (const [d, [k, n]] of Object.entries(LIBUR)) if (d >= from && d <= end) out.push({ d, ic: k === "L" ? "🇮🇩" : "🏖️", b: n, s: k === "L" ? "Libur nasional" : "Cuti bersama" });
  if (role === "hb") for (const id of team()) {
    const h = hr[id] || {};
    for (const [src, kind] of [[h.birth, "b"], [h.start, "a"]]) {
      if (!src) continue;
      for (const y of [+from.slice(0, 4), +from.slice(0, 4) + 1]) {
        const md = src.slice(5), d = (md === "02-29" && !(y % 4 === 0 && (y % 100 || y % 400 === 0))) ? `${y}-02-28` : `${y}-${md}`, yrs = y - +src.slice(0, 4);
        if (d < from || d > end || yrs < (kind === "a" ? 1 : 0)) continue;
        out.push(kind === "b" ? { d, ic: "🎂", b: `Ulang tahun ${nm(id).split(" ")[0]}`, s: `ke-${yrs}` } : { d, ic: "🎉", b: `${yrs} tahun ${nm(id).split(" ")[0]} di Tepi`, s: "Ulang tahun kerja" });
      }
    }
  }
  return out.sort((a, b) => (a.d < b.d ? -1 : 1));
}
const inDays = (d) => { const n = Math.round((prs(d) - prs(today())) / 864e5); return n === 0 ? "hari ini" : n === 1 ? "besok" : `${n} hari lagi`; };
function renderHSpecial() {
  const el = $("#hSpecial"); if (!el) return; const l = specialList(today(), 45), noBirth = team().filter((id) => !hr[id]?.birth).length;
  el.innerHTML = `<h2>Hari spesial <small>45 hari ke depan</small></h2>${l.slice(0, 4).map((x) => `<div class="pki ${x.d === today() ? "hot" : ""}"><span class="ic">${x.ic}</span><span><b>${esc(x.b)}</b><small>${short(x.d)} · ${esc(x.s)}</small></span><span class="ok" style="color:var(--mute);font-size:12px;font-weight:700">${inDays(x.d)}</span></div>`).join("") || '<p class="calc">Tidak ada hari spesial dalam 45 hari.</p>'}${noBirth ? `<p class="calc" style="margin-top:6px">${noBirth} barista belum diisi tanggal lahir · <a href="#htim" class="linkbtn" style="padding:0">isi di Tim</a></p>` : ""}`;
}

/* ================= langganan data ================= */
const subs = {};
function sub(key, dep, make) { if (subs[key]?.dep === dep) return; subs[key]?.u?.(); subs[key] = { dep, u: make() }; }
function unsubAll() { for (const k in subs) subs[k].u?.(); for (const k in subs) delete subs[k]; }
const onErr = (e) => { console.error(e); if (e?.code === "permission-denied") toast("Akses data ditolak. Cek aturan keamanan Firestore (PANDUAN langkah 4)."); };
const toMap = (arr) => Object.fromEntries(arr.map((d) => [d.id, d]));
function neededYms() {
  const t = ymOf(today()), s = new Set([t, prevYm(t)]);
  if (role === "hb") { s.add(payYm); s.add(prevYm(payYm)); const nx = addD(monday(today()), 7); s.add(ymOf(nx)); s.add(ymOf(addD(nx, 6))); s.add(ymOf(dWeek)); s.add(ymOf(addD(dWeek, 6))); s.add(mon); s.add(wMon); s.add(ymOf(oDay)); s.add(ymOf(addD(oDay, -7))); { const w = nWeek || doneWeek(); s.add(ymOf(w)); s.add(ymOf(addD(w, 6))); s.add(ymOf(doneWeek())); s.add(ymOf(addD(doneWeek(), 6))); } for (const d of weekDays()) s.add(ymOf(d)); for (const d of weekDays()) s.add(ymOf(addD(d, -7))); }
  else { const m0 = monday(today()), w = bWk || m0; for (const d of [m0, addD(m0, 6), w, addD(w, 6)]) s.add(ymOf(d)); if (bCalYm) s.add(bCalYm); }
  return [...s].sort();
}
function syncSubs() {
  if (!api || !user) return;
  const yms = neededYms(), k = yms.join();
  for (const ym of yms) sub("sched:" + ym, 1, () => api.listenDoc("sched/" + ym, (d) => { if (d) sched[ym] = d; else delete sched[ym]; render(); }, onErr));
  if (role === "hb") {
    sub("attM", k, () => api.listen("att", [["ym", "in", yms]], (a) => { attM = toMap(a); render(); }, onErr));
    sub("wst", k, () => api.listen("wst", [["ym", "in", yms]], (a) => { wst = toMap(a); render(); }, onErr));
    sub("order", k, () => api.listen("order", [["ym", "in", yms]], (a) => { order = toMap(a); orderReady = true; autoNota(); render(); }, onErr));
    sub("ot", k, () => api.listen("ot", [["ym", "in", yms]], (a) => { ot = toMap(a); render(); }, onErr));
    sub("shop", k, () => api.listen("shop", [["ym", "in", yms]], (a) => { shop = toMap(a); render(); }, onErr));
    sub("piket", k, () => api.listen("piket", [["ym", "in", yms]], (a) => { piket = toMap(a); render(); }, onErr));
    sub("so", 1, () => api.listen("so", [["ym", "in", [ymOf(today()), prevYm(ymOf(today()))]]], (a) => { soM = toMap(a); render(); }, onErr));
    sub("inv", 1, () => api.listen("invite", [], (a) => { inv = toMap(a); render(); }, onErr));
    sub("swap", 1, () => api.listen("swap", [], (a) => { swaps = toMap(a); render(); }, onErr));
    sub("cal", k, () => api.listen("cal", [["ym", "in", yms]], (a) => { cals = toMap(a); render(); }, onErr));
    sub("kas", k, () => api.listen("kas", [["ym", "in", yms]], (a) => { kasM = toMap(a); render(); }, onErr));
    sub("sd", k, () => api.listen("sd", [["ym", "in", yms]], (a) => { sd = toMap(a); render(); }, onErr));
    sub("ice", 1, () => api.listen("ice", [], (a) => { ice = toMap(a); render(); }, onErr));
    sub("pay", payYm, () => api.listen("pay", [["ym", "in", [payYm, prevYm(payYm), prevYm(prevYm(payYm))]]], (a) => { pay = toMap(a); render(); }, onErr));
  }
  if (role === "bar") {
    const u = user.uid;
    sub("attM", k, () => api.listen("att", [["uid", "==", u], ["ym", "in", yms]], (a) => { attM = toMap(a); render(); }, onErr));
  }
}
function startHead() {
  role = "hb"; autoPush();
  sub("cfghb", 1, () => api.listenDoc("cfg/hb", (d) => { hbc = d ? { ...d } : {}; delete hbc.id; autoNota(); render(); }, onErr));
  sub("people", 1, () => api.listen("people", [], (a) => { people = toMap(a); render(); }, onErr));
  sub("hr", 1, () => api.listen("hr", [], (a) => { hr = toMap(a); render(); }, onErr));
  sub("req", 1, () => api.listen("req", [], (a) => { req = toMap(a); render(); }, onErr));
  sub("attC", 1, () => api.listen("att", [["s", "==", "C"]], (a) => { attC = toMap(a); render(); }, onErr));
  sub("wa", 1, () => api.listen("wa", [], (a) => { waMap = toMap(a); render(); }, onErr));
  syncSubs(); render();
}
function startBarista() {
  role = "bar"; const u = user.uid; autoPush(); setTimeout(maybeMiss, 2500);
  sub("hr", 1, () => api.listenDoc("hr/" + u, (d) => { if (d) hr[u] = d; else delete hr[u]; if (d?.active === false) { role = "off"; } else if (role === "off") role = "bar"; render(); }, onErr));
  sub("req", 1, () => api.listen("req", [["uid", "==", u]], (a) => { req = toMap(a); render(); }, onErr));
  sub("attC", 1, () => api.listen("att", [["uid", "==", u], ["s", "==", "C"]], (a) => { attC = toMap(a); render(); }, onErr));
  sub("wst", 1, () => api.listen("wst", [["uid", "==", u], ["date", "==", today()]], (a) => { wst = toMap(a); render(); }, onErr));
  sub("ot", 1, () => api.listen("ot", [["uid", "==", u]], (a) => { ot = toMap(a); render(); }, onErr));
  sub("shop", 1, () => api.listen("shop", [["uid", "==", u]], (a) => { shop = toMap(a); render(); }, onErr));
  sub("piket", 1, () => api.listen("piket", [["ym", "in", [ymOf(today())]]], (a) => { piket = toMap(a); render(); }, onErr));
  sub("so", 1, () => api.listen("so", [["uid", "==", u]], (a) => { soM = toMap(a); render(); }, onErr));
  sub("swap", 1, () => api.listen("swap", [], (a) => { swaps = toMap(a.filter((w) => w.from === u || w.to === u)); render(); }, onErr));
  sub("cal", 1, () => api.listen("cal", [["date", "==", today()]], (a) => { cals = toMap(a); render(); }, onErr));
  sub("ice", 1, () => api.listen("ice", [], (a) => { ice = toMap(a); render(); }, onErr));
  sub("sd", ymOf(today()), () => api.listen("sd", [["uid", "==", u], ["ym", "in", [ymOf(today())]]], (a) => { sd = toMap(a); render(); }, onErr));
  sub("kas", 1, () => api.listen("kas", [["uid", "==", u], ["ym", "in", [ymOf(today())]]], (a) => { kasM = toMap(a); render(); }, onErr));
  sub("pay", 1, () => api.listen("pay", [["uid", "==", u]], (a) => { pay = toMap(a); render(); }, onErr));
  sub("mates", 1, () => { const go = () => api.team().then((l) => { mates = Object.fromEntries((l || []).map((p) => [p.id, p])); render(); }).catch(() => {}); go(); const iv = setInterval(go, 600000); return () => clearInterval(iv); });
  sub("wa", 1, () => api.listenDoc("wa/" + u, (d) => { if (d) waMap[u] = d; else delete waMap[u]; render(); }, onErr));
  syncSubs(); render();
}
const isHeadUser = (u) => !!u.head;

/* ================= login ================= */
let signUp = false, otpPhone = "", resendAt = 0;
const SB_MSG = [[/invalid login credentials/i, "Email atau kata sandi salah."], [/email not confirmed/i, "Email belum dikonfirmasi."], [/token has expired|otp.*expired|expired/i, "Kode sudah kedaluwarsa. Kirim ulang kode."], [/invalid.*(token|otp)|token.*invalid/i, "Kode salah. Cek lagi kode di WhatsApp."], [/signups not allowed|user not found/i, "Nomor ini belum terdaftar. Pilih Daftar barista."], [/rate limit|too many|security purposes/i, "Terlalu sering. Tunggu sebentar lalu coba lagi."], [/phone.*invalid|invalid.*phone/i, "Nomor WhatsApp belum benar."], [/failed to fetch|network/i, "Koneksi internet bermasalah."], [/whatsapp|fonnte|sms/i, "Kode belum bisa dikirim ke WhatsApp. Coba lagi sebentar."]];
const authMsg = (e) => { const m = SB_MSG.find(([r]) => r.test(e?.message || "")); return m ? m[1] : (e?.message || "Gagal, coba lagi."); };
const setMode = (up) => { signUp = up; $("#lNameWrap").hidden = !up; $("#segIn").setAttribute("aria-selected", !up); $("#segUp").setAttribute("aria-selected", up); $("#lSend").lastChild.textContent = up ? "Daftar via WhatsApp" : "Kirim kode"; $("#lErr").textContent = ""; };
$("#segIn").onclick = () => setMode(false); $("#segUp").onclick = () => setMode(true);
const e164 = (v) => { const w = normWa(v); return w ? "+" + w : null; };
const resendTick = () => { const s = Math.ceil((resendAt - Date.now()) / 1000), b = $("#lResend"); if (!b) return; if (s > 0) { b.disabled = true; b.textContent = `Kirim ulang (${s})`; setTimeout(resendTick, 1000); } else { b.disabled = false; b.textContent = "Kirim ulang"; } };
async function sendCode() {
  const ph = e164($("#lWa").value); $("#lErr").textContent = ""; $("#lErr2").textContent = "";
  if (signUp && !$("#lName").value.trim()) { $("#lErr").textContent = "Isi nama dulu."; $("#lName").focus(); return; }
  if (!ph) { $("#lErr").textContent = "Nomor WhatsApp belum benar, contoh 0812 3456 7890."; $("#lWa").focus(); return; }
  const b = $("#lSend"); b.disabled = true; const t0 = b.innerHTML; b.textContent = "Mengirim kode…";
  try {
    await api.sendOtp(ph);
    otpPhone = ph; try { if (signUp) sessionStorage.setItem("tepi-reg-name", $("#lName").value.trim()); else sessionStorage.removeItem("tepi-reg-name"); } catch {}
    $("#lWaShow").textContent = "0" + ph.slice(3).replace(/(\d{3})(\d{4})(\d+)/, "$1 $2 $3");
    $("#waStep1").hidden = true; $("#waStep2").hidden = false; $("#lOtp").value = ""; $("#lOtp").focus();
    resendAt = Date.now() + 60000; resendTick();
  } catch (e) { $("#lErr").textContent = authMsg(e); }
  b.disabled = false; b.innerHTML = t0;
}
$("#lSend").onclick = sendCode;
$("#lWa").addEventListener("keydown", (e) => { if (e.key === "Enter") sendCode(); });
$("#lResend").onclick = async () => { try { await api.sendOtp(otpPhone); toast("Kode baru dikirim ke WhatsApp"); resendAt = Date.now() + 60000; resendTick(); } catch (e) { $("#lErr2").textContent = authMsg(e); } };
$("#lBack").onclick = () => { $("#waStep2").hidden = true; $("#waStep1").hidden = false; };
const verify = async () => {
  const code = $("#lOtp").value.replace(/\D/g, ""); $("#lErr2").textContent = "";
  if (code.length < 6) { $("#lErr2").textContent = "Masukkan 6 angka kode dari WhatsApp."; return; }
  $("#lVerify").disabled = true; $("#lVerify").textContent = "Memeriksa…";
  try { await api.verifyOtp(otpPhone, code); } catch (e) { $("#lErr2").textContent = authMsg(e); }
  $("#lVerify").disabled = false; $("#lVerify").textContent = "Masuk";
};
$("#lVerify").onclick = verify;
$("#lOtp").addEventListener("input", (e) => { e.target.value = e.target.value.replace(/\D/g, "").slice(0, 6); if (e.target.value.length === 6) verify(); });
$("#lEmailToggle").onclick = () => { $("#emailLogin").hidden = !$("#emailLogin").hidden; };
$("#lGo").onclick = async () => {
  const e = $("#lEmail").value.trim(), p = $("#lPass").value; $("#lErr3").textContent = "";
  if (!e || !p) { $("#lErr3").textContent = "Isi email dan password."; return; }
  $("#lGo").disabled = true;
  try { await api.signInEmail(e, p); } catch (er) { $("#lErr3").textContent = authMsg(er); }
  $("#lGo").disabled = false;
};
$("#lPass").addEventListener("keydown", (e) => { if (e.key === "Enter") $("#lGo").click(); });
$("#lReset").onclick = async () => { const e = $("#lEmail").value.trim(); if (!e) { $("#lErr3").textContent = "Tulis email kamu dulu, lalu tekan Lupa password."; return; } try { await api.resetPassword(e); toast("Link reset password dikirim ke " + e); } catch (er) { $("#lErr3").textContent = authMsg(er); } };
$("#dHead").onclick = () => api.signInDemo("head");
$("#dBar").onclick = () => api.signInDemo("bar", $("#dName").value.trim() || "Rina");
$("#demoReset").onclick = () => { if (api?.reset) { api.reset(); toast("Data demo dihapus"); } };
$("#logoutBtn").onclick = () => role === "bar" || role === "wait" ? open(`<h2>Keluar dari akun?</h2><p class="sub" style="margin-top:-6px">Kamu perlu kode WhatsApp lagi untuk masuk.</p><div class="acts"><button class="btn" data-close>Batal</button><button class="btn danger" id="loOk">Keluar</button></div>`, () => { $("#loOk").onclick = () => { close(); signOutAll(); }; }) : signOutAll();
$("#regOk").onclick = async () => {
  const n = $("#regName").value.trim(); if (!n) { $("#regName").focus(); return; }
  $("#regOk").disabled = true; $("#regMsg").textContent = "";
  try { await api.register(n); } catch (e) { $("#regMsg").textContent = "Gagal mendaftar: " + (e.message || e.code); }
  $("#regOk").disabled = false;
};

/* ================= tanpa zoom ================= */
["gesturestart", "gesturechange", "gestureend"].forEach((ev) => document.addEventListener(ev, (e) => e.preventDefault(), { passive: false }));
document.addEventListener("touchmove", (e) => { if (e.touches && e.touches.length > 1) e.preventDefault(); }, { passive: false });

/* ================= PWA ================= */
// iOS (aplikasi di layar utama) kadang memberi tinggi layar kurang sebesar status bar → sisa ruang kosong di bawah.
// Ukur selisihnya lalu tarik isi & bar bawah sampai ke dasar layar.
function fitVH() {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const sa = navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
  let gap = 0;
  if (ios && sa) {
    const sh = innerWidth < innerHeight ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height);
    gap = Math.round(sh - innerHeight);
    if (gap < 0 || gap > 120) gap = 0;
  }
  document.documentElement.style.setProperty("--vgap", gap + "px");
}
fitVH();
addEventListener("resize", fitVH);
addEventListener("orientationchange", () => setTimeout(fitVH, 300));
addEventListener("pageshow", fitVH);
setTimeout(fitVH, 500);
try { initSky(); } catch (e) { console.error(e); }
try { navigator.storage?.persist?.(); } catch {}
if ("serviceWorker" in navigator && location.protocol !== "file:") addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
// versi baru terbit → muat ulang otomatis saat aplikasi dibuka lagi (iPhone sering menyimpan halaman lama di memori)
{ let ver = null; const v = async () => { try { const t = await (await fetch("sw.js", { cache: "no-store" })).text(); return (t.match(/tepi-absen-v\d+/) || [""])[0]; } catch { return null; } };
  v().then((x) => (ver = x));
  document.addEventListener("visibilitychange", async () => { if (document.visibilityState !== "visible" || !ver) return; const x = await v(); if (x && x !== ver && sheet.hidden && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "")) location.reload(); }); }
const isStandalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
/* ---------- notifikasi aplikasi (Web Push): masuk walau aplikasi ditutup ---------- */
const pushOk = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const b64u = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const pushKey = "tepi-push-on";
function pushState() {
  if (!api || api.mode === "demo" || !user || (role !== "bar" && role !== "hb")) return "";
  if (isIOS && !isStandalone()) return "install";
  if (!pushOk()) return "";
  if (Notification.permission === "denied") return "denied";
  let on = ""; try { on = localStorage.getItem(pushKey) || ""; } catch {}
  if (Notification.permission === "granted" && on === user.uid) { let t = ""; try { t = localStorage.getItem(pushKey + "-tes") || ""; } catch {} return t === user.uid ? "" : "test"; }
  return "off";
}
let pushBarHtml = null;
function renderPushBar() {
  const st = pushState(), ic = `<i>${svg("bell", 18)}</i>`;
  const html = st === "off" ? `${ic}<span>Aktifkan notifikasi supaya pengingat tetap masuk walau aplikasi ditutup.</span><button class="btn sm pri" data-push>Aktifkan</button>`
    : st === "install" ? `${ic}<span>Supaya notifikasi bisa masuk, pasang aplikasi ke layar utama dulu, lalu buka dari ikonnya.</span><button class="btn sm" data-pushinst>Caranya</button>`
    : st === "test" ? `${ic}<span>Notifikasi sudah aktif ✓ Kirim tes untuk memastikan notifikasi masuk ke HP ini.</span><button class="btn sm pri" data-pushtes>Kirim tes</button>`
    : st === "denied" ? `${ic}<span>Notifikasi diblokir. Buka <b>Pengaturan HP → Notifikasi → Tepi Absen</b>, lalu izinkan.</span>` : "";
  if (html === pushBarHtml) return; pushBarHtml = html;
  document.querySelectorAll(".pushbar").forEach((el) => { el.hidden = !html; el.innerHTML = html; });
}
async function syncPush() {
  const reg = await navigator.serviceWorker.ready, { key } = await api.fn("push_key");
  let s = await reg.pushManager.getSubscription();
  if (s && s.options?.applicationServerKey && b64u(s.options.applicationServerKey) !== key) { await s.unsubscribe().catch(() => {}); s = null; }
  if (!s) s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64u(key) });
  await api.fn("push_sub", { sub: s.toJSON(), ua: navigator.userAgent });
  try { localStorage.setItem(pushKey, user.uid); } catch {}
}
async function enablePush(btn) {
  if (btn) btn.disabled = true;
  try {
    const perm = await Notification.requestPermission(); // harus langsung dari ketukan (syarat iPhone)
    if (perm !== "granted") { toast(perm === "denied" ? "Notifikasi ditolak. Izinkan dari Pengaturan HP." : "Notifikasi belum diizinkan"); return; }
    await syncPush(); toast("Notifikasi aktif ✓");
    api.fn("push_test").then((j) => { if (j.sent) { try { localStorage.setItem(pushKey + "-tes", user.uid); } catch {} pushBarHtml = null; render(); } }, () => {});
  } catch (e) { fail(e); }
  finally { if (btn) btn.disabled = false; pushBarHtml = null; render(); }
}
// perangkat yang sudah mengizinkan: perbarui langganan diam-diam setiap masuk
function autoPush() { if (api?.mode === "demo" || !pushOk() || Notification.permission !== "granted" || (isIOS && !isStandalone())) return; syncPush().then(() => { pushBarHtml = null; render(); }, () => {}); }
async function signOutAll() {
  try {
    if (pushOk() && api.mode !== "demo") await Promise.race([(async () => { const s = await (await navigator.serviceWorker.ready).pushManager.getSubscription(); if (s) { await api.fn("push_unsub", { endpoint: s.endpoint }).catch(() => {}); await s.unsubscribe(); } })(), new Promise((r) => setTimeout(r, 3000))]);
    localStorage.removeItem(pushKey);
  } catch {}
  api.signOut();
}
async function testPush(b) {
  b.disabled = true;
  try { const j = await api.fn("push_test"); if (j.sent) { toast("Notifikasi tes terkirim. Cek bagian atas layar HP-mu."); try { localStorage.setItem(pushKey + "-tes", user.uid); } catch {} } else { await syncPush(); const k = await api.fn("push_test"); toast(k.sent ? "Notifikasi tes terkirim" : "Belum terkirim. Tutup aplikasi, buka lagi, lalu coba lagi."); if (k.sent) try { localStorage.setItem(pushKey + "-tes", user.uid); } catch {} } }
  catch (e) { fail(e); }
  finally { b.disabled = false; pushBarHtml = null; render(); }
}
document.addEventListener("click", (e) => { if (e.target.closest("[data-pushtes]")) return testPush(e.target.closest("[data-pushtes]")); const b = e.target.closest("[data-push]"); if (b) enablePush(b); else if (e.target.closest("[data-pushinst]")) $("#installBtn").click(); });
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvt = e; $("#installBtn").hidden = false; });
if (isIOS && !isStandalone()) $("#installBtn").hidden = false;
addEventListener("appinstalled", () => { $("#installBtn").hidden = true; toast("Aplikasi terpasang di HP"); });
// Ajak pasang jadi aplikasi (layar utama) begitu barista berhasil masuk
const isAndroid = /android/i.test(navigator.userAgent);
const IOS_SHARE = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg>';
function openInstall(auto) {
  if (isStandalone()) return;
  const head = `<div style="display:grid;justify-items:center;gap:6px;text-align:center"><img src="absen-192.png" alt="" width="72" height="72" style="border-radius:18px;box-shadow:0 8px 20px rgba(15,43,45,.25)"><h2 style="margin:6px 0 0">Pasang Tepi Absen</h2><p class="sub" style="margin:0">Jadi aplikasi di layar utama HP: buka sekali ketuk, layar penuh, tetap masuk.</p></div>`;
  const later = auto ? '<button class="btn" id="instLater">Nanti</button>' : '<button class="btn" data-close>Tutup</button>';
  let body;
  if (installEvt) body = `<div class="acts">${later}<button class="btn pri" id="instGo" style="flex:1">Pasang sekarang</button></div>`;
  else if (isIOS) body = `<ol class="steps"><li>${/crios|fxios|edgios/i.test(navigator.userAgent) ? "Buka alamat ini di <b>Safari</b>, lalu tekan" : "Tekan"} tombol <b>Bagikan</b> ${IOS_SHARE} di bawah layar.</li><li>Gulir lalu pilih <b>Tambah ke Layar Utama</b>.</li><li>Tekan <b>Tambah</b>. Buka Tepi Absen dari ikon di layar utama.</li></ol><div class="acts">${later}<button class="btn pri" data-close style="flex:1">Mengerti</button></div>`;
  else body = `<ol class="steps"><li>Tekan menu <b>⋮</b> di pojok kanan atas browser.</li><li>Pilih <b>Instal aplikasi</b> atau <b>Tambahkan ke layar utama</b>.</li><li>Buka Tepi Absen dari ikon di layar utama.</li></ol><div class="acts">${later}<button class="btn pri" data-close style="flex:1">Mengerti</button></div>`;
  open(head + body, () => {
    $("#instGo")?.addEventListener("click", async () => { const ev = installEvt; close(); if (!ev) return; ev.prompt(); const r = await ev.userChoice.catch(() => null); installEvt = null; $("#installBtn").hidden = true; if (r?.outcome !== "accepted") instSnooze(); });
    $("#instLater")?.addEventListener("click", () => { instSnooze(); close(); });
  });
}
const instSnooze = () => { try { localStorage.setItem("tepi-inst-later", String(Date.now())); } catch {} };
let instAsked = false;
function maybeInstall() {
  if (instAsked || role !== "bar" || isStandalone() || !(isIOS || isAndroid)) return;
  let t = 0; try { t = +localStorage.getItem("tepi-inst-later") || 0; } catch {}
  if (Date.now() - t < 24 * 3600e3) return;
  instAsked = true;
  setTimeout(() => { if (role === "bar" && !isStandalone() && $("#sheet").hidden) openInstall(true); }, 2500);
}
$("#installBtn").onclick = () => openInstall(false);

/* ================= mulai ================= */
document.querySelectorAll(".kafe").forEach((e) => (e.textContent = NAMA_KEDAI));
document.title = NAMA_KEDAI;
view = location.hash.slice(1);
render();
(async () => {
  try { api = await createBackend(); }
  catch (e) { console.error(e); role = "load"; hideSplash(true); $("#v-load").innerHTML = `<h1>Tidak bisa terhubung</h1><p class="sub">Periksa koneksi internet lalu muat ulang. (${esc(e.message || e)})</p>`; render(); return; }
  const demo = api.mode === "demo";
  $("#demoBar").hidden = !demo; $("#realLogin").hidden = demo; $("#demoLogin").hidden = !demo;
  api.onRecovery?.(() => open(`<h2>Buat kata sandi baru</h2><label>Kata sandi baru<input id="npw" type="password" autocomplete="new-password" autofocus></label><div class="acts"><button class="btn pri" id="npwOk">Simpan</button></div>`, () => { $("#npwOk").onclick = async () => { const p = $("#npw").value; if (p.length < 6) { toast("Minimal 6 karakter"); return; } try { await api.setPassword(p); close(); toast("Kata sandi diperbarui"); } catch (e) { fail(e); } }; }));
  api.onAuth((u) => {
    unsubAll(); hbc = {}; people = {}; hr = {}; attM = {}; attC = {}; req = {}; wst = {}; order = {}; sched = {}; ot = {}; shop = {}; waMap = {}; piket = {}; soM = {}; inv = {}; mates = {}; bWk = null; pay = {}; sugg = null; menuHtml = ""; sd = {}; ice = {}; sqPick = ""; sqBuilt = 0; sqMore = false;
    user = u;
    if (!u) { role = "login"; render(); return; }
    sub("cfg", 1, () => api.listenDoc("cfg/main", (d) => { cfg = { ...structuredClone(DEF_CFG), ...(d || {}) }; render(); }, onErr));
    if (isHeadUser(u)) { startHead(); return; }
    role = "load"; render();
    sub("me", 1, () => api.listenDoc("people/" + u.uid, (d) => {
      if (d && d.pending) { people[u.uid] = d; role = "wait"; render(); }
      else if (d) { people[u.uid] = d; if (role !== "bar" && role !== "off") startBarista(); else render(); }
      else {
        let pend = ""; try { pend = sessionStorage.getItem("tepi-reg-name") || ""; } catch {}
        if (pend) { try { sessionStorage.removeItem("tepi-reg-name"); } catch {} api.register(pend).then((r) => toast(r === "barista" ? "Akunmu sudah aktif, selamat bekerja!" : "Pendaftaran terkirim ke head bar"), (e) => { role = "reg"; $("#regName").value = pend; $("#regMsg").textContent = e.message; render(); }); role = "load"; render(); return; }
        role = "reg"; if (!$("#regName").value) $("#regName").value = u.name || ""; render();
      }
    }, onErr));
  });
})();

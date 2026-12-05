// Tepi Absen · Edge Function "tepi-absen"
// - Pengingat list belanja harian lewat WhatsApp (dipanggil penjadwal pg_cron tiap 5 menit)
// - Barista mengirim list belanja → otomatis ke WA head bar & grup WA vendor (khusus bahan baku vendor)
// Pengiriman WhatsApp memakai token Fonnte yang sama dengan sistem Tepi (tepi_private.wa).
// Fungsi ini terpisah dari tepi-pay supaya pembayaran tidak terganggu.
// - Notifikasi aplikasi (Web Push) ikut dikirim untuk setiap pengingat, masuk walau aplikasi ditutup.
import { sendPush, makeVapid, type Vapid, type Sub } from "./push.ts";

const URL_ = Deno.env.get("SUPABASE_URL") || "";
const KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const H = { apikey: KEY, Authorization: "Bearer " + KEY, "Content-Type": "application/json" };
const rest = (p: string, init: RequestInit = {}) => fetch(URL_ + "/rest/v1/" + p, { ...init, headers: { ...H, ...((init.headers as Record<string, string>) || {}) } });
async function q(p: string) { const r = await rest(p); if (!r.ok) throw new Error("db " + r.status + " " + (await r.text())); return await r.json(); }
async function upsert(table: string, row: unknown, conflict: string) {
  const r = await rest(`${table}?on_conflict=${conflict}`, { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(row) });
  if (!r.ok) throw new Error("simpan " + table + " " + r.status + " " + (await r.text()));
}
async function setting(key: string) { const a = await q(`tepi_private?key=eq.${key}&select=value`); return a[0]?.value || null; }
async function saveSetting(key: string, patch: Record<string, unknown>) { const cur = (await setting(key)) || {}; await upsert("tepi_private", { key, value: { ...cur, ...patch }, updated_at: new Date().toISOString() }, "key"); }

/* ---------- waktu WIB ---------- */
const pad = (n: number) => String(n).padStart(2, "0");
const wib = () => new Date(Date.now() + 7 * 3600e3);
const iso = (d: Date) => d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate());
const addDays = (s: string, n: number) => { const d = new Date(s + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const mins = (t: string) => { const [a, b] = String(t || "0:0").split(":").map(Number); return a * 60 + (b || 0); };
const HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"], BLN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const tgl = (s: string) => { const d = new Date(s + "T00:00:00Z"); return `${HARI[d.getUTCDay()]}, ${d.getUTCDate()} ${BLN[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
const qn = (n: number) => (Number(n) || 0).toLocaleString("id-ID", { maximumFractionDigits: 2 });
// deno-lint-ignore no-explicit-any
const shiftAt = (s: any, d: string) => { const o = s?.days?.[new Date(d + "T00:00:00Z").getUTCDay()]; return o?.start ? { ...s, start: o.start, end: o.end || s.end } : s; };

/* ---------- WhatsApp (Fonnte) ---------- */
async function fonnte(target: string, message: string, fileUrl = "") {
  const w = (await setting("wa")) || {};
  if (!w.token) throw new Error("Token Fonnte belum diatur di Backoffice");
  const fd = new FormData();
  const isGroup = /@g\.us$/.test(target) || /[^0-9+]/.test(target);
  if (isGroup) fd.append("target", target);
  else { fd.append("target", String(target).replace(/\D/g, "").replace(/^62/, "0")); fd.append("countryCode", "62"); }
  fd.append("message", message);
  if (fileUrl) { fd.append("url", fileUrl); fd.append("filename", "amplop.jpg"); }
  const r = await fetch("https://api.fonnte.com/send", { method: "POST", headers: { Authorization: String(w.token).trim() }, body: fd });
  const j = await r.json().catch(() => ({}));
  if (!(j.status === true || j.Status === true)) throw new Error("Fonnte: " + (j.reason || j.detail || "HTTP " + r.status));
  return j;
}
async function fonnteGroups(refresh: boolean) {
  const w = (await setting("wa")) || {};
  if (!w.token) throw new Error("Token Fonnte belum diatur di Backoffice");
  const h = { Authorization: String(w.token).trim() };
  if (refresh) await fetch("https://api.fonnte.com/fetch-group", { method: "POST", headers: h }).catch(() => {});
  const r = await fetch("https://api.fonnte.com/get-whatsapp-group", { method: "POST", headers: h });
  const j = await r.json().catch(() => ({}));
  if (!(j.status === true || j.Status === true)) throw new Error("Fonnte: " + (j.reason || j.detail || "belum ada grup, ketuk Muat ulang"));
  // deno-lint-ignore no-explicit-any
  return (j.data || []).map((g: any) => ({ id: String(g.id || ""), name: String(g.name || g.subject || g.id || "") })).filter((g: { id: string }) => g.id);
}

/* ---------- data ---------- */
async function cfg() { const a = await q("absen_cfg?id=eq.1&select=data"); return a[0]?.data || {}; }
async function names(ids: string[]) { if (!ids.length) return {}; const a = await q(`staff?user_id=in.(${ids.join(",")})&select=user_id,name,email`); return Object.fromEntries(a.map((r: { user_id: string; name: string; email: string }) => [r.user_id, r.name || (r.email || "").split("@")[0]])); }
async function phones(ids: string[]) { if (!ids.length) return {}; const a = await q(`absen_wa?user_id=in.(${ids.join(",")})&select=user_id,wa`); return Object.fromEntries(a.map((r: { user_id: string; wa: string }) => [r.user_id, r.wa])); }
async function authUser(req: Request) {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const r = await fetch(URL_ + "/auth/v1/user", { headers: { apikey: KEY, Authorization: "Bearer " + token } });
  if (!r.ok) return null;
  const u = await r.json();
  return u?.id && !u.is_anonymous ? u : null;
}
/* ---------- notifikasi aplikasi (Web Push) ---------- */
async function vapid(): Promise<Vapid> {
  const s = await setting("push"); if (s?.jwk && s?.pub) return s;
  await saveSetting("push", await makeVapid("https://tepipangandaran.web.id"));
  return await setting("push");
}
type Note = { title: string; body: string; url?: string; tag?: string };
const APP = "https://tepipangandaran.web.id/absen/";
async function push(uids: string[], n: Note) {
  uids = [...new Set(uids.filter(Boolean))]; if (!uids.length) return 0;
  const rows = await q(`absen_push?user_id=in.(${uids.join(",")})&select=endpoint,sub`); if (!rows.length) return 0;
  const v = await vapid(); let ok = 0;
  await Promise.all(rows.map(async (r: { endpoint: string; sub: Sub }) => {
    try {
      const st = await sendPush(v, r.sub, { ...n, url: n.url || APP });
      if (st >= 200 && st < 300) { ok++; await rest(`absen_push?endpoint=eq.${encodeURIComponent(r.endpoint)}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ last_ok: new Date().toISOString() }) }); }
      else if (st === 404 || st === 410) await rest(`absen_push?endpoint=eq.${encodeURIComponent(r.endpoint)}`, { method: "DELETE" });
    } catch (_) { /* satu perangkat gagal tidak menghentikan yang lain */ }
  }));
  return ok;
}
const adminIds = async () => (await q("admins?select=user_id")).map((r: { user_id: string }) => r.user_id);
const pushAdmins = async (n: Note) => { try { return await push(await adminIds(), n); } catch (_) { return 0; } };
// kirim ke satu barista: notifikasi aplikasi dulu. WhatsApp (hemat kuota Fonnte) hanya untuk pengingat penting
// dan hanya kalau notifikasi aplikasi tidak sampai ke perangkat mana pun.
async function notify(uid: string, wa: string | undefined, msg: string, n: Note, important = false) {
  const r: string[] = []; let k = 0;
  try { k = await push([uid], n); if (k) r.push(`notif ${k} perangkat`); } catch (_) { /* abaikan */ }
  if (important && !k && wa) { try { await fonnte(wa, msg); r.push("WA terkirim"); } catch (e) { r.push("WA gagal: " + String((e as Error).message)); } }
  return r.length ? r.join(" · ") : important ? "belum ada nomor WA / notifikasi" : "notifikasi aplikasi belum aktif (WA tidak dikirim)";
}

const isAdmin = async (uid: string) => (await q(`admins?user_id=eq.${uid}&select=user_id`)).length > 0;
async function isStaff(uid: string) {
  const s = await q(`staff?user_id=eq.${uid}&select=role,name`);
  if (!s[0] || !["kasir", "dapur", "barista"].includes(s[0].role)) return null;
  const hr = await q(`absen_hr?user_id=eq.${uid}&select=active`);
  if (hr[0] && hr[0].active === false) return null;
  return s[0];
}

/* ---------- pengingat jam 20.00 ---------- */
// deno-lint-ignore no-explicit-any
async function whoOnShift(c: any, day: string, atMin: number) {
  const rows = await q(`absen_sched?date=eq.${day}&select=user_id,shift`);
  const out: Record<string, string> = {};
  for (const r of rows) {
    // deno-lint-ignore no-explicit-any
    const s = shiftAt((c.shifts || []).find((x: any) => x.id === r.shift), day);
    if (!s || !s.start) continue;
    let a = mins(s.start), b = mins(s.end); if (b <= a) b += 1440;
    if (atMin >= a && atMin < b) out[r.user_id] = s.name;
  }
  if (!Object.keys(out).length) {
    const att = await q(`absen_att?date=eq.${day}&s=eq.H&out_ts=is.null&select=user_id`);
    for (const r of att) out[r.user_id] = "";
  }
  // buang staf nonaktif
  const ids = Object.keys(out);
  if (ids.length) { const off = await q(`absen_hr?user_id=in.(${ids.join(",")})&active=eq.false&select=user_id`); for (const r of off) delete out[r.user_id]; }
  return out;
}
async function sendReminders(force = false) {
  const c = await cfg(), now = wib(), day = iso(now), nowMin = now.getUTCHours() * 60 + now.getUTCMinutes();
  const at = mins(c.remindAt || "20:00");
  if (!force) {
    if (c.remindOn === false) return { skipped: "off" };
    const st = (await setting("absen")) || {};
    if (st.last_remind === day) return { skipped: "sudah" };
    if (nowMin < at || nowMin > at + 120) return { skipped: "bukan waktunya" };
    await saveSetting("absen", { last_remind: day });
  }
  const on = await whoOnShift(c, day, at), ids = Object.keys(on), nm = await names(ids), ph = await phones(ids);
  const link = (c.siteUrl || "https://tepipangandaran.web.id/absen/") + "#bbelanja";
  const besok = tgl(addDays(day, 1));
  const res: Record<string, string> = {};
  for (const id of ids) {
    const msg = `Halo ${nm[id] || "barista"} 👋\nSudah jam ${c.remindAt || "20:00"}, waktunya list *belanja harian* untuk besok (${besok}).\n\nIsi di sini ya:\n${link}\n\nList akan otomatis terkirim ke head bar. Terima kasih! ☕`;
    res[nm[id] || id] = await notify(id, ph[id], msg, { title: "🛒 Waktunya list belanja", body: `Isi list belanja harian untuk besok (${besok}).`, url: link, tag: "belanja" });
  }
  if (!ids.length) await pushAdmins({ title: "⚠️ Pengingat belanja", body: `Jam ${c.remindAt || "20:00"} tidak ada barista yang bertugas. Isi list belanja dari aplikasi.`, url: APP + "#hbelanja", tag: "belanja" });
  if (!ids.length && c.hbWa) { try { await fonnte(c.hbWa, `⚠️ Pengingat belanja jam ${c.remindAt || "20:00"}: tidak ada barista yang terjadwal / sedang bekerja. Isi list belanja dari aplikasi Tepi Absen.`); } catch (_) { /* abaikan */ } }
  return { day, sent: res };
}

/* ---------- pengingat jadwal besok, belum absen, laporan mingguan ---------- */
const mondayOf = (d: string) => { const x = new Date(d + "T00:00:00Z"); return addDays(d, -((x.getUTCDay() + 6) % 7)); };
const dowOf = (d: string) => new Date(d + "T00:00:00Z").getUTCDay();
const PIKET: Record<string, string> = { so: "Stock Opname", freezer: "Bersihkan Freezer", chiller: "Bersihkan Chiller/Showcase", storage: "Bersihkan Storage/Property Cafe" };
// deno-lint-ignore no-explicit-any
function pkWho(c: any, task: string, d: string) { const w = c.piketW?.[mondayOf(d)]; return String((w ? w[task]?.[dowOf(d)] : c.piket?.[task]?.[dowOf(d)]) || ""); }
// deno-lint-ignore no-explicit-any
const shiftOfRow = (c: any, id: string, d: string) => shiftAt((c.shifts || []).find((x: any) => x.id === id), d);
async function inWindow(key: string, at: number, nowMin: number, mark: string) {
  const st = (await setting("absen")) || {};
  if (st[key] === mark || nowMin < at || nowMin > at + 120) return false;
  await saveSetting("absen", { [key]: mark }); return true;
}
// deno-lint-ignore no-explicit-any
async function remindTomorrow(c: any, day: string, nowMin: number, force = false) {
  if (!force && (c.tmrOn === false || !(await inWindow("last_tmr", mins(c.tmrAt || "19:00"), nowMin, day)))) return { skipped: true };
  const tmr = addDays(day, 1), rows = await q(`absen_sched?date=eq.${tmr}&select=user_id,shift`);
  const ids = rows.map((r: { user_id: string }) => r.user_id), nm = await names(ids), ph = await phones(ids), res: Record<string, string> = {};
  for (const r of rows) {
    const s = r.shift === "off" ? null : shiftOfRow(c, r.shift, tmr), pk = Object.keys(PIKET).filter((t) => pkWho(c, t, tmr) === r.user_id).map((t) => PIKET[t]);
    const msg = s ? `Halo ${nm[r.user_id] || "barista"} 👋\nBesok *${tgl(tmr)}* kamu shift *${s.name} ${s.start}–${s.end}*.${pk.length ? `\nPiket: *${pk.join(", ")}*.` : ""}\n\nJangan lupa absen masuk ya ☕` : `Halo ${nm[r.user_id] || "barista"} 👋\nBesok *${tgl(tmr)}* kamu *libur*. Selamat istirahat! 🌴`;
    res[nm[r.user_id] || r.user_id] = await notify(r.user_id, ph[r.user_id], msg, s ? { title: `📅 Besok shift ${s.name} ${s.start}–${s.end}`, body: `${tgl(tmr)}${pk.length ? ` · Piket: ${pk.join(", ")}` : ""}. Jangan lupa absen masuk ☕`, tag: "besok" } : { title: "🌴 Besok kamu libur", body: `${tgl(tmr)}. Selamat istirahat!`, tag: "besok" });
  }
  return { tmr, sent: res };
}
// deno-lint-ignore no-explicit-any
async function lateAlerts(c: any, day: string, nowMin: number) {
  if (c.lateOn === false) return {};
  const after = Math.max(5, Number(c.lateAfter) || 15), rows = await q(`absen_sched?date=eq.${day}&shift=neq.off&select=user_id,shift`);
  const due = rows.filter((r: { user_id: string; shift: string }) => { const s = shiftOfRow(c, r.shift, day); if (!s?.start) return false; const a = mins(s.start); let b = mins(s.end); if (b <= a) b += 1440; return nowMin >= a + after && nowMin < b; });
  if (!due.length) return {};
  const st = (await setting("absen")) || {}, done: string[] = st.late?.date === day ? st.late.ids || [] : [];
  const todo = due.filter((r: { user_id: string }) => !done.includes(r.user_id)); if (!todo.length) return {};
  const att = await q(`absen_att?date=eq.${day}&user_id=in.(${todo.map((r: { user_id: string }) => r.user_id).join(",")})&select=user_id`), has = new Set(att.map((a: { user_id: string }) => a.user_id));
  const miss = todo.filter((r: { user_id: string }) => !has.has(r.user_id)); const ids = miss.map((r: { user_id: string }) => r.user_id);
  await saveSetting("absen", { late: { date: day, ids: [...done, ...todo.map((r: { user_id: string }) => r.user_id)] } });
  if (!ids.length) return {};
  const nm = await names(ids), ph = await phones(ids), res: Record<string, string> = {};
  for (const r of miss) {
    const s = shiftOfRow(c, r.shift, day);
    res[nm[r.user_id] || r.user_id] = await notify(r.user_id, ph[r.user_id], `⏰ Halo ${nm[r.user_id] || "barista"}, shift *${s.name}* mulai ${s.start} tapi kamu belum absen masuk.\nKalau sudah di kafe, absen sekarang ya: ${(c.siteUrl || "https://tepipangandaran.web.id/absen/")}`, { title: "⏰ Kamu belum absen masuk", body: `Shift ${s.name} mulai ${s.start}. Kalau sudah di kafe, absen sekarang ya.`, url: APP + "#babsen", tag: "telat" }, true);
  }
  await pushAdmins({ title: `⏰ ${miss.length} barista belum absen`, body: miss.map((r: { user_id: string; shift: string }) => { const s = shiftOfRow(c, r.shift, day); return `${nm[r.user_id] || "?"} (${s.name} ${s.start})`; }).join(", "), url: APP + "#habsen", tag: "telat-hb" });
  if (c.hbWa) { try { await fonnte(c.hbWa, `⏰ *Belum absen* (${tgl(day)})\n${miss.map((r: { user_id: string; shift: string }) => { const s = shiftOfRow(c, r.shift, day); return `• ${nm[r.user_id] || "?"} — shift ${s.name} ${s.start}`; }).join("\n")}`); } catch (_) { /* abaikan */ } }
  return { late: res };
}
// jam 17.30: barista terjadwal yang belum absen sama sekali → notifikasi wajib dibuka.
// Lokasi dicek di aplikasi saat notifikasi diketuk: di kafe → absen sekarang, di luar → wajib isi keterangan.
// deno-lint-ignore no-explicit-any
async function missCheck(c: any, day: string, nowMin: number, force = false) {
  if (!force && (c.missOn === false || !(await inWindow("last_miss", mins(c.missAt || "17:30"), nowMin, day)))) return { skipped: true };
  const rows = await q(`absen_sched?date=eq.${day}&shift=neq.off&select=user_id,shift`); if (!rows.length) return { none: true };
  const ids = rows.map((r: { user_id: string }) => r.user_id);
  const att = await q(`absen_att?date=eq.${day}&user_id=in.(${ids.join(",")})&select=user_id`), has = new Set(att.map((a: { user_id: string }) => a.user_id));
  const off = new Set((await q(`absen_hr?user_id=in.(${ids.join(",")})&active=eq.false&select=user_id`)).map((r: { user_id: string }) => r.user_id));
  const miss = rows.filter((r: { user_id: string }) => !has.has(r.user_id) && !off.has(r.user_id)); if (!miss.length) return { none: true };
  const mids = miss.map((r: { user_id: string }) => r.user_id), nm = await names(mids), ph = await phones(mids), res: Record<string, string> = {};
  for (const r of miss) {
    const n = (nm[r.user_id] || "").split(" ")[0] || "barista";
    let k = 0; try { k = await push([r.user_id], { title: "⚠️ Kamu belum absen hari ini", body: "Wajib dibuka: ketuk untuk absen sekarang atau beri keterangan kenapa tidak masuk.", url: APP + "#babsen", tag: "miss" }); } catch (_) { /* abaikan */ }
    if (k) { res[n] = `notif ${k} perangkat`; continue; }
    if (ph[r.user_id]) { try { await fonnte(ph[r.user_id], `⚠️ Halo ${n}, kamu belum absen hari ini.\nBuka aplikasi untuk absen, atau isi keterangan kenapa tidak masuk (wajib):\n${c.siteUrl || APP}`); res[n] = "WA terkirim"; } catch (e) { res[n] = String((e as Error).message); } }
    else res[n] = "belum ada notifikasi / WA";
  }
  return { miss: res };
}
// jam shift selesai: barista yang sudah absen masuk tapi belum absen pulang → ingatkan absen pulang (sekali per hari)
// deno-lint-ignore no-explicit-any
async function outRemind(c: any, day: string, nowMin: number) {
  if (c.outOn === false) return {};
  const att = await q(`absen_att?date=eq.${day}&s=eq.H&out_ts=is.null&out_txt=is.null&select=user_id,ts,in_txt`); if (!att.length) return {};
  const st = (await setting("absen")) || {}, done: string[] = st.outr?.date === day ? st.outr.ids || [] : [];
  const todo = att.filter((a: { user_id: string; ts: string; in_txt: string }) => (a.ts || a.in_txt) && !done.includes(a.user_id)); if (!todo.length) return {};
  const sc = await q(`absen_sched?date=eq.${day}&user_id=in.(${todo.map((a: { user_id: string }) => a.user_id).join(",")})&select=user_id,shift`);
  const shOf: Record<string, string> = {}; for (const r of sc) shOf[r.user_id] = r.shift;
  const due = todo.filter((a: { user_id: string }) => { const s = shOf[a.user_id] && shOf[a.user_id] !== "off" ? shiftOfRow(c, shOf[a.user_id], day) : null; if (!s?.end) return false; let e = mins(s.end); if (e <= mins(s.start)) e += 1440; return nowMin >= e; });
  if (!due.length) return {};
  const ids = due.map((a: { user_id: string }) => a.user_id);
  await saveSetting("absen", { outr: { date: day, ids: [...done, ...ids] } });
  const nm = await names(ids), ph = await phones(ids), res: Record<string, string> = {};
  for (const id of ids) {
    const s = shiftOfRow(c, shOf[id], day), n = (nm[id] || "").split(" ")[0] || "barista";
    let k = 0; try { k = await push([id], { title: "🏁 Shift selesai, absen pulang dulu ya", body: `Shift ${s.name} sudah selesai jam ${s.end}. Ketuk untuk absen pulang.`, url: APP + "#babsen", tag: "pulang" }); } catch (_) { /* abaikan */ }
    if (k) { res[n] = `notif ${k} perangkat`; continue; }
    if (ph[id]) { try { await fonnte(ph[id], `🏁 Halo ${n}, shift ${s.name} sudah selesai jam ${s.end}.\nJangan lupa absen pulang di aplikasi ya:\n${c.siteUrl || APP}`); res[n] = "WA terkirim"; } catch (e) { res[n] = String((e as Error).message); } }
    else res[n] = "belum ada notifikasi / WA";
  }
  return { pulang: res };
}
// pagi hari: ucapan untuk barista yang libur hari ini (notifikasi aplikasi saja, tanpa WA)
// deno-lint-ignore no-explicit-any
async function offGreet(c: any, day: string, nowMin: number, force = false) {
  if (!force && (c.offOn === false || !(await inWindow("last_off", mins(c.offAt || "08:00"), nowMin, day)))) return { skipped: true };
  const rows = await q(`absen_sched?date=eq.${day}&shift=eq.off&select=user_id`); if (!rows.length) return { none: true };
  const ids = rows.map((r: { user_id: string }) => r.user_id), nm = await names(ids), res: Record<string, string> = {};
  for (const id of ids) {
    const n = (nm[id] || "").split(" ")[0] || "kamu";
    try { const k = await push([id], { title: "🌴 Selamat istirahat!", body: `Hari ini kamu libur, ${n}. Have a nice day ☀️`, tag: "libur" }); res[n] = k ? `notif ${k} perangkat` : "belum aktifkan notifikasi"; } catch (e) { res[n] = String((e as Error).message); }
  }
  return { libur: res };
}
// deno-lint-ignore no-explicit-any
async function weeklyReport(c: any, day: string, nowMin: number, force = false) {
  const thisMon = mondayOf(day);
  if (!force && (c.reportOn === false || dowOf(day) !== 1 || !(await inWindow("last_report", mins(c.reportAt || "08:00"), nowMin, thisMon)))) return { skipped: true };
  if (!c.hbWa) return { skipped: "Nomor WA head bar belum diisi" };
  const mon = addDays(thisMon, -7), sun = addDays(thisMon, -1), rng = `date=gte.${mon}&date=lte.${sun}`;
  const [staff, sched, att, ot, wst, pk, so] = await Promise.all([
    q(`staff?role=in.(barista,kasir,dapur)&select=user_id,name`), q(`absen_sched?${rng}&select=user_id,date,shift`), q(`absen_att?${rng}&select=user_id,date,s,in_txt`),
    q(`absen_ot?${rng}&status=eq.ok&select=user_id,minutes,rate,kind`), q(`absen_wst?${rng}&select=name,qty,unit`), q(`absen_piket?${rng}&select=date,task`), q(`absen_so?${rng}&select=date,user_id,kind&order=created_at.desc&limit=1`)]);
  const nm: Record<string, string> = Object.fromEntries(staff.map((r: { user_id: string; name: string }) => [r.user_id, r.name]));
  // deno-lint-ignore no-explicit-any
  const row: Record<string, any> = {}; for (const id of Object.keys(nm)) row[id] = { H: 0, T: 0, I: 0, A: 0, ot: 0 };
  const sc: Record<string, string> = {}; for (const r of sched) sc[r.user_id + r.date] = r.shift;
  const at: Record<string, { s: string; in_txt: string }> = {}; for (const r of att) at[r.user_id + r.date] = r;
  for (const r of sched) {
    if (!row[r.user_id] || r.shift === "off") continue; const a = at[r.user_id + r.date];
    if (!a) { if (r.date < day) row[r.user_id].A++; continue; }
  }
  for (const r of att) {
    const x = row[r.user_id]; if (!x) continue;
    if (r.s === "H") { x.H++; const s = shiftOfRow(c, sc[r.user_id + r.date], r.date), st = s?.start || c.jam; if (st && r.in_txt && mins(r.in_txt) - mins(st) > (Number(c.tol) || 0)) x.T++; }
    else if (["I", "S", "C"].includes(r.s)) x.I++;
  }
  let otMin = 0, otRp = 0; for (const o of ot) { if (o.kind === "bu") { otRp += o.rate || 0; if (row[o.user_id]) row[o.user_id].bu = (row[o.user_id].bu || 0) + 1; continue; } otMin += o.minutes; otRp += Math.round((o.minutes / 60) * (o.rate || 0)); if (row[o.user_id]) row[o.user_id].ot += o.minutes; }
  const price = c.price || {}; let wRp = 0; for (const w of wst) wRp += (Number(w.qty) || 0) * (Number(price[String(w.name).trim().toLowerCase()]) || 0);
  const doneP = new Set(pk.map((p: { date: string; task: string }) => p.date + p.task)), missP: string[] = [];
  for (let i = 0; i < 7; i++) { const d = addDays(mon, i); for (const t of Object.keys(PIKET)) { const w = pkWho(c, t, d); if (w && !doneP.has(d + t)) missP.push(`${tgl(d).split(",")[0]} ${PIKET[t]} (${nm[w] || "?"})`); } }
  const rp = (n: number) => "Rp " + Math.round(n).toLocaleString("id-ID");
  const lines = Object.entries(row).filter(([, x]) => x.H || x.T || x.I || x.A).sort((a, b) => b[1].H - a[1].H).map(([id, x]) => `• ${nm[id]}: hadir ${x.H}${x.T ? `, telat ${x.T}` : ""}${x.I ? `, izin/cuti ${x.I}` : ""}${x.A ? `, *alpa ${x.A}*` : ""}${x.ot ? `, lembur ${x.ot / 60} jam` : ""}${x.bu ? `, back up ${x.bu} shift` : ""}`);
  const msg = `📊 *Laporan mingguan Tepi*\n${tgl(mon)} – ${tgl(sun)}\n\n*Kehadiran*\n${lines.join("\n") || "Belum ada data absen."}\n\n*Lembur disetujui:* ${otMin / 60} jam · ${rp(otRp)}\n*Waste:* ${wst.length} catatan${wRp ? ` · ${rp(wRp)}` : ""}\n*Piket terlewat:* ${missP.length ? `${missP.length}\n${missP.slice(0, 10).map((x) => "• " + x).join("\n")}` : "tidak ada 👍"}\n*Stock opname:* ${so[0] ? `${tgl(so[0].date)} oleh ${nm[so[0].user_id] || "?"}` : "belum ada minggu ini"}\n\n_Terkirim otomatis dari Tepi Absen_`;
  await fonnte(c.hbWa, msg);
  return { ok: true, mon };
}

/* ---------- setoran kas ---------- */
const rpx = (n: number) => "Rp " + Math.round(Number(n) || 0).toLocaleString("id-ID");
async function signUrl(path: string, secs = 7 * 86400) {
  const r = await fetch(`${URL_}/storage/v1/object/sign/absen-kas/${path.split("/").map(encodeURIComponent).join("/")}`, { method: "POST", headers: H, body: JSON.stringify({ expiresIn: secs }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.signedURL) throw new Error("Foto tidak ditemukan di penyimpanan");
  return URL_ + "/storage/v1" + j.signedURL;
}
// Tautan foto yang ramah Fonnte: berakhiran .jpg, tanpa query string (Fonnte tidak bisa mengambil tautan bergaya S3).
// Token = HMAC id setoran dengan kunci rahasia, jadi tautan tidak bisa ditebak.
async function kasToken(id: string) {
  const st = (await setting("absen")) || {};
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(String(st.tick_key || KEY)), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode("kas:" + id)));
  return [...sig].slice(0, 16).map((b) => b.toString(16).padStart(2, "0")).join("");
}
const kasUrl = async (id: string) => `${URL_}/functions/v1/tepi-absen/kas/${id}/${await kasToken(id)}.jpg`;
async function kasImage(id: string, tok: string) {
  if (tok !== (await kasToken(id))) return new Response("not found", { status: 404 });
  const k = (await q(`absen_kas?id=eq.${id}&select=photo`))[0];
  if (!k) return new Response("not found", { status: 404 });
  const r = await fetch(`${URL_}/storage/v1/object/absen-kas/${k.photo.split("/").map(encodeURIComponent).join("/")}`, { headers: { apikey: KEY, Authorization: "Bearer " + KEY } });
  if (!r.ok) return new Response("not found", { status: 404 });
  return new Response(r.body, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=604800" } });
}
// kirim foto amplop saja. Fonnte menolak pesan kosong, jadi keterangannya karakter tak terlihat
// (kalau ditolak, pakai "📷"); kalau lampiran tidak didukung sama sekali, kirim tautan fotonya.
async function sendImg(target: string, url: string) {
  let err = "";
  for (const cap of ["\u200b", "📷"]) { try { await fonnte(target, cap, url); return { mode: "foto", cap }; } catch (e) { err = String((e as Error).message); } }
  await fonnte(target, url); return { mode: "tautan", reason: err };
}
async function sendPhoto(target: string, url: string) { await sendImg(target, url); return "ok"; }
// deno-lint-ignore no-explicit-any
async function kasSend(user: any, admin: boolean, body: any) {
  const id = String(body.id || "").replace(/[^a-z0-9]/gi, "");
  const rows = await q(`absen_kas?id=eq.${id}&select=*`), k = rows[0];
  if (!k) throw new Error("Setoran tidak ditemukan");
  if (!admin && k.user_id !== user.id) throw new Error("Bukan setoranmu");
  const prev = k.sent || {};
  // mode gratis: barista membagikan foto sendiri lewat WhatsApp; aplikasi hanya mencatat sudah dibagikan
  if (body.shared) { const sent = { ...prev, share: "ok" }; await rest(`absen_kas?id=eq.${id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ sent }) }); return { ok: true, sent }; }
  if (!admin && prev.head === "ok" && prev.group === "ok") return { ok: true, sent: prev };
  const c = await cfg();
  if (c.kasFonnte !== true) return { ok: true, sent: prev, mode: "share" };
  const url = await kasUrl(id);
  const sent: Record<string, string> = { ...prev };
  const redo = admin && body.resend;
  if (redo || prev.head !== "ok") { if (c.hbWa) { try { sent.head = await sendPhoto(c.hbWa, url); } catch (e) { sent.head = String((e as Error).message); } } else sent.head = "Nomor WA head bar belum diatur"; }
  if (redo || prev.group !== "ok") { if (c.kasGroup) { try { sent.group = await sendPhoto(c.kasGroup, url); } catch (e) { sent.group = String((e as Error).message); } } else sent.group = "Grup pemasukan belum dipilih"; }
  await rest(`absen_kas?id=eq.${id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ sent }) });
  return { ok: true, sent };
}
// deno-lint-ignore no-explicit-any
async function kasRecap(c: any, day: string, nowMin: number, force = "") {
  if (!c.kasGroup) return { skipped: "grup pemasukan belum dipilih" };
  if (!force && c.kasRecapOn === false) return { skipped: "off" };
  const out: Record<string, string> = {};
  const send = async (from: string, to: string, title: string) => {
    const rows = await q(`absen_kas?date=gte.${from}&date=lte.${to}&select=date,user_id,shift,amount&order=date.asc,created_at.asc`);
    const nm = await names([...new Set(rows.map((r: { user_id: string }) => r.user_id))] as string[]);
    if (!rows.length) return "kosong"; // tidak ada setoran → jangan kirim apa-apa
    const tot = rows.reduce((a: number, r: { amount: number }) => a + r.amount, 0);
    let body = "";
    if (from === to) body = rows.map((r: { user_id: string; shift: string; amount: number }) => `• ${r.shift ? r.shift + " · " : ""}${nm[r.user_id] || "?"}: ${rpx(r.amount)}`).join("\n");
    else { const by: Record<string, number> = {}; for (const r of rows) by[r.date] = (by[r.date] || 0) + r.amount; const ds = Object.keys(by); body = ds.map((d) => `• ${tgl(d).replace(/ \d{4}$/, "")}: ${rpx(by[d])}`).join("\n"); if (ds.length > 1) body += `\n\nRata-rata/hari: ${rpx(tot / ds.length)}`; }
    await fonnte(c.kasGroup, `📊 *${title}*\n${from === to ? tgl(from) : `${tgl(from)} – ${tgl(to)}`}\n\n${body || "Belum ada setoran."}\n\n*Total: ${rpx(tot)}* (${rows.length} setoran)\n\n_Otomatis dari Tepi Absen_`);
    return "ok";
  };
  // rekap harian tidak dikirim otomatis (setoran harian cukup foto amplop); hanya lewat tombol manual
  if (force === "day") out.harian = await send(day, day, "Pemasukan harian Tepi");
  const mon = mondayOf(day);
  if (force === "week" || (!force && dowOf(day) === 1 && await inWindow("last_kas_week", mins(c.reportAt || "08:00"), nowMin, mon))) out.mingguan = await send(addDays(mon, -7), addDays(mon, -1), "Pemasukan mingguan Tepi");
  const m1 = day.slice(0, 8) + "01";
  if (force === "month" || (!force && day === m1 && await inWindow("last_kas_month", mins(c.reportAt || "08:00"), nowMin, m1))) { const pm = addDays(m1, -1); out.bulanan = await send(pm.slice(0, 8) + "01", pm, "Pemasukan bulanan Tepi"); }
  return out;
}

/* ---------- tukar shift ---------- */
// deno-lint-ignore no-explicit-any
async function swapNotify(user: any, admin: boolean, body: any) {
  const id = String(body.id || "").replace(/[^a-z0-9]/gi, "");
  const w = (await q(`absen_swap?id=eq.${id}&select=*`))[0];
  if (!w) throw new Error("Permintaan tidak ditemukan");
  if (!admin && w.from_uid !== user.id && w.to_uid !== user.id) throw new Error("Bukan permintaanmu");
  const c = await cfg(), nm = await names([w.from_uid, w.to_uid]), ph = await phones([w.from_uid, w.to_uid]);
  const A = nm[w.from_uid] || "Rekan", B = nm[w.to_uid] || "Rekan", link = c.siteUrl || "https://tepipangandaran.web.id/absen/", d = tgl(w.date);
  const got: Record<string, number> = {}, P = async (uid: string, title: string, b: string) => { got[uid] = (got[uid] || 0) + await push([uid], { title, body: b, url: APP + "#babsen", tag: "swap-" + id }).catch(() => 0); };
  // WA ke barista hanya untuk yang penting (ajakan & hasil akhir) dan hanya kalau notifikasi aplikasi tidak sampai
  const msgs: [string, string][] = [], W = (uid: string, m: string) => { if (!got[uid]) msgs.push([ph[uid], m]); };
  if (w.status === "mate") await P(w.to_uid, "🔁 Ajakan tukar shift", `${A} mengajak tukar shift ${d}. Setuju atau tolak di aplikasi.`);
  else if (w.status === "hb") { await pushAdmins({ title: "🔁 Tukar shift menunggu persetujuan", body: `${d}: ${A} (${w.from_shift}) ⇄ ${B} (${w.to_shift})`, url: APP + "#hdash", tag: "swap-" + id }); await P(w.from_uid, "🔁 Tukar shift disetujui rekan", `${B} setuju tukar shift ${d}. Menunggu head bar.`); }
  else if (w.status === "ok") { await P(w.from_uid, "✅ Tukar shift disetujui", `${d}: shift kamu sekarang ${w.to_shift}.`); await P(w.to_uid, "✅ Tukar shift disetujui", `${d}: shift kamu sekarang ${w.from_shift}.`); }
  else if (w.status === "no") { await P(w.from_uid, "❌ Tukar shift tidak disetujui", `${d} dengan ${B}. Jadwal tetap.`); if (w.decided_at && user.id !== w.to_uid) await P(w.to_uid, "❌ Tukar shift tidak disetujui", `${d} dengan ${A}. Jadwal tetap.`); }
  else if (w.status === "cancel") await P(w.to_uid, "↩️ Ajakan tukar shift dibatalkan", `${A} membatalkan ajakan tukar shift ${d}.`);
  if (w.status === "mate") W(w.to_uid, `🔁 *Ajakan tukar shift*\n${A} mengajak tukar shift pada *${d}*.\nKamu: ${w.to_shift} → *${w.from_shift}*\n${A}: ${w.from_shift} → ${w.to_shift}${w.note ? `\nAlasan: ${w.note}` : ""}\n\nSetuju atau tolak di aplikasi:\n${link}`);
  else if (w.status === "hb") { msgs.push([c.hbWa, `🔁 *Tukar shift menunggu persetujuan*\n${d}\n${A} (${w.from_shift}) ⇄ ${B} (${w.to_shift})${w.note ? `\nAlasan: ${w.note}` : ""}\n${B} sudah setuju. Putuskan di dashboard:\n${link}`]); }
  else if (w.status === "ok") for (const [u, sh] of [[w.from_uid, w.to_shift], [w.to_uid, w.from_shift]]) W(u, `✅ *Tukar shift disetujui*\n${d}: shift kamu sekarang *${sh}*. Jadwal & piket sudah diperbarui.`);
  else if (w.status === "no") { W(w.from_uid, `❌ Tukar shift ${d} dengan ${B} tidak disetujui. Jadwal tetap.`); if (w.decided_at && user.id !== w.to_uid) W(w.to_uid, `❌ Tukar shift ${d} dengan ${A} tidak disetujui head bar. Jadwal tetap.`); }
  const res: string[] = [];
  for (const [to, m] of msgs) { if (!to) { res.push("tanpa nomor"); continue; } try { await fonnte(to, m); res.push("ok"); } catch (e) { res.push(String((e as Error).message)); } }
  return { ok: true, sent: res };
}

/* ---------- ulang tahun & ulang tahun kerja ---------- */
// deno-lint-ignore no-explicit-any
async function birthdays(c: any, day: string, nowMin: number, force = false) {
  if (!force && (c.bdayOn === false || !(await inWindow("last_bday", mins(c.bdayAt || "07:00"), nowMin, day)))) return { skipped: true };
  const hr = await q(`absen_hr?active=eq.true&select=user_id,birth,start`), ids = hr.map((r: { user_id: string }) => r.user_id);
  const nm = await names(ids), ph = await phones(ids), md = day.slice(5), tmd = addDays(day, 1).slice(5), y = +day.slice(0, 4), res: Record<string, string> = {}, besok: string[] = [];
  for (const r of hr) {
    const n = (nm[r.user_id] || "").split(" ")[0] || "kamu";
    const ev: string[] = [];
    if (r.birth && r.birth.slice(5) === md) ev.push(`🎂 *Selamat ulang tahun, ${n}!* 🎉\nSemoga sehat selalu, makin bahagia, dan sukses terus. Terima kasih sudah jadi bagian dari Tepi ☕💛`);
    if (r.start && r.start.slice(5) === md && y - +r.start.slice(0, 4) >= 1) ev.push(`🎉 *Selamat ${y - +r.start.slice(0, 4)} tahun di Tepi, ${n}!*\nTerima kasih atas kerja kerasnya selama ini. Semangat terus! ☕`);
    if (r.birth && r.birth.slice(5) === tmd) besok.push(`🎂 ${nm[r.user_id]} ulang tahun ke-${y - +r.birth.slice(0, 4) + (tmd < md ? 1 : 0)}`);
    if (r.start && r.start.slice(5) === tmd && y - +r.start.slice(0, 4) >= 1) besok.push(`🎉 ${nm[r.user_id]} genap ${y - +r.start.slice(0, 4)} tahun di Tepi`);
    for (const m of ev) res[n] = await notify(r.user_id, ph[r.user_id], m, { title: m.split("\n")[0].replace(/\*/g, ""), body: m.split("\n").slice(1).join(" "), tag: "ultah" });
  }
  if (besok.length) await pushAdmins({ title: "📅 Besok hari spesial tim", body: besok.join(" · "), tag: "ultah-hb" });
  if (besok.length && c.hbWa) { try { await fonnte(c.hbWa, `📅 *Besok hari spesial tim*\n${besok.join("\n")}\n\nSiapkan ucapan atau kejutan kecil ya 🎁`); res.headbar = "terkirim"; } catch (e) { res.headbar = String((e as Error).message); } }
  return res;
}

/* ---------- data untuk spreadsheet rekap absen (periode tgl 25 – 24) ---------- */
const BLN_L = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const hhmm = (ts: string) => { const d = new Date(new Date(ts).getTime() + 7 * 3600e3); return pad(d.getUTCHours()) + "." + pad(d.getUTCMinutes()); };
// deno-lint-ignore no-explicit-any
async function sheetData(c: any, startYm: string) {
  const [y, m] = startYm.split("-").map(Number);
  const from = `${y}-${pad(m)}-25`, to = addDays(`${m === 12 ? y + 1 : y}-${pad(m === 12 ? 1 : m + 1)}-25`, -1);
  const m2 = m === 12 ? 1 : m + 1, y2 = m === 12 ? y + 1 : y;
  const title = `${BLN_L[m - 1]} - ${BLN_L[m2 - 1]} ${y2}`;
  const rng = `date=gte.${from}&date=lte.${to}`;
  const [staff, inv, hr, sched, att, ot] = await Promise.all([
    q(`staff?role=in.(barista,kasir,dapur)&select=user_id,name,email`), q(`absen_invite?select=claimed_by,title,name`), q(`absen_hr?select=user_id,active`),
    q(`absen_sched?${rng}&select=user_id,date,shift`), q(`absen_att?${rng}&select=user_id,date,s,ts,out_ts,in_txt,out_txt,note`), q(`absen_ot?${rng}&status=eq.ok&select=user_id,date,minutes,kind`)]);
  const off = new Set(hr.filter((h: { active: boolean }) => h.active === false).map((h: { user_id: string }) => h.user_id));
  const RANK: Record<string, number> = { "head bar": 0, "senior barista": 1, "junior barista": 2 };
  const ttl: Record<string, string> = {}; for (const i of inv) if (i.claimed_by) ttl[i.claimed_by] = String(i.title || "").toLowerCase();
  const sc: Record<string, string> = {}; for (const r of sched) sc[r.user_id + r.date] = r.shift;
  // deno-lint-ignore no-explicit-any
  const at: Record<string, any> = {}; for (const r of att) at[r.user_id + r.date] = r;
  const om: Record<string, number> = {}; const bm: Record<string, number> = {}; for (const r of ot) { if (r.kind === "bu") bm[r.user_id + r.date] = (bm[r.user_id + r.date] || 0) + 1; else om[r.user_id + r.date] = (om[r.user_id + r.date] || 0) + r.minutes; }
  const today = iso(wib()), tol = Number(c.tol) || 0;
  const people = staff.filter((p: { user_id: string }) => !off.has(p.user_id) || att.some((a: { user_id: string }) => a.user_id === p.user_id))
    .map((p: { user_id: string; name: string; email: string }) => ({ id: p.user_id, name: String(p.name || p.email.split("@")[0]).trim().split(/\s+/)[0], rank: RANK[ttl[p.user_id]] ?? 3 }))
    .sort((a: { rank: number; name: string }, b: { rank: number; name: string }) => a.rank - b.rank || a.name.localeCompare(b.name));
  const LBL: Record<string, string> = { I: "Izin", S: "Sakit", C: "Cuti", L: "Off", A: "Alpa" };
  const days: string[] = []; for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  return {
    ok: true, title, from, to, rates: { t15: -15000, t30: -30000, ot: Number(c.otRate) || 10000 },
    people: people.map((p: { id: string; name: string }) => ({
      name: p.name,
      days: days.map((d) => {
        const a = at[p.id + d], sh = sc[p.id + d], o = om[p.id + d] || 0, bu = bm[p.id + d] || 0, oh = o ? Math.round((o / 60) * 100) / 100 : 0, r: any = { d: +d.slice(8), text: "", t15: 0, t30: 0, ot: bu ? `${bu} Shift${oh ? " + " + oh : ""}` : oh };
        if (a && a.s === "H") {
          const i = a.ts ? hhmm(a.ts) : String(a.in_txt || "").replace(":", "."), oo = a.out_ts ? hhmm(a.out_ts) : String(a.out_txt || "").replace(":", ".");
          r.text = `${i} - ${oo}`.trim();
          const s = shiftOfRow(c, sh, d), st = s?.start || c.jam;
          if (st && i) { const late = mins(i.replace(".", ":")) - mins(st); if (late > tol) { if (late <= 15) r.t15 = 1; else r.t30 = 1; } }
        } else if (a) { const lb = String(a.note || "").match(/^\[(.{1,24})\]$/); r.text = lb ? lb[1] : LBL[a.s] || a.s; } // keterangan khusus, mis. "[Jakarta]"
        else if (sh === "off") r.text = "Off";
        else if (sh && d < today) r.text = "Alpa";
        return r;
      }),
    })),
  };
}
// kunci file Google Sheets "Recap Absen" buatan Tepi (yang disimpan hanya hash-nya)
const SHEET_FILE_KEY_HASH = "0c466d0e6102b94edf66dd174cf13864af1bf830eaa098350b04c4bb414515a6";
async function sha256hex(t: string) { return [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)))].map((b) => b.toString(16).padStart(2, "0")).join(""); }
async function sheetKeyOk(k: string) { if (!k) return false; if ((await sha256hex(k)) === SHEET_FILE_KEY_HASH) return true; const s = await sheetKey(false); return !!s && k === s; }
// CSV untuk IMPORTDATA: baris 1 = nama (tiap orang 4 kolom: teks, telat15, telat30, lembur), baris berikut per tanggal
// deno-lint-ignore no-explicit-any
function sheetCsv(d: any) {
  const cell = (v: unknown) => { const s = v === 0 || v == null ? "" : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  // deno-lint-ignore no-explicit-any
  const rows = [d.people.flatMap((p: any) => [p.name, "", "", ""])];
  const nd = d.people[0]?.days.length || 0;
  // deno-lint-ignore no-explicit-any
  for (let i = 0; i < nd; i++) rows.push(d.people.flatMap((p: any) => { const x = p.days[i]; return [x.text, x.t15, x.t30, x.ot]; }));
  return rows.map((r: unknown[]) => r.map(cell).join(",")).join("\n");
}
async function sheetKey(make: boolean) {
  const st = (await setting("absen")) || {};
  if (st.sheet_key || !make) return st.sheet_key || "";
  const k = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
  await saveSetting("absen", { sheet_key: k }); return k;
}

/* ---------- waste untuk sheet "Waste - Bar" di Purchasing Form (IMPORTDATA) ---------- */
// kolom sama dengan sheet: Date, PIC, Categories, Case, Product Name, Unit, Unit Details, Price,
// Pcs per Unit, Price per Unit, ml/gr per Pcs, Pcs (waste), ml/gr (waste), Total
async function wasteCsv(m: string) {
  const [y, mo] = m.split("-").map(Number), from = `${y}-${pad(mo)}-01`, to = addDays(`${mo === 12 ? y + 1 : y}-${pad(mo === 12 ? 1 : mo + 1)}-01`, -1);
  const [rows, hb] = await Promise.all([q(`absen_wst?date=gte.${from}&date=lte.${to}&select=user_id,date,name,qty,unit,reason,created_at&order=date.asc,created_at.asc`), q("absen_cfg?id=eq.2&select=data")]);
  const cat = hb[0]?.data?.witem || {}, nm = await names([...new Set(rows.map((r: { user_id: string }) => r.user_id))] as string[]);
  const cell = (v: unknown) => { const t = v == null ? "" : String(v); return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
  const out = rows.map((r: { user_id: string; date: string; name: string; qty: number; unit: string; reason: string }) => {
    const e = cat[r.name] || null, q2 = Number(r.qty) || 0, isMg = /^(ml|gr)$/.test(String(r.unit || "")), price = e ? Number(e[5]) || 0 : 0, ppu = e ? Number(e[6]) || 1 : 1, ppp = price / ppu, mg = e ? Number(e[3]) || 0 : 0;
    const total = e ? Math.round(isMg ? (mg ? q2 / mg * ppp : 0) : q2 * ppp) : "";
    const [yy, mm, dd] = r.date.split("-");
    return [`${dd}/${mm}/${yy}`, String(nm[r.user_id] || "").split(" ")[0], e ? e[0] : "", r.reason || "", r.name, e ? e[1] : r.unit, e ? e[2] : "", e ? price : "", e ? ppu : "", e ? Math.round(ppp * 100) / 100 : "", e && mg ? mg : "", isMg ? "" : q2, isMg ? q2 : "", total].map(cell).join(",");
  });
  return out.length ? out.join("\n") : ",".repeat(13); // sheet tetap rapi walau belum ada waste
}

/* ---------- backup lengkap (untuk disimpan di Google Drive) ---------- */
// tanpa data rahasia: token WA, kunci notifikasi & foto selfie tidak ikut
const BACKUP_T = ["absen_att", "absen_att_inv", "absen_cal", "absen_cfg", "absen_hr", "absen_invite", "absen_kas", "absen_order", "absen_ot", "absen_ot_inv", "absen_pay", "absen_piket", "absen_req", "absen_sched", "absen_sched_inv", "absen_shop", "absen_so", "absen_swap", "absen_wa", "absen_wst", "staff", "admins"];
async function backup() {
  const tables: Record<string, unknown[]> = {};
  for (const t of BACKUP_T) { const rows: unknown[] = []; for (let off = 0; ; off += 1000) { const a = await q(`${t}?select=*&limit=1000&offset=${off}`); rows.push(...a); if (a.length < 1000) break; } tables[t] = rows; }
  return { app: "tepi-absen", made: new Date().toISOString(), counts: Object.fromEntries(Object.entries(tables).map(([k, v]) => [k, v.length])), tables };
}

/* ---------- kirim list belanja ---------- */
// Hanya bahan baku ini yang dikirim ke grup vendor; barang lain hanya ke head bar.
const VENDOR: { name: string; unit: string; alias?: string[] }[] = [
  { name: "Pisang", unit: "ikat", alias: ["pisang raja buluh", "pisang raja"] }, { name: "Strawberry", unit: "pcs", alias: ["stroberi", "strawberi"] },
  { name: "Jeruk Sitrus", unit: "kg", alias: ["jeruk citrus", "jeruk peras", "sitrus"] }, { name: "Jeruk Sunkist", unit: "pcs", alias: ["sunkist", "jeruk sunkiss", "sunkiss"] },
  { name: "Lemon", unit: "kg" }, { name: "Trash Bag", unit: "pack", alias: ["trashbag", "plastik sampah besar 60 x 100", "plastik sampah besar"] },
  { name: "Kresek Sampah uk 35", unit: "pack", alias: ["kresek sampah 35", "kresek 35", "plastik sampah kuping uk35"] }, { name: "Kresek Sampah uk 25", unit: "pack", alias: ["kresek sampah 25", "kresek 25"] },
  { name: "Hydro Coco", unit: "pcs", alias: ["hydrococo"] }, { name: "Susu Kental Manis", unit: "kaleng", alias: ["skm", "skm carnation"] },
  { name: "Gula Pasir", unit: "kg", alias: ["gula"] }, { name: "Keju", unit: "pcs", alias: ["cheese chedar kraft", "keju kraft"] },
  { name: "Stick Ice Cream Panjang", unit: "pack", alias: ["stik ice cream panjang", "stick es krim panjang", "stik es krim panjang"] },
  { name: "Sendok Ice Cream Pendek", unit: "pack", alias: ["sendok es krim pendek"] },
  { name: "Sunquick Lemon", unit: "pcs", alias: ["lemon sunquick"] }, { name: "Sunquick Jeruk", unit: "pcs", alias: ["sunquick orange"] }, { name: "Mangga", unit: "buah", alias: ["mangga harum manis"] },
];
const vKey = (x: string) => String(x || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const vMatch = (n: string) => VENDOR.find((v) => [v.name, ...(v.alias || [])].some((a) => vKey(a) === vKey(n)));
// samakan satuan dengan satuan vendor kalau bisa (gr→kg, ml→liter); kalau tidak bisa, satuan asli dipertahankan
const UC: Record<string, [string, number]> = { gr: ["g", 1], g: ["g", 1], gram: ["g", 1], kg: ["g", 1000], ml: ["ml", 1], l: ["ml", 1000], liter: ["ml", 1000] };
function toVendor(qty: number, unit: string, v: { unit: string }) {
  const a = UC[unit.toLowerCase()], b = UC[v.unit.toLowerCase()];
  if (!unit || unit.toLowerCase() === v.unit.toLowerCase()) return { qty, unit: v.unit };
  if (a && b && a[0] === b[0]) return { qty: Math.round((qty * a[1]) / b[1] * 100) / 100, unit: v.unit };
  return { qty, unit };
}
// deno-lint-ignore no-explicit-any
function cleanItems(raw: any) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 60).map((i) => ({ name: String(i?.name || "").trim().slice(0, 80), qty: Math.max(0, Math.min(99999, Number(i?.qty) || 0)), unit: String(i?.unit || "").trim().slice(0, 12), note: String(i?.note || "").trim().slice(0, 120) })).filter((i) => i.name);
}
// deno-lint-ignore no-explicit-any
function listText(items: any[]) { return items.map((i) => `• ${i.name} ${qn(i.qty)} ${i.unit}${i.note ? ` _(${i.note})_` : ""}`.replace(/\s+_/, " _")).join("\n"); }
// deno-lint-ignore no-explicit-any
async function shopSubmit(user: any, staff: any, body: any) {
  const items = cleanItems(body.items).map((i) => { const v = vMatch(i.name); return v ? { ...i, name: v.name, ...toVendor(i.qty, i.unit, v), vendor: true } : { ...i, vendor: false }; });
  if (!items.length) throw new Error("List belanja masih kosong");
  const vend = items.filter((i) => i.vendor), other = items.filter((i) => !i.vendor);
  const today = iso(wib());
  let date = String(body.date || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < today || date > addDays(today, 7)) date = addDays(today, 1);
  const note = String(body.note || "").trim().slice(0, 300);
  const c = await cfg(), id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7), who = staff.name || (user.email || "").split("@")[0];
  // gabungkan ke daftar belanja head bar
  const cur = await q(`absen_order?date=eq.${date}&select=items`);
  const merged = [...(cur[0]?.items || []), ...items.map((i, k) => ({ id: id + k, name: i.name, qty: i.qty, unit: i.unit, where: "", price: 0, done: false, t: Date.now(), by: who, note: i.note, vendor: i.vendor }))];
  await upsert("absen_order", { date, items: merged, updated_at: new Date().toISOString() }, "date");
  const head = `🛒 *List belanja Tepi Pangandaran*\nUntuk ${tgl(date)}\n`;
  const body1 = `${head}Dari: ${who}\n${vend.length ? `\n*Bahan baku (ke grup vendor)*\n${listText(vend)}\n` : ""}${other.length ? `\n*Barang lain (tidak ke grup)*\n${listText(other)}\n` : ""}${note ? `\nCatatan: ${note}` : ""}`.trimEnd();
  const body2 = `${head}\n${listText(vend)}\n\nTerima kasih 🙏`;
  const sent: Record<string, string> = {};
  await pushAdmins({ title: `🛒 List belanja dari ${who}`, body: `${items.length} item untuk ${tgl(date)}${vend.length ? ` · ${vend.length} bahan baku vendor` : ""}`, url: APP + "#hbelanja", tag: "shop-" + date });
  if (c.hbWa) { try { await fonnte(c.hbWa, body1 + "\n\n_Terkirim otomatis dari Tepi Absen_"); sent.head = "ok"; } catch (e) { sent.head = String((e as Error).message); } } else sent.head = "Nomor WA head bar belum diatur";
  if (!vend.length) sent.vendor = "tidak ada bahan baku";
  else if (c.vendorGroup && c.vendorAuto !== false) { try { await fonnte(c.vendorGroup, body2); sent.vendor = "ok"; } catch (e) { sent.vendor = String((e as Error).message); } } else sent.vendor = c.vendorGroup ? "menunggu head bar" : "Grup vendor belum diatur";
  const r = await rest("absen_shop", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ id, user_id: user.id, date, items, note, sent }) });
  if (!r.ok) throw new Error("simpan " + r.status);
  return { ok: true, date, sent, nVendor: vend.length, nOther: other.length };
}
// head bar meneruskan daftar belanja tanggal tertentu ke grup vendor (hanya bahan baku vendor)
async function vendorSend(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Tanggal tidak valid");
  const c = await cfg();
  if (!c.vendorGroup) throw new Error("Grup vendor belum dipilih di Pengaturan");
  const cur = await q(`absen_order?date=eq.${date}&select=items`);
  // deno-lint-ignore no-explicit-any
  const items = (cur[0]?.items || []).filter((i: any) => !i.done && vMatch(i.name)).map((i: any) => { const v = vMatch(i.name)!; return { ...i, name: v.name, ...toVendor(Number(i.qty) || 0, String(i.unit || ""), v) }; });
  if (!items.length) throw new Error("Tidak ada bahan baku vendor yang belum dibeli untuk tanggal ini");
  await fonnte(c.vendorGroup, `🛒 *List belanja Tepi Pangandaran*\nUntuk ${tgl(date)}\n\n${listText(items)}\n\nTerima kasih 🙏`);
  return { ok: true, count: items.length };
}
async function suggestions() {
  const since = addDays(iso(wib()), -60);
  const rows = await q(`absen_order?date=gte.${since}&select=items`);
  const f: Record<string, { name: string; unit: string; qty: number; n: number }> = {};
  for (const r of rows) for (const i of r.items || []) { const k = String(i.name || "").toLowerCase().trim(); if (!k) continue; f[k] = f[k] || { name: i.name, unit: i.unit || "", qty: Number(i.qty) || 1, n: 0 }; f[k].n++; f[k].unit = i.unit || f[k].unit; f[k].qty = Number(i.qty) || f[k].qty; }
  return Object.values(f).sort((a, b) => b.n - a.n).slice(0, 40).map(({ name, unit, qty }) => ({ name, unit, qty }));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method === "GET") {
    const u = new URL(req.url), m = u.pathname.match(/\/kas\/([a-z0-9]+)\/([a-f0-9]+)\.jpg$/i); if (m) return await kasImage(m[1], m[2]);
    if (/\/backup\.json$/.test(u.pathname)) {
      if (!(await sheetKeyOk(u.searchParams.get("key") || ""))) return json({ ok: false, error: "kunci salah" }, 403);
      try { return new Response(JSON.stringify(await backup()), { headers: { ...CORS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } }); } catch (e) { return json({ ok: false, error: String((e as Error).message) }, 500); }
    }
    if (/\/waste\.csv$/.test(u.pathname)) {
      if (!(await sheetKeyOk(u.searchParams.get("key") || ""))) return json({ ok: false, error: "kunci salah" }, 403);
      let m = u.searchParams.get("m") || ""; if (!/^\d{4}-\d{2}$/.test(m)) m = iso(wib()).slice(0, 7);
      try { return new Response(await wasteCsv(m), { headers: { ...CORS, "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "no-store" } }); } catch (e) { return json({ ok: false, error: String((e as Error).message) }, 500); }
    }
    if (/\/sheet(\.csv)?$/.test(u.pathname)) {
      if (!(await sheetKeyOk(u.searchParams.get("key") || ""))) return json({ ok: false, error: "kunci salah" }, 403);
      let p = u.searchParams.get("period") || "";
      if (!/^\d{4}-\d{2}$/.test(p)) { const t = iso(wib()); p = +t.slice(8) >= 25 ? t.slice(0, 7) : (() => { const d = new Date(t.slice(0, 7) + "-01T00:00:00Z"); d.setUTCMonth(d.getUTCMonth() - 1); return iso(d).slice(0, 7); })(); }
      try {
        const d = await sheetData(await cfg(), p);
        if (/\.csv$/.test(u.pathname)) return new Response(sheetCsv(d), { headers: { ...CORS, "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "no-store" } });
        return json(d);
      } catch (e) { return json({ ok: false, error: String((e as Error).message) }, 500); }
    }
  }
  if (req.method !== "POST") return json({ ok: true, name: "tepi-absen" });
  // deno-lint-ignore no-explicit-any
  let body: any = {};
  try { body = await req.json(); } catch (_) { return json({ ok: false, error: "body" }, 400); }
  try {
    if (body.action === "tick") {
      const st = (await setting("absen")) || {};
      if (!st.tick_key || body.key !== st.tick_key) return json({ ok: false }, 403);
      const c = await cfg(), now = wib(), day = iso(now), nowMin = now.getUTCHours() * 60 + now.getUTCMinutes(), out: Record<string, unknown> = {};
      for (const [k, f] of [["belanja", () => sendReminders(false)], ["besok", () => remindTomorrow(c, day, nowMin)], ["telat", () => lateAlerts(c, day, nowMin)], ["miss", () => missCheck(c, day, nowMin)], ["pulang", () => outRemind(c, day, nowMin)], ["libur", () => offGreet(c, day, nowMin)], ["laporan", () => weeklyReport(c, day, nowMin)], ["ultah", () => birthdays(c, day, nowMin)], ["kas", () => kasRecap(c, day, nowMin)]] as [string, () => Promise<unknown>][]) { try { out[k] = await f(); } catch (e) { out[k] = String((e as Error).message); } }
      return json({ ok: true, ...out });
    }
    const user = await authUser(req);
    if (!user) return json({ ok: false, error: "Silakan masuk dulu" }, 401);
    const admin = await isAdmin(user.id);
    if (body.action === "push_key") return json({ ok: true, key: (await vapid()).pub });
    if (body.action === "push_sub") {
      if (!admin && !(await isStaff(user.id))) return json({ ok: false, error: "Akun ini belum terdaftar sebagai staf aktif" }, 403);
      const sb = body.sub; if (!sb?.endpoint || !/^https:\/\//.test(sb.endpoint) || !sb.keys?.p256dh || !sb.keys?.auth) return json({ ok: false, error: "Langganan tidak valid" }, 400);
      await upsert("absen_push", { endpoint: sb.endpoint, user_id: user.id, sub: { endpoint: sb.endpoint, keys: { p256dh: sb.keys.p256dh, auth: sb.keys.auth } }, ua: String(body.ua || "").slice(0, 200) }, "endpoint");
      return json({ ok: true });
    }
    if (body.action === "push_unsub") { if (body.endpoint) await rest(`absen_push?endpoint=eq.${encodeURIComponent(String(body.endpoint))}&user_id=eq.${user.id}`, { method: "DELETE" }); return json({ ok: true }); }
    if (body.action === "push_test") return json({ ok: true, sent: await push([user.id], { title: "🔔 Notifikasi Tepi Absen aktif", body: "Pengingat belanja, jadwal, absen & tukar shift akan masuk ke sini walau aplikasi ditutup.", tag: "tes" }) });
    if (body.action === "miss_note") {
      const st = await isStaff(user.id); if (!st) return json({ ok: false, error: "Khusus staf" }, 403);
      const day = iso(wib()), a = (await q(`absen_att?user_id=eq.${user.id}&date=eq.${day}&select=s,note`))[0]; if (!a) return json({ ok: false, error: "Belum ada keterangan" }, 400);
      const lbl = a.s === "S" ? "Sakit" : "Izin", why = String(a.note || "").replace(/^Keterangan barista: /, ""), c = await cfg();
      await pushAdmins({ title: `📝 ${st.name || "Barista"} tidak masuk (${lbl})`, body: why, url: APP + "#habsen", tag: "miss-" + user.id });
      if (c.hbWa) { try { await fonnte(c.hbWa, `📝 *${st.name || "Barista"} tidak masuk hari ini* (${tgl(day)})\nKeterangan: *${lbl}*\nAlasan: ${why}\n\nSudah tercatat otomatis di rekap absen. Bisa dikoreksi di menu Absen.`); } catch (_) { /* abaikan */ } }
      return json({ ok: true });
    }
    if (body.action === "miss_now") { if (!admin) return json({ ok: false, error: "Khusus head bar" }, 403); const now = wib(); return json({ ok: true, ...(await missCheck(await cfg(), iso(now), 0, true)) }); }
    if (body.action === "shop_items") { if (!admin && !(await isStaff(user.id))) return json({ ok: false, error: "Khusus staf" }, 403); return json({ ok: true, items: await suggestions() }); }
    if (body.action === "shop_submit") {
      const staff = admin ? { name: "Head bar" } : await isStaff(user.id);
      if (!staff) return json({ ok: false, error: "Akun ini belum terdaftar sebagai staf aktif" }, 403);
      return json(await shopSubmit(user, staff, body));
    }
    if (body.action === "kas_send" || body.action === "swap_notify") {
      if (!admin && !(await isStaff(user.id))) return json({ ok: false, error: "Akun ini belum terdaftar sebagai staf aktif" }, 403);
      return json(body.action === "kas_send" ? await kasSend(user, admin, body) : await swapNotify(user, admin, body));
    }
    if (!admin) return json({ ok: false, error: "Khusus head bar" }, 403);
    if (body.action === "kas_recap_now") { const now = wib(); return json({ ok: true, ...(await kasRecap(await cfg(), iso(now), 0, String(body.kind || "day"))) }); }
    if (body.action === "kas_photo_test") {
      const c = await cfg(); if (!c.hbWa) throw new Error("Nomor WA head bar belum diisi");
      // gambar contoh milik Fonnte sendiri (pasti bisa diambil) + teks, untuk tahu apakah paket mendukung lampiran
      const j = await fonnte(c.hbWa, "🔔 Tes foto setoran kas (Tepi Absen). Kalau di atas teks ini ada gambar logo WhatsApp, kirim foto berhasil.", "https://md.fonnte.com/images/wa-logo.png");
      return json({ ok: true, mode: "cek", detail: String(j.detail || ""), process: String(j.process || "") });
    }
    if (body.action === "sheet_info") return json({ ok: true, key: await sheetKey(true), url: URL_ + "/functions/v1/tepi-absen/sheet" });
    if (body.action === "bday_now") { const now = wib(); return json({ ok: true, sent: await birthdays(await cfg(), iso(now), 0, true) }); }
    if (body.action === "groups") return json({ ok: true, groups: await fonnteGroups(!!body.refresh) });
    if (body.action === "test") {
      const c = await cfg(), out: Record<string, string> = {};
      if (c.hbWa) { try { await fonnte(c.hbWa, "🔔 Tes WhatsApp dari Tepi Absen ✓\nList belanja barista akan dikirim ke nomor ini."); out.head = "ok"; } catch (e) { out.head = String((e as Error).message); } } else out.head = "Nomor WA head bar belum diisi";
      if (c.vendorGroup) { try { await fonnte(c.vendorGroup, "🔔 Tes dari Tepi Pangandaran ✓\nList belanja harian akan dikirim ke grup ini."); out.vendor = "ok"; } catch (e) { out.vendor = String((e as Error).message); } } else out.vendor = "Grup vendor belum dipilih";
      if (c.kasGroup && body.kas) { try { await fonnte(c.kasGroup, "🔔 Tes dari Tepi Absen ✓\nFoto amplop setoran kas & rekap pemasukan akan dikirim ke grup ini."); out.kas = "ok"; } catch (e) { out.kas = String((e as Error).message); } }
      return json({ ok: true, ...out });
    }
    if (body.action === "remind_now") return json({ ok: true, ...(await sendReminders(true)) });
    if (body.action === "tmr_now") { const now = wib(); return json({ ok: true, ...(await remindTomorrow(await cfg(), iso(now), 0, true)) }); }
    if (body.action === "report_now") { const now = wib(); return json(await weeklyReport(await cfg(), iso(now), 0, true)); }
    if (body.action === "vendor_send") return json(await vendorSend(String(body.date || addDays(iso(wib()), 1))));
    return json({ ok: false, error: "aksi tidak dikenal" }, 400);
  } catch (e) {
    return json({ ok: false, error: String((e as Error).message || e) }, 500);
  }
});

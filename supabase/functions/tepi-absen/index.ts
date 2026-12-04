// Tepi Absen · Edge Function "tepi-absen"
// - Pengingat list belanja harian lewat WhatsApp (dipanggil penjadwal pg_cron tiap 5 menit)
// - Barista mengirim list belanja → otomatis ke WA head bar & grup WA vendor (khusus bahan baku vendor)
// Pengiriman WhatsApp memakai token Fonnte yang sama dengan sistem Tepi (tepi_private.wa).
// Fungsi ini terpisah dari tepi-pay supaya pembayaran tidak terganggu.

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
async function fonnte(target: string, message: string) {
  const w = (await setting("wa")) || {};
  if (!w.token) throw new Error("Token Fonnte belum diatur di Backoffice");
  const fd = new FormData();
  const isGroup = /@g\.us$/.test(target) || /[^0-9+]/.test(target);
  if (isGroup) fd.append("target", target);
  else { fd.append("target", String(target).replace(/\D/g, "").replace(/^62/, "0")); fd.append("countryCode", "62"); }
  fd.append("message", message);
  const r = await fetch("https://api.fonnte.com/send", { method: "POST", headers: { Authorization: String(w.token).trim() }, body: fd });
  const j = await r.json().catch(() => ({}));
  if (!(j.status === true || j.Status === true)) throw new Error("Fonnte: " + (j.reason || j.detail || "HTTP " + r.status));
  return true;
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
    if (!ph[id]) { res[nm[id] || id] = "belum ada nomor WA"; continue; }
    const msg = `Halo ${nm[id] || "barista"} 👋\nSudah jam ${c.remindAt || "20:00"}, waktunya list *belanja harian* untuk besok (${besok}).\n\nIsi di sini ya:\n${link}\n\nList akan otomatis terkirim ke head bar. Terima kasih! ☕`;
    try { await fonnte(ph[id], msg); res[nm[id] || id] = "terkirim"; } catch (e) { res[nm[id] || id] = String((e as Error).message || e); }
  }
  if (!ids.length && c.hbWa) { try { await fonnte(c.hbWa, `⚠️ Pengingat belanja jam ${c.remindAt || "20:00"}: tidak ada barista yang terjadwal / sedang bekerja. Isi list belanja dari aplikasi Tepi Absen.`); } catch (_) { /* abaikan */ } }
  return { day, sent: res };
}

/* ---------- kirim list belanja ---------- */
// Hanya bahan baku ini yang dikirim ke grup vendor; barang lain hanya ke head bar.
const VENDOR: { name: string; unit: string; alias?: string[] }[] = [
  { name: "Pisang", unit: "ikat" }, { name: "Strawberry", unit: "pcs", alias: ["stroberi", "strawberi"] },
  { name: "Jeruk Sitrus", unit: "kg", alias: ["jeruk citrus", "jeruk peras", "sitrus"] }, { name: "Jeruk Sunkist", unit: "pcs", alias: ["sunkist"] },
  { name: "Lemon", unit: "kg" }, { name: "Trash Bag", unit: "pack", alias: ["trashbag"] },
  { name: "Kresek Sampah uk 35", unit: "pack", alias: ["kresek sampah 35", "kresek 35"] }, { name: "Kresek Sampah uk 25", unit: "pack", alias: ["kresek sampah 25", "kresek 25"] },
  { name: "Hydro Coco", unit: "pcs", alias: ["hydrococo"] }, { name: "Susu Kental Manis", unit: "kaleng", alias: ["skm"] },
  { name: "Gula Pasir", unit: "kg", alias: ["gula"] }, { name: "Keju", unit: "pcs" },
  { name: "Stick Ice Cream Panjang", unit: "pack", alias: ["stik ice cream panjang", "stick es krim panjang", "stik es krim panjang"] },
  { name: "Sendok Ice Cream Pendek", unit: "pack", alias: ["sendok es krim pendek"] },
  { name: "Sunquick Lemon", unit: "pcs" }, { name: "Sunquick Jeruk", unit: "pcs", alias: ["sunquick orange"] }, { name: "Mangga", unit: "buah" },
];
const vKey = (x: string) => String(x || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const vMatch = (n: string) => VENDOR.find((v) => [v.name, ...(v.alias || [])].some((a) => vKey(a) === vKey(n)));
// deno-lint-ignore no-explicit-any
function cleanItems(raw: any) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 60).map((i) => ({ name: String(i?.name || "").trim().slice(0, 80), qty: Math.max(0, Math.min(99999, Number(i?.qty) || 0)), unit: String(i?.unit || "").trim().slice(0, 12), note: String(i?.note || "").trim().slice(0, 120) })).filter((i) => i.name);
}
// deno-lint-ignore no-explicit-any
function listText(items: any[]) { return items.map((i) => `• ${i.name} ${qn(i.qty)} ${i.unit}${i.note ? ` _(${i.note})_` : ""}`.replace(/\s+_/, " _")).join("\n"); }
// deno-lint-ignore no-explicit-any
async function shopSubmit(user: any, staff: any, body: any) {
  const items = cleanItems(body.items).map((i) => { const v = vMatch(i.name); return v ? { ...i, name: v.name, unit: v.unit, vendor: true } : { ...i, vendor: false }; });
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
  const items = (cur[0]?.items || []).filter((i: any) => !i.done && vMatch(i.name)).map((i: any) => { const v = vMatch(i.name)!; return { ...i, name: v.name, unit: v.unit }; });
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
  if (req.method !== "POST") return json({ ok: true, name: "tepi-absen" });
  // deno-lint-ignore no-explicit-any
  let body: any = {};
  try { body = await req.json(); } catch (_) { return json({ ok: false, error: "body" }, 400); }
  try {
    if (body.action === "tick") {
      const st = (await setting("absen")) || {};
      if (!st.tick_key || body.key !== st.tick_key) return json({ ok: false }, 403);
      return json({ ok: true, ...(await sendReminders(false)) });
    }
    const user = await authUser(req);
    if (!user) return json({ ok: false, error: "Silakan masuk dulu" }, 401);
    const admin = await isAdmin(user.id);
    if (body.action === "shop_items") { if (!admin && !(await isStaff(user.id))) return json({ ok: false, error: "Khusus staf" }, 403); return json({ ok: true, items: await suggestions() }); }
    if (body.action === "shop_submit") {
      const staff = admin ? { name: "Head bar" } : await isStaff(user.id);
      if (!staff) return json({ ok: false, error: "Akun ini belum terdaftar sebagai staf aktif" }, 403);
      return json(await shopSubmit(user, staff, body));
    }
    if (!admin) return json({ ok: false, error: "Khusus head bar" }, 403);
    if (body.action === "groups") return json({ ok: true, groups: await fonnteGroups(!!body.refresh) });
    if (body.action === "test") {
      const c = await cfg(), out: Record<string, string> = {};
      if (c.hbWa) { try { await fonnte(c.hbWa, "🔔 Tes WhatsApp dari Tepi Absen ✓\nList belanja barista akan dikirim ke nomor ini."); out.head = "ok"; } catch (e) { out.head = String((e as Error).message); } } else out.head = "Nomor WA head bar belum diisi";
      if (c.vendorGroup) { try { await fonnte(c.vendorGroup, "🔔 Tes dari Tepi Pangandaran ✓\nList belanja harian akan dikirim ke grup ini."); out.vendor = "ok"; } catch (e) { out.vendor = String((e as Error).message); } } else out.vendor = "Grup vendor belum dipilih";
      return json({ ok: true, ...out });
    }
    if (body.action === "remind_now") return json({ ok: true, ...(await sendReminders(true)) });
    if (body.action === "vendor_send") return json(await vendorSend(String(body.date || addDays(iso(wib()), 1))));
    return json({ ok: false, error: "aksi tidak dikenal" }, 400);
  } catch (e) {
    return json({ ok: false, error: String((e as Error).message || e) }, 500);
  }
});

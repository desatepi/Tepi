// Tepi Pangandaran · Edge Function "tepi-pay" (Supabase, paket gratis)
// Menghubungkan aplikasi ke Midtrans: buat tagihan (QRIS / e-wallet / VA), cek status, dan terima notifikasi.
// Tempel seluruh isi file ini di Supabase → Edge Functions → Deploy a new function → Via Editor,
// beri nama "tepi-pay", lalu MATIKAN "Verify JWT" (Midtrans mengirim notifikasi tanpa login).
// Tidak ada library tambahan; semua lewat fetch.

const ENV = (k) => (typeof Deno !== "undefined" ? Deno.env.get(k) : globalThis.process?.env?.[k]) || "";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

function sb() {
  const url = ENV("SUPABASE_URL"), key = ENV("SUPABASE_SERVICE_ROLE_KEY");
  const h = { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" };
  const rest = (p, init = {}) => fetch(url + "/rest/v1/" + p, { ...init, headers: { ...h, ...(init.headers || {}) } });
  return {
    url,
    async getDoc(col, id) {
      const r = await rest(`docs?col=eq.${encodeURIComponent(col)}&id=eq.${encodeURIComponent(id)}&select=data`);
      if (!r.ok) throw new Error("db " + r.status);
      const a = await r.json();
      return a[0] ? a[0].data : null;
    },
    async putDoc(col, id, data) {
      const r = await rest("docs?on_conflict=col,id", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify({ col, id, data, updated_at: new Date().toISOString() }),
      });
      if (!r.ok) throw new Error("db write " + r.status + " " + (await r.text()));
    },
    async setting(key) {
      const r = await rest(`tepi_private?key=eq.${encodeURIComponent(key)}&select=value`);
      if (!r.ok) throw new Error("settings " + r.status);
      const a = await r.json();
      return a[0] ? a[0].value : null;
    },
    async listDocs(col, like) {
      const r = await rest(`docs?col=eq.${encodeURIComponent(col)}&id=like.${encodeURIComponent(like)}&select=id,data`);
      if (!r.ok) throw new Error("db list " + r.status);
      return await r.json();
    },
    async staffRole(uid) {
      const r = await rest(`staff?user_id=eq.${uid}&select=role`);
      if (!r.ok) return "";
      const a = await r.json();
      return a[0] ? a[0].role : "";
    },
    async saveSetting(key, patch) {
      const cur = (await this.setting(key)) || {};
      const value = { ...cur, ...patch };
      const r = await rest("tepi_private?on_conflict=key", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify({ key, value }),
      });
      if (!r.ok) throw new Error("simpan setelan " + r.status + " " + (await r.text()));
      return value;
    },
    async user(token) {
      const r = await fetch(url + "/auth/v1/user", { headers: { apikey: key, Authorization: "Bearer " + token } });
      if (!r.ok) return null;
      return await r.json();
    },
    async isAdmin(uid) {
      const r = await rest(`admins?user_id=eq.${uid}&select=user_id`);
      if (!r.ok) throw new Error("Cek admin gagal (" + r.status + "). Jalankan ulang bagian izin di setup.sql");
      return (await r.json()).length > 0;
    },
  };
}

async function gateway(db) {
  const g = await db.setting("midtrans");
  if (!g || !g.server_key) throw new Error("Server key Midtrans belum diisi di Backoffice → Pembayaran");
  const prod = !!g.production;
  return {
    key: g.server_key,
    sig: g.signature_key || "",
    prod,
    base: prod ? "https://api.midtrans.com" : "https://api.sandbox.midtrans.com",
    auth: "Basic " + btoa(g.server_key + ":"),
  };
}

async function sha512(s) {
  const b = await crypto.subtle.digest("SHA-512", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

// ---- WhatsApp OTP ----
function b64(buf) { let s = ""; for (const x of new Uint8Array(buf)) s += String.fromCharCode(x); return btoa(s); }
function unb64(s) { const b = atob(s); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
async function verifyHook(raw, headers, secret) {
  const id = headers.get("webhook-id"), ts = headers.get("webhook-timestamp"), sigs = headers.get("webhook-signature") || "";
  if (!id || !ts) return null;
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return null;
  const keyBytes = unb64(String(secret).trim().replace(/^v1,/, "").replace(/^whsec_/, ""));
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const want = b64(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(id + "." + ts + "." + raw)));
  const ok = sigs.split(" ").some((x) => x.replace(/^v1,/, "") === want);
  if (!ok) return null;
  try { return JSON.parse(raw); } catch (_) { return null; }
}
async function sendWa(token, phone, message) {
  const target = String(phone).replace(/\D/g, "").replace(/^62/, "0");
  if (!/^08\d{7,13}$/.test(target)) throw new Error("Nomor WhatsApp tidak valid");
  const fd = new FormData();
  fd.append("target", target);
  fd.append("message", message);
  fd.append("countryCode", "62");
  const r = await fetch("https://api.fonnte.com/send", { method: "POST", headers: { Authorization: String(token).trim() }, body: fd });
  const j = await r.json().catch(() => ({}));
  if (!(j.status === true || j.Status === true)) throw new Error("Fonnte: " + (j.reason || j.detail || "HTTP " + r.status));
  return j;
}

// WhatsApp resmi (Meta Cloud API): kirim template autentikasi berisi kode OTP
async function sendMeta(w, phone, otp) {
  const to = String(phone).replace(/\D/g, "").replace(/^0/, "62");
  if (!/^62\d{8,14}$/.test(to)) throw new Error("Nomor WhatsApp tidak valid");
  const tpl = otp
    ? { name: w.tpl, language: { code: w.lang || "id" }, components: [
        { type: "body", parameters: [{ type: "text", text: otp }] },
        { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: otp }] },
      ] }
    : { name: "hello_world", language: { code: "en_US" } };
  const r = await fetch("https://graph.facebook.com/v25.0/" + encodeURIComponent(w.phone_id) + "/messages", {
    method: "POST",
    headers: { Authorization: "Bearer " + String(w.meta_token).trim(), "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to, type: "template", template: tpl }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error("Meta: " + ((j.error && (j.error.error_data && j.error.error_data.details || j.error.message)) || "HTTP " + r.status));
  return j;
}
const waReady = (w) => (w.provider === "meta" ? !!(w.meta_token && w.phone_id && w.tpl) : !!w.token);
const waInfo = (w) => ({ cust_on: w.cust_on !== false, cust: { ...CUST_DEF, ...(w.cust || {}) }, group_id: w.group_id || "", group_name: w.group_name || "", ntf_new: w.ntf_new !== false, ntf_paid: w.ntf_paid !== false, msg: w.msg || "", msg_default: "Kode verifikasi Tepi Pangandaran: *{kode}*\n\nBerlaku 5 menit. Jangan berikan kode ini ke siapa pun, termasuk staf Tepi.", provider: w.provider === "meta" ? "meta" : "fonnte", fonnte: !!w.token, meta_token: !!w.meta_token, phone_id: w.phone_id || "", tpl: w.tpl || "", lang: w.lang || "id" });
// ---- Notifikasi ke grup WA staf (lewat Fonnte) ----
async function fonnteSend(token, target, message) {
  const fd = new FormData();
  fd.append("target", target);
  fd.append("message", message);
  const r = await fetch("https://api.fonnte.com/send", { method: "POST", headers: { Authorization: String(token).trim() }, body: fd });
  const j = await r.json().catch(() => ({}));
  if (!(j.status === true || j.Status === true)) throw new Error("Fonnte: " + (j.reason || j.detail || "HTTP " + r.status));
  return j;
}
async function fonnteGroups(token, refresh) {
  const H = { Authorization: String(token).trim() };
  if (refresh) await fetch("https://api.fonnte.com/fetch-group", { method: "POST", headers: H }).catch(() => {});
  const r = await fetch("https://api.fonnte.com/get-whatsapp-group", { method: "POST", headers: H });
  const j = await r.json().catch(() => ({}));
  if (!(j.status === true || j.Status === true)) throw new Error("Fonnte: " + (j.reason || j.detail || "belum ada grup, ketuk Muat ulang"));
  return (j.data || []).map((g) => ({ id: String(g.id || ""), name: String(g.name || g.subject || g.id || "") })).filter((g) => g.id);
}
const rpId = (n) => "Rp" + Math.round(Number(n) || 0).toLocaleString("id-ID");
const fmtTgl = (d) => { try { return new Date(d + "T00:00:00").toLocaleDateString("id-ID", { weekday: "short", day: "numeric", month: "short" }); } catch (_) { return d || ""; } };
function staffMsg(kind, x, ev) {
  const who = "👤 " + (x.name || "-") + (x.wa ? " · " + x.wa : "");
  const amt = kind === "bookings" ? (x.paid || x.due || x.total) : x.total;
  if (ev === "paid") return "✅ *LUNAS* · " + x.id + "\n" + who + "\n💰 " + rpId(amt) + (x.method ? " via " + x.method : "");
  const L = [];
  if (kind === "orders") {
    const tp = x.type === "antar" ? "🛵 Antar" + (x.address ? ": " + x.address : "") : x.type === "dinein" ? "🍽️ Dine-in" + (x.table ? " · meja " + x.table : "") : x.type === "vila" ? "🏡 Antar ke vila" + (x.address ? ": " + x.address : "") : "🥡 Ambil sendiri";
    L.push("🛎️ *PESANAN BARU* · " + x.id, who, tp);
    if (x.schedTxt) L.push("⏰ Untuk " + x.schedTxt);
    for (const it of x.items || []) L.push("• " + (it.qty || 1) + "× " + it.name + (it.opts ? " (" + it.opts + ")" : ""));
    if (x.note) L.push("📝 " + x.note);
    L.push("💰 *" + rpId(x.total) + "* · " + (x.payWith === "tunai" ? "bayar tunai di kasir" : "menunggu pembayaran"));
  } else {
    if (x.kind === "villa") L.push("🏡 *BOOKING VILA* · " + x.id, who, "🛏️ " + (x.unit || "") + (x.prop ? " · " + x.prop : ""), "📅 " + fmtTgl(x.date) + " → " + fmtTgl(x.co) + " (" + (x.nights || "?") + " malam)" + (x.pax ? " · " + x.pax + " tamu" : ""));
    else if (x.kind === "activity") L.push("🎟️ *BOOKING AKTIVITAS* · " + x.id, who, "🏄 " + (x.act || "") + " · " + (x.qty || 1) + " orang", "📅 " + fmtTgl(x.date) + (x.time ? " · " + x.time : ""));
    else L.push("🕯️ *BOOKING DINNER* · " + x.id, who, "🍽️ " + (x.pkg || "") + " · " + (x.pax || "?") + " orang", "📅 " + fmtTgl(x.date) + (x.time ? " · " + x.time : ""));
    if (x.note) L.push("📝 " + x.note);
    L.push("💰 " + rpId(x.total) + (x.due && x.due !== x.total ? " (DP " + rpId(x.due) + ")" : "") + " · menunggu pembayaran");
  }
  return L.join("\n");
}
// ---- Update status ke WhatsApp customer ----
const CUST_DEF = { paid: true, preparing: true, done: true, cancelled: true };
function custMsg(kind, x, st, site) {
  const hi = "Halo " + (x.name || "kak") + ", ";
  const link = site ? "\n\nLihat status: " + site + "#pesanan" : "";
  if (kind === "bookings") {
    if (st === "paid") return hi + "pembayaran booking *" + x.id + "* sebesar " + rpId(x.paid || x.due || x.total) + " sudah kami terima ✓\n📅 " + fmtTgl(x.date) + (x.time ? " · " + x.time : "") + "\nSampai jumpa di Tepi Pangandaran! 🌊" + link;
    if (st === "cancelled") return hi + "booking *" + x.id + "* dibatalkan. Balas pesan ini kalau ada pertanyaan ya." + link;
    return "";
  }
  if (st === "paid") return hi + "pembayaran pesanan *" + x.id + "* (" + rpId(x.total) + ") sudah kami terima ✓\nPesananmu masuk antrian dapur." + link;
  if (st === "preparing") return "👨‍🍳 Pesanan *" + x.id + "* sedang disiapkan, " + (x.name || "kak") + ". Ditunggu sebentar ya!" + link;
  if (st === "done") return (x.type === "antar" ? "🛵 Pesanan *" + x.id + "* sudah siap dan sedang diantar ke alamatmu." : x.type === "vila" ? "🏡 Pesanan *" + x.id + "* sudah siap dan sedang diantar ke vila." : x.type === "dinein" ? "✅ Pesanan *" + x.id + "* sudah siap, segera kami antar ke meja " + (x.table || "kamu") + "." : "✅ Pesanan *" + x.id + "* sudah siap! Silakan ambil di kasir Tepi.") + "\nSelamat menikmati ☕" + link;
  if (st === "cancelled") return hi + "pesanan *" + x.id + "* dibatalkan. Balas pesan ini kalau ada pertanyaan ya." + link;
  return "";
}
async function notifyCust(db, kind, x, site) {
  const w = (await db.setting("wa")) || {};
  if (!w.token || w.cust_on === false) return { sent: false, why: "mati" };
  const st = x.status;
  const ev = { ...CUST_DEF, ...(w.cust || {}) };
  if (!ev[st]) return { sent: false, why: "status " + st + " tidak dikirim" };
  const to = String(x.wa || "").replace(/\D/g, "").replace(/^62/, "0").replace(/^8/, "08");
  if (!/^08\d{7,13}$/.test(to)) return { sent: false, why: "nomor" };
  const msg = custMsg(kind, x, st, /^https:\/\/[\w.-]+\.[a-z]{2,}(\/[\w\/.-]*)?$/i.test(site || "") ? site : (w.site || ""));
  if (!msg) return { sent: false, why: "tanpa pesan" };
  const key = x.id + "_c_" + st;
  if (await db.getDoc("ntf", key)) return { sent: false, why: "sudah" };
  await db.putDoc("ntf", key, { at: Date.now() });
  await sendWa(w.token, to, msg);
  return { sent: true };
}
async function notifyStaff(db, kind, x, ev) {
  const w = (await db.setting("wa")) || {};
  if (!w.token || !w.group_id) return { sent: false, why: "belum diatur" };
  if ((ev === "new" && w.ntf_new === false) || (ev === "paid" && w.ntf_paid === false)) return { sent: false, why: "dimatikan" };
  const key = x.id + "_" + ev;
  if (await db.getDoc("ntf", key)) return { sent: false, why: "sudah" };
  await db.putDoc("ntf", key, { at: Date.now() });
  await fonnteSend(w.token, w.group_id, staffMsg(kind, x, ev));
  return { sent: true };
}

const WA_MSG_DEFAULT = "Kode verifikasi Tepi Pangandaran: *{kode}*\n\nBerlaku 5 menit. Jangan berikan kode ini ke siapa pun, termasuk staf Tepi.";
const waText = (w, otp) => {
  const t = String(w.msg || "").trim() || WA_MSG_DEFAULT;
  return t.includes("{kode}") ? t.split("{kode}").join(otp) : t + "\n\nKode: *" + otp + "*";
};
async function sendOtp(w, phone, otp) {
  if (w.provider === "meta") return sendMeta(w, phone, otp);
  return sendWa(w.token, phone, waText(w, otp));
}

const METHOD_NAME = { qris: "QRIS", gopay: "GoPay", shopeepay: "ShopeePay", dana: "QRIS", bca: "BCA Virtual Account", bni: "BNI Virtual Account", bri: "BRI Virtual Account", permata: "Permata Virtual Account", mandiri: "Mandiri Bill Payment" };

function chargeBody(method, orderId, amount, item, callback) {
  const base = {
    transaction_details: { order_id: orderId, gross_amount: amount },
    customer_details: { first_name: String(item.name || "Pelanggan").slice(0, 40), phone: String(item.wa || "").slice(0, 19) },
    custom_expiry: { expiry_duration: 15, unit: "minute" },
  };
  if (method === "gopay") return { ...base, payment_type: "gopay", gopay: { enable_callback: !!callback, callback_url: callback || undefined } };
  if (method === "shopeepay") return { ...base, payment_type: "shopeepay", shopeepay: { callback_url: callback || "https://midtrans.com" } };
  if (["bca", "bni", "bri", "permata"].includes(method)) return { ...base, custom_expiry: { expiry_duration: 24, unit: "hour" }, payment_type: "bank_transfer", bank_transfer: { bank: method } };
  if (method === "mandiri") return { ...base, custom_expiry: { expiry_duration: 24, unit: "hour" }, payment_type: "echannel", echannel: { bill_info1: "Pembayaran", bill_info2: "Tepi Pangandaran" } };
  return { ...base, payment_type: "qris", qris: { acquirer: "gopay" } }; // qris, dana, lainnya
}

function pickResult(method, r) {
  const act = (n) => ((r.actions || []).find((a) => a.name === n) || {}).url || "";
  const out = { order_id: r.order_id, status: r.transaction_status, expiry: r.expiry_time || "", method, method_name: METHOD_NAME[method] || "QRIS" };
  if (r.qr_string) out.qr_string = r.qr_string;
  if (act("generate-qr-code")) out.qr_url = act("generate-qr-code");
  if (act("deeplink-redirect")) out.deeplink = act("deeplink-redirect");
  if (r.va_numbers && r.va_numbers[0]) { out.va = r.va_numbers[0].va_number; out.bank = r.va_numbers[0].bank; }
  if (r.permata_va_number) { out.va = r.permata_va_number; out.bank = "permata"; }
  if (r.bill_key) { out.bill_key = r.bill_key; out.biller_code = r.biller_code; }
  return out;
}

// ---- tandai lunas di data pelanggan + kunci kuota ----
function nights(ci, co) {
  const out = []; if (!ci) return out;
  const d = new Date(ci + "T00:00:00Z"), e = new Date((co || ci) + "T00:00:00Z");
  if (!(e > d)) return [ci];
  while (d < e) { out.push(d.toISOString().slice(0, 10)); d.setUTCDate(d.getUTCDate() + 1); }
  return out;
}
async function bump(db, key, delta) {
  const cur = (await db.getDoc("slots", key)) || {};
  await db.putDoc("slots", key, { count: Math.max(0, (Number(cur.count) || 0) + delta) });
}
async function applyPaid(db, pay, tx) {
  const list = await db.getDoc(pay.col, pay.uid);
  if (!list || !Array.isArray(list.list)) return { applied: false, why: "doc" };
  const x = list.list.find((y) => y.id === pay.ref);
  if (!x) return { applied: false, why: "item" };
  if (x.status !== "pending" && x.pg && x.pg.order_id === pay.order_id) return { applied: false, why: "already" };
  const wasPending = x.status === "pending";
  const amount = pay.amount; // nominal dari server, bukan dari pelanggan
  if (wasPending) x.status = "paid";
  x.method = pay.method_name || "QRIS";
  x.paidAt = Date.now();
  if (pay.col === "bookings") x.paid = amount;
  x.pg = { order_id: pay.order_id, type: tx.payment_type || pay.method, at: Date.now() };
  list.updatedAt = Date.now();
  await db.putDoc(pay.col, pay.uid, list);
  if (wasPending && pay.col === "bookings") {
    if (x.kind === "dinner") await bump(db, x.date, 1);
    else if (x.kind === "villa") { for (const d of nights(x.date, x.co)) await bump(db, "v_" + x.unitId + "_" + d, 1); if (x.bundle && x.bundle.dinner) await bump(db, x.date, 1); }
    else if (x.kind === "activity") await bump(db, "a_" + x.actId + "_" + x.date, Number(x.qty) || 1);
  }
  if (wasPending) { try { await notifyStaff(db, pay.col, x, "paid"); } catch (_) {} try { await notifyCust(db, pay.col, x, ""); } catch (_) {} }
  return { applied: true };
}

const PAID = (tx) => tx.transaction_status === "settlement" || (tx.transaction_status === "capture" && (!tx.fraud_status || tx.fraud_status === "accept"));

async function handleStatus(db, g, orderId, fromNotify) {
  const pay = await db.getDoc("pay", orderId);
  if (!pay) return { ok: false, error: "order tidak dikenal" };
  pay.order_id = orderId;
  const r = await fetch(g.base + "/v2/" + encodeURIComponent(orderId) + "/status", { headers: { Authorization: g.auth, Accept: "application/json" } });
  const tx = await r.json();
  if (!tx.transaction_status) return { ok: true, status: pay.status || "pending" };
  if (PAID(tx) && Math.round(Number(tx.gross_amount)) !== Math.round(pay.amount)) { pay.status = "amount_mismatch"; await db.putDoc("pay", orderId, pay); return { ok: false, status: "amount_mismatch" }; }
  pay.status = PAID(tx) ? "paid" : tx.transaction_status;
  pay.updatedAt = Date.now();
  let res = {};
  if (pay.status === "paid" && !pay.applied) {
    res = await applyPaid(db, pay, tx);
    if (res.applied || res.why === "already") pay.applied = true;
  }
  await db.putDoc("pay", orderId, pay);
  return { ok: true, status: pay.status, via: fromNotify ? "notify" : "check" };
}

// ---- Pesan bareng satu meja ----
const GRP_TTL = 3 * 3600 * 1000;
const cleanLines = (a) => (Array.isArray(a) ? a : []).slice(0, 40).map((l) => ({
  key: String(l.key || "").slice(0, 200), id: String(l.id || "").slice(0, 60),
  sel: l.sel && typeof l.sel === "object" ? JSON.parse(JSON.stringify(l.sel).slice(0, 600)) : {},
  qty: Math.max(1, Math.min(30, Math.round(Number(l.qty) || 1))), note: String(l.note || "").slice(0, 120),
})).filter((l) => l.id);
async function groupAction(db, user, body) {
  const t = String(body.table || "").replace(/\D/g, "").slice(0, 3);
  if (!t) return { ok: false, error: "Nomor meja kosong" };
  const mid = "meja-" + t;
  let g = await db.getDoc("grp", mid);
  const alive = g && g.code && Date.now() - (g.upd || 0) < GRP_TTL && !(g.status === "done" && Date.now() - (g.doneAt || 0) > 30 * 60 * 1000);
  if (!alive) g = null;
  const memId = (uid) => mid + "~" + g.code + "~" + uid;
  const members = async () => g ? (await db.listDocs("grp", mid + "~" + g.code + "~%")).map((r) => ({ uid: r.id.split("~")[2], ...r.data })).filter((m) => !m.left).sort((a, b) => (a.at || 0) - (b.at || 0)) : [];
  const touch = async () => { g.upd = Date.now(); await db.putDoc("grp", mid, g); };
  const view = async () => {
    if (!g) return { ok: true, group: null };
    const ms = await members();
    if (g.status === "done" && !ms.some((m) => m.uid === user.id)) return { ok: true, group: null };
    return { ok: true, group: { code: g.code, table: t, status: g.status, orderId: g.orderId || "", by: g.by || "", hostIsMe: g.host === user.id,
      members: ms.map((m) => ({ me: m.uid === user.id, host: m.uid === g.host, name: m.name, lines: m.lines || [], paid: m.paid || "" })) } };
  };
  const a = body.action;
  if (a === "grp_get") return await view();
  if (a === "grp_join") {
    const name = String(body.name || "").trim().slice(0, 40) || "Tamu";
    if (!g || g.status === "done") { g = { code: Math.random().toString(36).slice(2, 6).toUpperCase(), host: user.id, created: Date.now(), status: "open" }; }
    const cur = await db.getDoc("grp", memId(user.id));
    await db.putDoc("grp", memId(user.id), { name, lines: cleanLines(body.lines || (cur && cur.lines)), paid: (cur && cur.paid) || "", at: (cur && cur.at) || Date.now() });
    await touch();
    return await view();
  }
  if (!g) return { ok: false, error: "Pesanan bareng sudah selesai atau kedaluwarsa" };
  const me = await db.getDoc("grp", memId(user.id));
  if (!me || me.left) return { ok: false, error: "Kamu belum gabung di meja ini" };
  if (a === "grp_set") {
    if (g.status !== "open") return await view();
    if (me.paid) return await view();
    me.lines = cleanLines(body.lines); await db.putDoc("grp", memId(user.id), me); await touch();
    return await view();
  }
  if (a === "grp_leave") {
    me.left = true; me.lines = []; await db.putDoc("grp", memId(user.id), me);
    const rest = (await members()).filter((m) => m.uid !== user.id);
    if (g.host === user.id && rest.length) g.host = rest[0].uid;
    if (!rest.length) g.status = "done", g.doneAt = Date.now();
    await touch();
    return { ok: true, group: null };
  }
  if (a === "grp_paid") {
    me.paid = String(body.orderId || "").slice(0, 30) || "paid"; me.lines = []; await db.putDoc("grp", memId(user.id), me);
    const ms = await members();
    if (ms.length && ms.every((m) => m.paid)) { g.status = "done"; g.doneAt = Date.now(); }
    await touch();
    return await view();
  }
  if (a === "grp_done") {
    const oid = String(body.orderId || "").slice(0, 30);
    for (const m of await members()) {
      if (m.paid) continue;
      const d = await db.getDoc("grp", memId(m.uid));
      d.paid = oid; d.paidBy = me.name; d.lines = [];
      await db.putDoc("grp", memId(m.uid), d);
    }
    g.status = "done"; g.doneAt = Date.now(); g.orderId = oid; g.by = me.name;
    await touch();
    return await view();
  }
  return { ok: false, error: "aksi" };
}

export async function handler(req) {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ ok: true, name: "tepi-pay" });
  const raw = await req.text();
  const db = sb();
  // 0) Supabase Auth "Send SMS hook": kirim kode OTP lewat WhatsApp (Fonnte)
  if (req.headers.get("webhook-signature")) {
    try {
      const w = (await db.setting("wa")) || {};
      const hs = w.hook_secret || ENV("SEND_SMS_HOOK_SECRET");
      if (!hs || !waReady(w)) throw new Error("Pengirim WhatsApp belum diatur di Backoffice");
      const ev = await verifyHook(raw, req.headers, hs);
      if (!ev) return json({ error: { http_code: 401, message: "signature hook tidak cocok" } }, 401);
      const phone = (ev.user && ev.user.phone) || (ev.sms && ev.sms.phone) || "";
      const otp = ev.sms && ev.sms.otp;
      if (!phone || !otp) throw new Error("data OTP kosong");
      await sendOtp(w, phone, otp);
      return json({});
    } catch (e) {
      return json({ error: { http_code: 500, message: String((e && e.message) || e) } }, 500);
    }
  }
  let body = {};
  try { body = JSON.parse(raw || "{}"); } catch (_) { return json({ ok: false, error: "body" }, 400); }
  try {
    // 1) Notifikasi dari Midtrans
    if (body.transaction_status && body.order_id && body.signature_key) {
      const g = await gateway(db);
      const base = body.order_id + body.status_code + body.gross_amount;
      const okSig = (g.sig && (await sha512(base + g.sig)) === body.signature_key) || (await sha512(base + g.key)) === body.signature_key;
      if (!okSig) return json({ ok: false, error: "signature" }, 403);
      const out = await handleStatus(db, g, body.order_id, true);
      return json(out);
    }
    // 2) Permintaan dari aplikasi (wajib login)
    const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    const user = token ? await db.user(token) : null;
    if (!user || !user.id) return json({ ok: false, error: "login" }, 401);

    if (body.action === "wa_info" || body.action === "wa_cfg" || body.action === "wa_test") {
      if (!(await db.isAdmin(user.id))) return json({ ok: false, error: "admin" }, 403);
      let w = (await db.setting("wa")) || {};
      if (body.action === "wa_cfg") {
        const p = body.provider ? { provider: body.provider === "meta" ? "meta" : "fonnte" } : {};
        const t = (k) => String(body[k] == null ? "" : body[k]).trim();
        if (t("token")) p.token = t("token");
        if (body.msg != null) p.msg = String(body.msg).slice(0, 600);
        if (t("meta_token")) p.meta_token = t("meta_token");
        if (body.group_id != null) { p.group_id = t("group_id"); p.group_name = t("group_name"); }
        if (body.ntf_new != null) p.ntf_new = !!body.ntf_new;
        if (body.cust_on != null) p.cust_on = !!body.cust_on;
        if (body.cust && typeof body.cust === "object") p.cust = { paid: !!body.cust.paid, preparing: !!body.cust.preparing, done: !!body.cust.done, cancelled: !!body.cust.cancelled };
        if (body.site && /^https:\/\//.test(String(body.site))) p.site = String(body.site).slice(0, 200);
        if (body.ntf_paid != null) p.ntf_paid = !!body.ntf_paid;
        if (p.provider === "meta") { p.phone_id = t("phone_id").replace(/\D/g, ""); p.tpl = t("tpl"); p.lang = t("lang") || "id"; }
        w = await db.saveSetting("wa", p);
      }
      if (body.action === "wa_test") {
        if (!waReady(w) && !(w.provider === "meta" && w.meta_token && w.phone_id)) return json({ ok: false, error: w.provider === "meta" ? "Token & ID nomor Meta belum diisi" : "Token Fonnte belum diisi" });
        try {
          if (w.provider === "meta") await sendMeta(w, String(body.phone || ""), w.tpl ? "123456" : "");
          else await sendWa(w.token, String(body.phone || ""), waText(w, "123456"));
        } catch (e) { return json({ ok: false, error: String((e && e.message) || e) }); }
      }
      return json({ ok: true, info: waInfo(w), ...waInfo(w) });
    }
    if (body.action === "wa_groups" || body.action === "staff_test") {
      if (!(await db.isAdmin(user.id))) return json({ ok: false, error: "admin" }, 403);
      const w = (await db.setting("wa")) || {};
      if (!w.token) return json({ ok: false, error: "Isi token Fonnte dulu" });
      try {
        if (body.action === "wa_groups") return json({ ok: true, groups: await fonnteGroups(w.token, !!body.refresh) });
        if (!w.group_id) return json({ ok: false, error: "Pilih grup dulu" });
        await fonnteSend(w.token, w.group_id, "🔔 Tes notifikasi dari Tepi Pangandaran ✓\nPesanan & booking baru akan dikirim ke grup ini.");
        return json({ ok: true });
      } catch (e) { return json({ ok: false, error: String((e && e.message) || e) }); }
    }
    if (body.action === "cust_status") {
      const role = (await db.isAdmin(user.id)) ? "owner" : await db.staffRole(user.id);
      if (!["owner", "kasir", "dapur"].includes(role)) return json({ ok: false, error: "staf" }, 403);
      const kind = body.kind === "bookings" ? "bookings" : "orders";
      const doc = await db.getDoc(kind, String(body.owner || ""));
      const x = doc && (doc.list || []).find((y) => y.id === body.ref);
      if (!x) return json({ ok: false, error: "tidak ditemukan" }, 404);
      try { return json({ ok: true, ...(await notifyCust(db, kind, x, String(body.site || ""))) }); }
      catch (e) { return json({ ok: false, error: String((e && e.message) || e) }); }
    }
    if (String(body.action || "").startsWith("grp_")) {
      try { return json(await groupAction(db, user, body)); }
      catch (e) { return json({ ok: false, error: String((e && e.message) || e) }); }
    }
    if (body.action === "notify") {
      const kind = body.kind === "bookings" ? "bookings" : "orders";
      const doc = await db.getDoc(kind, user.id);
      const x = doc && (doc.list || []).find((y) => y.id === body.ref);
      if (!x) return json({ ok: false, error: "tidak ditemukan" }, 404);
      if (Date.now() - Number(x.createdAt || 0) > 10 * 60 * 1000) return json({ ok: false, error: "lama" });
      try { return json({ ok: true, ...(await notifyStaff(db, kind, x, "new")) }); }
      catch (e) { return json({ ok: false, error: String((e && e.message) || e) }); }
    }
    if (body.action === "ping") {
      if (!(await db.isAdmin(user.id))) return json({ ok: false, error: "admin" }, 403);
      const g = await gateway(db);
      const r = await fetch(g.base + "/v2/tepi-ping-" + Date.now() + "/status", { headers: { Authorization: g.auth, Accept: "application/json" } });
      const raw = await r.text();
      let t = {}; try { t = JSON.parse(raw); } catch (_) {}
      const code = String(t.status_code || r.status);
      const ok = code === "404" || code === "200";
      return json({ ok, code, env: g.prod ? "production" : "sandbox", message: ok ? "Terhubung ke Midtrans" : code === "401" ? "Server key ditolak Midtrans" : "Midtrans " + code + ": " + (t.status_message || raw.slice(0, 120)) });
    }

    if (body.action === "create") {
      const kind = body.kind === "bookings" ? "bookings" : "orders";
      const doc = await db.getDoc(kind, user.id);
      const item = doc && (doc.list || []).find((y) => y.id === body.ref);
      if (!item) return json({ ok: false, error: "Pesanan tidak ditemukan" }, 404);
      if (item.status !== "pending") return json({ ok: false, error: "Pesanan ini sudah dibayar" }, 409);
      const amount = Math.round(Number(kind === "bookings" ? item.due : item.total) || 0);
      if (amount < 1000) return json({ ok: false, error: "Nominal tidak valid" }, 400);
      const g = await gateway(db);
      const method = String(body.method || "qris");
      const orderId = (body.ref + "-" + Date.now().toString(36)).toUpperCase().slice(0, 50);
      const callback = typeof body.back === "string" && /^https:\/\//.test(body.back) ? body.back : "";
      await db.putDoc("pay", orderId, { uid: user.id, col: kind, ref: body.ref, amount, method, method_name: METHOD_NAME[method] || "QRIS", status: "pending", createdAt: Date.now() });
      const r = await fetch(g.base + "/v2/charge", {
        method: "POST",
        headers: { Authorization: g.auth, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(chargeBody(method, orderId, amount, item, callback)),
      });
      const raw = await r.text();
      let t = {}; try { t = JSON.parse(raw); } catch (_) {}
      if (!/^20\d$/.test(String(t.status_code))) {
        const why = t.status_message || (Array.isArray(t.validation_messages) ? t.validation_messages.join("; ") : "") || (Array.isArray(t.error_messages) ? t.error_messages.join("; ") : "") || raw.slice(0, 160) || "kosong";
        return json({ ok: false, error: "Midtrans " + (t.status_code || r.status) + ": " + why, code: t.status_code || r.status }, 502);
      }
      return json({ ok: true, amount, ...pickResult(method, t) });
    }

    if (body.action === "status") {
      const pay = await db.getDoc("pay", String(body.order_id || ""));
      if (!pay || pay.uid !== user.id) return json({ ok: false, error: "order" }, 404);
      if (pay.status === "paid" && pay.applied) return json({ ok: true, status: "paid" });
      const g = await gateway(db);
      return json(await handleStatus(db, g, body.order_id, false));
    }
    return json({ ok: false, error: "action" }, 400);
  } catch (e) {
    return json({ ok: false, error: String((e && e.message) || e) }, 500);
  }
}

if (typeof Deno !== "undefined") Deno.serve(handler);

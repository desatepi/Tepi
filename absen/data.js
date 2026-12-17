// Lapisan data aplikasi absensi.
// Produksi: Supabase proyek "Tepi" (tabel absen_*, akun staf yang sama dengan aplikasi Staf).
// Tanpa koneksi (mis. pratinjau): Mode demo, data hanya di perangkat ini.

const deepMerge = (t, s) => {
  for (const k in s) {
    const v = s[k];
    if (v && typeof v === "object" && !Array.isArray(v)) { t[k] = t[k] && typeof t[k] === "object" && !Array.isArray(t[k]) ? t[k] : {}; deepMerge(t[k], v); }
    else t[k] = v;
  }
  return t;
};
const monthEnd = (ym) => { const [y, m] = ym.split("-").map(Number); const d = new Date(y, m, 0).getDate(); return ym + "-" + String(d).padStart(2, "0"); };

export async function createBackend() {
  const C = window.TEPI_CONFIG || {};
  const ok = C.SUPABASE_URL && C.SUPABASE_ANON_KEY && window.supabase?.createClient && !new URLSearchParams(location.search).has("demo");
  return ok ? supabaseBackend(C) : demoBackend();
}

/* ======================= SUPABASE ======================= */
function supabaseBackend(C) {
  const url = String(C.SUPABASE_URL).trim().replace(/\/+(rest|auth|storage|functions)\/v1.*$/i, "").replace(/\/+$/, "");
  const sb = window.supabase.createClient(url, C.SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: "tepi-auth", detectSessionInUrl: true, flowType: "implicit" }
  });
  const NOW = { __now: true };
  const isNow = (v) => v && v.__now === true;
  const iso = () => new Date().toISOString();
  const ms = (t) => (t ? Date.parse(t) : null);
  const T = { att: "absen_att", req: "absen_req", wst: "absen_wst", order: "absen_order", hr: "absen_hr", pics: "absen_pics", sched: "absen_sched", cfg: "absen_cfg", ot: "absen_ot", shop: "absen_shop", wa: "absen_wa", piket: "absen_piket", so: "absen_so", invite: "absen_invite", pay: "absen_pay", swap: "absen_swap", cal: "absen_cal", kas: "absen_kas" , sd: "absen_sd", ice: "absen_ice" };
  const STAFF = ["kasir", "dapur", "barista", "pending"];
  const err = (e) => { const x = new Error(e?.message || String(e)); x.code = e?.code; return x; };
  const chk = (r) => { if (r.error) throw err(r.error); return r.data; };

  const fromRow = {
    att: (r) => ({ id: r.user_id + "_" + r.date, uid: r.user_id, date: r.date, ym: r.date.slice(0, 7), y: r.date.slice(0, 4), s: r.s, ts: ms(r.ts), outTs: ms(r.out_ts), in: r.in_txt, out: r.out_txt, geo: r.geo, outGeo: r.out_geo, pic: r.pic, outPic: r.out_pic, n: r.note, req: r.req_id }),
    req: (r) => ({ id: r.id, uid: r.user_id, type: r.type, from: r.d_from, to: r.d_to, note: r.note, status: r.status, hnote: r.hnote, t: ms(r.created_at) }),
    wst: (r) => ({ id: r.id, uid: r.user_id, date: r.date, ym: r.date.slice(0, 7), y: r.date.slice(0, 4), name: r.name, qty: +r.qty, unit: r.unit, reason: r.reason, note: r.note, t: ms(r.created_at) }),
    order: (r) => ({ id: r.date, ym: r.date.slice(0, 7), items: r.items || [] }),
    hr: (r) => ({ id: r.user_id, start: r.start, saldo: r.saldo, used0: r.used0 || 0, birth: r.birth || null, base: r.base || 0, day: r.day || 0, meal: r.meal || 0, active: r.active }),
    ot: (r) => ({ id: r.id, uid: r.user_id, date: r.date, ym: r.date.slice(0, 7), minutes: r.minutes, note: r.note, rate: r.rate, kind: r.kind || "jam", status: r.status, hnote: r.hnote, t: ms(r.created_at) }),
    shop: (r) => ({ id: r.id, uid: r.user_id, date: r.date, ym: r.date.slice(0, 7), items: r.items || [], note: r.note, sent: r.sent || {}, t: ms(r.created_at) }),
    wa: (r) => ({ id: r.user_id, wa: r.wa }),
    pay: (r) => ({ id: r.ym + "_" + r.user_id, ym: r.ym, uid: r.user_id, base: r.base, bonus: r.bonus, cut: r.cut, note: r.note || "", extra: r.extra || {} }),
    invite: (r) => ({ id: r.key, name: r.name, title: r.title, uid: r.claimed_by, t: ms(r.claimed_at) }),
    so: (r) => ({ id: r.id, uid: r.user_id, date: r.date, ym: r.date.slice(0, 7), kind: r.kind, items: r.items || {}, note: r.note || "", t: ms(r.created_at) }),
    swap: (r) => ({ id: r.id, date: r.date, ym: r.date.slice(0, 7), from: r.from_uid, to: r.to_uid, fromShift: r.from_shift, toShift: r.to_shift, note: r.note || "", status: r.status, t: ms(r.created_at), at: ms(r.decided_at) }),
    cal: (r) => ({ id: r.id, date: r.date, ym: r.date.slice(0, 7), uid: r.user_id, beans: r.beans, dose: +r.dose, yld: +r.yld, secs: r.secs, grind: r.grind, note: r.note || "", t: ms(r.created_at) }),
    sd: (r) => ({ id: r.id, uid: r.user_id, by: r.by_uid, date: r.date, ym: r.date.slice(0, 7), name: r.name, qty: +r.qty || 1, t: ms(r.created_at) }),
    ice: (r) => ({ id: r.id, uid: r.user_id, date: r.date, ym: r.date.slice(0, 7), flavor: r.flavor, kind: r.kind, g: +r.g, note: r.note || "", t: ms(r.created_at) }),
    kas: (r) => ({ id: r.id, date: r.date, ym: r.date.slice(0, 7), uid: r.user_id, shift: r.shift, amount: r.amount, sales: r.sales, note: r.note || "", photo: r.photo, sent: r.sent || {}, t: ms(r.created_at) }),
    piket: (r) => ({ id: r.date + "_" + r.task, date: r.date, ym: r.date.slice(0, 7), task: r.task, uid: r.user_id, t: ms(r.done_at) })
  };
  const MAP = {
    att: { uid: "user_id", date: "date", s: "s", ts: "ts", outTs: "out_ts", in: "in_txt", out: "out_txt", n: "note", req: "req_id", edited: "edited_at", geo: "geo", outGeo: "out_geo", pic: "pic", outPic: "out_pic" },
    req: { uid: "user_id", type: "type", from: "d_from", to: "d_to", note: "note", status: "status", hnote: "hnote", at: "decided_at" },
    wst: { uid: "user_id", date: "date", name: "name", qty: "qty", unit: "unit", reason: "reason", note: "note" },
    ot: { uid: "user_id", date: "date", minutes: "minutes", note: "note", rate: "rate", kind: "kind", status: "status", hnote: "hnote", at: "decided_at" },
    shop: { uid: "user_id", date: "date" },
    piket: { uid: "user_id", date: "date", task: "task" },
    so: { uid: "user_id", date: "date", kind: "kind" },
    swap: { date: "date", status: "status" },
    cal: { uid: "user_id", date: "date" },
    kas: { uid: "user_id", date: "date" },
    sd: { uid: "user_id", date: "date", by: "by_uid" }
  };
  const toRow = (col, data) => { const m = MAP[col], o = {}; for (const k in data) if (m[k]) o[m[k]] = isNow(data[k]) ? iso() : data[k]; return o; };
  const splitAtt = (id) => { const i = id.lastIndexOf("_"); return [id.slice(0, i), id.slice(i + 1)]; };

  /* ---------- listener + realtime ---------- */
  const L = { att: new Set(), req: new Set(), wst: new Set(), order: new Set(), hr: new Set(), sched: new Set(), cfg: new Set(), people: new Set(), ot: new Set(), shop: new Set(), wa: new Set(), piket: new Set(), so: new Set(), invite: new Set(), pay: new Set(), swap: new Set(), cal: new Set(), kas: new Set(), sd: new Set(), ice: new Set() };
  const timers = {};
  const refresh = (col) => { clearTimeout(timers[col]); timers[col] = setTimeout(() => L[col]?.forEach((l) => l.run()), 250); };
  let chan = null;
  const realtime = () => {
    if (chan) return;
    chan = sb.channel("absen-" + Date.now());
    for (const [col, table] of Object.entries(T)) if (col !== "pics" && col !== "wa") chan.on("postgres_changes", { event: "*", schema: "public", table }, () => refresh(col));
    chan.on("postgres_changes", { event: "*", schema: "public", table: "absen_sched_inv" }, () => refresh("sched"));
    chan.subscribe((st) => { if (st === "CHANNEL_ERROR" || st === "TIMED_OUT" || st === "CLOSED") { const c = chan; chan = null; try { sb.removeChannel(c); } catch {} setTimeout(() => { realtime(); Object.keys(L).forEach(refresh); }, 4000); } });
  };
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") Object.keys(L).forEach(refresh); });
  setInterval(() => refresh("people"), 60000);
  const reg = (col, run, cb, onErr) => {
    const l = { run: async () => { try { cb(await run()); } catch (e) { console.error(e); onErr?.(err(e)); } } };
    L[col].add(l); realtime(); l.run();
    return () => L[col].delete(l);
  };
  const ymRange = (q, yms) => { const s = [...yms].sort(); return q.gte("date", s[0] + "-01").lte("date", monthEnd(s[s.length - 1])); };

  async function queryCol(col, wh) {
    if (col === "people") {
      const list = chk(await sb.rpc("staff_list")) || [];
      return list.filter((p) => STAFF.includes(p.role)).map((p, i) => ({ id: p.id, name: p.name || (p.email || "").split("@")[0] || "Barista", email: p.email || "", role: p.role, t: i }));
    }
    let q = sb.from(T[col]).select(col === "order" ? "date,items" : "*");
    let yms = null;
    for (const [f, o, v] of wh) {
      if (f === "ym" && o === "in") { yms = v; q = col === "pay" ? q.in("ym", v) : ymRange(q, v); }
      else if (o === "==") q = q.eq(MAP[col]?.[f] || f, v);
    }
    const rows = chk(await q.limit(5000)) || [];
    let docs = rows.map(fromRow[col]);
    if (yms) docs = docs.filter((d) => yms.includes(d.ym));
    return docs;
  }
  async function queryDoc(path) {
    const [col, id] = path.split("/");
    if (col === "cfg") { const r = chk(await sb.from(T.cfg).select("data").eq("id", id === "hb" ? 2 : 1).maybeSingle()); return r ? r.data : null; }
    if (col === "hr") { const r = chk(await sb.from(T.hr).select("*").eq("user_id", id).maybeSingle()); return r ? fromRow.hr(r) : null; }
    if (col === "sched") {
      const rows = chk(await sb.from(T.sched).select("date,user_id,shift").gte("date", id + "-01").lte("date", monthEnd(id))) || [];
      let ir = []; try { ir = chk(await sb.from("absen_sched_inv").select("date,inv_key,shift").gte("date", id + "-01").lte("date", monthEnd(id))) || []; } catch {}
      if (!rows.length && !ir.length) return null; const d = {};
      for (const r of rows) (d[r.date] = d[r.date] || {})[r.user_id] = r.shift;
      for (const r of ir) (d[r.date] = d[r.date] || {})["inv:" + r.inv_key] = r.shift;
      return { d };
    }
    if (col === "wa") { const r = chk(await sb.from(T.wa).select("*").eq("user_id", id).maybeSingle()); return r ? fromRow.wa(r) : null; }
    if (col === "people") {
      const m = chk(await sb.rpc("staff_me")) || {};
      if (!m.role || m.role === "owner") return null;
      return { id, name: m.name || (m.email || "").split("@")[0], email: m.email || "", role: m.role, pending: m.role === "pending", t: 0 };
    }
    return null;
  }

  /* ---------- tulis ---------- */
  async function set(path, data, merge = false) {
    const [col, id] = path.split("/");
    if (col === "att") { const [uid, date] = splitAtt(id); chk(await sb.from(T.att).upsert({ ...toRow("att", data), user_id: uid, date }, { onConflict: "user_id,date" })); }
    else if (col === "req") { if (merge) chk(await sb.from(T.req).update(toRow("req", data)).eq("id", id)); else chk(await sb.from(T.req).insert({ ...toRow("req", data), id })); }
    else if (col === "wst") chk(await sb.from(T.wst).insert({ ...toRow("wst", data), id }));
    else if (col === "ot") { if (merge) chk(await sb.from(T.ot).update(toRow("ot", data)).eq("id", id)); else chk(await sb.from(T.ot).insert({ ...toRow("ot", data), id })); }
    else if (col === "pay") { const i = id.indexOf("_"); chk(await sb.from(T.pay).upsert({ ym: id.slice(0, i), user_id: id.slice(i + 1), base: Math.round(+data.base || 0), bonus: Math.round(+data.bonus || 0), cut: Math.round(+data.cut || 0), note: data.note || "", extra: data.extra || {}, updated_at: iso() })); }
    else if (col === "invite") chk(await sb.from(T.invite).upsert({ key: id, name: data.name, title: data.title || "Barista" }));
    else if (col === "so") chk(await sb.from(T.so).insert({ id, date: data.date, user_id: data.uid, kind: data.kind, items: data.items || {}, note: data.note || "" }));
    else if (col === "swap") chk(await sb.from(T.swap).insert({ id, date: data.date, from_uid: data.from, to_uid: data.to, from_shift: data.fromShift || "", to_shift: data.toShift || "", note: data.note || "" }));
    else if (col === "cal") chk(await sb.from(T.cal).insert({ id, date: data.date, user_id: data.uid, beans: data.beans || "", dose: data.dose, yld: data.yld, secs: data.secs, grind: data.grind || "", note: data.note || "" }));
    else if (col === "sd") chk(await sb.from(T.sd).insert({ id, user_id: data.uid, by_uid: data.by, date: data.date, name: data.name, qty: Math.max(1, Math.round(+data.qty || 1)) }));
    else if (col === "ice") chk(await sb.from(T.ice).insert({ id, user_id: data.uid, date: data.date, flavor: data.flavor, kind: data.kind, g: Math.round(+data.g || 0), note: (data.note || "").slice(0, 200) }));
    else if (col === "kas") chk(await sb.from(T.kas).insert({ id, date: data.date, user_id: data.uid, shift: data.shift || "", amount: data.amount, sales: data.sales ?? null, note: data.note || "", photo: data.photo }));
    else if (col === "piket") chk(await sb.from(T.piket).insert({ date: data.date, task: data.task, user_id: data.uid }));
    else if (col === "wa") chk(await sb.from(T.wa).upsert({ user_id: id, wa: data.wa, updated_at: iso() }));
    else if (col === "order") chk(await sb.from(T.order).upsert({ date: id, items: data.items || [], updated_at: iso() }));
    else if (col === "hr") chk(await sb.from(T.hr).upsert({ user_id: id, start: data.start || null, saldo: +data.saldo || 0, used0: Math.max(0, Math.round(+data.used0 || 0)), birth: data.birth || null, base: Math.max(0, Math.round(+data.base || 0)), day: Math.max(0, Math.round(+data.day || 0)), meal: Math.max(0, Math.round(+data.meal || 0)), active: data.active !== false, updated_at: iso() }));
    else if (col === "cfg") chk(await sb.from(T.cfg).upsert({ id: id === "hb" ? 2 : 1, data, updated_at: iso() }));
    else if (col === "sched") {
      const ups = [], dels = [];
      const iu = [], idl = [];
      for (const [date, m] of Object.entries(data.d || {})) for (const [uid, shift] of Object.entries(m)) {
        if (uid.startsWith("inv:")) (shift ? iu : idl).push({ date, inv_key: uid.slice(4), shift });
        else (shift ? ups : dels).push({ date, user_id: uid, shift });
      }
      if (ups.length) chk(await sb.from(T.sched).upsert(ups, { onConflict: "date,user_id" }));
      for (const r of dels) chk(await sb.from(T.sched).delete().eq("date", r.date).eq("user_id", r.user_id));
      if (iu.length) chk(await sb.from("absen_sched_inv").upsert(iu, { onConflict: "date,inv_key" }));
      for (const r of idl) chk(await sb.from("absen_sched_inv").delete().eq("date", r.date).eq("inv_key", r.inv_key));
    }
    else if (col === "people") { if (merge) chk(await sb.rpc("absen_admin_set_name", { p_user: id, p_name: data.name })); else chk(await sb.rpc("absen_staff_request", { p_name: data.name })); }
    refresh(col === "people" ? "people" : col);
  }
  async function del(path) {
    const [col, id] = path.split("/");
    if (col === "att") { const [uid, date] = splitAtt(id); chk(await sb.from(T.att).delete().eq("user_id", uid).eq("date", date)); }
    else if (col === "wst") chk(await sb.from(T.wst).delete().eq("id", id));
    else if (col === "invite") chk(await sb.from(T.invite).delete().eq("key", id));
    else if (col === "cal") chk(await sb.from(T.cal).delete().eq("id", id));
    else if (col === "kas") chk(await sb.from(T.kas).delete().eq("id", id));
    else if (col === "sd") chk(await sb.from(T.sd).delete().eq("id", id));
    else if (col === "ice") chk(await sb.from(T.ice).delete().eq("id", id));
    else if (col === "piket") { const i = id.indexOf("_"); chk(await sb.from(T.piket).delete().eq("date", id.slice(0, i)).eq("task", id.slice(i + 1))); }
    else if (col === "wa") chk(await sb.from(T.wa).delete().eq("user_id", id));
    else if (col === "hr") chk(await sb.from(T.hr).delete().eq("user_id", id));
    else if (col === "pics") { const parts = id.split("_"); const kind = parts.pop(), date = parts.pop(); chk(await sb.from(T.pics).delete().eq("user_id", parts.join("_")).eq("date", date).eq("kind", kind)); }
    refresh(col);
  }

  /* ---------- auth ---------- */
  let lastUid = undefined, recoveryCb = null;
  return {
    mode: "supabase",
    onAuth(cb) {
      const emit = async (s) => {
        const u = s?.user;
        if (!u || u.is_anonymous) { if (lastUid !== null) { lastUid = null; cb(null); } return; }
        if (u.id === lastUid) return;
        lastUid = u.id;
        let head = false; try { head = !!chk(await sb.rpc("is_admin")); } catch {}
        cb({ uid: u.id, email: (u.email || "").toLowerCase(), name: u.user_metadata?.name || "", head });
      };
      sb.auth.getSession().then((r) => emit(r.data.session));
      const { data } = sb.auth.onAuthStateChange((ev, s) => {
        if (ev === "PASSWORD_RECOVERY") recoveryCb?.();
        if (ev === "SIGNED_IN" || ev === "SIGNED_OUT" || ev === "USER_UPDATED" || ev === "INITIAL_SESSION") setTimeout(() => emit(s), 0);
      });
      return () => data.subscription.unsubscribe();
    },
    onRecovery(cb) { recoveryCb = cb; },
    async signInEmail(e, p) { const r = await sb.auth.signInWithPassword({ email: e, password: p }); if (r.error) throw err(r.error); },
    async sendOtp(phone) { const r = await sb.auth.signInWithOtp({ phone, options: { shouldCreateUser: true } }); if (r.error) throw err(r.error); },
    async verifyOtp(phone, token) { const r = await sb.auth.verifyOtp({ phone, token, type: "sms" }); if (r.error) throw err(r.error); },
    async signUpEmail(e, p, name) {
      const r = await sb.auth.signUp({ email: e, password: p, options: { data: { name }, emailRedirectTo: location.origin + location.pathname } });
      if (r.error) throw err(r.error);
      if (!r.data.session) throw { code: "confirm", message: "Akun dibuat. Buka email kamu dan klik link konfirmasi, lalu masuk di sini." };
    },
    async resetPassword(e) { const r = await sb.auth.resetPasswordForEmail(e, { redirectTo: location.origin + location.pathname }); if (r.error) throw err(r.error); },
    async setPassword(p) { const r = await sb.auth.updateUser({ password: p }); if (r.error) throw err(r.error); },
    async signOut() { await sb.auth.signOut(); },
    now: () => NOW,
    async get(path) {
      const [col, id] = path.split("/");
      if (col === "pics") { const parts = id.split("_"); const kind = parts.pop(), date = parts.pop(); const r = chk(await sb.from(T.pics).select("data").eq("user_id", parts.join("_")).eq("date", date).eq("kind", kind).maybeSingle()); return r ? { d: r.data } : null; }
      return queryDoc(path);
    },
    set, del,
    listen: (col, wh, cb, onErr) => reg(col, () => queryCol(col, wh), cb, onErr),
    listenDoc: (path, cb, onErr) => reg(path.split("/")[0], () => queryDoc(path), cb, onErr),
    async batch(ops) { for (const o of ops) o.del ? await del(o.del) : await set(o.set, o.data, o.merge); },
    async punch(kind, geo, pic, qr) { const p = { p_kind: kind, p_lat: geo?.lat ?? null, p_lng: geo?.lng ?? null, p_acc: geo?.acc ?? null, p_pic: pic || null }; if (qr) p.p_qr = qr; chk(await sb.rpc("absen_punch", p)); refresh("att"); },
    async qrGet(rotate) { return chk(await sb.rpc("absen_qr_get", { p_rotate: !!rotate })); },
    async explain(kind, note, geo) { chk(await sb.rpc("absen_explain", { p_kind: kind, p_note: note, p_lat: geo?.lat ?? null, p_lng: geo?.lng ?? null, p_acc: geo?.acc ?? null })); refresh("att"); },
    async decide(id, status, hnote) { chk(await sb.rpc("absen_decide", { p_id: id, p_status: status, p_hnote: hnote || "" })); refresh("req"); refresh("att"); },
    async fn(action, payload = {}) {
      // token sesi bisa kedaluwarsa saat aplikasi lama di latar belakang → perbarui dulu, dan ulangi sekali kalau ditolak
      let s = (await sb.auth.getSession()).data.session;
      if (s && s.expires_at && s.expires_at * 1000 < Date.now() + 60000) s = (await sb.auth.refreshSession()).data.session || s;
      const call = (tok) => fetch(url + "/functions/v1/tepi-absen", { method: "POST", headers: { "Content-Type": "application/json", apikey: C.SUPABASE_ANON_KEY, Authorization: "Bearer " + (tok || C.SUPABASE_ANON_KEY) }, body: JSON.stringify({ action, ...payload }) });
      let r; try { r = await call(s?.access_token); if (r.status === 401) { const n = (await sb.auth.refreshSession()).data.session; if (n?.access_token) r = await call(n.access_token); } }
      catch { throw new Error("Server tidak bisa dihubungi. Cek koneksi internet."); }
      const j = await r.json().catch(() => ({ ok: false, error: "Respon server tidak valid (" + r.status + ")" }));
      if (!j.ok) throw new Error(j.error || "Gagal"); return j;
    },
    async team() { return chk(await sb.rpc("absen_team")) || []; },
    async swapAnswer(id, ok) { const r = chk(await sb.rpc("absen_swap_answer", { p_id: id, p_ok: !!ok })); refresh("swap"); return r; },
    async swapDecide(id, ok) { const r = chk(await sb.rpc("absen_swap_decide", { p_id: id, p_ok: !!ok })); refresh("swap"); refresh("sched"); return r; },
    async kasUpload(path, blob) { const r = await sb.storage.from("absen-kas").upload(path, blob, { contentType: blob.type || "image/jpeg", upsert: false }); if (r.error) throw err(r.error); },
    async kasUrl(path) { const r = await sb.storage.from("absen-kas").createSignedUrl(path, 3600); if (r.error) throw err(r.error); return r.data.signedUrl; },
    async register(name) { const r = chk(await sb.rpc("absen_staff_request", { p_name: name })); refresh("people"); return r; },
    async setRole(uid, role) { chk(await sb.rpc("staff_set", { p_user: uid, p_role: role })); refresh("people"); }
  };
}

/* ======================= DEMO ======================= */
function demoBackend() {
  const KEY = "tepi-absen-demo", UKEY = "tepi-absen-demo-user";
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch { return {}; } };
  const save = (s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {} };
  const L = new Set();
  const fire = () => setTimeout(() => L.forEach((f) => f()), 0);
  addEventListener("storage", (e) => { if (e.key === KEY) fire(); });
  let authCb = null;
  const curUser = () => { try { return JSON.parse(sessionStorage.getItem(UKEY) || "null"); } catch { return null; } };
  const setUser = (u) => { try { u ? sessionStorage.setItem(UKEY, JSON.stringify(u)) : sessionStorage.removeItem(UKEY); } catch {} authCb && authCb(u); };
  const as = new URLSearchParams(location.search).get("as");
  if (as) setUser(as === "head" ? { uid: "demo-head", email: "headbar@demo", name: "Head Bar", head: true } : { uid: "demo-" + as, email: as + "@demo", name: as[0].toUpperCase() + as.slice(1) });
  const match = (d, wh) => wh.every(([f, o, v]) => o === "in" ? v.includes(d[f]) : o === "==" ? d[f] === v : true);
  const setP = (s, p, data, merge) => { s[p] = merge && s[p] ? deepMerge(s[p], JSON.parse(JSON.stringify(data))) : JSON.parse(JSON.stringify(data)); };
  const api = {
    mode: "demo",
    onAuth(cb) { authCb = cb; setTimeout(() => cb(curUser()), 0); return () => { authCb = null; }; },
    onRecovery() {},
    signInDemo(role, name) {
      const slug = (name || "barista").toLowerCase().replace(/[^a-z0-9]+/g, "-");
      setUser(role === "head" ? { uid: "demo-head", email: "headbar@demo", name: "Head Bar", head: true } : { uid: "demo-" + slug, email: slug + "@demo", name });
    },
    async signInEmail() { throw { message: "Mode demo: pilih peran di bawah." }; },
    async sendOtp() {}, async verifyOtp() { api.signInDemo("bar", "Barista WA"); },
    async signUpEmail() { throw { message: "Mode demo: pilih peran di bawah." }; },
    async resetPassword() {}, async setPassword() {},
    async signOut() { setUser(null); },
    now: () => Date.now(),
    async get(p) { const d = load()[p]; return d ? { id: p.split("/").pop(), ...d } : null; },
    async set(p, data, merge = false) { const s = load(); setP(s, p, data, merge); save(s); fire(); },
    async del(p) { const s = load(); delete s[p]; save(s); fire(); },
    listen(col, wh, cb) { const f = () => { const s = load(); cb(Object.keys(s).filter((k) => k.startsWith(col + "/") && k.split("/").length === 2 && match(s[k], wh)).map((k) => ({ id: k.split("/")[1], ...s[k] }))); }; L.add(f); setTimeout(f, 0); return () => L.delete(f); },
    listenDoc(p, cb) { const f = () => { const d = load()[p]; cb(d ? { id: p.split("/").pop(), ...d } : null); }; L.add(f); setTimeout(f, 0); return () => L.delete(f); },
    async batch(ops) { const s = load(); for (const o of ops) { if (o.del) delete s[o.del]; else setP(s, o.set, o.data, o.merge); } save(s); fire(); },
    async qrGet(rotate) { const s = load(); if (!s["qr/code"] || rotate) { s["qr/code"] = { v: Math.random().toString(16).slice(2, 14) }; save(s); } return s["qr/code"].v; },
    async explain(kind, note) {
      const u = curUser(), d = new Date(), t = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
      await api.batch([{ set: "att/" + u.uid + "_" + t, data: { uid: u.uid, date: t, ym: t.slice(0, 7), y: t.slice(0, 4), s: kind, n: "Keterangan barista: " + note } }]);
    },
    async punch(kind, geo, pic) {
      const u = curUser(), d = new Date(), t = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"), id = u.uid + "_" + t;
      const ops = kind === "in" ? [{ set: "att/" + id, data: { uid: u.uid, date: t, ym: t.slice(0, 7), y: t.slice(0, 4), s: "H", ts: Date.now(), geo: geo || null, pic: !!pic } }] : [{ set: "att/" + id, data: { outTs: Date.now(), outGeo: geo || null, outPic: !!pic }, merge: true }];
      if (pic) ops.push({ set: `pics/${id}_${kind}`, data: { uid: u.uid, d: pic } });
      await api.batch(ops);
    },
    async decide(id, status, hnote) {
      const s = load(), r = s["req/" + id]; if (!r) return;
      r.status = status; r.hnote = hnote || "";
      if (status === "ok") { const cfg = s["cfg/main"] || {}; for (let d = new Date(r.from + "T00:00"); d <= new Date(r.to + "T00:00"); d.setDate(d.getDate() + 1)) { if ((cfg.off || []).includes(d.getDay())) continue; const t = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); s[`att/${r.uid}_${t}`] = { uid: r.uid, date: t, ym: t.slice(0, 7), y: t.slice(0, 4), s: r.type, n: r.note || "", req: id }; } }
      save(s); fire();
    },
    async team() { const s = load(); return Object.keys(s).filter((k) => k.startsWith("people/") && s[k].role !== "pending").map((k) => ({ id: k.slice(7), name: s[k].name, title: "" })); },
    async swapAnswer(id, ok) { const s = load(), r = s["swap/" + id]; if (!r) return; r.status = r.from === curUser().uid ? "cancel" : ok ? "hb" : "no"; save(s); fire(); return r.status; },
    async swapDecide(id, ok) {
      const s = load(), r = s["swap/" + id]; if (!r) return; r.status = ok ? "ok" : "no";
      if (ok) { const k = "sched/" + r.date.slice(0, 7), doc = s[k] || { d: {} }, day = doc.d[r.date] = doc.d[r.date] || {}, a = day[r.from], b = day[r.to]; if (b) day[r.from] = b; else delete day[r.from]; if (a) day[r.to] = a; else delete day[r.to]; s[k] = doc; }
      save(s); fire(); return r.status;
    },
    async kasUpload(path, blob) { const d = await new Promise((res) => { const f = new FileReader(); f.onload = () => res(f.result); f.readAsDataURL(blob); }); const s = load(); s["kaspic/" + path.replace(/\//g, "~")] = { d }; save(s); },
    async kasUrl(path) { return load()["kaspic/" + path.replace(/\//g, "~")]?.d || ""; },
    async register(name) { const u = curUser(); await api.set("people/" + u.uid, { name, email: u.email, role: "barista", t: Date.now() }); },
    async setRole(uid, role) { if (role === "remove") await api.del("people/" + uid); else await api.set("people/" + uid, { role }, true); },
    async fn(action, payload = {}) {
      if (action === "shop_items") return { ok: true, items: [{ name: "Susu UHT", unit: "liter", qty: 12 }, { name: "Es batu", unit: "pack", qty: 4 }, { name: "Gula aren", unit: "kg", qty: 2 }, { name: "Biji kopi house blend", unit: "kg", qty: 2 }, { name: "Cup 16oz", unit: "pack", qty: 2 }] };
      if (action === "shop_submit") {
        const u = curUser(), s = load(), d = payload.date, cur = s["order/" + d]?.items || [], id = Date.now().toString(36);
        s["order/" + d] = { y: d.slice(0, 4), ym: d.slice(0, 7), items: [...cur, ...payload.items.map((i, k) => ({ id: id + k, ...i, where: "", price: 0, done: false, t: Date.now(), by: u.name }))] };
        s["shop/" + id] = { uid: u.uid, date: d, ym: d.slice(0, 7), items: payload.items, note: payload.note || "", sent: { head: "ok", vendor: "ok" }, t: Date.now() };
        save(s); fire(); return { ok: true, date: d, sent: { head: "ok", vendor: "ok" } };
      }
      if (action === "kas_send") { const s = load(), r = s["kas/" + payload.id]; if (r) { r.sent = { head: "ok", group: s["cfg/main"]?.kasGroup ? "ok" : "Grup pemasukan belum dipilih" }; save(s); fire(); } return { ok: true, sent: r?.sent || {} }; }
      if (action === "groups") return { ok: true, groups: [{ id: "120363000000000001@g.us", name: "Vendor Belanja Tepi (demo)" }] };
      return { ok: true, head: "ok (demo)", vendor: "ok (demo)", sent: {}, count: 0 };
    },
    reset() { localStorage.removeItem(KEY); fire(); }
  };
  return api;
}

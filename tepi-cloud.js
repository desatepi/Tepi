/* Tepi Cloud — menghubungkan aplikasi Tepi ke Supabase (paket gratis).
   File ini meniru antarmuka penyimpanan yang dipakai aplikasi (db, user, assets),
   jadi kode aplikasinya tidak perlu diubah. Jangan edit kecuali paham. */
(function () {
  "use strict";
  var C = window.TEPI_CONFIG || {};
  if (C.SUPABASE_URL) C.SUPABASE_URL = String(C.SUPABASE_URL).trim().replace(/\/+(rest|auth|storage|functions)\/v1.*$/i, "").replace(/\/+$/, "");
  var ok = C.SUPABASE_URL && C.SUPABASE_ANON_KEY && !/ISI_|xxxx/i.test(C.SUPABASE_URL + C.SUPABASE_ANON_KEY);
  if (!ok || !window.supabase || !window.supabase.createClient) {
    window.TEPI_CLOUD = { ready: false, reason: !ok ? "config" : "lib" };
    console.warn("[Tepi] Supabase belum diatur, aplikasi berjalan di mode lokal (data hanya di HP ini).");
    return;
  }
  var sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: "tepi-auth", detectSessionInUrl: false, flowType: "implicit" }
  });
  var BUCKET = C.BUCKET || "media";
  var T = "docs";
  window.TEPI_CLOUD = { ready: true, client: sb };

  /* ---------- auth ---------- */
  var authP = null;
  function auth() {
    if (authP) return authP;
    authP = (async function () {
      var r = await sb.auth.getSession();
      var s = r && r.data && r.data.session;
      if (!s) {
        var a = await sb.auth.signInAnonymously();
        if (a.error) {
          console.error("[Tepi] Login anonim gagal:", a.error.message);
          window.TEPI_CLOUD.error = "Aktifkan 'Allow anonymous sign-ins' di Supabase (Authentication → Sign In / Providers).";
          throw a.error;
        }
        s = a.data.session;
      }
      return s.user;
    })();
    authP.catch(function () { authP = null; });
    return authP;
  }

  /* Tautan dari email (konfirmasi daftar / reset password): ambil sesi dari alamat, lalu bersihkan alamatnya */
  (function () {
    var h = location.hash || "";
    if (!/access_token=|error_description=/.test(h)) return;
    var p = new URLSearchParams(h.replace(/^#/, ""));
    window.TEPI_CLOUD.linkType = p.get("type") || "";
    window.TEPI_CLOUD.linkError = p.get("error_description") || "";
    window.TEPI_CLOUD.recovery = p.get("type") === "recovery";
    if (p.get("access_token") && p.get("refresh_token")) {
      authP = sb.auth.setSession({ access_token: p.get("access_token"), refresh_token: p.get("refresh_token") })
        .then(function (r) { if (r.error) throw r.error; return r.data.user; });
      authP.catch(function () { authP = null; });
    }
    history.replaceState(null, "", location.pathname + location.search + "#admin");
  })();

  /* ---------- cache + realtime ---------- */
  var cache = {};            // "col/id" -> data
  var loaded = {};           // col -> true when whole collection fetched
  var docL = {};             // "col/id" -> [fn]
  var colL = {};             // col -> [fn]
  var clone = function (x) { return x == null ? x : JSON.parse(JSON.stringify(x)); };
  function docSnap(key) {
    var id = key.slice(key.indexOf("/") + 1);
    var has = Object.prototype.hasOwnProperty.call(cache, key);
    var d = has ? clone(cache[key]) : undefined;
    return { id: id, exists: has, data: function () { return clone(d); } };
  }
  function colSnap(col) {
    var p = col + "/", docs = [];
    Object.keys(cache).forEach(function (k) {
      if (k.indexOf(p) === 0) { var s = docSnap(k); docs.push({ id: s.id, data: s.data }); }
    });
    return { docs: docs, size: docs.length, empty: !docs.length };
  }
  function fire(key) {
    var col = key.split("/")[0];
    (docL[key] || []).forEach(function (f) { try { f(docSnap(key)); } catch (e) { console.error(e); } });
    (colL[col] || []).forEach(function (f) { try { f(colSnap(col)); } catch (e) { console.error(e); } });
  }
  function put(col, id, data) { var k = col + "/" + id; if (data === null) delete cache[k]; else cache[k] = data; fire(k); }

  var chan = null;
  function refreshAll() {
    Object.keys(loaded).forEach(function (c) { fetchCol(c).catch(function () {}); });
    Object.keys(docL).forEach(function (k) { var c = k.split("/")[0]; if (!loaded[c]) fetchDoc(k).catch(function () {}); });
  }
  window.TEPI_CLOUD.refresh = refreshAll;
  window.TEPI_CLOUD.loaded = loaded;
  var visHooked = false;
  function realtime() {
    if (chan) return;
    var me = chan = sb.channel("tepi-docs-" + Date.now())
      .on("postgres_changes", { event: "*", schema: "public", table: T }, function (p) {
        if (p.eventType === "DELETE") { var o = p.old || {}; if (o.col && o.id) put(o.col, o.id, null); }
        else if (p.new && p.new.col) put(p.new.col, p.new.id, p.new.data);
      })
      .subscribe(function (st) {
        if (chan !== me) return;
        window.TEPI_CLOUD.live = st === "SUBSCRIBED";
        if (st === "CHANNEL_ERROR" || st === "TIMED_OUT" || st === "CLOSED") {
          console.warn("[Tepi] realtime " + st + ", sambung ulang…");
          chan = null;
          try { sb.removeChannel(me); } catch (e) {}
          setTimeout(function () { realtime(); refreshAll(); }, 3000);
        }
      });
    // Saat aplikasi dibuka lagi dari latar belakang, segarkan data supaya tidak ketinggalan.
    if (visHooked) return; visHooked = true;
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState !== "visible") return;
      Object.keys(loaded).forEach(function (c) { fetchCol(c).catch(function () {}); });
      Object.keys(docL).forEach(function (k) { var c = k.split("/")[0]; if (!loaded[c]) fetchDoc(k).catch(function () {}); });
    });
  }
  function split(path) { var i = path.indexOf("/"); return [path.slice(0, i), path.slice(i + 1)]; }
  async function fetchDoc(path) {
    var a = split(path);
    var r = await sb.from(T).select("data").eq("col", a[0]).eq("id", a[1]).maybeSingle();
    if (r.error) throw r.error;
    put(a[0], a[1], r.data ? r.data.data : null);
  }
  async function fetchCol(col) {
    var r = await sb.from(T).select("id,data").eq("col", col).limit(5000);
    if (r.error) throw r.error;
    var seen = {};
    (r.data || []).forEach(function (row) { seen[col + "/" + row.id] = 1; cache[col + "/" + row.id] = row.data; });
    Object.keys(cache).forEach(function (k) { if (k.indexOf(col + "/") === 0 && !seen[k]) delete cache[k]; });
    loaded[col] = true;
    (colL[col] || []).forEach(function (f) { try { f(colSnap(col)); } catch (e) { console.error(e); } });
    Object.keys(docL).forEach(function (k) { if (k.indexOf(col + "/") === 0) fire(k); });
  }
  function errOf(e) { var x = new Error((e && e.message) || "gagal"); x.code = /quota|exceed/i.test(x.message) ? "quota_exceeded" : (e && e.code) || "error"; return x; }

  var db = {
    doc: function (path) {
      var a = split(path);
      return {
        id: a[1],
        get: async function () { await auth(); await fetchDoc(path); return docSnap(path); },
        set: async function (data) {
          await auth();
          var r = await sb.from(T).upsert({ col: a[0], id: a[1], data: clone(data), updated_at: new Date().toISOString() }, { onConflict: "col,id" });
          if (r.error) throw errOf(r.error);
          put(a[0], a[1], clone(data));
        },
        delete: async function () {
          await auth();
          var r = await sb.from(T).delete().eq("col", a[0]).eq("id", a[1]);
          if (r.error) throw errOf(r.error);
          put(a[0], a[1], null);
        },
        onSnapshot: function (cb, onErr) {
          (docL[path] = docL[path] || []).push(cb);
          auth().then(function () { realtime(); return loaded[a[0]] ? fire(path) : fetchDoc(path); })
            .catch(function (e) { if (onErr) onErr(e); });
          return function () { docL[path] = (docL[path] || []).filter(function (f) { return f !== cb; }); };
        }
      };
    },
    collection: function (col) {
      return {
        get: async function () { await auth(); await fetchCol(col); return colSnap(col); },
        onSnapshot: function (cb, onErr) {
          (colL[col] = colL[col] || []).push(cb);
          auth().then(function () { realtime(); return fetchCol(col); })
            .catch(function (e) { if (onErr) onErr(e); });
          return function () { colL[col] = (colL[col] || []).filter(function (f) { return f !== cb; }); };
        }
      };
    }
  };

  var isAdminP = null;
  function isAdmin() {
    if (!isAdminP) isAdminP = auth().then(function () { return sb.rpc("is_admin"); }).then(function (r) { return !!(r && r.data); }).catch(function () { return false; });
    return isAdminP;
  }
  /* Peran: 'owner' (pemilik), 'kasir', 'dapur', 'pending', atau null (pelanggan) */
  var meP = null;
  function staffMe(force) {
    if (force) meP = null;
    if (!meP) meP = auth().then(function () { return sb.rpc("staff_me"); }).then(function (r) {
      if (r && r.error) {
        // setup.sql lama (belum ada fungsi staff_me): pakai is_admin
        return sb.rpc("is_admin").then(function (x) { return { role: x && x.data ? "owner" : null, name: "", email: "", anon: true }; });
      }
      return (r && r.data) || { role: null };
    }).catch(function () { return { role: null }; });
    return meP;
  }
  function resetAuthCache() { authP = null; meP = null; isAdminP = null; }
  var user = {
    id: async function () { try { var u = await auth(); return u.id; } catch (e) { return null; } },
    canEdit: function () { return staffMe().then(function (m) { return ["owner", "kasir", "dapur"].indexOf(m.role) > -1; }); }
  };
  window.TEPI_CLOUD.staffMe = staffMe;
  window.TEPI_CLOUD.signIn = async function (email, pw) {
    var r = await sb.auth.signInWithPassword({ email: email, password: pw });
    if (r.error) throw r.error;
    resetAuthCache();
    return r.data.user;
  };
  window.TEPI_CLOUD.signUp = async function (email, pw) {
    var r = await sb.auth.signUp({ email: email, password: pw, options: { emailRedirectTo: location.origin + location.pathname } });
    if (r.error) throw r.error;
    resetAuthCache();
    return { session: !!(r.data && r.data.session) };
  };
  /* Akun pemilik (anonim) → dikunci dengan email + password, ID tetap sama */
  window.TEPI_CLOUD.linkEmail = async function (email, pw) {
    var r = await sb.auth.updateUser({ email: email, password: pw }, { emailRedirectTo: location.origin + location.pathname });
    if (r.error) throw r.error;
    resetAuthCache();
    var u = r.data.user || {};
    return { done: (u.email || "").toLowerCase() === email.toLowerCase(), pending: !!u.new_email };
  };
  /* Login pelanggan dengan OTP WhatsApp (nomor format +62...) */
  window.TEPI_CLOUD.authUser = async function () { var r = await sb.auth.getUser(); return (r && r.data && r.data.user) || null; };
  window.TEPI_CLOUD.phoneSend = async function (phone, mode) {
    var u = await auth();
    var digits = phone.replace(/\D/g, "");
    if (u && !u.is_anonymous && (u.phone || "") === digits) return { type: "none" };
    if (mode === "daftar" && u && u.is_anonymous) {
      var r = await sb.auth.updateUser({ phone: phone });
      if (!r.error) return { type: "phone_change" };
      if (!/already|exists|registered|taken/i.test(r.error.message || "")) throw r.error;
    }
    var r2 = await sb.auth.signInWithOtp({ phone: phone, options: { shouldCreateUser: mode === "daftar" } });
    if (r2.error) throw r2.error;
    return { type: "sms", existing: mode === "daftar" };
  };
  window.TEPI_CLOUD.phoneVerify = async function (phone, token, type) {
    var before = null; try { before = (await auth()).id; } catch (e) {}
    var r = await sb.auth.verifyOtp({ phone: phone, token: token, type: type });
    if (r.error) throw r.error;
    resetAuthCache();
    var uid = r.data && r.data.user && r.data.user.id;
    return { uid: uid, switched: !!(uid && before && uid !== before) };
  };
  window.TEPI_CLOUD.resetPassword = async function (email) {
    var r = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
    if (r.error) throw r.error;
  };
  window.TEPI_CLOUD.setPassword = async function (pw) {
    var r = await sb.auth.updateUser({ password: pw });
    if (r.error) throw r.error;
  };
  sb.auth.onAuthStateChange(function (ev) {
    if (ev === "PASSWORD_RECOVERY") { window.TEPI_CLOUD.recovery = true; try { dispatchEvent(new Event("tepi-recovery")); } catch (e) {} }
  });

  var assets = {
    upload: async function (blob) {
      var u = await auth();
      var ext = (blob.type || "").indexOf("png") > -1 ? "png" : "jpg";
      var path = u.id + "/" + Date.now() + "-" + Math.random().toString(36).slice(2, 8) + "." + ext;
      var r = await sb.storage.from(BUCKET).upload(path, blob, { contentType: blob.type || "image/jpeg", upsert: false, cacheControl: "31536000" });
      if (r.error) throw r.error;
      var url = sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
      return { id: path, url: url };
    },
    delete: async function (id) { if (!id) return; await sb.storage.from(BUCKET).remove([id]); }
  };

  /* Klaim admin pertama: buka alamat-situs/#jadi-admin sekali dari HP pemilik. */
  window.TEPI_CLOUD.claimAdmin = async function () {
    await auth();
    var r = await sb.rpc("claim_admin");
    if (r.error) throw r.error;
    resetAuthCache();
    return !!r.data;
  };
  window.TEPI_CLOUD.signOutDevice = async function () { await sb.auth.signOut(); resetAuthCache(); };
  /* Payment gateway: panggil fungsi server "tepi-pay" (Supabase Edge Function) */
  window.TEPI_CLOUD.fnUrl = C.SUPABASE_URL.replace(/\/$/, "") + "/functions/v1/tepi-pay";
  window.TEPI_CLOUD.call = async function (body) {
    await auth();
    var ses = (await sb.auth.getSession()).data.session;
    var r;
    try {
      r = await fetch(window.TEPI_CLOUD.fnUrl, { method: "POST", headers: { Authorization: "Bearer " + ses.access_token, apikey: C.SUPABASE_ANON_KEY, "Content-Type": "application/json" }, body: JSON.stringify(body) });
    } catch (e) { return { ok: false, error: "Fungsi tepi-pay belum terpasang atau tidak bisa dihubungi" }; }
    var t = {}; try { t = await r.json(); } catch (e) { t = { ok: false, error: r.status === 404 ? "Fungsi tepi-pay belum dipasang di Supabase" : "Respon server tidak valid (" + r.status + ")" }; }
    return t;
  };
  window.TEPI_CLOUD.rpc = async function (name, args) { await auth(); var r = await sb.rpc(name, args || {}); if (r.error) throw r.error; return r.data; };

  window.claude = {
    use: async function (name) {
      if (name === "db") return db;
      if (name === "user") return user;
      if (name === "assets") { return (await isAdmin()) ? assets : null; }
      return null; // downloads → aplikasi memakai unduhan biasa dari browser
    }
  };
})();

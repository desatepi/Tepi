// Tepi Absen · Edge Function "tepi-jadwal"
// Jadwal shift bar dalam format sheet "jadwal mingguan" (Day, Work Hour, Shift Barista, Libur, Piket),
// untuk Google Sheets lewat rumus =IMPORTDATA("…/tepi-jadwal?key=KUNCI").
// Isi: minggu ini lalu minggu depan (Senin–Minggu); mulai Minggu 14.00 WIB yang dipakai minggu berikutnya. Kunci sama dengan kunci sheet Tepi Absen.
// Parameter opsional: w=YYYY-MM-DD (tanggal mana saja di minggu yang diminta) atau w=next (minggu depan), n=jumlah minggu (1–4, default 2).
// format=grid → 7 baris (Senin–Minggu) untuk tab "Jadwal Bar (otomatis)" yang berwarna:
//   tanggal, hari, jam pagi, jam sore, pagi1, pagi2, sore1, sore2, nama lain, libur, piket, petugas piket.
// Nama memakai panggilan di tepi_private "nick" ({user_id: "Billa"}), kalau tidak ada pakai nama depan.
const URL_ = Deno.env.get("SUPABASE_URL") || "";
const KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "GET, OPTIONS" };
const H = { apikey: KEY, Authorization: "Bearer " + KEY };
async function q(p: string) { const r = await fetch(URL_ + "/rest/v1/" + p, { headers: H }); if (!r.ok) throw new Error(p.split("?")[0] + " " + r.status); return r.json(); }

const BLN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const PIKET: Record<string, string> = { so: "Stock Opname", freezer: "Bersihkan Freezer", chiller: "Bersihkan Chiller/Showcase", storage: "Bersihkan Storage & Property Cafe" };
const iso = (d: Date) => d.toISOString().slice(0, 10);
const prs = (s: string) => new Date(s + "T00:00:00Z");
const addD = (s: string, n: number) => { const d = prs(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const monday = (s: string) => addD(s, -((prs(s).getUTCDay() + 6) % 7));
const jam = (t: string) => String(t || "").replace(":", ".");
const first = (n: string) => String(n || "").trim().split(/\s+/)[0] || "";
const cell = (v: unknown) => { const t = v == null ? "" : String(v); return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
const text = (b: string, s = 200) => new Response(b, { status: s, headers: { ...CORS, "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "no-store" } });

function same(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i); return x === 0;
}

type Shift = { id: string; name: string; start: string; end: string; days?: Record<string, { start: string; end: string }> };

async function load(startMon: string, weeks: number) {
  const to = addD(startMon, weeks * 7 - 1);
  const [cfgR, staff, hr, sched, nk] = await Promise.all([
    q("absen_cfg?id=eq.1&select=data"),
    q("staff?select=user_id,name,role"),
    q("absen_hr?select=user_id,active"),
    q(`absen_sched?date=gte.${startMon}&date=lte.${to}&select=date,user_id,shift`),
    q("tepi_private?key=eq.nick&select=value")
  ]);
  const cfg = cfgR[0]?.data || {}, shifts: Shift[] = cfg.shifts || [], nick = nk[0]?.value || {};
  const off = new Set((hr as { user_id: string; active: boolean }[]).filter((h) => h.active === false).map((h) => h.user_id));
  const nm: Record<string, string> = {};
  for (const s of staff as { user_id: string; name: string; role: string }[]) if (!off.has(s.user_id)) nm[s.user_id] = String(nick[s.user_id] || "").trim() || first(s.name);
  const by: Record<string, Record<string, string>> = {};
  for (const r of sched as { date: string; user_id: string; shift: string }[]) if (nm[r.user_id]) (by[r.date] = by[r.date] || {})[r.user_id] = r.shift;
  const pkWho = (task: string, d: string) => { const w = cfg.piketW?.[monday(d)], g = String(prs(d).getUTCDay()); return (w ? w[task]?.[g] : cfg.piket?.[task]?.[g]) || ""; };
  const sortN = (ids: string[]) => ids.map((id) => nm[id]).sort((a, b) => a.localeCompare(b));
  const day = (d: string) => {
    const dt = prs(d), dow = dt.getUTCDay(), x = by[d] || {};
    const blocks = shifts.map((s) => { const t = s.days?.[String(dow)] || { start: s.start, end: s.end }; return { hour: `${jam(t.start)} - ${jam(t.end)}`, names: sortN(Object.keys(x).filter((id) => x[id] === s.id)) }; });
    const libur = sortN(Object.keys(x).filter((id) => x[id] === "off"));
    const piket = Object.keys(PIKET).filter((k) => { const u = pkWho(k, d); return u && nm[u]; }).map((k) => ({ task: PIKET[k], who: nm[pkWho(k, d)] }));
    return { label: `${dt.getUTCDate()} ${BLN[dt.getUTCMonth()]}`, hari: HARI[dow], blocks, libur, piket };
  };
  return { day };
}

// 7 baris (Senin–Minggu) untuk tab berwarna
async function gridCsv(startMon: string) {
  const { day } = await load(startMon, 1);
  const rows: string[][] = [];
  for (let i = 0; i < 7; i++) {
    const x = day(addD(startMon, i)), p = x.blocks[0] || { hour: "", names: [] }, s = x.blocks[1] || { hour: "", names: [] };
    const extra = [...p.names.slice(2), ...s.names.slice(2), ...x.blocks.slice(2).flatMap((b) => b.names)];
    rows.push([x.label, x.hari, p.hour, s.hour, p.names[0] || "", p.names[1] || "", s.names[0] || "", s.names[1] || "", extra.join(", "), x.libur.join(", "), x.piket.map((k) => k.task).join(" + "), x.piket[0]?.who || ""]);
  }
  return rows.map((r) => r.map(cell).join(",")).join("\n");
}

async function jadwalCsv(startMon: string, weeks: number) {
  const { day } = await load(startMon, weeks);
  const out: string[][] = [];
  const now = new Date(Date.now() + 7 * 36e5);
  for (let w = 0; w < weeks; w++) {
    const mon = addD(startMon, w * 7), sun = addD(mon, 6), a = prs(mon), b = prs(sun);
    const range = a.getUTCMonth() === b.getUTCMonth() ? `${a.getUTCDate()}–${b.getUTCDate()} ${BLN[b.getUTCMonth()]} ${b.getUTCFullYear()}`
      : `${a.getUTCDate()} ${BLN[a.getUTCMonth()]} – ${b.getUTCDate()} ${BLN[b.getUTCMonth()]} ${b.getUTCFullYear()}`;
    if (w) out.push([], []);
    out.push([`Shift Schedule - Bar Tepi Pangandaran · ${range}`, "", "", "", w ? "" : `Otomatis dari Tepi Absen · diperbarui ${now.getUTCDate()} ${BLN[now.getUTCMonth()].slice(0, 3)} ${String(now.getUTCHours()).padStart(2, "0")}.${String(now.getUTCMinutes()).padStart(2, "0")}`]);
    out.push(["Day", "Work Hour", "Shift Barista", "Libur", "Piket"]);
    for (let i = 0; i < 7; i++) {
      const x = day(addD(mon, i)), blocks = x.blocks, libur = x.libur, piket = x.piket.map((k) => `${k.task} (${k.who})`);
      const rows: string[][] = [];
      for (const bl of blocks) { const ns = bl.names.length ? bl.names : [""]; ns.forEach((n, j) => rows.push(["", j ? "" : bl.hour, n, "", ""])); }
      while (rows.length < Math.max(2, libur.length, piket.length)) rows.push(["", "", "", "", ""]);
      rows[0][0] = x.label; rows[1][0] = x.hari;
      libur.forEach((n, j) => (rows[j][3] = n));
      piket.forEach((p, j) => (rows[j][4] = p));
      out.push(...rows);
    }
  }
  return out.map((r) => r.map(cell).join(",")).join("\n");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const u = new URL(req.url), key = u.searchParams.get("key") || "";
    const st = await q("tepi_private?key=eq.absen&select=value");
    if (!same(key, String(st[0]?.value?.sheet_key || ""))) return text("kunci salah", 403);
    const wib = new Date(Date.now() + 7 * 36e5), today = wib.toISOString().slice(0, 10);
    // Minggu jam 14.00 WIB ke atas: tabel pindah ke minggu berikutnya
    const cur = wib.getUTCDay() === 0 && wib.getUTCHours() >= 14 ? addD(today, 1) : today;
    const w = u.searchParams.get("w") || "", base = w === "next" ? addD(cur, 7) : /^\d{4}-\d{2}-\d{2}$/.test(w) ? w : cur;
    const n = Math.min(4, Math.max(1, Number(u.searchParams.get("n")) || 2));
    if (u.searchParams.get("format") === "grid") return text(await gridCsv(monday(base)));
    return text(await jadwalCsv(monday(base), n));
  } catch (e) { return text("Gagal: " + String((e as Error).message), 500); }
});

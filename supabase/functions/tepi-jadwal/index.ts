// Tepi Absen · Edge Function "tepi-jadwal"
// Jadwal shift bar dalam format sheet "jadwal mingguan" (Day, Work Hour, Shift Barista, Libur, Piket),
// untuk Google Sheets lewat rumus =IMPORTDATA("…/tepi-jadwal?key=KUNCI").
// Isi: minggu ini lalu minggu depan (Senin–Minggu). Kunci sama dengan kunci sheet Tepi Absen.
// Parameter opsional: w=YYYY-MM-DD (tanggal mana saja di minggu yang diminta), n=jumlah minggu (1–4, default 2).
const URL_ = Deno.env.get("SUPABASE_URL") || "";
const KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "GET, OPTIONS" };
const H = { apikey: KEY, Authorization: "Bearer " + KEY };
async function q(p: string) { const r = await fetch(URL_ + "/rest/v1/" + p, { headers: H }); if (!r.ok) throw new Error(p.split("?")[0] + " " + r.status); return r.json(); }

const BLN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const PIKET: Record<string, string> = { so: "Stock Opname", freezer: "Bersihkan Freezer", chiller: "Bersihkan Chiller/Showcase", storage: "Bersihkan Storage/Property Cafe" };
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

async function jadwalCsv(startMon: string, weeks: number) {
  const to = addD(startMon, weeks * 7 - 1);
  const [cfgR, staff, hr, sched] = await Promise.all([
    q("absen_cfg?id=eq.1&select=data"),
    q("staff?select=user_id,name,role"),
    q("absen_hr?select=user_id,active"),
    q(`absen_sched?date=gte.${startMon}&date=lte.${to}&select=date,user_id,shift`)
  ]);
  const cfg = cfgR[0]?.data || {}, shifts: Shift[] = cfg.shifts || [];
  const off = new Set((hr as { user_id: string; active: boolean }[]).filter((h) => h.active === false).map((h) => h.user_id));
  const nm: Record<string, string> = {};
  for (const s of staff as { user_id: string; name: string; role: string }[]) if (!off.has(s.user_id)) nm[s.user_id] = first(s.name);
  const by: Record<string, Record<string, string>> = {};
  for (const r of sched as { date: string; user_id: string; shift: string }[]) if (nm[r.user_id]) (by[r.date] = by[r.date] || {})[r.user_id] = r.shift;
  const pkWho = (task: string, d: string) => { const w = cfg.piketW?.[monday(d)], g = String(prs(d).getUTCDay()); return (w ? w[task]?.[g] : cfg.piket?.[task]?.[g]) || ""; };
  const sortN = (ids: string[]) => ids.map((id) => nm[id]).sort((a, b) => a.localeCompare(b));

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
      const d = addD(mon, i), dt = prs(d), dow = dt.getUTCDay(), day = by[d] || {};
      const blocks = shifts.map((s) => {
        const t = s.days?.[String(dow)] || { start: s.start, end: s.end };
        return { hour: `${jam(t.start)} - ${jam(t.end)}`, names: sortN(Object.keys(day).filter((id) => day[id] === s.id)) };
      });
      const libur = sortN(Object.keys(day).filter((id) => day[id] === "off"));
      const piket = Object.keys(PIKET).map((k) => { const u = pkWho(k, d); return u && nm[u] ? `${PIKET[k]} (${nm[u]})` : ""; }).filter(Boolean);
      const rows: string[][] = [];
      for (const bl of blocks) { const ns = bl.names.length ? bl.names : [""]; ns.forEach((n, j) => rows.push(["", j ? "" : bl.hour, n, "", ""])); }
      while (rows.length < Math.max(2, libur.length, piket.length)) rows.push(["", "", "", "", ""]);
      rows[0][0] = `${dt.getUTCDate()} ${BLN[dt.getUTCMonth()]}`; rows[1][0] = HARI[dow];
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
    const today = new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10);
    const w = u.searchParams.get("w") || "", base = /^\d{4}-\d{2}-\d{2}$/.test(w) ? w : today;
    const n = Math.min(4, Math.max(1, Number(u.searchParams.get("n")) || 2));
    return text(await jadwalCsv(monday(base), n));
  } catch (e) { return text("Gagal: " + String((e as Error).message), 500); }
});

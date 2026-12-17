-- =====================================================================
--  Tepi Absen: tabel & aturan keamanan untuk absensi barista
--  Sudah dipasang di proyek Supabase "Tepi". File ini hanya catatan.
-- =====================================================================

-- Peran baru "barista" di tabel staf yang sudah ada
alter table public.staff drop constraint if exists staff_role_check;
alter table public.staff add constraint staff_role_check check (role = any (array['pending','kasir','dapur','barista']));

create or replace function public.staff_set(p_user uuid, p_role text)
returns boolean language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then raise exception 'khusus pemilik'; end if;
  if p_user = auth.uid() then raise exception 'Tidak bisa mengubah peranmu sendiri'; end if;
  if p_role = 'remove' then
    delete from public.staff where user_id = p_user;
    delete from public.admins where user_id = p_user;
    return true;
  end if;
  if p_role = 'owner' then
    insert into public.admins(user_id) values (p_user) on conflict do nothing;
    delete from public.staff where user_id = p_user;
    return true;
  end if;
  if p_role not in ('pending','kasir','dapur','barista') then raise exception 'peran tidak dikenal'; end if;
  update public.staff set role = p_role where user_id = p_user;
  return found;
end $$;

-- Helper
create or replace function public.absen_today() returns date language sql stable as $$
  select (now() at time zone 'Asia/Jakarta')::date
$$;


-- Tabel
create table if not exists public.absen_cfg (
  id int primary key default 1 check (id = 1),
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
create table if not exists public.absen_hr (
  user_id uuid primary key references auth.users on delete cascade,
  start date, saldo int not null default 0, active boolean not null default true,
  updated_at timestamptz not null default now()
);
create table if not exists public.absen_att (
  user_id uuid not null references auth.users on delete cascade,
  date date not null,
  s text not null check (s in ('H','I','S','C','L','A')),
  ts timestamptz, out_ts timestamptz, in_txt text, out_txt text,
  geo jsonb, out_geo jsonb, pic boolean not null default false, out_pic boolean not null default false,
  note text not null default '', req_id text, edited_at timestamptz,
  primary key (user_id, date)
);
create index if not exists absen_att_date on public.absen_att(date);
create index if not exists absen_att_user_s on public.absen_att(user_id, s);
create table if not exists public.absen_pics (
  user_id uuid not null references auth.users on delete cascade,
  date date not null, kind text not null check (kind in ('in','out')),
  data text not null check (length(data) < 200000),
  created_at timestamptz not null default now(),
  primary key (user_id, date, kind)
);
create table if not exists public.absen_req (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  type text not null check (type in ('C','I','S')),
  d_from date not null, d_to date not null,
  note text not null default '' check (length(note) <= 300),
  status text not null default 'wait' check (status in ('wait','ok','no','x')),
  hnote text not null default '',
  created_at timestamptz not null default now(), decided_at timestamptz
);
create index if not exists absen_req_user on public.absen_req(user_id);
create table if not exists public.absen_wst (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  date date not null default ((now() at time zone 'Asia/Jakarta')::date),
  name text not null check (length(name) <= 80),
  qty numeric not null default 0, unit text not null default '', reason text not null default '',
  note text not null default '' check (length(note) <= 300),
  created_at timestamptz not null default now()
);
create index if not exists absen_wst_date on public.absen_wst(date);
create table if not exists public.absen_order (
  date date primary key, items jsonb not null default '[]'::jsonb, updated_at timestamptz not null default now()
);
create table if not exists public.absen_sched (
  date date not null, user_id uuid not null references auth.users on delete cascade, shift text not null,
  primary key (date, user_id)
);

create or replace function public.absen_is_staff() returns boolean language sql stable security definer set search_path to 'public' as $$
  select coalesce(public.my_role() in ('kasir','dapur','barista'), false)
     and coalesce((select active from public.absen_hr where user_id = auth.uid()), true)
$$;

-- Keamanan (RLS)
alter table public.absen_cfg enable row level security;
alter table public.absen_hr enable row level security;
alter table public.absen_att enable row level security;
alter table public.absen_pics enable row level security;
alter table public.absen_req enable row level security;
alter table public.absen_wst enable row level security;
alter table public.absen_order enable row level security;
alter table public.absen_sched enable row level security;

create policy "absen cfg baca" on public.absen_cfg for select to authenticated using (public.is_admin() or public.absen_is_staff());
create policy "absen cfg admin" on public.absen_cfg for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "absen hr baca" on public.absen_hr for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy "absen hr admin" on public.absen_hr for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "absen att baca" on public.absen_att for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy "absen att admin" on public.absen_att for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "absen pics baca" on public.absen_pics for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy "absen pics admin" on public.absen_pics for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "absen req baca" on public.absen_req for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy "absen req ajukan" on public.absen_req for insert to authenticated
  with check (user_id = auth.uid() and public.absen_is_staff() and status = 'wait' and hnote = '' and decided_at is null and d_to >= d_from and d_to - d_from < 60);
create policy "absen req batal" on public.absen_req for update to authenticated
  using (user_id = auth.uid() and status = 'wait') with check (user_id = auth.uid() and status = 'x');
create policy "absen req admin" on public.absen_req for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "absen wst baca" on public.absen_wst for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy "absen wst catat" on public.absen_wst for insert to authenticated
  with check (user_id = auth.uid() and public.absen_is_staff() and date = public.absen_today());
create policy "absen wst hapus" on public.absen_wst for delete to authenticated using (user_id = auth.uid() or public.is_admin());
create policy "absen wst admin" on public.absen_wst for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "absen order admin" on public.absen_order for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "absen sched baca" on public.absen_sched for select to authenticated using (public.is_admin() or public.absen_is_staff());
create policy "absen sched admin" on public.absen_sched for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Absen masuk/pulang: jam & lokasi diperiksa di server
create or replace function public.absen_punch(p_kind text, p_lat double precision default null, p_lng double precision default null, p_acc double precision default null, p_pic text default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare
  uid uuid := auth.uid(); d date := public.absen_today(); c jsonb; dist double precision; g jsonb; r public.absen_att; lat0 double precision; lng0 double precision;
begin
  if uid is null or not public.absen_is_staff() then raise exception 'Akun ini belum terdaftar sebagai staf aktif'; end if;
  select data into c from public.absen_cfg where id = 1;
  if c is not null and jsonb_typeof(c->'loc') = 'object' then lat0 := (c->'loc'->>'lat')::float8; lng0 := (c->'loc'->>'lng')::float8; end if;
  if p_lat is not null and p_lng is not null then
    if lat0 is not null then
      dist := 2 * 6371000 * asin(sqrt(power(sin(radians(p_lat - lat0) / 2), 2) + cos(radians(lat0)) * cos(radians(p_lat)) * power(sin(radians(p_lng - lng0) / 2), 2)));
      g := jsonb_build_object('lat', p_lat, 'lng', p_lng, 'acc', round(coalesce(p_acc, 0)), 'dist', round(dist));
    else
      g := jsonb_build_object('lat', p_lat, 'lng', p_lng, 'acc', round(coalesce(p_acc, 0)));
    end if;
  end if;
  if coalesce((c->>'geoOn')::boolean, false) and lat0 is not null then
    if dist is null then raise exception 'Lokasi wajib diaktifkan untuk absen'; end if;
    if dist - least(coalesce(p_acc, 0), 60) > coalesce((c->>'rad')::float8, 100) then
      raise exception 'Kamu sekitar % m dari kedai. Absen hanya bisa di kedai.', round(dist);
    end if;
  end if;
  if coalesce((c->>'picOn')::boolean, false) and coalesce(p_pic, '') = '' then raise exception 'Selfie wajib untuk absen'; end if;
  if p_pic is not null and (length(p_pic) > 150000 or p_pic not like 'data:image/jpeg;base64,%') then raise exception 'Foto tidak valid'; end if;
  select * into r from public.absen_att where user_id = uid and date = d;
  if p_kind = 'in' then
    if found then raise exception 'Kamu sudah tercatat hari ini'; end if;
    insert into public.absen_att(user_id, date, s, ts, geo, pic) values (uid, d, 'H', now(), g, p_pic is not null);
  elsif p_kind = 'out' then
    if not found or r.s <> 'H' or (r.ts is null and r.in_txt is null) then raise exception 'Belum absen masuk hari ini'; end if;
    if r.out_ts is not null or r.out_txt is not null then raise exception 'Kamu sudah absen pulang'; end if;
    update public.absen_att set out_ts = now(), out_geo = g, out_pic = p_pic is not null where user_id = uid and date = d;
  else
    raise exception 'Jenis absen tidak dikenal';
  end if;
  if p_pic is not null then
    insert into public.absen_pics(user_id, date, kind, data) values (uid, d, p_kind, p_pic)
    on conflict (user_id, date, kind) do update set data = excluded.data, created_at = now();
  end if;
  return jsonb_build_object('ok', true, 'at', now(), 'dist', round(dist));
end $$;

-- Head bar menyetujui/menolak pengajuan
create or replace function public.absen_decide(p_id text, p_status text, p_hnote text default '')
returns boolean language plpgsql security definer set search_path to 'public' as $$
declare r public.absen_req; offd int[];
begin
  if not public.is_admin() then raise exception 'Khusus head bar'; end if;
  if p_status not in ('ok','no') then raise exception 'Status tidak dikenal'; end if;
  select * into r from public.absen_req where id = p_id for update;
  if not found then raise exception 'Pengajuan tidak ditemukan'; end if;
  if r.status <> 'wait' then raise exception 'Pengajuan sudah diputuskan'; end if;
  update public.absen_req set status = p_status, hnote = coalesce(p_hnote, ''), decided_at = now() where id = p_id;
  if p_status = 'ok' then
    select coalesce(array_agg(x::int), '{}') into offd from public.absen_cfg, jsonb_array_elements_text(coalesce(data->'off', '[]'::jsonb)) x where id = 1;
    insert into public.absen_att(user_id, date, s, note, req_id)
      select r.user_id, g::date, r.type, r.note, r.id from generate_series(r.d_from, r.d_to, interval '1 day') g
      where not (extract(dow from g)::int = any(coalesce(offd, '{}')))
    on conflict (user_id, date) do update set s = excluded.s, note = excluded.note, req_id = excluded.req_id,
      ts = null, out_ts = null, in_txt = null, out_txt = null;
  end if;
  return true;
end $$;

-- Staf mengganti nama tampilannya sendiri
create or replace function public.absen_set_name(p_name text)
returns boolean language sql security definer set search_path to 'public' as $$
  update public.staff set name = left(trim(p_name), 60) where user_id = auth.uid() and trim(p_name) <> '' returning true
$$;

revoke execute on function public.absen_punch(text, double precision, double precision, double precision, text) from public, anon;
revoke execute on function public.absen_decide(text, text, text) from public, anon;
revoke execute on function public.absen_set_name(text) from public, anon;
grant execute on function public.absen_punch(text, double precision, double precision, double precision, text) to authenticated;
grant execute on function public.absen_decide(text, text, text) to authenticated;
grant execute on function public.absen_set_name(text) to authenticated;

-- Realtime untuk dashboard
alter publication supabase_realtime add table public.absen_att, public.absen_req, public.absen_wst, public.absen_sched, public.absen_cfg, public.absen_hr, public.absen_order;

-- Izin dasar (RLS di atas yang membatasi baris)
grant select, insert, update, delete on public.absen_cfg, public.absen_hr, public.absen_att, public.absen_pics, public.absen_req, public.absen_wst, public.absen_order, public.absen_sched to authenticated;
revoke all on public.absen_cfg, public.absen_hr, public.absen_att, public.absen_pics, public.absen_req, public.absen_wst, public.absen_order, public.absen_sched from anon;

-- Pengetatan
alter function public.absen_today() set search_path to 'public';
revoke execute on function public.absen_is_staff() from public, anon;
grant execute on function public.absen_is_staff() to authenticated;

-- =====================================================================
--  Belanja harian via WhatsApp & lembur (lihat juga supabase/functions/tepi-absen)
--  Tabel: absen_wa (nomor WA staf), absen_shop (kiriman list belanja), absen_ot (lembur)
--  Penjadwal: pg_cron "tepi-absen-tick" tiap 5 menit memanggil fungsi tepi-absen,
--  fungsi yang memutuskan kapan mengirim pengingat (absen_cfg.remindAt, default 20:00 WIB).
-- =====================================================================
grant select, insert, update, delete on public.absen_cfg, public.absen_hr, public.absen_att, public.absen_pics, public.absen_req, public.absen_wst, public.absen_order, public.absen_sched, public.absen_wa, public.absen_shop, public.absen_ot to service_role;
-- Lembur hanya per jam penuh
alter table public.absen_ot drop constraint if exists absen_ot_minutes_check;
alter table public.absen_ot add constraint absen_ot_minutes_check check (minutes between 60 and 720 and minutes % 60 = 0);

-- Pendaftaran barista lewat WhatsApp OTP (akun nomor HP), nomor otomatis jadi nomor WA pengingat
-- fungsi public.absen_staff_request(p_name text) — lihat migrasi absen_staff_request_wa

-- absen_kunci_nama_wa: barista tidak bisa ubah nama/WA sendiri; head bar via absen_admin_set_name
drop policy if exists "absen wa ubah" on public.absen_wa;
revoke execute on function public.absen_set_name(text) from public, anon, authenticated;
-- + absen_admin_set_name(p_user uuid, p_name text) (khusus is_admin)
-- + absen_staff_request: on conflict (user_id) do nothing (nama tidak tertimpa)

-- absen_piket: centang piket harian (penugasan mingguan disimpan di absen_cfg.data.piket)
-- create table absen_piket(date, task in ('so','freezer','chiller','storage'), user_id, done_at, pk(date,task)) + RLS:
-- baca: admin/staf · isi: staf sendiri, hari ini/kemarin (WIB) · batal: milik sendiri hari ini · admin: semua

-- absen_stock_opname: absen_so(id, date, user_id, kind w/m, items jsonb {nama: qty}, note, created_at)
-- RLS: baca admin/milik sendiri · isi staf sendiri hanya tanggal hari ini (WIB) · admin semua. Katalog barang di absen/so-data.js
-- absen_so_khusus_piket: insert absen_so hanya untuk barista yang dapat piket Stock Opname hari ini (absen_cfg.data.piket.so[dow WIB])

-- absen_invite_nama: absen_invite(key=nama dinormalisasi, name, title, claimed_by) khusus admin.
-- absen_staff_request: nama cocok (huruf besar/kecil & spasi bebas) & belum diklaim → staff role barista langsung aktif.
-- Isi awal: Dandi Reynaldi (Senior Barista), Arival Gunawan & Nabil Kherilysca Permana (Junior Barista), Randi (Head Bar)
-- absen_hr_cuti_terpakai: absen_hr.used0 = cuti terpakai sebelum aplikasi (0-365 hari)
-- absen_jadwal_nama_terdaftar: absen_sched_inv(date, inv_key, shift) khusus admin; saat nama diklaim lewat
-- absen_staff_request, jadwal dipindah ke absen_sched dan piket "inv:<nama>" di absen_cfg diganti user id.
-- absen_team_names: absen_team() → nama & jabatan rekan tim untuk staf (tanpa email/nomor)
-- absen_so_piket_mingguan: absen_piket_so_hari_ini() membaca piketW[senin minggu ini].so[dow] dulu, lalu piket tetap;
-- policy "absen so isi" memakai fungsi itu.
-- absen_gaji: absen_pay(ym, user_id, base, bonus, cut, note) admin semua, staf baca milik sendiri.
-- absen_qr (aktif): absen_qr_get(p_rotate) + absen_punch(..., p_qr) cek kode QR di tepi_private.absen.qr bila cfg.qrOn.
-- absen_qr_fix_random: kode QR dibuat dengan gen_random_uuid() (pgcrypto ada di schema extensions)

-- ===== 2026-12-05: tukar shift, kalibrasi espresso, setoran kas, tanggal lahir =====
-- (migrasi absen_tukar_kalibrasi_kas_ultah) tabel absen_swap + RPC absen_swap_answer/absen_swap_decide,
-- absen_cal, absen_kas + bucket privat storage "absen-kas" (folder per user), kolom absen_hr.birth.
-- absen_pay_extra: kolom extra jsonb (uang makan, back up, kasbon, gaji harian, salinan slip terbit "snap").

-- ===== 2026-12-07: squad drink =====
-- (migrasi absen_squad_drink) tabel absen_sd: jatah minuman gratis barista (default 1/hari, cfg.sdQuota),
-- kelebihan bisa dipotong dari gaji (cfg.sdPrice per gelas). Minuman dipilih dari Item List waste per kategori.
create table if not exists public.absen_sd (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  by_uid uuid not null default auth.uid() references auth.users(id) on delete cascade,
  date date not null,
  name text not null check (char_length(name) between 1 and 60),
  qty integer not null default 1 check (qty between 1 and 10),
  created_at timestamptz not null default now()
);
create index if not exists absen_sd_date_idx on public.absen_sd(date);
create index if not exists absen_sd_user_idx on public.absen_sd(user_id, date);
create or replace function public.absen_sd_ok(p uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select exists(select 1 from public.staff s where s.user_id = p and s.role in ('kasir','dapur','barista'))
     and coalesce((select active from public.absen_hr where user_id = p), true)
$$;
revoke all on function public.absen_sd_ok(uuid) from public;
grant execute on function public.absen_sd_ok(uuid) to authenticated;
alter table public.absen_sd enable row level security;
create policy "absen sd admin" on public.absen_sd for all to authenticated using (is_admin()) with check (is_admin());
create policy "absen sd baca" on public.absen_sd for select to authenticated
  using (is_admin() or (absen_is_staff() and (date = absen_today() or user_id = auth.uid() or by_uid = auth.uid())));
create policy "absen sd catat" on public.absen_sd for insert to authenticated
  with check (by_uid = auth.uid() and absen_is_staff() and date = absen_today() and absen_sd_ok(user_id));
create policy "absen sd hapus" on public.absen_sd for delete to authenticated
  using (is_admin() or (by_uid = auth.uid() and date = absen_today()));
grant select, insert, delete on public.absen_sd to authenticated;
alter publication supabase_realtime add table public.absen_sd;

-- ===== 2026-12-07: squad drink → waste =====
-- (migrasi absen_sd_ke_waste) setiap squad drink otomatis disalin ke absen_wst (id 'sd_' + id,
-- alasan "Squad Drinks", 1 pcs) supaya ikut sheet "Waste - Bar", laporan waste & laporan mingguan.
create or replace function public.absen_sd_to_wst() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.absen_wst (id, user_id, date, name, qty, unit, reason, note, created_at)
    values ('sd_' || new.id, new.user_id, new.date, new.name, new.qty, 'pcs', 'Squad Drinks', 'Squad drink (otomatis)', new.created_at)
    on conflict (id) do nothing;
    return new;
  elsif tg_op = 'DELETE' then
    delete from public.absen_wst where id = 'sd_' || old.id;
    return old;
  end if;
  return null;
end $$;
revoke all on function public.absen_sd_to_wst() from public;
drop trigger if exists absen_sd_to_wst on public.absen_sd;
create trigger absen_sd_to_wst after insert or delete on public.absen_sd
  for each row execute function public.absen_sd_to_wst();

-- absen_punch_tolak_libur (7 Des 2026): barista yang dijadwalkan libur tidak bisa absen masuk
CREATE OR REPLACE FUNCTION public.absen_punch(p_kind text, p_lat double precision DEFAULT NULL::double precision, p_lng double precision DEFAULT NULL::double precision, p_acc double precision DEFAULT NULL::double precision, p_pic text DEFAULT NULL::text, p_qr text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid(); d date := public.absen_today(); c jsonb; dist double precision; g jsonb; r public.absen_att; lat0 double precision; lng0 double precision; qr text;
begin
  if uid is null or not public.absen_is_staff() then raise exception 'Akun ini belum terdaftar sebagai staf aktif'; end if;
  -- barista yang dijadwalkan libur hari ini tidak bisa absen masuk
  if p_kind = 'in' and exists (select 1 from public.absen_sched where user_id = uid and date = d and shift = 'off') then
    raise exception 'Hari ini kamu libur, jadi tidak bisa absen. Kalau ternyata masuk, minta head bar ubah jadwalmu dulu.';
  end if;
  select data into c from public.absen_cfg where id = 1;
  if coalesce((c->>'qrOn')::boolean, false) then
    select value->>'qr' into qr from public.tepi_private where key = 'absen';
    if qr is null or coalesce(p_qr, '') <> qr then raise exception 'Kode QR kedai tidak cocok. Scan QR yang ada di bar.'; end if;
  end if;
  if c is not null and jsonb_typeof(c->'loc') = 'object' then lat0 := (c->'loc'->>'lat')::float8; lng0 := (c->'loc'->>'lng')::float8; end if;
  if p_lat is not null and p_lng is not null then
    if lat0 is not null then
      dist := 2 * 6371000 * asin(sqrt(power(sin(radians(p_lat - lat0) / 2), 2) + cos(radians(lat0)) * cos(radians(p_lat)) * power(sin(radians(p_lng - lng0) / 2), 2)));
      g := jsonb_build_object('lat', p_lat, 'lng', p_lng, 'acc', round(coalesce(p_acc, 0)), 'dist', round(dist));
    else
      g := jsonb_build_object('lat', p_lat, 'lng', p_lng, 'acc', round(coalesce(p_acc, 0)));
    end if;
  end if;
  if coalesce((c->>'geoOn')::boolean, false) and lat0 is not null then
    if dist is null then raise exception 'Lokasi wajib diaktifkan untuk absen'; end if;
    if dist - least(coalesce(p_acc, 0), 60) > coalesce((c->>'rad')::float8, 100) then
      raise exception 'Kamu sekitar % m dari kedai. Absen hanya bisa di kedai.', round(dist);
    end if;
  end if;
  if coalesce((c->>'picOn')::boolean, false) and coalesce(p_pic, '') = '' then raise exception 'Selfie wajib untuk absen'; end if;
  if p_pic is not null and (length(p_pic) > 150000 or p_pic not like 'data:image/jpeg;base64,%') then raise exception 'Foto tidak valid'; end if;
  select * into r from public.absen_att where user_id = uid and date = d;
  if p_kind = 'in' then
    if found then raise exception 'Kamu sudah tercatat hari ini'; end if;
    insert into public.absen_att(user_id, date, s, ts, geo, pic) values (uid, d, 'H', now(), g, p_pic is not null);
  elsif p_kind = 'out' then
    if not found or r.s <> 'H' or (r.ts is null and r.in_txt is null) then raise exception 'Belum absen masuk hari ini'; end if;
    if r.out_ts is not null or r.out_txt is not null then raise exception 'Kamu sudah absen pulang'; end if;
    update public.absen_att set out_ts = now(), out_geo = g, out_pic = p_pic is not null where user_id = uid and date = d;
  else
    raise exception 'Jenis absen tidak dikenal';
  end if;
  if p_pic is not null then
    insert into public.absen_pics(user_id, date, kind, data) values (uid, d, p_kind, p_pic)
    on conflict (user_id, date, kind) do update set data = excluded.data, created_at = now();
  end if;
  return jsonb_build_object('ok', true, 'at', now(), 'dist', round(dist));
end $function$;

-- perf_index_fk_dan_rls_initplan (7 Des 2026): indeks foreign key + fungsi di aturan akses dihitung sekali per query
create index if not exists absen_cal_user_id_idx on public.absen_cal(user_id);
create index if not exists absen_invite_claimed_by_idx on public.absen_invite(claimed_by);
create index if not exists absen_kas_user_id_idx on public.absen_kas(user_id);
create index if not exists absen_pay_user_id_idx on public.absen_pay(user_id);
create index if not exists absen_piket_user_id_idx on public.absen_piket(user_id);
create index if not exists absen_sched_user_id_idx on public.absen_sched(user_id);
create index if not exists absen_sched_inv_inv_key_idx on public.absen_sched_inv(inv_key);
create index if not exists absen_sd_by_uid_idx on public.absen_sd(by_uid);
create index if not exists absen_shop_user_id_idx on public.absen_shop(user_id);
create index if not exists absen_so_user_id_idx on public.absen_so(user_id);
create index if not exists absen_swap_from_uid_idx on public.absen_swap(from_uid);
create index if not exists absen_swap_to_uid_idx on public.absen_swap(to_uid);
create index if not exists absen_wst_user_id_idx on public.absen_wst(user_id);
do $$
declare p record; q text; c text;
  fx text := '(\mauth\.uid\(\)|\mis_admin\(\)|\mabsen_is_staff\(\)|\mmy_role\(\)|\mabsen_today\(\)|\mabsen_piket_so_hari_ini\(\)|\mabsen_ot_rate\(\))';
begin
  for p in select tablename, policyname, qual, with_check from pg_policies
           where schemaname = 'public' and (coalesce(qual,'') || coalesce(with_check,'')) ~ fx
             and (coalesce(qual,'') || coalesce(with_check,'')) !~ 'SELECT auth\.uid\(\)' loop
    q := case when p.qual is null then null else regexp_replace(p.qual, fx, '(select \1)', 'g') end;
    c := case when p.with_check is null then null else regexp_replace(p.with_check, fx, '(select \1)', 'g') end;
    if q is not null and c is not null then execute format('alter policy %I on public.%I using (%s) with check (%s)', p.policyname, p.tablename, q, c);
    elsif q is not null then execute format('alter policy %I on public.%I using (%s)', p.policyname, p.tablename, q);
    elsif c is not null then execute format('alter policy %I on public.%I with check (%s)', p.policyname, p.tablename, c);
    end if;
  end loop;
end $$;

-- ===== 2026-12-17: stok es krim =====
-- (migrasi absen_stok_es_krim) buku catatan stok per rasa (gram): 'in' barang datang, 'adj' hasil hitung fisik
-- (selisih terhadap sistem), 'out' otomatis dari waste "Ice Cream ..." (pcs = 1 bucket 3100 gr, gr = gram).
-- Stok = jumlah semua catatan per rasa. Staf baca semua, catat sendiri (hari ini), head bar penuh.
create table if not exists public.absen_ice (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  date date not null,
  flavor text not null check (char_length(flavor) between 1 and 80),
  kind text not null check (kind in ('in','adj','out')),
  g numeric not null,
  note text not null default '' check (char_length(note) <= 200),
  created_at timestamptz not null default now()
);
create index if not exists absen_ice_flavor_idx on public.absen_ice(flavor, date);
create index if not exists absen_ice_user_idx on public.absen_ice(user_id);
alter table public.absen_ice enable row level security;
create policy "absen ice admin" on public.absen_ice for all to authenticated using ((select is_admin())) with check ((select is_admin()));
create policy "absen ice baca" on public.absen_ice for select to authenticated using ((select absen_is_staff()));
create policy "absen ice catat" on public.absen_ice for insert to authenticated
  with check (user_id = (select auth.uid()) and (select absen_is_staff()) and kind in ('in','adj') and date = (select absen_today()) and flavor like 'Ice Cream %');
create policy "absen ice hapus" on public.absen_ice for delete to authenticated
  using (user_id = (select auth.uid()) and kind in ('in','adj') and date = (select absen_today()));
grant select, insert, delete on public.absen_ice to authenticated;
alter publication supabase_realtime add table public.absen_ice;
create or replace function public.absen_wst_to_ice() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare gg numeric;
begin
  if tg_op = 'INSERT' then
    if new.name like 'Ice Cream %' and lower(new.unit) in ('pcs','gr') and new.qty > 0 then
      gg := case when lower(new.unit) = 'pcs' then new.qty * 3100 else new.qty end;
      insert into public.absen_ice (id, user_id, date, flavor, kind, g, note, created_at)
      values ('w_' || new.id, new.user_id, new.date, new.name, 'out', -gg, left('Waste: ' || coalesce(new.reason,''), 200), new.created_at)
      on conflict (id) do nothing;
    end if;
    return new;
  elsif tg_op = 'DELETE' then
    delete from public.absen_ice where id = 'w_' || old.id;
    return old;
  end if;
  return null;
end $$;
revoke all on function public.absen_wst_to_ice() from public;
drop trigger if exists absen_wst_to_ice on public.absen_wst;
create trigger absen_wst_to_ice after insert or delete on public.absen_wst
  for each row execute function public.absen_wst_to_ice();

-- (migrasi absen_ice_keluar_freezer, 17 Des 2026) barang datang & hitung fisik hanya head bar (policy admin);
-- barista hanya boleh mencatat kind 'take' (es krim keluar dari freezer, g negatif, hari ini) dan menghapus miliknya hari itu.
alter table public.absen_ice drop constraint if exists absen_ice_kind_check;
alter table public.absen_ice add constraint absen_ice_kind_check check (kind in ('in','adj','out','take'));
drop policy if exists "absen ice catat" on public.absen_ice;
create policy "absen ice catat" on public.absen_ice for insert to authenticated
  with check (user_id = (select auth.uid()) and (select absen_is_staff()) and kind = 'take' and g < 0 and date = (select absen_today()) and flavor like 'Ice Cream %');
drop policy if exists "absen ice hapus" on public.absen_ice;
create policy "absen ice hapus" on public.absen_ice for delete to authenticated
  using (user_id = (select auth.uid()) and kind = 'take' and date = (select absen_today()));

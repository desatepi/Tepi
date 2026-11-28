/* ==== Tepi · pengaturan koneksi ====
   Isi 2 baris di bawah dari Supabase:
   Project Settings → API (atau Data API) → Project URL & anon public key.
   Kunci "anon" memang aman ditaruh di sini (bukan service_role!). */
window.TEPI_CONFIG = {
  SUPABASE_URL: "ISI_PROJECT_URL",        // contoh: https://abcdxyz.supabase.co
  SUPABASE_ANON_KEY: "ISI_ANON_KEY"       // diawali eyJ... atau sb_publishable_...
};

// Hari libur nasional & cuti bersama (SKB 3 Menteri). Sumber: setneg.go.id
// L = libur nasional, C = cuti bersama
export const LIBUR = {
  // 2026
  "2026-01-01": ["L", "Tahun Baru Masehi"], "2026-01-16": ["L", "Isra Mikraj"], "2026-02-16": ["C", "Cuti bersama Imlek"], "2026-02-17": ["L", "Tahun Baru Imlek"],
  "2026-03-18": ["C", "Cuti bersama Nyepi"], "2026-03-19": ["L", "Hari Raya Nyepi"], "2026-03-20": ["C", "Cuti bersama Idulfitri"], "2026-03-21": ["L", "Idulfitri"], "2026-03-22": ["L", "Idulfitri"],
  "2026-03-23": ["C", "Cuti bersama Idulfitri"], "2026-03-24": ["C", "Cuti bersama Idulfitri"], "2026-04-03": ["L", "Wafat Yesus Kristus"], "2026-04-05": ["L", "Paskah"], "2026-05-01": ["L", "Hari Buruh"],
  "2026-05-14": ["L", "Kenaikan Yesus Kristus"], "2026-05-15": ["C", "Cuti bersama Kenaikan"], "2026-05-27": ["L", "Iduladha"], "2026-05-28": ["C", "Cuti bersama Iduladha"], "2026-05-31": ["L", "Hari Raya Waisak"],
  "2026-06-01": ["L", "Hari Lahir Pancasila"], "2026-06-16": ["L", "Tahun Baru Islam"], "2026-08-17": ["L", "Hari Kemerdekaan"], "2026-08-25": ["L", "Maulid Nabi"], "2026-12-24": ["C", "Cuti bersama Natal"], "2026-12-25": ["L", "Hari Natal"],
  // 2027
  "2027-01-01": ["L", "Tahun Baru Masehi"], "2027-01-05": ["L", "Isra Mikraj"], "2027-02-05": ["C", "Cuti bersama Imlek"], "2027-02-06": ["L", "Tahun Baru Imlek"], "2027-03-08": ["L", "Hari Raya Nyepi"],
  "2027-03-09": ["C", "Cuti bersama Idulfitri"], "2027-03-10": ["L", "Idulfitri"], "2027-03-11": ["L", "Idulfitri"], "2027-03-12": ["C", "Cuti bersama Idulfitri"], "2027-03-15": ["C", "Cuti bersama Idulfitri"],
  "2027-03-25": ["C", "Cuti bersama Wafat Yesus"], "2027-03-26": ["L", "Wafat Yesus Kristus"], "2027-03-28": ["L", "Paskah"], "2027-05-01": ["L", "Hari Buruh"], "2027-05-06": ["L", "Kenaikan Yesus Kristus"],
  "2027-05-17": ["L", "Iduladha"], "2027-05-18": ["C", "Cuti bersama Iduladha"], "2027-05-19": ["C", "Cuti bersama Waisak"], "2027-05-20": ["L", "Hari Raya Waisak"], "2027-06-01": ["L", "Hari Lahir Pancasila"],
  "2027-06-06": ["L", "Tahun Baru Islam"], "2027-08-15": ["L", "Maulid Nabi"], "2027-08-17": ["L", "Hari Kemerdekaan"], "2027-12-24": ["C", "Cuti bersama Natal"], "2027-12-25": ["L", "Hari Natal"], "2027-12-26": ["L", "Isra Mikraj"]
};
export const liburOf = (d) => LIBUR[d] || null;

// Kode Google Apps Script untuk spreadsheet "Recap Absen - Bar".
// Ditempel di spreadsheet (Ekstensi → Apps Script), lalu jalankan pasangOtomatis() sekali.
// Membuat/memperbarui sheet per periode (tgl 25 – 24) dengan format sama seperti rekap manual.
export function gasCode(url, key) {
  return `// ===== Tepi Absen → Spreadsheet (otomatis tiap jam) =====
// 1) Simpan (ikon disket)  2) Pilih fungsi "pasangOtomatis" lalu klik Jalankan, izinkan aksesnya.
var TEPI_URL = ${JSON.stringify(url)};
var TEPI_KEY = ${JSON.stringify(key)};

function pasangOtomatis() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === "syncAbsen") ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger("syncAbsen").timeBased().everyHours(1).create();
  syncAbsen();
}

// periode berjalan; 3 hari pertama periode baru, periode sebelumnya ikut diperbarui
function syncAbsen() {
  var now = new Date(), tz = "Asia/Jakarta";
  var y = +Utilities.formatDate(now, tz, "yyyy"), m = +Utilities.formatDate(now, tz, "M"), d = +Utilities.formatDate(now, tz, "d");
  var cur = d >= 25 ? [y, m] : (m === 1 ? [y - 1, 12] : [y, m - 1]);
  var list = [cur];
  if (d >= 25 && d <= 27) list.push(cur[1] === 1 ? [cur[0] - 1, 12] : [cur[0], cur[1] - 1]);
  list.forEach(function (p) { syncPeriode(p[0] + "-" + ("0" + p[1]).slice(-2)); });
}

// isi periode tertentu secara manual, mis. syncPeriode("2026-11") untuk 25 Nov – 24 Des
function syncPeriode(ym) {
  var res = UrlFetchApp.fetch(TEPI_URL + "?key=" + encodeURIComponent(TEPI_KEY) + "&period=" + ym, { muteHttpExceptions: true });
  var data = JSON.parse(res.getContentText());
  if (!data.ok) throw new Error("Tepi Absen: " + (data.error || res.getResponseCode()));
  if (!data.people.length) return;
  tulisSheet(data);
}

function huruf(n) { var s = ""; while (n > 0) { var k = (n - 1) % 26; s = String.fromCharCode(65 + k) + s; n = Math.floor((n - 1) / 26); } return s; }

function tulisSheet(data) {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName(data.title);
  var props = PropertiesService.getDocumentProperties();
  var sig = data.people.map(function (p) { return p.name; }).join("|") + "#" + data.people[0].days.length;
  if (!sh) sh = ss.insertSheet(data.title, ss.getSheets().length);
  if (props.getProperty("L:" + data.title) !== sig) { tata(sh, data); props.setProperty("L:" + data.title, sig); props.deleteProperty("W:" + data.title); }
  // isi data; sel yang sudah diubah manual (beda dari yang terakhir ditulis) tidak ditimpa
  var last = {}; try { last = JSON.parse(props.getProperty("W:" + data.title) || "{}"); } catch (e) {}
  var nd = data.people[0].days.length, now = {};
  data.people.forEach(function (p, i) {
    var c = 1 + i * 7;
    [[1, "text"], [3, "t15"], [4, "t30"], [5, "ot"]].forEach(function (f) {
      var rg = sh.getRange(5, c + f[0], nd, 1), cur = rg.getValues(), out = [];
      p.days.forEach(function (x, k) {
        var v = x[f[1]] || "", id = huruf(c + f[0]) + (5 + k), old = cur[k][0];
        var manual = last[id] !== undefined && String(old) !== String(last[id]);
        if (manual) { out.push([old]); now[id] = last[id]; }
        else { out.push([v]); now[id] = v; }
      });
      rg.setValues(out);
    });
  });
  props.setProperty("W:" + data.title, JSON.stringify(now));
}

function judul(rg, txt) {
  rg.merge().setValue(txt).setBackground("#0b5394").setFontColor("#ffffff").setFontWeight("bold").setBorder(true, true, true, true, true, true);
}

function tata(sh, data) {
  var n = data.people.length, nd = data.people[0].days.length, cols = n * 7, r = data.rates;
  sh.clear(); sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).breakApart();
  if (sh.getMaxColumns() < cols) sh.insertColumnsAfter(sh.getMaxColumns(), cols - sh.getMaxColumns());
  sh.getRange(1, 1, 50, cols).setFontFamily("Proxima Nova").setFontSize(11).setHorizontalAlignment("center").setVerticalAlignment("middle");
  sh.setRowHeight(4, 21);
  data.people.forEach(function (p, i) {
    var c = 1 + i * 7, B = huruf(c + 1), C = huruf(c + 2), D = huruf(c + 3), E = huruf(c + 4), F = huruf(c + 5);
    sh.setColumnWidth(c, 77); sh.setColumnWidth(c + 1, 158); sh.setColumnWidth(c + 6, 26);
    for (var k = 2; k <= 5; k++) sh.setColumnWidth(c + k, 104);
    sh.getRange(1, c + 3, 1, 3).setValues([[r.t15, r.t30, r.ot]]).setFontColor("#ffffff").setFontWeight("bold");
    judul(sh.getRange(3, c, 2, 1), "Tgl"); judul(sh.getRange(3, c + 1, 2, 1), p.name); judul(sh.getRange(3, c + 2, 2, 1), "Total absen");
    sh.getRange(3, c + 3, 1, 2).merge().setValue("Telat"); sh.getRange(4, c + 3, 1, 2).setValues([["15 m", "30 m"]]);
    sh.getRange(3, c + 3, 2, 2).setBackground("#980000").setFontColor("#ffffff").setFontWeight("bold").setBorder(true, true, true, true, true, true);
    judul(sh.getRange(3, c + 5, 2, 1), "Lembur");
    sh.getRange(5, c, nd, 6).setBorder(true, true, true, true, true, true);
    sh.getRange(5, c + 1, nd, 5).setBackground("#ffffff");
    sh.getRange(5, c, nd, 1).setValues(p.days.map(function (x) { return [x.d]; }));
    sh.getRange(5, c + 2, nd, 1).setFormulas(p.days.map(function (x, k) { return ['=IF(' + B + (5 + k) + '="off","-",IF(' + B + (5 + k) + '="izin","-",1))']; }));
    sh.getRange(3, c + 6, nd + 2, 1).setBackground("#d0cece");
    // ringkasan
    sh.getRange(37, c + 1, 1, 2).merge().setValue(p.name).setFontColor("#ff0000").setFontWeight("bold");
    sh.getRange(37, c + 3, 1, 3).setValues([["15 k ", "30 k", "Lembur"]]).setFontColor("#aeabab").setFontWeight("bold").setFontSize(12);
    sh.getRange(38, c + 1, 2, 2).merge().setValue("Total Telat       =").setFontWeight("bold");
    sh.getRange(38, c + 3, 1, 3).setFormulas([["=SUM(" + D + "5:" + D + "36)", "=SUM(" + E + "5:" + E + "36)", "=SUM(" + F + "5:" + F + "36)"]]);
    sh.getRange(39, c + 3, 1, 3).setFormulas([["=" + D + "38*" + D + "1", "=" + E + "38*" + E + "1", "=" + F + "38*" + F + "1"]]).setBackground("#5b9bd5").setFontWeight("bold");
    sh.getRange(40, c + 1, 1, 2).merge().setValue("Jumlah Shift   =").setFontWeight("bold");
    sh.getRange(40, c + 3, 1, 3).merge().setFormula("=SUM($" + C + "$5:$" + C + "$35)").setBackground("#5b9bd5").setFontWeight("bold");
    sh.getRange(41, c + 1, 1, 2).merge().setValue("Total Lembur  =").setFontWeight("bold");
    sh.getRange(41, c + 3, 1, 3).merge().setFormula("=SUM(" + F + "5:" + F + "35)*10000").setBackground("#5b9bd5").setFontWeight("bold");
    sh.getRange(37, c + 1, 5, 5).setBorder(true, true, true, true, true, true);
    ["Sakit", "Cuti", "Izin", "Off"].forEach(function (s, k) {
      sh.getRange(43 + k, c + 1, 1, 2).merge().setValue(s).setFontWeight("bold");
      sh.getRange(43 + k, c + 3, 1, 2).merge().setFormula('=COUNTIF($' + B + '$5:$' + B + '$36,"' + s + '")');
    });
    sh.getRange(43, c + 1, 4, 4).setBorder(true, true, true, true, true, true);
  });
}
`;
}

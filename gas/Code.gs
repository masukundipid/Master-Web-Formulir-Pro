const NAMA_SHEET = "Form_Responses";
const DRIVE_FOLDER_ID = "REPLACE_WITH_GOOGLE_DRIVE_FOLDER_ID";
const SYNC_SECRET = "REPLACE_WITH_STRONG_SYNC_SECRET";
const WORKER_MANUAL_SYNC_URL = "https://master-web-formulir-pro-worker.example.workers.dev/api/manual-sync";
const KODE_PREFIX = "TO";
const DIGIT_AKHIR_WA = 4;
const DIGIT_ACAK = 4;
const AKTIFKAN_QR_CODE = true;
const EMAIL_SUBJECT = "Konfirmasi Pendaftaran & Tiket QR Code";
const EMAIL_NAMA_PENGIRIM = "Panitia Registrasi";
const EMAIL_INFO_LANJUTAN = "Terima kasih telah mendaftar. Silakan bergabung ke grup informasi peserta melalui tautan berikut: https://chat.whatsapp.com/REPLACE_WITH_GROUP_LINK";
const CUSTOM_COLUMN_KEYS = [];
const MAX_EMAIL_RUNTIME_MS = 270000;

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu("Admin Formulir")
    .addItem("1. Tarik Antrean Baru Sekarang", "tarikAntreanBaruSekarang")
    .addItem("2. Konfirmasi & Generate Kode (Baris Terpilih)", "konfirmasiDanGenerateKodeTerpilih")
    .addItem("3. Kirim Email Konfirmasi + QR (Baris Terpilih)", "kirimEmailKonfirmasiTerpilih")
    .addItem("4. Cek Sisa Kuota Email Harian", "cekSisaKuotaEmailHarian")
    .addToUi();
}

function doPost(e) {
  let payload;
  try {
    const rawBody = e && e.postData && e.postData.contents ? e.postData.contents : "";
    payload = JSON.parse(rawBody);
  } catch (err) {
    return jsonOutput_({
      status: "error",
      message: "Payload JSON tidak valid."
    });
  }

  if (!payload || typeof payload !== "object") {
    return jsonOutput_({
      status: "error",
      message: "Struktur payload tidak valid."
    });
  }

  const incomingSecret = String(payload.sync_secret || "");
  if (!SYNC_SECRET || !timingSafeEqual_(incomingSecret, SYNC_SECRET)) {
    return jsonOutput_({
      status: "error",
      message: "Unauthorized: SYNC_SECRET tidak cocok."
    });
  }

  const records = Array.isArray(payload.records) ? payload.records : [];
  if (records.length === 0) {
    return jsonOutput_({
      status: "ok",
      synced_ids: [],
      failed_items: []
    });
  }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    return jsonOutput_({
      status: "error",
      message: "Script sedang sibuk memproses antrean lain."
    });
  }

  try {
    const sheet = getOrCreateResponseSheet_();
    const folder = DriveApp.getFolderById(DRIVE_FOLDER_ID);
    const syncedIds = [];
    const failedItems = [];

    for (let i = 0; i < records.length; i++) {
      const item = records[i];
      const recordId = item && item.id ? String(item.id).trim() : "";
      if (!recordId) {
        continue;
      }

      try {
        const rawBase64 = String(item.receipt_base64 || "").trim();
        const cleanBase64 = rawBase64.replace(/^data:[^;]+;base64,/i, "");
        if (!cleanBase64) {
          throw new Error("Data gambar bukti bayar kosong.");
        }

        const mimeType = String(item.receipt_mime || "image/jpeg").trim() || "image/jpeg";
        const ext = getExtensionFromMime_(mimeType);
        const origName = String(item.receipt_filename || ("bukti_bayar." + ext)).trim();
        const safeOrigName = origName.replace(/[^A-Za-z0-9._-]/g, "_") || ("bukti_bayar." + ext);
        const driveFileName = recordId + "_" + safeOrigName;

        const decodedBytes = Utilities.base64Decode(cleanBase64);
        const fileBlob = Utilities.newBlob(decodedBytes, mimeType, driveFileName);
        const createdFile = folder.createFile(fileBlob);
        const fileUrl = "https://drive.google.com/file/d/" + createdFile.getId() + "/view";

        const timestampVal = sanitizePlainText_(item.submitted_at || Utilities.formatDate(new Date(), "Asia/Jakarta", "yyyy-MM-dd HH:mm:ss"));
        const fullNameVal = sanitizePlainText_(item.full_name || "");
        const rawWa = String(item.wa_normalized || item.phone || "").trim().replace(/^'+/, "");
        const waPrefixedVal = rawWa ? "'" + rawWa : "";
        const emailVal = sanitizePlainText_(item.email_normalized || item.email || "");
        const packageVal = sanitizePlainText_(item.package_name || item.package_id || "");
        const quantityVal = Number(item.quantity) > 0 ? Number(item.quantity) : 1;
        const totalAmountVal = Number(item.total_amount) || 0;
        const ocrVal = sanitizeOcrSymbol_(item.ocr_status);

        const rowValues = [
          timestampVal,
          fullNameVal,
          waPrefixedVal,
          emailVal,
          packageVal,
          quantityVal,
          totalAmountVal,
          fileUrl,
          ocrVal,
          "",
          "",
          ""
        ];

        if (Array.isArray(CUSTOM_COLUMN_KEYS) && CUSTOM_COLUMN_KEYS.length > 0) {
          const customObj = item.custom_fields && typeof item.custom_fields === "object" ? item.custom_fields : {};
          for (let c = 0; c < CUSTOM_COLUMN_KEYS.length; c++) {
            const cKey = CUSTOM_COLUMN_KEYS[c];
            const cVal = customObj[cKey] !== undefined && customObj[cKey] !== null ? sanitizePlainText_(customObj[cKey]) : "";
            rowValues.push(cVal);
          }
        }

        const targetRow = sheet.getLastRow() + 1;
        const targetRange = sheet.getRange(targetRow, 1, 1, rowValues.length);
        targetRange.setValues([rowValues]);
        sheet.getRange(targetRow, 1).setNumberFormat("@");
        sheet.getRange(targetRow, 3).setNumberFormat("@");
        sheet.getRange(targetRow, 6).setNumberFormat("0");
        sheet.getRange(targetRow, 7).setNumberFormat("#,##0");
        sheet.getRange(targetRow, 9, 1, 4).setNumberFormat("@");
        SpreadsheetApp.flush();

        syncedIds.push(recordId);
      } catch (itemErr) {
        failedItems.push({
          id: recordId,
          error: String(itemErr && itemErr.message ? itemErr.message : itemErr)
        });
      }
    }

    return jsonOutput_({
      status: "ok",
      synced_ids: syncedIds,
      failed_items: failedItems
    });
  } finally {
    lock.releaseLock();
  }
}

function tarikAntreanBaruSekarang() {
  const ui = SpreadsheetApp.getUi();
  if (!WORKER_MANUAL_SYNC_URL || WORKER_MANUAL_SYNC_URL.indexOf("example.workers.dev") !== -1) {
    ui.alert("Konfigurasi Belum Lengkap", "Harap atur WORKER_MANUAL_SYNC_URL pada bagian paling atas Code.gs terlebih dahulu.", ui.ButtonSet.OK);
    return;
  }

  try {
    getOrCreateResponseSheet_();
    const response = UrlFetchApp.fetch(WORKER_MANUAL_SYNC_URL, {
      method: "post",
      contentType: "application/json",
      headers: {
        Authorization: "Bearer " + SYNC_SECRET,
        "X-Sync-Secret": SYNC_SECRET
      },
      payload: JSON.stringify({
        trigger_source: "GOOGLE_SHEETS_MANUAL_MENU",
        sync_secret: SYNC_SECRET
      }),
      muteHttpExceptions: true
    });

    const statusCode = response.getResponseCode();
    const bodyText = response.getContentText();
    let result = {};
    try {
      result = JSON.parse(bodyText);
    } catch (parseErr) {
      result = { message: bodyText };
    }

    if (statusCode >= 200 && statusCode < 300 && result.status === "success") {
      const summary = result.summary || {};
      const processed = Number(summary.processed_count || 0);
      const synced = Number(summary.synced_count || 0);
      const remaining = Number(summary.remaining_pending || 0);
      ui.alert(
        "Sinkronisasi Manual Berhasil",
        "Antrean diproses: " + processed + "\nBerhasil masuk ke Sheets & Drive: " + synced + "\nSisa antrean PENDING di D1: " + remaining,
        ui.ButtonSet.OK
      );
      return;
    }

    ui.alert(
      "Sinkronisasi Gagal (HTTP " + statusCode + ")",
      String(result.message || "Terjadi kesalahan saat menarik antrean dari Cloudflare Worker."),
      ui.ButtonSet.OK
    );
  } catch (err) {
    ui.alert(
      "Gagal Menghubungi Worker",
      String(err && err.message ? err.message : err),
      ui.ButtonSet.OK
    );
  }
}

function konfirmasiDanGenerateKodeTerpilih() {
  const ui = SpreadsheetApp.getUi();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(NAMA_SHEET) || getOrCreateResponseSheet_();
  const selectedRows = getSelectedDataRows_(sheet);

  if (selectedRows.length === 0) {
    ui.alert(
      "Tidak Ada Baris Terpilih",
      "Silakan blok atau sorot satu maupun beberapa baris pendaftar pada sheet \"" + NAMA_SHEET + "\" (mulai baris ke-2) terlebih dahulu.",
      ui.ButtonSet.OK
    );
    return;
  }

  const lastRow = sheet.getLastRow();
  const existingCodes = new Set();
  if (lastRow >= 2) {
    const codeValues = sheet.getRange(2, 10, lastRow - 1, 1).getValues();
    for (let i = 0; i < codeValues.length; i++) {
      const existing = String(codeValues[i][0] || "").trim().toUpperCase();
      if (existing) {
        existingCodes.add(existing);
      }
    }
  }

  let confirmedCount = 0;
  let skippedCount = 0;

  for (let i = 0; i < selectedRows.length; i++) {
    const row = selectedRows[i];
    const rowValues = sheet.getRange(row, 1, 1, 12).getValues()[0];
    const nama = String(rowValues[1] || "").trim();
    const waRaw = String(rowValues[2] || "").replace(/^'+/, "").trim();
    const email = String(rowValues[3] || "").trim();
    const currentCode = String(rowValues[9] || "").trim();
    const currentStatus = String(rowValues[10] || "").trim().toUpperCase();

    if ((!nama && !email && !waRaw) || currentStatus === "TERKONFIRMASI") {
      skippedCount++;
      continue;
    }

    let finalCode = currentCode;
    if (!finalCode) {
      finalCode = generateUniqueRegistrationCode_(waRaw, existingCodes);
    }
    existingCodes.add(finalCode.toUpperCase());

    const codeCell = sheet.getRange(row, 10);
    const statusCell = sheet.getRange(row, 11);
    codeCell.setNumberFormat("@");
    statusCell.setNumberFormat("@");
    codeCell.setValue(finalCode);
    statusCell.setValue("TERKONFIRMASI");
    confirmedCount++;
  }

  SpreadsheetApp.flush();
  ui.alert(
    "Konfirmasi & Generate Kode Selesai",
    "Berhasil dikonfirmasi: " + confirmedCount + " baris\nDilewati (kosong / sudah TERKONFIRMASI): " + skippedCount + " baris",
    ui.ButtonSet.OK
  );
}

function kirimEmailKonfirmasiTerpilih() {
  const ui = SpreadsheetApp.getUi();
  const initialQuota = MailApp.getRemainingDailyQuota();
  if (initialQuota <= 0) {
    ui.alert(
      "Kuota Email Harian Habis",
      "Sisa kuota pengiriman email harian pada akun Gmail ini adalah 0. Silakan lanjutkan pengiriman menggunakan akun Gmail Editor cadangan.",
      ui.ButtonSet.OK
    );
    return;
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(NAMA_SHEET) || getOrCreateResponseSheet_();
  const selectedRows = getSelectedDataRows_(sheet);

  if (selectedRows.length === 0) {
    ui.alert(
      "Tidak Ada Baris Terpilih",
      "Silakan blok atau sorot baris pendaftar yang sudah berstatus TERKONFIRMASI pada sheet \"" + NAMA_SHEET + "\" terlebih dahulu.",
      ui.ButtonSet.OK
    );
    return;
  }

  const startTime = Date.now();
  let sentCount = 0;
  let failedCount = 0;
  let skippedCount = 0;
  let stopReason = "";

  for (let i = 0; i < selectedRows.length; i++) {
    const row = selectedRows[i];
    const rowValues = sheet.getRange(row, 1, 1, 12).getValues()[0];

    const namaLengkap = String(rowValues[1] || "").trim();
    const nomorWa = String(rowValues[2] || "").replace(/^'+/, "").trim();
    const emailTujuan = String(rowValues[3] || "").trim();
    const paketKategori = String(rowValues[4] || "").trim();
    const jumlah = rowValues[5] !== "" && rowValues[5] !== null ? rowValues[5] : 1;
    const nominalBayar = rowValues[6];
    const kodeRegistrasi = String(rowValues[9] || "").trim();
    const statusKonfirmasi = String(rowValues[10] || "").trim().toUpperCase();
    const statusEmail = String(rowValues[11] || "").trim().toUpperCase();

    if (statusKonfirmasi !== "TERKONFIRMASI" || !kodeRegistrasi || statusEmail === "TERKIRIM") {
      skippedCount++;
      continue;
    }

    if (MailApp.getRemainingDailyQuota() <= 0) {
      stopReason = "Kuota harian email Gmail habis di tengah proses.";
      break;
    }

    if (Date.now() - startTime >= MAX_EMAIL_RUNTIME_MS) {
      stopReason = "Eksekusi dijeda otomatis sebelum batas timeout 6 menit Google Apps Script.";
      break;
    }

    const statusEmailCell = sheet.getRange(row, 12);
    statusEmailCell.setNumberFormat("@");

    if (!emailTujuan || emailTujuan.indexOf("@") === -1) {
      statusEmailCell.setValue("GAGAL");
      SpreadsheetApp.flush();
      failedCount++;
      continue;
    }

    try {
      let qrBlob = null;
      let hasQrInline = false;

      if (AKTIFKAN_QR_CODE === true) {
        const qrUrl = "https://quickchart.io/qr?text=" + encodeURIComponent(kodeRegistrasi) + "&size=250&margin=2";
        const qrResponse = UrlFetchApp.fetch(qrUrl, { muteHttpExceptions: true });
        if (qrResponse.getResponseCode() === 200) {
          qrBlob = qrResponse.getBlob().setName("QR-" + kodeRegistrasi + ".png");
          hasQrInline = true;
        }
      }

      const htmlBody = buildConfirmationEmailHtml_({
        namaLengkap: namaLengkap,
        email: emailTujuan,
        nomorWa: nomorWa,
        paketKategori: paketKategori,
        jumlah: jumlah,
        nominalBayar: nominalBayar,
        kodeRegistrasi: kodeRegistrasi,
        hasQrInline: hasQrInline
      });

      const mailPayload = {
        to: emailTujuan,
        subject: EMAIL_SUBJECT,
        htmlBody: htmlBody,
        name: EMAIL_NAMA_PENGIRIM
      };

      if (hasQrInline && qrBlob) {
        mailPayload.inlineImages = {
          qrRegistrasi: qrBlob
        };
      }

      MailApp.sendEmail(mailPayload);
      statusEmailCell.setValue("TERKIRIM");
      SpreadsheetApp.flush();
      sentCount++;
    } catch (sendErr) {
      statusEmailCell.setValue("GAGAL");
      SpreadsheetApp.flush();
      failedCount++;
    }
  }

  const remainingQuotaAfter = MailApp.getRemainingDailyQuota();
  let summaryMessage =
    "Email berhasil terkirim: " + sentCount +
    "\nEmail gagal terkirim: " + failedCount +
    "\nBaris dilewati (belum TERKONFIRMASI / kode kosong / sudah TERKIRIM): " + skippedCount +
    "\nSisa kuota email harian akun ini: " + remainingQuotaAfter;

  if (stopReason) {
    summaryMessage += "\n\nCatatan: " + stopReason + " Baris yang belum terkirim dapat dilanjutkan kembali tanpa risiko pengiriman ganda.";
  }

  ui.alert("Laporan Pengiriman Email Konfirmasi", summaryMessage, ui.ButtonSet.OK);
}

function cekSisaKuotaEmailHarian() {
  const ui = SpreadsheetApp.getUi();
  const remainingQuota = MailApp.getRemainingDailyQuota();
  let activeEmail = "";
  try {
    activeEmail = Session.getActiveUser().getEmail();
  } catch (err) {
    activeEmail = "";
  }

  const accountLine = activeEmail ? "Akun Gmail Aktif: " + activeEmail + "\n" : "";
  ui.alert(
    "Info Kuota Email Harian",
    accountLine + "Sisa kuota pengiriman email hari ini: " + remainingQuota + " email.",
    ui.ButtonSet.OK
  );
}

function getOrCreateResponseSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(NAMA_SHEET);
  const baseHeaders = [
    "Timestamp",
    "Nama Lengkap",
    "Nomor WhatsApp",
    "Email",
    "Paket/Kategori",
    "Jumlah",
    "Nominal Bayar",
    "Bukti Bayar",
    "Cek OCR",
    "Kode Registrasi",
    "Status Konfirmasi",
    "Status Email"
  ];

  const allHeaders = baseHeaders.slice();
  if (Array.isArray(CUSTOM_COLUMN_KEYS) && CUSTOM_COLUMN_KEYS.length > 0) {
    for (let i = 0; i < CUSTOM_COLUMN_KEYS.length; i++) {
      allHeaders.push(String(CUSTOM_COLUMN_KEYS[i]));
    }
  }

  if (!sheet) {
    sheet = ss.insertSheet(NAMA_SHEET);
  }

  if (sheet.getLastRow() === 0) {
    const headerRange = sheet.getRange(1, 1, 1, allHeaders.length);
    headerRange.setValues([allHeaders]);
    headerRange.setFontWeight("bold");
    sheet.setFrozenRows(1);
    SpreadsheetApp.flush();
  }

  return sheet;
}

function getSelectedDataRows_(sheet) {
  if (!sheet || sheet.getName() !== NAMA_SHEET) {
    return [];
  }
  const activeRangeList = sheet.getActiveRangeList();
  if (!activeRangeList) {
    return [];
  }
  const ranges = activeRangeList.getRanges();
  const rowSet = new Set();

  for (let i = 0; i < ranges.length; i++) {
    const range = ranges[i];
    const startRow = range.getRow();
    const numRows = range.getNumRows();
    for (let r = startRow; r < startRow + numRows; r++) {
      if (r >= 2) {
        rowSet.add(r);
      }
    }
  }

  return Array.from(rowSet).sort(function (a, b) {
    return a - b;
  });
}

function generateUniqueRegistrationCode_(waRaw, existingCodesSet) {
  const digitsOnly = String(waRaw || "").replace(/\D/g, "");
  const waLen = Math.max(1, Number(DIGIT_AKHIR_WA) || 4);
  const randLen = Math.max(1, Number(DIGIT_ACAK) || 4);
  const paddedDigits = ("0".repeat(waLen) + digitsOnly);
  const lastWaDigits = paddedDigits.slice(-waLen);
  const prefix = String(KODE_PREFIX || "").trim().toUpperCase();

  let attempt = 0;
  while (attempt < 5000) {
    const randomPart = generateRandomDigits_(randLen);
    const candidate = prefix + lastWaDigits + randomPart;
    if (!existingCodesSet.has(candidate.toUpperCase())) {
      return candidate;
    }
    attempt++;
  }

  return prefix + lastWaDigits + String(Date.now()).slice(-randLen);
}

function generateRandomDigits_(length) {
  let output = "";
  for (let i = 0; i < length; i++) {
    output += String(Math.floor(Math.random() * 10));
  }
  return output;
}

function buildConfirmationEmailHtml_(data) {
  const namaHtml = escapeHtml_(data.namaLengkap);
  const emailHtml = escapeHtml_(data.email);
  const waHtml = escapeHtml_(data.nomorWa);
  const paketHtml = escapeHtml_(data.paketKategori);
  const jumlahHtml = escapeHtml_(String(data.jumlah));
  const kodeHtml = escapeHtml_(data.kodeRegistrasi);
  const nominalFormatted = formatRupiah_(data.nominalBayar);
  const infoLanjutanHtml = formatInfoLanjutanHtml_(EMAIL_INFO_LANJUTAN);

  const qrSectionHtml = data.hasQrInline
    ? '<div style="margin:20px 0;padding:16px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:10px;text-align:center;">' +
      '<p style="margin:0 0 10px 0;font-size:12px;font-weight:600;color:#64748b;text-transform:uppercase;letter-spacing:0.06em;">QR Code Tiket Kehadiran</p>' +
      '<img src="cid:qrRegistrasi" alt="QR Code ' + kodeHtml + '" width="220" height="220" style="display:block;margin:0 auto;border:0;">' +
      '</div>'
    : "";

  return (
    '<!DOCTYPE html>' +
    '<html><head><meta charset="UTF-8"></head>' +
    '<body style="margin:0;padding:0;background-color:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">' +
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;padding:24px 12px;">' +
    '<tr><td align="center">' +
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">' +
    '<tr><td style="background-color:#0f172a;padding:22px 24px;color:#ffffff;">' +
    '<p style="margin:0 0 4px 0;font-size:12px;color:#94a3b8;text-transform:uppercase;letter-spacing:0.06em;">' + escapeHtml_(EMAIL_NAMA_PENGIRIM) + '</p>' +
    '<h1 style="margin:0;font-size:20px;line-height:1.3;font-weight:700;">Konfirmasi Pendaftaran Berhasil</h1>' +
    '</td></tr>' +
    '<tr><td style="padding:24px;">' +
    '<p style="margin:0 0 14px 0;font-size:15px;line-height:1.6;">Halo <strong>' + namaHtml + '</strong>,</p>' +
    '<p style="margin:0 0 18px 0;font-size:14px;line-height:1.6;color:#334155;">Pembayaran dan pendaftaran Anda telah diverifikasi. Simpan kode registrasi berikut sebagai bukti kepesertaan Anda:</p>' +
    '<div style="background-color:#f1f5f9;border:1px dashed #94a3b8;border-radius:10px;padding:16px;text-align:center;margin-bottom:16px;">' +
    '<p style="margin:0 0 6px 0;font-size:12px;color:#475569;text-transform:uppercase;letter-spacing:0.06em;">Kode Registrasi</p>' +
    '<p style="margin:0;font-size:26px;font-weight:700;letter-spacing:0.08em;color:#0f172a;font-family:Courier,monospace;">' + kodeHtml + '</p>' +
    '</div>' +
    qrSectionHtml +
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;margin:18px 0;font-size:14px;">' +
    '<tr><td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#64748b;width:40%;">Nama Lengkap</td><td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;font-weight:600;color:#0f172a;">' + namaHtml + '</td></tr>' +
    '<tr><td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#64748b;">Email</td><td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;font-weight:600;color:#0f172a;">' + emailHtml + '</td></tr>' +
    '<tr><td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#64748b;">Nomor WhatsApp</td><td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;font-weight:600;color:#0f172a;">' + waHtml + '</td></tr>' +
    '<tr><td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#64748b;">Paket/Kategori</td><td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;font-weight:600;color:#0f172a;">' + paketHtml + '</td></tr>' +
    '<tr><td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#64748b;">Jumlah</td><td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;font-weight:600;color:#0f172a;">' + jumlahHtml + '</td></tr>' +
    '<tr><td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#64748b;">Nominal Bayar</td><td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;font-weight:600;color:#0f172a;">' + escapeHtml_(nominalFormatted) + '</td></tr>' +
    '</table>' +
    '<div style="margin-top:18px;padding:14px 16px;background-color:#eff6ff;border-left:4px solid #2563eb;border-radius:6px;font-size:14px;line-height:1.6;color:#1e3a8a;">' +
    infoLanjutanHtml +
    '</div>' +
    '</td></tr>' +
    '</table>' +
    '</td></tr>' +
    '</table>' +
    '</body></html>'
  );
}

function formatInfoLanjutanHtml_(rawText) {
  const escaped = escapeHtml_(String(rawText || ""));
  const withLinks = escaped.replace(/(https?:\/\/[^\s<]+)/g, function (url) {
    return '<a href="' + url + '" target="_blank" rel="noopener noreferrer" style="color:#1d4ed8;font-weight:600;word-break:break-all;">' + url + '</a>';
  });
  return withLinks.replace(/\n/g, "<br>");
}

function formatRupiah_(amount) {
  const num = Number(amount);
  if (!isFinite(num) || num <= 0) {
    return "-";
  }
  return "Rp " + Math.round(num).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

function escapeHtml_(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizePlainText_(value) {
  const str = String(value === undefined || value === null ? "" : value).trim();
  return str.replace(/^[=+\-@\t\r]+/, "");
}

function sanitizeOcrSymbol_(value) {
  const sym = String(value || "").trim();
  if (sym === "✓" || sym === "✕" || sym === "-") {
    return sym;
  }
  return "-";
}

function getExtensionFromMime_(mimeType) {
  const lower = String(mimeType || "").toLowerCase();
  if (lower === "image/png") {
    return "png";
  }
  if (lower === "image/webp") {
    return "webp";
  }
  return "jpg";
}

function timingSafeEqual_(a, b) {
  if (typeof a !== "string" || typeof b !== "string") {
    return false;
  }
  if (a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function jsonOutput_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

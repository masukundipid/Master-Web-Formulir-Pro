const ALLOWED_ORIGINS = [
  "https://formulir.example.com",
  "https://master-web-formulir-pro.pages.dev",
  "http://localhost:8788",
  "http://127.0.0.1:5500"
];
const ENABLE_TURNSTILE = false;
const ENABLE_DUPLICATE_CHECK = true;
const BATCH_SIZE = 10;
const RATE_LIMIT_MAX = 5;
const RATE_LIMIT_WINDOW_SEC = 60;
const PACKAGE_PRICES = {
  SINGLE: { name: "Tiket Reguler", price: 100000 },
  REGULER: { name: "Paket Reguler", price: 100000 },
  VIP: { name: "Paket VIP", price: 150000 },
  VVIP: { name: "Paket VVIP", price: 250000 }
};
const ENABLE_QUANTITY = true;
const MAX_QUANTITY = 3;
const MAX_RECEIPT_BASE64_LENGTH = 2100000;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";
    const isAllowedOrigin = ALLOWED_ORIGINS.includes(origin);

    if (request.method === "OPTIONS") {
      if (!isAllowedOrigin) {
        return jsonResponse(
          { status: "error", code: 403, error_type: "ORIGIN_FORBIDDEN", message: "Origin tidak diizinkan." },
          403,
          ""
        );
      }
      return new Response(null, {
        status: 204,
        headers: buildCorsHeaders(origin)
      });
    }

    if (url.pathname === "/api/submit" && request.method === "POST") {
      if (!isAllowedOrigin) {
        return jsonResponse(
          { status: "error", code: 403, error_type: "ORIGIN_FORBIDDEN", message: "Origin tidak diizinkan." },
          403,
          ""
        );
      }
      return handleSubmit(request, env, origin);
    }

    if (url.pathname === "/api/manual-sync" && request.method === "POST") {
      return handleManualSync(request, env, isAllowedOrigin ? origin : "");
    }

    return jsonResponse(
      { status: "error", code: 404, error_type: "NOT_FOUND", message: "Endpoint tidak ditemukan." },
      404,
      isAllowedOrigin ? origin : ""
    );
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(
      (async () => {
        await cleanupExpiredRateLimits(env);
        await syncBatchToGas(env);
      })()
    );
  }
};

function buildCorsHeaders(origin) {
  if (!origin) {
    return {};
  }
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Sync-Secret",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}

function jsonResponse(payload, statusCode, origin, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status: statusCode,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...buildCorsHeaders(origin),
      ...extraHeaders
    }
  });
}

function timingSafeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") {
    return false;
  }
  const encoder = new TextEncoder();
  const bufA = encoder.encode(a);
  const bufB = encoder.encode(b);
  if (bufA.byteLength !== bufB.byteLength) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < bufA.byteLength; i++) {
    diff |= bufA[i] ^ bufB[i];
  }
  return diff === 0;
}

function formatJakartaTimestamp(date) {
  const parts = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  }).formatToParts(date);
  const map = {};
  for (const part of parts) {
    map[part.type] = part.value;
  }
  return `${map.year}-${map.month}-${map.day} ${map.hour}:${map.minute}:${map.second}`;
}

function validateAndSanitizeText(value, minLen, maxLen, allowLeadingPlus = false) {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim().replace(/\s+/g, " ");
  if (trimmed.length < minLen || trimmed.length > maxLen) {
    return null;
  }
  if (!/^[A-Za-z0-9\s'+.,]+$/.test(trimmed)) {
    return null;
  }
  if (!allowLeadingPlus && trimmed.startsWith("+")) {
    return null;
  }
  return trimmed;
}

function normalizeEmail(raw) {
  if (typeof raw !== "string") {
    return null;
  }
  const email = raw.trim().toLowerCase();
  if (email.length < 5 || email.length > 120) {
    return null;
  }
  const emailRegex = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
  if (!emailRegex.test(email)) {
    return null;
  }
  return email;
}

function normalizePhone(raw) {
  if (typeof raw !== "string" && typeof raw !== "number") {
    return null;
  }
  const cleaned = String(raw).trim().replace(/[\s\-().]/g, "");
  if (!/^\+?\d+$/.test(cleaned)) {
    return null;
  }
  let normalized = cleaned;
  if (normalized.startsWith("+6208")) {
    normalized = "+628" + normalized.slice(5);
  } else if (normalized.startsWith("08")) {
    normalized = "+628" + normalized.slice(2);
  } else if (normalized.startsWith("628")) {
    normalized = "+" + normalized;
  } else if (normalized.startsWith("8")) {
    normalized = "+62" + normalized;
  } else if (!normalized.startsWith("+")) {
    normalized = "+" + normalized;
  }
  const digits = normalized.slice(1);
  if (digits.length < 10 || digits.length > 15) {
    return null;
  }
  return normalized;
}

function validateCustomFields(rawCustomFields) {
  if (rawCustomFields === undefined || rawCustomFields === null) {
    return {};
  }
  if (typeof rawCustomFields !== "object" || Array.isArray(rawCustomFields)) {
    return null;
  }
  const keys = Object.keys(rawCustomFields);
  if (keys.length > 20) {
    return null;
  }
  const sanitized = {};
  for (const key of keys) {
    if (!/^[A-Za-z0-9_]{1,40}$/.test(key)) {
      return null;
    }
    const rawVal = rawCustomFields[key];
    if (rawVal === undefined || rawVal === null || String(rawVal).trim() === "") {
      sanitized[key] = "";
      continue;
    }
    const cleanVal = validateAndSanitizeText(String(rawVal), 1, 200, false);
    if (cleanVal === null) {
      return null;
    }
    sanitized[key] = cleanVal;
  }
  return sanitized;
}

function validateReceipt(body) {
  const receiptObj = body && typeof body.receipt === "object" && body.receipt !== null ? body.receipt : body;
  const rawFilename = String(receiptObj.filename || receiptObj.receipt_filename || "bukti_transfer.jpg").trim();
  const mimeType = String(receiptObj.mime_type || receiptObj.receipt_mime || "").trim().toLowerCase();
  let base64Data = String(receiptObj.base64_data || receiptObj.receipt_base64 || "").trim();

  const allowedMimes = ["image/jpeg", "image/png", "image/webp"];
  if (!allowedMimes.includes(mimeType)) {
    return null;
  }

  const safeFilename = /^[A-Za-z0-9\s'+.,_-]{1,120}$/.test(rawFilename) ? rawFilename : "bukti_transfer.jpg";

  const dataUriPrefixMatch = base64Data.match(/^data:image\/(?:jpeg|png|webp);base64,(.+)$/i);
  if (dataUriPrefixMatch) {
    base64Data = dataUriPrefixMatch[1].trim();
  }

  if (base64Data.length < 100 || base64Data.length > MAX_RECEIPT_BASE64_LENGTH) {
    return null;
  }

  if (!/^[A-Za-z0-9+/=]+$/.test(base64Data)) {
    return null;
  }

  return {
    filename: safeFilename,
    mime_type: mimeType,
    base64_data: base64Data
  };
}

async function checkAndIncrementRateLimit(env, ip) {
  const nowSec = Math.floor(Date.now() / 1000);
  const existing = await env.DB.prepare("SELECT hit_count, window_start FROM rate_limits WHERE ip = ?")
    .bind(ip)
    .first();

  if (!existing || nowSec - Number(existing.window_start) >= RATE_LIMIT_WINDOW_SEC) {
    await env.DB.prepare(
      "INSERT INTO rate_limits (ip, hit_count, window_start) VALUES (?, 1, ?) ON CONFLICT(ip) DO UPDATE SET hit_count = 1, window_start = excluded.window_start"
    )
      .bind(ip, nowSec)
      .run();
    return { allowed: true, retryAfter: 0 };
  }

  const currentCount = Number(existing.hit_count);
  if (currentCount >= RATE_LIMIT_MAX) {
    const retryAfter = Math.max(1, RATE_LIMIT_WINDOW_SEC - (nowSec - Number(existing.window_start)));
    return { allowed: false, retryAfter };
  }

  await env.DB.prepare("UPDATE rate_limits SET hit_count = hit_count + 1 WHERE ip = ?")
    .bind(ip)
    .run();

  return { allowed: true, retryAfter: 0 };
}

async function cleanupExpiredRateLimits(env) {
  const cutoff = Math.floor(Date.now() / 1000) - RATE_LIMIT_WINDOW_SEC * 2;
  await env.DB.prepare("DELETE FROM rate_limits WHERE window_start < ?")
    .bind(cutoff)
    .run();
}

async function verifyTurnstileToken(token, remoteIp, secretKey) {
  if (!token || typeof token !== "string" || !secretKey) {
    return false;
  }
  const formData = new URLSearchParams();
  formData.append("secret", secretKey);
  formData.append("response", token.trim());
  if (remoteIp && remoteIp !== "unknown") {
    formData.append("remoteip", remoteIp);
  }
  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: formData.toString()
  });
  if (!res.ok) {
    return false;
  }
  const data = await res.json();
  return Boolean(data && data.success === true);
}

async function handleSubmit(request, env, origin) {
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse(
      { status: "error", code: 400, error_type: "INVALID_JSON", message: "Format payload JSON tidak valid." },
      400,
      origin
    );
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return jsonResponse(
      { status: "error", code: 400, error_type: "INVALID_PAYLOAD", message: "Payload tidak valid." },
      400,
      origin
    );
  }

  const honeypotValues = [body.hp_website, body.website, body._hp];
  for (const hp of honeypotValues) {
    if (hp !== undefined && hp !== null && String(hp).trim() !== "") {
      return jsonResponse(
        { status: "error", code: 400, error_type: "SPAM_DETECTED", message: "Permintaan ditolak." },
        400,
        origin
      );
    }
  }

  const clientIp =
    request.headers.get("CF-Connecting-IP") ||
    (request.headers.get("X-Forwarded-For") || "").split(",")[0].trim() ||
    "unknown";

  const rateStatus = await checkAndIncrementRateLimit(env, clientIp);
  if (!rateStatus.allowed) {
    return jsonResponse(
      {
        status: "error",
        code: 429,
        error_type: "RATE_LIMIT_EXCEEDED",
        message: "Terlalu banyak percobaan pengiriman. Silakan coba beberapa saat lagi."
      },
      429,
      origin,
      { "Retry-After": String(rateStatus.retryAfter) }
    );
  }

  if (ENABLE_TURNSTILE === true) {
    const turnstileToken = body["cf-turnstile-response"] || body.turnstile_token || "";
    const isTurnstileValid = await verifyTurnstileToken(turnstileToken, clientIp, env.TURNSTILE_SECRET_KEY);
    if (!isTurnstileValid) {
      return jsonResponse(
        {
          status: "error",
          code: 403,
          error_type: "TURNSTILE_FAILED",
          message: "Verifikasi keamanan CAPTCHA gagal. Silakan muat ulang dan coba lagi."
        },
        403,
        origin
      );
    }
  }

  const fullName = validateAndSanitizeText(body.full_name, 2, 100, false);
  if (!fullName) {
    return jsonResponse(
      {
        status: "error",
        code: 422,
        error_type: "INVALID_FULL_NAME",
        message: "Nama lengkap hanya boleh berisi huruf, angka, spasi, dan tanda baca standar."
      },
      422,
      origin
    );
  }

  const waNormalized = normalizePhone(body.whatsapp !== undefined ? body.whatsapp : body.phone);
  if (!waNormalized) {
    return jsonResponse(
      {
        status: "error",
        code: 422,
        error_type: "INVALID_PHONE",
        message: "Format nomor WhatsApp tidak valid."
      },
      422,
      origin
    );
  }

  const emailNormalized = normalizeEmail(body.email);
  if (!emailNormalized) {
    return jsonResponse(
      {
        status: "error",
        code: 422,
        error_type: "INVALID_EMAIL",
        message: "Format alamat email tidak valid."
      },
      422,
      origin
    );
  }

  const rawPackageKey = String(body.package_id || body.package || "SINGLE").trim();
  if (!/^[A-Za-z0-9_]{1,50}$/.test(rawPackageKey) || !Object.prototype.hasOwnProperty.call(PACKAGE_PRICES, rawPackageKey)) {
    return jsonResponse(
      {
        status: "error",
        code: 422,
        error_type: "INVALID_PACKAGE",
        message: "Pilihan paket atau kategori tidak valid."
      },
      422,
      origin
    );
  }

  const packageConfig = PACKAGE_PRICES[rawPackageKey];
  const unitPrice = typeof packageConfig === "number" ? packageConfig : Number(packageConfig.price);
  const rawPackageName = typeof packageConfig === "number" ? rawPackageKey : String(packageConfig.name || rawPackageKey);
  const packageName = validateAndSanitizeText(rawPackageName, 1, 80, false);
  if (!packageName || !Number.isFinite(unitPrice) || unitPrice < 0) {
    return jsonResponse(
      {
        status: "error",
        code: 500,
        error_type: "SERVER_PRICE_CONFIG_ERROR",
        message: "Konfigurasi harga paket pada server tidak valid."
      },
      500,
      origin
    );
  }

  const quantity = body.quantity === undefined || body.quantity === null ? 1 : Number(body.quantity);
  if (!Number.isInteger(quantity)) {
    return jsonResponse(
      {
        status: "error",
        code: 422,
        error_type: "INVALID_QUANTITY",
        message: "Jumlah pembelian tidak valid."
      },
      422,
      origin
    );
  }

  if (ENABLE_QUANTITY === true) {
    if (quantity < 1 || quantity > MAX_QUANTITY) {
      return jsonResponse(
        {
          status: "error",
          code: 422,
          error_type: "INVALID_QUANTITY_RANGE",
          message: `Jumlah pembelian harus antara 1 hingga ${MAX_QUANTITY}.`
        },
        422,
        origin
      );
    }
  } else if (quantity !== 1) {
    return jsonResponse(
      {
        status: "error",
        code: 422,
        error_type: "QUANTITY_DISABLED",
        message: "Opsi jumlah pembelian sedang dinonaktifkan."
      },
      422,
      origin
    );
  }

  const totalAmount = Number(body.total_amount);
  if (!Number.isInteger(totalAmount) || totalAmount <= 0) {
    return jsonResponse(
      {
        status: "error",
        code: 422,
        error_type: "INVALID_TOTAL_AMOUNT",
        message: "Nominal pembayaran tidak valid."
      },
      422,
      origin
    );
  }

  const subtotal = unitPrice * quantity;
  const derivedUniqueCode = totalAmount - subtotal;
  const lastTwoWaDigits = waNormalized.slice(-2);

  if (lastTwoWaDigits !== "00") {
    const expectedWaCode = parseInt(lastTwoWaDigits, 10);
    if (derivedUniqueCode !== expectedWaCode) {
      return jsonResponse(
        {
          status: "error",
          code: 422,
          error_type: "AMOUNT_MISMATCH",
          message: "Nominal transfer unik tidak sesuai dengan aturan 2 digit terakhir nomor WhatsApp."
        },
        422,
        origin
      );
    }
  } else if (!Number.isInteger(derivedUniqueCode) || derivedUniqueCode < 1 || derivedUniqueCode > 99) {
    return jsonResponse(
      {
        status: "error",
        code: 422,
        error_type: "AMOUNT_MISMATCH",
        message: "Kode unik untuk nomor berakhiran 00 harus berada di rentang 01 hingga 99."
      },
      422,
      origin
    );
  }

  if (body.unique_code !== undefined && body.unique_code !== null && Number(body.unique_code) !== derivedUniqueCode) {
    return jsonResponse(
      {
        status: "error",
        code: 422,
        error_type: "UNIQUE_CODE_MISMATCH",
        message: "Kode unik tidak sesuai dengan nominal transfer."
      },
      422,
      origin
    );
  }

  const ocrStatus = body.ocr_status === undefined || body.ocr_status === null ? "-" : String(body.ocr_status).trim();
  if (!["✓", "✕", "-"].includes(ocrStatus)) {
    return jsonResponse(
      {
        status: "error",
        code: 422,
        error_type: "INVALID_OCR_STATUS",
        message: "Status pemeriksaan OCR tidak valid."
      },
      422,
      origin
    );
  }

  const customFields = validateCustomFields(body.custom_fields);
  if (customFields === null) {
    return jsonResponse(
      {
        status: "error",
        code: 422,
        error_type: "INVALID_CUSTOM_FIELDS",
        message: "Isian tambahan mengandung karakter yang tidak diizinkan."
      },
      422,
      origin
    );
  }

  const receipt = validateReceipt(body);
  if (!receipt) {
    return jsonResponse(
      {
        status: "error",
        code: 422,
        error_type: "INVALID_RECEIPT",
        message: "Berkas bukti transfer tidak valid atau melebihi batas ukuran."
      },
      422,
      origin
    );
  }

  if (ENABLE_DUPLICATE_CHECK === true) {
    const duplicateRow = await env.DB.prepare(
      "SELECT id FROM dedup_registry WHERE phone = ? OR email = ? LIMIT 1"
    )
      .bind(waNormalized, emailNormalized)
      .first();

    if (duplicateRow) {
      return jsonResponse(
        {
          status: "error",
          code: 409,
          error_type: "DUPLICATE_REGISTRATION",
          message: "Nomor WhatsApp atau alamat Email sudah terdaftar sebelumnya."
        },
        409,
        origin
      );
    }
  }

  const now = new Date();
  const createdAt = Math.floor(now.getTime() / 1000);
  const submittedAt = formatJakartaTimestamp(now);
  const submissionId = `sub_${createdAt}_${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;

  const insertQueueStmt = env.DB.prepare(
    "INSERT INTO submissions_queue (id, submitted_at, full_name, phone, email, package_id, package_name, quantity, unique_code, total_amount, ocr_status, custom_fields_json, receipt_filename, receipt_mime, receipt_base64, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)"
  ).bind(
    submissionId,
    submittedAt,
    fullName,
    waNormalized,
    emailNormalized,
    rawPackageKey,
    packageName,
    quantity,
    derivedUniqueCode,
    totalAmount,
    ocrStatus,
    JSON.stringify(customFields),
    receipt.filename,
    receipt.mime_type,
    receipt.base64_data,
    createdAt
  );

  const insertDedupStmt =
    ENABLE_DUPLICATE_CHECK === true
      ? env.DB.prepare(
          "INSERT INTO dedup_registry (submission_id, phone, email, created_at) VALUES (?, ?, ?, ?)"
        ).bind(submissionId, waNormalized, emailNormalized, createdAt)
      : env.DB.prepare(
          "INSERT INTO dedup_registry (submission_id, phone, email, created_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING"
        ).bind(submissionId, waNormalized, emailNormalized, createdAt);

  try {
    await env.DB.batch([insertQueueStmt, insertDedupStmt]);
  } catch (err) {
    const errMsg = String(err && err.message ? err.message : err);
    if (ENABLE_DUPLICATE_CHECK === true && errMsg.includes("UNIQUE constraint failed")) {
      return jsonResponse(
        {
          status: "error",
          code: 409,
          error_type: "DUPLICATE_REGISTRATION",
          message: "Nomor WhatsApp atau alamat Email sudah terdaftar sebelumnya."
        },
        409,
        origin
      );
    }
    return jsonResponse(
      {
        status: "error",
        code: 500,
        error_type: "DATABASE_WRITE_ERROR",
        message: "Terjadi gangguan saat menyimpan antrean pendaftaran."
      },
      500,
      origin
    );
  }

  return jsonResponse(
    {
      status: "success",
      code: 201,
      message: "Pendaftaran berhasil diterima ke dalam antrean.",
      data: {
        submission_id: submissionId,
        submitted_at: submittedAt,
        total_amount: totalAmount
      }
    },
    201,
    origin
  );
}

async function handleManualSync(request, env, origin) {
  const authHeader = request.headers.get("Authorization") || "";
  const bearerToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const headerSecret = request.headers.get("X-Sync-Secret") || "";
  const providedSecret = bearerToken || headerSecret;

  if (!env.SYNC_SECRET || !timingSafeEqual(providedSecret, env.SYNC_SECRET)) {
    return jsonResponse(
      {
        status: "error",
        code: 401,
        error_type: "UNAUTHORIZED",
        message: "Token autentikasi sinkronisasi tidak valid."
      },
      401,
      origin
    );
  }

  try {
    const syncResult = await syncBatchToGas(env);
    const countRow = await env.DB.prepare(
      "SELECT COUNT(*) AS remaining FROM submissions_queue WHERE status = 'PENDING'"
    ).first();

    return jsonResponse(
      {
        status: "success",
        code: 200,
        message: "Sinkronisasi manual selesai.",
        summary: {
          processed_count: syncResult.processed_count,
          synced_count: syncResult.synced_count,
          remaining_pending: countRow ? Number(countRow.remaining) : 0
        }
      },
      200,
      origin
    );
  } catch (err) {
    return jsonResponse(
      {
        status: "error",
        code: 502,
        error_type: "SYNC_FAILED",
        message: String(err && err.message ? err.message : "Gagal menyinkronkan data ke Google Apps Script.")
      },
      502,
      origin
    );
  }
}

async function syncBatchToGas(env) {
  if (!env.GAS_WEBHOOK_URL || !env.SYNC_SECRET) {
    throw new Error("Konfigurasi GAS_WEBHOOK_URL atau SYNC_SECRET belum diatur.");
  }

  const queryResult = await env.DB.prepare(
    "SELECT id, submitted_at, full_name, phone, email, package_id, package_name, quantity, unique_code, total_amount, ocr_status, custom_fields_json, receipt_filename, receipt_mime, receipt_base64 FROM submissions_queue WHERE status = 'PENDING' ORDER BY created_at ASC LIMIT ?"
  )
    .bind(BATCH_SIZE)
    .all();

  const rows = Array.isArray(queryResult.results) ? queryResult.results : [];
  if (rows.length === 0) {
    return { processed_count: 0, synced_count: 0 };
  }

  const validBatchIds = new Set();
  const records = rows.map((row) => {
    validBatchIds.add(row.id);
    let parsedCustomFields = {};
    try {
      parsedCustomFields = JSON.parse(row.custom_fields_json || "{}");
    } catch {
      parsedCustomFields = {};
    }
    return {
      id: row.id,
      submitted_at: row.submitted_at,
      full_name: row.full_name,
      wa_normalized: row.phone,
      phone: row.phone,
      email_normalized: row.email,
      email: row.email,
      package_id: row.package_id,
      package_name: row.package_name,
      quantity: Number(row.quantity),
      unique_code: Number(row.unique_code),
      total_amount: Number(row.total_amount),
      ocr_status: row.ocr_status,
      custom_fields: parsedCustomFields,
      receipt_filename: row.receipt_filename,
      receipt_mime: row.receipt_mime,
      receipt_base64: row.receipt_base64
    };
  });

  const gasResponse = await fetch(env.GAS_WEBHOOK_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      sync_secret: env.SYNC_SECRET,
      records
    })
  });

  if (!gasResponse.ok) {
    throw new Error(`GAS webhook mengembalikan status HTTP ${gasResponse.status}.`);
  }

  const gasData = await gasResponse.json();
  const rawSyncedIds = Array.isArray(gasData && gasData.synced_ids) ? gasData.synced_ids : [];
  const validSyncedIds = rawSyncedIds.filter((id) => typeof id === "string" && validBatchIds.has(id));

  if (validSyncedIds.length > 0) {
    const placeholders = validSyncedIds.map(() => "?").join(", ");
    await env.DB.prepare(`DELETE FROM submissions_queue WHERE id IN (${placeholders})`)
      .bind(...validSyncedIds)
      .run();
  }

  return {
    processed_count: rows.length,
    synced_count: validSyncedIds.length
  };
}

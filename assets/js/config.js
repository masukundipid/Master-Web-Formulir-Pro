const FORM_OPEN = true;
const WORKER_API_URL = "https://master-web-formulir-pro-worker.example.workers.dev/api/submit";
const FAVICON_URL = "assets/img/favicon.png";
const HEADER_BANNER_URL = "assets/img/header-banner.webp";
const HEADER_BANNER_ALT = "Banner Pendaftaran Acara";
const EVENT_TITLE = "Formulir Pendaftaran Peserta";
const EVENT_SUBTITLE = "Silakan lengkapi formulir di bawah ini dan unggah bukti pembayaran sesuai nominal unik.";
const PRICING_MODE = "PACKAGES";
const FIXED_PRICE = 100000;
const PACKAGES = [
  { id: "REGULER", label: "Paket Reguler", price: 100000 },
  { id: "VIP", label: "Paket VIP", price: 150000 },
  { id: "VVIP", label: "Paket VVIP", price: 250000 }
];
const ENABLE_QUANTITY = true;
const PAYMENT_METHODS = [
  {
    bank: "Bank BCA",
    accountNumber: "1234567890",
    accountName: "Panitia Kegiatan"
  },
  {
    bank: "Bank Mandiri",
    accountNumber: "0987654321098",
    accountName: "Panitia Kegiatan"
  }
];
const MAX_UPLOAD_MB = 5;
const ENABLE_OCR = true;
const ENABLE_TURNSTILE = false;
const TURNSTILE_SITE_KEY = "0x4AAAAAAA_REPLACE_WITH_TURNSTILE_SITE_KEY";
const EXTRA_FIELDS = [];

window.APP_CONFIG = {
  FORM_OPEN: FORM_OPEN,
  WORKER_API_URL: WORKER_API_URL,
  FAVICON_URL: FAVICON_URL,
  HEADER_BANNER_URL: HEADER_BANNER_URL,
  HEADER_BANNER_ALT: HEADER_BANNER_ALT,
  EVENT_TITLE: EVENT_TITLE,
  EVENT_SUBTITLE: EVENT_SUBTITLE,
  PRICING_MODE: PRICING_MODE,
  FIXED_PRICE: FIXED_PRICE,
  PACKAGES: PACKAGES,
  ENABLE_QUANTITY: ENABLE_QUANTITY,
  PAYMENT_METHODS: PAYMENT_METHODS,
  MAX_UPLOAD_MB: MAX_UPLOAD_MB,
  ENABLE_OCR: ENABLE_OCR,
  ENABLE_TURNSTILE: ENABLE_TURNSTILE,
  TURNSTILE_SITE_KEY: TURNSTILE_SITE_KEY,
  EXTRA_FIELDS: EXTRA_FIELDS
};

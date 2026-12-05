(function () {
  var cfg = window.APP_CONFIG || {};

  if (cfg.FORM_OPEN === false) {
    window.location.replace("tutup.html");
    return;
  }

  var state = {
    selectedPackageId: "",
    quantity: 1,
    uniqueCode: 1,
    lastWaTailForRandom: "",
    stableRandomCode: Math.floor(Math.random() * 99) + 1,
    totalAmount: 0,
    receipt: null,
    ocrStatus: cfg.ENABLE_OCR === true ? "✕" : "-",
    ocrRawText: "",
    ocrBusy: false,
    turnstileToken: "",
    turnstileWidgetId: null,
    submitting: false
  };

  function formatRupiah(amount) {
    var num = Math.round(Number(amount) || 0);
    return "Rp " + num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  }

  function formatBytes(bytes) {
    var b = Number(bytes) || 0;
    if (b < 1024) {
      return b + " B";
    }
    if (b < 1024 * 1024) {
      return (b / 1024).toFixed(1) + " KB";
    }
    return (b / (1024 * 1024)).toFixed(2) + " MB";
  }

  function copyTextToClipboard(text) {
    var value = String(text || "");
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      return navigator.clipboard.writeText(value).catch(function () {
        return fallbackCopyText(value);
      });
    }
    return fallbackCopyText(value);
  }

  function fallbackCopyText(value) {
    return new Promise(function (resolve, reject) {
      try {
        var ta = document.createElement("textarea");
        ta.value = value;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.left = "-9999px";
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand("copy");
        document.body.removeChild(ta);
        if (ok) {
          resolve();
        } else {
          reject(new Error("Copy failed"));
        }
      } catch (e) {
        reject(e);
      }
    });
  }

  function detectInAppBrowser() {
    var ua = navigator.userAgent || navigator.vendor || window.opera || "";
    var patterns = [
      /Instagram/i,
      /FBAN/i,
      /FBAV/i,
      /FB_IAB/i,
      /TikTok/i,
      /BytedanceWebview/i,
      /musical_ly/i,
      /WhatsApp/i,
      /\bLine\//i
    ];
    for (var i = 0; i < patterns.length; i++) {
      if (patterns[i].test(ua)) {
        return true;
      }
    }
    return false;
  }

  function setupBrandingAndInAppGate() {
    var faviconEl = document.getElementById("site-favicon");
    if (faviconEl && typeof cfg.FAVICON_URL === "string" && cfg.FAVICON_URL.trim() !== "") {
      faviconEl.href = cfg.FAVICON_URL.trim();
    }

    var titleText = typeof cfg.EVENT_TITLE === "string" && cfg.EVENT_TITLE.trim() !== ""
      ? cfg.EVENT_TITLE.trim()
      : "Formulir Pendaftaran";
    document.title = titleText;
    var titleEl = document.getElementById("event-title");
    if (titleEl) {
      titleEl.textContent = titleText;
    }

    var subtitleEl = document.getElementById("event-subtitle");
    if (subtitleEl) {
      if (typeof cfg.EVENT_SUBTITLE === "string" && cfg.EVENT_SUBTITLE.trim() !== "") {
        subtitleEl.textContent = cfg.EVENT_SUBTITLE.trim();
      } else {
        subtitleEl.hidden = true;
      }
    }

    var bannerWrap = document.getElementById("header-banner-wrap");
    var bannerImg = document.getElementById("header-banner-img");
    var bannerUrl = typeof cfg.HEADER_BANNER_URL === "string" ? cfg.HEADER_BANNER_URL.trim() : "";
    if (!bannerUrl) {
      if (bannerWrap) {
        bannerWrap.hidden = true;
      }
    } else if (bannerImg) {
      bannerImg.src = bannerUrl;
      bannerImg.alt = cfg.HEADER_BANNER_ALT || titleText;
      bannerImg.onerror = function () {
        if (bannerWrap) {
          bannerWrap.hidden = true;
        }
      };
    }

    var uploadHintEl = document.getElementById("upload-spec-hint");
    if (uploadHintEl) {
      var maxMb = Number(cfg.MAX_UPLOAD_MB) > 0 ? Number(cfg.MAX_UPLOAD_MB) : 5;
      uploadHintEl.textContent = "Format yang diterima: JPG, JPEG, PNG, atau WEBP (Maksimal " + maxMb + " MB).";
    }

    if (detectInAppBrowser()) {
      var gateEl = document.getElementById("inapp-browser-gate");
      var urlBox = document.getElementById("inapp-url-display");
      var copyBtn = document.getElementById("copy-url-btn");
      var feedbackEl = document.getElementById("copy-url-feedback");
      var currentUrl = window.location.href;

      if (urlBox) {
        urlBox.textContent = currentUrl;
      }
      if (gateEl) {
        gateEl.hidden = false;
      }
      if (copyBtn) {
        copyBtn.addEventListener("click", function () {
          copyTextToClipboard(currentUrl).then(function () {
            copyBtn.textContent = "Link Tersalin";
            copyBtn.classList.add("is-copied");
            if (feedbackEl) {
              feedbackEl.textContent = "Tautan berhasil disalin. Silakan tempel di browser Chrome atau Safari.";
            }
          });
        });
      }
    }
  }

  function getPackagesList() {
    if (cfg.PRICING_MODE === "FIXED") {
      return [
        {
          id: "SINGLE",
          label: "Tiket Reguler",
          price: Number(cfg.FIXED_PRICE) || 0
        }
      ];
    }
    return Array.isArray(cfg.PACKAGES) ? cfg.PACKAGES : [];
  }

  function getSelectedPackage() {
    var list = getPackagesList();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === state.selectedPackageId) {
        return list[i];
      }
    }
    return list.length > 0 ? list[0] : { id: "SINGLE", label: "Tiket", price: 0 };
  }

  function renderPackageSection() {
    var container = document.getElementById("package-container");
    if (!container) {
      return;
    }
    container.innerHTML = "";

    var list = getPackagesList();
    if (list.length === 0) {
      return;
    }

    if (cfg.PRICING_MODE === "FIXED") {
      state.selectedPackageId = "SINGLE";
      var labelEl = document.createElement("span");
      labelEl.className = "field-label";
      labelEl.textContent = "Kategori Pendaftaran";

      var box = document.createElement("div");
      box.className = "fixed-package-box";

      var nameSpan = document.createElement("span");
      nameSpan.className = "fixed-package-name";
      nameSpan.textContent = list[0].label;

      var priceSpan = document.createElement("span");
      priceSpan.className = "fixed-package-price";
      priceSpan.textContent = formatRupiah(list[0].price);

      box.appendChild(nameSpan);
      box.appendChild(priceSpan);
      container.appendChild(labelEl);
      container.appendChild(box);
      return;
    }

    if (!state.selectedPackageId && list.length > 0) {
      state.selectedPackageId = list[0].id;
    }

    var groupLabel = document.createElement("span");
    groupLabel.className = "field-label";
    groupLabel.innerHTML = 'Pilih Paket / Kategori <span class="required-mark">*</span>';
    container.appendChild(groupLabel);

    var grid = document.createElement("div");
    grid.className = "package-grid";
    grid.setAttribute("role", "radiogroup");

    list.forEach(function (pkg) {
      var optionLabel = document.createElement("label");
      optionLabel.className = "package-option" + (pkg.id === state.selectedPackageId ? " is-selected" : "");

      var left = document.createElement("span");
      left.className = "package-option-left";

      var radio = document.createElement("input");
      radio.type = "radio";
      radio.name = "package_id";
      radio.value = pkg.id;
      radio.checked = pkg.id === state.selectedPackageId;

      var textSpan = document.createElement("span");
      textSpan.className = "package-option-label";
      textSpan.textContent = pkg.label;

      left.appendChild(radio);
      left.appendChild(textSpan);

      var priceSpan = document.createElement("span");
      priceSpan.className = "package-option-price";
      priceSpan.textContent = formatRupiah(pkg.price);

      optionLabel.appendChild(left);
      optionLabel.appendChild(priceSpan);

      radio.addEventListener("change", function () {
        state.selectedPackageId = pkg.id;
        var allOptions = grid.querySelectorAll(".package-option");
        allOptions.forEach(function (el) {
          el.classList.remove("is-selected");
        });
        optionLabel.classList.add("is-selected");
        clearFieldError("package_id");
        recalculateTotal();
      });

      grid.appendChild(optionLabel);
    });

    container.appendChild(grid);

    var errP = document.createElement("p");
    errP.id = "error-package_id";
    errP.className = "field-error";
    errP.setAttribute("aria-live", "polite");
    container.appendChild(errP);
  }

  function renderQuantitySection() {
    var container = document.getElementById("quantity-container");
    if (!container) {
      return;
    }
    container.innerHTML = "";

    if (cfg.ENABLE_QUANTITY !== true) {
      state.quantity = 1;
      container.hidden = true;
      return;
    }

    container.hidden = false;
    state.quantity = 1;

    var labelEl = document.createElement("span");
    labelEl.className = "field-label";
    labelEl.innerHTML = 'Jumlah Pembelian <span class="required-mark">*</span>';
    container.appendChild(labelEl);

    var grid = document.createElement("div");
    grid.className = "qty-grid";

    [1, 2, 3].forEach(function (qty) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "qty-option" + (qty === state.quantity ? " is-selected" : "");
      btn.textContent = String(qty);
      btn.setAttribute("data-qty", String(qty));

      btn.addEventListener("click", function () {
        state.quantity = qty;
        var allBtns = grid.querySelectorAll(".qty-option");
        allBtns.forEach(function (b) {
          b.classList.remove("is-selected");
        });
        btn.classList.add("is-selected");
        clearFieldError("quantity");
        recalculateTotal();
      });

      grid.appendChild(btn);
    });

    container.appendChild(grid);

    var errP = document.createElement("p");
    errP.id = "error-quantity";
    errP.className = "field-error";
    errP.setAttribute("aria-live", "polite");
    container.appendChild(errP);
  }

  function renderExtraFields() {
    var container = document.getElementById("extra-fields-container");
    if (!container) {
      return;
    }
    container.innerHTML = "";

    var fields = Array.isArray(cfg.EXTRA_FIELDS) ? cfg.EXTRA_FIELDS : [];
    fields.forEach(function (field) {
      if (!field || !field.id) {
        return;
      }
      var group = document.createElement("div");
      group.className = "field-group";

      var label = document.createElement("label");
      label.className = "field-label";
      label.setAttribute("for", "extra_" + field.id);
      label.textContent = field.label || field.id;
      if (field.required) {
        var mark = document.createElement("span");
        mark.className = "required-mark";
        mark.textContent = " *";
        label.appendChild(mark);
      }

      var input = document.createElement("input");
      input.type = field.type || "text";
      input.id = "extra_" + field.id;
      input.name = "extra_" + field.id;
      input.className = "field-input";
      input.maxLength = 200;
      if (field.placeholder) {
        input.placeholder = field.placeholder;
      }
      if (field.required) {
        input.required = true;
      }

      input.addEventListener("input", function () {
        validateExtraField(field);
      });
      input.addEventListener("blur", function () {
        validateExtraField(field);
      });

      group.appendChild(label);
      group.appendChild(input);

      if (field.hint) {
        var hint = document.createElement("p");
        hint.className = "field-hint";
        hint.textContent = field.hint;
        group.appendChild(hint);
      }

      var err = document.createElement("p");
      err.id = "error-extra_" + field.id;
      err.className = "field-error";
      err.setAttribute("aria-live", "polite");
      group.appendChild(err);

      container.appendChild(group);
    });
  }

  function renderPaymentMethods() {
    var container = document.getElementById("payment-methods-list");
    if (!container) {
      return;
    }
    container.innerHTML = "";

    var methods = Array.isArray(cfg.PAYMENT_METHODS) ? cfg.PAYMENT_METHODS : [];
    methods.forEach(function (method) {
      var item = document.createElement("div");
      item.className = "bank-item";

      var info = document.createElement("div");

      var bankEl = document.createElement("div");
      bankEl.className = "bank-name";
      bankEl.textContent = method.bank || "Transfer";

      var numEl = document.createElement("div");
      numEl.className = "bank-number";
      numEl.textContent = method.accountNumber || "-";

      var holderEl = document.createElement("div");
      holderEl.className = "bank-holder";
      holderEl.textContent = method.accountName ? "a.n. " + method.accountName : "";

      info.appendChild(bankEl);
      info.appendChild(numEl);
      info.appendChild(holderEl);

      var copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "btn btn-copy";
      copyBtn.textContent = "Salin Rekening";

      copyBtn.addEventListener("click", function () {
        var cleanNum = String(method.accountNumber || "").replace(/\s+/g, "");
        copyTextToClipboard(cleanNum).then(function () {
          copyBtn.textContent = "Tersalin";
          copyBtn.classList.add("is-copied");
          setTimeout(function () {
            copyBtn.textContent = "Salin Rekening";
            copyBtn.classList.remove("is-copied");
          }, 2000);
        });
      });

      item.appendChild(info);
      item.appendChild(copyBtn);
      container.appendChild(item);
    });
  }

  function resolveUniqueCodeFromWhatsapp() {
    var waInput = document.getElementById("whatsapp");
    var raw = waInput ? String(waInput.value || "").trim() : "";
    var digitsOnly = raw.replace(/\D/g, "");

    if (digitsOnly.length < 2) {
      if (state.lastWaTailForRandom !== "INCOMPLETE") {
        state.lastWaTailForRandom = "INCOMPLETE";
        state.stableRandomCode = Math.floor(Math.random() * 99) + 1;
      }
      return state.stableRandomCode;
    }

    var lastTwo = digitsOnly.slice(-2);
    if (lastTwo === "00") {
      if (state.lastWaTailForRandom !== digitsOnly) {
        state.lastWaTailForRandom = digitsOnly;
        state.stableRandomCode = Math.floor(Math.random() * 99) + 1;
      }
      return state.stableRandomCode;
    }

    state.lastWaTailForRandom = "";
    return parseInt(lastTwo, 10);
  }

  function recalculateTotal() {
    var pkg = getSelectedPackage();
    var unitPrice = Number(pkg.price) || 0;
    var qty = cfg.ENABLE_QUANTITY === true ? Number(state.quantity) || 1 : 1;
    var uniqueCode = resolveUniqueCodeFromWhatsapp();
    var total = unitPrice * qty + uniqueCode;

    state.uniqueCode = uniqueCode;
    state.totalAmount = total;

    var unitEl = document.getElementById("unit-price-display");
    var qtyEl = document.getElementById("quantity-display");
    var uniqueEl = document.getElementById("unique-code-display");
    var totalEl = document.getElementById("total-amount-display");

    if (unitEl) {
      unitEl.textContent = formatRupiah(unitPrice);
    }
    if (qtyEl) {
      qtyEl.textContent = String(qty);
    }
    if (uniqueEl) {
      uniqueEl.textContent = formatRupiah(uniqueCode);
    }
    if (totalEl) {
      totalEl.textContent = formatRupiah(total);
    }

    if (cfg.ENABLE_OCR === true && state.receipt && state.ocrRawText) {
      var updatedStatus = window.OcrChecker.evaluateAmountMatch(state.ocrRawText, total);
      state.ocrStatus = updatedStatus;
      updateOcrStatusBanner(updatedStatus, false);
    }
  }

  function setFieldError(fieldKey, message) {
    var errEl = document.getElementById("error-" + fieldKey);
    var inputEl = document.getElementById(fieldKey);
    if (errEl) {
      errEl.textContent = message;
    }
    if (inputEl) {
      inputEl.classList.add("is-invalid");
      inputEl.setAttribute("aria-invalid", "true");
    }
  }

  function clearFieldError(fieldKey) {
    var errEl = document.getElementById("error-" + fieldKey);
    var inputEl = document.getElementById(fieldKey);
    if (errEl) {
      errEl.textContent = "";
    }
    if (inputEl) {
      inputEl.classList.remove("is-invalid");
      inputEl.removeAttribute("aria-invalid");
    }
  }

  function validateFullName() {
    var input = document.getElementById("full_name");
    var val = input ? String(input.value || "").trim().replace(/\s+/g, " ") : "";
    if (!val) {
      setFieldError("full_name", "Nama lengkap wajib diisi.");
      return false;
    }
    if (val.length < 2 || val.length > 100) {
      setFieldError("full_name", "Nama lengkap harus terdiri dari 2 hingga 100 karakter.");
      return false;
    }
    if (!/^[A-Za-z\s'.,]+$/.test(val)) {
      setFieldError("full_name", "Nama hanya boleh berisi huruf, spasi, serta tanda ', ., dan ,.");
      return false;
    }
    clearFieldError("full_name");
    return true;
  }

  function validateWhatsapp() {
    var input = document.getElementById("whatsapp");
    var val = input ? String(input.value || "").trim() : "";
    if (!val) {
      setFieldError("whatsapp", "Nomor WhatsApp wajib diisi.");
      return false;
    }
    if (!/^\+?[0-9]{10,15}$/.test(val)) {
      setFieldError("whatsapp", "Nomor WhatsApp hanya boleh berisi 10 hingga 15 digit angka dan maksimal satu tanda + di paling awal.");
      return false;
    }
    clearFieldError("whatsapp");
    return true;
  }

  function validateEmail() {
    var input = document.getElementById("email");
    var val = input ? String(input.value || "").trim() : "";
    if (!val) {
      setFieldError("email", "Alamat email wajib diisi.");
      return false;
    }
    if (val.length < 5 || val.length > 120) {
      setFieldError("email", "Panjang alamat email tidak valid.");
      return false;
    }
    if (!/^[a-zA-Z0-9'+._-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/.test(val)) {
      setFieldError("email", "Format email tidak valid (contoh: nama@domain.com) dan hanya mengizinkan karakter standar email.");
      return false;
    }
    clearFieldError("email");
    return true;
  }

  function validatePackageAndQuantity() {
    var list = getPackagesList();
    var found = false;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === state.selectedPackageId) {
        found = true;
        break;
      }
    }
    if (!found) {
      setFieldError("package_id", "Silakan pilih paket atau kategori pendaftaran.");
      return false;
    }
    clearFieldError("package_id");

    if (cfg.ENABLE_QUANTITY === true) {
      if ([1, 2, 3].indexOf(Number(state.quantity)) === -1) {
        setFieldError("quantity", "Silakan pilih jumlah antara 1, 2, atau 3.");
        return false;
      }
      clearFieldError("quantity");
    }
    return true;
  }

  function validateExtraField(field) {
    var key = "extra_" + field.id;
    var input = document.getElementById(key);
    var val = input ? String(input.value || "").trim().replace(/\s+/g, " ") : "";
    if (field.required && !val) {
      setFieldError(key, (field.label || field.id) + " wajib diisi.");
      return false;
    }
    if (val) {
      if (val.length > 200) {
        setFieldError(key, "Maksimal 200 karakter.");
        return false;
      }
      if (!/^[A-Za-z0-9\s'+.,]+$/.test(val) || val.charAt(0) === "+") {
        setFieldError(key, "Hanya mengizinkan huruf, angka, spasi, serta tanda ', +, ., dan , (tanpa + di awal).");
        return false;
      }
    }
    clearFieldError(key);
    return true;
  }

  function validateAllExtraFields() {
    var fields = Array.isArray(cfg.EXTRA_FIELDS) ? cfg.EXTRA_FIELDS : [];
    var allOk = true;
    for (var i = 0; i < fields.length; i++) {
      if (!validateExtraField(fields[i])) {
        allOk = false;
      }
    }
    return allOk;
  }

  function validateReceiptSelected() {
    if (!state.receipt || !state.receipt.base64Data) {
      setFieldError("receipt", "Bukti pembayaran wajib diunggah dalam format JPG, PNG, atau WEBP.");
      return false;
    }
    clearFieldError("receipt");
    return true;
  }

  function updateOcrStatusBanner(statusSymbol, isScanning) {
    var ocrEl = document.getElementById("ocr-status-text");
    if (!ocrEl) {
      return;
    }
    if (cfg.ENABLE_OCR !== true) {
      ocrEl.hidden = true;
      return;
    }
    ocrEl.hidden = false;
    ocrEl.className = "ocr-status-line";

    if (isScanning) {
      ocrEl.classList.add("is-scanning");
      ocrEl.textContent = "Memeriksa nominal transfer pada gambar secara otomatis...";
      return;
    }

    if (statusSymbol === "✓") {
      ocrEl.classList.add("is-match");
      ocrEl.textContent = "Hasil pemeriksaan otomatis: Nominal sesuai tagihan (" + statusSymbol + ").";
    } else {
      ocrEl.classList.add("is-mismatch");
      ocrEl.textContent = "Hasil pemeriksaan otomatis: Nominal belum terbaca otomatis (" + statusSymbol + "). Anda tetap dapat mengirim formulir.";
    }
  }

  function resetReceiptState() {
    state.receipt = null;
    state.ocrRawText = "";
    state.ocrStatus = cfg.ENABLE_OCR === true ? "✕" : "-";
    state.ocrBusy = false;

    var fileInput = document.getElementById("receipt-input");
    var dropzone = document.getElementById("upload-dropzone");
    var previewBox = document.getElementById("receipt-preview-box");
    var previewImg = document.getElementById("receipt-preview-img");

    if (fileInput) {
      fileInput.value = "";
    }
    if (dropzone) {
      dropzone.hidden = false;
    }
    if (previewBox) {
      previewBox.hidden = true;
    }
    if (previewImg) {
      previewImg.src = "";
    }
  }

  function handleFileSelection(file) {
    clearFieldError("receipt");
    var maxMb = Number(cfg.MAX_UPLOAD_MB) > 0 ? Number(cfg.MAX_UPLOAD_MB) : 5;
    var validation = window.ImageCompressor.validateFile(file, maxMb);
    if (!validation.valid) {
      resetReceiptState();
      setFieldError("receipt", validation.message);
      return;
    }

    var dropzone = document.getElementById("upload-dropzone");
    var previewBox = document.getElementById("receipt-preview-box");
    var previewImg = document.getElementById("receipt-preview-img");
    var fileNameEl = document.getElementById("receipt-file-name");
    var metaEl = document.getElementById("receipt-meta-text");

    if (dropzone) {
      dropzone.hidden = true;
    }
    if (previewBox) {
      previewBox.hidden = false;
    }
    if (fileNameEl) {
      fileNameEl.textContent = file.name;
    }
    if (metaEl) {
      metaEl.textContent = "Mengompresi gambar bukti transfer...";
    }

    window.ImageCompressor.compressToJpeg(file, {
      maxWidth: 1000,
      quality: 0.75,
      targetMaxBytes: 245 * 1024
    })
      .then(function (compressed) {
        state.receipt = compressed;
        if (previewImg) {
          previewImg.src = compressed.dataUrl;
        }
        if (metaEl) {
          metaEl.textContent =
            "Ukuran asli: " +
            formatBytes(compressed.originalBytes) +
            " | Terkompresi: " +
            formatBytes(compressed.compressedBytes) +
            " (JPEG)";
        }

        if (cfg.ENABLE_OCR === true) {
          state.ocrBusy = true;
          updateOcrStatusBanner("", true);
          return window.OcrChecker.scanAndVerify(compressed.dataUrl, state.totalAmount).then(function (ocrResult) {
            state.ocrBusy = false;
            state.ocrRawText = ocrResult.rawText || "";
            state.ocrStatus = ocrResult.status === "✓" ? "✓" : "✕";
            updateOcrStatusBanner(state.ocrStatus, false);
          });
        } else {
          state.ocrStatus = "-";
          updateOcrStatusBanner("-", false);
        }
      })
      .catch(function (err) {
        resetReceiptState();
        setFieldError("receipt", err && err.message ? err.message : "Gagal memproses gambar bukti transfer.");
      });
  }

  function setupReceiptEvents() {
    var fileInput = document.getElementById("receipt-input");
    var selectBtn = document.getElementById("select-file-btn");
    var removeBtn = document.getElementById("remove-receipt-btn");
    var dropzone = document.getElementById("upload-dropzone");

    if (selectBtn && fileInput) {
      selectBtn.addEventListener("click", function () {
        fileInput.click();
      });
    }

    if (fileInput) {
      fileInput.addEventListener("change", function () {
        var file = fileInput.files && fileInput.files[0];
        if (file) {
          handleFileSelection(file);
        }
      });
    }

    if (removeBtn) {
      removeBtn.addEventListener("click", function () {
        resetReceiptState();
        clearFieldError("receipt");
      });
    }

    if (dropzone) {
      dropzone.addEventListener("dragover", function (e) {
        e.preventDefault();
        dropzone.classList.add("is-dragover");
      });
      dropzone.addEventListener("dragleave", function () {
        dropzone.classList.remove("is-dragover");
      });
      dropzone.addEventListener("drop", function (e) {
        e.preventDefault();
        dropzone.classList.remove("is-dragover");
        var files = e.dataTransfer && e.dataTransfer.files;
        if (files && files[0]) {
          handleFileSelection(files[0]);
        }
      });
    }
  }

  function setupTurnstile() {
    if (cfg.ENABLE_TURNSTILE !== true) {
      return;
    }
    var wrapper = document.getElementById("turnstile-wrapper");
    if (wrapper) {
      wrapper.hidden = false;
    }

    window.onTurnstileLibraryLoaded = function () {
      if (!window.turnstile || !document.getElementById("turnstile-widget")) {
        return;
      }
      state.turnstileWidgetId = window.turnstile.render("#turnstile-widget", {
        sitekey: cfg.TURNSTILE_SITE_KEY,
        callback: function (token) {
          state.turnstileToken = token || "";
          clearFieldError("turnstile");
        },
        "expired-callback": function () {
          state.turnstileToken = "";
        },
        "error-callback": function () {
          state.turnstileToken = "";
          setFieldError("turnstile", "Verifikasi keamanan gagal dimuat. Silakan muat ulang halaman.");
        }
      });
    };

    var script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?onload=onTurnstileLibraryLoaded&render=explicit";
    script.async = true;
    script.defer = true;
    document.head.appendChild(script);
  }

  function showGlobalAlert(message) {
    var alertEl = document.getElementById("form-global-alert");
    if (!alertEl) {
      return;
    }
    alertEl.textContent = message;
    alertEl.hidden = false;
    alertEl.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function hideGlobalAlert() {
    var alertEl = document.getElementById("form-global-alert");
    if (alertEl) {
      alertEl.textContent = "";
      alertEl.hidden = true;
    }
  }

  function setSubmittingState(isSubmitting) {
    state.submitting = isSubmitting;
    var submitBtn = document.getElementById("submit-btn");
    if (!submitBtn) {
      return;
    }
    submitBtn.disabled = isSubmitting;
    submitBtn.textContent = isSubmitting ? "Mengirim Pendaftaran..." : "Kirim Pendaftaran";
  }

  function collectCustomFieldsPayload() {
    var result = {};
    var fields = Array.isArray(cfg.EXTRA_FIELDS) ? cfg.EXTRA_FIELDS : [];
    for (var i = 0; i < fields.length; i++) {
      var field = fields[i];
      if (!field || !field.id) {
        continue;
      }
      var input = document.getElementById("extra_" + field.id);
      result[field.id] = input ? String(input.value || "").trim().replace(/\s+/g, " ") : "";
    }
    return result;
  }

  function handleFormSubmit(e) {
    e.preventDefault();
    if (state.submitting) {
      return;
    }

    hideGlobalAlert();

    var hpInput = document.getElementById("hp_website");
    if (hpInput && String(hpInput.value || "").trim() !== "") {
      return;
    }

    var isNameValid = validateFullName();
    var isWaValid = validateWhatsapp();
    var isEmailValid = validateEmail();
    var isPkgQtyValid = validatePackageAndQuantity();
    var isExtraValid = validateAllExtraFields();
    var isReceiptValid = validateReceiptSelected();

    var isTurnstileValid = true;
    if (cfg.ENABLE_TURNSTILE === true) {
      if (!state.turnstileToken) {
        setFieldError("turnstile", "Silakan selesaikan verifikasi keamanan terlebih dahulu.");
        isTurnstileValid = false;
      } else {
        clearFieldError("turnstile");
      }
    }

    if (!isNameValid || !isWaValid || !isEmailValid || !isPkgQtyValid || !isExtraValid || !isReceiptValid || !isTurnstileValid) {
      var firstInvalid = document.querySelector(".is-invalid");
      if (firstInvalid && typeof firstInvalid.focus === "function") {
        firstInvalid.focus();
      }
      return;
    }

    if (state.ocrBusy) {
      showGlobalAlert("Proses pembacaan bukti pembayaran masih berjalan. Mohon tunggu beberapa detik lalu tekan Kirim Pendaftaran kembali.");
      return;
    }

    recalculateTotal();

    var fullName = String(document.getElementById("full_name").value || "").trim().replace(/\s+/g, " ");
    var whatsapp = String(document.getElementById("whatsapp").value || "").trim();
    var email = String(document.getElementById("email").value || "").trim().toLowerCase();
    var selectedPkg = getSelectedPackage();
    var quantity = cfg.ENABLE_QUANTITY === true ? Number(state.quantity) || 1 : 1;

    var payload = {
      full_name: fullName,
      whatsapp: whatsapp,
      email: email,
      package_id: selectedPkg.id,
      quantity: quantity,
      unique_code: state.uniqueCode,
      total_amount: state.totalAmount,
      ocr_status: cfg.ENABLE_OCR === true ? (state.ocrStatus === "✓" ? "✓" : "✕") : "-",
      custom_fields: collectCustomFieldsPayload(),
      receipt: {
        filename: state.receipt.filename,
        mime_type: state.receipt.mimeType,
        base64_data: state.receipt.base64Data
      },
      hp_website: ""
    };

    if (cfg.ENABLE_TURNSTILE === true) {
      payload["cf-turnstile-response"] = state.turnstileToken;
      payload.turnstile_token = state.turnstileToken;
    }

    setSubmittingState(true);

    window.ApiClient.submitRegistration(cfg.WORKER_API_URL, payload).then(function (res) {
      if (res.ok) {
        var summaryData = {
          submission_id: res.data && res.data.submission_id ? res.data.submission_id : "-",
          submitted_at: res.data && res.data.submitted_at ? res.data.submitted_at : "-",
          full_name: fullName,
          whatsapp: whatsapp,
          email: email,
          package_label: selectedPkg.label,
          quantity: quantity,
          total_amount: res.data && res.data.total_amount ? res.data.total_amount : state.totalAmount
        };
        try {
          sessionStorage.setItem("mwfp_last_submission", JSON.stringify(summaryData));
          sessionStorage.removeItem("mwfp_last_error");
        } catch (storageErr) {
        }
        window.location.href = "sukses.html";
        return;
      }

      setSubmittingState(false);

      if (cfg.ENABLE_TURNSTILE === true && window.turnstile && state.turnstileWidgetId !== null) {
        state.turnstileToken = "";
        window.turnstile.reset(state.turnstileWidgetId);
      }

      if (res.isFatalNetwork) {
        try {
          sessionStorage.setItem("mwfp_last_error", res.message);
        } catch (storageErr) {
        }
        window.location.href = "gagal.html";
        return;
      }

      showGlobalAlert(res.message);
    });
  }

  function setupFieldListeners() {
    var nameInput = document.getElementById("full_name");
    var waInput = document.getElementById("whatsapp");
    var emailInput = document.getElementById("email");
    var copyAmountBtn = document.getElementById("copy-amount-btn");
    var copyAmountFeedback = document.getElementById("copy-amount-feedback");
    var formEl = document.getElementById("registration-form");

    if (nameInput) {
      nameInput.addEventListener("input", validateFullName);
      nameInput.addEventListener("blur", validateFullName);
    }

    if (waInput) {
      waInput.addEventListener("input", function () {
        validateWhatsapp();
        recalculateTotal();
      });
      waInput.addEventListener("blur", function () {
        validateWhatsapp();
        recalculateTotal();
      });
    }

    if (emailInput) {
      emailInput.addEventListener("input", validateEmail);
      emailInput.addEventListener("blur", validateEmail);
    }

    if (copyAmountBtn) {
      copyAmountBtn.addEventListener("click", function () {
        var exactAmount = String(state.totalAmount || 0);
        copyTextToClipboard(exactAmount).then(function () {
          copyAmountBtn.textContent = "Nominal Tersalin";
          copyAmountBtn.classList.add("is-copied");
          if (copyAmountFeedback) {
            copyAmountFeedback.textContent = "Nominal " + formatRupiah(state.totalAmount) + " berhasil disalin.";
          }
          setTimeout(function () {
            copyAmountBtn.textContent = "Salin Nominal";
            copyAmountBtn.classList.remove("is-copied");
          }, 2200);
        });
      });
    }

    if (formEl) {
      formEl.addEventListener("submit", handleFormSubmit);
    }
  }

  function init() {
    setupBrandingAndInAppGate();
    renderPackageSection();
    renderQuantitySection();
    renderExtraFields();
    renderPaymentMethods();
    setupReceiptEvents();
    setupTurnstile();
    setupFieldListeners();
    recalculateTotal();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();

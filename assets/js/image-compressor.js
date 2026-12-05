(function () {
  var ALLOWED_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"];
  var ALLOWED_EXTENSIONS = ["jpg", "jpeg", "png", "webp"];

  function getExtension(filename) {
    var parts = String(filename || "").toLowerCase().split(".");
    return parts.length > 1 ? parts.pop() : "";
  }

  function validateFile(file, maxUploadMb) {
    if (!file) {
      return { valid: false, message: "Silakan pilih file foto bukti pembayaran." };
    }
    var mime = String(file.type || "").toLowerCase();
    var ext = getExtension(file.name);
    if (ALLOWED_MIME_TYPES.indexOf(mime) === -1 || ALLOWED_EXTENSIONS.indexOf(ext) === -1) {
      return {
        valid: false,
        message: "Format file tidak didukung. Gunakan gambar JPG, JPEG, PNG, atau WEBP."
      };
    }
    var limitMb = Number(maxUploadMb) > 0 ? Number(maxUploadMb) : 5;
    var maxBytes = limitMb * 1024 * 1024;
    if (file.size > maxBytes) {
      var actualMb = (file.size / (1024 * 1024)).toFixed(2);
      return {
        valid: false,
        message: "Ukuran file (" + actualMb + " MB) melebihi batas maksimal " + limitMb + " MB."
      };
    }
    return { valid: true, message: "" };
  }

  function loadImageFromFile(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function (ev) {
        var img = new Image();
        img.onload = function () {
          resolve(img);
        };
        img.onerror = function () {
          reject(new Error("File gambar rusak atau tidak dapat dibaca."));
        };
        img.src = ev.target.result;
      };
      reader.onerror = function () {
        reject(new Error("Gagal membaca file dari perangkat."));
      };
      reader.readAsDataURL(file);
    });
  }

  function estimateBase64Bytes(dataUrl) {
    var commaIdx = dataUrl.indexOf(",");
    var base64 = commaIdx !== -1 ? dataUrl.slice(commaIdx + 1) : dataUrl;
    var padding = 0;
    if (base64.endsWith("==")) {
      padding = 2;
    } else if (base64.endsWith("=")) {
      padding = 1;
    }
    return Math.floor((base64.length * 3) / 4) - padding;
  }

  function compressToJpeg(file, options) {
    var opts = options || {};
    var maxWidth = Number(opts.maxWidth) || 1000;
    var initialQuality = Number(opts.quality) || 0.75;
    var targetMaxBytes = Number(opts.targetMaxBytes) || 245 * 1024;

    return loadImageFromFile(file).then(function (img) {
      var srcWidth = img.naturalWidth || img.width;
      var srcHeight = img.naturalHeight || img.height;
      var targetWidth = srcWidth;
      var targetHeight = srcHeight;

      if (srcWidth > maxWidth) {
        targetWidth = maxWidth;
        targetHeight = Math.round((srcHeight * maxWidth) / srcWidth);
      }

      var canvas = document.createElement("canvas");
      canvas.width = targetWidth;
      canvas.height = targetHeight;

      var ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, targetWidth, targetHeight);
      ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

      var quality = initialQuality;
      var dataUrl = canvas.toDataURL("image/jpeg", quality);
      var compressedBytes = estimateBase64Bytes(dataUrl);

      while (compressedBytes > targetMaxBytes && quality > 0.45) {
        quality = Number((quality - 0.08).toFixed(2));
        dataUrl = canvas.toDataURL("image/jpeg", quality);
        compressedBytes = estimateBase64Bytes(dataUrl);
      }

      var base64Data = dataUrl.split(",")[1] || "";
      var baseName = String(file.name || "bukti_transfer").replace(/\.[^.]+$/, "");
      var safeName = baseName.replace(/[^A-Za-z0-9._-]/g, "_") + ".jpg";

      return {
        filename: safeName,
        mimeType: "image/jpeg",
        base64Data: base64Data,
        dataUrl: dataUrl,
        originalBytes: file.size,
        compressedBytes: compressedBytes
      };
    });
  }

  window.ImageCompressor = {
    validateFile: validateFile,
    compressToJpeg: compressToJpeg
  };
})();

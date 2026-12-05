(function () {
  var TESSERACT_CDN_URL = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
  var loaderPromise = null;

  function loadTesseract() {
    if (window.Tesseract && typeof window.Tesseract.recognize === "function") {
      return Promise.resolve(window.Tesseract);
    }
    if (loaderPromise) {
      return loaderPromise;
    }
    loaderPromise = new Promise(function (resolve, reject) {
      var script = document.createElement("script");
      script.src = TESSERACT_CDN_URL;
      script.async = true;
      script.onload = function () {
        if (window.Tesseract && typeof window.Tesseract.recognize === "function") {
          resolve(window.Tesseract);
        } else {
          loaderPromise = null;
          reject(new Error("Modul OCR gagal dimuat."));
        }
      };
      script.onerror = function () {
        loaderPromise = null;
        reject(new Error("Gagal mengunduh pustaka OCR dari CDN."));
      };
      document.head.appendChild(script);
    });
    return loaderPromise;
  }

  function extractText(imageDataUrl) {
    return loadTesseract().then(function (Tesseract) {
      return Tesseract.recognize(imageDataUrl, "eng").then(function (result) {
        return result && result.data && result.data.text ? String(result.data.text) : "";
      });
    });
  }

  function evaluateAmountMatch(rawText, expectedAmount) {
    var target = Math.round(Number(expectedAmount));
    if (!isFinite(target) || target <= 0) {
      return "✕";
    }
    var text = String(rawText || "");
    if (!text.trim()) {
      return "✕";
    }

    var plainStr = String(target);
    var dotFormatted = plainStr.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    var commaFormatted = plainStr.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    var spaceFormatted = plainStr.replace(/\B(?=(\d{3})+(?!\d))/g, " ");

    if (
      text.indexOf(plainStr) !== -1 ||
      text.indexOf(dotFormatted) !== -1 ||
      text.indexOf(commaFormatted) !== -1 ||
      text.indexOf(spaceFormatted) !== -1
    ) {
      return "✓";
    }

    var cleanedDecimals = text.replace(/[.,]00(?=\D|$)/g, "");
    var compactDigits = cleanedDecimals.replace(/\D/g, "");
    if (compactDigits.indexOf(plainStr) !== -1) {
      return "✓";
    }

    return "✕";
  }

  function scanAndVerify(imageDataUrl, expectedAmount) {
    return extractText(imageDataUrl)
      .then(function (text) {
        return {
          status: evaluateAmountMatch(text, expectedAmount),
          rawText: text
        };
      })
      .catch(function () {
        return {
          status: "✕",
          rawText: ""
        };
      });
  }

  window.OcrChecker = {
    extractText: extractText,
    evaluateAmountMatch: evaluateAmountMatch,
    scanAndVerify: scanAndVerify
  };
})();

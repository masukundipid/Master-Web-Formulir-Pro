(function () {
  function submitRegistration(endpointUrl, payload) {
    var controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timeoutId = controller
      ? setTimeout(function () {
          controller.abort();
        }, 25000)
      : null;

    var fetchOptions = {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    };

    if (controller) {
      fetchOptions.signal = controller.signal;
    }

    return fetch(endpointUrl, fetchOptions)
      .then(function (response) {
        if (timeoutId) {
          clearTimeout(timeoutId);
        }
        return response
          .json()
          .catch(function () {
            return {};
          })
          .then(function (data) {
            if (response.ok && data && data.status === "success") {
              return {
                ok: true,
                status: response.status,
                data: data.data || {},
                message: data.message || "Pendaftaran berhasil."
              };
            }

            var isRecoverableClientError =
              response.status === 400 ||
              response.status === 403 ||
              response.status === 409 ||
              response.status === 422 ||
              response.status === 429;

            return {
              ok: false,
              status: response.status,
              errorType: data.error_type || "REQUEST_ERROR",
              message: data.message || "Terjadi kesalahan saat memproses pendaftaran.",
              isFatalNetwork: !isRecoverableClientError
            };
          });
      })
      .catch(function (err) {
        if (timeoutId) {
          clearTimeout(timeoutId);
        }
        var isTimeout = err && err.name === "AbortError";
        return {
          ok: false,
          status: 0,
          errorType: isTimeout ? "TIMEOUT_ERROR" : "NETWORK_ERROR",
          message: isTimeout
            ? "Waktu koneksi ke server habis. Silakan periksa internet Anda dan coba kembali."
            : "Tidak dapat terhubung ke server pendaftaran. Periksa koneksi internet Anda.",
          isFatalNetwork: true
        };
      });
  }

  window.ApiClient = {
    submitRegistration: submitRegistration
  };
})();

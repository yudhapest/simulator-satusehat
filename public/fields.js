/* Isian angka dan tanggal, supaya bentuknya selalu seperti yang diminta SATUSEHAT. */
(function () {
  const twoDigits = (value) => String(value).padStart(2, "0");
  const formatDate = (date) =>
    `${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())}`;
  /** "YYYY-MM-DD" atau "YYYY-MM-DD HH:mm"; selain itu sekarang, seperti bawaan EasyUI. */
  const parseDate = (text) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})(?: (\d{2}):(\d{2}))?/.exec(text ?? "");
    if (!match) return new Date();
    const [year, month, day, hour, minute] = match.slice(1).map((part) => Number(part ?? 0));
    return new Date(year, month - 1, day, hour, minute);
  };

  const date = { formatter: formatDate, parser: parseDate, editable: false };
  const dateTime = {
    ...date,
    formatter: (value) =>
      `${formatDate(value)} ${twoDigits(value.getHours())}:${twoDigits(value.getMinutes())}`,
    showSeconds: false,
  };

  /**
   * Hanya angka, dengan koma atau titik untuk pecahan. Tidak membulatkan dan tidak memaksa ke batas
   * tertentu, karena nilai medis tidak boleh berubah diam-diam.
   */
  function number({ integer = false, signed = false } = {}) {
    const valid = integer ? /^\d+$/ : signed ? /^-?\d+(\.\d+)?$/ : /^\d+(\.\d+)?$/;
    return {
      filter(event) {
        if (event.metaKey || event.ctrlKey || event.which < 32) return true;
        const char = String.fromCharCode(event.which);
        if (/\d/.test(char) || (signed && char === "-")) return true;
        return !integer && /[.,]/.test(char) && !/[.,]/.test($(this).numberbox("getText"));
      },
      parser: (value) => {
        const text = String(value ?? "")
          .trim()
          .replace(",", ".");
        return valid.test(text) ? text : "";
      },
      formatter: (value) => value,
    };
  }

  Object.assign(window.App, { fields: { date, dateTime, number, formatDate } });
})();

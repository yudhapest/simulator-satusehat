/* Uji PACS: gambar uji ke DICOM Router, cari ImagingStudy, lalu kirim hasil bacaannya. */
$(function () {
  const { escapeHtml, request, withProgress, visitResult } = window.App;

  window.App.openDicomTest = async () => {
    const orders = await withProgress("Membaca permintaan radiologi...", () =>
      request("GET", "/simulator/dicom/orders")
    );
    if (!orders) return;
    if (orders.length === 0) {
      $.messager.alert(
        "Belum ada permintaan radiologi",
        "Kirim dulu kunjungan yang berisi permintaan radiologi ke staging. Accession number-nya " +
          "dipakai untuk mencocokkan gambar.",
        "info"
      );
      return;
    }

    const dialog = $("<div></div>").appendTo("body");
    const pane = $('<div class="pane"></div>').appendTo(dialog);
    const steps = $('<ol class="steps"></ol>').appendTo(pane);
    const addStep = (title, ...content) =>
      $("<li></li>")
        .append($("<div></div>").text(title), ...content)
        .appendTo(steps);
    const createStatus = () => $('<div role="status"></div>');

    const order = $("<input>");
    const connection = { button: $("<a href='javascript:void(0)'></a>"), status: createStatus() };
    const image = { button: $("<a href='javascript:void(0)'></a>"), status: createStatus() };
    const study = { button: $("<a href='javascript:void(0)'></a>"), status: createStatus() };
    const report = { button: $("<a href='javascript:void(0)'></a>"), status: createStatus() };
    const result = $("<input>");
    const conclusion = $("<input>");
    const createHolder = (...inputs) =>
      $('<div class="form-column"></div>').append(
        inputs.map((input) => $("<div></div>").append(input))
      );
    addStep("Pilih permintaan radiologi yang sudah dikirim ke staging.", createHolder(order));
    addStep("Pastikan DICOM Router menjawab (C-ECHO).", connection.button, connection.status);
    addStep(
      "Kirim satu gambar buatan memakai identitas pasien uji (C-STORE). Router meneruskannya ke Kemenkes.",
      image.button,
      image.status
    );
    addStep("Cari ImagingStudy yang dibuat router di staging.", study.button, study.status);
    addStep(
      "Tulis hasil bacaan. Jangan menulis nama atau data pasien asli.",
      createHolder(result, conclusion),
      report.button,
      report.status
    );
    const output = $("<div></div>").appendTo(pane);

    dialog.dialog({
      title: "Uji PACS",
      iconCls: "icon-dicom",
      width: Math.min(760, window.innerWidth - 24),
      height: Math.min(640, window.innerHeight - 24),
      modal: true,
      buttons: [{ text: "Tutup", iconCls: "icon-clear", handler: () => dialog.dialog("close") }],
      onClose: () => dialog.dialog("destroy"),
    });

    const getAccession = () => order.combobox("getValue");
    /** Menjalankan satu langkah; pesannya tampil di bawah tombolnya. */
    async function run(target, text, send) {
      target.status.text("");
      const answer = await withProgress(text, send);
      if (answer) target.status.text(answer.message);
      return answer;
    }

    connection.button.linkbutton({
      text: "Test Koneksi",
      iconCls: "icon-connect",
      onClick: () =>
        run(connection, "Menghubungi router...", () => request("POST", "/simulator/dicom/echo")),
    });
    image.button.linkbutton({
      text: "Kirim Gambar Uji",
      iconCls: "icon-send",
      onClick: () =>
        $.messager.confirm({
          title: "Kirim Gambar Uji",
          ok: "Kirim",
          width: 420,
          msg:
            "Gambar diteruskan router ke server Kemenkes yang diatur <b>di router itu</b>, dan " +
            "<b>tidak bisa dihapus</b>. Pastikan routernya mengarah ke staging.",
          fn: (ok) =>
            ok &&
            run(image, "Mengirim gambar...", () =>
              request("POST", "/simulator/dicom/store", { accession: getAccession() })
            ),
        }),
    });
    study.button.linkbutton({
      text: "Cari ImagingStudy",
      iconCls: "icon-search",
      onClick: async () => {
        const answer = await run(study, "Mencari ImagingStudy...", () =>
          request("GET", `/simulator/dicom/study?${$.param({ accession: getAccession() })}`)
        );
        if (answer?.imagingStudyId) {
          study.status.text(`${answer.message} ID: ${answer.imagingStudyId}`);
        }
      },
    });
    report.button.linkbutton({
      text: "Kirim Hasil Bacaan",
      iconCls: "icon-send",
      onClick: () =>
        $.messager.confirm({
          title: "Kirim Hasil Bacaan",
          ok: "Kirim",
          msg: "Hasil bacaan disimpan di <b>staging</b> dan <b>tidak bisa dihapus</b>.",
          fn: async (ok) => {
            if (!ok) return;
            const answer = await run(report, "Mengirim hasil bacaan...", () =>
              request("POST", "/simulator/dicom/report", {
                accession: getAccession(),
                result: result.textbox("getValue"),
                conclusion: conclusion.textbox("getValue"),
              })
            );
            if (answer) visitResult.render(output, answer, "send");
          },
        }),
    });
    const layout = { width: "100%", labelWidth: 100 };
    result.textbox({ ...layout, label: "Hasil bacaan", multiline: true, height: 72 });
    conclusion.textbox({ ...layout, label: "Kesimpulan" });
    order.combobox({
      ...layout,
      label: "Permintaan",
      editable: false,
      panelHeight: "auto",
      panelMaxHeight: 220,
      valueField: "accession",
      textField: "text",
      formatter: ({ text }) => escapeHtml(text),
      data: orders.map((row) => ({
        accession: row.accession,
        text: `${row.sentAt} - ${row.name || row.code} (${row.accession})`,
      })),
      value: orders[0].accession,
    });
  };
});

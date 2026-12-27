if ($.fn.pagination) {
    $.fn.pagination.defaults.beforePageText = "Hal";
    $.fn.pagination.defaults.afterPageText = "dari {pages}";
    $.fn.pagination.defaults.displayMsg =
        "Menampilkan {from} sampai {to} dari {total} item";
}
if ($.fn.datagrid) {
    $.fn.datagrid.defaults.loadMsg = "Sedang memproses, harap tunggu ...";
}
if ($.fn.treegrid && $.fn.datagrid) {
    $.fn.treegrid.defaults.loadMsg = $.fn.datagrid.defaults.loadMsg;
}
if ($.messager) {
    $.messager.defaults.ok = "Ok";
    $.messager.defaults.cancel = "Batal";
}
$.map(
    [
        "validatebox",
        "textbox",
        "passwordbox",
        "filebox",
        "searchbox",
        "combo",
        "combobox",
        "combogrid",
        "combotree",
        "datebox",
        "datetimebox",
        "numberbox",
        "spinner",
        "numberspinner",
        "timespinner",
        "datetimespinner",
    ],
    function (plugin) {
        if ($.fn[plugin]) {
            $.fn[plugin].defaults.missingMessage = "Kolom ini wajib diisi.";
        }
    }
);
if ($.fn.validatebox) {
    $.fn.validatebox.defaults.rules.email.message =
        "Harap masukkan alamat email yang valid.";
    $.fn.validatebox.defaults.rules.url.message =
        "Harap masukkan URL yang valid.";
    $.fn.validatebox.defaults.rules.length.message =
        "Harap masukkan nilai antara {0} dan {1}.";
    $.fn.validatebox.defaults.rules.remote.message =
        "Harap perbaiki kolom ini.";
}
if ($.fn.calendar) {
    $.fn.calendar.defaults.weeks = ["M", "S", "S", "R", "K", "J", "S"];
    $.fn.calendar.defaults.months = [
        "Jan",
        "Feb",
        "Mar",
        "Apr",
        "Mei",
        "Jun",
        "Jul",
        "Agu",
        "Sep",
        "Okt",
        "Nov",
        "Des",
    ];
}
if ($.fn.datebox) {
    $.fn.datebox.defaults.currentText = "Hari Ini";
    $.fn.datebox.defaults.closeText = "Tutup";
    $.fn.datebox.defaults.okText = "Ok";
}
if ($.fn.datetimebox && $.fn.datebox) {
    $.extend($.fn.datetimebox.defaults, {
        currentText: $.fn.datebox.defaults.currentText,
        closeText: $.fn.datebox.defaults.closeText,
        okText: $.fn.datebox.defaults.okText,
    });
}

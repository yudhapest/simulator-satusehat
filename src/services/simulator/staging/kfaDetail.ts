import type { KfaDetail } from "../../../requests/simulator/kfaRequest";
import type { KfaNamed, KfaProductDetail } from "../shared/kfaCatalog";

type Row = KfaDetail["rows"][number];
/**
 * Mengelompokkan detail KFA. Isian tanpa nilai tetap ditulis "-", supaya terlihat bahwa Kemenkes
 * memang tidak mengisinya. Kelompok yang seluruhnya kosong (mis. ATC pada alkes) tidak ditampilkan.
 */
export function describeProduct(product: KfaProductDetail): Row[] {
  const text = (field: string) => cleanText(product[field]);
  const flag = (field: string) =>
    product[field] === true ? "Ya" : product[field] === false ? "Tidak" : "";
  const amountWithUnit = (value: string, unit: string) => {
    const number = text(value);
    return number && number !== "0" ? `${number} ${text(unit)}`.trim() : "";
  };
  const list = <T>(items: T[] | null | undefined, describe: (item: T) => string) =>
    (items ?? []).map(describe).filter(Boolean).join("\n");

  const groups: [string, [string, string][]][] = [
    [
      "Produk",
      [
        ["Kode KFA", text("kfa_code")],
        ["Nama produk", text("name")],
        ["Nama dagang", text("nama_dagang")],
        ["Jenis", nameWithCode(product.farmalkes_type, false)],
        ["Status", [product.active === false ? "Tidak aktif" : "Aktif", text("state")].join(", ")],
        ["Diperbarui di KFA", text("updated_at")],
        ["Produk umum (template)", nameWithCode(product.product_template)],
        ["Pengganti produk", nameWithCode(product.replacement?.product ?? null)],
        ["Pengganti template", nameWithCode(product.replacement?.template ?? null)],
        ["Label", list(product.tags, (tag) => nameWithCode(tag))],
      ],
    ],
    [
      "Izin dan produsen",
      [
        ["Nomor izin edar (NIE)", text("nie")],
        ["Produsen", text("manufacturer")],
        ["Pendaftar", text("registrar")],
        ["Buatan", text("produksi_buatan")],
        ["Klasifikasi izin", text("klasifikasi_izin")],
      ],
    ],
    [
      "Kandungan dan sediaan",
      [
        [
          "Zat aktif",
          list(product.active_ingredients, (item) =>
            [item?.zat_aktif, item?.kekuatan_zat_aktif, item?.kfa_code && `(${item.kfa_code})`]
              .filter(Boolean)
              .join(" ")
          ),
        ],
        ["Bentuk sediaan", nameWithCode(product.dosage_form)],
        ["Rute pemberian", nameWithCode(product.rute_pemberian)],
        ["Golongan obat", nameWithCode(product.controlled_drug, false)],
        ["Generik", flag("generik")],
        ["RxTerm", text("rxterm")],
      ],
    ],
    [
      "Kelas alat kesehatan",
      [
        ["Jenis", text("med_dev_jenis")],
        ["Kategori", text("med_dev_kategori")],
        ["Subkategori", text("med_dev_subkategori")],
        ["Kelas risiko", text("med_dev_kelas_risiko")],
      ],
    ],
    [
      "Satuan dan kemasan",
      [
        ["Satuan", nameWithCode(product.uom)],
        [
          "Satuan UCUM",
          [cleanText(product.ucum?.cs_code), cleanText(product.ucum?.name)].join(" ").trim(),
        ],
        ["Isi per satuan", text("dose_per_unit")],
        ["Berat bersih", amountWithUnit("net_weight", "net_weight_uom_name")],
        ["Volume", amountWithUnit("volume", "volume_uom_name")],
        [
          "Kemasan",
          list(product.packaging_ids, (pack) =>
            pack.name
              ? [pack.name, pack.kfa_code && `(${pack.kfa_code})`, formatRupiah(pack.pack_price)]
                  .filter(Boolean)
                  .join(" ")
              : ""
          ),
        ],
      ],
    ],
    [
      "Harga dan katalog",
      [
        ["Harga tetap", formatRupiah(product.fix_price)],
        ["Harga eceran tertinggi (HET)", formatRupiah(product.het_price)],
        ["Tayang di LKPP", flag("tayang_lkpp")],
        ["Kode LKPP", text("kode_lkpp")],
        ["Kode HS", text("farmalkes_hscode")],
        ["TKDN", text("score_tkdn")],
        ["BMP", text("score_bmp")],
        ["TKDN + BMP", text("score_tkdn_bmp")],
      ],
    ],
    [
      "Klasifikasi ATC",
      [
        ...[1, 2, 3, 4, 5].map((level): [string, string] => [
          `Tingkat ${level}`,
          nameWithCode(product[`atc_l${level}`] as KfaNamed),
        ]),
        ["Dosis harian (DDD)", nameWithCode(product.atc_ddd as KfaNamed)],
      ],
    ],
    [
      "Informasi klinis",
      [
        ["Dosis pemakaian", list(product.dosage_usage, (dose) => cleanText(dose.display_name))],
        ["Deskripsi", text("description")],
        ["Indikasi", text("indication")],
        ["Peringatan", text("warning")],
        ["Efek samping", text("side_effect")],
      ],
    ],
    [
      "Kode di sistem lain",
      (product.identifier_ids ?? []).map((item): [string, string] => [
        cleanText(item.source_name) || "Tanpa nama",
        [item.code, item.name].filter(Boolean).join(" "),
      ]),
    ],
  ];

  return groups.flatMap(([group, items]) =>
    items.some(([, value]) => value && value !== "0")
      ? items.map(([name, value]) => ({ group, name, value: value || "-" }))
      : []
  );
}

/** "Tablet (BS066)". */
function nameWithCode(item: KfaNamed | undefined, withCode = true): string {
  if (!item?.name) return "";
  const code = item.kfa_code ?? item.code;
  return withCode && code ? `${item.name} (${code})` : item.name;
}

function formatRupiah(value: unknown): string {
  return typeof value === "number" && value > 0 ? `Rp${value.toLocaleString("id-ID")}` : "";
}

const ENTITIES: Record<string, string> = {
  nbsp: " ",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

/** Teks panjang di KFA berupa HTML. Hanya tulisannya yang diambil. */
function cleanText(value: unknown): string {
  if (typeof value === "number") return String(value);
  if (typeof value !== "string") return "";
  return value
    .replace(/<(br|\/p|\/li|\/div|\/h\d|\/tr)\b[^>]*>/gi, "\n")
    .replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&(\w+);/g, (whole, name: string) => ENTITIES[name] ?? whole)
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n\s*/g, "\n")
    .trim();
}

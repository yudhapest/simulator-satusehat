/**
 * Unit: konvensi penamaan dan berkas test project ini (docs/developer/README.md)
 * Cakupan: nama berkas, method service diawali kata kerja, akhiran skema, dan kepala, kategori,
 * serta nama setiap test.
 * Di luar cakupan: nama route (routeNaming).
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import ts from "typescript";

const VERBS =
  /^(check|close|delete|echo|fetch|find|finish|forget|get|list|load|merge|ping|preview|pull|read|record|request|require|save|send|store)(?=[A-Z]|$)/;
const CATEGORY =
  /^\s*\/\/ (Happy Path|Edge Case|Error Handling|External Service|Security|Regression): \S/;

const filesIn = (folder: string) =>
  readdirSync(folder, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.(ts|js)$/.test(file) && !/easyui|\.output/.test(file))
    .map((file) => path.join(folder, file));

/** Semua method di class pada satu berkas. */
function methodsOf(file: string): string[] {
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest);
  return source.statements
    .filter(ts.isClassDeclaration)
    .flatMap(({ members }) => members.filter(ts.isMethodDeclaration))
    .flatMap(({ name }) => (ts.isIdentifier(name) ? [name.text] : []));
}

/** Pelanggaran di satu berkas test, sebagai "<baris>: <masalah>". */
function checkTestFile(source: string): string[] {
  const lines = source.split("\n");
  const header = /^\/\*\*([\s\S]*?)\*\//.exec(source)?.[1] ?? "";
  const missing = [/\* (Unit|Integrasi|E2E): \S/, /\* Cakupan: \S/, /\* Di luar cakupan: \S/].some(
    (pattern) => !pattern.test(header)
  );
  return [
    ...(missing ? ["1: kepala berkas belum lengkap"] : []),
    ...lines.flatMap((line, index) => {
      if (!/^\s*(it|test)\(/.test(line)) return [];
      const name = /["'`]([^"'`]*)/.exec(lines.slice(index, index + 2).join(" "))?.[1] ?? "";
      return [
        ...(CATEGORY.test(lines[index - 1] ?? "") ? [] : [`${index + 1}: tanpa kategori`]),
        ...(/^(harus|(GET|POST|PUT|DELETE) \S+ harus) /.test(name)
          ? []
          : [`${index + 1}: nama tidak diawali "harus"`]),
      ];
    }),
  ];
}

describe("penamaan", () => {
  // Happy Path: satu gaya nama membuat berkas mudah ditebak dari isinya.
  it("harus memakai camelCase untuk nama berkas", () => {
    const wrong = [...filesIn("src"), ...filesIn("public"), ...filesIn("tests")].filter(
      (file) => !/^[a-z][a-zA-Z0-9]*(\.(test|spec|config))?\.(ts|js)$/.test(path.basename(file))
    );
    assert.deepEqual(wrong, []);
  });

  // Regression: `history.stagingVisits()` dulu tidak terbaca sebagai pembacaan database.
  it("harus mengawali method service dengan kata kerja", () => {
    const methods = filesIn("src/services").flatMap((file) =>
      methodsOf(file).map((name) => ({ file, name }))
    );
    assert.ok(methods.length > 30, `${methods.length} method terbaca`);
    assert.deepEqual(
      methods.filter(({ name }) => !VERBS.test(name)),
      []
    );
  });

  // Regression: skema jawaban dulu bercampur antara akhiran Schema dan Response.
  it("harus memakai akhiran Response untuk skema jawaban route", () => {
    const wrong = filesIn("src/routes").flatMap((file) =>
      [...readFileSync(file, "utf8").matchAll(/200: ([\w.()]+)/g)]
        .map((match) => match[1] ?? "")
        .filter((name) => !name.endsWith("Response"))
        .map((name) => `${file}: ${name}`)
    );
    assert.deepEqual(wrong, []);
  });
});

describe("susunan", () => {
  const services = "src/services/simulator";
  const importsOf = (folder: string) =>
    filesIn(folder).flatMap((file) =>
      [...readFileSync(file, "utf8").matchAll(/from "(\.[^"]+)"/g)].map((match) => ({
        file,
        target: path.join(path.dirname(file), match[1] ?? ""),
      }))
    );

  // Regression: `shared/` dulu mengambil tipe dari modul yang memakainya, jadi saling bergantung.
  it("harus membuat shared dan history tidak bergantung pada modul lain", () => {
    const wrong = ["shared", "history"].flatMap((name) =>
      importsOf(`${services}/${name}`).filter(
        ({ target }) =>
          target.startsWith(services) &&
          !target.startsWith(`${services}/${name}`) &&
          !target.startsWith(`${services}/shared`)
      )
    );
    assert.deepEqual(wrong, []);
  });

  // Regression: aturan di service harus bisa diuji tanpa menyalakan server.
  it("harus membuat service tidak bergantung pada route dan plugin", () => {
    const imports = importsOf("src/services");
    assert.ok(imports.length > 50, `${imports.length} import terbaca`);
    assert.deepEqual(
      imports.filter(({ target }) => /^src\/(routes|plugins)\//.test(target)),
      []
    );
  });
});

describe("berkas test", () => {
  // Happy Path: pembaca harus tahu apa yang diuji, apa yang tidak, dan kenapa.
  it("harus punya kepala, kategori, dan nama yang sesuai", () => {
    const wrong = filesIn("tests")
      .filter((file) => /\.(test|spec)\.ts$/.test(file))
      .flatMap((file) =>
        checkTestFile(readFileSync(file, "utf8")).map((problem) => `${file}:${problem}`)
      );
    assert.deepEqual(wrong, []);
  });

  // Error Handling: pemeriksanya sendiri harus menemukan pelanggaran.
  it("harus melaporkan test tanpa kepala, kategori, dan nama yang benar", () => {
    assert.deepEqual(checkTestFile('it("menolak", () => {});'), [
      "1: kepala berkas belum lengkap",
      "1: tanpa kategori",
      '1: nama tidak diawali "harus"',
    ]);
  });
});

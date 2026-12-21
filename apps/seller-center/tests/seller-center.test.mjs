import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
const js = await readFile(new URL("../src/app.js", import.meta.url), "utf8");
const css = await readFile(new URL("../src/styles.css", import.meta.url), "utf8");
test("shell is RTL Arabic and loads split assets", () => {
  assert.match(html, /dir="rtl"/); assert.match(html, /src\/styles\.css/); assert.match(html, /src\/app\.js/);
});
test("all approved sections exist in code", () => {
  for (const s of ["لوحة اليوم","المنتجات","الطلبات","المرتجعات","الفواتير","المالية","الأداء","التحليلات","العروض","الإعلانات","المكافآت","الإعدادات","تسجيل البائع","إكمال الناقص","اكتمال البيانات"])
    assert.ok((html+js).includes(s), s);
});
test("key mechanisms present: EAN match, invoice requests, DAC7, strikes", () => {
  for (const s of ["EAN","DAC7"]) assert.ok((html+js).includes(s), s);
  assert.ok(/فاتورة|فواتير/.test(html+js));
});
test("synthetic only: no external network calls in app code", () => {
  assert.doesNotMatch(js, /fetch\(|XMLHttpRequest|WebSocket/);
  assert.ok(css.length > 5000 && js.length > 20000);
});

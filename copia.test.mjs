import { test } from "node:test";
import assert from "node:assert/strict";
globalThis.location = new URL("https://x/?demo=1"); globalThis.document = { visibilityState: "hidden" }; globalThis.addEventListener = () => {};
const reloj = globalThis.setInterval; globalThis.setInterval = () => 0;
const C = await import("./copia.js");
globalThis.setInterval = reloj;

test("la frase se reconoce aunque cambien mayúsculas, tildes o espacios; las flojas no pasan", () => {
  assert.equal(C.limpiarFrase("  El  Árbol, del-Ñandú! "), "el arbol del nandu");
  assert.ok(C.fraseDebil("hola")); assert.ok(C.fraseDebil("aaaaaaaaaaaaaaaaaaaa")); assert.ok(C.fraseDebil("......................")); assert.ok(!C.fraseDebil("mate con bizcochitos"));
  assert.equal(C.PALABRAS.length, 256); assert.equal(new Set(C.PALABRAS).size, 256); assert.ok(C.PALABRAS.every(p => p === C.limpiarFrase(p)));
  for (let i = 0; i < 50; i++) assert.ok(!C.fraseDebil(C.sugerirFrase()));
});
test("la copia se abre solo con su frase, y no deja ver nada", async () => {
  const sal = crypto.getRandomValues(new Uint8Array(16)), k = await C.crearLlave("Mate con bizcochitos", sal, 1000), dato = { gastos: [{ id: "1", nota: "Anillo 💍", privado: true }] };
  const t = await C.cifrarCopia(dato, k, sal, 1000), s = C.leerSobre(t);
  assert.ok(t.startsWith('{"v":1,')); assert.ok(!/Anillo|gastos/.test(t));
  assert.deepEqual(await C.abrirCopia(s, await C.crearLlave("mate  CON bizcochitos", s.sal, s.vueltas)), dato);
  assert.equal(await C.abrirCopia(s, await C.crearLlave("mate sin bizcochitos", s.sal, s.vueltas)), null);
  s.datos[5] ^= 1; assert.equal(await C.abrirCopia(s, k), null);
  assert.notEqual(await C.cifrarCopia(dato, k, sal, 1000), t);
  await assert.rejects(crypto.subtle.exportKey("raw", k));
  assert.throws(() => C.leerSobre('{"v":2}')); assert.throws(() => C.leerSobre('{"v":1,"it":1e12,"sal":"","iv":"","datos":""}'));
});
test("una copia grande también", async () => {
  const sal = new Uint8Array(16), k = await C.crearLlave("mate con bizcochitos", sal, 1000), dato = { gastos: Array.from({ length: 20000 }, (_, i) => ({ id: crypto.randomUUID(), monto: i })) };
  const t = await C.cifrarCopia(dato, k, sal, 1000); assert.ok(t.length < 2e6); assert.equal((await C.abrirCopia(C.leerSobre(t), k)).gastos.length, 20000);
});

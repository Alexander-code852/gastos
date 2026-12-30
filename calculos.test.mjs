import { test } from "node:test";
import assert from "node:assert/strict";
import * as C from "./calculos.js";
import { leerBackup, fijosPendientes, referenciaRitmo, leerEnlaceAtajo, intercambiarPersonas } from "./logic.js";

const g = (id, fecha, monto, x = {}) => ({ id, fecha, monto, ts: 1, cat: "super", medio: "debito", cuotas: 1, hormiga: false, nota: "", de: "a", pago: "a", ...x });
const f = (id, dia, x = {}) => ({ id, nombre: id, monto: 1000, dia, cat: "servicios", medio: "debito", activo: true, ultimoMes: "2026-10", de: "ab", pago: "a", parte: 50, aPagar: true, ...x });
const visa = { id: "v", ts: Date.parse("2026-01-01"), nombre: "Visa", de: "a", cierre: 24, vence: 5 };

test("tarjeta: cada compra cae en su resumen, también con cierre a fin de mes y vencimiento el mismo mes", () => {
  assert.equal(C.mesDelResumen(visa, "2026-11-24"), "2026-12");
  assert.equal(C.mesDelResumen(visa, "2026-11-25"), "2027-01");
  assert.equal(C.mesDelResumen({ cierre: 5, vence: 20 }, "2026-11-05"), "2026-11");
  assert.equal(C.mesDelResumen({ cierre: 5, vence: 20 }, "2026-12-06"), "2027-01");
  assert.equal(C.mesDelResumen({ cierre: 31, vence: 10 }, "2026-02-28"), "2026-03");
  assert.equal(C.cierreDe(visa, "2026-03"), "2026-02-24");
  assert.equal(C.cierreDe({ cierre: 31, vence: 10 }, "2026-03"), "2026-02-28");
  assert.equal(C.diaDe("2026-02", 31), "2026-02-28");
});
test("tarjeta: las cuotas se reparten entre resúmenes y suman el total", () => {
  const rs = C.resumenesDe(visa, [g("1", "2026-11-20", 100, { cuotas: 3, tarjeta: "v" }), g("2", "2026-11-25", 50, { tarjeta: "v" }), g("3", "2026-11-25", 999), g("4", "2026-11-25", 9, { tarjeta: "otra" })]);
  assert.deepEqual(rs.map(r => [r.k, r.total, r.vence, r.cierra]), [["2026-12", 33.33, "2026-12-05", "2026-11-24"], ["2027-01", 83.33, "2027-01-05", "2026-12-24"], ["2027-02", 33.34, "2027-02-05", "2027-01-24"]]);
  assert.equal(rs[1].lineas.find(l => l.id === "1").cuota, 2);
});
test("tarjeta: elige la única que tiene quien pagó, o la de los últimos cuatro números", () => {
  const amex = { id: "x", de: "a", ultimos: "1111" }, v = { ...visa, ultimos: "4821" }, c = { medio: "credito", pago: "a" };
  assert.equal(C.tarjetaPara([visa], c), "v");
  assert.equal(C.tarjetaPara([visa], { ...c, pago: "b" }), undefined);
  assert.equal(C.tarjetaPara([visa], { ...c, medio: "debito" }), undefined);
  assert.equal(C.tarjetaPara([v, amex], c), undefined);
  assert.equal(C.tarjetaPara([v, amex], { ...c, origen: "Visa Galicia ···4821" }), "v");
  assert.equal(C.tarjetaPara([v], { ...c, origen: "Visa ···9999" }), undefined);
  assert.deepEqual(C.sinTarjeta([g("1", "2026-01-01", 1, { medio: "credito" }), g("2", "2026-01-01", 1, { medio: "credito", tarjeta: "z" }), g("3", "2026-01-01", 1)], visa).map(x => x.id), ["1"]);
});
test("vencimientos: lo pagado, lo salteado y lo automático no aparecen; lo vencido sí", () => {
  const hoy = new Date(2026, 10, 10, 9), ver = (fijos, gastos = [], tarjetas = []) => C.vencimientos({ fijos, gastos, tarjetas }, hoy).map(v => [v.id, v.fecha, v.estado, v.faltan]);
  assert.deepEqual(ver([f("luz", 10), f("gas", 11), f("agua", 5), f("expensas", 20), f("lejos", 21), f("solo", 12, { aPagar: undefined }), f("off", 12, { activo: false, aPagar: false, aMano: true })]),
    [["agua", "2026-11-05", "vencido", -5], ["luz", "2026-11-10", "hoy", 0], ["gas", "2026-11-11", "manana", 1], ["expensas", "2026-11-20", "pronto", 10]]);
  assert.deepEqual(ver([f("luz", 10)], [g("luz:2026-11", "2026-11-09", 5)]), []);
  assert.deepEqual(ver([f("luz", 10, { saltados: ["2026-11"] })]), []);
  assert.deepEqual(ver([f("luz", 1, { ultimoMes: "2026-11" })]), []);
  assert.deepEqual(C.vencimientos({ fijos: [f("luz", 1, { ultimoMes: "2026-10" })], gastos: [], tarjetas: [] }, new Date(2026, 10, 28)).map(v => v.fecha), ["2026-11-01", "2026-12-01"]);
  const gs = [g("1", "2026-10-01", 70, { tarjeta: "v", medio: "credito" })];
  assert.deepEqual(ver([], gs, [visa]), [["v", "2026-11-05", "vencido", -5]]);
  assert.deepEqual(ver([], gs, [{ ...visa, pagados: ["2026-11"] }]), []);
  assert.deepEqual(ver([], gs, [{ ...visa, ts: hoy.getTime() }]), []); // the card was added after that date
});
test("vencimientos: pagar crea un gasto con el mismo id que usaría el automático", () => {
  const x = C.gastoDeFijo(f("luz", 10), "2026-11", { monto: 1234, fecha: "2026-11-09" }, 7);
  assert.deepEqual(x, { id: "luz:2026-11", fijoId: "luz", monto: 1234, cat: "servicios", medio: "debito", cuotas: 1, nota: "luz", fecha: "2026-11-09", hormiga: false, ts: 7, de: "ab", pago: "a", parte: 50 });
  assert.deepEqual(fijosPendientes([f("luz", 1)], new Date(2026, 10, 20)).gastos, []);
  assert.equal(fijosPendientes([f("luz", 1, { aPagar: undefined })], new Date(2026, 10, 20)).gastos[0].id, "luz:2026-11");
  // the pace of the month sets it aside until it is paid
  assert.equal(referenciaRitmo([], [f("luz", 1)], 2026, 10, 5000), 4000);
  assert.equal(referenciaRitmo([{ ...x, monto: 1000 }], [f("luz", 1)], 2026, 10, 5000), 4000);
  assert.equal(referenciaRitmo([], [f("luz", 1, { saltados: ["2026-11"] })], 2026, 10, 5000), 5000);
});
test("viaje: total entero aunque sea en cuotas, quién puso y a quién le toca", () => {
  const v = { id: "w", nombre: "Mar", desde: "2026-01-10", hasta: "2026-01-14", presupuesto: 1000 };
  const r = C.resumenViaje(v, [g("1", "2025-11-01", 600, { viaje: "w", cuotas: 6, de: "ab", parte: 50 }), g("2", "2026-01-11", 100, { viaje: "w", de: "b", pago: "b", cat: "salidas" }), g("3", "2026-01-11", 9)], new Date(2026, 0, 12));
  assert.deepEqual([r.total, r.dias, r.pago, r.toca, r.estado, r.queda, r.porCat], [700, 5, { a: 600, b: 100 }, { a: 300, b: 400 }, "durante", 300, [["super", 600], ["salidas", 100]]]);
  assert.deepEqual(C.viajesEn([v], "2026-01-14").length, 1); assert.deepEqual(C.viajesEn([v], "2026-01-15"), []);
  assert.deepEqual(C.deEsasFechas(v, [g("3", "2026-01-11", 9), g("4", "2026-01-11", 9, { fijoId: "z" }), g("5", "2026-01-15", 9), g("6", "2026-01-12", 9, { viaje: "q" })]).map(x => x.id), ["3"]);
});
test("comentarios: sin leer son solo los del otro, recientes y de algo compartido", () => {
  const cs = [{ id: "1", gasto: "s", de: "b", ts: 1e9 }, { id: "2", gasto: "s", de: "a", ts: 1e9 }, { id: "3", gasto: "p", de: "b", ts: 1e9 }, { id: "4", gasto: "s", de: "b", ts: 1 }, { id: "5", gasto: "s", de: "b", ts: 1e9 - 5 }];
  const gs = [g("s", "2026-01-01", 1, { de: "ab" }), g("p", "2026-01-01", 1)];
  assert.deepEqual(C.noLeidos(cs, gs, new Set(["5"]), "a", 30 * 864e5 + 100).map(c => c.id), ["1"]);
  assert.deepEqual(C.hilo(cs, "s").map(c => c.id), ["4", "5", "1", "2"]);
});
test("hallazgos: solo con datos suficientes, comparando hasta el mismo día", () => {
  const gs = [], add = (mes, cat, montos, x = {}) => montos.forEach((v, i) => gs.push(g(`${mes}${cat}${i}`, `2026-${mes}-0${i + 1}`, v, { cat, ...x })));
  for (const mes of ["08", "09", "10"]) { add(mes, "super", [100, 100, 100]); add(mes, "salidas", [50, 50]); gs.push(g(`tarde${mes}`, `2026-${mes}-28`, 5000, { cat: "salidas" })); }
  add("11", "super", [200, 200, 200]); add("11", "salidas", [50, 50]);
  assert.deepEqual(C.hallazgos(gs, 2026, 10, new Date(2026, 10, 15)), [{ tipo: "sube", cat: "super", pct: 100, dif: 300, meses: 3 }]);
  assert.deepEqual(C.hallazgos(gs, 2026, 10, new Date(2026, 10, 9)), []);
  assert.deepEqual(C.hallazgos(gs, 2026, 11, new Date(2026, 10, 15)), []);
  assert.deepEqual(C.hallazgos(gs.slice(-5), 2026, 10, new Date(2026, 10, 15)), []); // no months to compare
  assert.deepEqual(C.hallazgos(gs, 2026, 10, new Date(2026, 11, 2)).map(x => x.tipo).sort(), ["baja", "menor", "sube"]);
  assert.deepEqual(C.hallazgos([...gs, g("alq", "2026-11-01", 90000, { fijoId: "z", cat: "hogar" }), g("tv", "2026-11-01", 90000, { cuotas: 3, cat: "hogar" })], 2026, 10, new Date(2026, 10, 15)).map(x => x.cat), ["super"]);
});
test("hallazgos: racha de tres meses y hormiga", () => {
  const gs = [["08", 100], ["09", 120], ["10", 150], ["11", 200]].flatMap(([m, v]) => [1, 2, 3].map(i => g(`${m}${i}`, `2026-${m}-0${i}`, v)));
  assert.deepEqual(C.hallazgos([...gs, g("x", "2026-11-04", 10), g("y", "2026-11-04", 10)], 2026, 10, new Date(2026, 10, 15))[0], { tipo: "racha", cat: "super", meses: 3, monto: 620 });
  const h = [1, 2, 3, 4, 5].map(i => g(`h${i}`, `2026-11-0${i}`, 10, { hormiga: true, cat: "cafe" }));
  assert.deepEqual(C.hallazgos(h, 2026, 10, new Date(2026, 10, 15)), [{ tipo: "hormiga", n: 5, monto: 50, promedio: 10 }]);
});
test("resumen de a dos: sin lo privado, quién puso más y metas por moneda", () => {
  const gs = [g("1", "2026-11-01", 100, { de: "ab", parte: 50 }), g("2", "2026-11-02", 40, { de: "ab", parte: 50, pago: "b" }), g("3", "2026-11-02", 7777, { privado: true }), g("4", "2026-10-02", 100, { de: "b", pago: "b", cat: "ropa" })];
  const r = C.resumenDelMes({ gastos: gs, pagos: [], metas: [{ id: "m", nombre: "Mar" }, { id: "u", nombre: "Viaje", moneda: "USD" }], aportes: [{ meta: "m", monto: 5, fecha: "2026-11-03" }, { meta: "u", monto: 9, fecha: "2026-11-03" }, { meta: "borrada", monto: 9, fecha: "2026-11-03" }] }, 2026, 10);
  assert.deepEqual([r.total, r.pct, r.puso, r.pago, r.toca, r.saldo], [140, 40, "a", { a: 100, b: 40 }, { a: 70, b: 70 }, 30]);
  assert.deepEqual([r.suben.map(x => x.cat), r.bajan.map(x => x.cat), r.metas], [["super"], ["ropa"], { pesos: 5, usd: 9, nombres: ["Mar", "Viaje"] }]);
});
test("dicho en voz alta", () => {
  const d = t => { const r = C.leerDicho(t, "a", { a: "Ale", b: "Sol" }); return r && [r.tipo, r.monto, r.nota, r.de, r.cat]; };
  assert.deepEqual(d("Anotar: 4.800 en café"), ["gasto", 4800, "Café", "a", "cafe"]);
  assert.deepEqual(d("Anotá 4800 pesos en el kiosco"), ["gasto", 4800, "Kiosco", "a", "kiosco"]);
  assert.deepEqual(d("12 mil en nafta compartido con Sol"), ["gasto", 12000, "Nafta", "ab", "otros"]);
  assert.deepEqual(d("gasté 2 mil 500 en Coto entre los dos"), ["gasto", 2500, "Coto", "ab", "super"]);
  assert.deepEqual(d("$1.500,50 farmacia de Sol"), ["gasto", 1500.5, "Farmacia", "b", "salud"]);
  assert.deepEqual(d("mil en el chino"), ["gasto", 1000, "Chino", "a", "otros"]);
  assert.deepEqual(d("cobré 50.000 de Juan"), ["ingreso", 50000, "Juan", "a", undefined]);
  assert.deepEqual(d("café 4.800."), ["gasto", 4800, "Café", "a", "cafe"]);
  assert.deepEqual(d("helado"), ["gasto", undefined, "Helado", "a", "otros"]);
  assert.deepEqual(d("un millón"), ["gasto", undefined, "Un millón", "a", "otros"]); // the note keeps it, to be completed by hand
  assert.equal(C.leerDicho("20 dólares en libros", "a").usd, true);
  assert.equal(d("  "), null); assert.equal(d("anotar: "), null);
  assert.ok(C.esDicho("Anotar: 5 en x")); assert.ok(!C.esDicho("Vas a anotar: 5"));
});
test("enlace con datos", () => {
  const e = q => C.leerEnlace(new URLSearchParams(q), "b", { a: "Ale", b: "Sol" });
  assert.deepEqual(e("monto=4.800&nota=Café&de=compartido&guardar=1"), { tipo: "gasto", monto: 4800, nota: "Café", de: "ab", cat: "cafe", guardar: true });
  assert.deepEqual(e("monto=x&nota=Algo&guardar=1"), { tipo: "gasto", nota: "Algo", de: "b", cat: "otros", guardar: false });
  assert.equal(e("monto=1&de=pareja").de, "a"); assert.equal(e("monto=1&de=ale").de, "a"); assert.equal(e("monto=1&tipo=ingreso&de=ab").de, "b");
  assert.equal(e("monto=1&de=").de, "b"); assert.deepEqual(e("nuevo=ingreso"), { tipo: "ingreso", guardar: false });
  assert.equal(e("anotar=300 en pan&guardar=1").monto, 300); assert.equal(e("anotar=pan&guardar=1").guardar, false);
  assert.equal(e("title=hola"), null); assert.equal(e("monto=1e30").monto, undefined);
});
test("copia: lo nuevo se conserva y lo roto queda afuera", () => {
  const r = leerBackup({ version: 7, gastos: [g("1", "2026-01-01", 5, { tarjeta: "v", viaje: "w" })], fijos: [f("luz", 3, { saltados: ["2026-01", "x"] })], tarjetas: [visa, { id: "z", de: "a", cierre: 40, vence: 1 }], viajes: [{ id: "w", nombre: "Mar", desde: "2026-01-01", hasta: "2026-01-02" }, { id: "q", desde: "2026-02-01", hasta: "2026-01-02" }],
    comentarios: [{ id: "c", gasto: "1", de: "a", texto: "hola", ts: 1 }, { id: "d", gasto: "1", de: "zz", texto: "x" }], ajustes: [{ id: "atajo", url: "https://malo.com" }] });
  assert.deepEqual([r.gastos[0].tarjeta, r.gastos[0].viaje, r.fijos[0].aPagar, r.fijos[0].saltados], ["v", "w", true, ["2026-01"]]);
  assert.deepEqual([r.pareja.tarjetas.length, r.pareja.viajes.length, r.pareja.comentarios.length, r.pareja.ajustes.length], [1, 1, 1, 0]);
  const i = intercambiarPersonas({ tarjetas: [visa], comentarios: [{ id: "c", de: "b" }], viajes: [{ id: "w" }] });
  assert.deepEqual([i.tarjetas[0].de, i.comentarios[0].de, i.viajes], ["b", "a", [{ id: "w" }]]);
});
test("enlace del atajo: solo el de iCloud", () => {
  const id = "0123456789abcdef0123456789abcdef";
  assert.equal(leerEnlaceAtajo(` https://www.icloud.com/shortcuts/${id} `), `https://www.icloud.com/shortcuts/${id}`);
  for (const x of ["", "javascript:alert(1)", `http://www.icloud.com/shortcuts/${id}`, `https://www.icloud.com.malo.com/shortcuts/${id}`, `https://www.icloud.com/shortcuts/${id}?x`]) assert.equal(leerEnlaceAtajo(x), "");
});
test("dólares de una meta", () => { assert.equal(C.aDolares(156500, 1565), 100); assert.ok(isNaN(C.aDolares(5, 0))); assert.ok(C.CASAS_META.every(([c]) => c !== "tarjeta")); });

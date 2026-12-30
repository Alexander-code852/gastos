import test from "node:test";
import assert from "node:assert/strict";
import { completar, parteDe, vista, vistaFijos, resumenHogar, resumenCompartido, saldo, pagoParaSaldar, variacionMes, migrarPresupuestos, limitesDe,
  ponerLimite, intercambiarPersonas, fijosParaAnotar, leerHogar, movimientosDelMes, leerBackup, leerCategorias, serieMensual } from "./logic.js";

const g = (o = {}) => ({ id: o.id ?? crypto.randomUUID(), monto: 1000, cat: "super", medio: "debito", cuotas: 1, nota: "", fecha: "2026-12-10", hormiga: false, ts: 1, de: "a", pago: "a", ...o });
const co = (o = {}) => g({ de: "ab", parte: 50, ...o });

test("migration: an old expense belongs to this phone's person, who paid it; nothing else changes", () => {
  const viejo = { id: "1", monto: 1500, cat: "kiosco", medio: "efectivo", cuotas: 1, nota: "x", fecha: "2026-01-02", hormiga: true, ts: 5, usd: 1, cotizacion: 1500, tipoDolar: "blue" };
  const copia = structuredClone(viejo), nuevo = completar(viejo, "a");
  assert.deepEqual(viejo, copia);
  assert.deepEqual(nuevo, { ...copia, de: "a", pago: "a" });
  assert.equal(completar(nuevo, "b"), nuevo); // already complete: never reassigned
});

test("migration: old expenses owe nothing to anybody", () => {
  const gastos = [{ fecha: "2025-01-02", monto: 10, cuotas: 12 }, { fecha: "2026-12-02", monto: 99, cuotas: 1 }].map(x => completar(x, "a"));
  assert.equal(saldo(gastos, [], 2026, 11).neto, 0);
});

test("a shared expense without a split is half and half; a broken owner falls back to this phone's person", () => {
  assert.equal(completar({ de: "ab", pago: "b" }, "a").parte, 50);
  assert.deepEqual(completar({ de: "zz", pago: 3, parte: 20 }, "b"), { de: "b", pago: "b" });
});

test("the two parts always add up to the cent", () => {
  for (const monto of [0.01, 0.03, 100, 48600, 1234.57]) for (const parte of [0, 33, 50, 60, 100])
    assert.equal(Math.round((parteDe(monto, co({ parte }), "a") + parteDe(monto, co({ parte }), "b")) * 100), Math.round(monto * 100));
  assert.equal(parteDe(1000, co({ parte: 60 }), "a"), 600);
  assert.equal(parteDe(1000, g({ de: "b" }), "a"), 0);
});

test("filters: everything, mine with my part of the shared, the partner's, only shared", () => {
  const gastos = [g({ monto: 100 }), g({ de: "b", pago: "b", monto: 200 }), co({ monto: 1000, parte: 60 })];
  const total = q => movimientosDelMes(vista(gastos, q), 2026, 11).reduce((s, x) => s + x.monto, 0);
  assert.deepEqual(["todos", "a", "b", "ab"].map(total), [1300, 700, 600, 1000]);
  assert.equal(movimientosDelMes(vista(gastos, "a"), 2026, 11).find(x => x.de === "ab").entero, 1000);
  assert.deepEqual(resumenHogar(movimientosDelMes(gastos, 2026, 11)), { a: 100, b: 200, ab: 1000, total: 1300 });
});

test("filters reach the monthly series, installments included, without losing cents", () => {
  const gastos = [co({ monto: 100, cuotas: 3, parte: 33 })];
  const a = serieMensual(vista(gastos, "a"), 2027, 1, 3), b = serieMensual(vista(gastos, "b"), 2027, 1, 3);
  const suma = [...a, ...b].reduce((s, x) => s + x.total, 0);
  assert.equal(Math.round(suma * 100), 10000);
});

test("a share of 0% does not show up for that person", () => {
  assert.equal(vista([co({ parte: 0 })], "a").length, 0);
});

test("fixed expenses under a filter count only that person's part", () => {
  const f = [{ id: "f", monto: 1000, de: "ab", pago: "a", parte: 60 }];
  assert.equal(vistaFijos(f, "b")[0].monto, 400);
  assert.equal(vistaFijos(f, "todos")[0].monto, 1000);
});

test("balance: the mockup's numbers", () => {
  const gastos = [co({ monto: 296400 }), co({ monto: 219600, pago: "b" })];
  assert.equal(saldo(gastos, [], 2026, 11).neto, 38400);
  const r = resumenCompartido(gastos, 2026, 11);
  assert.deepEqual([r.total, r.pago, r.toca], [516000, { a: 296400, b: 219600 }, { a: 258000, b: 258000 }]);
  assert.equal(saldo([...gastos, co({ monto: 48600 })], [], 2026, 11).neto, 62700);
});

test("balance: paying something that was only the other one's counts in full, in both directions", () => {
  assert.equal(saldo([g({ de: "b", pago: "a", monto: 700 })], [], 2026, 11).neto, 700);
  assert.equal(saldo([g({ de: "a", pago: "b", monto: 700 })], [], 2026, 11).neto, -700);
});

test("balance: 60/40 split paid by the one with the smaller part", () => {
  assert.equal(saldo([co({ monto: 1000, parte: 60, pago: "b" })], [], 2026, 11).neto, -600);
});

test("balance: earlier months carry over, later months do not count yet", () => {
  const gastos = [co({ monto: 100, fecha: "2026-10-05" }), co({ monto: 40 }), co({ monto: 9999, fecha: "2027-01-01" })];
  assert.deepEqual(saldo(gastos, [], 2026, 11), { neto: 70, compartido: 20, ajeno: 0, anterior: 50, pagado: 0 });
});

test("balance: installments are owed as each one falls due", () => {
  const gastos = [co({ monto: 1200, cuotas: 12, fecha: "2026-11-20" })];
  assert.equal(saldo(gastos, [], 2026, 10).neto, 50);
  assert.equal(saldo(gastos, [], 2026, 11).neto, 100);
  assert.equal(saldo(gastos, [], 2030, 0).neto, 600);
});

test("settling up leaves the balance at zero, whoever owes and even with odd cents", () => {
  for (const gastos of [[co({ monto: 100.01 })], [co({ monto: 333.33, pago: "b", parte: 37 })], [g({ de: "b", pago: "a", monto: 5.55 }), co({ monto: 0.03 })]]) {
    const p = pagoParaSaldar(saldo(gastos, [], 2026, 11).neto);
    assert.ok(p.monto > 0);
    assert.equal(saldo(gastos, [{ id: "p", fecha: "2026-12-29", ...p }], 2026, 11).neto, 0);
    assert.equal(pagoParaSaldar(0), null);
  }
});

test("a payment settled last month stays in the carried-over part", () => {
  const gastos = [co({ monto: 100, fecha: "2026-11-05" })], pagos = [{ de: "b", monto: 50, fecha: "2026-11-30" }];
  assert.deepEqual(saldo(gastos, pagos, 2026, 11), { neto: 0, compartido: 0, ajeno: 0, anterior: 0, pagado: 0 });
});

test("variation: the running month compares up to the same day, a finished one in full", () => {
  const gastos = [g({ fecha: "2026-11-05", monto: 100 }), g({ fecha: "2026-11-28", monto: 900 }), g({ fecha: "2026-12-05", monto: 92 })];
  assert.deepEqual(variacionMes(gastos, 2026, 11, new Date(2026, 11, 10)), { pct: -8, actual: true });
  assert.deepEqual(variacionMes(gastos, 2026, 11, new Date(2027, 0, 10)), { pct: -91, actual: false });
  assert.equal(variacionMes(gastos, 2026, 10, new Date(2026, 11, 10)), null);
});

test("budgets: the old single budget becomes this person's; each limit is its own record", () => {
  const lista = migrarPresupuestos({ total: 800000, hormiga: 0, cat: { super: 100, x: "malo" } }, "a");
  assert.deepEqual(lista, [{ id: "a|total", monto: 800000 }, { id: "a|super", monto: 100 }]);
  assert.deepEqual(limitesDe(lista, "a"), { cat: { super: 100 }, total: 800000 });
  assert.deepEqual(limitesDe(lista, "ab"), { cat: {} });
  assert.deepEqual(migrarPresupuestos(null, "a"), []);
  const con = ponerLimite(lista, "ab", "super", 500);
  assert.equal(limitesDe(con, "ab").cat.super, 500);
  assert.equal(limitesDe(con, "a").cat.super, 100);
  assert.deepEqual(ponerLimite(con, "ab", "super", null), lista);
});

test("joining as the second person swaps places without changing who owes what", () => {
  const col = { gastos: [co({ monto: 1000, parte: 60 }), g({ de: "b", pago: "a", monto: 30 })], pagos: [{ id: "x", de: "b", monto: 5, fecha: "2026-12-01" }],
    presupuestos: [{ id: "a|total", monto: 9 }], reglas: [{ id: "a|coto", clave: "coto", persona: "a", de: "ab", parte: 60 }], ingresos: [{ id: "i", de: "a" }],
    ajustes: [{ id: "hogar", nombres: { a: "Ale", b: "" }, division: 60 }], pendientes: [{ id: "p", pago: "a" }] };
  const antes = structuredClone(col), r = intercambiarPersonas(col);
  assert.deepEqual(col, antes);
  assert.equal(saldo(r.gastos, r.pagos, 2026, 11).neto, -saldo(col.gastos, col.pagos, 2026, 11).neto);
  assert.equal(r.presupuestos[0].id, "b|total");
  assert.deepEqual(r.reglas[0], { id: "b|coto", clave: "coto", persona: "b", de: "ab", parte: 40 });
  assert.deepEqual([r.ingresos[0].de, r.pendientes[0].pago, r.ajustes[0].nombres.b, r.ajustes[0].division], ["b", "b", "Ale", 40]);
  assert.deepEqual(intercambiarPersonas(r), col);
});

test("fixed expenses carry owner and split, and never bring back a deleted one", () => {
  const f = { id: "f", nombre: "Alquiler", monto: 280000, cat: "hogar", medio: "transferencia", dia: 5, activo: true, ultimoMes: "2026-10", de: "ab", pago: "b", parte: 60 };
  const hoy = new Date(2026, 11, 29), r = fijosParaAnotar([f], [], { "f:2026-11": 9 }, hoy);
  assert.deepEqual(r.gastos.map(x => [x.id, x.de, x.pago, x.parte, x.actualizado]), [["f:2026-12", "ab", "b", 60, Date.parse("2026-12-05T12:00:00Z")]]);
  assert.equal(r.fijos[0].ultimoMes, "2026-12");
  assert.equal(fijosParaAnotar([f], [{ id: "f:2026-12" }], {}, hoy).gastos.length, 1);
});

test("household: names are trimmed and a broken split is half and half", () => {
  assert.deepEqual(leerHogar({ nombres: { a: "  Ale " }, division: 400 }), { nombres: { a: "Ale", b: "" }, division: 50 });
  assert.deepEqual(leerHogar(null), { nombres: { a: "", b: "" }, division: 50 });
});

test("backup v5 round-trips everything the couple adds", () => {
  const datos = { app: "gastos-hormiga", version: 5, yo: "b", gastos: [co({ id: "1", parte: 60, auto: true, origen: "Visa ···4821", hora: "18:02" })],
    ingresos: [{ id: "i", monto: 5, concepto: "Sueldo", fecha: "2026-12-01", ts: 1, de: "b" }],
    fijos: [{ id: "f", nombre: "Luz", monto: 10, cat: "servicios", medio: "debito", dia: 3, activo: true, ultimoMes: "2026-11", de: "ab", pago: "a", parte: 50 }],
    presupuestos: [{ id: "ab|total", monto: 9 }], pagos: [{ id: "s", de: "b", monto: 4, fecha: "2026-12-02", ts: 1 }],
    reglas: [{ id: "a|coto", clave: "coto", nombre: "Coto", persona: "a", de: "ab" }],
    pendientes: [{ id: "x", texto: "hola", pago: "b", estado: "pendiente", via: "pegado", recibido: 1 }],
    ajustes: [{ id: "hogar", nombres: { a: "Ale", b: "Sofi" }, division: 60 }], categorias: leerCategorias(null) };
  const r = leerBackup(JSON.parse(JSON.stringify(datos)));
  assert.deepEqual(r.gastos, datos.gastos);
  assert.deepEqual(r.ingresos, datos.ingresos);
  assert.deepEqual(r.fijos, datos.fijos);
  for (const k of ["yo", "presupuestos", "pagos", "reglas", "pendientes", "ajustes"]) assert.deepEqual(r.pareja[k], datos[k], k);
});

test("backups v1 to v4 have no couple data and their expenses come back as they were", () => {
  for (const version of [1, 2, 3, 4]) {
    const r = leerBackup({ version, gastos: [{ id: "1", monto: 100, cat: "super", medio: "mp", fecha: "2025-05-05", ts: 1 }], presupuestos: { total: 5, cat: {} } });
    assert.equal(r.pareja, undefined);
    assert.equal("de" in r.gastos[0], false);
    assert.equal(r.presupuestos.total, 5);
  }
});

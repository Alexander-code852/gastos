import test from "node:test";
import assert from "node:assert/strict";
import { completar, parteIngresos, resumenMeta, leerAlias, leerPersona, leerHogar, leerBackup, fijosParaAnotar, intercambiarPersonas, movimientosDelMes, resumenCompartido, aCSV } from "./logic.js";
import { nuevoPendiente, nuevaRegla, repartir, leerPendiente } from "./bandeja.js";
import { pedidosPara, aBytes } from "./push.js";

const g = (o = {}) => ({ id: o.id ?? crypto.randomUUID(), monto: 1000, cat: "super", medio: "debito", cuotas: 1, nota: "", fecha: "2026-12-10", hormiga: false, ts: 1, de: "a", pago: "a", ...o });
const i = (de, monto, o = {}) => ({ id: crypto.randomUUID(), ts: 1, concepto: "Sueldo", fecha: "2026-12-05", de, monto, ...o });

test("privado: solo lo propio que pagó uno mismo", () => {
  assert.equal(completar(g({ privado: true }), "a").privado, true);
  assert.equal("privado" in completar(g({ privado: true, pago: "b" }), "a"), false);
  assert.equal("privado" in completar(g({ privado: true, de: "ab", parte: 50 }), "a"), false);
});

test("según ingresos: proporcional a los del mes, de los dos lados suma 100", () => {
  assert.deepEqual(parteIngresos([i("a", 900000), i("b", 600000), i("b", 9e9, { fecha: "2026-11-05" })], 2026, 11), { a: 900000, b: 600000, parte: 60 });
  assert.equal(parteIngresos([i("a", 1e9), i("b", 1)], 2026, 11).parte, 99);
});

test("según ingresos: si falta uno no hay porcentaje, y un ingreso privado cuenta como faltante", () => {
  assert.equal(parteIngresos([i("a", 900000)], 2026, 11).parte, null);
  assert.equal(parteIngresos([i("a", 900000), i("b", 600000, { privado: true })], 2026, 11).parte, null);
  // a private extra moves nothing, so the percentage says nothing about it
  assert.equal(parteIngresos([i("a", 500), i("b", 500), i("a", 5000, { privado: true })], 2026, 11).parte, 50);
});

test("fijo según ingresos: el porcentaje se calcula al anotarlo; sin ingresos, mitad", () => {
  const f = { id: "f", nombre: "Alquiler", monto: 1000, cat: "hogar", medio: "debito", dia: 1, activo: true, ultimoMes: "2026-11", de: "ab", pago: "a", parte: 50, porIngresos: true }, hoy = new Date(2026, 11, 29);
  const con = fijosParaAnotar([f], [], {}, hoy, () => 70).gastos[0], sin = fijosParaAnotar([f], [], {}, hoy).gastos[0];
  assert.deepEqual([con.parte, con.porIngresos, sin.parte], [70, true, 50]);
});

test("aviso con regla: usa la división del mes del gasto, salvo que la regla traiga la suya", () => {
  const HOY = new Date(2026, 11, 29, 10), p = leerPendiente(nuevoPendiente("Pagaste $ 4.800 en Coto", "a", "servidor", HOY.getTime()), [], []);
  const con = parte => repartir([p], { gastos: [], reglas: [nuevaRegla(p.comercio, "a", "ab", parte)], division: f => ({ parte: f === "2026-12-29" ? 64 : 0, porIngresos: true }) }).gastos[0];
  assert.deepEqual([con().parte, con().porIngresos], [64, true]);
  assert.deepEqual([con(30).parte, con(30).porIngresos], [30, undefined]);
});

test("metas: cuánto puso cada uno, cuánto falta y cuánto por mes", () => {
  const m = { id: "m", nombre: "Viaje", objetivo: 1000, fecha: "2027-03-10" }, ap = (de, monto, meta = "m") => ({ id: de + monto, meta, de, monto, fecha: "2026-12-01" });
  const r = resumenMeta(m, [ap("a", 300.1), ap("b", 99.9), ap("a", 5000, "otra")], new Date(2026, 11, 29));
  assert.deepEqual([r.a, r.b, r.juntado, r.falta, r.pct, r.meses, r.porMes, r.lista.length], [300.1, 99.9, 400, 600, 40, 3, 200, 2]);
  assert.equal(resumenMeta(m, [ap("a", 1)], new Date(2027, 3, 1)).vencida, true);
  assert.deepEqual((({ falta, pct, porMes }) => [falta, pct, porMes])(resumenMeta(m, [ap("b", 1500)])), [0, 100, undefined]);
  assert.equal(resumenMeta(m, [ap("a", 999.99)]).pct, 99); // never says 100 before it is
});

test("metas: los aportes no son gastos ni cambian el saldo", () => {
  const b = leerBackup({ version: 6, gastos: [g({ de: "ab", parte: 50 })], metas: [{ id: "m", ts: 1, nombre: "V", objetivo: 10 }], aportes: [{ id: "x", ts: 1, meta: "m", de: "b", monto: 7, fecha: "2026-12-01" }] });
  assert.equal(movimientosDelMes(b.gastos, 2026, 11).length, 1);
  assert.equal(resumenCompartido(b.gastos, 2026, 11).total, 1000);
});

test("alias, CBU y CVU: los dígitos de control atrapan un número mal copiado", () => {
  assert.deepEqual(leerAlias(" ale.sol.mp "), { tipo: "alias", valor: "ale.sol.mp" });
  assert.deepEqual(leerAlias("2850590940090418135201"), { tipo: "CBU", valor: "2850590940090418135201" });
  for (const x of ["2850590940090418135202", "2850590840090418135201", "corto", "con espacio", "123456789", "<b>hola</b>", ""]) assert.equal(leerAlias(x), null, x);
});

test("foto: solo una imagen chica incrustada", () => {
  const ok = "data:image/jpeg;base64,AAAA";
  assert.equal(leerPersona({ foto: ok }).foto, ok);
  for (const foto of ["https://x.com/a.jpg", 'data:image/svg+xml;base64,AAAA', 'data:image/png;base64,A") url(x', ok + "A".repeat(40000), 5, undefined]) assert.equal(leerPersona({ foto }).foto, "");
});

test("al unirse como segunda persona, alias, metas y aportes cambian de lugar con su dueño", () => {
  const r = intercambiarPersonas({ ajustes: [{ id: "persona|a", alias: "uno.uno" }, { id: "persona|b", alias: "dos.dos" }], aportes: [{ id: "x", meta: "m", de: "a", monto: 1 }] });
  assert.equal(r.ajustes.find(x => x.id === "persona|b").alias, "uno.uno");
  assert.equal(r.aportes[0].de, "b");
});

test("copia v6: ida y vuelta de lo nuevo", () => {
  const d = { app: "gastos-hormiga", version: 6, yo: "a", gastos: [g({ id: "p", privado: true }), g({ id: "c", de: "ab", parte: 61, porIngresos: true })], ingresos: [i("a", 5, { id: "ii", privado: true })],
    metas: [{ id: "m", ts: 1, nombre: "Viaje", objetivo: 10, fecha: "2027-01-01" }], aportes: [{ id: "x", ts: 1, meta: "m", de: "b", monto: 7, fecha: "2026-12-01" }],
    ajustes: [{ id: "hogar", nombres: { a: "Ale", b: "Sol" }, division: 50, porIngresos: true }, { id: "persona|a", alias: "ale.sol.mp", foto: "" }] };
  const r = leerBackup(structuredClone(d));
  assert.equal(r.gastos.find(x => x.id === "p").privado, true);
  assert.deepEqual((({ parte, porIngresos }) => [parte, porIngresos])(r.gastos.find(x => x.id === "c")), [61, true]);
  assert.equal(r.ingresos[0].privado, true);
  assert.deepEqual(r.pareja.metas, d.metas); assert.deepEqual(r.pareja.aportes, d.aportes);
  assert.equal(leerHogar(r.pareja.ajustes.find(x => x.id === "hogar")).porIngresos, true);
  assert.equal(r.pareja.ajustes.find(x => x.id === "persona|a").alias, "ale.sol.mp");
});

test("la planilla dice cuáles son privados", () => assert.match(aCSV([g({ privado: true })], [], q => q), /privado/));

// ---------- What gets announced ----------
const AHORA = new Date(2026, 11, 29, 12), fila = (x, o = {}) => ({ tabla: "gastos", id: x.id, datos: x, borrado: false, ...o });
const ped = (gastos, presupuestos = [], filas = gastos.map(x => fila(x))) => pedidosPara(filas, { gastos, presupuestos, ahora: AHORA, etiqueta: x => x.toUpperCase() });
const nuevo = (o = {}) => g({ de: "ab", parte: 50, ts: AHORA.getTime() - 1000, fecha: "2026-12-29", ...o });

test("avisos: solo lo compartido, reciente y cargado a mano", () => {
  assert.deepEqual(ped([nuevo({ id: "1" })]), [{ tipo: "gasto", id: "1" }]);
  assert.deepEqual(ped([nuevo({ de: "a" }), nuevo({ fijoId: "f" }), nuevo({ ts: 1 })]), []);
  assert.deepEqual(ped([], [], [{ tabla: "gastos", id: "1", datos: null, borrado: true }, { tabla: "metas", id: "m", datos: { de: "ab" } }]), []);
  assert.deepEqual(ped(Array.from({ length: 5 }, () => nuevo())), [{ tipo: "varios", n: 5 }]);
});

test("avisos: presupuesto compartido superado sí, uno personal no", () => {
  const viejo = nuevo({ id: "1", monto: 900, ts: 1 });
  assert.deepEqual(ped([viejo], [{ id: "ab|total", de: "ab", clave: "total", monto: 800 }, { id: "ab|super", de: "ab", clave: "super", monto: 899 }]),
    [{ tipo: "presupuesto", clave: "total", mes: "2026-12" }, { tipo: "presupuesto", clave: "super", mes: "2026-12", nombre: "SUPER" }]);
  assert.deepEqual(ped([viejo], [{ id: "a|total", de: "a", clave: "total", monto: 1 }]), []);
  assert.deepEqual(ped([viejo], [{ id: "ab|total", de: "ab", clave: "total", monto: 900 }]), []); // exactly on the limit
});

test("la clave de avisos se lee desde base64url", () => assert.deepEqual([...aBytes("-_8")], [251, 255]));

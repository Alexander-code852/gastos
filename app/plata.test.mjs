import { test } from "node:test";
import assert from "node:assert/strict";
import { cuentasPara, saldosDe, conMarca, cobroDe, proximoCobro, porPagar, libre, ritmoDiario, aumentos, recurrentes, acumulado, simular, mejorPlan, leerCompra, listaDeCompras, precioAnterior } from "./plata.js";
import { movimientosDelMes, saldo, leerBackup, intercambiarPersonas, cuotasPendientes } from "./logic.js";
import { resumenesDe } from "./calculos.js";

const hoy = new Date(2027, 0, 14, 21), ayer = new Date(2027, 0, 13, 9).getTime(), despues = ayer + 36e5;
const base = (x = {}) => ({ gastos: [], ingresos: [], pagos: [], fijos: [], tarjetas: [], metas: [], aportes: [], ajustes: [], ...x });
const cta = (id, tipo, de, saldo, x = {}) => ({ id: `cuenta|${id}`, nombre: id, tipo, de, saldo, desde: ayer, ...x });
const g = (x = {}) => ({ id: "g" + Math.random(), ts: despues, monto: 1000, cat: "super", medio: "debito", cuotas: 1, nota: "", fecha: "2027-01-13", de: "a", pago: "a", ...x });
const hay = (S, id) => saldosDe(S, hoy).find(c => c.id === `cuenta|${id}`).hay;

test("cada medio sale de la cuenta que corresponde, y el crédito de ninguna", () => {
  const cs = [cta("mp", "mp", "a", 0), cta("bco", "banco", "a", 0), cta("caja", "efectivo", "ab", 0)];
  assert.equal(cuentasPara(cs, "debito", "a")[0].id, "cuenta|bco");
  assert.equal(cuentasPara(cs, "mp", "a")[0].id, "cuenta|mp");
  assert.equal(cuentasPara(cs, "efectivo", "b")[0].id, "cuenta|caja");
  assert.equal(cuentasPara(cs, "debito", "b").length, 0);
  assert.equal(cuentasPara(cs, "credito", "a").length, 0);
});
test("el saldo baja con gastos nuevos, no con los de antes de anotarlo ni con los de fecha futura", () => {
  const S = base({ ajustes: [cta("bco", "banco", "a", 50000)], gastos: [g(), g({ ts: ayer - 5 }), g({ fecha: "2027-01-10" }), g({ fecha: "2027-01-20" }), g({ medio: "credito" })] });
  assert.equal(hay(S, "bco"), 49000);
});
test("ingresos, pagos entre los dos y traspasos mueven las dos puntas", () => {
  const S = base({ ajustes: [cta("bco", "banco", "a", 1000), cta("mp", "mp", "a", 0), cta("sol", "banco", "b", 500), cta("usd", "dolares", "a", 100), { id: "traspaso|1", ts: despues, fecha: "2027-01-14", sale: "cuenta|bco", entra: "cuenta|mp", monto: 300 }, { id: "traspaso|2", ts: despues, fecha: "2027-01-14", sale: "cuenta|mp", entra: "cuenta|usd", monto: 150, llega: 1 }],
    ingresos: [{ id: "i", ts: despues, fecha: "2027-01-14", de: "a", monto: 70, concepto: "x" }, { id: "j", ts: despues, fecha: "2027-01-14", de: "a", monto: 5, concepto: "x", origen: "Mercado Pago" }], pagos: [{ id: "p", ts: despues, fecha: "2027-01-14", de: "b", monto: 200 }] });
  assert.deepEqual(["bco", "mp", "sol", "usd"].map(c => hay(S, c)), [1000 - 300 + 70 + 200, 300 - 150 + 5, 300, 101]);
});
test("una cuenta elegida a mano manda; si se borró, vuelve a la de siempre", () => {
  const S = base({ ajustes: [cta("bco", "banco", "a", 1000), cta("otro", "banco", "a", 1000, { desde: ayer + 1 })], gastos: [g({ cuenta: "cuenta|otro" }), g({ cuenta: "cuenta|nada", monto: 10 })] });
  assert.equal(hay(S, "otro"), 0); assert.equal(hay(S, "bco"), 990);
});
test("el próximo cobro: por el sueldo anterior, por el día elegido, o a fin de mes", () => {
  const i = (de, fecha, monto, concepto) => ({ id: fecha + de, de, fecha, monto, concepto });
  const S = base({ ingresos: [i("a", "2027-01-05", 1000, "Sueldo"), i("a", "2027-01-10", 9000, "Venta auto"), i("b", "2026-12-28", 900, "Sueldo")] });
  assert.equal(cobroDe(S, "a", hoy).fecha, "2027-02-05");
  assert.deepEqual(proximoCobro(S, "todos", hoy), { fecha: "2027-01-28", cobro: true });
  S.ajustes = [{ id: "plan|a", cobro: 31 }];
  assert.equal(cobroDe(S, "a", hoy).fecha, "2027-01-31");
  assert.deepEqual(proximoCobro(base(), "a", hoy), { fecha: "2027-02-01", cobro: false });
});
const fijo = x => ({ id: "f", nombre: "Luz", monto: 100, cat: "servicios", medio: "debito", dia: 20, activo: true, ultimoMes: "2026-12", de: "ab", pago: "a", parte: 50, ...x });
test("por pagar junta los de a mano, los que se debitan y el resumen, sin contar dos veces lo de la tarjeta", () => {
  const S = base({ fijos: [fijo(), fijo({ id: "m", nombre: "Gas", activo: false, aPagar: true, dia: 16 }), fijo({ id: "t", medio: "credito" }), fijo({ id: "feb", dia: 1 }), fijo({ id: "b", pago: "b" }), fijo({ id: "ya", ultimoMes: "2027-01" })],
    tarjetas: [{ id: "v", ts: 1, nombre: "Visa", de: "a", cierre: 8, vence: 18 }], gastos: [g({ medio: "credito", tarjeta: "v", fecha: "2027-01-02", monto: 500 })] });
  assert.deepEqual(porPagar(S, "a", hoy, "2027-02-01").map(x => [x.id, x.fecha, x.monto]), [["m", "2027-01-16", 100], ["v", "2027-01-18", 500], ["f", "2027-01-20", 100]]);
  assert.equal(porPagar(S, "todos", hoy, "2027-02-01").length, 4);
});
test("libre: cuentas menos pagos y metas apartadas, y la línea termina donde dice", () => {
  const S = base({ ajustes: [cta("bco", "banco", "a", 10000), cta("caja", "efectivo", "ab", 1000), cta("usd", "dolares", "a", 50)], fijos: [fijo()], metas: [{ id: "m", objetivo: 9, enCuentas: true }, { id: "n", objetivo: 9 }], aportes: [{ meta: "m", de: "a", monto: 200 }, { meta: "n", de: "a", monto: 999 }, { meta: "m", de: "b", monto: 50 }],
    gastos: Array.from({ length: 10 }, (_, i) => g({ ts: ayer - 1, fecha: `2027-01-${String(i + 1).padStart(2, "0")}`, monto: 30 })) });
  const r = libre(S, "a", hoy);
  assert.equal(r.total, 10500); assert.equal(r.apartado, 200); assert.equal(r.falta, 100); assert.equal(r.libre, 10200); assert.equal(r.dolares, 50);
  assert.equal(r.dias, 18); assert.equal(r.porDia, 566);
  assert.ok(Math.abs(r.despues.at(-1).v - r.llega) < .5);
  assert.equal(r.antes.at(-1).v, 10300); assert.equal(r.antes.length, 14); assert.equal(r.antes[0].v, 10300 + 30 * 9);
  assert.equal(libre(S, "todos", hoy).total, 11000);
  assert.equal(libre(base(), "a", hoy), null);
});
test("el ritmo no sale de tres días de uso, y un pago enorme no es costumbre", () => {
  assert.equal(ritmoDiario([g({ fecha: "2027-01-13" })], ["a"], hoy), null);
  const l = [3, 4, 5, 6, 7].map(d => g({ fecha: `2027-01-0${d}`, monto: 120 }));
  assert.equal(ritmoDiario([...l, g({ fecha: "2027-01-03", monto: 90000 })], ["a"], hoy), 50);
});
test("aumentos y gastos que se repiten", () => {
  const m = (mes, monto) => g({ fijoId: "f", fecha: `2026-${mes}-20`, monto });
  assert.deepEqual(aumentos([m("11", 100), m("12", 114)], [fijo({ monto: 114 })]), { f: 14 });
  assert.deepEqual(aumentos([m("11", 100), m("12", 100)], [fijo({ monto: 120 })]), { f: 20 });
  assert.deepEqual(aumentos([m("11", 100), m("12", 100)], [fijo()]), {});
  const n = ["10", "11", "12"].map(x => g({ nota: "Netflix", fecha: `2026-${x}-07`, monto: 9000 }));
  assert.equal(recurrentes(n, [], hoy)[0].dia, 7);
  assert.equal(recurrentes(n, [fijo({ nombre: "netflix" })], hoy).length, 0);
  assert.equal(recurrentes([...n, g({ nota: "Netflix", fecha: "2026-11-20" })], [], hoy).length, 0);
});
test("acumulado por día", () => assert.deepEqual(acumulado([{ fecha: "2027-01-01", monto: 5 }, { fecha: "2027-01-03", monto: 2 }], 2027, 0, 4), [5, 5, 7, 7]));
test("simular una compra: avisa el peor mes y propone más cuotas", () => {
  const S = base({ ingresos: [{ de: "a", fecha: "2026-12-01", monto: 1000 }], fijos: [fijo({ monto: 400 })], gastos: [g({ fecha: "2026-12-03", monto: 200 }), g({ fecha: "2026-12-03", monto: 600, cuotas: 3, medio: "credito" })] });
  const r = simular(S, "a", hoy, { monto: 600, cuotas: 3 });
  assert.deepEqual(r.meses.slice(0, 4).map(m => m.queda), [0, 200, 200, 400]);
  assert.equal(r.peor.k, "2027-02"); assert.equal(r.estado, "justo");
  assert.equal(simular(S, "a", hoy, { monto: 600, cuotas: 1 }).estado, "no");
  assert.equal(mejorPlan(S, "a", hoy, 600, 3).cuotas, 6);
  assert.equal(simular(S, "a", hoy, { monto: 600, cuotas: 3, cuota: 250 }).recargo, 150);
  assert.equal(simular(base(), "a", hoy, { monto: 1 }), null);
});
test("lista de compras", () => {
  assert.deepEqual(leerCompra("leche 1.800"), { texto: "Leche", precio: 1800 });
  assert.deepEqual(leerCompra("Leche, 2"), { texto: "Leche, 2" });
  assert.equal(leerCompra("  "), null);
  const S = base({ ajustes: [{ id: "compra|1", texto: "Café", precio: 900, ts: 1, hecho: true }, { id: "compra|2", texto: "Yerba", ts: 2 }, { id: "compra|3", texto: "yerba", precio: 50, comprado: 5, ts: 0 }] });
  const l = listaDeCompras(S);
  assert.deepEqual([l.faltan.map(x => x.texto), l.total, l.sinPrecio], [["Yerba", "Café"], 900, 1]);
  assert.equal(precioAnterior(S, "Yérba"), 50);
});
test("una compra que ya venía pagándose solo cuenta las cuotas que faltan", () => {
  const c = g({ monto: 1200, cuotas: 12, previas: 4, medio: "credito", tarjeta: "v", fecha: "2026-09-05", de: "ab", parte: 50 });
  assert.equal(movimientosDelMes([c], 2026, 11).length, 0);
  assert.equal(movimientosDelMes([c], 2027, 0)[0].cuota, 5);
  assert.equal(saldo([c], [], 2027, 0).neto, 50);
  assert.equal(cuotasPendientes([c], hoy).length, 7);
  assert.equal(resumenesDe({ id: "v", cierre: 20, vence: 28 }, [c]).length, 8);
});
test("la copia conserva cuentas, cuotas previas y lista; y cambiar de lugar también las cambia", () => {
  const ajustes = [cta("bco", "banco", "a", 0), { id: "cuenta|mal", tipo: "x" }, { id: "compra|1", texto: "Pan", de: "a", ts: 1 }, { id: "plan|a", cobro: 5 }];
  const r = leerBackup({ version: 7, yo: "a", gastos: [g({ cuotas: 12, previas: 3, cuenta: "cuenta|bco" })], ajustes });
  assert.equal(r.gastos[0].previas, 3); assert.equal(r.gastos[0].cuenta, "cuenta|bco");
  assert.deepEqual(r.pareja.ajustes.map(x => x.id), ["cuenta|bco", "compra|1", "plan|a"]);
  const v = intercambiarPersonas({ ajustes: r.pareja.ajustes }).ajustes;
  assert.equal(v[0].de, "b"); assert.equal(v[2].id, "plan|b");
});

test("un gasto de una cuenta que solo ve uno no se descuenta de otra en el teléfono de la pareja", () => {
  const visible = cta("bco", "banco", "a", 1000), oculta = cta("mia", "mp", "a", 500, { privado: true }), cuenta = conMarca([visible, oculta], null, "mp", "a");
  assert.equal(conMarca([visible, oculta], null, "debito", "a"), undefined);
  const gastos = [g({ medio: "transferencia", cuenta: conMarca([visible, oculta], "cuenta|mia", "transferencia", "a"), monto: 100 }), g({ medio: "mp", cuenta, monto: 50 })];
  const mio = base({ ajustes: [visible, oculta], gastos }), suyo = base({ ajustes: [visible], gastos });
  assert.deepEqual([hay(mio, "bco"), hay(mio, "mia")], [1000, 350]);
  assert.equal(hay(suyo, "bco"), 1000);
});

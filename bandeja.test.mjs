import { test } from "node:test";
import assert from "node:assert/strict";
import { categoriaDe, leerPendiente, nuevoPendiente, pendientesDeResumen, reglaPara, nuevaRegla, costumbre, gastoDePendiente, repartir, yaAnotados, compraEnCuotas } from "./bandeja.js";
import { leerMovimientos } from "./avisos.js";

const HOY = new Date(2026, 11, 29, 10, 0);
const aviso = (texto, gastos = [], pendientes = [], pago = "a") => leerPendiente(nuevoPendiente(texto, pago, "servidor", HOY.getTime()), gastos, pendientes);
const gasto = (id, comercio, de, fecha = "2026-12-01", extra = {}) => ({ id, ts: 1, monto: 100, cat: "otros", medio: "debito", cuotas: 1, nota: comercio, fecha, de, pago: "a", ...extra });
const vacio = { gastos: [], reglas: [] };

test("un aviso claro queda listo para resolver", () => {
  const p = aviso("Pagaste $ 4.800 en Café Martínez");
  assert.equal(p.monto, 4800);
  assert.match(p.comercio, /Caf. Mart.nez/i);
  assert.deepEqual([p.fecha, p.tipo, p.leido, p.estado, p.pago], ["2026-12-29", "consumo", true, "pendiente", "a"]);
});

test("resolver un aviso crea el gasto de quien pagó, con id propio del aviso", () => {
  const p = aviso("Pagaste $ 27.400 en Rappi"), g = gastoDePendiente(p, { de: "ab", parte: 60, cat: "delivery", hormiga: false });
  assert.deepEqual([g.id, g.monto, g.de, g.pago, g.parte, g.auto, g.cuotas], [`p:${p.id}`, 27400, "ab", "a", 60, true, 1]);
  assert.equal("parte" in gastoDePendiente(p, { de: "a", cat: "delivery" }), false);
});

test("lo que no se entiende llega igual, con su texto, y no se anota solo", () => {
  const p = aviso("Hola, mañana paso a las 8");
  assert.equal(p.texto, "Hola, mañana paso a las 8");
  assert.equal(p.estado, "pendiente");
  assert.equal(gastoDePendiente(p, { de: "a", cat: "otros" }), null);
});

test("un código de seguridad no queda guardado", () => {
  for (const t of ["Tu código de seguridad es 482913. No lo compartas.", "Usá el código 482 913 para ingresar", "482913 es tu código de verificación"]) {
    const p = aviso(t);
    assert.equal(p.tipo, "desconocido", t);
    assert.doesNotMatch(p.texto, /482|913/, t);
  }
});

test("una compra en cuotas avisada una vez se guarda entera, y el resumen no la repite", () => {
  const p = aviso("Compra aprobada por $ 30.000 en 3 cuotas en FRAVEGA con tu Visa terminada en 4821");
  assert.equal(compraEnCuotas(p), 3);
  const g = gastoDePendiente(p, { de: "a", cat: "hogar" });
  assert.deepEqual([g.monto, g.cuotas, g.medio], [30000, 3, "credito"]);
  const lista = yaAnotados([g], [{ ...p, estado: "anotado" }]);
  assert.deepEqual(lista.map(x => [x.monto, x.cuotas.nro]), [[10000, 1], [10000, 2], [10000, 3]]);
  const { movimientos } = leerMovimientos("29/12/2026 FRAVEGA Cuota 02/03 10.000,00", HOY);
  assert.equal(movimientos.length, 1);
  const r = pendientesDeResumen(movimientos, "a", [g], [{ ...p, estado: "anotado" }], HOY.getTime());
  assert.equal(r.pendientes.filter(x => !x.posible).length, 0);
});

test("una cuota de un resumen es un solo pago, en el mes que toca", () => {
  const p = { ...aviso("Pagaste $ 10.000 en Fravega"), via: "resumen", fecha: "2026-10-31", cuotas: { nro: 2, total: 3 } };
  const g = gastoDePendiente(p, { de: "a", cat: "hogar" });
  assert.deepEqual([g.monto, g.cuotas, g.fecha], [10000, 1, "2026-11-30"]);
  assert.match(g.nota, /cuota 2\/3/);
});

test("el mismo aviso dos veces avisa que puede estar repetido, y no lo anota la regla", () => {
  const a = aviso("Pagaste $ 9.000 en Coto"), b = aviso("Pagaste $ 9.000 en Coto", [], [a]);
  assert.equal(a.posible, undefined);
  assert.equal(b.posible.id, a.id);
  const r = repartir([b], { ...vacio, reglas: [nuevaRegla("Coto", "a", "ab", 50)] });
  assert.equal(r.gastos.length, 0);
  assert.equal(r.pendientes[0].estado, "pendiente");
});

test("importar dos veces el mismo resumen no repite nada", () => {
  const csv = "Fecha,Descripción,Importe\n10/12/2026,COTO,48600\n12/12/2026,YPF,35000", { movimientos } = leerMovimientos(csv, HOY);
  const uno = pendientesDeResumen(movimientos, "a", [], [], HOY.getTime());
  assert.equal(uno.pendientes.length, 2);
  const dos = pendientesDeResumen(movimientos, "a", [], uno.pendientes, HOY.getTime());
  assert.deepEqual([dos.pendientes.length, dos.repetidos.length], [0, 2]);
});

test("con una regla se anota solo, con su reparto; sin regla, espera", () => {
  const r = repartir([aviso("Pagaste $ 5.000 en Coto"), aviso("Pagaste $ 700 en Kiosco Pepe")], { ...vacio, reglas: [nuevaRegla("Coto", "a", "ab", 60)] });
  assert.deepEqual(r.gastos.map(g => [g.monto, g.de, g.parte, g.cat]), [[5000, "ab", 60, "super"]]);
  assert.deepEqual(r.pendientes.map(p => p.estado), ["anotado", "pendiente"]);
});

test("ingresos, rechazos y dólares sin cotización nunca se anotan solos", () => {
  const reglas = [nuevaRegla("Coto", "a", "ab"), nuevaRegla("Netflix", "a", "a")];
  const r = repartir([aviso("Tu compra de $ 5.000 en Coto fue rechazada"), aviso("Pagaste US$ 10 en Netflix")], { ...vacio, reglas });
  assert.equal(r.gastos.length, 0);
  const con = repartir([aviso("Pagaste US$ 10 en Netflix")], { ...vacio, reglas, cotizacion: 1900 });
  assert.deepEqual([con.gastos[0].monto, con.gastos[0].usd], [19000, 10]);
});

test("la regla personal es de cada uno; la compartida sirve a los dos", () => {
  const p = aviso("Pagaste $ 1.000 en Spotify", [], [], "b");
  assert.equal(reglaPara([nuevaRegla("Spotify", "a", "a")], p), null);
  assert.equal(reglaPara([nuevaRegla("Spotify", "a", "ab")], p).de, "ab");
  assert.equal(reglaPara([nuevaRegla("Spotify", "a", "ab"), nuevaRegla("Spotify", "b", "b")], p).de, "b");
});

test("la costumbre cuenta respuestas iguales seguidas, desde la última", () => {
  const gs = [gasto("1", "Coto", "a", "2026-12-01"), gasto("2", "Coto", "ab", "2026-12-02"), gasto("3", "COTO", "ab", "2026-12-03"), gasto("4", "Coto", "a", "2026-12-04", { fijoId: "f" })];
  assert.deepEqual(costumbre(gs, "Coto", "a"), { de: "ab", veces: 2 });
  assert.equal(costumbre(gs, "Coto", "b"), null);
});

test("la categoría sale primero de tu historial", () => {
  assert.equal(categoriaDe([], "YPF Av. Mitre"), "transporte");
  assert.equal(categoriaDe([], "Café Martínez"), "cafe");
  assert.equal(categoriaDe([], "Lo de Marta"), "otros");
  assert.equal(categoriaDe([gasto("1", "YPF Av. Mitre", "a", "2026-12-01", { cat: "comida" })], "YPF Av. Mitre"), "comida");
});

import test from "node:test";
import assert from "node:assert/strict";
import { parsearAviso, leerMovimientos } from "./avisos.js";
import { leerPendiente, nuevoPendiente, pendientesDeResumen, repartir, motivoCobro, esPersona, reglaIgnorar, reglaPara, ingresoDePendiente, yaCobrados } from "./bandeja.js";
import { leerBackup, repetirIngresos, intercambiarPersonas, parteIngresos } from "./logic.js";

const HOY = new Date(2026, 11, 29, 10), lee = t => parsearAviso(t, HOY);
const pend = (t, { pendientes = [], ingresos = [], pagos = [], gastos = [], pago = "a" } = {}) => leerPendiente(nuevoPendiente(t, pago, "servidor", HOY.getTime()), gastos, pendientes, { ingresos, pagos });
const info = (o = {}) => ({ mio: "Ale", suyo: "Sol", alias: "", deuda: 0, reglas: [], ...o });
const va = (ps, { solos = true, privado = null, ...o } = {}) => repartir([ps].flat(), { gastos: [], reglas: [], cobros: { solos, privado, de: () => info(o) }, ts: 7 });

test("cobro claro: monto, quién lo mandó, fecha y hora", () => {
  for (const [t, monto, de] of [["Recibiste $ 5.000 de Juan Pérez", 5000, "Juan Pérez"], ["Juan Pérez te transfirió $ 5.000", 5000, "Juan Pérez"], ["Transferencia recibida por $ 5.000 de JUAN PEREZ CUIT 20-12345678-9", 5000, "Juan Perez"],
    ["¡Recibiste una transferencia!\nMonto: $ 20.000\nRemitente: PEDRO GOMEZ\nFecha: 28/12/2026", 20000, "Pedro Gomez"], ["Hola Ale, María de los Ángeles Gómez te transfirió $ 12.500,50. Saldo disponible: $ 90.000", 12500.5, "María de los Ángeles Gómez"],
    ["Acreditación de haberes por $ 1.250.000", 1250000, "Sueldo"], ["Depósito de haberes ACME SA $ 980.000", 980000, "Sueldo"], ["Se acreditó $ 5.000 en tu cuenta sueldo", 5000, ""], ["Cobraste $ 8.000 con QR", 8000, ""], ["Te depositaron $ 30.000. Motivo: alquiler", 30000, "Alquiler"]]) {
    const r = lee(t);
    assert.deepEqual([r.tipo, r.cobro, r.monto, r.comercio], ["ingreso", "claro", monto, de], t);
  }
  assert.deepEqual([lee("Recibiste $ 5.000 de Ana el 27/12 a las 14:32").fecha, lee("Recibiste $ 5.000 de Ana el 27/12 a las 14:32").hora], ["2026-12-27", "14:32"]);
});

test("lo que parece un cobro y no lo es nunca queda como claro", () => {
  for (const t of ["Tu pago de $ 5.000 a Edenor fue acreditado", "Tu transferencia de $ 5.000 a Juan Pérez fue acreditada", "Recibiste una solicitud de dinero de Juan por $ 5.000", "Recibiste un cupón de $ 2.000", "Acreditación estimada de tu venta $ 9.000",
    "Recibiste una transferencia de Juan", "Recibiste $ 5.000 de Ana y $ 3.000 de Luis", "Se acreditó el pago de tu tarjeta por $ 9.000", "Vas a recibir $ 5.000 de Juan. Transferencia recibida"]) assert.notEqual(lee(t).cobro, "claro", t);
  for (const t of ["Recibiste una transferencia entre cuentas propias por $ 50.000", "Se acreditó el rescate de tu fondo común por $ 80.000", "Se acreditó tu plazo fijo por $ 80.000"]) assert.equal(lee(t).cobro, "propia", t);
  assert.equal(lee("Acreditamos tu préstamo de $ 500.000").cobro, "prestamo");
});

test("devoluciones y reintegros siguen sin ser ingreso ni gasto", () => {
  for (const t of ["Recibiste una devolución de $ 900 de Coto", "Te reintegramos $ 700", "Se acreditó un reintegro de $ 300"]) {
    assert.equal(lee(t).tipo, "devolucion", t);
    const r = va(pend(t));
    assert.deepEqual([r.ingresos.length, r.gastos.length, r.pendientes[0].estado], [0, 0, "pendiente"]);
  }
});

test("un cobro claro se anota solo, para quien lo recibió, sin tocar los gastos", () => {
  const p = pend("Recibiste $ 5.000 de Juan Pérez", { pago: "b" }), r = va(p);
  assert.deepEqual(r.ingresos, [{ id: `p:${p.id}`, ts: 7, monto: 5000, concepto: "Juan Pérez", fecha: "2026-12-29", de: "b", auto: true }]);
  assert.deepEqual([r.gastos.length, r.pendientes[0].estado, r.pendientes[0].solo], [0, "anotado", true]);
});

test("apagado, todo cobro espera respuesta", () => assert.deepEqual([va(pend("Recibiste $ 5.000 de Juan Pérez"), { solos: false }).ingresos.length, va(pend("Recibiste $ 5.000 de Juan Pérez"), { solos: false }).pendientes[0].estado], [0, "pendiente"]));

test("plata de la pareja: por el nombre, el alias o un monto parecido a la deuda", () => {
  const m = (t, o) => motivoCobro(pend(t), info(o));
  assert.equal(m("Recibiste $ 5.000 de SOL MARTINA RUIZ"), "pareja");
  assert.equal(m("Recibiste $ 5.000 de Marta desde el alias sol.ruiz.mp", { alias: "sol.ruiz.mp" }), "pareja");
  assert.equal(m("Recibiste $ 38.000 de Juan Pérez", { deuda: 38400 }), "pareja");
  assert.equal(m("Recibiste $ 30.000 de Juan Pérez", { deuda: 38400 }), "");
  assert.equal(m("Recibiste $ 38.400 de Juan Pérez", { deuda: -38400 }), ""); // I am the one who owes
  assert.equal(m("Acreditación de haberes por $ 38.400", { deuda: 38400 }), "");
  assert.equal(va(pend("Recibiste $ 5.000 de Sol Ruiz")).ingresos.length, 0);
});

test("reconocer a una persona por su nombre guardado", () => {
  assert.ok(esPersona("RUIZ SOL MARTINA", "Sol") && esPersona("ALEJANDRO GOMEZ", "Ale") && esPersona("Gómez, Ana María", "Ana Gomez"));
  assert.ok(!esPersona("Consolación Ruiz", "Sol") && !esPersona("Juan Gomez", "Ana Gomez") && !esPersona("Juan", "") && !esPersona("", "Sol") && !esPersona("J Perez", "J"));
});

test("plata propia, préstamos, dólares y sin monto: a revisar con su motivo", () => {
  for (const [t, m] of [["Recibiste $ 5.000 de ALEJANDRO GOMEZ", "propia"], ["Se acreditó el rescate de tu fondo común por $ 80.000", "propia"], ["Acreditamos tu préstamo de $ 500.000", "prestamo"], ["Recibiste US$ 100 de John Smith", "dolares"], ["Recibiste una transferencia de Juan", "monto"], ["Recibiste un cupón de $ 2.000", "dudoso"]]) {
    assert.equal(motivoCobro(pend(t), info()), m, t);
    assert.equal(va(pend(t)).ingresos.length, 0, t);
  }
});

test("no anotar los de este remitente: se descarta solo, y no afecta a los gastos ni a la otra persona", () => {
  const p = pend("Recibiste $ 5.000 de Ale Gómez"), r = reglaIgnorar(p.comercio, "a"), otro = pend("Recibiste $ 9.000 de ALE GOMEZ");
  assert.equal(va(otro, { reglas: [r] }).pendientes[0].estado, "descartado");
  assert.equal(motivoCobro({ ...otro, pago: "b" }, info({ mio: "Sol", suyo: "Beto", reglas: [r] })), "");
  assert.equal(reglaPara([r], { comercio: "Ale Gómez", pago: "a" }), null);
  assert.equal(leerBackup({ version: 6, gastos: [], reglas: [r] }).pareja.reglas.length, 1);
  assert.deepEqual((({ id, persona, de }) => [id, persona, de])(intercambiarPersonas({ reglas: [r] }).reglas[0]), ["b|cobro|alegomez", "b", "no"]);
});

test("el mismo cobro dos veces: el segundo pregunta", () => {
  const a = { ...pend("Recibiste $ 5.000 de Juan Pérez"), estado: "anotado" };
  const b = pend("Transferencia recibida por $ 5.000 de JUAN PEREZ", { pendientes: [a], ingresos: [ingresoDePendiente(a)] });
  assert.equal(b.posible.nivel, "seguro");
  assert.deepEqual([motivoCobro(b, info()), va(b).ingresos.length], ["repetido", 0]);
  assert.equal(pend("Se acreditó $ 5.000 en tu cuenta", { pendientes: [a] }).posible.nivel, "posible"); // the SMS that does not say who
  assert.ok(pend("Acreditación de haberes por $ 900.000", { ingresos: [{ id: "x", monto: 900000, concepto: "Sueldo", fecha: "2026-12-28", de: "a" }] }).posible); // typed by hand
  assert.ok(pend("Recibiste $ 700 de Juan", { pagos: [{ id: "g", de: "b", monto: 700, fecha: "2026-12-29" }] }).posible); // already settled by hand
});

test("un gasto y un cobro por el mismo monto no son repetidos, ni los de la otra persona", () => {
  const gasto = { id: "g", monto: 5000, cuotas: 1, nota: "Juan Pérez", fecha: "2026-12-29" };
  assert.equal(pend("Recibiste $ 5.000 de Juan Pérez", { gastos: [gasto] }).posible, undefined);
  assert.equal(pend("Pagaste $ 5.000 en Juan Pérez", { pendientes: [{ ...pend("Recibiste $ 5.000 de Juan Pérez"), estado: "anotado" }] }).posible, undefined);
  assert.equal(yaCobrados({ ingresos: [{ id: "x", monto: 1, concepto: "y", fecha: "2026-12-29", de: "b" }] }, "a").length, 0);
});

const CSV = "Fecha;Concepto;Débito;Crédito\n26/12/2026;COMPRA DEBITO COTO;5.000,00;\n26/12/2026;TRANSFERENCIA RECIBIDA DE JUAN PEREZ;;20.000,00\n27/12/2026;ACREDITACION HABERES;;900.000,00\n27/12/2026;TRANSF CUENTAS PROPIAS;;70.000,00\n27/12/2026;FARMACITY;;1.000,00\n28/12/2026;DEVOLUCION COTO;;500,00\n28/12/2026;RESCATE FCI;;8.000,00";
test("resumen: los cobros claros se anotan; cuentas propias y créditos sin explicación, a revisar; devoluciones, afuera", () => {
  const r = leerMovimientos(CSV, HOY);
  assert.deepEqual(r.ingresos.map(x => [x.comercio, x.monto, x.cobro]), [["Juan Perez", 20000, "claro"], ["Sueldo", 900000, "claro"], ["Cuentas Propias", 70000, "propia"], ["Farmacity", 1000, "dudoso"], ["Rescate Fci", 8000, "propia"]]);
  assert.deepEqual([r.movimientos.length, r.omitidos.length], [1, 1]);
  const ps = pendientesDeResumen([...r.movimientos, ...r.ingresos], "a", [], [], HOY.getTime()).pendientes, x = va(ps);
  assert.deepEqual([x.ingresos.map(i => i.monto), x.pendientes.filter(p => p.estado === "pendiente").length], [[20000, 900000], 4]);
});

test("resumen después del aviso, y el mismo resumen otra vez, no duplican", () => {
  const { movimientos, ingresos } = leerMovimientos(CSV, HOY), todo = [...movimientos, ...ingresos], a = { ...pend("Recibiste $ 20.000 de Juan Perez el 26/12"), estado: "anotado" };
  const r = pendientesDeResumen(todo, "a", [], [a], HOY.getTime(), { ingresos: [ingresoDePendiente(a)] });
  assert.deepEqual([r.pendientes.length, r.repetidos.length], [5, 1]);
  assert.equal(pendientesDeResumen(todo, "a", [], [a, ...r.pendientes], HOY.getTime()).pendientes.length, 0);
  // private ones leave no notice behind: the income itself is what counts
  assert.equal(pendientesDeResumen([ingresos[0]], "a", [], [], HOY.getTime(), { ingresos: [ingresoDePendiente(a, { privado: true })] }).pendientes.length, 0);
});

test("privados: solo los de esa persona, y no cuentan para dividir", () => {
  const ps = [pend("Recibiste $ 5.000 de Juan"), pend("Recibiste $ 5.000 de Juan", { pago: "b" })], r = va(ps, { privado: "a", suyo: "", mio: "" });
  assert.deepEqual(r.ingresos.map(x => !!x.privado), [true, false]);
  assert.equal(parteIngresos(r.ingresos, 2026, 11).a, 0);
  assert.equal(repetirIngresos([r.ingresos[0]], 2027, 0)[0].privado, true); // repeating last month's keeps the secret
});

test("la copia de seguridad conserva la marca de anotado solo", () => {
  const x = { id: "p:1", ts: 1, monto: 5, concepto: "Juan", fecha: "2026-12-01", de: "a", auto: true, origen: "Mercado Pago", hora: "10:00" };
  assert.deepEqual(leerBackup({ version: 6, gastos: [], ingresos: [x] }).ingresos[0], x);
});

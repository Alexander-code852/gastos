import { test } from "node:test";
import assert from "node:assert/strict";
import { parsearAviso, leerMovimientos, claveComercio, buscarDuplicado, separarDuplicados } from "./avisos.js";
import { aCSV } from "./logic.js";

// Every notice, name and number here is made up.
const HOY = new Date(2026, 11, 29);
const leer = t => parsearAviso(t, HOY);
// Compares only the listed fields, so each case says what it is about.
const igual = (t, esperado) => {
  const r = typeof t === "string" ? leer(t) : t;
  assert.deepEqual(Object.fromEntries(Object.keys(esperado).map(k => [k, r[k]])), esperado, JSON.stringify(r));
};
const lista = t => leerMovimientos(t, HOY);
const corto = r => r.movimientos.map(m => [m.fecha, m.comercio, m.monto, m.moneda]);
const motivos = r => [...r.ingresos.map(() => "ingreso"), ...r.omitidos.map(o => o.motivo)];

test("card purchase with every field", () => {
  const texto = "Compra aprobada por $ 12.345,67 en COTO SUC 123 con tu Visa Galicia terminada en 4821 el 12/12/2026 a las 18:45 hs.";
  assert.deepEqual(leer(texto), { monto: 12345.67, moneda: "ARS", comercio: "Coto", fecha: "2026-12-12", hora: "18:45",
    medio: "credito", origen: "Visa Galicia ···4821", cuotas: null, tipo: "consumo", texto });
});

test("amount formats", () => {
  for (const [s, monto, moneda] of [["$ 1.234,56", 1234.56, "ARS"], ["$1234.56", 1234.56, "ARS"], ["ARS 1234.56", 1234.56, "ARS"], ["ARS 1,234.56", 1234.56, "ARS"],
    ["1.234,56 pesos", 1234.56, "ARS"], ["US$ 20", 20, "USD"], ["USD 20.00", 20, "USD"], ["U$S 15,99", 15.99, "USD"], ["$ 27.400", 27400, "ARS"], ["$ 1.234", 1234, "ARS"],
    ["$1.234.567,8", 1234567.8, "ARS"], ["$ 950", 950, "ARS"], ["$ 12.5", 12.5, "ARS"], ["$\u00a03.200,00", 3200, "ARS"], ["USD 1,234", 1234, "USD"], ["$ 0,99", 0.99, "ARS"]])
    igual(`Pagaste ${s} a Rappi.`, { monto, moneda, comercio: "Rappi", tipo: "consumo" });
});

test("the purchase is picked over balance, limit, savings and cashback", () => {
  for (const t of [
    "Saldo disponible: $ 98.000. Compra por $ 5.400 en DIA.",
    "Consumo $ 5.400 en DIA. Disponible $ 98.000",
    "Límite de compra: $ 900.000. Consumo de $ 5.400 en DIA",
    "Pagaste $ 5.400 en DIA. Ahorraste $ 1.200 y tu saldo es $ 8.000",
    "Pagaste $ 5.400 en DIA y ganaste $ 300 de cashback",
    "Compra aprobada $ 5.400 en DIA. Tenés un reintegro de $ 1.000 a acreditar.",
    "Subtotal $ 6.000\nDescuento $ 600\nTotal pagado $ 5.400\nComercio: DIA",
  ]) igual(t, { monto: 5400, comercio: "Dia", tipo: "consumo" });
  igual("Tu saldo es $ 98.000", { monto: null });
});

test("last 4 digits, CUIT, authorization codes and dates are never the amount", () => {
  igual("Consumo con tarjeta 4821 en FARMACITY el 10/12/26. CUIT 30-71234567-9. Cod. autorizacion 004512. Importe: 8.450,00",
    { monto: 8450, comercio: "Farmacity", fecha: "2026-12-10", origen: "Tarjeta ···4821" });
  igual("Realizaste una compra con tu tarjeta terminada en 4821 en FARMACITY. CUIT 30-71234567-9. Autorización 004512 del 10/12/26", { monto: null, tipo: "consumo", comercio: "Farmacity" });
});

test("dates", () => {
  const f = s => leer(`Pagaste $ 100 a Rappi ${s}`).fecha;
  for (const [s, esperada] of [["el 05/12/2026", "2026-12-05"], ["el 05/12/26", "2026-12-05"], ["el 5-12", "2026-12-05"], ["el 30-12", "2025-12-30"],
    ["el 12 de diciembre", "2026-12-12"], ["el 3 de enero de 2026", "2026-01-03"], ["12 DIC 14:30", "2026-12-12"], ["el 12 set", "2026-09-12"],
    ["hoy", "2026-12-29"], ["ayer", "2026-12-28"], ["el 29/02", "2024-02-29"], ["", null],
    ["el 31/02/2026", null], ["el 31/04", null], ["el 12/25/2026", null], ["el 29/02/2026", null], ["el 31 de abril", null]]) assert.equal(f(s), esperada, s);
  assert.equal(parsearAviso("Pagaste $ 100 a Rappi ayer", new Date(2027, 0, 1)).fecha, "2026-12-31");
  igual("Compra $ 100 en DIA. Atención 24/7. Vencimiento: 10/01/2027", { fecha: null });
});

test("times", () => {
  const h = s => leer(`Pagaste $ 100 a Rappi ${s}`).hora;
  for (const [s, esperada] of [["a las 9:05", "09:05"], ["12/12/26 21:30:15", "21:30"], ["a las 02:30 p.m.", "14:30"], ["a las 18.20 hs", "18:20"], ["", ""]]) assert.equal(h(s), esperada, s);
});

test("shop: labels, prepositions, processors and readable capitals", () => {
  for (const [t, esperado] of [
    ["Consumo Visa\nComercio: MERPAGO*KIOSCO EL TREBOL\nImporte: $ 900", "Kiosco el Trebol"],
    ["Establecimiento: YPF\nMonto: $ 40.000", "YPF"],
    ["Compra en COTO CICSA por $ 900", "Coto Cicsa"],
    ["Compra de $ 900 en 3 cuotas en FRAVEGA", "Fravega"],
    ["Pagaste $ 900 a La Anónima", "La Anónima"],
    ["Pagaste $ 900 en Café Martínez con tu tarjeta", "Café Martínez"],
    ["Consumo $ 900 en LA ESQUINA S.A. el 12/12", "La Esquina S.A."],
    ["Consumo $ 900 en GOOGLE*YOUTUBE PREMIUM", "Youtube Premium"],
    ["Consumo $ 900 en DLO*DIDI", "Didi"],
    ["VISA GALICIA 4821: PANADERIA LUNA $ 900 12/12/26", "Panaderia Luna"],
    ["Pagaste $ 900 con tu tarjeta", ""],
  ]) assert.equal(leer(t).comercio, esperado, t);
  igual("Compra $ 900 en HOTEL GALICIA con Mastercard", { comercio: "Hotel Galicia", origen: "Mastercard" });
});

test("payment method and origin", () => {
  igual("Mercado Pago: pagaste $ 900 a Rappi", { medio: "mp", origen: "Mercado Pago" });
  igual("Compra $ 900 en DIA con Visa Débito Banco Macro *1234", { medio: "debito", origen: "Visa Macro ···1234" });
  igual("Ualá: compra aprobada de $ 900 en DIA", { medio: null, origen: "Ualá" });
  igual("Pagaste $ 900 en DIA", { medio: null, origen: "" });
  igual("Consumo $ 900 en MERPAGO*DIA con Amex XXXX 1002", { medio: "credito", origen: "American Express ···1002", comercio: "Dia" });
});

test("installments: the amount is always one installment", () => {
  igual("Compra por $ 30.000 en FRAVEGA en 3 cuotas", { monto: 10000, cuotas: { nro: 1, total: 3 }, medio: "credito" });
  igual("Compra por $ 30.000 en FRAVEGA en 3 cuotas de $ 10.500", { monto: 10500, cuotas: { nro: 1, total: 3 } });
  igual("Consumo FRAVEGA cuota 3/12 $ 10.000", { monto: 10000, cuotas: { nro: 3, total: 12 }, fecha: null });
  igual("Compra por $ 30.000 en FRAVEGA en 1 pago", { monto: 30000, cuotas: null });
});

test("kinds of notice", () => {
  const casos = {
    consumo: ["Transferiste $ 5.000 a Juan Pérez", "Transferencia enviada por $ 5.000 a Juan Pérez", "Débito automático de EDESUR por $ 5.000"],
    ingreso: ["Recibiste $ 5.000 de Juan Pérez", "Te transfirieron $ 5.000", "Transferencia recibida por $ 5.000", "Se acreditó $ 5.000 en tu cuenta", "Juan te envió $ 5.000"],
    rechazado: ["Tu compra de $ 5.000 en DIA fue rechazada", "Pago denegado $ 5.000 DIA", "No se pudo realizar el pago de $ 5.000 a Rappi", "Compra rechazada por saldo insuficiente $ 5.000 en DIA"],
    devolucion: ["Devolución de $ 5.000 de tu compra en DIA", "Te devolvimos $ 5.000", "Recibiste un reintegro de $ 5.000", "Contracargo a favor por $ 5.000", "Tu compra de $ 5.000 en DIA fue anulada"],
  };
  for (const [tipo, textos] of Object.entries(casos)) for (const t of textos) igual(t, { tipo, monto: 5000 });
  igual("Transferiste $ 5.000 a Juan Pérez", { comercio: "Juan Pérez", medio: "transferencia" });
  igual("Recibiste $ 5.000 de Juan Pérez", { comercio: "Juan Pérez" });
});

test("codes, promotions and statement notices are not purchases", () => {
  for (const t of ["Tu código de seguridad es 482913. No lo compartas.", "Usá el código 482913 para autorizar tu compra de $ 5.000 en RAPPI", "482913 es tu clave para confirmar el pago de $ 5.000",
    "20% de descuento en COTO con tu Visa, tope $ 5.000", "Aprovechá: hasta 12 cuotas sin interés en FRAVEGA. Compra mínima $ 50.000", "Tu resumen ya está disponible. Total a pagar $ 350.000, vence el 10/01"])
    igual(t, { tipo: "desconocido", monto: null, comercio: "", texto: t });
  igual("Pagaste el resumen de tu tarjeta Visa por $ 350.000", { tipo: "desconocido" });
});

test("a security footer does not change the kind", () => {
  igual("Realizaste un consumo de $ 5.000 en DIA. Si es una compra no autorizada, llamanos al 0800-555-1234. Nunca te vamos a pedir tu clave ni código de seguridad.", { tipo: "consumo", monto: 5000, comercio: "Dia" });
  igual("Compra $ 5.000 en DIA. Código de autorización: 123456", { tipo: "consumo", monto: 5000 });
});

test("raw mail HTML", () => {
  const html = `<!DOCTYPE html><html><head><title>Aviso</title><style>.a{width:100px;color:#123456}</style></head><body><!-- $ 1 -->
    <table><tr><td><b>Importe</b></td><td>$&nbsp;7.890<sup>50</sup></td></tr><tr><td>Comercio:</td><td>LIBRER&Iacute;A&nbsp;SUR</td></tr>
    <tr><td>Fecha:</td><td>11/12/2026&nbsp;10:15</td></tr></table><p>Hiciste una compra con tu <span>Mastercard</span> terminada en&#32;7733</p></body></html>`;
  const r = leer(html);
  igual(r, { monto: 7890.5, comercio: "Librería Sur", fecha: "2026-12-11", hora: "10:15", medio: "credito", origen: "Mastercard ···7733", tipo: "consumo" });
  assert.ok(!r.texto.includes("<") && r.texto.includes("7.890"));
});

test("empty and garbage input comes back empty with its text", () => {
  for (const t of ["", null, undefined, "   ", "hola, ¿cómo estás?", "%%%$$$ <<<>>>", "🙂🙂", 42])
    assert.deepEqual(leer(t), { monto: null, moneda: "ARS", comercio: "", fecha: null, hora: "", medio: null, origen: "", cuotas: null, tipo: "desconocido", texto: String(t ?? "") });
  for (const t of ["", null, "\ufeff", "\n\n"]) assert.deepEqual(lista(t), { movimientos: [], ingresos: [], omitidos: [], formato: "texto" });
  assert.equal(leer("Pagaste $ 100 a Rappi. " + "x".repeat(9000)).texto.length, 2000);
});

test("huge hostile inputs finish quickly", () => {
  for (const pieza of ["a", "1", "1.", "1,", "$", "$ ", "$ 1 ", "<", "<a", "<b><style", "en ", "en en a ", "compra ", "codigo ", "12/", "1/1 ", '"', '";', "*", ". ", "\n", " ", "12/12/26 a\n", "saldo ", "S.A.", "MERPAGO*", "&nbsp;", "fecha;monto\n", '"\n', 'fecha;monto\n"x""']) {
    const t = pieza.repeat(Math.ceil(200_000 / pieza.length));
    const t0 = performance.now();
    leer(t); lista(t); claveComercio(t);
    const ms = performance.now() - t0;
    assert.ok(ms < 3000, `${JSON.stringify(pieza)}: ${Math.round(ms)} ms`);
  }
});

test("shop key", () => {
  for (const [a, b] of [["MERPAGO*COTO SUC 123", "Coto"], ["COTO CICSA", "Coto"], ["Pedidos Ya", "PEDIDOSYA"], ["Día", "DIA"], ["FARMACITY S.A.", "Farmacity"], ["CARREFOUR 0452", "Carrefour"], ["NETFLIX.COM", "Netflix"], ["Fravega · cuota 3/12", "Fravega"]])
    assert.equal(claveComercio(a), claveComercio(b), `${a} / ${b}`);
  assert.equal(claveComercio("MERPAGO*COTO SUC 123"), "coto");
  for (const [a, b] of [["Día", "Diarco"], ["Rappi", "Rappi Prime"], ["Uber", "Uber Eats"], ["Bar 54", "Bar 55"], ["La Casa", "Casa"], ["Mercado Pago", "Mercado Libre"]])
    assert.notEqual(claveComercio(a), claveComercio(b), `${a} / ${b}`);
  assert.equal(claveComercio(""), "");
  assert.equal(claveComercio(null), "");
});

test("card CSV: positives are spending; payments, refunds and totals are left out with a reason", () => {
  const r = lista('\ufeffResumen de tarjeta;;;;\n\nFecha;Descripción;Cuota;Importe en pesos;Importe en dólares\n01/12/2026;SU PAGO EN PESOS;;-150.000,00;\n03/12/2026;COTO SUC 123;;12.345,67;\n'
    + '04/12/2026;MERPAGO*ZAPAS SUR;03/12;9.999,99;\n05/12/2026;NETFLIX.COM;;;15,99\n06/12/2026;DEVOLUCION FRAVEGA;;-5.000,00;\nTOTAL;;;22.345,66;15,99');
  assert.equal(r.formato, "csv");
  assert.deepEqual(corto(r), [["2026-12-03", "Coto", 12345.67, "ARS"], ["2026-12-04", "Zapas Sur", 9999.99, "ARS"], ["2026-12-05", "Netflix.com", 15.99, "USD"]]);
  assert.deepEqual(r.movimientos[1].cuotas, { nro: 3, total: 12 });
  assert.equal(r.omitidos.length, 4);
  for (const m of [/encabezado/, /pago de la tarjeta/, /devolución/, /total/]) assert.ok(motivos(r).some(x => m.test(x)), String(m));
});

test("account CSV: negatives are spending", () => {
  const r = lista('Fecha,Concepto,Monto,Saldo\n2026-12-01,ACREDITACION HABERES,"900,000.00","950,000.00"\n2026-12-02,COMPRA DEBITO DIA TIENDA 55,"-8,500.50","941,499.50"\n2026-12-03,TRANSFERENCIA A JUAN PEREZ,"-20,000.00","921,499.50"');
  assert.deepEqual(corto(r), [["2026-12-02", "Dia", 8500.5, "ARS"], ["2026-12-03", "Juan Perez", 20000, "ARS"]]);
  assert.deepEqual(r.movimientos.map(m => m.medio), ["debito", "transferencia"]);
  assert.deepEqual(motivos(r), ["ingreso"]);
});

test("CSV with debit and credit columns, tabs", () => {
  const r = lista("Fecha\tDetalle\tDébito\tCrédito\tSaldo\n02/12/2026\tDEPOSITO DENTAL SUR\t4.000,00\t\t10,00\n03/12/2026\tTRANSF RECIBIDA\t0,00\t7.000,00\t10,00\n04/12/2026\tNADA\t0,00\t0,00\t10,00");
  assert.deepEqual(corto(r), [["2026-12-02", "Deposito Dental Sur", 4000, "ARS"]]);
  assert.deepEqual(motivos(r).sort(), ["El monto es cero", "ingreso"]);
});

test("CSV quotes: separators, line breaks and stray quotes", () => {
  const r = lista('Fecha;Detalle;Importe\n01/12/26;"BAR ""EL SOL""; CENTRO\nPISO 2";1.000,00\n02/12/26;"KIOSCO LUNA;2.000,00\n03/12/26;"DIA";3.000,00\n31/02/26;PANADERIA;4.000,00\n05/12/26;SIN MONTO;');
  assert.deepEqual(r.movimientos.map(m => [m.fecha, m.monto]), [["2026-12-01", 1000], ["2026-12-02", 2000], ["2026-12-03", 3000], [null, 4000]]);
  assert.deepEqual(motivos(r), ["No tiene un monto que se pueda leer"]);
});

test("the app's own CSV: positives are spending even though there is a type column", () => {
  const g = o => ({ monto: 1500.5, cat: "cafe", medio: "mp", cuotas: 1, hormiga: true, nota: "Café Luna", fecha: "2026-12-01", ...o });
  const r = lista(aCSV([g(), g({ fecha: "2026-12-02", monto: 30000, cuotas: 3, medio: "credito", nota: '=raro; "x"' }), g({ fecha: "2026-12-03", nota: "Devolución a Juan", medio: "efectivo" })],
    [{ fecha: "2026-12-04", monto: 900000, concepto: "Sueldo" }]));
  assert.deepEqual(corto(r), [["2026-12-01", "Café Luna", 1500.5, "ARS"], ["2026-12-02", '=raro; "x"', 10000, "ARS"], ["2026-12-03", "Devolución a Juan", 1500.5, "ARS"]]);
  assert.deepEqual(r.movimientos.map(m => m.medio), ["mp", "credito", null]);
  assert.deepEqual(r.movimientos[1].cuotas, { nro: 1, total: 3 });
  assert.deepEqual(motivos(r), ["ingreso"]);
  const s = lista(aCSV([g({ nota: "Fravega · cuota 3/12", monto: 5000 })], [], x => x ?? "Ana")).movimientos;
  assert.deepEqual(s.map(m => [m.comercio, m.monto, m.cuotas]), [["Fravega", 5000, { nro: 3, total: 12 }]]);
});

test("text pasted from a statement PDF", () => {
  const r = lista(`BANCO GALICIA VISA terminada en 4821
FECHA COMPROBANTE DETALLE PESOS DOLARES
SALDO ANTERIOR 150.000,00
05/12/26 SU PAGO EN PESOS 150.000,00-
12/12/26 COTO SUC 123 C.03/12 12.345,67
12-DIC-26 004512* MERPAGO*KIOSCO LUNA 1.500,00
13/12/26 123456 FRAVEGA 02/06 20.000,00 0,00
14/12/26 SPOTIFY USD 3,99 0,00 3,99
15/12 YPF 11234 Cuota 1/3 40.000,00
31/02/26 PANADERIA SUR 900,00
TOTAL CONSUMOS 74.749,66 3,99
Página 1 de 2`);
  assert.equal(r.formato, "texto");
  assert.deepEqual(corto(r), [["2026-12-12", "Coto", 12345.67, "ARS"], ["2026-12-12", "Kiosco Luna", 1500, "ARS"], ["2026-12-13", "Fravega", 20000, "ARS"],
    ["2026-12-14", "Spotify", 3.99, "USD"], ["2026-12-15", "YPF", 40000, "ARS"], [null, "Panaderia Sur", 900, "ARS"]]);
  assert.deepEqual(r.movimientos.map(m => m.cuotas), [{ nro: 3, total: 12 }, null, { nro: 2, total: 6 }, null, { nro: 1, total: 3 }, null]);
  assert.ok(r.movimientos.every(m => m.origen === "Visa Galicia ···4821" && m.medio === "credito"));
  assert.equal(r.omitidos.length, 6);
});

test("pasted text: year first, rows split over lines, and a list of notices", () => {
  assert.deepEqual(corto(lista("26 Diciembre 05 123456 * COTO 1.000,00\n26 Dic 25 123457 K DIA 2.000,00")), [["2026-12-05", "Coto", 1000, "ARS"], ["2026-12-25", "Dia", 2000, "ARS"]]);
  assert.deepEqual(corto(lista("12/12/2026\nKIOSCO LUNA\n$ 1.500,00\n13/12/2026\nDIA\n$ 2.500,00")), [["2026-12-12", "Kiosco Luna", 1500, "ARS"], ["2026-12-13", "Dia", 2500, "ARS"]]);
  const r = lista("Pagaste $ 1.500 a Rappi el 12/12\nRecibiste $ 900 de Ana Luz\nTu compra de $ 700 en DIA fue rechazada\nPagaste $ 2.500 a Didi el 13/12");
  assert.deepEqual(corto(r), [["2026-12-12", "Rappi", 1500, "ARS"], ["2026-12-13", "Didi", 2500, "ARS"]]);
  assert.deepEqual(motivos(r), ["ingreso", "El pago fue rechazado o cancelado"]);
  assert.deepEqual(corto(lista("Compra aprobada\nComercio: DIA\nImporte: $ 1.200\nFecha: 12/12/2026")), [["2026-12-12", "Dia", 1200, "ARS"]]);
});

test("notices that were not used to design the patterns", () => {
  igual("BANCO XX: Consumo aprobado TC 5521 por ARS 8.900,00 en SHELL AV LIBERTADOR 1200 27/12 20:15hs. No fuiste vos? Llama al 0810-222-3333",
    { monto: 8900, comercio: "Shell Av Libertador 1200", fecha: "2026-12-27", hora: "20:15", medio: "credito", origen: "Tarjeta ···5521" });
  igual("Autorizacion de compra - Comercio: PEDIDOSYA*BURGER - Monto: ARS 14.200 - Tarjeta: XXXX-XXXX-XXXX-3344 - Fecha: 27/12/2026 - Hora: 21:10",
    { monto: 14200, comercio: "Pedidosya Burger", fecha: "2026-12-27", hora: "21:10", origen: "Tarjeta ···3344" });
  igual("Tu Mastercard terminada en 1188 fue utilizada en STEAM GAMES por USD 9,99", { monto: 9.99, moneda: "USD", comercio: "Steam Games" });
  igual("Alerta de consumo: LA PERLA RESTO, $ 32.100, ayer 22:40", { monto: 32100, comercio: "La Perla Resto", fecha: "2026-12-28", hora: "22:40" });
  igual("Pago con QR realizado. Farmacia Central $ 6.700,00", { monto: 6700, comercio: "Farmacia Central" });
  igual("Tu suscripción a Spotify se renovó: $ 3.299", { monto: 3299, comercio: "Spotify", tipo: "consumo" });
  igual("Compra en Bar 12 de Octubre por $ 3.000", { comercio: "Bar 12 de Octubre", fecha: null });
  igual("Gastaste $1.850 en Café del Sur 🎉", { comercio: "Café del Sur" });
  igual("El pago de $ 4.000 a Netflix no se pudo procesar. Revisá tu tarjeta.", { monto: 4000, comercio: "Netflix", tipo: "rechazado" });
  igual("Compraste 2 productos en Tiendamia. Total: US$ 134,50. Te llega el 15/01.", { monto: 134.5, moneda: "USD", comercio: "Tiendamia", fecha: null });
  igual("Venció tu factura de Edesur por $ 21.000", { tipo: "desconocido", monto: null });
  igual("Extrajiste $ 50.000 del cajero", { monto: 50000, comercio: "Extracción de efectivo", tipo: "consumo" });
});

test("account text without signs: the running balance tells spending from income", () => {
  const filas = ["26/12/26 COMPRA DEBITO VEA 3344 5.000,00 95.000,00", "27/12/26 ANA PEREZ 20.000,00 115.000,00", "27/12/26 IMP LEY 25413 30,00 114.970,00"];
  for (const orden of [filas, [...filas].reverse()]) {
    const r = lista(["Fecha Movimiento Importe Saldo", ...orden].join("\n"));
    assert.deepEqual(r.movimientos.map(m => m.monto).sort((a, b) => a - b), [30, 5000]);
    assert.ok(r.ingresos.some(o => o.comercio === "Ana Perez" && o.monto === 20000 && o.cobro === "dudoso"));
  }
});

test("every line of a file is accounted for", () => {
  const t = "Resumen VISA\nbasura ###\n12/12/26 COTO 1.000,00\n12/12/26 sin monto\n99/99/99 X 5,00\n31/12 DIA 0,00\nTOTAL 1.000,00\n$ 45\n13/12/26 1.500,00";
  const r = lista(t), vistas = [...r.movimientos.map(m => m.texto), ...r.omitidos.map(o => o.linea)];
  assert.deepEqual(vistas.sort(), t.split("\n").sort());
  assert.ok(r.omitidos.every(o => o.motivo));
});

test("CSV that describes the operation only in its type", () => {
  const r = lista("RELEASE_DATE;TRANSACTION_TYPE;REFERENCE_ID;TRANSACTION_NET_AMOUNT;PARTIAL_BALANCE\n27-12-2026;Pago Kiosco Pepe;149811;-3.450,00;10.000,00\n27-12-2026;Liquidación de dinero;149812;80.000,00;90.000,00");
  assert.deepEqual(corto(r), [["2026-12-27", "Kiosco Pepe", 3450, "ARS"]]);
  assert.deepEqual([r.ingresos.length, r.ingresos[0].monto, r.ingresos[0].cobro], [1, 80000, "dudoso"]);
});

const mov = o => ({ monto: 1000, moneda: "ARS", comercio: "Coto", fecha: "2026-12-12", hora: "", medio: null, origen: "", cuotas: null, tipo: "consumo", texto: "", ...o });
const nivel = (a, b) => buscarDuplicado(mov(a), [{ id: "x", ...mov(b) }])?.nivel ?? null;

test("duplicate levels", () => {
  assert.equal(nivel({}, { comercio: "MERPAGO*COTO SUC 9" }), "seguro");
  assert.equal(nivel({ hora: "10:00" }, {}), "seguro");
  assert.equal(nivel({ hora: "10:00" }, { hora: "10:00" }), "seguro");
  assert.equal(nivel({ hora: "10:00" }, { hora: "18:00" }), "posible");
  assert.equal(nivel({}, { fecha: "2026-12-13" }), "posible");
  assert.equal(nivel({}, { fecha: "2026-12-16" }), null);
  assert.equal(nivel({}, { comercio: "Día", fecha: "2026-12-15" }), "posible");
  assert.equal(nivel({ comercio: "" }, { comercio: "" }), "posible");
  assert.equal(nivel({}, { moneda: "USD" }), null);
  assert.equal(nivel({}, { monto: 1000.01 }), null);
  assert.equal(nivel({ fecha: null }, {}), null);
  assert.equal(nivel({ texto: "Pago 10:30 x" }, { texto: "Pago  10:30 x", monto: 5 }), "seguro");
  assert.equal(nivel({ texto: "Pago x", monto: null }, { texto: "Pago x", monto: null }), "posible");
  assert.equal(nivel({ monto: null }, { monto: null }), null);
  assert.equal(buscarDuplicado(mov(), []), null);
  assert.equal(buscarDuplicado(mov(), [{ id: 1, monto: 1000, fecha: "2026-12-12", comercio: "Coto" }]).con.id, 1);
});

test("another installment of the same purchase is not a duplicate", () => {
  const q = (nro, total = 3) => ({ cuotas: { nro, total } });
  assert.equal(nivel(q(2), q(2)), "seguro");
  assert.equal(nivel(q(3), q(2)), null);
  assert.equal(nivel({ ...q(3), comercio: "" }, q(2)), null);
  assert.equal(nivel({ ...q(3), texto: "Compra 10:30" }, { ...q(2), texto: "Compra 10:30" }), null);
  assert.equal(nivel(q(2), {}), "seguro");
  assert.equal(nivel({}, q(2)), "seguro");
  assert.equal(nivel(q(2), { fecha: "2026-12-13" }), "posible");
  const r = separarDuplicados([mov(q(2)), mov(q(3))], [{ id: "x", ...mov(q(2)) }]);
  assert.deepEqual(r.nuevos.map(m => [m.cuotas.nro, m.posible]), [[3, null]]);
  assert.deepEqual(r.repetidos.map(m => m.cuotas.nro), [2]);
});

test("splitting counts copies and never compares rows of the same file", () => {
  const viaje = mov({ comercio: "Sube", monto: 700 }), ex = { id: "a", ...viaje };
  let r = separarDuplicados([viaje, viaje], [ex]);
  assert.deepEqual([r.nuevos.length, r.repetidos.length, r.nuevos[0].posible], [1, 1, null]);
  r = separarDuplicados([viaje, viaje], []);
  assert.equal(r.nuevos.length, 2);
  r = separarDuplicados([mov({ comercio: "Otro" }), mov()], [{ id: "b", ...mov() }]);
  assert.deepEqual([r.nuevos.map(m => [m.comercio, m.posible]), r.repetidos.map(m => m.comercio)], [[["Otro", null]], ["Coto"]]);
  r = separarDuplicados([mov({ comercio: "Otro" })], [{ id: "b", ...mov() }]);
  assert.equal(r.nuevos[0].posible.id, "b");
});

test("importing the same statement twice adds nothing the second time", () => {
  const { movimientos } = lista("12/12/26 COTO 1.000,00\n12/12/26 COTO 1.000,00\n13/12/26 FRAVEGA C.02/06 5.000,00");
  const r = separarDuplicados(movimientos, movimientos.map((m, i) => ({ id: String(i), ...m })));
  assert.deepEqual([r.nuevos.length, r.repetidos.length], [0, 3]);
});

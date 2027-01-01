// Accounts: what is free until payday on Inicio, the accounts page, moving money between them and setting the real balance.
import { parseMonto, TIPOS_CUENTA } from "./logic.js";
import { libre, saldosDe, cuentas, cuentasPara, planDe, cobroDe, marcada, sinMarca } from "./plata.js";
import { S, ahora, guardar } from "./almacen.js";
import { el, icono, fmt, pesos, usd, inputFmt, hoyIso, fechaCorta, say, hoja } from "./ui.js";
import { V, yo, pareja, quien, nombre, nombrePareja, tuPareja, caras, grande, seccion, etiquetaCat } from "./comun.js";
import { campo, entrada, formulario, boton, enviar, alerta, grupo, llave, cerrarHoja, revisar } from "./formulario.js";
import { lineaLibre } from "./lineas.js";

const deshacer = d => d ? [["Deshacer", d]] : [];
const plata = c => c.tipo === "dolares" ? usd : fmt;
const ahoraMs = () => Math.min(ahora().getTime(), Date.now());
const cuenta = id => S.ajustes.find(x => x.id === id);
// Records kept inside `ajustes`: see plata.js.
export function guardarExtra(...xs) { const ids = new Set(xs.map(x => x.id)); return guardar({ ajustes: [...S.ajustes.filter(x => !ids.has(x.id)), ...xs] }); }
export const quitarExtra = (...ids) => guardar({ ajustes: S.ajustes.filter(x => !ids.includes(x.id)) });
export const hayCuentas = () => cuentas(S).length > 0;
// Balances can be zero, or negative when the account is overdrawn.
function leerSaldo(txt) { const t = txt.trim(), menos = /^[-−]/.test(t), n = t.replace(/^[-−]\s*/, ""); return /^0+([.,]0+)?$/.test(n) ? 0 : menos ? -parseMonto(n) : parseMonto(n); }

/* ---------- Inicio ---------- */
export const miLibre = () => V.filtro === "ab" ? null : libre(S, quien(), ahora());
export function heroLibre(r, ir) {
  const falta = r.libre < 0, mio = V.filtro === "yo", suyo = V.filtro === "pareja", hasta = r.hasta.cobro ? "el cobro" : "fin de mes", llegan = suyo ? "llega" : mio ? "llegás" : "llegan", dias = r.dias === 1 ? "hasta mañana" : `durante ${r.dias} días`;
  return el("section", null, { "aria-label": "Plata libre" },
    el("div", "sec", { style: { margin: "6px 0 0" } }, el("span", "sub", { style: { fontSize: "15px" } }, falta ? `Falta para llegar a ${hasta}`.replace("a el", "al") : `Libre hasta ${hasta}`), el("button", "link", { onclick: () => ir("cuentas") }, "Ver cuentas")),
    el("div", "ajusta", grande(Math.abs(r.libre))),
    el("p", "frase", falta ? el("span", "sub", `En las cuentas hay ${pesos(r.total)} y falta pagar ${pesos(r.falta)}.`) : [el("b", null, `${fmt(r.porDia)} por día`), el("span", "sub", { style: { fontSize: "15px" } }, ` ${dias}`)]),
    lineaLibre(r, `${r.hasta.cobro ? "Cobro, " : ""}${fechaCorta(r.hasta.fecha)}`),
    el("p", "sub", r.llega == null ? "La línea todavía no descuenta los gastos de todos los días: hace falta una semana de uso." : r.llega >= 0 ? `A este ritmo ${llegan} con ${pesos(r.llega)} libres.` : falta ? "Los gastos de todos los días la achican todavía más." : `A este ritmo no alcanza: faltarían ${pesos(-r.llega)}. Gastan ${pesos(r.ritmo)} por día.`.replace("Gastan", mio ? "Gastás" : suyo ? "Gasta" : "Gastan")));
}

/* ---------- Cuentas ---------- */
const COLOR = { libre: "--yo", falta: "--pa", apartado: "--antes" };
export function paginaCuentas() {
  const q = quien() === "ab" ? "todos" : quien(), r = libre(S, q, ahora()), todas = saldosDe(S, ahora()).filter(c => q === "todos" || c.de === q || c.de === "ab").sort((a, b) => (a.de !== yo()) - (b.de !== yo()) || (a.tipo === "dolares") - (b.tipo === "dolares") || a.desde - b.desde);
  if (!todas.length) return [el("p", "empty", "Anotá cuánta plata hay en cada lado: el banco, Mercado Pago, el efectivo. Con eso la app calcula cuánto les queda libre hasta el cobro, descontando lo que falta pagar."), el("p", "empty", { style: { paddingTop: 0 } }, "La app no se conecta con ningún banco. Cargás el saldo una vez, y después se mueve solo con lo que anotan."), boton("Agregar una cuenta", () => editarCuenta())];
  const partes = r ? [["libre", r.libre < 0 ? "Falta" : "Libre", r.libre], ["falta", `Falta pagar hasta el ${fechaCorta(r.hasta.fecha)}`, r.falta], ["apartado", "Apartado para metas", r.apartado]].filter(([k, , v]) => v || k === "libre") : [];
  return [
    r ? el("section", "ajusta", el("div", "sub", { style: { fontSize: "15px" } }, { a: 0, b: 0 }[q] === 0 ? `En las cuentas ${q === yo() ? "tuyas" : `de ${tuPareja()}`}` : "Entre los dos"), grande(r.total), r.dolares ? el("p", "sub", { style: { fontSize: "15px" } }, `y ${usd(r.dolares)}`) : null,
      r.libre > 0 ? el("div", "bar", { "aria-hidden": "true" }, ...partes.map(([k, , v]) => el("b", null, { style: { background: `var(${COLOR[k]})`, width: `${v / r.total * 100}%` } }))) : el("div", null, { style: { height: "14px" } }),
      ...partes.map(([k, t, v]) => el("div", "parte", el("i", null, { style: { background: `var(${COLOR[k]})` } }), el("span", "grow", t), el("b", "num", fmt(Math.abs(v)))))) : null,
    seccion("Dónde está", "Agregar", () => editarCuenta()),
    el("div", "list", ...todas.map(c => el("button", "fila", { onclick: () => hojaCuentaDe(c.id) }, el("span", "ic", icono(c.tipo)), el("span", "grow", c.nombre, el("span", null, c.movs.length ? `${c.movs.length === 1 ? "1 movimiento" : `${c.movs.length} movimientos`} desde el ${fechaCorta(iso(c.desde))}`.replace("el Hoy", "hoy").replace("el Ayer", "ayer") : `Saldo del ${fechaCorta(iso(c.desde))}`.replace("del Hoy", "de hoy").replace("del Ayer", "de ayer"))), el("span", "am", { style: { textAlign: "right" } }, el("b", "num", { style: { display: "block", fontWeight: 600 } }, plata(c)(c.hay)), caras(c.de))))),
    el("div", "actions", { style: { margin: "14px 0" } }, todas.length > 1 || cuentas(S).length > 1 ? boton("Pasar plata", () => hojaTraspaso(), "btn soft ancho") : null, boton("Ajustar un saldo", elegirAjuste, "btn soft ancho")),
    seccion("Cuándo cobran"),
    el("div", "list", ...(q === "todos" ? [yo(), pareja()] : [q]).map(p => { const c = cobroDe(S, p, ahora()); return el("button", "fila", { onclick: () => hojaCobro(p) }, caras(p, ""), el("span", "grow", nombre(p), el("span", null, c ? `Próximo cobro: ${fechaCorta(c.fecha)}${planDe(S, p)?.cobro ? "" : ", según el último ingreso"}` : "Sin fecha. Se usa el fin de mes")), icono("chev")); }))];
}
const iso = ms => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

const queEs = (m, c) => {
  const x = m.ref;
  if (m.tipo === "gasto") return [x.nota || etiquetaCat(x.cat), "Gasto"];
  if (m.tipo === "ingreso") return [x.concepto, "Ingreso"];
  if (m.tipo === "pago") return [x.de === yo() ? `Le pagaste a ${tuPareja()}` : `Te pagó ${tuPareja()}`, "Para saldar"];
  if (x.tarjeta) return [`Resumen de ${S.tarjetas.find(t => t.id === x.tarjeta)?.nombre ?? "la tarjeta"}`, "Pago de tarjeta"];
  const otra = cuenta(sinMarca(m.monto < 0 ? x.entra : x.sale))?.nombre ?? "otra cuenta";
  return [m.monto < 0 ? `A ${otra}` : `Desde ${otra}`, "Traspaso"];
};
export function hojaCuentaDe(id) {
  if (!cuenta(id)) return;
  hoja(cuenta(id).nombre, () => {
    const c = saldosDe(S, ahora()).find(x => x.id === id);
    if (!c) return [el("p", "empty", "Esta cuenta se borró.")];
    const f = plata(c);
    return [el("div", "ajusta", el("div", "sub", c.de === "ab" ? "De los dos" : c.de === yo() ? `Tuya${c.privado ? ", solo la ves vos" : ""}` : `De ${tuPareja()}`), grande(c.hay, "s", f), el("div", "sub", `Había ${f(c.saldo)} el ${fechaCorta(iso(c.desde))}`.replace("el Hoy", "hoy").replace("el Ayer", "ayer"))),
      el("div", "actions", boton("Ajustar saldo", () => ajustar(c)), cuentas(S).length > 1 ? boton("Pasar plata", () => hojaTraspaso(c.id), "btn soft ancho") : null),
      seccion("Movimientos"),
      el("div", "list", ...(c.movs.length ? c.movs.slice(0, 40).map(m => { const [t, s] = queEs(m, c), borrable = m.tipo === "traspaso" && !m.ref.tarjeta; return el("div", "fila", el("span", "grow", t, el("span", null, `${fechaCorta(m.fecha)} · ${s}`)), el("span", "num", `${m.monto > 0 ? "+" : "−"} ${f(Math.abs(m.monto))}`), borrable ? el("button", "x mini-x", { "aria-label": `Borrar el traspaso de ${f(Math.abs(m.monto))}`, onclick: () => { const d = quitarExtra(m.ref.id); if (d) say("Borraste el traspaso.", "", deshacer(d)); } }, icono("x")) : null); })
        : [el("p", "empty", "Nada desde que anotaste el saldo. Los gastos, ingresos y traspasos nuevos aparecen acá.")])),
      el("p", "sub", c.tipo === "dolares" ? "Los dólares se mueven solo con traspasos y ajustes." : `Se descuenta lo que se paga con ${c.tipo === "efectivo" ? "efectivo" : c.tipo === "mp" ? "Mercado Pago" : "débito o transferencia"}. Lo de crédito, recién cuando marcan el resumen como pagado.`),
      el("div", "actions", boton("Editar", () => editarCuenta(c), "btn soft ancho"), boton("Borrar", () => { const d = guardarExtra({ ...cuenta(c.id), borrada: Date.now() }); if (d) { cerrarHoja(); say(`Borraste ${c.nombre}. Los gastos quedan.`, "", deshacer(d)); } }, "btn soft ancho peligro"))];
  });
}

export function editarCuenta(c) {
  let tipo = c?.tipo ?? "banco", de = c?.de ?? yo(), privado = !!c?.privado;
  hoja(c ? "Editar la cuenta" : "Nueva cuenta", () => {
    const nom = entrada({ value: c?.nombre ?? "", maxLength: 30, placeholder: "Galicia, Mercado Pago, billetera…" }), saldo = entrada({ inputMode: "decimal", placeholder: "0" }), err = alerta(), caja = el("div"), lbl = el("span", null, "Cuánto hay ahora, en pesos");
    const ver = () => { caja.replaceChildren(...(de === yo() ? [llave("Solo yo la veo", privado, v => { privado = v; })] : [])); lbl.textContent = `Cuánto hay ahora, en ${tipo === "dolares" ? "dólares" : "pesos"}`; };
    ver();
    return [formulario(() => {
      const v = c ? c.saldo : leerSaldo(saldo.value), porDefecto = TIPOS_CUENTA.find(([t]) => t === tipo)[1], nombreC = nom.value.trim() || (tipo === "banco" ? "" : porDefecto);
      if (!revisar(err, [!nombreC, "Poné un nombre, por ejemplo Galicia.", nom], [Number.isNaN(v), "Escribí cuánto hay. Puede ser 0.", saldo])) return;
      const { privado: _, hay, movs, ...base } = c ? cuenta(c.id) ?? c : { id: `cuenta|${crypto.randomUUID()}`, desde: ahoraMs(), creada: ahoraMs() }, n = { ...base, nombre: nombreC, tipo, de, saldo: v, ...(privado && de === yo() ? { privado: true } : {}) };
      const d = guardarExtra(n);
      if (!d) return;
      cerrarHoja();
      say(c ? "Cuenta actualizada." : `Agregaste ${n.nombre}.`, "", c ? [] : [["Agregar otra", () => editarCuenta()]]);
    }, grupo("Qué es", () => c?.tipo === "dolares" ? [["dolares", "Dólares"]] : c ? TIPOS_CUENTA.filter(([t]) => t !== "dolares") : TIPOS_CUENTA, () => tipo, v => { tipo = v; ver(); }), campo("Nombre", nom), grupo("De quién es", () => [[yo(), "Mía"], [pareja(), nombrePareja()], ["ab", "De los dos"]], () => de, v => { de = v; ver(); }),
      c ? null : el("label", "campo", lbl, saldo), caja, err, enviar(c ? "Guardar" : "Agregar"))];
  });
}
function elegirAjuste() {
  const l = saldosDe(S, ahora());
  if (l.length === 1) { ajustar(l[0]); return; }
  hoja("Qué saldo ajustar", () => [el("div", "list", ...saldosDe(S, ahora()).map(c => el("button", "fila", { onclick: () => ajustar(c) }, el("span", "ic", icono(c.tipo)), el("span", "grow", c.nombre), el("span", "num", plata(c)(c.hay)), icono("chev"))))]);
}
// The app's figure drifts when something was not loaded: this writes the real one, and can note the difference as an expense.
function ajustar(c) {
  const f = plata(c);
  hoja(`Ajustar ${c.nombre}`, () => {
    const i = entrada({ inputMode: "decimal", value: c.hay < 0 ? `-${inputFmt(-c.hay)}` : inputFmt(c.hay) }), err = alerta(), dif = el("p", "sub", { "aria-live": "polite" }), anotar = el("input", null, { type: "checkbox" }), opcion = el("label", "check", anotar, el("span"));
    const ver = () => {
      const v = leerSaldo(i.value), d = Math.round((v - c.hay) * 100) / 100, falta = d < 0 && c.tipo !== "dolares" && c.de === yo();
      dif.textContent = Number.isNaN(v) ? "" : d === 0 ? "Coincide con lo que calculó la app." : `${f(Math.abs(d))} ${d > 0 ? "más" : "menos"} de lo que calculó la app.`;
      opcion.hidden = !falta; if (!falta) anotar.checked = false; else opcion.lastChild.textContent = `Anotar ${f(-d)} como gasto sin detallar`;
    };
    i.oninput = ver; ver();
    return [formulario(() => {
      const v = leerSaldo(i.value);
      if (!revisar(err, [Number.isNaN(v), "Escribí cuánto hay. Puede ser 0.", i])) return;
      const ms = ahoraMs(), base = cuenta(c.id);
      if (!base) return;
      // Dated just before the new balance, so it is not taken out twice.
      const gasto = anotar.checked && { id: crypto.randomUUID(), ts: ms - 1, monto: Math.round((c.hay - v) * 100) / 100, cat: "otros", medio: { efectivo: "efectivo", mp: "mp" }[c.tipo] ?? "debito", cuotas: 1, nota: "Sin detallar", fecha: hoyIso(), hormiga: false, de: yo(), pago: yo(), cuenta: c.id, ...(c.privado ? { privado: true } : {}) };
      const d = guardar({ ajustes: S.ajustes.map(x => x.id === c.id ? { ...base, saldo: v, desde: ms, creada: base.creada ?? base.desde } : x), ...(gasto ? { gastos: [...S.gastos, gasto] } : {}) });
      if (d) { cerrarHoja(); say(`${c.nombre}: ${f(v)}.`, "", deshacer(d)); }
    }, campo("Cuánto hay de verdad", i), dif, opcion, err, enviar("Guardar"))];
  });
}

/* ---------- moving money ---------- */
export function hojaTraspaso(desde, monto = "") {
  const l = saldosDe(S, ahora());
  if (l.length < 2) { hoja("Pasar plata", () => [el("p", "sub", "Un traspaso mueve plata entre dos cuentas, sin contarla como gasto: sacar efectivo, cargar Mercado Pago, comprar dólares. Para usarlo tiene que haber al menos dos cuentas."), boton("Agregar una cuenta", () => editarCuenta())]); return; }
  let sale = l.find(c => c.id === desde)?.id ?? (l.find(c => c.de === yo()) ?? l[0]).id, entra = (l.find(c => c.id !== sale && c.de !== pareja()) ?? l.find(c => c.id !== sale)).id;
  hoja("Pasar plata", () => {
    const i = entrada({ inputMode: "decimal", placeholder: "0", value: monto }), ll = entrada({ inputMode: "decimal", placeholder: "0" }), fecha = entrada({ type: "date", value: hoyIso(), max: hoyIso() }), err = alerta(), info = el("p", "sub", { "aria-live": "polite" }), caja = el("div", "apila"), t = id => l.find(c => c.id === id), cruza = () => (t(sale).tipo === "dolares") !== (t(entra).tipo === "dolares"), lbl = el("span"), lblLl = el("span");
    const items = () => l.map(c => [c.id, icono(c.tipo), c.nombre]), campoLl = el("label", "campo", lblLl, ll);
    const ver = () => {
      const a = t(sale), b = t(entra), m = parseMonto(i.value);
      lbl.textContent = `Cuánto sale${cruza() ? `, en ${a.tipo === "dolares" ? "dólares" : "pesos"}` : ""}`; lblLl.textContent = `Cuánto entra, en ${b.tipo === "dolares" ? "dólares" : "pesos"}`; campoLl.hidden = !cruza();
      const v = parseMonto(ll.value), [p, u] = a.tipo === "dolares" ? [v, m] : [m, v];
      info.textContent = cruza() && p > 0 && u > 0 ? `Sale a ${fmt(Math.round(p / u * 100) / 100)} por dólar.` : m > 0 ? `${a.nombre} queda en ${plata(a)(Math.round((a.hay - m) * 100) / 100)}.` : `En ${a.nombre} hay ${plata(a)(a.hay)}.`;
    };
    const dibujar = () => { caja.replaceChildren(grupo("Sale de", items, () => sale, v => { if (v === entra) entra = sale; sale = v; dibujar(); }), grupo("Entra en", items, () => entra, v => { if (v === sale) sale = entra; entra = v; dibujar(); })); ver(); };
    i.oninput = ll.oninput = ver; dibujar();
    return [formulario(() => {
      const m = parseMonto(i.value), v = cruza() ? parseMonto(ll.value) : null;
      if (!revisar(err, [isNaN(m), "Escribí un monto mayor a cero.", i], [Number.isNaN(v), "Escribí cuánto entra en la otra cuenta.", ll])) return;
      // The other phone has to see the side it knows; the hidden account goes with its mark. Between two hidden ones, nothing goes out.
      const d = guardarExtra({ id: `traspaso|${crypto.randomUUID()}`, ts: Date.now(), fecha: fecha.value || hoyIso(), sale: marcada(t(sale)), entra: marcada(t(entra)), monto: m, ...(v ? { llega: v } : {}), ...(t(sale).privado && t(entra).privado ? { privado: true } : {}) });
      if (d) { cerrarHoja(); say(`Pasaste ${plata(t(sale))(m)} a ${t(entra).nombre}. No cuenta como gasto.`, "", deshacer(d)); }
    }, el("label", "campo", lbl, i), caja, campoLl, campo("Cuándo", fecha), info, err, enviar("Pasar"))];
  });
}

/* ---------- payday ---------- */
function hojaCobro(p) {
  hoja(p === yo() ? "Cuándo cobrás" : `Cuándo cobra ${tuPareja()}`, () => {
    const previo = planDe(S, p), i = entrada({ type: "number", inputMode: "numeric", min: 1, max: 31, placeholder: "1 a 31", value: previo?.cobro ?? "" }), err = alerta();
    return [el("p", "sub", "Hasta ese día tiene que alcanzar la plata. Si no lo elegís, se usa el día del ingreso más grande de los últimos dos meses."), formulario(() => {
      const d = Number(i.value);
      if (!revisar(err, [!Number.isInteger(d) || d < 1 || d > 31, "Tiene que ser un día del 1 al 31.", i])) return;
      if (guardarExtra({ ...previo, id: `plan|${p}`, cobro: d })) { cerrarHoja(); say(`Listo: el cobro es el día ${d}.`); }
    }, campo("Día del mes", i), err, enviar("Guardar")), previo ? boton("Volver a calcularlo solo", () => { if (quitarExtra(previo.id)) { cerrarHoja(); say("Listo."); } }, "btn soft ancho") : null];
  });
}

// For the + panel: the accounts a payment or an income can go through, only when there is something to choose.
export const cuentasDe = (medio, p) => cuentasPara(cuentas(S), medio, p);

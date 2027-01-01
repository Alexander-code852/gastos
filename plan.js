// Plan: what is coming day by day, and whether something can be bought without running out.
import { parseMonto, fijoActivo } from "./logic.js";
import { porPagar, cobroDe, aumentos, recurrentes, simular, mejorPlan, CUOTAS } from "./plata.js";
import { resumenesPorVenir } from "./calculos.js";
import { S, ahora, guardar } from "./almacen.js";
import { el, icono, fmt, pesos, inputFmt, hoyIso, iso, fechaCorta, fechaLarga, say, mesCorto, mes, cap, opciones } from "./ui.js";
import { V, yo, quien, tuPareja, caras, seccion, guardarGasto } from "./comun.js";
import { campo, entrada, filaBtn, boton } from "./formulario.js";
import { hojaPagar, hojaTarjeta } from "./tarjetas.js";
import { hojaFijo } from "./ajustes.js";
import { hojaEditarMeta } from "./metas.js";
import * as cargar from "./cargar.js";

const DIAS = 30;
const sumarDias = n => { const d = ahora(); return iso(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)); };
const semana = new Intl.DateTimeFormat("es-AR", { weekday: "short" });
const COMO = { fijo: "Se paga a mano", solo: "Se debita solo", tarjeta: "Resumen de la tarjeta" };
let elegido = null;

export function agenda(ir, render) {
  const q = quien() === "ab" ? "todos" : quien(), hoy = hoyIso(), fin = sumarDias(DIAS + 1), pagos = porPagar(S, q, ahora(), fin), subio = aumentos(S.gastos, S.fijos), cobros = (q === "todos" ? ["a", "b"] : [q]).map(p => cobroDe(S, p, ahora())).filter(c => c && c.fecha < fin);
  const todo = [...pagos, ...cobros.map(c => ({ ...c, tipo: "cobro", nombre: `Cobro de ${c.persona === yo() ? "vos" : tuPareja()}`.replace("Cobro de vos", "Tu cobro"), de: c.persona }))].sort((a, b) => a.fecha.localeCompare(b.fecha)), total = pagos.reduce((s, p) => s + p.monto, 0);
  const d = ahora(), lunes = new Date(d.getFullYear(), d.getMonth(), d.getDate() - (d.getDay() + 6) % 7), dias = Array.from({ length: 35 }, (_, i) => iso(new Date(lunes.getFullYear(), lunes.getMonth(), lunes.getDate() + i))), de = f => todo.filter(x => x.fecha === f || (f === hoy && x.fecha < hoy));
  if (elegido && !de(elegido).length) elegido = null;
  const ver = elegido ? de(elegido) : todo, sug = recurrentes(S.gastos, S.fijos, ahora()).slice(0, 2), activos = S.fijos.filter(fijoActivo);
  return [[
    el("div", "titular", el("div", null, el("span", "sub", `Falta pagar en los próximos ${DIAS} días`), el("b", "num", fmt(total))), el("span", "sub", pagos.length === 1 ? "1 pago" : `${pagos.length} pagos`)),
    el("div", "agenda", ..."LMMJVSD".split("").map(x => el("span", null, { "aria-hidden": "true" }, x)), ...dias.map(f => { const l = f < hoy ? [] : de(f), paga = l.some(x => x.tipo !== "cobro"); return el("button", `${f < hoy ? "fue" : f === hoy ? "hoy" : ""} ${paga ? "hay" : l.length ? "cobra" : ""}`, { disabled: !l.length, "aria-pressed": String(elegido === f), "aria-label": `${fechaLarga(f)}: ${l.length ? l.map(x => x.nombre).join(", ") : "nada"}`, onclick: () => { elegido = elegido === f ? null : f; render(); } }, String(+f.slice(8)), el("i")); })),
    elegido ? el("button", "link", { onclick: () => { elegido = null; render(); } }, "Ver todos los días") : null,
    el("div", "list", ...(ver.length ? ver.map(x => renglon(x, subio)) : [el("p", "empty", "No hay pagos a la vista. Cargá los gastos fijos y las tarjetas, y acá vas a ver qué vence cada día.")]))], [
    el("div", "list", filaBtn("super", "¿Lo compramos?", "Mirá si llegan antes de sacar la tarjeta", () => ir("comprar")),
      filaBtn("cal", "Gastos fijos", activos.length ? `${activos.length === 1 ? "1 activo" : `${activos.length} activos`}, ${fmt(activos.reduce((s, f) => s + f.monto, 0))} por mes` : "Alquiler, servicios y suscripciones", () => ir("fijos")),
      filaBtn("avion", "Viajes y eventos", S.viajes.length === 1 ? "1 cargado" : S.viajes.length ? `${S.viajes.length} cargados` : "Cuánto costó en total, y a cada uno", () => ir("viajes"))),
    ...(sug.length ? [seccion("Se repiten todos los meses"), el("div", "list", ...sug.map(s => el("div", "fila", el("span", "grow", s.nombre, el("span", null, `${fmt(s.monto)}, cerca del ${s.dia}`)), el("button", "btn soft", { onclick: () => hojaFijo(null, { ...s }), "aria-label": `Hacer fijo ${s.nombre}` }, "Hacer fijo"))))] : [])]];
}
function renglon(x, subio) {
  const cobro = x.tipo === "cobro", pct = subio[x.id], tarde = x.estado === "vencido", tocar = x.tipo === "fijo" ? () => hojaPagar(x) : x.tipo === "tarjeta" ? () => hojaTarjeta(x.id) : x.tipo === "solo" ? () => hojaFijo(S.fijos.find(f => f.id === x.id)) : null;
  return el(tocar ? "button" : "div", "fila", tocar ? { onclick: tocar } : null, el("span", "cuando", el("b", null, String(+x.fecha.slice(8))), el("span", null, semana.format(new Date(`${x.fecha}T12:00`)).replace(".", ""))),
    el("span", "grow", x.nombre, el("span", tarde || pct ? "aumento" : null, tarde ? `Venció el ${fechaCorta(x.fecha)}` : pct ? `Subió ${pct} %` : cobro ? "Según el último ingreso" : COMO[x.tipo])), caras(x.de), x.monto ? el("span", "num", `${cobro ? "+ " : ""}${cobro ? pesos(x.monto) : fmt(x.monto)}`) : null);
}

/* ---------- ¿Lo compramos? ---------- */
const C = { que: "", monto: "", cuotas: 6, cuota: "" };
export function paginaComprar(ir) {
  const q = quien() === "ab" ? "todos" : quien(), uno = q !== "todos", res = el("div", null, { "aria-live": "polite" });
  const que = entrada({ value: C.que, maxLength: 40, placeholder: "Notebook, heladera, pasajes…", oninput: () => { C.que = que.value; } }), monto = entrada({ value: C.monto, inputMode: "decimal", placeholder: "Por ejemplo 1.200.000", oninput: () => { C.monto = monto.value; ver(); } });
  const cuota = entrada({ value: C.cuota, inputMode: "decimal", placeholder: "Sin interés", oninput: () => { C.cuota = cuota.value; ver(); } }), chips = el("div", "chips one-row", { role: "radiogroup", "aria-label": "En cuántas cuotas" }), otra = entrada({ type: "number", inputMode: "numeric", min: 1, max: 60, placeholder: "1 a 60", value: CUOTAS.includes(C.cuotas) ? "" : C.cuotas, oninput: () => { const n = Number(otra.value); if (Number.isInteger(n) && n >= 1 && n <= 60) { C.cuotas = n; pintar(); } } }), cajaCuota = campo("Valor de la cuota", cuota);
  const pintar = () => { opciones(chips, CUOTAS.map(n => [n, n === 1 ? "1 pago" : `${n} cuotas`]), C.cuotas, n => { C.cuotas = n; C.cuota = cuota.value = ""; otra.value = ""; pintar(); }); cajaCuota.hidden = C.cuotas === 1; ver(); };
  function ver() {
    const m = parseMonto(C.monto), v = C.cuota.trim() ? parseMonto(C.cuota) : m / C.cuotas, r = m > 0 && v > 0 ? simular(S, q, ahora(), { monto: m, cuotas: C.cuotas, cuota: v }) : null;
    if (!(m > 0)) { res.replaceChildren(el("p", "empty", "Escribí cuánto sale y te muestra cómo quedaría cada mes.")); return; }
    if (!r) { res.replaceChildren(el("p", "empty", v > 0 ? "Para calcularlo hace falta saber cuánto entra por mes. Cargá al menos un ingreso." : "Revisá el valor de la cuota."), boton("Cargar un ingreso", cargar.nuevoIngreso, "btn soft ancho")); return; }
    const nom = k => mes(+k.slice(0, 4), k.slice(5) - 1), peor = nom(r.peor.k), mejor = C.cuota.trim() ? null : mejorPlan(S, q, ahora(), m, C.cuotas), max = Math.max(...r.meses.map(x => Math.max(x.sin, x.paga)), 1), alto = x => `${Math.max(0, x) / max * 170}px`, meses = r.meses.slice(0, 12);
    res.replaceChildren(...[
      el("h2", "fallo", r.estado === "si" ? "Sí, se puede" : r.estado === "justo" ? `Se puede, pero ${peor} queda justo` : `No llegan: en ${peor} no alcanza`.replace("No llegan", uno ? "No llega" : "No llegan")),
      el("p", "sub", { style: { fontSize: "15px" } }, `${C.cuotas === 1 ? `Es un pago de ${pesos(v)}` : `Son ${pesos(v)} por mes`}. En ${peor} ${r.peor.queda >= 0 ? `quedarían ${pesos(r.peor.queda)} libres` : `faltarían ${pesos(-r.peor.queda)}`}.${r.recargo >= 1 ? ` Terminan pagando ${pesos(r.total)}: ${Math.round(r.recargo / m * 100)} % más que de contado.` : ""}`),
      el("div", "sec", el("h2", null, "Libre cada mes")), el("div", "legend", el("span", null, el("i", "key k-queda"), "Lo que queda"), el("span", null, el("i", "key k-paga"), "La cuota")),
      el("div", "meses-b", { role: "img", "aria-label": meses.map(x => `${nom(x.k)}: quedan ${pesos(x.queda)}`).join(". ") }, ...meses.map(x => el("div", null, x.paga ? el("i", "paga", { style: { height: alto(Math.min(x.paga, Math.max(x.sin, 0) || x.paga)) } }) : null, el("i", `queda ${x.queda < 0 ? "no" : x.paga && x.queda < r.ingreso * .1 ? "justo" : ""}`, { style: { height: alto(x.queda) } }), el("b", null, compacto(x.queda)), cap(mesCorto(+x.k.slice(0, 4), x.k.slice(5) - 1))))),
      mejor ? el("button", "card", { style: { display: "block", width: "100%" }, onclick: () => { C.cuotas = mejor.cuotas; otra.value = ""; pintar(); } }, el("b", null, `Con ${mejor.cuotas} cuotas ${mejor.estado === "si" ? "queda más cómodo" : "llegan, aunque justo"}`), el("p", "sub", { style: { marginTop: "3px" } }, `Son ${pesos(mejor.cuota)} por mes, y en ${nom(mejor.peor.k)} quedarían ${pesos(mejor.peor.queda)}. Calculado sin interés: tocá para verlo.`)) : null,
      boton("Ya lo compré: cargarlo", () => cargar.nuevoGasto({ medio: "credito", de: uno ? q : "ab", pago: uno ? q : yo(), monto: Math.round(v * C.cuotas * 100) / 100, nota: C.que.trim(), cuotas: C.cuotas })),
      boton("Ahorrar primero con una meta", () => hojaEditarMeta(null, { nombre: C.que.trim(), objetivo: m }), "btn soft ancho"),
      el("p", "sub", { style: { margin: "12px 0" } }, `Cuenta hecha con ${r.meses.length ? `un ingreso de ${pesos(r.ingreso)} por mes` : ""}, ${pesos(r.fijos)} de fijos, ${r.sinGastos ? "sin gastos de otros meses para comparar" : `${pesos(r.variable)} de gastos de todos los días`} y las cuotas que ya vienen. Es una estimación: los sueldos y los precios cambian.`)].filter(Boolean));
  }
  pintar();
  return [[el("div", "apila", campo("Qué es", que), campo("Cuánto sale de contado", monto), el("div", "campo", "En cuántas cuotas", chips), el("div", "par abajo", campo("Otra cantidad", otra), cajaCuota))], [res]];
}
const corto = new Intl.NumberFormat("es-AR", { notation: "compact", maximumFractionDigits: 1 });
const compacto = n => Math.abs(n) >= 1e6 ? corto.format(n).replace(/\s/g, " ") : `${Math.round(n / 1000)} mil`;

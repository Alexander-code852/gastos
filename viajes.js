// Trips and events: how much each one cost, who paid what, and on what.
import { parseMonto } from "./logic.js";
import { resumenViaje, deEsasFechas } from "./calculos.js";
import { S, ahora, guardar } from "./almacen.js";
import { el, icono, ic, fmt, pesos, inputFmt, hoyIso, fechaCorta, say, hoja } from "./ui.js";
import { yo, pareja, tuPareja, etiquetaCat, medida, estadoDe, fila, grande, seccion } from "./comun.js";
import { campo, entrada, formulario, boton, enviar, alerta, cerrarHoja, revisar } from "./formulario.js";

const viaje = id => S.viajes.find(v => v.id === id);
const deshacer = d => [["Deshacer", d]];
const fechas = v => v.desde === v.hasta ? fechaCorta(v.desde) : v.desde.slice(0, 7) === v.hasta.slice(0, 7) && fechaCorta(v.desde).includes(" ") ? `${+v.desde.slice(8)} al ${fechaCorta(v.hasta)}` : `${fechaCorta(v.desde)} al ${fechaCorta(v.hasta)}`;
const cuando = r => r.estado === "durante" ? "En curso" : r.estado === "antes" ? r.faltan === 1 ? "Falta 1 día" : `Faltan ${r.faltan} días` : "Terminó";

export function paginaViajes() {
  const lista = [...S.viajes].sort((a, b) => b.desde.localeCompare(a.desde));
  return [el("div", "metas-g", ...(lista.length ? lista.map(v => {
    const r = resumenViaje(v, S.gastos, ahora());
    return el("section", "card", { "aria-label": v.nombre }, el("button", "line", { onclick: () => hojaViaje(v.id) }, el("span", "ic", icono("avion")), el("span", "grow", el("b", null, v.nombre), el("span", null, `${fechas(v)} · ${cuando(r)}`)), el("b", "num", fmt(r.total)), icono("chev")), medida(estadoDe(r.total, v.presupuesto)));
  }) : [el("div", "card", el("p", "empty", "Un viaje, una mudanza o un cumpleaños: ponele nombre y fechas, y al cargar un gasto de esos días lo sumás con un toque."))])),
  boton("Agregar un viaje o evento", () => editarViaje())];
}
// While a trip is on, how it is going, on Inicio.
export function tarjetaViaje() {
  const h = hoyIso(), v = S.viajes.find(x => x.desde <= h && h <= x.hasta);
  if (!v) return null;
  const r = resumenViaje(v, S.gastos, ahora());
  return el("button", "card line", { onclick: () => hojaViaje(v.id) }, el("span", "ic", icono("avion")), el("span", "grow", el("b", null, v.nombre), el("span", null, r.queda == null ? "En curso" : r.queda >= 0 ? `Quedan ${fmt(r.queda)}` : `${fmt(-r.queda)} más que lo previsto`)), el("b", "num", fmt(r.total)), icono("chev"));
}
export function hojaViaje(id) {
  if (!viaje(id)) return;
  hoja(viaje(id).nombre, () => {
    const v = viaje(id);
    if (!v) return [el("p", "empty", "Este viaje se borró.")];
    const r = resumenViaje(v, S.gastos, ahora()), sueltos = deEsasFechas(v, S.gastos), dos = [yo(), pareja()];
    return [
      el("div", "card ajusta", el("div", "lbl", `${fechas(v)} · ${cuando(r)}`), grande(r.total, "s"), el("div", "sub", r.total ? `${pesos(r.porDia)} por día, en ${r.dias === 1 ? "1 día" : `${r.dias} días`}` : "Todavía no tiene gastos"), medida(estadoDe(r.total, v.presupuesto))),
      r.total ? el("div", "dos", ...dos.map(p => el("div", "card", el("span", "lbl", p === yo() ? "Pagaste vos" : `Pagó ${tuPareja()}`), el("b", "num", fmt(r.pago[p])), el("em", null, `${p === yo() ? "Te tocan" : "Le tocan"} ${fmt(r.toca[p])}`)))) : null,
      sueltos.length ? el("div", "card", el("p", "sub", { style: { marginBottom: "12px" } }, `Hay ${sueltos.length === 1 ? "1 gasto" : `${sueltos.length} gastos`} de esas fechas que no ${sueltos.length === 1 ? "está" : "están"} en el viaje.`), boton("Elegir cuáles sumar", () => sumarGastos(v), "btn soft ancho")) : null,
      ...(r.porCat.length ? [seccion("En qué se fue"), el("div", "list", ...r.porCat.map(([c, m]) => el("div", "fila", ic(c), el("span", "grow", etiquetaCat(c), el("span", null, `${Math.round(m / r.total * 100)} %`)), el("span", "num", fmt(m)))))] : []),
      ...(r.movs.length ? [seccion("Gastos"), el("div", "list", ...r.movs.map(g => fila(g)))] : []),
      el("p", "sub", "Es el total entre los dos. Lo que cada uno marca como privado solo se suma en su teléfono."),
      el("div", "actions", boton("Editar", () => editarViaje(v), "btn soft ancho"), boton("Borrar", () => {
        const d = guardar({ viajes: S.viajes.filter(x => x.id !== v.id) });
        if (d) { cerrarHoja(); say(`Borraste ${v.nombre}. Los gastos quedan.`, "", deshacer(d)); }
      }, "btn soft ancho peligro"))];
  });
}
function sumarGastos(v) {
  hoja(`Sumar a ${v.nombre}`, () => {
    const lista = deEsasFechas(v, S.gastos).sort((a, b) => b.fecha.localeCompare(a.fecha)), cajas = lista.map(g => el("input", null, { type: "checkbox", checked: true, value: g.id }));
    return [formulario(() => {
      const ids = new Set(cajas.filter(c => c.checked).map(c => c.value)), d = ids.size ? guardar({ gastos: S.gastos.map(g => ids.has(g.id) ? { ...g, viaje: v.id } : g) }) : null;
      hojaViaje(v.id);
      if (d) say(ids.size === 1 ? "Sumaste 1 gasto." : `Sumaste ${ids.size} gastos.`, "", deshacer(d));
    }, el("div", "list", ...lista.map((g, i) => el("label", "fila check", cajas[i], el("span", "grow", g.nota || etiquetaCat(g.cat), el("span", null, fechaCorta(g.fecha))), el("span", "num", fmt(g.monto))))), enviar("Sumar los marcados"))];
  });
}
export function editarViaje(v) {
  hoja(v ? "Editar" : "Nuevo viaje o evento", () => {
    const nom = entrada({ value: v?.nombre ?? "", maxLength: 40, placeholder: "Bariloche, cumple de Lu…" }), desde = entrada({ type: "date", value: v?.desde ?? hoyIso() }), hasta = entrada({ type: "date", value: v?.hasta ?? "" }), pres = entrada({ inputMode: "decimal", value: v?.presupuesto ? inputFmt(v.presupuesto) : "", placeholder: "Por ejemplo 900.000" }), err = alerta();
    return [formulario(() => {
      const fin = hasta.value || desde.value, m = pres.value.trim() ? parseMonto(pres.value) : null;
      if (!revisar(err, [!nom.value.trim(), "Poné un nombre, por ejemplo Bariloche.", nom], [!desde.value, "Elegí qué día empieza.", desde], [fin < desde.value, "Termina antes de empezar: revisá las fechas.", hasta], [Number.isNaN(m), "El presupuesto tiene que ser mayor a cero, o quedar vacío.", pres])) return;
      const { presupuesto, ...base } = v ? viaje(v.id) ?? v : { id: crypto.randomUUID(), ts: Date.now() }, n = { ...base, nombre: nom.value.trim(), desde: desde.value, hasta: fin, ...(m ? { presupuesto: m } : {}) };
      if (!guardar({ viajes: [...S.viajes.filter(x => x.id !== n.id), n] })) return;
      say(v ? "Guardado." : `Agregaste ${n.nombre}.`);
      hojaViaje(n.id);
    }, campo("Nombre", nom), el("div", "par", campo("Desde", desde), campo("Hasta", hasta)), campo("Presupuesto, en pesos (opcional)", pres), err, enviar(v ? "Guardar" : "Agregar"))];
  });
}

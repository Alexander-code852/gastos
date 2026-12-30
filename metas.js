// Savings goals of the two: the page, the card on Inicio and their panels.
import { resumenMeta, parseMonto } from "./logic.js";
import { S, ahora, guardar } from "./almacen.js";
import { $, el, icono, fmt, inputFmt, hoyIso, fechaCorta, say, cerrar, hoja, opciones, mesAnio } from "./ui.js";
import { yo, pareja, nombre, nombrePareja, av, grande, seccion } from "./comun.js";

const meta = id => S.metas.find(m => m.id === id);
const orden = (a, b) => b.fecha.localeCompare(a.fecha) || b.ts - a.ts;
const campo = (txt, input) => el("label", "campo", txt, input);
const entrada = (props = {}) => el("input", "inp", { autocomplete: "off", ...props });
const enviar = txt => { const b = el("button", "go", txt); b.type = "submit"; return b; };
const estado = r => !r.falta ? "Llegaron a la meta" : r.vencida ? `Se pasó la fecha: faltan ${fmt(r.falta)}` : `Faltan ${fmt(r.falta)}${r.porMes ? ` · ${fmt(r.porMes)} por mes` : ""}`;

function avance(m, r) {
  const parte = v => `${Math.min(100, v / Math.max(m.objetivo, r.juntado) * 100)}%`;
  return el("div", "bar meta-b", { role: "img", "aria-label": `${r.pct} % de la meta` }, ...[[yo(), "yo"], [pareja(), "pa"]].filter(([p]) => r[p] > 0).map(([p, c]) => el("b", null, { style: { width: parte(r[p]), background: `var(--${c})` } })));
}

export function tarjetaMetas(ir) {
  if (!S.metas.length) return [seccion("Metas en común"), el("button", "card line", { onclick: () => ir("metas") }, el("span", "ic", icono("bandera")), el("span", "grow", el("b", null, "Ahorren juntos para algo"), el("span", null, "Un viaje, un mueble, un fondo de emergencia")), icono("chev"))];
  return [seccion("Metas en común", "Ver todas", () => ir("metas")), el("div", "list", ...S.metas.slice(0, 2).map(m => {
    const r = resumenMeta(m, S.aportes, ahora());
    return el("button", "cat", { onclick: () => hojaMeta(m.id) }, el("div", null, el("span", "corta", m.nombre), el("span", "num", `${r.pct} %`)), avance(m, r), el("div", "sub", estado(r)));
  }))];
}

export function paginaMetas() {
  const total = S.metas.reduce((s, m) => s + resumenMeta(m, S.aportes, ahora()).juntado, 0);
  return [
    el("div", "card ajusta", el("div", "lbl", "Ahorrado entre los dos"), grande(total), el("div", "sub", "Lo que aportan no cuenta como gasto ni cambia quién le debe a quién.")),
    el("div", "metas-g", ...(S.metas.length ? S.metas.map(m => {
      const r = resumenMeta(m, S.aportes, ahora());
      return el("section", "card", { "aria-label": m.nombre }, el("button", "line", { onclick: () => hojaMeta(m.id) }, el("span", "grow", el("b", null, m.nombre), el("span", null, `${fmt(r.juntado)} de ${fmt(m.objetivo)}${m.fecha ? ` · para ${mesAnio(+m.fecha.slice(0, 4), m.fecha.slice(5, 7) - 1).toLowerCase()}` : ""}`)), el("b", "num pct", `${r.pct} %`)),
        avance(m, r), el("div", "sub", estado(r)), el("button", "btn soft ancho", { style: { marginTop: "14px" }, onclick: () => hojaAporte(m.id) }, "Sumar un aporte"));
    }) : [el("div", "card", el("p", "empty", "Todavía no hay metas. Pongan un nombre y cuánto quieren juntar, y cada uno suma cuando puede."))])),
    el("button", "btn ancho", { onclick: () => hojaEditar() }, "Nueva meta")];
}

function hojaMeta(id) {
  if (!meta(id)) return;
  hoja(meta(id).nombre, () => {
    const m = meta(id);
    if (!m) return [el("p", "empty", "Esta meta se borró.")];
    const r = resumenMeta(m, S.aportes, ahora());
    return [
      el("div", "card ajusta", el("div", "lbl", `Juntaron, de una meta de ${fmt(m.objetivo)}`), grande(r.juntado, "s"), avance(m, r), el("div", "leg", ...[yo(), pareja()].map(p => el("div", null, el("i", null, { style: { background: `var(--${p === yo() ? "yo" : "pa"})` } }), p === yo() ? "Pusiste vos" : `Puso ${nombrePareja()}`, el("b", "num", fmt(r[p]))))),
        el("div", "sub", { style: { marginTop: "12px" } }, estado(r), m.fecha ? ` · Hasta el ${fechaCorta(m.fecha)}` : "")),
      el("button", "btn ancho", { onclick: () => hojaAporte(id) }, "Sumar un aporte"),
      el("div", "list", ...(r.lista.length ? [...r.lista].sort(orden).map(x => el("div", "fila", av(x.de), el("span", "grow", nombre(x.de), el("span", null, fechaCorta(x.fecha))), el("span", "num", fmt(x.monto)),
        el("button", "x mini-x", { "aria-label": `Borrar el aporte de ${fmt(x.monto)}`, onclick: () => borrarAporte(x) }, icono("x")))) : [el("p", "empty", "Todavía no hay aportes.")])),
      el("div", "actions", el("button", "btn soft ancho", { onclick: () => hojaEditar(m) }, "Editar"), el("button", "btn soft ancho peligro", { onclick: () => borrarMeta(m) }, "Borrar"))];
  });
}
function borrarAporte(x) {
  const d = guardar({ aportes: S.aportes.filter(a => a.id !== x.id) });
  if (d) say(`Borraste el aporte de ${fmt(x.monto)}.`, "", [["Deshacer", d]]);
}
function borrarMeta(m) {
  const d = guardar({ metas: S.metas.filter(x => x.id !== m.id), aportes: S.aportes.filter(a => a.meta !== m.id) });
  if (!d) return;
  cerrar($("hoja"));
  say(`Borraste la meta ${m.nombre} y sus aportes.`, "", [["Deshacer", d]]);
}

function hojaEditar(m) {
  hoja(m ? "Editar la meta" : "Nueva meta", () => {
    const nom = entrada({ value: m?.nombre ?? "", maxLength: 40, placeholder: "Vacaciones, heladera, auto…" }), obj = entrada({ value: m ? inputFmt(m.objetivo) : "", inputMode: "decimal", placeholder: "Por ejemplo 1.500.000" }), fecha = entrada({ type: "date", value: m?.fecha ?? "" }), err = el("p", "error", { role: "alert" });
    return [el("form", null, { noValidate: true, onsubmit: e => {
      e.preventDefault();
      const v = parseMonto(obj.value), falta = !nom.value.trim() ? ["Poné un nombre, por ejemplo Vacaciones.", nom] : isNaN(v) ? ["Escribí cuánto quieren juntar.", obj] : null;
      if (falta) { err.textContent = falta[0]; falta[1].focus(); return; }
      if ($("hoja").classList.contains("closing")) return;
      const n = { ...(m ?? { id: crypto.randomUUID(), ts: Date.now() }), nombre: nom.value.trim(), objetivo: v };
      if (fecha.value) n.fecha = fecha.value; else delete n.fecha;
      if (!guardar({ metas: m ? S.metas.map(x => x.id === m.id ? n : x) : [...S.metas, n] })) return;
      cerrar($("hoja"));
      say(m ? "Meta actualizada." : `Meta creada: ${n.nombre}.`);
    } }, campo("Para qué", nom), campo("Cuánto quieren juntar, en pesos", obj), campo("Para cuándo (opcional)", fecha), err, enviar("Guardar"))];
  });
}

function hojaAporte(id) {
  let de = yo();
  hoja("Sumar un aporte", () => {
    const i = entrada({ inputMode: "decimal", placeholder: "0" }), fecha = entrada({ type: "date", value: hoyIso() }), err = el("p", "error", { role: "alert" }), caja = el("div", "chips", { role: "radiogroup", "aria-label": "Quién lo puso" });
    const pintar = () => opciones(caja, [[yo(), "Yo"], [pareja(), nombrePareja()]], de, p => { de = p; pintar(); });
    pintar();
    return [el("form", null, { noValidate: true, onsubmit: e => {
      e.preventDefault();
      const monto = parseMonto(i.value);
      if (isNaN(monto)) { err.textContent = "Escribí un monto mayor a cero."; i.focus(); return; }
      if ($("hoja").classList.contains("closing") || !meta(id)) return;
      const antes = resumenMeta(meta(id), S.aportes, ahora()), d = guardar({ aportes: [...S.aportes, { id: crypto.randomUUID(), ts: Date.now(), meta: id, de, monto, fecha: fecha.value || hoyIso() }] });
      if (!d) return;
      const r = resumenMeta(meta(id), S.aportes, ahora());
      cerrar($("hoja"));
      say(antes.falta && !r.falta ? `Llegaron a la meta: ${meta(id).nombre}.` : `Aporte guardado: ${fmt(monto)}. Van ${r.pct} %.`, "", [["Deshacer", d]]);
    } }, el("p", "sub", `Para ${meta(id)?.nombre ?? "la meta"}. La app solo lo anota: la plata la guardan ustedes.`), campo("Monto", i), el("div", "campo", "Quién lo puso", caja), campo("Fecha", fecha), err, enviar("Sumar"))];
  });
}

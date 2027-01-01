// The shopping list of the two: written on either phone, and turned into one expense at the till.
import { compras, listaDeCompras, leerCompra, precioAnterior } from "./plata.js";
import { S, guardar } from "./almacen.js";
import { el, icono, fmt, say } from "./ui.js";
import { yo, caras, seccion } from "./comun.js";
import { guardarExtra, quitarExtra } from "./cuentas.js";
import * as cargar from "./cargar.js";

let borrador = "", escribiendo = false; // the page is redrawn when the other phone adds something: what is being typed stays
export function seccionCompras() {
  const l = listaDeCompras(S), i = el("input", "inp", { value: borrador, maxLength: 60, placeholder: "Leche 1.800", "aria-label": "Qué falta comprar. El precio es opcional", autocomplete: "off", enterKeyHint: "done", oninput: () => { borrador = i.value; }, onfocus: () => { escribiendo = true; }, onblur: () => { if (i.isConnected) escribiendo = false; } });
  if (escribiendo) queueMicrotask(() => { if (i.isConnected) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } });
  const form = el("form", "agregar", { noValidate: true, onsubmit: e => {
    e.preventDefault();
    const c = leerCompra(i.value);
    if (!c) return;
    const precio = c.precio ?? precioAnterior(S, c.texto);
    borrador = ""; escribiendo = true;
    guardarExtra({ id: `compra|${crypto.randomUUID()}`, ts: Date.now(), texto: c.texto, de: yo(), ...(precio ? { precio } : {}) });
  } }, i, (() => { const b = el("button", "btn soft", "Agregar"); b.type = "submit"; return b; })());
  return [seccion("Lista de compras", l.total ? `unos ${fmt(l.total)}` : null), ...l.faltan.map(fila), form,
    l.marcadas.length ? el("button", "btn ancho", { style: { marginTop: "8px" }, onclick: () => comprar(l.marcadas) }, `Cargar la compra${total(l.marcadas) ? ` de ${fmt(total(l.marcadas))}` : ""}`) : l.faltan.length ? null : el("p", "sub", "Lo que falta en casa. Lo ven los dos, y si ponés el precio queda para la próxima.")];
}
const total = l => l.reduce((s, c) => s + (c.precio ?? 0), 0);
function fila(c) {
  const check = el("input", null, { type: "checkbox", checked: !!c.hecho, onchange: () => { const { hecho, ...x } = c; guardarExtra(check.checked ? { ...x, hecho: true } : x); } });
  return el("div", "compra", el("label", null, check, el("span", "grow", c.texto), c.precio ? el("span", "num sub", fmt(c.precio)) : null), caras(c.de), el("button", "x mini-x", { "aria-label": `Borrar ${c.texto} de la lista`, onclick: () => { const d = quitarExtra(c.id); if (d) say(`Sacaste ${c.texto}.`, "", [["Deshacer", d]]); } }, icono("x")));
}
// The items leave the list, and the + panel opens with their total. The last 80 with a price stay aside, to suggest it next time.
function comprar(l) {
  const ids = new Set(l.map(c => c.id)), t = Date.now(), viejas = new Set(compras(S).filter(c => c.comprado).sort((a, b) => b.comprado - a.comprado).slice(80).map(c => c.id)), d = guardar({ ajustes: S.ajustes.filter(x => !viejas.has(x.id) && !(ids.has(x.id) && !x.precio)).map(x => ids.has(x.id) ? { ...x, hecho: undefined, comprado: t } : x) });
  if (!d) return;
  cargar.cargarCon({ monto: total(l) || undefined, nota: "Compras", de: "ab", cat: "super" });
  say("Revisá el total con el ticket y guardá el gasto.", "", [["Devolver a la lista", d]]);
}

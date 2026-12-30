// A short conversation under a shared expense. Both see it; the other one gets a notification.
import { hilo } from "./calculos.js";
import { S, guardar } from "./almacen.js";
import { el, icono, fmt, say, hoja, hojaAbierta } from "./ui.js";
import { yo, nombre, tuPareja, av, etiquetaCat, sinLeer, marcarVistos } from "./comun.js";
import { formulario } from "./formulario.js";

const hora = ts => { const d = new Date(ts), hoy = new Date(); return d.toLocaleString("es-AR", { ...(d.toDateString() === hoy.toDateString() ? {} : { day: "numeric", month: "short" }), hour: "2-digit", minute: "2-digit", hour12: false }); };
let alVer = () => {};
export const conectar = f => { alVer = f; };
let abierto = null; // { id, lista } of the thread on screen
const titulo = g => g.nota || etiquetaCat(g.cat);

function pintar() {
  const cs = hilo(S.comentarios, abierto.id), g = S.gastos.find(x => x.id === abierto.id);
  if (!g || g.de !== "ab") { abierto.lista.replaceChildren(el("p", "empty", "Este gasto ya no es compartido o se borró.")); abierto.form.hidden = true; return; }
  abierto.lista.replaceChildren(...(cs.length ? cs.map(c => el("div", `dicho ${c.de === yo() ? "mio" : ""}`, c.de === yo() ? null : av(c.de, "sm"), el("div", "burbuja", el("span", "vh", `${nombre(c.de)}: `), el("p", null, c.texto), el("span", "sub", hora(c.ts))),
    c.de === yo() ? el("button", "x mini-x", { "aria-label": `Borrar tu comentario: ${c.texto.slice(0, 40)}`, onclick: () => { const d = guardar({ comentarios: S.comentarios.filter(x => x.id !== c.id) }); if (d) say("Borraste el comentario.", "", [["Deshacer", d]]); } }, icono("x")) : null)) : [el("p", "empty", `Preguntale o contale algo a ${tuPareja()} sobre este gasto.`)]));
}
// The thread refreshes by itself when something arrives, without touching what is being typed.
export function refrescarHilo() {
  if (!abierto?.lista.isConnected || !hojaAbierta()) return;
  pintar();
  if (document.visibilityState === "visible" && marcarVistos(hilo(S.comentarios, abierto.id))) alVer();
}
export function hojaHilo(id, alCambiar = () => {}) {
  const g = S.gastos.find(x => x.id === id);
  if (!g) return;
  hoja("Comentarios", () => {
    const t = el("textarea", "inp corto", { maxLength: 300, rows: 2, placeholder: "Escribí un comentario", "aria-label": "Comentario" }), b = el("button", "go", "Comentar");
    b.type = "submit";
    const lista = el("div", "hilo", { role: "log", "aria-live": "polite", "aria-label": "Conversación" }), form = formulario(() => {
      const texto = t.value.trim();
      if (!texto) { t.focus(); return; }
      if (guardar({ comentarios: [...S.comentarios, { id: crypto.randomUUID(), gasto: id, de: yo(), texto, ts: Date.now() }] })) { t.value = ""; pintar(); alCambiar(); lista.lastElementChild?.scrollIntoView({ block: "nearest" }); }
    }, t, b);
    abierto = { id, lista, form };
    pintar();
    return [el("div", "card line", el("span", "grow", el("b", null, titulo(g)), el("span", null, g.pago === yo() ? "Pagaste vos" : `Pagó ${nombre(g.pago)}`)), el("b", "num", fmt(g.monto))), lista, form];
  });
  if (marcarVistos(hilo(S.comentarios, id))) { alVer(); alCambiar(); }
}
// What the other one said and was not read yet, one tap away.
export function tarjetaComentarios() {
  const cs = sinLeer().sort((a, b) => b.ts - a.ts), c = cs[0], g = c && S.gastos.find(x => x.id === c.gasto);
  if (!g) return null;
  return el("button", "card line", { onclick: () => hojaHilo(g.id) }, el("span", "ic auto", icono("globo")), el("span", "grow", el("b", null, cs.length === 1 ? `${nombre(c.de)} comentó en ${titulo(g)}` : `${cs.length} comentarios sin leer`), el("span", "corta", c.texto)), icono("chev"));
}

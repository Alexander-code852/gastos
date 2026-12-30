// The month of the two in one page, and the findings: sentences made only from numbers.
import { resumenDelMes, hallazgos } from "./calculos.js";
import { S, ahora, pref, guardarPref } from "./almacen.js";
import { el, icono, ic, fmt, pesos, usd, mes } from "./ui.js";
import { V, esMesActual, yo, pareja, nombrePareja, tuPareja, av, aFavor, fraseSaldo, saldoHoy, etiquetaCat, gastosVista, grande, seccion } from "./comun.js";

export function frase(h, y, m) {
  const c = h.cat && etiquetaCat(h.cat), act = y === ahora().getFullYear() && m === ahora().getMonth(), contra = `que el promedio de los ${h.meses === 3 ? "tres" : "dos"} meses anteriores${act ? " a esta altura" : ""}`;
  return { sube: () => `${c}: ${h.pct} % más ${contra} (${pesos(h.dif)} más).`, baja: () => `${c}: ${h.pct} % menos ${contra} (${pesos(h.dif)} menos).`, racha: () => `${c} viene subiendo hace tres meses seguidos: ya van ${pesos(h.monto)}.`,
    hormiga: () => `${h.n} gastos hormiga suman ${pesos(h.monto)}, unos ${pesos(h.promedio)} cada uno.`, menor: () => `Fue el mes más bajo de los últimos cuatro, sin contar fijos ni cuotas: ${pesos(h.monto)} menos que el anterior más bajo.` }[h.tipo]();
}
const SIGNO = { sube: "▲", baja: "▼", racha: "▲", hormiga: "•", menor: "▼" };
const lista = (hs, y, m) => el("div", "list hallazgos", ...hs.map(h => el("div", "fila", h.cat ? ic(h.cat) : el("span", "ic", icono(h.tipo === "hormiga" ? "cafe" : "meta")), el("p", "grow", el("b", null, { "aria-hidden": "true" }, `${SIGNO[h.tipo]} `), frase(h, y, m)))));
export function seccionHallazgos() {
  const hs = hallazgos(gastosVista(), V.y, V.m, ahora());
  return hs.length ? [seccion("Para mirar"), lista(hs, V.y, V.m)] : [];
}

const anterior = () => { const h = ahora(); return new Date(h.getFullYear(), h.getMonth() - 1, 1); };
let prestado = false; // the month was changed only to show this page
export function verAnterior() { const p = anterior(); V.y = p.getFullYear(); V.m = p.getMonth(); prestado = true; }
export function devolverMes() { if (!prestado) return; prestado = false; V.y = ahora().getFullYear(); V.m = ahora().getMonth(); }
export const recienCerro = () => esMesActual() && ahora().getDate() <= 7;
// The first week of a month shows how the last one went, until it is closed.
export function tarjetaCierre(ir, render) {
  const p = anterior(), y = p.getFullYear(), m = p.getMonth(), k = `${y}-${String(m + 1).padStart(2, "0")}`;
  if (!recienCerro() || pref("gastos.cierreVisto") === k) return null;
  const r = resumenDelMes(S, y, m);
  if (!r.total) return null;
  return el("section", "card ajusta", el("div", "lbl", `Así cerró ${mes(y, m)}, entre los dos`), grande(r.total, "s"), r.pct != null && el("p", "sub", contra(r, y, m)), r.puso && el("p", "sub", `De lo compartido puso más ${r.puso === yo() ? "vos" : nombrePareja()}: ${fmt(r.pago[r.puso])} de ${fmt(r.compartido)}`.replace("puso más vos", "pusiste más vos")),
    el("div", "chips", { style: { marginTop: "12px" } }, el("button", "btn", { onclick: () => { verAnterior(); ir("resumen"); } }, "Ver el resumen"), el("button", "btn soft", { onclick: () => { guardarPref("gastos.cierreVisto", k); render(); } }, "Cerrar")));
}
const contra = (r, y, m) => { const a = new Date(y, m - 1, 1); return r.pct === 0 ? `Igual que ${mes(a.getFullYear(), a.getMonth())}` : `${r.pct > 0 ? "▲" : "▼"} ${Math.abs(r.pct)} % ${r.pct > 0 ? "más" : "menos"} que ${mes(a.getFullYear(), a.getMonth())} (${fmt(r.anterior)})`; };

export function paginaResumen(cols, saldar) {
  const { y, m } = V, r = resumenDelMes(S, y, m), nom = mes(y, m), act = esMesActual(), hs = hallazgos(S.gastos.filter(g => !g.privado), y, m, ahora()), v = aFavor(r.saldo), hoy = aFavor(saldoHoy().neto);
  if (!r.movs) return [el("div", "card", el("p", "empty", `No hay gastos en ${nom} para resumir.`))];
  const lado = (p, txt) => el("div", "card", el("span", "lbl", av(p, "sm"), txt), el("b", "num", fmt(r.pago[p])), el("em", null, `${p === yo() ? "Te tocaban" : "Le tocaban"} ${fmt(r.leToca[p])}`));
  const cambios = l => l.map(x => el("div", "fila", ic(x.cat), el("span", "grow", etiquetaCat(x.cat), el("span", null, `${fmt(x.anterior)} → ${fmt(x.actual)}`)), el("span", "num", `${x.delta > 0 ? "▲" : "▼"} ${pesos(Math.abs(x.delta))}`)));
  const privados = S.gastos.some(g => g.privado && g.fecha.startsWith(`${y}-${String(m + 1).padStart(2, "0")}`)), metas = [r.metas.pesos && fmt(r.metas.pesos), r.metas.usd && usd(r.metas.usd)].filter(Boolean).join(" y ");
  return cols([
    el("section", "card ajusta", el("div", "lbl", act ? "Van gastando entre los dos" : "Gastaron entre los dos"), grande(r.total), el("div", "sub", act ? `El mes todavía no terminó.${r.anterior ? ` ${mes(new Date(y, m - 1).getFullYear(), new Date(y, m - 1).getMonth()).replace(/^./, c => c.toUpperCase())} completo fueron ${fmt(r.anterior)}.` : ""}` : r.pct == null ? "Sin gastos el mes anterior para comparar" : contra(r, y, m)),
      el("div", "leg", { style: { marginTop: "16px" } }, ...[[yo(), "Tu parte"], [pareja(), `La parte de ${tuPareja()}`]].map(([p, t]) => el("div", null, el("i", null, { style: { background: `var(--${p === yo() ? "yo" : "pa"})` } }), t, el("b", "num", fmt(r.toca[p])))))),
    ...(r.compartido ? [seccion("De lo compartido", fmt(r.compartido)), el("div", "dos", lado(yo(), "Pusiste vos"), lado(pareja(), `Puso ${tuPareja()}`))] : []),
    el("div", "card line", el("span", "ic", icono(v ? "duo" : "tilde")), el("span", "grow", el("b", null, v ? act ? `${fraseSaldo(r.saldo)} ${fmt(Math.abs(v))}` : `Al cerrar ${nom}, ${fraseSaldo(r.saldo).replace(/^Le/, "le")} ${fmt(Math.abs(v))}` : act ? "Están a mano" : `Cerraron ${nom} a mano`), !act && v !== hoy ? el("span", null, hoy ? `Hoy: ${fraseSaldo(saldoHoy().neto)} ${fmt(Math.abs(hoy))}` : "Hoy están a mano") : null), hoy ? el("button", "btn soft", { onclick: saldar }, "Saldar") : null),
    privados ? el("p", "sub", { style: { margin: "0 4px 12px" } }, "No cuenta lo que marcaste “Solo yo lo veo”, para que los dos vean los mismos números.") : null], [
    ...(hs.length ? [seccion("Para mirar"), lista(hs, y, m)] : []),
    ...(r.suben.length ? [seccion(act ? "Ya subió" : "Lo que subió"), el("div", "list", ...cambios(r.suben))] : []),
    ...(r.bajan.length && !act ? [seccion("Lo que bajó"), el("div", "list", ...cambios(r.bajan))] : []),
    seccion("Además"),
    el("div", "list", el("div", "fila", el("span", "ic", icono("cafe")), el("span", "grow", "Gastos hormiga", el("span", null, r.hormigaN === 1 ? "1 gasto" : `${r.hormigaN} gastos`)), el("span", "num", fmt(r.hormiga))),
      el("div", "fila", el("span", "ic", icono("bandera")), el("span", "grow", "Para las metas", el("span", null, r.metas.nombres.join(", ") || "Sin aportes")), metas ? el("span", "num", metas) : null))]);
}

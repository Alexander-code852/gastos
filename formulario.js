// Pieces of the forms inside a panel, shared by every screen that has one.
import { $, el, icono, say, cerrar, opciones } from "./ui.js";

export const cerrarHoja = () => cerrar($("hoja"));
export const campo = (txt, input, ayuda) => el("label", "campo", txt, input, ayuda && el("span", "sub", ayuda));
export const entrada = (props = {}) => el("input", "inp", { autocomplete: "off", ...props });
export const formulario = (alEnviar, ...hijos) => el("form", null, { noValidate: true, onsubmit: e => { e.preventDefault(); if (!$("hoja").classList.contains("closing")) alEnviar(e); } }, ...hijos);
export const boton = (txt, fn, cls = "btn ancho") => el("button", cls, { onclick: fn }, txt);
export const enviar = txt => { const b = el("button", "go", txt); b.type = "submit"; return b; };
export const alerta = () => el("p", "error", { role: "alert" });
export const filaBtn = (icon, titulo, sub, fn, extra) => el("button", "fila", { onclick: fn }, icon && el("span", "ic", icono(icon)), el("span", "grow", titulo, sub && el("span", null, sub)), extra, icono("chev"));
// A group of options with its own label, redrawn on each pick. valor() reads the current choice.
export function grupo(titulo, items, valor, elegir) {
  const caja = el("div", "chips", { role: "radiogroup", "aria-label": titulo });
  const dibujar = () => opciones(caja, items(), valor(), v => { elegir(v); dibujar(); });
  dibujar();
  return el("div", "campo", titulo, caja);
}
// On/off with its own text. fn(on) may be async; if it fails, the switch goes back.
export function llave(etiqueta, valor, fn) {
  const i = el("input", null, { type: "checkbox", role: "switch", checked: valor, onchange: async () => { i.disabled = true; try { await fn(i.checked); } catch (x) { i.checked = !i.checked; say(textoDe(x), "err"); } finally { i.disabled = false; } } });
  return el("label", "switch", etiqueta, i);
}
const textoDe = x => { if (x?.name === "ErrorSync") return x.message; console.error(x); return "Algo falló. Probá de nuevo."; };
// Runs a server action with its button blocked, and shows what went wrong in words.
export function conEspera(fn, err) {
  return async e => {
    const b = e?.submitter ?? e?.currentTarget;
    if (b) b.disabled = true;
    if (err) err.textContent = "";
    try { await fn(e); } catch (x) { const t = textoDe(x); if (err) err.textContent = t; else say(t, "err"); } finally { if (b) b.disabled = false; }
  };
}
// In a form made of a list of checks: shows the first one that fails and goes to its field. True when all is well.
export function revisar(err, ...controles) {
  const falla = controles.find(([mal]) => mal);
  err.textContent = falla?.[1] ?? "";
  falla?.[2]?.focus();
  return !falla;
}

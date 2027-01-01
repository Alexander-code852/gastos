// Shared bits of interface: elements, money and dates, icons, toast, panels and rows that slide.
import { CAT } from "./logic.js";
import { ahora } from "./almacen.js";

export const $ = id => document.getElementById(id);
// el("button", "btn soft", { onclick }, "Texto", otroNodo): plain objects set properties and attributes, null is skipped.
export function el(tag, cls, ...hijos) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (tag === "button") e.type = "button";
  for (const h of hijos.flat()) {
    if (h == null || h === false) continue;
    if (h instanceof Node || typeof h !== "object") e.append(h);
    else for (const [k, v] of Object.entries(h)) {
      if (k === "style") for (const [p, x] of Object.entries(v)) e.style.setProperty(p.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`), x);
      else if (k in e) e[k] = v; else e.setAttribute(k, v);
    }
  }
  return e;
}
export const svg = (tag, attrs = {}, ...hijos) => {
  const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...hijos);
  return e;
};

const money = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 2 });
const plano = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 });
export const fmt = n => money.format(n).replace(/,00$/, "");
export const pesos = n => fmt(Math.round(n)); // whole pesos where space is tight
export const inputFmt = n => plano.format(n); // "150.000" or "1.500,5", both read back by parseMonto
export const usd = n => `US$ ${plano.format(n)}`;
export const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const nombreMes = new Intl.DateTimeFormat("es-AR", { month: "long" }), corto = new Intl.DateTimeFormat("es-AR", { month: "short" });
export const mes = (y, m) => nombreMes.format(new Date(y, m, 1));
export const mesAnio = (y, m) => `${cap(mes(y, m))} ${y}`;
export const mesCorto = (y, m) => corto.format(new Date(y, m, 1)).replace(".", "");
export const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const hoyIso = () => iso(ahora());
export const ayerIso = () => { const d = ahora(); d.setDate(d.getDate() - 1); return iso(d); };
const diaFmt = new Intl.DateTimeFormat("es-AR", { weekday: "short", day: "numeric", month: "short" });
export const fechaLarga = f => cap(diaFmt.format(new Date(`${f}T12:00`)));
export function fechaCorta(f) {
  if (f === hoyIso()) return "Hoy";
  if (f === ayerIso()) return "Ayer";
  const [y, m, d] = f.split("-").map(Number);
  return `${d} ${mesCorto(y, m - 1)}` + (y !== ahora().getFullYear() ? ` ${y}` : "");
}

/* ---------- icons: 24×24 strokes ---------- */
const ICONOS = {
  kiosco: "M6 8h12l-1 12H7L6 8Z M9 8V6a3 3 0 0 1 6 0v2",
  cafe: "M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 10.5h1.5a2.5 2.5 0 0 1 0 5H16M8 3.5V6M12 3.5V6",
  delivery: "M7 3v7a2 2 0 0 0 2 2v9M11 3v7a2 2 0 0 1-2 2M9 3v5M17 21v-7M17 14c-1.700 0-3-1.500-3-5s1.500-6 3-6z",
  comida: "M7 3v18M4.500 3v5a2.500 2.500 0 0 0 5 0V3M17 21V3c-2.200 1.200-3 4-3 8h3",
  super: "M3.500 5h2.200L8 15.500h9.500L19.500 8H7M10.700 19a1.200 1.200 0 1 1-2.400 0 1.200 1.200 0 0 1 2.400 0ZM17.700 19a1.200 1.200 0 1 1-2.400 0 1.200 1.200 0 0 1 2.400 0Z",
  transporte: "M4 16v-3.500L6 7h12l2 5.500V16M4 16h16M4 16v2.500M20 16v2.500M7.500 13h.01M16.500 13h.01",
  salidas: "M8 3h8v4a4 4 0 0 1-8 0V3ZM12 11v9M8 20h8",
  servicios: "M9 18h6M10 21h4M12 3a6 6 0 0 0-3.500 10.900c.600.500 1 1.200 1 2.100h5c0-.900.400-1.600 1-2.100A6 6 0 0 0 12 3z",
  salud: "M5.300 13.700l8.400-8.400a3.500 3.500 0 0 1 5 5l-8.400 8.400a3.500 3.500 0 0 1-5-5ZM9.500 9.500l5 5",
  ropa: "M9 4 4 7l2 4 2-1v10h8V10l2 1 2-4-5-3a3 3 0 0 1-6 0Z",
  hogar: "M4 11 12 4l8 7M6 9.500V20h12V9.500M10 20v-5h4v5",
  suscripciones: "M17 3l3 3-3 3M4 11V9a3 3 0 0 1 3-3h13M7 21l-3-3 3-3M20 13v2a3 3 0 0 1-3 3H4",
  otros: "M6.700 12a.700.700 0 1 1-1.400 0 .700.700 0 0 1 1.400 0ZM12.700 12a.700.700 0 1 1-1.400 0 .700.700 0 0 1 1.400 0ZM18.700 12a.700.700 0 1 1-1.400 0 .700.700 0 0 1 1.400 0Z",
  ingreso: "M12 4v11M7 10l5 5 5-5M5 20h14",
  zap: "M13 3 5 13.500h6L10 21l9-11h-6.500z", x: "M6 6l12 12M18 6 6 18", chev: "m9 6 6 6-6 6", back: "m15 6-6 6 6 6", abajo: "m6 9 6 6 6-6",
  card: "M5.500 6h13A2.500 2.500 0 0 1 21 8.500v7a2.500 2.500 0 0 1-2.500 2.500h-13A2.500 2.500 0 0 1 3 15.500v-7A2.500 2.500 0 0 1 5.500 6ZM3 10.500h18",
  cal: "M6.500 5.500h11A2.500 2.500 0 0 1 20 8v9a2.500 2.500 0 0 1-2.500 2.500h-11A2.500 2.500 0 0 1 4 17V8a2.500 2.500 0 0 1 2.500-2.500ZM4 10h16M8.500 3.500v3M15.500 3.500v3",
  meta: "M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0ZM12 4v8l6 4", nota: "M5 19l1-4L16.500 4.500l3 3L9 18l-4 1ZM14.500 6.500l3 3",
  ojo: "M12 9v4M12 16.500h.01M12 4 3 19.500h18z", nube: "M7 18.500a4 4 0 0 1-.5-8 5.500 5.500 0 0 1 10.700 1A3.500 3.500 0 0 1 17 18.500z",
  duo: "M12.200 9a3.200 3.200 0 1 1-6.400 0 3.200 3.200 0 0 1 6.400 0ZM19.100 10a2.600 2.600 0 1 1-5.200 0 2.600 2.600 0 0 1 5.200 0ZM3.500 19c.600-3 2.700-4.600 5.500-4.600s4.900 1.600 5.500 4.600M15.500 15c2.500 0 4.300 1.300 5 3.800",
  candado: "M7 11h10a1.500 1.500 0 0 1 1.500 1.500v6A1.500 1.500 0 0 1 17 20H7a1.500 1.500 0 0 1-1.500-1.500v-6A1.500 1.500 0 0 1 7 11ZM8.500 11V8a3.500 3.500 0 0 1 7 0v3",
  campana: "M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 1.500h-15ZM10 20.500h4", bandera: "M6 21V4M6 4.500h11l-2.500 3.700L17 12H6",
  avion: "M10.500 13.500 3.500 11l1.300-1.300 7 .7L16 6.200c.900-.900 2.500-1.400 3-.9s0 2.100-.9 3l-4.200 4.200.7 7L13.300 20.800l-2.800-7.300ZM8 16l-2.500 2.500",
  globo: "M5.500 5h13A1.500 1.500 0 0 1 20 6.500v8a1.500 1.500 0 0 1-1.500 1.500H11l-4.500 4v-4h-1A1.500 1.500 0 0 1 4 14.500v-8A1.500 1.500 0 0 1 5.500 5Z",
  foto: "M4 8.500A1.500 1.500 0 0 1 5.500 7H8l1.500-2.500h5L16 7h2.500A1.500 1.500 0 0 1 20 8.500v9a1.500 1.500 0 0 1-1.500 1.500h-13A1.500 1.500 0 0 1 4 17.500ZM15.300 12.700a3.300 3.300 0 1 1-6.600 0 3.300 3.300 0 0 1 6.600 0Z",
  llave: "M12 8.500a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM10.900 11.400 19 19.500M15.500 16l2-2M18 18.500l1.500-1.500", voz: "M12 4a2.500 2.500 0 0 1 2.500 2.500v5a2.500 2.500 0 0 1-5 0v-5A2.500 2.500 0 0 1 12 4ZM6.500 11a5.500 5.500 0 0 0 11 0M12 16.500V20M9 20h6",
  grilla: "M5 5h5.500v5.500H5ZM13.500 5H19v5.500h-5.500ZM5 13.500h5.500V19H5ZM13.500 13.500H19V19h-5.500Z", reglas: "M4 7h9M17 7h3M4 17h3M11 17h9M17 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM11 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z", tabla: "M4.500 5h15v14h-15ZM4.500 10h15M4.500 14.500h15M10 10v9", subir: "M12 15V4M7 9l5-5 5 5M5 20h14",
  tilde: "m5.500 12.500 4.500 4.500 9-10",
  mas: "M12 5v14M5 12h14",
  banco: "m4 9 8-5 8 5zM6 9v8M10 9v8M14 9v8M18 9v8M4 20h16", mp: "M4 7h14.500A1.500 1.500 0 0 1 20 8.500v9a1.500 1.500 0 0 1-1.500 1.500h-13A1.500 1.500 0 0 1 4 17.500zM4 7l11-3v3M16 13h.01",
  efectivo: "M3 7h18v10H3zM12 14.300a2.300 2.300 0 1 0 0-4.600 2.300 2.300 0 0 0 0 4.600z", dolares: "M12 3.500v17M16 7.500c-.800-1.300-2.200-2-4-2-2.300 0-4 1.100-4 3 0 4.300 8.300 2.200 8.300 6.700 0 2-1.800 3.300-4.300 3.300-2.100 0-3.700-.900-4.500-2.500",
  pase: "M4 8.500h15M15 4.500l4 4-4 4M20 15.500H5M9 11.500l-4 4 4 4", lupa: "M17 11a6 6 0 1 1-12 0 6 6 0 0 1 12 0ZM15.500 15.500 20 20",
  // from Feather (MIT)
  ajustes: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19.400 15a1.650 1.650 0 0 0 .33 1.820l.06.06a2 2 0 1 1-2.830 2.830l-.06-.06a1.650 1.650 0 0 0-2.800 1.170V21a2 2 0 0 1-4 0v-.09A1.650 1.650 0 0 0 9 19.400a1.650 1.650 0 0 0-1.820.33l-.06.06a2 2 0 1 1-2.830-2.830l.06-.06A1.650 1.650 0 0 0 4.600 15a1.650 1.650 0 0 0-1.510-1H3a2 2 0 0 1 0-4h.09A1.650 1.650 0 0 0 4.600 9a1.650 1.650 0 0 0-.33-1.820l-.06-.06a2 2 0 1 1 2.830-2.830l.06.06A1.650 1.650 0 0 0 9 4.600a1.650 1.650 0 0 0 1-1.510V3a2 2 0 0 1 4 0v.09a1.650 1.650 0 0 0 1 1.510 1.650 1.650 0 0 0 1.820-.33l.06-.06a2 2 0 1 1 2.830 2.830l-.06.06A1.650 1.650 0 0 0 19.400 9a1.650 1.650 0 0 0 1.510 1H21a2 2 0 0 1 0 4h-.09a1.650 1.650 0 0 0-1.510 1Z",
  tel: "M8.500 3h7A1.500 1.500 0 0 1 17 4.500v15a1.500 1.500 0 0 1-1.500 1.500h-7A1.500 1.500 0 0 1 7 19.500v-15A1.500 1.500 0 0 1 8.500 3ZM11 18h2",
};
export const icono = (n, cls = "") => svg("svg", { viewBox: "0 0 24 24", "aria-hidden": "true", ...(cls ? { class: cls } : {}) }, svg("path", { d: ICONOS[n] }));
// A category's tile; custom categories show their initial.
export const ic = (id, cls = "") => el("span", `ic ${cls}`, { "aria-hidden": "true" }, ICONOS[id] ? icono(id) : (CAT[id]?.label ?? "?").charAt(0).toUpperCase());

/* ---------- toast ---------- */
let timer = 0;
export function say(texto, tipo = "", acciones = []) {
  const t = $("toast");
  $("toastTxt").textContent = texto;
  $("toastBtns").replaceChildren(...acciones.map(([txt, fn]) => el("button", null, { onclick: () => { callar(); fn(); } }, txt)));
  t.className = tipo;
  // In the top layer the toast shows above an open panel; re-showing puts it above the newest one.
  try { t.hidePopover(); } catch {}
  try { t.showPopover(); } catch {}
  clearTimeout(timer);
  timer = setTimeout(callar, tipo || acciones.length ? 7000 : 4500);
}
export function callar() { try { $("toast").hidePopover(); } catch {} }

/* ---------- panels ---------- */
export const calm = matchMedia("(prefers-reduced-motion: reduce)");
const ancho = matchMedia("(min-width: 620px)");
export function cerrar(d) {
  if (!d.open || d.classList.contains("closing")) return;
  if (calm.matches) { d.close(); return; }
  d.classList.add("closing");
  const fin = () => { d.removeEventListener("animationend", fin); clearTimeout(t); if (d.classList.contains("closing")) { d.classList.remove("closing"); d.close(); } };
  const t = setTimeout(fin, 400);
  d.addEventListener("animationend", fin);
}
export function abrir(d) {
  d.classList.remove("closing");
  d.style.transform = "";
  if (!d.open) d.showModal();
}
export function panel(d, cabeza, x) {
  d.addEventListener("close", () => { d.style.transform = ""; });
  d.addEventListener("cancel", e => { e.preventDefault(); cerrar(d); });
  // The panel fills the dialog, so a click whose target is the dialog itself landed on the backdrop.
  d.addEventListener("click", e => { if (e.target === d) cerrar(d); });
  x.onclick = () => cerrar(d);
  let y0 = null;
  cabeza.addEventListener("pointerdown", e => {
    if (e.target.closest("button") || ancho.matches) return; // on wide screens it is a centered dialog
    y0 = e.clientY;
    try { cabeza.setPointerCapture(e.pointerId); } catch {}
    d.classList.add("drag");
  });
  cabeza.addEventListener("pointermove", e => { if (y0 != null) d.style.transform = `translateY(${Math.max(0, e.clientY - y0)}px)`; });
  const fin = e => {
    if (y0 == null) return;
    const dy = e.clientY - y0;
    y0 = null;
    d.classList.remove("drag");
    if (dy > 90) cerrar(d); else d.style.transform = "";
  };
  cabeza.addEventListener("pointerup", fin);
  cabeza.addEventListener("pointercancel", fin);
}
let dibujarHoja = null;
export const hojaAbierta = () => $("hoja").open;
// dibujar() returns the panel's content; it runs again when the data changes, unless something is being typed in it.
export function hoja(titulo, dibujar) {
  dibujarHoja = dibujar;
  $("hojaTitle").textContent = titulo;
  $("hojaBody").replaceChildren(...dibujar().filter(Boolean));
  $("hojaBody").scrollTop = 0;
  abrir($("hoja"));
}
export function refrescarHoja() {
  if (!$("hoja").open || !dibujarHoja || $("hojaBody").querySelector("form, input, textarea")) return;
  $("hojaBody").replaceChildren(...dibujarHoja().filter(Boolean));
}

/* ---------- controls ---------- */
export async function copiar(texto, listo = "Copiado.") {
  try { await navigator.clipboard.writeText(texto); say(listo); } catch { say("No se pudo copiar. Mantené apretado el texto para copiarlo.", "err"); }
}
export function opciones(caja, items, elegido, alElegir, cls = "chip") {
  const nuevos = items.map(([id, ...cont]) => el("button", cls, { role: "radio", "aria-checked": String(id === elegido), onclick: () => alElegir(id) }, ...cont));
  const foco = [...caja.children].indexOf(document.activeElement);
  caja.replaceChildren(...nuevos);
  if (foco >= 0) nuevos[foco]?.focus(); // redrawn under the keyboard's focus
}
// Arrow keys move inside a group of options, as a radio group should.
document.addEventListener("keydown", e => {
  const g = e.target.closest?.('[role="radiogroup"]');
  const paso = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
  if (!g || !paso) return;
  const r = [...g.querySelectorAll('[role="radio"]')], i = r.indexOf(e.target);
  if (i < 0) return;
  e.preventDefault();
  const sig = r[(i + paso + r.length) % r.length];
  sig.focus(); sig.click();
});

// Mail-style rows: drag left to uncover Borrar, past half the width deletes. A drag never opens the editor.
let abierta = null;
export function deslizable(row, borrar) {
  const cara = row.querySelector(".edit"), del = row.querySelector(".del"), W = 88;
  let x0 = 0, y0 = 0, dx = 0, modo = null; // "x" or "y" once the gesture's direction is known
  const mover = v => { cara.style.transform = v ? `translateX(${v}px)` : ""; };
  const abrirFila = () => { if (abierta && abierta !== row) abierta._cerrar(); mover(-W); row.classList.add("open"); abierta = row; };
  const cerrarFila = row._cerrar = () => { mover(0); row.classList.remove("open"); if (abierta === row) abierta = null; };
  row.addEventListener("pointerdown", e => {
    if (e.button || e.target === del) return;
    if (abierta && abierta !== row) abierta._cerrar();
    x0 = e.clientX; y0 = e.clientY; dx = 0; modo = null;
  });
  row.addEventListener("pointermove", e => {
    if (modo === "y" || !e.buttons && e.pointerType === "mouse") return;
    const mx = e.clientX - x0, my = e.clientY - y0;
    if (!modo) {
      if (Math.abs(mx) < 8 && Math.abs(my) < 8) return;
      modo = Math.abs(mx) > Math.abs(my) ? "x" : "y";
      if (modo === "y") return;
      row.classList.add("drag");
      try { row.setPointerCapture(e.pointerId); } catch {} // throws if the pointer already ended
    }
    dx = Math.min(0, (row.classList.contains("open") ? -W : 0) + mx);
    mover(dx);
  });
  const fin = () => {
    if (modo !== "x") return;
    row.classList.remove("drag");
    if (-dx > row.offsetWidth / 2) {
      row.classList.add("open");
      mover(-row.offsetWidth);
      setTimeout(() => { borrar(); if (row.isConnected) cerrarFila(); }, calm.matches ? 0 : 180);
    } else if (-dx > W / 2) abrirFila();
    else cerrarFila();
  };
  row.addEventListener("pointerup", fin);
  row.addEventListener("pointercancel", fin);
  // The click that ends a drag, or a tap on an open row, only closes it.
  row.addEventListener("click", e => {
    if (e.target === del) return;
    if (modo === "x" || row.classList.contains("open")) {
      e.stopPropagation(); e.preventDefault();
      if (modo !== "x") cerrarFila();
      modo = null;
    }
  }, true);
  del.addEventListener("focus", abrirFila);
  del.addEventListener("blur", () => { if (!row.matches(":hover")) cerrarFila(); });
}
document.addEventListener("pointerdown", e => { if (abierta && !abierta.contains(e.target)) abierta._cerrar(); });

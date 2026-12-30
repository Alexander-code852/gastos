// What the app knows and where it is saved. Every write goes through guardar(): phone first, screen and sync afterwards.
import { leerCategorias, usarCategorias, completar, leerHogar, leerPersona, migrarPresupuestos } from "./logic.js";
import { marcarCambios, metaVacia, TABLAS } from "./sync.js";

export const KEYS = { gastos: "gastos.v1", ingresos: "gastos.ingresos", presupuestos: "gastos.limites", fijos: "gastos.fijos", reglas: "gastos.reglas",
  pendientes: "gastos.pendientes", pagos: "gastos.pagos", metas: "gastos.metas", aportes: "gastos.aportes", categorias: "gastos.categorias", ajustes: "gastos.hogar",
  tarjetas: "gastos.tarjetas", viajes: "gastos.viajes", comentarios: "gastos.comentarios" };
const META_KEY = "gastos.sync", YO_KEY = "gastos.yo", VIEJOS = "gastos.presupuestos", COPIA_KEY = "gastos.antesDePareja";

// ?demo=1 runs on sample data in memory: it never reads or writes what is saved on the phone, and never talks to a server.
const url = new URL(location.href);
export const demo = url.searchParams.has("demo");
const memoria = new Map();
export const ls = demo
  ? { getItem: k => memoria.get(k) ?? null, setItem: (k, v) => { memoria.set(k, String(v)); }, removeItem: k => { memoria.delete(k); } }
  : localStorage;
const hoyDemo = demo && /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get("hoy") ?? "") ? url.searchParams.get("hoy") : null;
export const ahora = () => hoyDemo ? new Date(`${hoyDemo}T21:30:00`) : new Date();
if (demo) {
  const { datosDemo } = await import("./demo.js");
  for (const [k, v] of Object.entries(datosDemo(ahora(), url.searchParams.get("demo"), url.searchParams.get("pareja") ?? undefined))) ls.setItem(k, typeof v === "string" ? v : JSON.stringify(v));
}

export const pref = (k, porDefecto = null) => { try { return ls.getItem(k) ?? porDefecto; } catch { return porDefecto; } };
export const guardarPref = (k, v) => { try { v == null ? ls.removeItem(k) : ls.setItem(k, v); } catch {} };
export function leer(key, porDefecto) {
  const raw = pref(key);
  try { return JSON.parse(raw) ?? porDefecto; } catch {
    guardarPref(`${key}.dañado`, raw); // never let the next save silently replace something we could not read
    return porDefecto;
  }
}
// Money in is noted without asking unless it is turned off in Fuentes; optionally as private.
export const cobros = { solos: () => pref("gastos.cobros", "1") !== "0", privados: () => pref("gastos.cobrosPrivados") === "1" };
const lista = key => { const v = leer(key, []); return Array.isArray(v) ? v : []; };

// Before the first change, what the previous version had is copied as it was. The old keys are never deleted.
if (!demo && pref(COPIA_KEY) == null && pref(KEYS.ajustes) == null) {
  const viejo = Object.fromEntries([KEYS.gastos, KEYS.ingresos, KEYS.fijos, KEYS.categorias, VIEJOS].map(k => [k, pref(k)]).filter(([, v]) => v != null));
  if (Object.keys(viejo).length) guardarPref(COPIA_KEY, JSON.stringify(viejo));
}

const yo = pref(YO_KEY) === "b" ? "b" : "a";
export const S = {
  yo,
  gastos: lista(KEYS.gastos).map(g => completar(g, yo)),
  ingresos: lista(KEYS.ingresos).map(x => x.de === "a" || x.de === "b" ? x : { ...x, de: yo }),
  fijos: lista(KEYS.fijos).map(f => completar(f, yo)),
  presupuestos: pref(KEYS.presupuestos) == null ? migrarPresupuestos(leer(VIEJOS, null), yo) : lista(KEYS.presupuestos),
  reglas: lista(KEYS.reglas),
  pendientes: lista(KEYS.pendientes),
  pagos: lista(KEYS.pagos),
  metas: lista(KEYS.metas),
  aportes: lista(KEYS.aportes),
  categorias: leerCategorias(leer(KEYS.categorias, null)),
  ajustes: lista(KEYS.ajustes),
  tarjetas: lista(KEYS.tarjetas),
  viajes: lista(KEYS.viajes),
  comentarios: lista(KEYS.comentarios),
};
usarCategorias(S.categorias);
export let meta = { ...metaVacia(), ...leer(META_KEY, {}) };
// An older version skips the tables it does not know but still moves its place forward, so after an update everything is read once more.
if (pref("gastos.tablas") !== String(TABLAS.length)) {
  if (meta.cursor) { meta = { ...meta, cursor: 0 }; guardarPref(META_KEY, JSON.stringify(meta)); }
  guardarPref("gastos.tablas", String(TABLAS.length));
}

export const hogar = () => leerHogar(S.ajustes.find(a => a.id === "hogar"));
export const persona = p => leerPersona(S.ajustes.find(a => a.id === `persona|${p}`));

let alGuardar = () => {};
export const cuandoGuarda = f => { alGuardar = f; };

// Writes every key first and only then swaps memory; if any write fails, the earlier ones are rolled back.
export function escribir({ colecciones = {}, meta: m = meta, yo: y = S.yo }) {
  const datos = [...Object.entries(colecciones).map(([t, v]) => [KEYS[t], JSON.stringify(v)]), [META_KEY, JSON.stringify(m)], [YO_KEY, y]];
  const antes = [];
  try {
    for (const [k, v] of datos) { antes.push([k, ls.getItem(k)]); ls.setItem(k, v); }
  } catch {
    for (const [k, v] of antes) guardarPref(k, v);
    return false;
  }
  Object.assign(S, colecciones, { yo: y });
  meta = m;
  if (colecciones.categorias) { S.categorias = leerCategorias(colecciones.categorias); usarCategorias(S.categorias); }
  return true;
}

// Saves changed lists. Returns null if the phone could not write, or a function that undoes just this change:
// it works record by record, so whatever arrived from the other phone in the meantime stays.
// `silenciosas` are lists whose change is not news for the other phone (a fixed expense moving to its next month).
export function guardar(cambios, { silenciosas = [], persona = S.yo } = {}) {
  // Comments live as long as their expense is there and shared.
  if (cambios.gastos && S.comentarios.length) {
    const eran = new Set(S.gastos.filter(g => g.de === "ab").map(g => g.id)), son = new Set(cambios.gastos.filter(g => g.de === "ab").map(g => g.id)), base = cambios.comentarios ?? S.comentarios;
    const quedan = base.filter(c => !eran.has(c.gasto) || son.has(c.gasto));
    if (quedan.length < base.length) cambios = { ...cambios, comentarios: quedan };
  }
  const tablas = Object.keys(cambios).filter(t => !silenciosas.includes(t));
  const antes = Object.fromEntries(tablas.map(t => [t, S[t]]));
  const r = marcarCambios(antes, Object.fromEntries(tablas.map(t => [t, cambios[t]])), meta, Date.now());
  if (!escribir({ colecciones: { ...cambios, ...r.colecciones }, meta: r.meta, yo: persona })) { alGuardar(false); return null; }
  alGuardar(true);
  const inversos = tablas.map(t => {
    const despues = new Map(S[t].map(x => [x.id, x])), previos = new Map(antes[t].map(x => [x.id, x]));
    return [t, new Set([...despues.keys()].filter(id => !previos.has(id))), antes[t].filter(x => JSON.stringify(despues.get(x.id)) !== JSON.stringify(x))];
  });
  return () => guardar(Object.fromEntries(inversos.map(([t, quitar, poner]) => {
    const ids = new Set(poner.map(x => x.id));
    return [t, [...S[t].filter(x => !quitar.has(x.id) && !ids.has(x.id)), ...poner]];
  })));
}

// Optional layer that keeps two phones equal. The app works the same without it.
import { TABLAS, crearCliente, sincronizar, marcarTodo, metaVacia, ErrorSync } from "./sync.js";
import { intercambiarPersonas, leerHogar, CAT } from "./logic.js";
import * as push from "./push.js";
import { S, meta, leer, guardarPref, escribir, guardar, demo } from "./almacen.js";

const NUBE_KEY = "gastos.nube";
export let N = demo ? {} : leer(NUBE_KEY, {}); // { url, clave, sesion, mail, hogar, miembros, ultimo, token, error }
let cliente = null, avisar = () => {}, alBajar = () => {};
const colecciones = () => Object.fromEntries(TABLAS.map(t => [t, S[t]]));

export function cambiarNube(c) {
  N = { ...N, ...c };
  if (!demo) guardarPref(NUBE_KEY, JSON.stringify(N));
}
export const conectada = () => !!(cliente?.sesion && N.hogar);
export const conSesion = () => !!cliente?.sesion;

const nuevoCliente = ({ url, clave, sesion }) => crearCliente({ url, clave, sesion: sesion ?? null, fetch: (...a) => fetch(...a),
  alCambiarSesion: s => cambiarNube({ sesion: s }), ahora: () => Date.now() });
function armar() {
  // A setting that stopped being valid must never keep the app from opening.
  try { cliente = N.url && N.clave ? nuevoCliente(N) : null; } catch { cliente = null; }
}
if (!demo) armar();

export function alCambiar(render, bajado) { avisar = render; alBajar = bajado; }

export function configurar(url, clave) {
  let u;
  try { u = new URL(url.trim()); } catch { throw new ErrorSync("datos", "Esa dirección no es válida. Tiene que ser como https://abcd.supabase.co"); }
  if (u.protocol !== "https:" && u.hostname !== "localhost") throw new ErrorSync("datos", "La dirección tiene que empezar con https://");
  clave = clave.trim();
  if (!clave) throw new ErrorSync("datos", "Falta la clave pública.");
  // A secret key skips the household's privacy rules: refuse it before it is stored.
  let rol = "";
  try { rol = JSON.parse(atob(clave.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).role; } catch {}
  if (clave.startsWith("sb_secret_") || rol === "service_role") throw new ErrorSync("datos", "Esa es la clave secreta y no va acá. Usá la clave pública (publishable o anon).");
  nuevoCliente({ url: u.origin, clave }); // throws before anything is stored if the address or the key are not usable
  const cambia = u.origin !== N.url;
  cambiarNube({ url: u.origin, clave, ...(cambia ? { sesion: null, hogar: null, token: null, ultimo: null } : {}) });
  armar();
}

export const registrar = async (mail, pass) => { const r = await cliente.registrar(mail, pass); cambiarNube({ mail }); if (!r.confirmar) await verHogar(); return r; };
export const entrar = async (mail, pass) => { await cliente.entrar(mail, pass); cambiarNube({ mail }); await verHogar(); };
export async function salir() {
  try { await push.desactivar(cliente); } catch {}
  try { await cliente.salir(); } catch {} // the session ends on this phone even without connection
  cambiarNube({ sesion: null, error: null });
  armar();
}

// This phone takes its place in the household. The first time, everything on it is sent; coming back to the same one, only what changed.
function ocuparLugar(h) {
  const yaEstaba = N.hogarPrevio === h.hogar || N.hogar === h.hogar;
  if (!yaEstaba) {
    let col = colecciones();
    if (h.persona !== S.yo) col = intercambiarPersonas(col);
    // Someone who joins takes the household's names and split from whoever created it, and what that person says about themselves.
    if (h.persona === "b") col.ajustes = col.ajustes.map(a => { const { actualizado, ...resto } = a; return a.id === "persona|b" ? a : resto; });
    callar = true;
    if (!escribir({ colecciones: col, meta: marcarTodo(col, metaVacia()), yo: h.persona })) throw new ErrorSync("datos", "No se pudo guardar en el teléfono. Liberá espacio y probá de nuevo.");
  }
  cambiarNube({ hogar: h.hogar, hogarPrevio: h.hogar, miembros: h.miembros });
}
async function verHogar() {
  const h = await cliente.miHogar();
  if (h) { ocuparLugar(h); await sincronizarYa(); }
}
export async function crearHogar() { ocuparLugar(await cliente.crearHogar()); await sincronizarYa(); }
export async function unirse(codigo) {
  const mio = leerHogar(S.ajustes.find(a => a.id === "hogar")).nombres[S.yo];
  ocuparLugar(await cliente.unirse(codigo));
  await sincronizarYa();
  const h = leerHogar(S.ajustes.find(a => a.id === "hogar"));
  if (mio && !h.nombres.b) guardar({ ajustes: [{ ...S.ajustes.find(a => a.id === "hogar"), id: "hogar", ...h, nombres: { ...h.nombres, b: mio } }] });
}
export const crearCodigo = () => cliente.crearCodigo();
export async function crearToken() { const token = await cliente.crearToken(); cambiarNube({ token }); return token; }
export const urlEntrada = () => cliente.urlEntrada();

// Everything a phone sends when it joins is old news: nobody gets notified about it.
let callar = false;
async function anunciar(filas) {
  if (Date.now() < (N.avisosDesde ?? 0)) return;
  for (const p of push.pedidosPara(filas, { gastos: S.gastos, presupuestos: S.presupuestos, etiqueta: id => CAT[id]?.label ?? id })) {
    // The expense is already shared; the notification is a courtesy. Without the function installed, it is not asked again for a while.
    try { await cliente.avisar(p); } catch (e) { if (e.tipo === "servidor") cambiarNube({ avisosDesde: Date.now() + 6 * 36e5 }); return; }
  }
}
export const estadoAvisos = push.estado;
export async function activarAvisos() { const ok = await push.activar(cliente); if (ok) cambiarNube({ avisosDesde: 0 }); return ok; }
export async function desactivarAvisos() { await push.desactivar(cliente); }
export const probarAviso = () => cliente.avisar({ tipo: "prueba" });
export async function repasarAvisos() { if (conectada()) try { await push.repasar(cliente); } catch {} }

let enCurso = null, otraVez = false, timer = 0;
export function sincronizarYa() {
  if (!conectada()) return Promise.resolve(false);
  if (enCurso) { otraVez = true; return enCurso; }
  enCurso = (async () => {
    let bien = false;
    const subidas = [];
    try {
      const r = await sincronizar({ cliente, leer: () => ({ colecciones: colecciones(), meta }), guardar: x => escribir(x), alSubir: filas => subidas.push(...filas) });
      bien = true;
      if (!callar && subidas.length) anunciar(subidas);
      callar = false;
      cambiarNube({ ultimo: Date.now(), error: null });
      if (N.miembros !== 2) { const h = await cliente.miHogar(); if (h) cambiarNube({ miembros: h.miembros }); }
      if (r.bajados) alBajar();
    } catch (e) {
      cambiarNube({ error: e instanceof ErrorSync ? { tipo: e.tipo, texto: e.message } : { tipo: "datos", texto: "Algo falló al sincronizar. Tus datos siguen en el teléfono." } });
      if (!(e instanceof ErrorSync)) console.error(e);
    } finally { enCurso = null; }
    avisar();
    if (otraVez) { otraVez = false; if (bien) programar(); }
    return bien;
  })();
  return enCurso;
}
export function programar(ms = 1200) {
  if (!conectada()) return;
  clearTimeout(timer);
  timer = setTimeout(sincronizarYa, ms);
}
addEventListener("online", () => programar(0));
setInterval(() => { if (document.visibilityState === "visible") programar(0); }, 60000);

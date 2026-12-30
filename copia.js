// Daily backup on the server, encrypted here first: the server, the partner and whoever runs the project only see noise.
// The key comes from a phrase that never leaves the phone. What is kept is the key itself, in a form that cannot be read back.
import { S, pref, guardarPref, leer, demo } from "./almacen.js";
import * as nube from "./nube.js";

const ESTADO = "gastos.copiaNube", VUELTAS = 600000, DIA = 864e5;
const b64 = b => { let s = ""; const u = new Uint8Array(b); for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
const deB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const bytes = s => new TextEncoder().encode(s);

/* ---------- phrase and encryption: tested by copia.test.mjs ---------- */
// Capitals, accents and extra spaces do not matter: a phrase is remembered, not copied.
export const limpiarFrase = f => String(f ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
export const fraseDebil = f => { const l = limpiarFrase(f); return l.length < 14 || new Set(l).size < 6; };
// 256 words, so each one adds 8 bits: six are 48, and every guess has to go through all the rounds.
export const PALABRAS = `
  abeja abrigo aceite aguila ajedrez alfombra algodon almohada altura amigo ancla anillo antena arbol arena armario arroz asado autobus avena avion azucar bahia balcon
  baldosa ballena banana bandera barco barrio baston bicicleta bolsillo bombilla bosque botella botin brisa brujula bufanda burbuja caballo cabina cacao cadena cafetera caja calabaza
  calesita camara camello camino campana candado canoa cantina capitan caracol carbon carpa carreta cartero cascada castillo cebolla ceibo cereza cesped chaleco chocolate ciruela ciudad
  clavel cobre cocina cohete colibri collar colmena cometa conejo copa corcho corona cortina cosecha cristal cuaderno cuchara cuerda cueva damasco delfin desierto diamante dibujo
  domingo dragon ducha durazno elefante escalera escoba escudo espejo espiga esquina estrella estufa fabrica faro felpudo feria flauta flecha flor fogata foca fuente galleta
  gallina garza gato gaviota girasol glaciar globo goma gorra granizo grillo guante guitarra hamaca harina helado helecho hielo higo hoja hongo hormiga huerta iglesia
  iman invierno isla jabon jarra jazmin jirafa joya jueves juguete ladrillo lago lampara lana lapiz laurel lechuga lechuza lenteja leon libreta limon linterna llavero
  lluvia lobo luciernaga luna madera maiz maleta manta manzana mapa marea mariposa martillo mate medalla melon menta mercado mesa miel mochila molino moneda montana
  mostaza muelle museo naranja nave nido nieve novela nube nuez ombu orilla oveja paloma panadero pantalla papel paraguas pasto patio peine pelota pera perla
  pincel pino pintura piragua plaza pluma pomelo portal primavera puente puerto quebracho queso rama rana raqueta raton regalo reloj remera rincon rio roble rocio
  rosa rueda sabado saco sandia semilla sendero silla sirena sombrero sopa submarino taller tambor tango tapiz`.trim().split(/\s+/);
export const sugerirFrase = () => [...crypto.getRandomValues(new Uint8Array(6))].map(n => PALABRAS[n]).join(" ");
export async function crearLlave(frase, sal, vueltas = VUELTAS) {
  const base = await crypto.subtle.importKey("raw", bytes(limpiarFrase(frase)), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: sal, iterations: vueltas }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
const pasar = async (datos, por) => new Uint8Array(await new Response(new Blob([datos]).stream().pipeThrough(por)).arrayBuffer());
export async function cifrarCopia(objeto, llave, sal, vueltas = VUELTAS) {
  const iv = crypto.getRandomValues(new Uint8Array(12)), claro = await pasar(bytes(JSON.stringify(objeto)), new CompressionStream("gzip"));
  return JSON.stringify({ v: 1, it: vueltas, sal: b64(sal), iv: b64(iv), datos: b64(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, llave, claro)) });
}
export function leerSobre(texto) {
  const s = JSON.parse(texto);
  if (s?.v !== 1 || !(s.it >= 1000 && s.it <= 5e6) || ![s.sal, s.iv, s.datos].every(x => typeof x === "string")) throw new Error("sobre");
  return { vueltas: s.it, sal: deB64(s.sal), iv: deB64(s.iv), datos: deB64(s.datos) };
}
// null when the phrase is not the one it was made with.
export async function abrirCopia(sobre, llave) {
  let claro;
  try { claro = await crypto.subtle.decrypt({ name: "AES-GCM", iv: sobre.iv }, llave, sobre.datos); } catch { return null; }
  return JSON.parse(new TextDecoder().decode(await pasar(claro, new DecompressionStream("gzip"))));
}

/* ---------- the key, kept in this phone ---------- */
function almacen(modo, fn) {
  return new Promise((bien, mal) => {
    const r = indexedDB.open("gastos", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("llaves");
    r.onerror = () => mal(r.error);
    r.onsuccess = () => {
      const t = r.result.transaction("llaves", modo), p = fn(t.objectStore("llaves"));
      t.oncomplete = () => { r.result.close(); bien(p?.result); };
      t.onerror = t.onabort = () => { r.result.close(); mal(t.error); };
    };
  });
}
const guardarLlave = (usuario, x) => almacen("readwrite", s => s.put(x, usuario));
const leerLlave = usuario => almacen("readonly", s => s.get(usuario));
const borrarLlave = usuario => almacen("readwrite", s => s.delete(usuario));

/* ---------- state ---------- */
export const estado = () => { const e = leer(ESTADO, null); return !demo && e?.usuario && e.usuario === nube.usuario() ? e : null; }; // { usuario, desde, ultima, error }
const anotar = c => guardarPref(ESTADO, JSON.stringify({ ...leer(ESTADO, null), ...c }));
export const activa = () => !!estado();
// Days without a good one, once it is on; null when all is well.
export function atrasada() {
  const e = estado();
  if (!e) return null;
  const dias = Math.floor((Date.now() - (e.ultima ?? e.desde)) / DIA);
  return dias >= 3 ? dias : null;
}
export function contenido() {
  const { yo, ...datos } = S;
  return { app: "gastos-hormiga", version: 7, exportado: new Date().toISOString(), yo, ...datos };
}

const nuevaLlave = async (frase, sal = crypto.getRandomValues(new Uint8Array(16)), vueltas = VUELTAS) => ({ llave: await crearLlave(frase, sal, vueltas), sal, vueltas });
async function encender(k) {
  const usuario = nube.usuario();
  await guardarLlave(usuario, k);
  guardarPref(ESTADO, JSON.stringify({ usuario, desde: Date.now(), ultima: null, error: null }));
}
export const lista = () => nube.copias.lista();
// First time, or with another phrase: the copies made with the old one could not be opened with this one, so they go once the new one is safe.
export async function activar(frase) {
  const k = await nuevaLlave(frase), habia = (await lista()).length;
  const sobre = await cifrarCopia(contenido(), k.llave, k.sal, k.vueltas);
  const { creada, id } = await nube.copias.guardar(sobre);
  if (habia) await nube.copias.borrar(id);
  await encender(k);
  anotar({ ultima: creada, error: null });
}
// Opens a copy with a phrase: { datos, usar() }, or null when the phrase is another one. usar() keeps that same phrase on this phone.
export async function abrir(id, frase) {
  const texto = await nube.copias.bajar(id);
  if (!texto) throw new Error("sin copia");
  const sobre = leerSobre(texto), k = await nuevaLlave(frase, sobre.sal, sobre.vueltas), datos = await abrirCopia(sobre, k.llave);
  return datos && { datos, usar: () => encender(k) };
}
export async function abrirGuardada(id) {
  const k = await leerLlave(nube.usuario()), texto = await nube.copias.bajar(id);
  return k && texto ? abrirCopia(leerSobre(texto), k.llave) : null;
}
let enCurso = null;
export function copiarAhora() {
  return enCurso ??= (async () => {
    try {
      const k = await leerLlave(nube.usuario());
      if (!k) { const e = new Error("Este teléfono perdió la llave de la copia. Escribí tu frase de nuevo."); e.name = "ErrorSync"; throw e; }
      const { creada } = await nube.copias.guardar(await cifrarCopia(contenido(), k.llave, k.sal, k.vueltas));
      anotar({ ultima: creada, error: null });
    } catch (e) { anotar({ error: e.name === "ErrorSync" ? e.message : "No se pudo hacer la copia." }); if (e.name !== "ErrorSync") console.error(e); throw e; } finally { enCurso = null; }
  })();
}
export async function siToca() {
  const e = estado();
  if (!e || !nube.conectada() || Date.now() - (e.ultima ?? 0) < 20 * 36e5 || Date.now() - (Number(pref("gastos.copiaIntento")) || 0) < 36e5) return false;
  guardarPref("gastos.copiaIntento", String(Date.now()));
  try { await copiarAhora(); return true; } catch { return false; }
}
export async function apagar({ borrar }) {
  const usuario = nube.usuario();
  if (borrar) await nube.copias.borrar();
  guardarPref(ESTADO, null);
  try { await borrarLlave(usuario); } catch {}
}

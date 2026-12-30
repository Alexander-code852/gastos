// Notifications between the two phones (standard Web Push). What to announce is decided here; the server writes the text and sends it.
import { vista, movimientosDelMes, resumen, limitesDe } from "./logic.js";

// From the rows that just went up: shared expenses loaded in the last two days, and shared budgets already exceeded this month.
// The server remembers what it announced, so asking again for an edited expense does nothing.
export function pedidosPara(filas, { gastos, presupuestos, etiqueta = id => id, ahora = new Date() }) {
  const comp = filas.filter(f => f.tabla === "gastos" && !f.borrado && f.datos?.de === "ab"), out = [];
  const nuevos = comp.filter(f => !f.datos.fijoId && ahora.getTime() - f.datos.ts < 2 * 864e5);
  if (nuevos.length > 3) out.push({ tipo: "varios", n: Math.min(999, nuevos.length) });
  else for (const f of nuevos) out.push({ tipo: "gasto", id: f.id });
  // Comments of the last two days, all of them: each one is a different thing said.
  for (const f of filas) if (f.tabla === "comentarios" && !f.borrado && ahora.getTime() - f.datos.ts < 2 * 864e5) out.push({ tipo: "comentario", id: f.id });
  const y = ahora.getFullYear(), m = ahora.getMonth(), mes = `${y}-${String(m + 1).padStart(2, "0")}`;
  if (comp.some(f => f.datos.fecha?.startsWith(mes))) {
    const r = resumen(movimientosDelMes(vista(gastos, "ab"), y, m), y, m, ahora), lim = limitesDe(presupuestos, "ab"), porCat = Object.fromEntries(r.porCat);
    if (lim.total && r.total > lim.total) out.push({ tipo: "presupuesto", clave: "total", mes });
    if (lim.hormiga && r.hormiga > lim.hormiga) out.push({ tipo: "presupuesto", clave: "hormiga", mes });
    for (const [id, v] of Object.entries(lim.cat)) if ((porCat[id] ?? 0) > v) out.push({ tipo: "presupuesto", clave: id, mes, nombre: etiqueta(id) });
  }
  return out;
}

export const aBytes = b64 => Uint8Array.from(atob(b64.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const aTexto = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

const suscripcion = async () => (await navigator.serviceWorker?.getRegistration())?.pushManager?.getSubscription() ?? null;
const instalada = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const esIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

// "instalar": iPhone only offers this to an app opened from the home screen.
export async function estado() {
  if (!("serviceWorker" in navigator && "PushManager" in window && "Notification" in window)) return esIos() && !instalada() ? "instalar" : "no";
  if (Notification.permission === "denied") return "bloqueado";
  return Notification.permission === "granted" && await suscripcion() ? "si" : "apagado";
}

// Must run straight from a tap: the permission goes first, before anything that waits for the network.
export async function activar(cliente) {
  if (await Notification.requestPermission() !== "granted") return false;
  const reg = await navigator.serviceWorker.ready, clave = await cliente.claveAvisos();
  let s = await reg.pushManager.getSubscription();
  if (s && s.options.applicationServerKey && aTexto(s.options.applicationServerKey) !== clave) { await s.unsubscribe(); s = null; } // made for other keys
  s ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: aBytes(clave) });
  await cliente.guardarSuscripcion(s.toJSON());
  return true;
}
export async function desactivar(cliente) {
  const s = await suscripcion();
  if (!s) return;
  try { await cliente?.borrarSuscripcion(s.endpoint); } catch { /* the server forgets it the first time it cannot deliver */ }
  await s.unsubscribe();
}
// The browser may change the address on its own; telling the server again when the app opens keeps it working.
export async function repasar(cliente) {
  const s = await suscripcion();
  if (s && Notification.permission === "granted") await cliente.guardarSuscripcion(s.toJSON());
}

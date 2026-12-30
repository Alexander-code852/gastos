// Lock on opening, with Face ID or fingerprint and a PIN behind. It keeps curious people out; it does not encrypt what is saved.
import { leer, guardarPref } from "./almacen.js";
import { $, el, icono, say } from "./ui.js";
import * as nube from "./nube.js";

const CLAVE = "gastos.bloqueo", b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))), deB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)), raiz = document.documentElement;
export const ESPERAS = [[0, "Siempre"], [1, "1 minuto"], [5, "5 minutos"], [30, "30 minutos"]];
export const datos = () => leer(CLAVE, null); // { pin: { sal, hash }, cred, minutos, fallos, hasta, olvido }
const cambiar = c => { const d = { ...datos(), ...c }; guardarPref(CLAVE, JSON.stringify(d)); return d; };
export const activo = () => !!datos()?.pin;

async function huellaPin(pin, sal) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  return b64(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: sal, iterations: 200000 }, k, 256));
}
export async function activar(pin, minutos, cred = null) {
  const sal = crypto.getRandomValues(new Uint8Array(16));
  guardarPref(CLAVE, JSON.stringify({ pin: { sal: b64(sal), hash: await huellaPin(pin, sal) }, minutos, cred }));
}
export const ponerEspera = minutos => cambiar({ minutos });
export const desactivar = () => { guardarPref(CLAVE, null); destapar(); };

/* ---------- Face ID, fingerprint ---------- */
export const hayBiometria = async () => { try { return !!await window.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable(); } catch { return false; } };
const reto = () => crypto.getRandomValues(new Uint8Array(32));
export async function activarBiometria() {
  const c = await navigator.credentials.create({ publicKey: { challenge: reto(), rp: { name: "Gastos de a dos" }, user: { id: crypto.getRandomValues(new Uint8Array(16)), name: "Gastos en este teléfono", displayName: "Gastos en este teléfono" },
    pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }], authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "discouraged" }, timeout: 60000, attestation: "none" } });
  cambiar({ cred: b64(c.rawId) });
}
export const quitarBiometria = () => cambiar({ cred: null });
async function pedirBiometria() {
  const c = await navigator.credentials.get({ publicKey: { challenge: reto(), allowCredentials: [{ type: "public-key", id: deB64(datos().cred), transports: ["internal"] }], userVerification: "required", timeout: 60000 } });
  return b64(c.rawId) === datos().cred && !!(new Uint8Array(c.response.authenticatorData)[32] & 4); // the phone says it checked who it was
}

/* ---------- the lock screen ---------- */
let cerrada = false, salio = 0;
const espera = [];
const caja = () => $("cerrojo");
export const estaCerrada = () => cerrada;
function abrirApp() {
  cambiar({ fallos: 0, hasta: 0, olvido: null });
  destapar();
}
function destapar() { cerrada = false; raiz.classList.remove("cerrada"); if (caja().open) caja().close(); for (const f of espera.splice(0)) f(); }
// Runs now, or once the app is unlocked: what comes in an address must not act behind the lock.
export const cuandoAbra = f => { if (!cerrada) f(); else if (!espera.includes(f)) espera.push(f); };
const falta = ms => ms > 36e5 ? `${Math.ceil(ms / 36e5)} horas` : ms > 6e4 ? `${Math.ceil(ms / 6e4)} minutos` : `${Math.ceil(ms / 1000)} segundos`;

export function cerrar() {
  if (cerrada || !activo()) return;
  cerrada = true;
  raiz.classList.add("cerrada");
  dibujar();
  if (!caja().open) caja().showModal();
  // Some phones only allow this after a tap; then the button does it.
  if (datos().cred && document.visibilityState === "visible") probarBiometria(true);
}
let probando = false;
async function probarBiometria(callado) {
  if (probando) return;
  probando = true;
  try { if (await pedirBiometria()) { abrirApp(); return; } } catch {} finally { probando = false; }
  if (!callado && cerrada) $("cerrojoErr").textContent = "No se pudo reconocer. Probá de nuevo o usá tu PIN.";
}
function dibujar() {
  const d = datos(), err = el("p", "error", { role: "alert", id: "cerrojoErr" }), pin = el("input", "inp pin", { type: "password", inputMode: "numeric", autocomplete: "off", maxLength: 8, "aria-label": "PIN", placeholder: "PIN" }), entrar = el("button", "go", "Entrar");
  entrar.type = "submit";
  const form = el("form", null, { noValidate: true, onsubmit: async e => {
    e.preventDefault();
    const x = datos(), ms = (x.hasta ?? 0) - Date.now();
    if (ms > 0) { err.textContent = `Demasiados intentos. Esperá ${falta(ms)}.`; return; }
    entrar.disabled = true;
    const bien = await huellaPin(pin.value, deB64(x.pin.sal)) === x.pin.hash;
    entrar.disabled = false;
    pin.value = "";
    if (bien) { abrirApp(); return; }
    const fallos = (x.fallos ?? 0) + 1;
    cambiar({ fallos, ...(fallos >= 5 ? { hasta: Date.now() + Math.min(36e5, 3e4 * 2 ** (fallos - 5)) } : {}) });
    err.textContent = fallos >= 5 ? `No es ese PIN. Esperá ${falta(datos().hasta - Date.now())}.` : "No es ese PIN.";
    pin.focus();
  } }, pin, err, entrar);
  caja().replaceChildren(el("div", "cerrojo-in", el("span", "ic auto", icono("candado")), el("h2", null, "Gastos está bloqueada"), d.cred ? el("button", "btn ancho", { onclick: () => probarBiometria(false) }, "Usar Face ID o huella") : null, form, el("button", "link", { onclick: olvide }, "No puedo entrar")));
}
// Nobody is left outside for good: the account's password opens it, and without an account, waiting a day does.
function olvide() {
  const err = el("p", "error", { role: "alert" }), atras = el("button", "link", { onclick: dibujar }, "Volver"), quitar = () => { desactivar(); say("Entraste. El bloqueo quedó apagado: volvé a activarlo en Ajustes.", "info"); };
  let cuerpo;
  if (nube.conSesion()) {
    const c = el("input", "inp", { type: "password", autocomplete: "current-password", "aria-label": "Contraseña de tu cuenta", placeholder: "Contraseña de tu cuenta" }), b = el("button", "go", "Entrar");
    b.type = "submit";
    cuerpo = [el("p", "sub", `Entrá con la contraseña de ${nube.N.mail}. Hace falta conexión.`), el("form", null, { noValidate: true, onsubmit: async e => { e.preventDefault(); b.disabled = true; try { await nube.esMiClave(c.value); quitar(); } catch (x) { err.textContent = x.message; } finally { b.disabled = false; } } }, c, err, b)];
  }
  if (cuerpo) cuerpo.push(el("p", "sub", "¿Tampoco te acordás? Poné una nueva desde otro teléfono o la computadora: abrí la app y tocá “Me olvidé la contraseña”."));
  else {
    // By this phone's clock, so it is a delay and not a guarantee, like the rest of the lock.
    const o = datos().olvido, ms = o ? o + 864e5 - Date.now() : 0;
    cuerpo = o && ms <= 0 ? [el("p", "sub", "Ya pasó un día desde que lo pediste."), el("button", "btn soft ancho", { onclick: quitar }, "Quitar el bloqueo")]
      : o ? [el("p", "sub", `Pediste quitar el bloqueo. Vas a poder en ${falta(ms)}. Si entrás antes con tu PIN, se cancela.`)]
      : [el("p", "sub", "Podés pedir que el bloqueo se quite dentro de un día. Tus datos no se pierden."), el("button", "btn soft ancho", { onclick: () => { cambiar({ olvido: Date.now() }); olvide(); } }, "Quitar el bloqueo en 24 horas")];
  }
  caja().replaceChildren(el("div", "cerrojo-in", el("span", "ic auto", icono("candado")), el("h2", null, "No puedo entrar"), ...cuerpo.filter(Boolean), atras));
}

export function vigilar() {
  caja().addEventListener("cancel", e => e.preventDefault());
  caja().addEventListener("close", () => { if (cerrada) caja().showModal(); }); // a second Escape closes it anyway
  // Covered as soon as it leaves the screen, so the list of open apps does not show the numbers.
  document.addEventListener("visibilitychange", () => {
    if (!activo()) return;
    if (document.visibilityState === "hidden") { if (!cerrada) salio = Date.now(); raiz.classList.add("tapada"); return; }
    raiz.classList.remove("tapada");
    if (!cerrada && Date.now() - salio >= (datos().minutos ?? 0) * 6e4) cerrar();
    else if (cerrada && datos().cred) probarBiometria(true);
  });
  cerrar();
}

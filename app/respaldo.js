// Panels of the automatic backup and of the lock.
import { leerBackup, completar, leerCategorias } from "./logic.js";
import { S, meta, guardar, demo } from "./almacen.js";
import { el, icono, say, hoja, refrescarHoja } from "./ui.js";
import { yo } from "./comun.js";
import { campo, entrada, formulario, boton, enviar, alerta, grupo, llave, filaBtn, conEspera, revisar } from "./formulario.js";
import * as nube from "./nube.js";
import * as copia from "./copia.js";
import * as bloqueo from "./bloqueo.js";

let render = () => {}, hojaNube = () => {};
export const conectar = o => { ({ render, hojaNube } = o); };
const fechaHora = ts => new Date(ts).toLocaleString("es-AR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });

/* ---------- restoring ---------- */
// Adds what is missing. What this phone has newer stays as it is, and so does what was deleted, except for private records: those leave no trace when deleted. With `soloPrivado`, only what the server never had.
export function sumarCopia(crudo, soloPrivado) {
  const r = leerBackup(crudo), p = r.pareja ?? {}, cambios = {};
  let n = 0;
  const sumar = (tabla, lista, crudos = []) => {
    if (!lista?.length) return;
    const m = new Map(S[tabla].map(x => [x.id, x])), sellos = new Map(crudos.map(x => [x.id, x.actualizado ?? 0]));
    for (const x of lista) {
      const hay = m.get(x.id), sello = sellos.get(x.id) ?? 0;
      // What was made private left a deletion behind for the other phone: that one does not count for the private record itself.
      const lapida = meta.borrados?.[tabla]?.[x.id];
      if ((lapida && !(x.privado && sello >= lapida)) || (hay && !(sello > (hay.actualizado ?? 0)))) continue;
      m.set(x.id, x); n++;
    }
    cambios[tabla] = [...m.values()];
  };
  const mios = l => l.filter(x => !x.privado || x.de === yo()), privados = l => l.filter(x => x.privado && x.de === yo());
  sumar("gastos", (soloPrivado ? privados : mios)(r.gastos).map(g => completar(g, yo())), crudo.gastos);
  sumar("ingresos", (soloPrivado ? privados : mios)(r.ingresos ?? []), crudo.ingresos);
  if (!soloPrivado) {
    sumar("fijos", (r.fijos ?? []).map(f => completar(f, yo())), crudo.fijos);
    for (const t of ["presupuestos", "pagos", "reglas", "pendientes", "ajustes", "metas", "aportes", "tarjetas", "viajes", "comentarios"]) sumar(t, p[t], crudo[t]);
    if (r.categorias) { sumar("categorias", r.categorias, crudo.categorias); if (cambios.categorias) cambios.categorias = leerCategorias(cambios.categorias); }
  }
  if (!n) return { n, deshacer: null };
  const deshacer = guardar(cambios);
  if (!deshacer) throw Object.assign(new Error("No se pudo guardar en el teléfono. Liberá espacio y probá de nuevo."), { name: "ErrorSync" });
  return { n, deshacer };
}
const contar = ({ n, deshacer }, que) => say(n ? `Recuperaste ${n === 1 ? `1 ${que}` : `${n} ${que}s`}.` : "No faltaba nada: ya estaba todo en este teléfono.", "", deshacer ? [["Deshacer", deshacer]] : []);

/* ---------- automatic backup ---------- */
export function estadoCopia() {
  const e = copia.estado();
  return demo || !nube.conectada() ? "Hace falta compartir con tu pareja primero" : !e ? "Apagada" : e.error ? "No se pudo hacer la última" : e.ultima ? `Última: ${fechaHora(e.ultima)}` : "Todavía no se hizo";
}
const olvido = "Si te olvidás la frase, nadie puede abrir la copia: ni tu pareja, ni quien administra el servidor, ni la app. Lo compartido vuelve igual al entrar con tu cuenta; lo que se pierde es lo que marcaste “Solo yo lo veo”.";
export function hojaCopia() {
  if (demo) { say("En la demostración no se guardan copias."); return; }
  if (!nube.conectada()) { hoja("Copia automática", () => [el("p", "sub", "Una vez por día guarda en tu servidor una copia cifrada de todo lo tuyo, también lo privado. Para eso primero hay que conectar la app."), boton("Conectar", hojaNube)]); return; }
  if (copia.activa()) { hojaActiva(); return; }
  const caja = el("div", "apila", el("p", "sub", "Buscando si ya hay una copia tuya…"));
  hoja("Copia automática", () => [caja]);
  copia.lista().then(l => { if (caja.isConnected) l.length ? hojaUsarFrase(l) : hojaFrase(); }, e => caja.replaceChildren(el("p", "error", e.message)));
}
function hojaActiva() {
  hoja("Copia automática", () => {
    const e = copia.estado(), err = alerta();
    if (!e) return [el("p", "empty", "La copia automática está apagada.")];
    return [el("div", "list", el("div", "fila", el("span", "ic", icono("nube")), el("span", "grow", "Última copia", el("span", null, e.ultima ? fechaHora(e.ultima) : "Todavía no se hizo")))), e.error ? el("p", "error", `${e.error} Se vuelve a intentar sola.`) : null,
      el("p", "sub", "Se hace una vez por día, al abrir la app. Se guardan las últimas cinco, cifradas con tu frase."), err,
      boton("Hacer una ahora", conEspera(async () => { await copia.copiarAhora(); say("Copia hecha."); render(); refrescarHoja(); }, err)),
      el("div", "list", filaBtn("suscripciones", "Recuperar de una copia", "Suma lo que falte. No borra nada", hojaRecuperar), filaBtn("llave", "Cambiar la frase", "Las copias anteriores se reemplazan", () => hojaFrase(true)), filaBtn("x", "Apagar la copia automática", null, hojaApagar)),
      el("p", "sub", olvido)];
  });
}
function hojaFrase(otra = false) {
  hoja(otra ? "Cambiar la frase" : "Copia automática", () => {
    const a = entrada({ type: "text", autocapitalize: "none", spellcheck: false, placeholder: "Varias palabras que recuerdes" }), b = entrada({ type: "text", autocapitalize: "none", spellcheck: false }), se = el("input", null, { type: "checkbox" }), err = alerta(), sug = el("p", "codigo palabras", { hidden: true });
    return [otra ? null : el("p", "sub", "Una vez por día guarda en tu servidor una copia de todo lo de este teléfono, también lo privado. Se cifra acá con una frase que elegís vos, así que en el servidor solo hay datos ilegibles."),
      formulario(conEspera(async () => {
        if (!revisar(err, [copia.fraseDebil(a.value), "Es muy corta. Usá cuatro palabras o más, o tocá Sugerir una.", a], [copia.limpiarFrase(a.value) !== copia.limpiarFrase(b.value), "Las dos frases no coinciden.", b], [!se.checked, "Marcá que la guardaste.", se])) return;
        await copia.activar(a.value);
        say("Listo. La primera copia ya está hecha."); render(); hojaActiva();
      }, err), campo("Tu frase", a, "No importan las mayúsculas, las tildes ni los espacios de más."), boton("Sugerir una", () => { const f = copia.sugerirFrase(); a.value = f; sug.textContent = f; sug.hidden = false; b.value = ""; b.focus(); }, "btn soft ancho"), sug, campo("Escribila de nuevo", b), el("p", "sub ojo", olvido), el("label", "check", se, "La anoté en un lugar que no es este teléfono"), err, enviar(otra ? "Cambiar la frase" : "Activar"))];
  });
}
function hojaUsarFrase(lista) {
  hoja("Copia automática", () => {
    const f = entrada({ type: "text", autocapitalize: "none", spellcheck: false }), err = alerta();
    return [el("p", "sub", `Ya hay una copia tuya, del ${fechaHora(lista[0].creada)}. Escribí la frase con la que la hiciste: se recupera lo privado que falte en este teléfono y la copia sigue desde acá.`),
      formulario(conEspera(async () => {
        if (!revisar(err, [!f.value.trim(), "Escribí tu frase.", f])) return;
        const c = await copia.abrir(lista[0].id, f.value);
        if (!revisar(err, [!c, "Con esa frase no se abre. Fijate si falta alguna palabra o están en otro orden.", f])) return;
        const r = sumarCopia(c.datos, true); // everything else comes with the sync, and fresher
        await c.usar(); await copia.copiarAhora().catch(() => {});
        contar(r, "movimiento"); render(); hojaActiva();
      }, err), campo("Tu frase", f), err, enviar("Abrir la copia")),
      boton("No me acuerdo de la frase", () => hoja("Empezar de nuevo", () => [el("p", "sub", "Sin la frase esas copias no se pueden abrir. Si seguís, se borran y se hace una nueva con lo que hay en este teléfono, con otra frase."), boton("Elegir otra frase", () => hojaFrase(true)), boton("Volver", hojaCopia, "btn soft ancho")]), "btn soft ancho")];
  });
}
function hojaRecuperar() {
  const caja = el("div", "apila", el("p", "sub", "Buscando las copias…"));
  hoja("Recuperar de una copia", () => [caja]);
  copia.lista().then(l => {
    let cual = l[0]?.id;
    const err = alerta(), usar = solo => conEspera(async () => {
      const datos = await copia.abrirGuardada(cual);
      if (!datos) { err.textContent = "Esa copia se hizo con otra frase y no se puede abrir."; return; }
      contar(sumarCopia(datos, solo), "registro"); render(); hojaActiva();
    }, err);
    caja.replaceChildren(...(l.length ? [grupo("De qué día", () => l.map(x => [x.id, fechaHora(x.creada)]), () => cual, v => { cual = v; }), err, boton("Recuperar lo privado", usar(true)), el("p", "sub", "Lo que marcaste “Solo yo lo veo”, que el servidor no tiene de otra forma. Puede traer de vuelta algo privado que borraste después de esa copia."),
      boton("Recuperar todo lo que falte", usar(false), "btn soft ancho"), el("p", "sub", "También lo compartido. Puede traer de vuelta algo que tu pareja borró después de esa copia.")] : [el("p", "empty", "No hay copias guardadas.")]));
  }, e => caja.replaceChildren(el("p", "error", e.message)));
}
function hojaApagar() {
  hoja("Apagar la copia automática", () => { const err = alerta(), fin = borrar => conEspera(async () => { await copia.apagar({ borrar }); say(borrar ? "Copia apagada, y borradas las del servidor." : "Copia apagada. Las que ya estaban quedan en el servidor."); render(); hojaCopia(); }, err); return [el("p", "sub", "Tus datos siguen en el teléfono."), err, boton("Apagar y dejar las copias", fin(false)), boton("Apagar y borrarlas del servidor", fin(true), "btn soft ancho peligro")]; });
}

/* ---------- lock ---------- */
export const estadoBloqueo = () => { const d = bloqueo.datos(); return d?.pin ? d.cred ? "Con Face ID o huella, y PIN" : "Con PIN" : "Apagado"; };
export function hojaBloqueo() {
  if (!bloqueo.activo()) { hojaPin(); return; }
  const bio = el("div");
  bloqueo.hayBiometria().then(hay => bio.replaceChildren(hay ? llave("Face ID o huella", !!bloqueo.datos().cred, async si => {
    if (!si) { bloqueo.quitarBiometria(); return; }
    try { await bloqueo.activarBiometria(); say("Listo. La próxima vez te la pide al abrir."); } catch { throw Object.assign(new Error("El teléfono no dio permiso para usarla. Se sigue entrando con el PIN."), { name: "ErrorSync" }); }
  }) : el("p", "sub", "Este dispositivo no ofrece Face ID ni huella para la app: se entra con el PIN.")));
  hoja("Bloqueo de la app", () => [el("div", "card", bio), grupo("Pedirlo al volver después de", () => bloqueo.ESPERAS, () => bloqueo.datos().minutos, m => { bloqueo.ponerEspera(m); }),
    el("div", "list", filaBtn("candado", "Cambiar el PIN", null, () => hojaPin(true))), boton("Quitar el bloqueo", () => { bloqueo.desactivar(); say("Bloqueo apagado."); render(); hojaBloqueo(); }, "btn soft ancho peligro"),
    el("p", "sub", "Evita que otra persona abra la app con tu teléfono desbloqueado. No cifra los datos: alguien con conocimientos y acceso al teléfono podría leerlos.")]);
}
function hojaPin(otro = false) {
  hoja(otro ? "Cambiar el PIN" : "Bloqueo de la app", () => {
    const n = v => entrada({ type: "password", inputMode: "numeric", maxLength: 8, autocomplete: "off", placeholder: v, className: "inp" }), a = n("4 a 8 números"), b = n("Otra vez"), err = alerta();
    return [otro ? null : el("p", "sub", "Pide Face ID, huella o un PIN al abrir la app y al volver a ella. Primero elegí el PIN: es la forma de entrar si lo otro falla."),
      formulario(conEspera(async () => {
        if (!revisar(err, [!/^\d{4,8}$/.test(a.value), "Usá de 4 a 8 números.", a], [a.value !== b.value, "Los dos PIN no coinciden.", b])) return;
        const d = bloqueo.datos(), cred = d?.cred ?? null;
        await bloqueo.activar(a.value, d?.minutos ?? 1, cred);
        say(otro ? "PIN cambiado." : "Bloqueo activado."); render(); hojaBloqueo();
      }, err), campo("PIN", a), campo("Repetilo", b), el("p", "sub", nube.conSesion() ? "Si te lo olvidás, entrás con la contraseña de tu cuenta." : "Si te lo olvidás, podés pedir que el bloqueo se quite en 24 horas."), err, enviar(otro ? "Cambiar" : "Activar"))];
  });
}

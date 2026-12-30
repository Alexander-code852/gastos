// Password of the account: change it, keep a code to get back in, or ask the partner for one. None of this needs a mail.
import { el, say, hoja } from "./ui.js";
import { tuPareja } from "./comun.js";
import { campo, entrada, formulario, boton, enviar, alerta, filaBtn, llave, conEspera, revisar } from "./formulario.js";
import * as nube from "./nube.js";

const clave = (props = {}) => entrada({ type: "password", autocomplete: "current-password", ...props });
const nuevaClave = () => clave({ autocomplete: "new-password", placeholder: "8 letras o más" });
const cortas = c => c.length < 8;
let copiarFila = () => null, volver = () => {}, render = () => {};
export const conectar = o => { ({ copiarFila, volver, render } = o); };

export function hojaCuenta() {
  let estado = null, falla = "";
  const cargar = async () => { try { estado = await nube.miCuenta(); } catch (e) { falla = e.message; } if (caja.isConnected) pintar(); };
  const caja = el("div", "apila");
  const pintar = () => caja.replaceChildren(...[
    el("div", "list", filaBtn("candado", "Cambiar la contraseña", "Cierra la sesión en los otros teléfonos", hojaCambiar),
      filaBtn("llave", "Código de recuperación", falla ? null : !estado ? "Buscando…" : estado.codigo ? `Lo creaste el ${new Date(estado.codigo).toLocaleDateString("es-AR")}` : "Todavía no tenés uno", () => hojaCodigo(!!estado?.codigo)),
      nube.N.miembros === 2 ? filaBtn("duo", `Ayudar a ${tuPareja()} a entrar`, "Si se olvidó su contraseña", hojaAyudar) : null),
    falla ? el("p", "error", falla) : null,
    estado?.pedida && el("p", "sub ojo", `${Tu()} pidió un código para entrar a tu cuenta el ${new Date(estado.pedida).toLocaleString("es-AR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", hour12: false })}. Si no lo hablaron, cambiá la contraseña: el código deja de servir.`),
    estado && el("div", "card", llave(`${Tu()} me puede ayudar a entrar`, estado.ayuda, async si => { if (si) { hojaPermitir(); return; } await nube.apagarAyuda(); estado.ayuda = false; say("Desactivado. Si te olvidás la contraseña, solo te sirve tu código."); }),
      el("p", "sub", "Con esto, tu pareja puede pedir un código para poner una contraseña nueva en tu cuenta. Te llega un aviso cada vez que lo pide.")),
  ].filter(Boolean));
  hoja("Contraseña y acceso", () => { pintar(); return [caja]; });
  cargar();
}

const Tu = () => tuPareja().replace(/^./, c => c.toUpperCase());
function hojaPermitir() {
  hoja("Permitir la ayuda", () => {
    const a = clave(), err = alerta();
    return [el("p", "sub", `${Tu()} va a poder pedir un código para poner una contraseña nueva en tu cuenta.`), formulario(conEspera(async () => { if (!revisar(err, [!a.value, "Escribí tu contraseña.", a])) return; await nube.encenderAyuda(a.value); say("Activado."); hojaCuenta(); }, err), userOculto(), campo("Tu contraseña", a), err, enviar("Permitir"))];
  });
}
function hojaCambiar() {
  hoja("Cambiar la contraseña", () => {
    const a = clave(), n = nuevaClave(), err = alerta();
    return [formulario(conEspera(async () => {
      if (!revisar(err, [!a.value, "Escribí tu contraseña de ahora.", a], [cortas(n.value), "La nueva tiene que tener 8 letras o más.", n])) return;
      await nube.cambiarClave(a.value, n.value);
      say("Contraseña cambiada. Los otros teléfonos con tu cuenta van a tener que entrar de nuevo.");
      hojaCuenta();
    }, err), el("p", "sub", "Si es porque perdiste un teléfono, creá también otro token en Fuentes: el del atajo no cambia solo."), userOculto(), campo("Contraseña de ahora", a), campo("Contraseña nueva", n), err, enviar("Cambiar"))];
  });
}
// Lets the phone's password manager know which account this is.
const userOculto = () => el("input", "vh", { type: "email", autocomplete: "username", value: nube.N.mail ?? "", tabIndex: -1, readOnly: true, "aria-hidden": "true" });

function hojaCodigo(hay) {
  hoja("Código de recuperación", () => {
    const a = clave(), err = alerta();
    return [el("p", "sub", "Si te olvidás la contraseña, con este código ponés una nueva. Se muestra una sola vez: anotalo o guardalo en un lugar que no sea este teléfono."), hay ? el("p", "sub", "Al crear otro, el anterior deja de servir.") : null,
      formulario(conEspera(async () => { if (!revisar(err, [!a.value, "Escribí tu contraseña.", a])) return; mostrarCodigo(await nube.crearRecuperacion(a.value)); }, err), userOculto(), campo("Tu contraseña", a), err, enviar(hay ? "Crear otro código" : "Crear el código"))];
  });
}
export function mostrarCodigo(codigo, alSeguir = hojaCuenta, antes = "") {
  hoja("Tu código de recuperación", () => [antes && el("p", "sub", antes), el("p", "codigo recupera", codigo), el("p", "sub", "Sirve para poner una contraseña nueva si te la olvidás. No se vuelve a mostrar: anotalo en papel o en tu gestor de contraseñas, no solo en este teléfono."), copiarFila("Código", codigo), boton("Ya lo guardé", alSeguir)]);
}

function hojaAyudar() {
  hoja(`Ayudar a ${tuPareja()} a entrar`, () => {
    const a = clave(), err = alerta();
    return [el("p", "sub", `Crea un código que sirve una vez, durante 30 minutos, para poner una contraseña nueva en la cuenta de ${tuPareja()}. Le llega un aviso de que lo pediste.`),
      formulario(conEspera(async () => {
        if (!revisar(err, [!a.value, "Escribí tu contraseña.", a])) return;
        const { codigo, vence } = await nube.crearAyuda(a.value);
        hoja(`Código para ${tuPareja()}`, () => [el("p", "codigo recupera", codigo), el("p", "sub", `Vence a las ${new Date(vence).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false })}. En su teléfono: Ajustes → Compartir con tu pareja → Me olvidé la contraseña.`), copiarFila("Código", codigo)]);
      }, err), userOculto(), campo("Tu contraseña", a), err, enviar("Crear el código"))];
  });
}

// From the sign-in screen. `preparar` sets the server written there, if it is another one.
export function hojaRecuperar(mailPrevio, preparar) {
  hoja("Me olvidé la contraseña", () => {
    const mail = entrada({ type: "email", autocomplete: "username", value: mailPrevio, placeholder: "vos@mail.com" }), cod = entrada({ placeholder: "ABCD-EFGH-…", autocapitalize: "characters", spellcheck: false }), n = nuevaClave(), err = alerta();
    return [el("p", "sub", "Hace falta un código. Puede ser el de recuperación que guardaste al crear la cuenta, o uno que te pase tu pareja: en su teléfono, Ajustes → Compartir con tu pareja → Contraseña y acceso → Ayudar a entrar."),
      formulario(conEspera(async () => {
        if (!revisar(err, [!mail.value.includes("@"), "Escribí el mail de tu cuenta.", mail], [cod.value.replace(/[^a-z0-9]/gi, "").length < 12, "El código tiene 12 o 20 letras y números.", cod], [cortas(n.value), "La contraseña nueva tiene que tener 8 letras o más.", n])) return;
        preparar();
        const { codigo, entro } = await nube.recuperar(mail.value, cod.value, n.value);
        render();
        if (codigo) mostrarCodigo(codigo, volver, `Contraseña cambiada${entro ? ", ya entraste" : ". Ahora entrá con la nueva"}. El código que usaste no sirve más: este es el nuevo.`);
        else { say(entro ? "Contraseña cambiada. Ya entraste." : "Contraseña cambiada. Ahora entrá con la nueva."); volver(); }
      }, err), campo("Mail", mail), campo("Código", cod), campo("Contraseña nueva", n), err, enviar("Cambiar y entrar")),
      el("p", "sub", "¿No tenés ninguno de los dos? Tus datos siguen en los teléfonos donde ya entraste. Podés crear otra cuenta con otro mail y volver a armar el hogar desde uno de ellos.")];
  });
}

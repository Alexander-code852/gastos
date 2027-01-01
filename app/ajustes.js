// Settings, sources, rules, budgets, fixed expenses, backup: everything reached from inside the four main screens.
import { CATS, CAT, MEDIOS, MEDIO, leerCategorias, parseMonto, leerBackup, aCSV, completar, migrarPresupuestos, limitesDe, leerEnlaceAtajo, fijoActivo, ponerLimite, leerAlias, leerPersona, ultimoMesInicial, movimientosDelMes, vista, resumen, leerHogar } from "./logic.js";
import { cuentas } from "./plata.js";
import { leerMovimientos } from "./avisos.js";
import { nuevoPendiente, pendientesDeResumen, nuevaRegla } from "./bandeja.js";
import { S, ahora, hogar, persona, cobros, guardar, pref, guardarPref, demo } from "./almacen.js";
import { $, el, icono, ic, fmt, inputFmt, hoyIso, fechaCorta, say, hoja, refrescarHoja, opciones, copiar } from "./ui.js";
import { V, yo, pareja, nombre, nombrePareja, tuPareja, av, etiqueta, miParte, etiquetaCat, medida, estadoDe, aplicarFijos, sinIngresos, faltaIngreso, ingresosDel, borrarDe, grande, seccion } from "./comun.js";
import { cerrarHoja, campo, entrada, formulario, boton, enviar, grupo, filaBtn, conEspera } from "./formulario.js";
import * as nube from "./nube.js";
import { hojaCuenta, hojaRecuperar, mostrarCodigo } from "./cuenta.js";
import { hojaCopia, estadoCopia, hojaBloqueo, estadoBloqueo } from "./respaldo.js";
import { contenido } from "./copia.js";

// This app's own server. The key is the public one, meant to ship with the app; another server can be set under "Usar otro servidor".
const SERVIDOR = { url: "https://cfrzvreojiqnjctbgvgl.supabase.co", clave: "sb_publishable_KVBifnhTHuBHi1nYlmJfwQ_PoIs1H9n" };

let ir = () => {}, render = () => {}, recibir = () => [];
export const conectar = o => { ({ ir, render, recibir } = o); };
// On wide screens a page is two columns; on the phone the same pieces follow one another.
export const cols = (izq, der) => [el("div", "col", ...izq), el("div", "col", ...der)];

/* ---------- Ajustes ---------- */
export function paginaAjustes() {
  const h = hogar(), base = miParte(h.division), nMetas = S.metas.length, limites = S.presupuestos.length, activos = S.fijos.filter(fijoActivo);
  return cols([
    el("button", "card line", { onclick: hojaPersonas }, el("span", "duo", av(yo()), av(pareja())), el("span", "grow", el("b", "corta", `${h.nombres[yo()] || "Vos"} y ${tuPareja()}`), el("span", null, `Nombres, fotos y alias. Se divide ${h.porIngresos ? "según ingresos" : base === 50 ? "mitad y mitad" : `${base} / ${100 - base}`}`)), icono("chev")),
    el("div", "list", filaBtn("nube", "Compartir con tu pareja", estadoNube(), hojaNube), filaBtn("campana", "Avisos en este teléfono", "Cuando tu pareja carga algo o llega un gasto", hojaAvisos)),
    seccion("Organizar"),
    el("div", "list",
      filaBtn("banco", "Cuentas", cuentas(S).length ? `${cuentas(S).length === 1 ? "1 cuenta" : `${cuentas(S).length} cuentas`}` : "Cuánta plata hay, y cuánta queda libre", () => ir("cuentas")),
      filaBtn("meta", "Límites", limites === 1 ? "1 límite" : limites ? `${limites} límites` : "Cuánto querés gastar como máximo", () => ir("presupuestos")),
      filaBtn("bandera", "Metas en común", nMetas === 1 ? "1 meta" : nMetas ? `${nMetas} metas` : "Ahorrar juntos para algo", () => ir("metas")),
      filaBtn("cal", "Gastos fijos", activos.length ? `${activos.length === 1 ? "1 activo" : `${activos.length} activos`} · ${fmt(activos.reduce((s, f) => s + f.monto, 0))} por mes` : "Los que se debitan solos y los que hay que pagar", () => ir("fijos")),
      filaBtn("card", "Tarjetas de crédito", S.tarjetas.length === 1 ? "1 tarjeta" : S.tarjetas.length ? `${S.tarjetas.length} tarjetas` : "Cuánto viene en cada resumen", () => ir("tarjetas")),
      filaBtn("avion", "Viajes y eventos", S.viajes.length === 1 ? "1 cargado" : S.viajes.length ? `${S.viajes.length} cargados` : "Cuánto costó en total, y a cada uno", () => ir("viajes")),
      filaBtn("nota", "Categorías", "Cambiar, ocultar o agregar", () => hojaCategorias()))], [
    seccion("Que se anote solo"),
    el("div", "list", filaBtn("zap", "Fuentes", "Pegar avisos, importar resúmenes y armar el atajo", () => ir("fuentes")), filaBtn("nota", "Reglas por comercio", S.reglas.length === 1 ? "1 regla" : `${S.reglas.length} reglas`, hojaReglas)),
    seccion("Tus datos"),
    el("div", "list", filaBtn("nube", "Copia automática", estadoCopia(), hojaCopia), demo ? null : filaBtn("candado", "Bloqueo de la app", estadoBloqueo(), hojaBloqueo)),
    copia(),
  ]);
}

// A picture is cut to a small square before it is saved: about 6 KB, so it fits on the phone and travels with the rest.
async function achicar(archivo) {
  const img = await createImageBitmap(archivo), l = Math.min(img.width, img.height), c = el("canvas", null, { width: 160, height: 160 });
  c.getContext("2d").drawImage(img, (img.width - l) / 2, (img.height - l) / 2, l, l, 0, 0, 160, 160);
  img.close();
  return leerPersona({ foto: c.toDataURL("image/jpeg", .82) }).foto;
}

export function hojaPersonas() {
  const h = hogar(), fotos = { a: persona("a").foto, b: persona("b").foto };
  let parte = miParte(h.division), modo = h.porIngresos ? "ingresos" : parte === 50 ? "mitad" : "otro";
  hoja("Ustedes dos", () => {
    const uno = p => {
      const mio = p === yo(), ajeno = !mio && nube.conectada(); // once connected, each one fills in their own
      const nom = entrada({ value: h.nombres[p], maxLength: 20, placeholder: mio ? "Tu nombre" : "El nombre de tu pareja" }), alias = entrada({ value: persona(p).alias, maxLength: 30, placeholder: "ale.sol.mp o los 22 números", autocapitalize: "off", spellcheck: false }), cara = el("span", "cara"), quitar = el("button", "link", { onclick: () => { fotos[p] = ""; pintar(); } }, "Quitar");
      const archivo = el("input", "vh", { type: "file", accept: "image/*", tabIndex: -1, "aria-hidden": "true", onchange: async () => {
        const f = archivo.files[0];
        archivo.value = "";
        if (!f) return;
        try { fotos[p] = await achicar(f); pintar(); } catch { say("No se pudo abrir esa foto. Probá con otra.", "err"); }
      } });
      const pintar = () => { cara.replaceChildren(el("span", `av grande ${mio ? "yo" : "pa"}`, { "aria-hidden": "true", ...(fotos[p] ? { style: { backgroundImage: `url("${fotos[p]}")` } } : {}) }, fotos[p] ? "" : (nom.value.trim() || (mio ? "Yo" : "Pareja"))[0].toUpperCase())); quitar.hidden = !fotos[p]; };
      nom.oninput = pintar;
      pintar();
      return { nom, alias, caja: el("fieldset", "card persona", el("legend", "vh", mio ? "Vos" : "Tu pareja"), el("div", "line", cara, el("span", "grow", el("b", null, mio ? "Vos" : "Tu pareja"), ajeno ? el("span", null, "La foto y el alias los carga desde su teléfono") : null),
        ajeno ? null : el("button", "btn soft", { onclick: () => archivo.click(), "aria-label": `${fotos[p] ? "Cambiar" : "Agregar"} foto ${mio ? "tuya" : "de tu pareja"}` }, "Foto"), ajeno ? null : quitar, archivo),
        campo("Nombre", nom), ajeno ? null : campo("Alias, CVU o CBU (opcional)", alias, mio ? "Lo ve tu pareja cuando te tiene que pasar plata." : "Para tenerlo a mano al saldar.")) };
    };
    const a = uno(yo()), b = uno(pareja()), txt = el("span", "num"), rango = el("input", null, { type: "range", min: 0, max: 100, step: 5, value: parte, "aria-label": "Tu parte de lo compartido, en porcentaje" }), err = el("p", "error", { role: "alert" });
    const pintar = () => { txt.textContent = parte === 50 ? "Mitad y mitad" : `Vos ${parte} % · tu pareja ${100 - parte} %`; };
    rango.oninput = () => { parte = Number(rango.value); pintar(); };
    pintar();
    const slider = el("label", "slider", rango, txt), nota = el("span", "sub"), i = ingresosDel(hoyIso());
    const ver = () => {
      slider.hidden = modo !== "otro";
      nota.textContent = modo !== "ingresos" ? "Se usa en los gastos nuevos. En cada gasto lo podés cambiar."
        : (faltaIngreso() || `Este mes: vos ${miParte(i.parte)} % y tu pareja ${100 - miParte(i.parte)} %.`) + " Se calcula con los ingresos de cada mes y queda fijo en cada gasto al cargarlo. Los ingresos privados no cuentan, para que el porcentaje no los delate.";
    };
    const divide = grupo("Cómo dividen lo compartido", () => [["mitad", "Mitad y mitad"], ["ingresos", "Según ingresos"], ["otro", "Otro"]], () => modo, v => { modo = v; ver(); });
    ver();
    return [formulario(() => {
      const personas = [];
      for (const [p, f] of [[yo(), a], [pareja(), b]]) {
        const al = f.alias.value.trim() ? leerAlias(f.alias.value) : { valor: "" };
        if (!al) { err.textContent = "Ese alias no es válido: van de 6 a 20 letras, números, puntos o guiones. Si es un CVU o CBU, revisá los 22 números."; f.alias.focus(); return; }
        const id = `persona|${p}`, previo = S.ajustes.find(x => x.id === id);
        if (previo || al.valor || fotos[p]) personas.push({ ...previo, id, alias: al.valor, foto: fotos[p] });
      }
      const { porIngresos, ...previo } = S.ajustes.find(x => x.id === "hogar") ?? {}, limpio = leerHogar({ nombres: { [yo()]: a.nom.value, [pareja()]: b.nom.value }, division: modo === "otro" ? miParte(parte) : 50, porIngresos: modo === "ingresos" });
      const ids = new Set(["hogar", ...personas.map(x => x.id)]);
      if (guardar({ ajustes: [...S.ajustes.filter(x => !ids.has(x.id)), { ...previo, id: "hogar", ...limpio }, ...personas] })) { cerrarHoja(); say("Listo."); }
    }, a.caja, b.caja, divide, slider, nota, err, enviar("Guardar"))];
  });
}

/* ---------- Presupuestos ---------- */
let deQuien = null;
export const elegirPresupuesto = q => { deQuien = q; };
export function paginaPresupuestos() {
  deQuien ??= yo();
  if (!["ab", yo(), pareja()].includes(deQuien)) deQuien = yo();
  const p = limitesDe(S.presupuestos, deQuien), r = resumen(movimientosDelMes(vista(S.gastos, deQuien), V.y, V.m), V.y, V.m, ahora()), porCat = Object.fromEntries(r.porCat);
  const caja = el("div", "seg", { role: "radiogroup", "aria-label": "De quién es el presupuesto", style: { margin: "0 0 14px" } });
  opciones(caja, [[yo(), "Lo mío"], ["ab", "Compartido"], [pareja(), nombrePareja()]], deQuien, x => { deQuien = x; render(); }, "");
  const filaLimite = (clave, titulo, gastado, limite) => el("button", "fila", { onclick: () => hojaLimite(clave, titulo, limite) }, clave === "total" ? el("span", "ic", icono("meta")) : clave === "hormiga" ? el("span", "ic", icono("cafe")) : ic(clave),
    el("span", "grow", titulo, limite ? medida(estadoDe(gastado, limite), clave === "total") : el("span", null, gastado ? `Gastado: ${fmt(gastado)}. Sin límite` : "Sin límite")), icono("chev"));
  const con = Object.keys(p.cat).filter(id => CAT[id]), sin = CATS.filter(([id]) => !p.cat[id]);
  return cols([caja,
    el("p", "sub", { style: { margin: "0 4px 12px" } }, deQuien === "ab" ? "Cuenta el total de lo compartido. Los límites se repiten todos los meses." : "Cuenta lo propio y la parte de lo compartido. Los límites se repiten todos los meses."),
    el("div", "list", filaLimite("total", "Total del mes", r.total, p.total), filaLimite("hormiga", "Gastos hormiga", r.hormiga, p.hormiga))], [
    seccion("Por categoría"),
    con.length ? el("div", "list", ...con.map(id => filaLimite(id, etiquetaCat(id), porCat[id] ?? 0, p.cat[id]))) : null,
    sin.length ? boton("Poner límite a otra categoría", () => hoja("Elegí la categoría", () => [el("div", "list", ...sin.map(([id, l]) => el("button", "fila", { onclick: () => hojaLimite(id, l) }, ic(id), el("span", "grow", l), porCat[id] && el("span", "num", fmt(porCat[id])))))]), "btn soft ancho") : null]);
}
function hojaLimite(clave, titulo, limite) {
  const q = deQuien;
  const guardarLimite = v => { if (guardar({ presupuestos: ponerLimite(S.presupuestos, q, clave, v) })) { cerrarHoja(); say(v == null ? `Quitaste el límite de ${titulo}.` : `Límite de ${titulo}: ${fmt(v)} por mes.`); } };
  hoja(`Límite: ${titulo}`, () => {
    const i = entrada({ inputMode: "decimal", placeholder: "Por ejemplo 150.000", value: limite ? inputFmt(limite) : "" }), err = el("p", "error", { role: "alert" });
    return [formulario(() => {
      const v = parseMonto(i.value);
      if (isNaN(v)) { err.textContent = "Escribí un monto mayor a cero."; i.focus(); return; }
      guardarLimite(v);
    }, campo("Máximo por mes, en pesos", i), err, enviar("Guardar"), limite && boton("Quitar el límite", () => guardarLimite(null), "btn soft ancho"))];
  });
}

/* ---------- Fijos ---------- */
export function paginaFijos() {
  const activos = S.fijos.filter(fijoActivo), pausados = S.fijos.filter(f => !fijoActivo(f)), suma = l => l.reduce((s, f) => s + f.monto, 0);
  const lista = [...S.fijos].sort((a, b) => fijoActivo(b) - fijoActivo(a) || a.dia - b.dia);
  return [
    el("div", "card ajusta", el("div", "lbl", "Fijos por mes, entre los dos"), grande(suma(activos)), pausados.length ? el("div", "sub", `${pausados.length === 1 ? "1 pausado" : `${pausados.length} pausados`}: ${fmt(suma(pausados))} que no se suman`) : null),
    el("div", "list", ...(lista.length ? lista.map(f => el("button", "fila", { onclick: () => hojaFijo(f) }, ic(f.cat), el("span", "grow", f.nombre, el("span", null, `Día ${f.dia} · ${f.pago === yo() ? "pagás vos" : `paga ${nombre(f.pago)}`}${f.aPagar || f.aMano ? " a mano" : ""}${fijoActivo(f) ? "" : " · pausado"}`)), el("span", "am", { style: { textAlign: "right" } }, el("b", "num", { style: { display: "block", fontWeight: 600 } }, fmt(f.monto)), etiqueta(f.de))))
      : [el("p", "empty", "Todavía no hay gastos fijos. Agregá el alquiler, los servicios o las suscripciones: los que se debitan se anotan solos, y los que pagan a mano aparecen en Inicio antes de vencer.")])),
    boton("Agregar un gasto fijo", () => hojaFijo())];
}
function pasar({ aPagar, aMano, ...x }, h, d) {
  if (x.activo || aPagar) return { ...x, activo: false, ...(aPagar ? { aMano: true } : {}) };
  return { ...x, activo: !aMano, ...(aMano ? { aPagar: true } : {}), ultimoMes: ultimoMesInicial(h, d > h.getDate()) };
}
export function hojaFijo(f, sugerido) {
  const n = { cat: "servicios", medio: "debito", de: yo(), pago: yo(), parte: hogar().division, porIngresos: !!hogar().porIngresos, ...(sugerido ? { cat: sugerido.cat, medio: sugerido.medio, de: sugerido.de, pago: sugerido.pago, parte: sugerido.parte ?? hogar().division, porIngresos: false } : {}), ...(f ? { ...f, porIngresos: !!f.porIngresos } : {}) };
  hoja(f ? `Editar ${f.nombre}` : "Nuevo gasto fijo", () => {
    const nom = entrada({ value: f?.nombre ?? sugerido?.nombre ?? "", maxLength: 40, placeholder: "Alquiler, Netflix, luz…" }), monto = entrada({ value: f ? inputFmt(f.monto) : sugerido ? inputFmt(sugerido.monto) : "", inputMode: "decimal", placeholder: "0" }), dia = entrada({ value: f?.dia ?? sugerido?.dia ?? "", type: "number", inputMode: "numeric", min: 1, max: 31, placeholder: "1 a 31" });
    const cat = el("select", "inp", ...[...CATS.map(([id, l]) => [id, l]), ...(f && !CATS.some(([id]) => id === f.cat) ? [[f.cat, etiquetaCat(f.cat)]] : [])].map(([id, l]) => el("option", null, { value: id }, l)));
    const medio = el("select", "inp", ...MEDIOS.map(([id, l]) => el("option", null, { value: id }, l)));
    cat.value = n.cat; medio.value = n.medio;
    const eraAMano = !!(f?.aPagar || f?.aMano), estaba = !f || !!fijoActivo(f);
    let aPagar = eraAMano;
    const comoAyuda = el("p", "sub"), verComo = () => { comoAyuda.textContent = aPagar ? "Aparece en Inicio cuando está por vencer, y se anota recién cuando lo marcan como pagado." : "Se anota solo ese día, todos los meses."; }, como = grupo("¿Cómo se paga?", () => [[false, "Se debita solo"], [true, "Lo pagamos a mano"]], () => aPagar, v => { aPagar = v; verComo(); });
    verComo();
    const este = el("input", null, { type: "checkbox", checked: !sugerido?.esteMes }), err = el("p", "error", { role: "alert" });
    const base = [...new Set([50, 60, miParte(hogar().division), miParte(n.parte ?? 50)])], divide = grupo("¿Cómo se divide?", () => [...base.map(v => [v, v === 50 ? "Mitad y mitad" : `Vos ${v} %`]), ["ingresos", "Según ingresos"]], () => n.porIngresos ? "ingresos" : miParte(n.parte ?? 50), v => { n.porIngresos = v === "ingresos"; if (!n.porIngresos) n.parte = miParte(v); });
    const ver = () => { divide.hidden = n.de !== "ab"; };
    ver();
    const cambiar = (lista, txt) => { if (guardar({ fijos: lista })) { cerrarHoja(); say(txt); } };
    return [formulario(() => {
      const v = parseMonto(monto.value), d = Number(dia.value);
      const falta = !nom.value.trim() ? ["Poné un nombre, por ejemplo Alquiler.", nom] : isNaN(v) ? ["Escribí un monto mayor a cero.", monto] : !Number.isInteger(d) || d < 1 || d > 31 ? ["El día tiene que ser un número del 1 al 31.", dia] : null;
      if (falta) { err.textContent = falta[0]; falta[1].focus(); return; }
      const datos = { nombre: nom.value.trim(), monto: v, cat: cat.value, medio: medio.value, dia: d, de: n.de, pago: n.pago };
      if (n.de === "ab") Object.assign(datos, { parte: n.parte ?? 50 }, n.porIngresos ? { porIngresos: true } : {});
      const h = ahora(), tope = Math.min(d, new Date(h.getFullYear(), h.getMonth() + 1, 0).getDate());
      Object.assign(datos, aPagar ? { activo: false, [estaba ? "aPagar" : "aMano"]: true } : { activo: estaba });
      // Going back to automatic starts from here: the months paid by hand are not noted again.
      if (eraAMano && !aPagar) datos.ultimoMes = ultimoMesInicial(h, tope > h.getDate());
      const { parte, porIngresos, aPagar: _, aMano: __, ...previo } = S.fijos.find(x => x.id === f?.id) ?? { id: f?.id ?? crypto.randomUUID(), activo: true, ultimoMes: ultimoMesInicial(ahora(), este.checked) };
      if (!guardar({ fijos: f && S.fijos.some(x => x.id === f.id) ? S.fijos.map(x => x.id === f.id ? { ...previo, ...datos } : x) : [...S.fijos, { ...previo, ...datos }] })) return;
      cerrarHoja();
      const creados = aplicarFijos();
      say(f ? `${datos.nombre} actualizado. Cambia desde el próximo mes.` : creados ? `${datos.nombre} agregado y anotado este mes.${sinIngresos.length ? ` ${faltaIngreso()}` : ""}` : aPagar ? `${datos.nombre} agregado. Aparece en Inicio cuando está por vencer.` : `${datos.nombre} agregado. Se anota solo el día ${d}.`);
    }, campo("Nombre", nom), el("div", "par", campo("Monto", monto), campo("Vence o se debita el día", dia)), el("div", "par", campo("Categoría", cat), campo("Medio de pago", medio)), como, comoAyuda,
      grupo("¿De quién es?", () => [[yo(), "Mío"], ["ab", "Compartido"], [pareja(), nombrePareja()]], () => n.de, v => { n.de = v; ver(); }), divide,
      grupo("¿Quién lo paga?", () => [[yo(), "Yo"], [pareja(), nombrePareja()]], () => n.pago, v => { n.pago = v; }),
      f ? null : el("label", "check", este, "Contarlo también este mes"), err, enviar(f ? "Guardar" : "Agregar"),
      f && el("div", "actions", boton(estaba ? "Pausar" : "Reanudar", () => {
        const h = ahora(), d = Math.min(f.dia, new Date(h.getFullYear(), h.getMonth() + 1, 0).getDate());
        // Resuming starts with this month only if its day has not passed yet, so months spent paused are never back-filled.
        cambiar(S.fijos.map(x => x.id !== f.id ? x : pasar(x, h, d)), estaba ? `${f.nombre} pausado.` : `${f.nombre} vuelve a contarse cada mes.`);
      }, "btn soft ancho"), boton("Borrar", () => { cerrarHoja(); borrarDe("fijos", f.id, x => `Borraste ${x.nombre}. Lo ya anotado queda.`); }, "btn soft ancho peligro")))];
  });
}

/* ---------- Categorías ---------- */
export function hojaCategorias(alCambiar = () => {}) {
  const usado = (l, salvo) => S.categorias.some(c => c.id !== salvo && c.label.toLowerCase() === l.toLowerCase());
  const guardarCats = (lista, msg) => { const ok = !!guardar({ categorias: leerCategorias(lista) }); if (ok) { if (msg) say(msg); alCambiar(); } return ok; };
  const cambia = (id, c) => S.categorias.map(x => x.id === id ? { ...x, ...c } : x);
  const dibujar = () => [
    el("p", "sub", "Tocá un nombre para cambiarlo. Las ocultas no aparecen al cargar, pero los gastos anteriores las conservan."),
    el("div", "list", ...S.categorias.map(c => {
      const nom = entrada({ value: c.label, maxLength: 24, "aria-label": `Nombre de la categoría ${c.label}`, onkeydown: e => { if (e.key === "Enter") nom.blur(); }, onchange: () => {
        const label = nom.value.trim();
        if (!label || usado(label, c.id)) { say(label ? `Ya hay una categoría llamada ${label}.` : "El nombre no puede quedar vacío.", "err"); nom.value = CAT[c.id].label; return; }
        guardarCats(cambia(c.id, { label }));
      } });
      const h = el("input", null, { type: "checkbox", checked: c.h, "aria-label": `${c.label} es de gastos hormiga`, onchange: () => guardarCats(cambia(c.id, { h: h.checked })) });
      return el("div", `edcat ${c.oculta ? "oculta" : ""}`, nom, el("label", "check", h, "Hormiga"), c.id === "otros" ? el("span") : el("button", "link", { "aria-label": `${c.oculta ? "Mostrar" : "Ocultar"} ${c.label}`, onclick: () => {
        if (guardarCats(cambia(c.id, { oculta: !c.oculta }), c.oculta ? `${c.label} vuelve a aparecer al cargar.` : `${c.label} ya no aparece al cargar.`)) redibujar();
      } }, c.oculta ? "Mostrar" : "Ocultar"));
    })),
    (() => {
      const nom = entrada({ maxLength: 24, placeholder: "Mascotas, gimnasio, regalos…" }), h = el("input", null, { type: "checkbox" });
      return formulario(() => {
        const label = nom.value.trim();
        if (!label) { nom.focus(); return; }
        if (usado(label)) { say(`Ya hay una categoría llamada ${label}.`, "err"); return; }
        const id = `c-${crypto.randomUUID().slice(0, 8)}`;
        if (guardarCats([...S.categorias, { id, label, h: h.checked, oculta: false }], `Agregaste ${label}.`)) { alCambiar(id); redibujar(); }
      }, campo("Nueva categoría", nom), el("label", "check", h, "Es de gastos hormiga"), enviar("Agregar"));
    })()];
  const redibujar = () => $("hojaBody").replaceChildren(...dibujar());
  hoja("Categorías", dibujar);
}

/* ---------- Reglas ---------- */
const reglasVisibles = () => S.reglas.filter(r => r.persona === yo() || r.de === "ab").sort((a, b) => a.nombre.localeCompare(b.nombre));
export function hojaReglas() {
  hoja("Reglas por comercio", () => {
    const rs = reglasVisibles();
    return [el("p", "sub", "Cuando llega un gasto de estos comercios, se anota solo y no te pregunta. También se aprenden: después de tres respuestas iguales seguidas, la regla se crea sola."),
      el("div", "list", ...(rs.length ? rs.map(r => el("button", "fila", { onclick: () => hojaRegla(r) }, el("span", "grow", r.tipo === "ingreso" ? `Cobros de ${r.nombre} → no se anotan` : `${r.nombre} → siempre`), r.tipo === "ingreso" ? null : etiqueta(r.de), icono("chev"))) : [el("p", "empty", "Todavía no hay reglas.")])),
      boton("Agregar una regla", () => hojaRegla())];
  });
}
function hojaRegla(r) {
  if (r?.tipo === "ingreso") {
    hoja(`Cobros de ${r.nombre}`, () => [el("p", "sub", `Cuando entra plata de ${r.nombre}, no se anota ni te pregunta. Sirve para tus propias cuentas.`), boton("Volver a anotarlos", () => { borrarDe("reglas", r.id, x => `Los cobros de ${x.nombre} vuelven a anotarse.`); hojaReglas(); }, "btn soft ancho peligro")]);
    return;
  }
  let de = r?.de ?? "ab";
  hoja(r ? r.nombre : "Nueva regla", () => {
    const nom = entrada({ value: r?.nombre ?? "", maxLength: 40, placeholder: "Coto, Spotify, YPF…" }), err = el("p", "error", { role: "alert" });
    return [formulario(() => {
      const n = nuevaRegla(nom.value.trim(), r?.persona ?? yo(), de, r?.parte);
      if (!n.clave) { err.textContent = "Escribí el nombre del comercio."; nom.focus(); return; }
      if (guardar({ reglas: [...S.reglas.filter(x => x.id !== n.id && x.id !== r?.id), n] })) { hojaReglas(); say(`${n.nombre} va siempre a ${de === "ab" ? "Compartido" : de === yo() ? "Mío" : nombrePareja()}.`); }
    }, campo("Comercio", nom), grupo("Siempre es", () => [[yo(), "Mío"], ["ab", "Compartido"], [pareja(), nombrePareja()]], () => de, v => { de = v; }), err, enviar("Guardar"),
      r && boton("Borrar la regla", () => { borrarDe("reglas", r.id, x => `${x.nombre} vuelve a preguntarte.`); hojaReglas(); }, "btn soft ancho peligro"))];
  });
}
export { reglasVisibles };

/* ---------- Fuentes ---------- */
export function paginaFuentes() {
  return cols([
    el("div", "card", el("div", "line", el("span", "ic auto", icono("nota")), el("span", "grow", el("b", null, "Pegar un aviso"), el("span", null, "De un gasto o de un cobro: un mail, un SMS o una notificación"))), el("div", null, { style: { marginTop: "14px" } }, boton("Pegar texto", () => hojaPegar()))),
    el("div", "card", el("div", "line", el("span", "ic auto", icono("card")), el("span", "grow", el("b", null, "Importar un resumen"), el("span", null, "Archivo CSV de la tarjeta o del banco, o texto copiado del PDF"))), el("div", null, { style: { marginTop: "14px" } }, boton("Elegir archivo o pegar", () => hojaResumen()))),
    anotarCobros(), atajo(), voz()], [
    seccion("Armar el atajo en iPhone"),
    el("div", "card", el("p", "sub", { style: { marginBottom: "12px" } }, "El iPhone no deja que otra app lea las notificaciones. Lo que sí puede hacer es mandar solo los mails o SMS del banco. Los nombres cambian un poco según la versión de iOS."),
      el("ol", "pasos", ...["Activá en tu banco o billetera los avisos por mail o por SMS: los de consumo y también los de transferencias recibidas o acreditaciones.", "Abrí la app Atajos, pestaña Automatización, y tocá +.",
        "Elegí “Correo electrónico” (o “Mensaje”). En Remitente poné la dirección que usa tu banco para avisar, y si hace falta filtrá por asunto, por ejemplo “consumo”. Para los cobros, armá otra automatización igual con “transferencia recibida” o “acreditación”.",
        "Marcá “Ejecutar inmediatamente” y tocá Siguiente. Elegí “Nueva automatización vacía”.",
        "Agregá la acción “Obtener contenido de URL” y pegá la dirección de entrada de arriba.",
        "Tocá la flecha para ver más. En Método elegí POST. En Encabezados agregá uno con clave x-token y pegá tu token como valor.",
        "En “Cuerpo de la solicitud” elegí JSON y agregá un campo de texto: clave texto, valor “Entrada del atajo”. Si el aviso llega vacío, tocá la variable y elegí “Contenido”.",
        "Guardá. Al abrir la app, los gastos del banco aparecen en Para revisar y los cobros claros ya quedan como ingreso."].map(t => el("li", null, t)))),
    seccion("En Android"),
    el("div", "card", el("p", "sub", { style: { marginBottom: "12px" } }, "Android sí puede leer notificaciones, con una app como MacroDroid o Tasker."),
      el("ol", "pasos", ...["En MacroDroid creá una macro con el disparador “Notificación recibida” y elegí las apps del banco y la billetera.", "Agregá la acción “Petición HTTP”: método POST, la dirección de entrada, y el encabezado x-token con tu token.",
        "Como contenido, de tipo text/plain, poné el título y el texto de la notificación (en MacroDroid son las variables [not_title] y [notification]).", "Probala con una compra chica."].map(t => el("li", null, t))),
      el("p", "sub", { style: { marginTop: "12px" } }, "Con la app instalada en Android también podés usar Compartir → Gastos desde cualquier mensaje.")),
    seccion("Qué entiende"),
    el("div", "card", el("p", "sub", { style: { marginBottom: "10px" } }, "Cobros: reconoce frases como “recibiste”, “te transfirió”, “se acreditó”, “depósito de haberes” o “cobraste”. No anota solos los reintegros, los préstamos, las transferencias entre tus cuentas, lo que parece de tu pareja ni lo que está en dólares: esos te los pregunta o los deja afuera."), el("p", "sub", "En los gastos busca el monto, el comercio, la fecha y el medio de pago en el texto. Reconoce las formas de escribir más comunes, pero cada banco redacta distinto y puede cambiar. Lo que no entiende llega igual a Para revisar, con el texto original para completarlo a mano. La app no se conecta con tu banco ni con Mercado Pago, y nunca te pide esas claves.")),
  ]);
}
const MARCO = "https://www.icloud.com/shortcuts/…";
// Saying an expense out loud, and the shortcut that already works on one phone, ready for the other one.
function voz() {
  const base = `${location.origin}${location.pathname}`, enl = S.ajustes.find(a => a.id === "atajo"), url = leerEnlaceAtajo(enl?.url), con = nube.conectada();
  return el("div", "card", el("div", "line", el("span", "ic auto", icono("voz")), el("span", "grow", el("b", null, "Anotar hablando"), el("span", null, "“Oye Siri, anotar gasto”, y le decís “4.800 en café”"))),
    el("p", "sub", { style: { margin: "12px 0" } }, "Entiende el monto, en qué fue y si es compartido: “12 mil en Coto compartido”, “cobré 50.000 de Juan”. Queda anotado, con Deshacer, la próxima vez que abras la app en este teléfono."),
    !con ? el("p", "sub", "Para usarlo en iPhone hay que conectar la app primero.") : el("details", "avanzado", el("summary", null, "Cómo se arma en iPhone"), el("ol", "pasos", ...["Abrí Atajos, tocá + y ponele de nombre “Anotar gasto”. Ese nombre es lo que le vas a decir a Siri.", "Agregá la acción “Dictar texto”. En idioma elegí español.", "Agregá “Obtener contenido de URL” y pegá la dirección de entrada que está más arriba.",
      "Tocá la flecha. En Método elegí POST. En Encabezados agregá la clave x-token, y como valor tu token.", "En “Cuerpo de la solicitud” elegí JSON y agregá un campo de texto con clave texto. En el valor escribí “Anotar: ” y después elegí la variable “Texto dictado”.", "Agregá “Mostrar notificación” con el texto “Listo”. Probalo una vez y aceptá los permisos que pida."].map(t => el("li", null, t))), copiarFila("Comienzo del texto", "Anotar: ")),
    el("details", "avanzado", el("summary", null, "Con un enlace"), el("p", "sub", "Abre la app con el gasto ya escrito. Si agregás &guardar=1, lo guarda directo. Sirve en Android y en la computadora; en iPhone los enlaces abren Safari, que tiene sus datos aparte de la app instalada."), copiarFila("Ejemplo", `${base}?monto=4800&nota=Café&de=compartido`), copiarFila("Con una frase", `${base}?anotar=4800 en café`)),
    el("details", "avanzado", { open: !!url }, el("summary", null, "Pasarle el atajo a tu pareja"), url ? el("p", "sub", "Tocá Instalar en el iPhone. Al agregarlo te va a pedir la dirección y el token: son los tuyos, los de esta pantalla, no los de tu pareja.") : el("p", "sub", "Cuando te funcione: en Atajos, mantenelo apretado, Compartir, Copiar enlace de iCloud, y pegalo acá. Antes, en los detalles del atajo, agregá una pregunta de configuración para el token: si no, tu pareja anotaría gastos a tu nombre."),
      url ? el("div", "chips", el("a", "btn", { href: url, target: "_blank", rel: "noopener noreferrer" }, "Instalar"), el("button", "btn soft", { onclick: hojaEnlaceAtajo }, "Cambiar el enlace")) : boton("Pegar el enlace", hojaEnlaceAtajo, "btn soft ancho")));
}
function hojaEnlaceAtajo() {
  hoja("Enlace del atajo", () => {
    const previo = S.ajustes.find(a => a.id === "atajo"), i = entrada({ value: previo?.url ?? "", inputMode: "url", autocapitalize: "off", placeholder: MARCO }), err = el("p", "error", { role: "alert" });
    const poner = (lista, txt) => { if (guardar({ ajustes: lista })) { cerrarHoja(); say(txt); } }, otros = S.ajustes.filter(a => a.id !== "atajo");
    return [formulario(() => {
      const url = leerEnlaceAtajo(i.value);
      if (!url) { err.textContent = `Tiene que ser un enlace como ${MARCO}`; i.focus(); return; }
      poner([...otros, { ...previo, id: "atajo", url }], "Listo. Tu pareja lo ve en Fuentes, con un botón para instalarlo.");
    }, campo("Enlace de iCloud", i), el("p", "sub", "Abrí el enlace una vez y fijate que no muestre tu token antes de compartirlo."), err, enviar("Guardar")), previo ? boton("Quitar el enlace", () => poner(otros, "Quitaste el enlace."), "btn soft ancho peligro") : null];
  });
}
function anotarCobros() {
  const sw = (clave, valor, si, no, etiqueta) => { const i = el("input", null, { type: "checkbox", role: "switch", checked: valor, onchange: () => { guardarPref(clave, i.checked ? si : no); render(); } }); return el("label", "switch", etiqueta, i); };
  const si = cobros.solos();
  return el("div", "card", el("div", "line", el("span", "ic auto", icono("ingreso")), el("span", "grow", el("b", null, "Cobros"), el("span", null, "La plata que entra, desde cualquiera de estas fuentes"))), el("div", null, { style: { marginTop: "10px" } }, sw("gastos.cobros", si, null, "0", "Anotar solos los cobros"),
    el("p", "sub", si ? "Los claros quedan como ingreso, y los ves en Para revisar. Los dudosos te los pregunta." : "Todos van a Para revisar, y los anotás con un toque."), sw("gastos.cobrosPrivados", cobros.privados(), "1", null, "Que los vea solo yo"),
    el("p", "sub", "No salen de este teléfono, y no cuentan si dividen según ingresos.")));
}
export function copiarFila(titulo, valor) {
  return el("div", "copiar", el("span", "grow", el("span", "sub", titulo), el("code", null, valor)), el("button", "btn soft", { "aria-label": `Copiar ${titulo.toLowerCase()}`, onclick: () => copiar(valor) }, "Copiar"));
}
function atajo() {
  if (!nube.conectada()) return el("div", "card", el("div", "line", el("span", "ic auto", icono("tel")), el("span", "grow", el("b", null, "Recibir avisos solos"), el("span", null, "Un atajo del teléfono manda los mails o SMS del banco"))),
    el("p", "sub", { style: { margin: "12px 0" } }, "Para esto hace falta una dirección donde recibirlos. Se crea al conectar la app con tu servidor."), boton("Conectar", () => { ir("ajustes"); hojaNube(); }, "btn soft ancho"));
  return el("div", "card", el("div", "line", el("span", "ic auto", icono("tel")), el("span", "grow", el("b", null, "Dirección de entrada"), el("span", null, "Para el atajo del teléfono. Es solo tuya"))),
    copiarFila("Dirección", nube.urlEntrada()),
    nube.N.token ? copiarFila("Token", nube.N.token) : el("p", "sub", { style: { margin: "12px 0" } }, "Creá un token para que solo tu teléfono pueda mandar avisos. Si ya tenías otro, deja de andar."),
    el("div", null, { style: { marginTop: "12px" } }, boton(nube.N.token ? "Crear otro token" : "Crear token", conEspera(async () => { await nube.crearToken(); render(); say("Token creado. Copialo en el atajo."); }), "btn soft ancho")));
}
export function hojaPegar(texto = "") {
  hoja("Pegar un aviso", () => {
    const t = el("textarea", "inp", { placeholder: "Por ejemplo: Pagaste $ 4.800 en Café Martínez", "aria-label": "Texto del aviso", value: texto }), err = el("p", "error", { role: "alert" });
    return [formulario(() => {
      if (!t.value.trim()) { err.textContent = "Pegá el texto del aviso."; t.focus(); return; }
      cerrarHoja();
      recibir([nuevoPendiente(t.value, yo(), "pegado", ahora().getTime())]);
    }, t, navigator.clipboard?.readText && boton("Pegar lo copiado", async () => { try { t.value = await navigator.clipboard.readText(); } catch { err.textContent = "El teléfono no dejó leer lo copiado. Mantené apretado el cuadro y tocá Pegar."; } }, "btn soft ancho"), err, enviar("Leer aviso"))];
  });
}

export function hojaResumen() {
  hoja("Importar un resumen", () => {
    const t = el("textarea", "inp", { placeholder: "Pegá acá las líneas copiadas del PDF", "aria-label": "Texto del resumen" }), err = el("p", "error", { role: "alert" });
    const f = el("input", null, { type: "file", accept: ".csv,.txt,.tsv,text/csv,text/plain", className: "inp", "aria-label": "Archivo CSV", onchange: async () => {
      const buf = f.files[0] && await f.files[0].arrayBuffer();
      if (!buf) return;
      // Banks still export in Windows-1252; UTF-8 that does not decode cleanly is read as that.
      let txt; try { txt = new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch { txt = new TextDecoder("windows-1252").decode(buf); }
      revisarResumen(txt, err);
    } });
    return [el("p", "sub", "Nada se anota todavía: primero ves qué encontró. El archivo no sale de tu teléfono."), campo("Archivo CSV", f), formulario(() => revisarResumen(t.value, err), campo("O el texto del PDF", t), err, enviar("Ver qué hay"))];
  });
}
function revisarResumen(texto, err) {
  const { movimientos: compras, ingresos, omitidos } = leerMovimientos(texto, ahora()), movimientos = [...compras, ...ingresos];
  if (!movimientos.length) { err.textContent = omitidos.length ? `No encontré movimientos. ${omitidos.length} líneas quedaron afuera.` : "No encontré gastos ni cobros en ese texto."; return; }
  let pago = yo(), medio = compras.find(m => m.medio)?.medio ?? "credito";
  hoja("Esto encontré", () => {
    const r = pendientesDeResumen(movimientos, pago, S.gastos, S.pendientes, ahora().getTime(), S), cobro = p => p.tipo === "ingreso", nc = r.pendientes.filter(cobro).length, ng = r.pendientes.length - nc, total = r.pendientes.filter(p => !cobro(p) && p.moneda !== "USD").reduce((s, p) => s + (p.monto || 0), 0);
    return [el("div", "dos", el("div", "card", el("span", "lbl", "Nuevos"), el("b", null, String(r.pendientes.length)), el("em", null, nc ? `${ng === 1 ? "1 gasto" : `${ng} gastos`}, ${nc === 1 ? "1 cobro" : `${nc} cobros`}` : fmt(total))), el("div", "card", el("span", "lbl", "Ya estaban"), el("b", null, String(r.repetidos.length)), el("em", null, "no se repiten"))),
      grupo(ingresos.length ? "¿De quién es la cuenta?" : "¿Quién pagó?", () => [[yo(), ingresos.length ? "Mía" : "Yo"], [pareja(), nombrePareja()]], () => pago, v => { pago = v; }), compras.length > 0 && grupo("Medio de pago", () => MEDIOS, () => medio, v => { medio = v; }),
      el("div", "list", ...r.pendientes.slice(0, 60).map(p => el("div", "fila", el("span", "grow", p.comercio || "Sin nombre", el("span", null, fechaCorta(p.fecha) + (p.cuotas ? ` · cuota ${p.cuotas.nro}/${p.cuotas.total}` : "") + (p.posible ? " · puede estar repetido" : "") + (cobro(p) ? " · cobro" : ""))), el("span", "num", (cobro(p) ? "+ " : "") + (p.moneda === "USD" ? `US$ ${inputFmt(p.monto)}` : fmt(p.monto))))), r.pendientes.length > 60 && el("p", "sub", `Y ${r.pendientes.length - 60} más.`)),
      omitidos.length ? el("details", null, el("summary", null, omitidos.length === 1 ? "1 línea afuera" : `${omitidos.length} líneas afuera`), el("div", "list", ...omitidos.slice(0, 80).map(o => el("div", "fila", el("span", "grow", o.linea.slice(0, 90), el("span", null, o.motivo)))))) : null,
      r.pendientes.length ? boton(nc ? `Agregar ${[ng && (ng === 1 ? "1 gasto" : `${ng} gastos`), nc === 1 ? "1 cobro" : `${nc} cobros`].filter(Boolean).join(" y ")}` : r.pendientes.length === 1 ? "Mandar 1 a revisar" : `Mandar ${r.pendientes.length} a revisar`, () => { cerrarHoja(); recibir(r.pendientes.map(p => ({ ...p, pago, medio: cobro(p) ? p.medio : p.medio ?? medio }))); }, "go") : el("p", "empty", "No hay nada nuevo para agregar.")];
  });
}

/* ---------- Compartir entre dos teléfonos ---------- */
export function estadoNube() {
  const { ultimo, error, miembros } = nube.N;
  if (demo) return "No disponible en la demostración";
  if (!nube.conSesion()) return "Sin conectar: los datos están solo en este teléfono";
  if (!nube.conectada()) return "Falta crear el hogar o unirte";
  if (error) return error.texto;
  if (miembros === 1) return "Falta que se una tu pareja";
  const d = ultimo && new Date(ultimo);
  return d ? `Al día · ${d.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false })}` : "Sincronizando…";
}
export function hojaNube() {
  if (demo) { say("En la demostración no se conecta con nadie."); return; }
  const N = nube.N;
  hoja("Compartir con tu pareja", () => {
    const err = el("p", "error", { role: "alert" });
    if (nube.conectada()) return [
      el("div", "list", el("div", "fila", el("span", "grow", "Estado", el("span", null, estadoNube()))), el("div", "fila", el("span", "grow", "Cuenta", el("span", null, nube.N.mail || "")))), err,
      nube.N.miembros !== 2 && boton("Invitar a tu pareja", conEspera(async () => {
        const { codigo, vence } = await nube.crearCodigo();
        hoja("Código para tu pareja", () => [el("p", "codigo", codigo), el("p", "sub", `Sirve una sola vez${vence ? ` y vence a las ${new Date(vence).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false })}` : ""}. En el otro teléfono: Ajustes → Compartir con tu pareja → Tengo un código.`), copiarFila("Dirección del servidor", nube.N.url), copiarFila("Clave pública", nube.N.clave)]);
      }, err)),
      boton("Sincronizar ahora", conEspera(async () => { if (await nube.sincronizarYa()) say("Todo al día."); refrescarHoja(); }, err), "btn soft ancho"),
      el("div", "list", filaBtn("llave", "Contraseña y acceso", "Cambiarla, y cómo entrar si te la olvidás", hojaCuenta)),
      boton("Cerrar sesión en este teléfono", async () => { await nube.salir(); hojaNube(); render(); }, "btn soft ancho peligro"),
      el("p", "sub", "Al cerrar sesión tus datos quedan en el teléfono.")];
    if (nube.conSesion()) {
      const cod = entrada({ placeholder: "Código", autocapitalize: "characters", "aria-label": "Código de invitación" });
      return [el("p", "sub", "Al conectar, tu pareja va a ver todo lo cargado en este teléfono, también tus gastos propios, salvo lo que marques “Solo yo lo veo”. Si hay algo que no querés mostrar, marcalo antes."), err,
        boton("Crear hogar", conEspera(async () => { await nube.crearHogar(); hojaNube(); render(); }, err)),
        formulario(conEspera(async () => { await nube.unirse(cod.value); hojaNube(); render(); say("Listo, ya comparten los gastos."); }, err), campo("Tengo un código", cod), enviar("Unirme")),
        boton("Usar otra cuenta", async () => { await nube.salir(); hojaNube(); }, "btn soft ancho")];
    }
    const url = entrada({ value: N.url || SERVIDOR.url, placeholder: "https://….supabase.co", inputMode: "url", autocapitalize: "off" }), clave = entrada({ value: N.clave || SERVIDOR.clave, placeholder: "sb_publishable_…", autocapitalize: "off" });
    const mail = entrada({ value: N.mail ?? "", type: "email", autocomplete: "username", placeholder: "vos@mail.com" }), pass = entrada({ type: "password", autocomplete: "current-password", placeholder: "8 letras o más" });
    let nueva = false;
    const accion = async () => {
      nube.configurar(url.value, clave.value);
      if (!mail.value.includes("@") || pass.value.length < 6) { err.textContent = "Completá el mail y la contraseña."; return; }
      if (nueva) { const r = await nube.registrar(mail.value, pass.value); if (r.confirmar) { say("Te mandamos un mail. Confirmalo y después entrá.", "info"); return; } if (await darCodigo(pass.value)) return; }
      else await nube.entrar(mail.value, pass.value);
      hojaNube(); render();
    };
    return [el("p", "sub", "Creá tu cuenta con un mail y una contraseña. Después, tu pareja crea la suya en su teléfono y se une con un código que le pasás vos. Es opcional: sin esto, la app funciona igual en este teléfono."),
      formulario(e => { nueva = e.submitter?.dataset.nueva === "1"; conEspera(accion, err)(e); }, campo("Mail", mail), campo("Contraseña", pass), err, enviar("Entrar"),
        (() => { const b = enviar("Crear cuenta"); b.className = "btn soft ancho"; b.dataset.nueva = "1"; return b; })(),
        boton("Me olvidé la contraseña", () => hojaRecuperar(mail.value, () => nube.configurar(url.value, clave.value)), "link"),
        el("details", "avanzado", el("summary", null, "Usar otro servidor"), campo("Dirección del servidor", url), campo("Clave pública", clave)))];
  });
}

// The code to get back in is given with the account, when the password is still at hand. Without it the account works the same.
async function darCodigo(clave) {
  try { mostrarCodigo(await nube.crearRecuperacion(clave), () => { hojaNube(); render(); }, "Tu cuenta está creada."); return true; } catch { return false; }
}

/* ---------- Avisos al teléfono ---------- */
async function hojaAvisos() {
  if (demo) { say("En la demostración no hay avisos."); return; }
  const e = await nube.estadoAvisos();
  hoja("Avisos en este teléfono", () => {
    const err = el("p", "error", { role: "alert" }), que = el("p", "sub", "Te avisa cuando tu pareja carga o comenta un gasto compartido, cuando llega un gasto a Para revisar desde el atajo, cuando se pasan de un presupuesto compartido, el día antes y el mismo día de un vencimiento, y el día 1 con el resumen del mes. Lo que marques “Solo yo lo veo” nunca genera avisos.");
    if (e === "instalar") return [que, el("div", "card", el("b", null, "Primero agregá la app a tu inicio"), el("p", "sub", { style: { marginTop: "6px" } }, "En iPhone los avisos solo funcionan con la app agregada a la pantalla de inicio, desde iOS 16.4. En Safari tocá Compartir (el cuadrado con la flecha) y “Agregar a inicio”. Después abrila desde ese ícono y volvé acá."))];
    if (e === "no") return [que, el("p", "empty", "Este navegador no puede recibir avisos.")];
    if (!nube.conectada()) return [que, el("p", "sub", "Hace falta conectar la app con tu servidor."), boton("Conectar", hojaNube)];
    if (e === "bloqueado") return [que, el("p", "empty", "Los avisos están bloqueados para esta app. Activalos en los ajustes del teléfono, en Notificaciones, y volvé acá.")];
    if (e === "si") return [que, el("p", "sub", "Están activados en este teléfono."), err, boton("Mandarme uno de prueba", conEspera(async () => { const r = await nube.probarAviso(); say(r?.enviados ? "Enviado. Tiene que llegar en unos segundos." : "El servidor no pudo entregarlo. Apagá los avisos y volvé a activarlos.", r?.enviados ? "" : "err"); }, err)),
      boton("Apagar los avisos", conEspera(async () => { await nube.desactivarAvisos(); hojaAvisos(); }, err), "btn soft ancho")];
    return [que, err, boton("Activar avisos", conEspera(async () => {
      if (await nube.activarAvisos()) { say("Avisos activados."); hojaAvisos(); } else err.textContent = "El teléfono no dio permiso para mandar avisos.";
    }, err))];
  });
}

/* ---------- Copia ---------- */
// On iPhone the share sheet is the way to save a file to Files or iCloud; elsewhere fall back to a download.
async function guardarArchivo(nombreArchivo, texto, tipo) {
  const file = new File([texto], nombreArchivo, { type: tipo });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; } catch (e) { if (e.name === "AbortError") return false; }
  }
  const a = el("a", null, { href: URL.createObjectURL(file), download: nombreArchivo });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  return true;
}
export async function exportar() {
  if (await guardarArchivo(`gastos-${hoyIso()}.json`, JSON.stringify(contenido(), null, 1), "application/json")) {
    guardarPref("gastos.ultimaCopia", String(Date.now()));
    render();
    say(S.gastos.some(g => g.privado) || S.ingresos.some(x => x.privado) ? "Copia guardada. Incluye lo que marcaste privado: no se la pases a tu pareja." : "Copia guardada.");
  }
}
export const diasSinCopia = () => { const u = Number(pref("gastos.ultimaCopia")) || 0; return u ? Math.floor((Date.now() - u) / 864e5) : null; };
function copia() {
  const u = Number(pref("gastos.ultimaCopia")) || 0;
  const archivo = el("input", "vh", { type: "file", accept: ".json,application/json", tabIndex: -1, "aria-hidden": "true", onchange: () => { const f = archivo.files[0]; archivo.value = ""; if (f) restaurar(f); } });
  return el("div", "list", filaBtn("ingreso", "Guardar una copia", u ? `Última: ${new Date(u).toLocaleDateString("es-AR")}` : "Todavía no guardaste ninguna", exportar), archivo,
    filaBtn("suscripciones", "Restaurar una copia", "Suma lo que falte. No borra nada", () => archivo.click()),
    filaBtn("nota", "Exportar a Excel", "Todos los gastos e ingresos", () => guardarArchivo(`gastos-${hoyIso()}.csv`, aCSV(S.gastos, S.ingresos, p => p === "ab" ? "Compartido" : hogar().nombres[p] || nombre(p)), "text/csv")));
}
async function restaurar(file) {
  try {
    const r = leerBackup(JSON.parse(await file.text())), p = r.pareja;
    // The other person's copy, opened by mistake, must not show what they kept private.
    let ajenos = 0;
    // A copy older than the couple says nothing about owners: whatever this phone already knows stays, and the rest is this person's.
    const sumar = (tabla, inc, f = x => x) => { const m = new Map(S[tabla].map(x => [x.id, x])); for (const x of inc) m.set(x.id, f({ ...m.get(x.id), ...x })); return [...m.values()]; };
    const vacia = !S.gastos.length && !S.ingresos.length && !S.pagos.length && !nube.conectada(), persona = p && vacia ? p.yo : yo();
    const ver = l => l.filter(x => { const no = x.privado && x.de !== persona; if (no) ajenos++; return !no; });
    r.gastos = ver(r.gastos); if (r.ingresos) r.ingresos = ver(r.ingresos);
    if (p) p.ajustes = ver(p.ajustes);
    const mio = g => completar(g, persona), c = { gastos: sumar("gastos", r.gastos, mio) };
    if (r.fijos) c.fijos = sumar("fijos", r.fijos, mio);
    if (r.ingresos) c.ingresos = sumar("ingresos", r.ingresos, x => ({ ...x, de: x.de ?? persona }));
    if (r.presupuestos) { const limites = migrarPresupuestos(r.presupuestos, persona); c.presupuestos = [...S.presupuestos.filter(l => !l.id.startsWith(`${persona}|`)), ...limites]; }
    if (r.categorias) c.categorias = leerCategorias(sumar("categorias", r.categorias));
    if (p) for (const t of ["presupuestos", "pagos", "reglas", "pendientes", "ajustes", "metas", "aportes", "tarjetas", "viajes", "comentarios"]) c[t] = sumar(t, p[t]);
    if (!guardar(c, { persona })) return;
    aplicarFijos();
    say(`Restauraste ${r.gastos.length} gastos${r.fijos ? `, ${r.fijos.length} fijos` : ""}${r.ingresos ? `, ${r.ingresos.length} ingresos` : ""}${r.presupuestos || p ? " y los presupuestos" : ""}.${ajenos ? ` ${ajenos === 1 ? "Quedó afuera 1 movimiento privado" : `Quedaron afuera ${ajenos} movimientos privados`} de la otra persona.` : ""}`);
  } catch (e) {
    say(e instanceof SyntaxError ? "Ese archivo no es una copia de seguridad válida." : e.message, "err");
  }
}

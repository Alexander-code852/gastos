import { CAT, MEDIO, resumen, resumenHogar, resumenCompartido, movimientosDelMes, pagoParaSaldar, variacionMes, limitesDe, porDia, estadoPresupuesto, serieMensual, escalaY,
  frecuentes, buscar, leerIPC, aPesosDe, repetirIngresos, gastoPorDia, cuotasPendientes, referenciaRitmo, ritmoMes, gastoVariable, parseMonto } from "./logic.js";
import { S, ahora, hogar, persona, guardar, cuandoGuarda, pref, guardarPref, leer, demo, cobros } from "./almacen.js";
import { $, el, svg, icono, ic, fmt, pesos, inputFmt, usd, cap, mes, mesAnio, mesCorto, hoyIso, iso, fechaCorta, fechaLarga, say, cerrar, panel, hoja, hojaAbierta, refrescarHoja, opciones, calm } from "./ui.js";
import { V, esMesActual, yo, pareja, quien, cls, nombre, nombrePareja, tuPareja, deParejaTxt, av, etiqueta, miParte, txtQuien, botonQuien, pc, anchoColumna, gastosVista, movs, fijosVista, saldoHoy, montoVista, aFavor, fraseSaldo, etiquetaCat,
  cotizacion, medida, guardarGasto, decir, borrarDe, aplicarFijos, sinIngresos, sinAviso, divisionPara, alEditar, fila, filaIngreso, grande, seccion, conTarjeta, conCuenta } from "./comun.js";
import { leerPendiente, nuevoPendiente, repartir, reglaPara, nuevaRegla, costumbre, categoriaDe, gastoDePendiente, VECES_PARA_REGLA, motivoCobro, ingresoDePendiente, reglaIgnorar } from "./bandeja.js";
import { acumulado } from "./plata.js";
import { heroLibre, miLibre, hayCuentas, paginaCuentas, editarCuenta, hojaTraspaso, hojaCuentaDe } from "./cuentas.js";
import { agenda, paginaComprar } from "./plan.js";
import { seccionCompras } from "./compras.js";
import { lineaContra } from "./lineas.js";
import * as cargar from "./cargar.js";
import * as aj from "./ajustes.js";
import * as nube from "./nube.js";
import { paginaMetas, tarjetaMetas } from "./metas.js";
import { paginaTarjetas, listaVence, hojaTarjeta, hojaPagar, loQueVence } from "./tarjetas.js";
import { paginaViajes, tarjetaViaje, hojaViaje } from "./viajes.js";
import * as charla from "./comentarios.js";
import { paginaResumen, tarjetaCierre, seccionHallazgos, recienCerro, verAnterior, devolverMes } from "./resumen.js";
import * as cuenta from "./cuenta.js";
import * as respaldo from "./respaldo.js";
import * as copia from "./copia.js";
import * as bloqueo from "./bloqueo.js";
import { leerEnlace, leerDicho, esDicho } from "./calculos.js";

const IPC_URL = "https://api.argentinadatos.com/v1/finanzas/indices/inflacion";
// page: [tab that stays lit, where "back" goes]
const RUTAS = { inicio: ["inicio", null], gastos: ["gastos", null], meses: ["gastos", null], revisar: ["gastos", "inicio"], resumen: ["gastos", "meses"], compartido: ["compartido", null],
  plan: ["plan", null], presupuestos: ["plan", null], metas: ["plan", null], tarjetas: ["plan", null], comprar: ["plan", "plan"], fijos: ["plan", "plan"], viajes: ["plan", "plan"],
  cuentas: ["cuentas", "inicio"], ajustes: ["ajustes", "inicio"], fuentes: ["ajustes", "ajustes"] };
const EN_PLAN = [["plan", "Agenda"], ["presupuestos", "Límites"], ["metas", "Metas"], ["tarjetas", "Tarjetas"]];
const cols = aj.cols;
pc.addEventListener("change", () => render());
let ruta = "inicio", vistaGastos = "lista", origen = null, buscando = false;
const filtros = { medio: null, cat: null };

function ir(r) {
  if (hojaAbierta()) cerrar($("hoja"));
  if (r === ruta) { render(); scrollTo(0, 0); return; }
  location.hash = r;
}
addEventListener("hashchange", () => navegar(location.hash.slice(1).split("&")[0]));
function navegar(r) {
  if (!RUTAS[r]) r = "inicio";
  // "back" returns to the main screen you came from; from one inner page to another, to its usual parent
  if (ruta === "resumen" && r !== ruta) devolverMes();
  origen = RUTAS[r][1] && !RUTAS[ruta][1] ? ruta : RUTAS[r][1];
  ruta = r;
  if (r !== "gastos") { $("buscar").value = ""; buscando = false; filtros.medio = filtros.cat = null; }
  if (r === "inicio") { V.y = ahora().getFullYear(); V.m = ahora().getMonth(); } // Inicio is always about today
  if (!RUTAS[r][1]) guardarPref("gastos.pantalla", r);
  render();
  scrollTo(0, 0);
  const p = $("pagina");
  p.classList.remove("entra"); void p.offsetWidth; p.classList.add("entra");
}
for (const b of document.querySelectorAll("[data-go]")) b.onclick = () => ir(b.dataset.go);
$("mas").onclick = () => cargar.nuevoGasto();

/* ---------- header ---------- */
const pendientesMios = () => S.pendientes.filter(p => p.estado === "pendiente" && (p.pago === yo() || !nube.conectada())).sort((a, b) => (b.fecha ?? "").localeCompare(a.fecha ?? "") || (b.hora ?? "").localeCompare(a.hora ?? "") || b.recibido - a.recibido);

const TITULOS = { gastos: "Gastos", meses: "Gastos", revisar: "Para revisar", compartido: "De a dos", plan: "Plan", presupuestos: "Plan", metas: "Plan", tarjetas: "Plan", comprar: "¿Lo compramos?", fijos: "Gastos fijos", viajes: "Viajes y eventos", cuentas: "Cuentas", ajustes: "Ajustes", fuentes: "Fuentes", resumen: "El mes de a dos" };
const botonMes = () => el("button", "chip", { onclick: elegirMes, "aria-label": `${mesAnio(V.y, V.m)}. Cambiar de mes` }, V.y === ahora().getFullYear() ? cap(mes(V.y, V.m)) : mesAnio(V.y, V.m), icono("abajo"));
function cabecera() {
  const [, atras] = RUTAS[ruta], h = hogar(), base = miParte(h.division), boton = (icon, txt, fn, c = "") => el("button", c, { onclick: fn, "aria-label": txt, title: txt }, icono(icon));
  const lupa = () => boton("lupa", "Buscar gastos", () => { if (ruta === "gastos" && buscando) { buscando = false; $("buscar").value = ""; render(); return; } buscando = true; vistaGastos = "lista"; if (ruta === "gastos") render(); else ir("gastos"); setTimeout(() => $("buscar").focus()); });
  const der = { inicio: () => [lupa(), boton("ajustes", "Ajustes", () => ir("ajustes"), "ir-ajustes")], gastos: () => [lupa()], meses: () => [lupa()] }[ruta]?.();
  const chip = ruta === "revisar" ? el("button", "btn soft", { onclick: () => ir("fuentes") }, "Fuentes")
    : ruta === "cuentas" && hayCuentas() ? el("span", "hd-i", boton("mas", "Agregar una cuenta", () => editarCuenta()))
    : ruta === "compartido" || ruta === "presupuestos" || ruta === "resumen" ? botonMes()
    : ["plan", "comprar", "tarjetas", "cuentas"].includes(ruta) ? botonQuien(render, ruta === "comprar" ? "chip breve" : "chip") : null;
  $("cabecera").replaceChildren(...[atras && el("button", "volver", { onclick: () => ir(origen ?? atras), "aria-label": "Volver" }, icono("back")),
    ruta === "inicio" ? el("div", "grow", el("h1", "vh", "Inicio"), botonQuien(render)) : el("h1", "grow", TITULOS[ruta]), der ? el("span", "hd-i", ...der) : chip].filter(Boolean));
}
// Two or more screens under one tab, side by side.
function solapas(items, actual, elegir, txt) {
  const caja = el("div", "seg arriba", { role: "radiogroup", "aria-label": txt });
  opciones(caja, items, actual, elegir, "");
  return caja;
}
const enGastos = () => solapas([["lista", "Movimientos"], ["meses", "Análisis"], ["ingresos", "Ingresos"]], ruta === "meses" ? "meses" : vistaGastos === "ingresos" ? "ingresos" : "lista", v => { if (v === "meses") { ir("meses"); return; } vistaGastos = v; ir("gastos"); }, "Qué ver de los gastos");
const enPlan = () => solapas(EN_PLAN, ruta, ir, "Qué ver del plan");

function elegirMes() {
  let y = V.y;
  const dibujar = () => {
    const hoy = ahora();
    return [el("div", "anio", el("button", null, { "aria-label": "Año anterior", onclick: () => { y--; refrescar(); } }, icono("back")), String(y), el("button", null, { "aria-label": "Año siguiente", onclick: () => { y++; refrescar(); } }, icono("chev"))),
      el("div", "meses-g", ...Array.from({ length: 12 }, (_, m) => el("button", null, { "aria-pressed": String(y === V.y && m === V.m), onclick: () => irAMes(y, m) }, cap(mes(y, m))))),
      esMesActual() ? null : el("button", "btn soft ancho", { onclick: () => irAMes(hoy.getFullYear(), hoy.getMonth()) }, "Volver a este mes")];
  };
  const refrescar = () => $("hojaBody").replaceChildren(...dibujar().filter(Boolean));
  hoja("Elegir mes", dibujar);
}
function irAMes(y, m) { V.y = y; V.m = m; cerrar($("hoja")); render(); scrollTo(0, 0); }

/* ---------- Inicio ---------- */
const colorDe = q => ({ background: `var(--${cls(q)})` });
const leyenda = filas => {
  const total = filas.reduce((s, [, , v]) => s + v, 0);
  return [el("div", "bar", { "aria-hidden": "true" }, ...filas.filter(([, , v]) => v > 0).map(([q, , v]) => el("b", null, { style: { ...colorDe(q), width: `${v / total * 100}%` } }))),
    el("div", "leg", ...filas.map(([q, txt, v]) => el("div", null, el("i", null, { style: colorDe(q) }), txt, el("b", "num", fmt(Math.round(v))))))];
};
const etiquetaEstado = e => e && e.estado !== "bien" ? el("span", `estado ${e.estado}`, e.estado === "cerca" ? "Cerca del límite" : "Te pasaste") : null;

function principal(ms, r) {
  const q = quien(), nom = mes(V.y, V.m), act = esMesActual(), p = q === "a" || q === "b" ? q : null, suyo = p && p !== yo();
  const titulo = { todos: act ? "Gastamos entre los dos" : `Gastamos en ${nom}`, yo: act ? "Gasté este mes" : `Gasté en ${nom}`, pareja: `Gastó ${tuPareja()} ${act ? "este mes" : `en ${nom}`}`, ab: act ? "Gastos compartidos" : `Compartido en ${nom}` }[V.filtro];
  const lim = q === "todos" ? null : limitesDe(S.presupuestos, q).total, e = estadoPresupuesto(r.total, lim), pd = e && porDia(e.queda, V.y, V.m, ahora());
  const va = variacionMes(gastosVista(), V.y, V.m, ahora()), prev = new Date(V.y, V.m - 1, 1);
  const sub = e ? (e.queda >= 0 ? `${p && !suyo ? "Te quedan" : "Quedan"} ${fmt(e.queda)}${pd ? ` · ${fmt(pd)} por día` : ""}` : `${fmt(-e.queda)} más que el presupuesto de ${fmt(lim)}`)
    : va ? `${va.pct === 0 ? "Lo mismo" : `${Math.abs(va.pct)} % ${va.pct < 0 ? "menos" : "más"}`} que en ${mes(prev.getFullYear(), prev.getMonth())}${va.actual ? " a esta altura" : ""}` : ms.length ? "Sin gastos el mes anterior para comparar" : "Todavía no hay gastos este mes";
  const h = resumenHogar(ms), c = q === "ab" ? resumenCompartido(S.gastos, V.y, V.m).pago : null, mitad = ms.every(g => g.de !== "ab" || g.parte === 50);
  const partes = p ? [[p, suyo ? "Solo suyos" : "Solo míos", h[p]], ["ab", `${suyo ? "Su" : "Mi"} ${mitad ? "mitad" : "parte"} de lo compartido`, h.ab]]
    : c ? [[yo(), "Pagaste vos", c[yo()]], [pareja(), `Pagó ${tuPareja()}`, c[pareja()]]]
    : [[yo(), "Vos", h[yo()]], [pareja(), nombrePareja(), h[pareja()]], ["ab", "Compartido", h.ab]];
  return el("section", "ajusta", { "aria-label": titulo }, el("div", "sub titulo-g", titulo, etiquetaEstado(e)), grande(r.total), el("div", "sub", sub), ...leyenda(partes));
}

function tarjetaSaldo() {
  const s = saldoHoy(), v = aFavor(s.neto), d = ahora();
  if (!v && !S.pagos.length && !S.gastos.some(g => g.de !== g.pago)) return null; // nothing between the two yet
  const sub = !v ? "No se deben nada" : s.anterior ? "Con lo que venía de meses anteriores" : `Lo compartido de ${mes(d.getFullYear(), d.getMonth())}`;
  return el("div", "card line saldo", av(pareja(), "media"), el("button", "grow", { onclick: () => ir("compartido") }, el("b", "num", ...(v ? [`${fraseSaldo(s.neto)} `, el("span", "nw", fmt(Math.abs(v)))] : ["Están a mano"])), el("span", null, sub)),
    v ? el("button", "btn soft", { onclick: saldar }, "Saldar") : null);
}
function tarjetaPendientes() {
  const ps = pendientesMios(), n = ps.length;
  if (ps.some(p => p.tipo === "ingreso")) return el("button", "card line", { onclick: () => ir("revisar") }, el("span", "ic auto", icono("zap")), el("span", "grow", el("b", null, n === 1 ? "1 cobro para revisar" : `${n} avisos para revisar`), el("span", null, n === 1 ? "Decí si es un ingreso" : "Entre gastos y cobros")), icono("chev"));
  return n ? el("button", "card line", { onclick: () => ir("revisar") }, el("span", "ic auto", icono("zap")), el("span", "grow", el("b", null, n === 1 ? "1 gasto detectado" : `${n} gastos detectados`), el("span", null, n === 1 ? "Se anotó solo · decí de quién es" : "Se anotaron solos · decí de quién son")), icono("chev")) : null;
}
const orden = (a, b) => b.fecha.localeCompare(a.fecha) || b.ts - a.ts;

// The most repeated expenses, one tap each, with the owner and split they had last time.
function rapidos() {
  const fr = V.filtro === "pareja" || !esMesActual() ? [] : frecuentes(S.gastos.filter(g => g.pago === yo() && g.de !== pareja()), ahora());
  if (!fr.length) return [];
  return [seccion("Cargar de nuevo, con un toque"), el("div", "rapidos", ...fr.map(({ veces, ...f }) => {
    const u = S.gastos.filter(g => g.cat === f.cat && g.monto === f.monto && g.medio === f.medio && g.pago === yo() && g.de !== pareja()).sort(orden)[0], de = u.de === "ab" ? "Compartido" : "Mío";
    return el("button", null, { "aria-label": `Cargar ${u.nota || etiquetaCat(f.cat)} ${fmt(f.monto)}, ${de}, con fecha de hoy`, onclick: () => guardarGasto({ ...f, cuotas: 1, nota: u.nota || "", fecha: hoyIso(), de: u.de, pago: yo(), parte: u.parte }, null, true) },
      ic(f.cat), el("span", "grow", el("b", "num", fmt(f.monto)), el("span", null, `${u.nota || etiquetaCat(f.cat)} · ${de}`)));
  }))];
}

function paginaInicio() {
  const ms = movs(), r = resumen(ms, V.y, V.m, ahora()), ultimos = [...ms].sort(orden).slice(0, 6), lib = miLibre();
  // Without accounts there is nothing to say about what is left: the month's spending goes on top, and the offer to load them.
  const invita = !hayCuentas() && pref("gastos.sinCuentas") !== "1" ? el("div", "card banner", el("p", null, "¿Cuánto les queda libre hasta el cobro? Anotá el saldo de tus cuentas y lo calcula, con lo que falta pagar."), el("div", "chips", el("button", "btn", { onclick: () => editarCuenta() }, "Agregar una cuenta"), el("button", "btn soft", { onclick: () => { guardarPref("gastos.sinCuentas", "1"); render(); } }, "Ahora no"))) : null;
  return cols([avisoArriba(), tarjetaCierre(ir, render), lib ? heroLibre(lib, ir) : principal(ms, r), invita, tarjetaPendientes(), tarjetaSaldo(), charla.tarjetaComentarios(), tarjetaViaje(), ...listaVence()], [
    ...(lib ? [el("button", "card line", { onclick: () => ir("meses") }, el("span", "grow", el("b", null, `Gastado en ${mes(V.y, V.m)}`), el("span", null, txtQuien())), el("span", "num", fmt(r.total)), icono("chev"))] : []),
    seccion(V.filtro === "yo" ? "Mis últimos gastos" : "Últimos gastos", ultimos.length ? "Ver todos" : null, ultimos.length ? () => { vistaGastos = "lista"; ir("gastos"); } : null),
    el("div", "list", ...(ultimos.length ? ultimos.map(g => fila(g)) : [el("p", "empty", `No hay gastos en ${mes(V.y, V.m)}. Tocá + para cargar el primero.`)])),
    ...rapidos()]);
}

const RITMO = { rapido: ["cerca", "Vas rápido"], justo: ["bien", "Vas al ritmo"], holgado: ["bien", "Vas holgado"] };
// Day-to-day spending against the share of the month gone, then hormiga, income and what is left.
function comoViene(ms, r) {
  const q = quien(), lim = q === "todos" ? {} : limitesDe(S.presupuestos, q), ref = referenciaRitmo(gastosVista(), fijosVista(), V.y, V.m, lim.total), gastado = gastoVariable(ms), rt = ritmoMes(gastado, ref, V.y, V.m, ahora());
  const ing = ingresosDe().reduce((s, x) => s + x.monto, 0), out = [];
  if (rt) {
    const [c, t] = RITMO[rt.estado];
    out.push(el("div", "fila", el("div", "grow", "Ritmo del mes", el("div", "medida", el("div", `track ${c}`, el("b", null, { style: { width: `${Math.min(100, rt.uso * 100)}%` } }), el("span", "hoy", { style: { left: `${rt.tiempo * 100}%` } })),
      el("div", "sub", el("span", `estado ${c}`, t), `Día ${rt.dia} de ${rt.dias}: ${pesos(gastado)} de ${pesos(ref)} en el día a día${lim.total ? "" : ", contra el promedio"}`)))));
  }
  if (r.hormiga) out.push(el("div", "fila", el("div", "grow", "Gastos hormiga", el("span", null, `${Math.round(r.hormiga / r.total * 100)} % del total · a este ritmo, ${pesos(r.proyeccionAnual)} al año`), medida(estadoPresupuesto(r.hormiga, lim.hormiga))), el("span", "num", fmt(r.hormiga))));
  if (q !== "ab") {
    out.push(el("button", "fila", { onclick: () => { vistaGastos = "ingresos"; ir("gastos"); } }, el("span", "grow", "Ingresos", el("span", null, ing ? "Lo que entró este mes" : "Cargalos para saber cuánto queda")), ing ? el("span", "num", fmt(ing)) : null, icono("chev")));
    if (ing) out.push(el("div", "fila", el("span", "grow", ing >= r.total ? "Queda" : "Gastado de más"), el("span", "num", fmt(Math.abs(Math.round((ing - r.total) * 100) / 100)))));
  }
  return out.length ? [seccion("Cómo viene el mes", "Límites", () => { if (q !== "todos") aj.elegirPresupuesto(q); ir("presupuestos"); }), el("div", "list", ...out)] : [];
}

function avisoArriba() {
  const dias = aj.diasSinCopia(), banner = (txt, btn, fn, cerrarFn) => el("div", "card banner", el("p", null, txt), el("div", "chips", el("button", "btn", { onclick: fn }, btn), cerrarFn && el("button", "btn soft", { onclick: cerrarFn }, "Ahora no")));
  // One notice at a time. The backup one goes first: an app installed on iPhone starts with no data.
  const atraso = copia.atrasada();
  if (atraso) return banner(`Hace ${atraso} días que no se puede hacer la copia automática. ${copia.estado().error ?? ""}`, "Ver qué pasa", respaldo.hojaCopia);
  if (!copia.activa() && S.gastos.length && (dias == null || dias >= 14)) return banner(dias == null ? "Todavía no guardaste una copia de tus datos." : `Hace ${dias} días que no guardás una copia.`, "Guardar copia", aj.exportar);
  return instalarOculto() ? null : banner("Instalá la app en tu pantalla de inicio.", "Instalar", instalar, () => { guardarPref("gastos.instalarCerrado", "1"); render(); });
}

/* ---------- Gastos ---------- */
function ingresosDe() {
  const k = `${V.y}-${String(V.m + 1).padStart(2, "0")}`, q = quien();
  return S.ingresos.filter(x => x.fecha.startsWith(k) && (q === "todos" || x.de === q)).sort(orden);
}
const COLOR = { todos: "var(--yo)", yo: "var(--yo)", pareja: "var(--pa)", ab: "var(--co)" };
function barras(filas, txt, alTocar, color = COLOR.ab) {
  const max = Math.max(1, ...filas.map(([, v]) => v));
  return el("div", "list", { style: { "--c": color } }, ...(filas.length ? filas.map(([id, v]) => el(alTocar ? "button" : "div", "cat", alTocar && { onclick: () => alTocar(id) }, el("div", null, txt(id), el("span", "num", fmt(Math.round(v * 100) / 100))), el("div", "track", el("b", null, { style: { width: `${Math.max(2, v / max * 100)}%` } })))) : [el("p", "empty", "Sin gastos todavía.")]));
}

// One tap to narrow the list: each chip opens its options, and shows the choice with a way out.
function chipFiltro(clave, txt, opcionesDe, nombreDe) {
  const v = filtros[clave];
  if (v) return el("button", "chip on", { onclick: () => { filtros[clave] = null; render(); }, "aria-label": `${nombreDe(v)}. Quitar este filtro` }, nombreDe(v), icono("x"));
  return el("button", "chip", { onclick: () => hoja(txt, () => { const ops = opcionesDe(); return [el("div", "list", ...(ops.length ? ops.map(([id, n, total]) => el("button", "fila", { onclick: () => { filtros[clave] = id; cerrar($("hoja")); render(); } }, clave === "cat" ? ic(id) : null, el("span", "grow", n), el("span", "num", fmt(Math.round(total * 100) / 100)))) : [el("p", "empty", "Sin gastos este mes.")]))]; }) }, txt, icono("abajo"));
}
const pasaFiltro = g => (!filtros.medio || g.medio === filtros.medio) && (!filtros.cat || g.cat === filtros.cat);
function paginaGastos() {
  const q = $("buscar").value.trim();
  if (q) return resultados(q);
  if (vistaGastos === "ingresos") return [enGastos(), el("div", "chips one-row vistas", botonMes(), botonQuien(render, "chip")), ...ingresos()];
  const todos = movs(), r0 = resumen(todos, V.y, V.m, ahora()), ms = todos.filter(pasaFiltro), filtrado = filtros.medio || filtros.cat, porDiaDe = {};
  for (const g of ms) (porDiaDe[g.fecha] ||= []).push(g);
  const dias = Object.entries(porDiaDe).sort((a, b) => b[0].localeCompare(a[0])), chips = el("div", "chips one-row vistas", botonMes(), botonQuien(render, "chip"), chipFiltro("medio", "Medio", () => r0.porMedio.map(([id, v]) => [id, MEDIO[id] ?? id, v]), id => MEDIO[id] ?? id), chipFiltro("cat", "Categoría", () => r0.porCat.map(([id, v]) => [id, etiquetaCat(id), v]), etiquetaCat));
  const lista = [enGastos(), chips, el("div", "total-l", el("span", "sub", ms.length === 1 ? "1 gasto" : `${ms.length} gastos`), el("b", "num", fmt(Math.round(ms.reduce((s, g) => s + g.monto, 0) * 100) / 100))), filtrado ? null : tarjetaPendientes(), ...(dias.length ? dias.map(([f, gs]) => el("section", "dia", el("div", "dia-h", el("span", null, ["Hoy", "Ayer"].includes(fechaCorta(f)) ? fechaCorta(f) : fechaLarga(f)), gs.length > 1 ? el("span", "num", fmt(gs.reduce((s, g) => s + g.monto, 0))) : null), el("div", "list", ...gs.sort((a, b) => b.ts - a.ts).map(g => fila(g, { fecha: false })))))
    : [el("p", "empty", filtrado ? "Ningún gasto de este mes coincide con el filtro." : `No hay gastos en ${mes(V.y, V.m)}. Tocá + para cargar el primero.`)])];
  return pc.matches ? cols(lista, [seccion("Calendario"), calendario(ms), seccion("Por categoría", fmt(ms.reduce((s, g) => s + g.monto, 0))), barras(resumen(ms, V.y, V.m, ahora()).porCat, etiquetaCat, id => hojaCategoria(id), COLOR[V.filtro])]) : lista; // there is room to see both at once
}
function resultados(q) {
  const res = buscar(gastosVista(), q);
  if (!res.length) return [el("p", "empty", `No hay gastos que coincidan con “${q}”.`)];
  const porMes = {}, suma = l => fmt(l.reduce((s, g) => s + montoVista(g), 0));
  for (const g of res) (porMes[g.fecha.slice(0, 7)] ||= []).push(g);
  return [seccion(res.length === 1 ? "1 gasto" : `${res.length} gastos`, suma(res)), ...Object.entries(porMes).map(([k, gs]) => el("section", "dia", el("div", "dia-h", el("span", null, mesAnio(+k.slice(0, 4), k.slice(5) - 1)), el("span", "num", suma(gs))), el("div", "list", ...gs.map(g => fila(g)))))];
}
let espera = 0;
$("buscar").addEventListener("input", () => { clearTimeout(espera); espera = setTimeout(render, 120); });

function ingresos() {
  const lista = ingresosDe(), q = quien(), prev = new Date(V.y, V.m - 1, 1);
  if (q === "ab") return [seccion("Ingresos"), el("div", "list", el("p", "empty", "Los ingresos son de cada uno: elegí otro filtro."))];
  // copied person by person, so each copy keeps whose it was
  const copia = lista.length ? [] : ["a", "b"].filter(p => q === "todos" || q === p).flatMap(p => repetirIngresos(S.ingresos.filter(x => x.de === p), V.y, V.m).map(x => ({ ...x, de: p })));
  return [seccion("Ingresos", lista.length ? fmt(lista.reduce((s, x) => s + x.monto, 0)) : null),
    el("div", "list", ...(lista.length ? lista.map(x => filaIngreso(x)) : [el("p", "empty", `Sin ingresos en ${mes(V.y, V.m)}.`)])),
    copia.length ? el("button", "btn soft ancho", { style: { marginBottom: "10px" }, onclick: () => { const d = guardar({ ingresos: [...S.ingresos, ...copia] }); if (d) say(copia.length === 1 ? "Copiaste 1 ingreso." : `Copiaste ${copia.length} ingresos.`, "", [["Deshacer", d]]); } }, `Repetir los de ${mes(prev.getFullYear(), prev.getMonth())} (${fmt(copia.reduce((s, x) => s + x.monto, 0))})`) : null,
    el("button", "btn soft ancho", { onclick: cargar.nuevoIngreso }, "Agregar un ingreso")];
}

// Month grid starting on Monday; the shade is the day's rank, the exact amount is one tap away.
function calendario(ms) {
  const info = el("p", "sub", { "aria-live": "polite", style: { marginTop: "12px" } }, "El color marca los días de más gasto. Tocá uno para ver cuánto."), k = `${V.y}-${String(V.m + 1).padStart(2, "0")}`, abajo = el("div");
  const dias = gastoPorDia(ms, V.y, V.m).map(d => {
    const f = `${k}-${String(d.dia).padStart(2, "0")}`, gs = ms.filter(g => g.fecha === f);
    return el("button", `n${d.nivel} ${f === hoyIso() ? "hoy" : f > hoyIso() ? "fut" : ""}`, { "aria-label": `${fechaLarga(f)}: ${d.total ? fmt(d.total) : "sin gastos"}`, onclick: () => {
      info.textContent = `${fechaLarga(f)}: ${gs.length ? `${fmt(d.total)} en ${gs.length === 1 ? "1 gasto" : `${gs.length} gastos`}` : "sin gastos"}`;
      abajo.replaceChildren(...(gs.length ? [el("div", "list", ...gs.map(g => fila(g, { fecha: false })))] : []));
    } }, String(d.dia));
  });
  return el("div", null, el("div", null, el("div", "cal-sem", { "aria-hidden": "true" }, ..."LMMJVSD".split("").map(d => el("span", null, d))), el("div", "cal", ...Array.from({ length: (new Date(V.y, V.m, 1).getDay() + 6) % 7 }, () => el("span")), ...dias), info), abajo);
}

function hojaCategoria(id, q = quien()) {
  hoja(etiquetaCat(id), () => {
    const base = gastosVista(q).filter(g => g.cat === id), ms = movimientosDelMes(base, V.y, V.m).sort(orden), total = ms.reduce((s, g) => s + g.monto, 0), serie = serieMensual(base, V.y, V.m, 6);
    const desde = serie.findIndex(s => s.total > 0), con = desde < 0 ? [] : serie.slice(desde), prom = con.length ? con.reduce((a, s) => a + s.total, 0) / con.length : 0, lim = q === "todos" ? null : limitesDe(S.presupuestos, q).cat[id], max = Math.max(...serie.map(s => s.total), lim || 0) || 1;
    return [el("div", "card ajusta", el("div", "lbl", mesAnio(V.y, V.m)), grande(total, "s"), el("div", "sub", (ms.length === 1 ? "1 gasto" : `${ms.length} gastos`) + (con.length > 1 ? ` · promedio ${pesos(prom)} por mes` : "")), medida(estadoPresupuesto(total, lim))),
      el("div", "card", { role: "img", "aria-label": `Últimos 6 meses: ${serie.map(s => `${mesAnio(s.y, s.m)} ${fmt(s.total)}`).join(", ")}${lim ? `. Límite ${fmt(lim)}` : ""}` }, el("div", "mini", ...serie.map(s => el("b", null, { style: { height: `${s.total ? Math.max(3, s.total / max * 100) : 0}%` } })), lim && el("i", null, { style: { bottom: `${lim / max * 100}%` } })), el("div", "mini-l", ...serie.map(s => el("span", null, mesCorto(s.y, s.m))))),
      el("div", "list", ...(ms.length ? ms.map(g => fila(g)) : [el("p", "empty", "Sin gastos este mes.")]))];
  });
}

/* ---------- Para revisar ---------- */
const deTxt = de => de === "ab" ? "Compartido" : de === yo() ? "Mío" : deParejaTxt();
const TIPOS = { rechazado: "Parece una compra rechazada.", devolucion: "Parece una devolución, no un gasto.", desconocido: "No estoy seguro de que sea un gasto." };
const deDonde = p => [fechaCorta(p.fecha ?? hoyIso()) + (p.hora ? ` ${p.hora.replace(/^0/, "")}` : ""), p.origen || { resumen: "Resumen", pegado: "Pegado" }[p.via] || "Aviso", p.cuotas && `cuota ${p.cuotas.nro}/${p.cuotas.total}`].filter(Boolean).join(" · ");

// Notices that just arrived: read, checked against the rules and saved. What the rules cover never asks.
// What is needed to tell an income from the partner's payment or the person's own money.
function sobreCobros(p) {
  const otro = p === "a" ? "b" : "a", h = hogar(), neto = saldoHoy().neto;
  return { mio: h.nombres[p], suyo: h.nombres[otro], alias: persona(otro).alias, deuda: p === "a" ? neto : -neto, reglas: S.reglas };
}
const cuantos = (n, uno, varios) => n === 1 ? `1 ${uno}` : `${n} ${varios}`;
function recibir(lista, { callado = false } = {}) {
  if (!lista.length) return;
  const leidos = [];
  for (const p of lista) leidos.push(p.leido ? p : leerPendiente(p, S.gastos, [...S.pendientes, ...leidos], S));
  const antes = S.gastos, r = repartir(leidos, { gastos: S.gastos, reglas: S.reglas, division: divisionPara, cotizacion: cotizacion("tarjeta"), esHormiga: c => !!CAT[c]?.h, cobros: { solos: cobros.solos(), privado: cobros.privados() ? yo() : null, de: sobreCobros } });
  const ids = new Set(r.pendientes.map(p => p.id)), nuevos = r.gastos.filter(g => !antes.some(x => x.id === g.id)).map(conTarjeta), entro = r.ingresos.filter(x => !S.ingresos.some(i => i.id === x.id)).map(conCuenta);
  const privados = new Set(entro.filter(x => x.privado).map(x => x.id)); // their notice goes too, see sinAviso
  if (!guardar({ pendientes: [...S.pendientes.filter(p => !ids.has(p.id)), ...r.pendientes.filter(p => !privados.has(`p:${p.id}`))], ...(nuevos.length ? { gastos: [...antes, ...nuevos] } : {}), ...(entro.length ? { ingresos: [...S.ingresos, ...entro] } : {}) })) return;
  // Undoing sends them to Para revisar: deleting the notice as well would lose it, and leaving it unread would note it again.
  const solos = new Set([...nuevos, ...entro].map(x => x.id)), sin = l => l.filter(x => !solos.has(x.id));
  const deshacer = () => {
    const vuelven = r.pendientes.filter(p => solos.has(`p:${p.id}`)).map(({ solo, ...p }) => ({ ...p, estado: "pendiente" })), suyos = new Set(vuelven.map(p => p.id));
    if (guardar({ gastos: sin(S.gastos), ingresos: sin(S.ingresos), pendientes: [...S.pendientes.filter(p => !suyos.has(p.id)), ...vuelven] })) say("Deshecho. Quedó en Para revisar.");
  };
  if (r.pendientes.some(p => p.moneda === "USD" && p.estado === "pendiente")) cargar.cargarDolares(true).then(render);
  const faltan = r.pendientes.filter(p => p.estado === "pendiente").length;
  const resto = faltan ? ` ${faltan} para revisar.` : "", quien1 = entro[0]?.concepto;
  if (entro.length === 1 && !nuevos.length) say(`Cobro anotado solo: ${fmt(entro[0].monto)}${quien1 === "Ingreso" ? "" : quien1 === "Sueldo" ? ", sueldo" : ` de ${quien1}`}.${entro[0].privado ? " Solo lo ves vos." : ""}${resto}`, "", [["Deshacer", deshacer]]);
  else if (entro.length) say(`Se anotaron solos ${nuevos.length ? `${cuantos(nuevos.length, "gasto", "gastos")} y ` : ""}${cuantos(entro.length, "cobro", "cobros")}.${resto}`, "", [["Deshacer", deshacer]]);
  else if (nuevos.length === 1) decir(`${nuevos[0].nota} se anotó solo: ${fmt(nuevos[0].monto)}, ${deTxt(nuevos[0].de)}.`, antes, nuevos[0], [["Deshacer", deshacer]]);
  else if (nuevos.length) say(`${nuevos.length} gastos se anotaron solos.${resto}`, "", [["Deshacer", deshacer]]);
  else if (!callado && !faltan) { const p = r.pendientes.find(x => x.estado === "descartado"); if (p) say(`No se anotó: elegiste no anotar los cobros de ${p.comercio}.`, "info"); }
  if (faltan && !callado) ir("revisar");
}

// Saves an answered notice, and learns: three equal answers in a row for a merchant become its rule.
function resolver(p, g) {
  const antes = S.gastos, gastos = [...antes.filter(x => x.id !== g.id), g], cambios = { gastos, pendientes: S.pendientes.map(x => x.id === p.id ? { ...x, estado: "anotado" } : x) };
  Object.assign(cambios, sinAviso(g));
  // A rule is seen by both, so a private expense teaches nothing. The split is kept only when it is not the usual one.
  const propia = !g.porIngresos && g.parte !== divisionPara(g.fecha).parte ? g.parte : undefined;
  const regla = p.comercio && !g.privado && !reglaPara(S.reglas, p) ? nuevaRegla(p.comercio, p.pago, g.de, propia) : null, c = regla?.clave ? costumbre(gastos, p.comercio, p.pago) : null;
  const aprende = c?.de === g.de && c.veces >= VECES_PARA_REGLA;
  if (aprende) cambios.reglas = [...S.reglas, regla];
  const deshacer = guardar(cambios);
  if (!deshacer) return false;
  const acciones = [["Deshacer", deshacer]];
  if (regla?.clave && !aprende) acciones.unshift(["Siempre", () => { const d = guardar({ reglas: [...S.reglas.filter(r => r.id !== regla.id), regla] }); if (d) say(`Desde ahora, ${p.comercio} va siempre a ${deTxt(g.de)}.`, "", [["Deshacer", d]]); }]);
  decir(aprende ? `Listo. Desde ahora, ${p.comercio} va siempre a ${deTxt(g.de)}.` : `${p.comercio || "Gasto"}: ${deTxt(g.de)}.`, antes, g, acciones);
  return true;
}
function tocar(p, de, tarjeta) {
  const cat = categoriaDe(S.gastos, p.comercio), g = gastoDePendiente(p, { de, ...divisionPara(p.fecha), cat, hormiga: !!CAT[cat]?.h, cotizacion: cotizacion("tarjeta") });
  if (!g) { cargar.completarAviso(p); return; }
  salir(tarjeta, () => resolver(p, conTarjeta(g)));
}
function salir(tarjeta, fn) {
  if (tarjeta.classList.contains("sale")) return; // a double tap must not answer twice
  tarjeta.classList.add("sale");
  setTimeout(fn, calm.matches ? 0 : 190);
}
// A notice that was not a purchase (a security code, for example) does not keep its text once discarded.
const descartar = p => { const d = guardar({ pendientes: S.pendientes.map(x => x.id === p.id ? { ...x, estado: "descartado", ...(x.tipo === "desconocido" ? { texto: "" } : {}) } : x) }); if (d) say("Descartado.", "", [["Deshacer", d]]); };
const respondido = p => S.pendientes.map(x => x.id === p.id ? { ...x, estado: "anotado" } : x);
function anotarIngreso(p) {
  const x = conCuenta(ingresoDePendiente(p, { privado: cobros.privados() && p.pago === yo() }));
  const d = guardar({ ingresos: [...S.ingresos.filter(i => i.id !== x.id), x], pendientes: respondido(p), ...sinAviso(x) });
  if (d) say(`Ingreso guardado: ${fmt(p.monto)}.${x.privado ? " Solo lo ves vos." : ""}`, "", [["Deshacer", d]]);
}
function anotarPago(p) {
  const id = `p:${p.id}`, d = guardar({ pagos: [...S.pagos.filter(x => x.id !== id), { id, ts: Date.now(), de: p.pago === "a" ? "b" : "a", monto: p.monto, fecha: p.fecha }], pendientes: respondido(p) });
  if (d) { const n = saldoHoy().neto; say(`Pago registrado: ${fmt(p.monto)}. ${aFavor(n) ? `${fraseSaldo(n)} ${fmt(Math.abs(aFavor(n)))}.` : "Quedan a mano."}`, "", [["Deshacer", d]]); }
}
function ignorarRemitente(p) {
  const r = reglaIgnorar(p.comercio, p.pago), d = guardar({ reglas: [...S.reglas.filter(x => x.id !== r.id), r], pendientes: S.pendientes.map(x => x.id === p.id ? { ...x, estado: "descartado" } : x) });
  if (d) say(`Listo: los cobros de ${p.comercio} no se anotan más. Se cambia en Reglas.`, "", [["Deshacer", d]]);
}

// Money that came in and has to be looked at. Mine, Shared and the partner's make no sense here: it belongs to whoever received it.
function tarjetaCobro(p) {
  const info = sobreCobros(p.pago), motivo = motivoCobro(p, info), t = el("div", "card det"), listo = fn => () => salir(t, () => fn(p)), mio = p.pago === yo(), monto = !p.monto ? "" : p.moneda === "USD" ? usd(p.monto) : fmt(p.monto);
  const b = (txt, fn, k = "n") => el("button", `a-${k}`, { onclick: fn }, txt), leible = p.monto > 0 && p.moneda !== "USD", ingreso = b(leible ? "Es un ingreso" : "Completar", leible ? listo(anotarIngreso) : () => cargar.completarIngreso(p), motivo === "pareja" ? "n" : "co");
  const quien = p.comercio || "alguien", deuda = Math.max(0, info.deuda), queda = Math.round((deuda - p.monto) * 100) / 100, x = el("button", "x", { "aria-label": `Descartar el cobro de ${quien}`, onclick: listo(descartar) }, icono("x"));
  const porque = {
    pareja: !mio ? `¿Es un pago entre ustedes? ${deuda ? `La deuda es de ${fmt(deuda)}.` : ""}` : deuda ? `¿Es ${tuPareja()} pagando lo que te debe? Son ${fmt(deuda)}${queda > 0 ? `, quedarían ${fmt(queda)}` : queda < 0 ? `, serían ${fmt(-queda)} de más` : ": quedarían a mano"}.` : `¿Es un pago de ${tuPareja()}? Hoy no te debe nada: quedaría a su favor.`,
    propia: "Parece plata tuya que cambió de cuenta, no un ingreso.", prestamo: "Parece un préstamo o un adelanto: entra, pero hay que devolverlo.", monto: "Parece un cobro, pero no pude leer el monto.", dolares: "Está en dólares. Los ingresos se anotan en pesos.",
    dudoso: "Parece plata que entró, pero no estoy seguro.", repetido: "", ignorar: "" }[motivo] ?? "Plata que entró. No se anotó sola porque lo apagaste en Fuentes.";
  t.append(...[el("button", "line", { onclick: () => cargar.completarIngreso(p), "aria-label": `Cobro${p.comercio ? ` de ${p.comercio}` : ""}, ${monto || "sin monto"}. Ver y corregir` }, ic("ingreso", "in"), el("span", "grow", el("b", null, p.comercio || "Cobro"), el("span", null, deDonde(p))), monto && el("span", "monto num", `+ ${monto}`)),
    el("div", "original", p.texto),
    el("div", "acts", ...(motivo === "pareja" && leible ? [b("Es para saldar", listo(anotarPago), "co"), ingreso, x] : motivo === "propia" ? [ingreso, b("Descartar", listo(descartar))] : [ingreso, b("Es un gasto", () => cargar.completarAviso(p)), x])),
    porque ? el("p", "hint ojo", icono("ojo", "zap"), porque) : null,
    p.posible ? el("p", "hint ojo", icono("ojo", "zap"), `Puede estar repetido: ya hay ${S.pagos.some(g => g.id === p.posible.id) ? "un pago entre ustedes" : "un cobro"} por el mismo monto, ${fechaCorta(p.posible.fecha ?? p.fecha).toLowerCase()}.`) : null,
    p.comercio && p.comercio !== "Sueldo" && motivo !== "pareja" ? el("button", "link olvidar", { onclick: listo(ignorarRemitente) }, `No anotar más los de ${p.comercio}`) : null].filter(Boolean));
  return t;
}
// The last things noted without asking, so a wrong one does not go unnoticed.
function anotadosSolos() {
  const ids = new Set(S.pendientes.filter(p => p.solo && p.estado === "anotado").map(p => `p:${p.id}`));
  return [...S.ingresos.filter(x => x.auto && (x.de === yo() || !nube.conectada())).map(x => [x.ts, () => filaIngreso(x, { quitar: true })]), ...S.gastos.filter(g => ids.has(g.id)).map(g => [g.ts, () => fila(g)])].sort((a, b) => b[0] - a[0]).slice(0, 6).map(([, f]) => f());
}

function tarjetaAviso(p) {
  if (p.tipo === "ingreso") return tarjetaCobro(p);
  const claro = p.monto > 0 && !!p.comercio, compra = claro && p.tipo === "consumo", c = compra ? costumbre(S.gastos, p.comercio, p.pago) : null, sug = compra ? reglaPara(S.reglas, p)?.de ?? c?.de : null;
  const dolar = p.moneda === "USD" && p.monto > 0, cot = cotizacion("tarjeta"), monto = dolar ? usd(p.monto) : p.monto ? fmt(p.monto) : "", t = el("div", "card det"), completar = () => cargar.completarAviso(p);
  const x = el("button", "x", { "aria-label": `Descartar ${p.comercio || "el aviso"}`, onclick: () => salir(t, () => descartar(p)) }, icono("x"));
  const b = (de, k) => el("button", `a-${k} ${sug === de ? "pick" : ""}`, { onclick: () => tocar(p, de, t) }, deTxt(de));
  t.append(...[
    el("button", "line", { onclick: completar, "aria-label": `${p.comercio || "Aviso sin comercio"}, ${monto || "sin monto"}. Ver y corregir` }, claro ? ic(categoriaDe(S.gastos, p.comercio)) : el("span", "ic", icono("nota")),
      el("span", "grow", el("b", null, p.comercio || (p.monto ? "¿En qué fue?" : "Aviso para completar")), el("span", null, deDonde(p) + (dolar && cot ? ` · ≈ ${pesos(p.monto * cot)} a dólar tarjeta` : ""))), monto && el("span", "monto num", monto)),
    compra ? null : el("div", "original", p.texto),
    el("div", "acts", ...(compra ? [b(yo(), "yo"), b("ab", "co"), b(pareja(), "pa")]
      : [el("button", "a-yo", { onclick: completar }, "Completar")]), x),
    TIPOS[p.tipo] ? el("p", "hint ojo", icono("ojo", "zap"), TIPOS[p.tipo]) : null,
    p.posible ? el("p", "hint ojo", icono("ojo", "zap"), `Puede estar repetido: ya hay uno por el mismo monto${p.posible.comercio ? ` en ${p.posible.comercio}` : ""}, ${fechaCorta(p.posible.fecha ?? p.fecha).toLowerCase()}.`)
      : c ? el("p", "hint", icono("zap", "zap"), `La última vez en ${p.comercio} fue ${c.de === "ab" ? "compartido" : c.de === yo() ? "tuyo" : `de ${tuPareja()}`}`) : null].filter(Boolean));
  return t;
}
function paginaRevisar() {
  const ps = pendientesMios(), solos = anotadosSolos(), rs = aj.reglasVisibles().filter(r => r.tipo !== "ingreso"), chip = (txt, fn) => el("button", "chip", { onclick: fn }, icono("mas"), txt), grupos = {};
  for (const r of rs) (grupos[r.de] ||= []).push(r.nombre);
  return cols([el("div", "src", chip("Pegar un aviso", () => aj.hojaPegar()), chip("Importar un resumen", () => aj.hojaResumen())),
    ...(ps.length ? ps.map(tarjetaAviso) : [el("div", "card", el("p", "empty", "Nada para revisar. Los avisos que lleguen van a aparecer acá, y con un toque decís de quién es cada gasto. Los cobros claros se anotan solos."))]), ...(solos.length ? [seccion("Se anotaron solos"), el("div", "list", ...solos)] : [])], [
    seccion("Ya no te pregunta", rs.length ? "Editar reglas" : "Agregar regla", aj.hojaReglas),
    el("div", "list", ...(rs.length ? Object.entries(grupos).map(([de, ns]) => el("div", "fila", el("span", "grow", `${ns.join(", ")} → siempre`), etiqueta(de))) : [el("p", "empty", "Cuando un comercio va siempre al mismo lado, la app lo aprende y lo anota sola.")]))]);
}

/* ---------- Compartido ---------- */
function paginaCompartido() {
  const s = saldoHoy(), v = aFavor(s.neto), c = resumenCompartido(S.gastos, V.y, V.m), r = resumen(c.movs, V.y, V.m, ahora()), act = esMesActual(), h = hogar(), base = miParte(h.division), puso = [yo(), pareja()].map(p => c.pago[p]), todo = puso[0] + puso[1];
  // Only when there is more to it than this month's shared expenses, which the bar above already explains.
  const cuenta = [["Compartido de este mes", s.compartido], ["Pagado por el otro", s.ajeno], ["Meses anteriores", s.anterior], ["Pagos de este mes", s.pagado]].filter(([, x]) => x), explicar = cuenta.some(([t]) => t !== "Compartido de este mes"), pagos = [...S.pagos].sort(orden), lista = [...c.movs].sort(orden);
  return cols([el("section", "ajusta", el("div", "sub titulo-g", v ? fraseSaldo(s.neto) + (act ? "" : ", a hoy") : "Entre ustedes"), v ? grande(Math.abs(v), "", fmt) : el("h2", "fallo", { style: { margin: "4px 0 10px" } }, "Están a mano"),
    todo ? el("div", "pusieron", el("span", null, av(yo()), "Pusiste ", el("b", "num", pesos(puso[0]))), el("span", null, "Puso ", el("b", "num", pesos(puso[1])), av(pareja()))) : null,
    todo ? el("div", "bar", { "aria-hidden": "true" }, ...[["yo", puso[0]], ["pa", puso[1]]].filter(([, x]) => x).map(([k, x]) => el("b", null, { style: { background: `var(--${k})`, width: `${x / todo * 100}%` } }))) : null,
    el("p", "sub", c.total ? (c.toca.a === c.toca.b ? `A cada uno le tocan ${fmt(c.toca.a)} de ${fmt(c.total)}` : `Te tocan ${fmt(c.toca[yo()])} de ${fmt(c.total)}`) + (act ? "." : ` en ${mes(V.y, V.m)}.`) : `Sin gastos compartidos en ${mes(V.y, V.m)}.`),
    el("div", "actions", { style: { margin: "16px 0 6px" } }, v ? el("button", "btn ancho", { onclick: saldar }, "Saldar") : null, el("button", "btn soft ancho", { onclick: aj.hojaPersonas, "aria-label": "Cambiar cómo se divide" }, h.porIngresos ? "Según ingresos" : base === 50 ? "Mitad y mitad" : `División ${base} / ${100 - base}`))),
  ...tarjetaMetas(ir), ...seccionCompras()], [
  ...(explicar ? [seccion("De dónde sale la cuenta"), el("div", "list", ...cuenta.map(([t, x]) => el("div", "fila", el("span", "grow", t, el("span", null, aFavor(x) > 0 ? "A tu favor" : `A favor de ${tuPareja()}`)), el("span", "num", `${aFavor(x) > 0 ? "+" : "−"} ${fmt(Math.abs(x))}`))))] : []),
  seccion("En qué se fue", "Límites", () => { aj.elegirPresupuesto("ab"); ir("presupuestos"); }),
  barras(r.porCat, etiquetaCat, id => hojaCategoria(id, "ab"), "var(--yo)"),
  ...(lista.length ? [seccion("Gastos compartidos", fmt(c.total)), masDe(lista, 8, g => fila(g, { detalle: true }), "compartidos")] : []),
  ...(pagos.length ? [seccion("Cómo fueron saldando"), masDe(pagos, 5, p => el("button", "fila", { onclick: () => hojaPago(p) }, av(p.de), el("span", "grow", quienLePago(p), el("span", null, fechaCorta(p.fecha))), el("span", "num", fmt(p.monto)), icono("chev")), "pagos")] : []),
  nube.conSesion() ? el("p", "sub", { style: { textAlign: "center", margin: "14px" } }, aj.estadoNube()) : null]);
}
// A long list shows its first rows and a button for the rest; what was opened stays open.
const abiertas = new Set();
function masDe(lista, n, dibujar, clave) {
  const todo = abiertas.has(clave) || lista.length <= n + 1;
  return el("div", "list", ...(todo ? lista : lista.slice(0, n)).map(dibujar), todo ? null : el("button", "fila link", { onclick: () => { abiertas.add(clave); render(); } }, `Ver los ${lista.length}`));
}
const quienLePago = p => p.de === yo() ? `Le pagaste a ${tuPareja()}` : `Te pagó ${tuPareja()}`;
function hojaPago(p) {
  hoja("Pago", () => [el("div", "card ajusta", el("div", "lbl", `${quienLePago(p)} · ${fechaCorta(p.fecha)}`), grande(p.monto, "s", fmt), el("div", "sub", `De ${p.de === yo() ? "vos" : nombrePareja()} a ${p.de === yo() ? nombrePareja() : "vos"}. Si lo borrás, esa plata vuelve a figurar como deuda.`)), el("button", "btn soft ancho peligro", { onclick: () => { cerrar($("hoja")); borrarDe("pagos", p.id, x => `Borraste el pago de ${fmt(x.monto)}.`); } }, "Borrar el pago")]);
}
function saldar() {
  const p = pagoParaSaldar(saldoHoy().neto);
  if (!p) { say("Ya están a mano."); return; }
  hoja("Saldar cuentas", () => {
    const i = el("input", "inp", { inputMode: "decimal", value: inputFmt(p.monto), autocomplete: "off" }), res = el("p", "res", { "aria-live": "polite" }), err = el("p", "error", { role: "alert" }), enviar = el("button", "go", { type: "submit" }, "Registrar el pago");
    const pintar = () => { const m = parseMonto(i.value), queda = Math.round((p.monto - m) * 100) / 100; res.hidden = isNaN(m); res.textContent = queda === 0 ? "Quedan a mano." : queda > 0 ? `Van a quedar ${fmt(queda)} por saldar.` : `Son ${fmt(-queda)} más que la deuda: quedan a favor de quien paga.`; };
    i.oninput = pintar; pintar();
    // Who pays needs the other one's alias at hand. There is no documented link that opens Mercado Pago with it filled in, so it is copied.
    const debo = p.de === yo(), alias = persona(debo ? pareja() : yo()).alias;
    const datos = debo ? el("div", "list", alias ? aj.copiarFila(`Alias de ${tuPareja()}`, alias) : el("p", "empty", nube.conectada() ? `${cap(tuPareja())} todavía no cargó su alias. Se agrega en Ajustes, tocando los nombres.` : `Podés guardar el alias de ${tuPareja()} en Ajustes, tocando los nombres.`), aj.copiarFila("Monto", inputFmt(p.monto)))
      : el("p", "sub", alias ? `Tu alias es ${alias}. ${nube.conectada() ? `${cap(tuPareja())} lo ve en su teléfono con un botón para copiarlo.` : "Pasáselo para que te transfiera."}` : `Si guardás tu alias en Ajustes, ${tuPareja()} lo va a tener a mano para pasarte la plata.`);
    return [datos, el("form", null, { noValidate: true, onsubmit: e => {
      e.preventDefault();
      const monto = parseMonto(i.value);
      if (isNaN(monto)) { err.textContent = "Escribí un monto mayor a cero."; i.focus(); return; }
      if ($("hoja").classList.contains("closing")) return;
      const d = guardar({ pagos: [...S.pagos, { id: crypto.randomUUID(), ts: Date.now(), de: p.de, monto, fecha: hoyIso() }] });
      if (!d) return;
      cerrar($("hoja"));
      say(saldoHoy().neto ? `Pago registrado: ${fmt(monto)}.` : "Cuentas saldadas. Están a mano.", "", [["Deshacer", d]]);
    } }, el("div", "line", el("span", "duo", av(p.de), av(p.de === "a" ? "b" : "a")), el("span", "grow", el("b", null, p.de === yo() ? `Le pagás a ${tuPareja()}` : `${cap(tuPareja())} te paga`), el("span", null, debo ? "Pasale la plata y después registrá el pago" : "Cuando te llegue, registrá el pago"))), el("label", "campo", "Monto", i), res, err, enviar)];
  });
}

/* ---------- Meses ---------- */
let rango = pref("gastos.rango") === "12" ? 12 : 6, ajuste = pref("gastos.ajuste") === "1";
let ipc = (() => { try { return leerIPC(leer("gastos.ipc", null)?.data); } catch { return null; } })();
const compacto = new Intl.NumberFormat("es-AR", { notation: "compact", maximumFractionDigits: 1 });

// Inflation data: kept on the phone, refreshed at most once a week; no user data is sent.
async function cargarIPC() {
  const cache = leer("gastos.ipc", null);
  if (ipc && cache && Date.now() - cache.ts < 7 * 864e5) return;
  try {
    const res = await fetch(IPC_URL);
    if (!res.ok) throw new Error(res.status);
    const data = (await res.json()).filter?.(x => x?.fecha >= "2015"); // older months are never charted
    ipc = leerIPC(data);
    guardarPref("gastos.ipc", JSON.stringify({ ts: Date.now(), data }));
  } catch {
    if (ipc) return; // stale data is better than none
    ajuste = false; guardarPref("gastos.ajuste", "0");
    say("No se pudieron bajar los datos de inflación. Probá de nuevo cuando tengas conexión.", "err");
  }
  if (ruta === "meses") render();
}

// Column with a 4px rounded data-end and a square base.
function columna(x, w, top, bottom, redonda) {
  const r = redonda ? Math.min(4, w / 2, bottom - top) : 0;
  return `M${x},${bottom}V${top + r}Q${x},${top} ${x + r},${top}H${x + w - r}Q${x + w},${top} ${x + w},${top + r}V${bottom}Z`;
}
let ocultarTip = () => {};
document.addEventListener("pointerdown", e => { if (!e.target.closest?.(".chart")) ocultarTip(); });
function grafico(serie, limite) {
  const box = el("div", "chart"), W = Math.max(260, anchoColumna()), H = 228, pad = { l: 44, r: 6, t: 26, b: 24 };
  const { max, ticks } = escalaY(Math.max(...serie.map(s => s.total), limite || 0)), ph = H - pad.t - pad.b, yOf = v => pad.t + ph - v / max * ph, banda = (W - pad.l - pad.r) / serie.length, bw = Math.min(24, banda * .62), base = yOf(0);
  const root = svg("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: "group", "aria-label": `Gastos de los últimos ${serie.length} meses` }), tip = el("div", "tip", { hidden: true, role: "status" });
  const texto = (x, y, t, c = "", ancla = "middle") => svg("text", { x, y, "text-anchor": ancla, class: c }, t);
  for (const t of ticks) root.append(svg("line", { x1: pad.l, x2: W - pad.r, y1: yOf(t), y2: yOf(t), class: "grid" }), texto(pad.l - 6, yOf(t) + 4, t ? compacto.format(t) : "0", "", "end"));
  if (limite) root.append(svg("line", { x1: pad.l, x2: W - pad.r, y1: yOf(limite), y2: yOf(limite), class: "limit" }));
  const cols = serie.map((s, i) => {
    const cx = pad.l + banda * i + banda / 2, x = cx - bw / 2, resto = Math.round((s.total - s.hormiga) * 100) / 100, g = svg("g", { class: "col" }), ultimo = i === serie.length - 1;
    if (s.hormiga > 0) g.append(svg("path", { d: columna(x, bw, yOf(s.hormiga), base, resto <= 0), class: "m-hormiga" }));
    if (resto > 0) { const abajo = s.hormiga > 0 ? yOf(s.hormiga) - 2 : base, top = yOf(s.total); if (abajo - top > .5) g.append(svg("path", { d: columna(x, bw, top, abajo, true), class: "m-resto" })); }
    if (!s.total) g.append(texto(cx, base - 6, "–")); // so an empty month does not read as a month at $0
    g.append(texto(cx, H - 7, mesCorto(s.y, s.m), ultimo ? "cur" : ""));
    if (ultimo && s.total) g.append(texto(cx, yOf(s.total) - 6, compacto.format(s.total), "val"));
    // The whole band is the hit target, much bigger than the column itself.
    const hit = svg("rect", { x: pad.l + banda * i, y: 0, width: banda, height: H, class: "hit", tabindex: "0", "aria-label": `${mesAnio(s.y, s.m)}: ${s.total ? `total ${fmt(s.total)}, hormiga ${fmt(s.hormiga)}` : "sin datos"}` });
    for (const ev of ["pointerenter", "pointerdown", "focus"]) hit.addEventListener(ev, () => mostrar(i));
    hit.addEventListener("blur", () => ocultarTip());
    g.append(hit); root.append(g);
    return { g, cx, top: yOf(s.total), s, resto };
  });
  function mostrar(i) {
    const c = cols[i];
    for (const o of cols) o.g.classList.toggle("dim", o !== c);
    const f = (k, t, v) => el("div", null, el("span", null, el("i", `key ${k}`, { style: { display: "inline-block", marginRight: "6px" } }), t), el("strong", "num", fmt(v)));
    tip.replaceChildren(el("span", "sub", mesAnio(c.s.y, c.s.m)), ...(c.s.total ? [el("b", "num", fmt(c.s.total)), f("k-hormiga", "Hormiga", c.s.hormiga), f("k-resto", "Resto", c.resto)] : [el("span", null, "Sin datos")]));
    tip.hidden = false;
    tip.style.left = `${Math.min(Math.max(c.cx - tip.offsetWidth / 2, 0), W - tip.offsetWidth)}px`;
    tip.style.top = `${Math.max(0, c.top - tip.offsetHeight - 10)}px`;
  }
  ocultarTip = () => { tip.hidden = true; for (const o of cols) o.g.classList.remove("dim"); };
  root.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") ocultarTip(); });
  box.append(root, tip);
  return box;
}

// Every category against the month before: up to today's day while the month is running, so it compares like with like.
function porCategoria(gs, r, prev) {
  const hasta = esMesActual() ? ahora().getDate() : 31, antes = {}, max = Math.max(1, ...r.porCat.map(([, v]) => v)), nom = mes(prev.getFullYear(), prev.getMonth());
  for (const g of movimientosDelMes(gs, prev.getFullYear(), prev.getMonth())) if (+g.fecha.slice(8) <= hasta) antes[g.cat] = (antes[g.cat] ?? 0) + g.monto;
  const mas = Object.entries(antes).filter(([id]) => !r.porCat.some(([c]) => c === id)).sort((a, b) => b[1] - a[1]);
  const delta = (v, a) => { if (!a) return ["nuevo", ""]; const p = Math.round((v - a) / a * 100); return p === 0 ? ["igual", ""] : Math.abs(p) > 199 ? [p > 0 ? `×${Math.round(v / a)}` : "", "sube"] : [`${p > 0 ? "+" : "−"}${Math.abs(p)} %`, p >= 15 ? "sube" : ""]; };
  const renglon = (id, v) => { const a = antes[id] ?? 0, [txt, c] = delta(v, a); return el("button", "cat", { onclick: () => hojaCategoria(id) }, el("div", "cab", ic(id).firstChild, el("span", "grow", etiquetaCat(id)), el("span", "num", fmt(Math.round(v * 100) / 100)), el("span", `delta-p ${c}`, { title: `${pesos(a)} en ${nom}` }, txt)), el("div", "track", el("b", c, { style: { width: `${v ? Math.max(2, v / max * 100) : 0}%` } }))); };
  return [seccion("Por categoría", null), el("p", "sub", `Contra ${nom}${esMesActual() ? " a esta altura" : ""}`), el("div", "list", { style: { "--c": "var(--yo)" } }, ...(r.porCat.length || mas.length ? [...r.porCat.map(([id, v]) => renglon(id, v)), ...mas.map(([id]) => renglon(id, 0))] : [el("p", "empty", "Sin gastos todavía.")]))];
}
function paginaMeses() {
  const gs = gastosVista(), q = quien(), con = ajuste && ipc, adj = (v, y, m) => con ? aPesosDe(v, y, m, ipc) : v, limite = q === "todos" ? null : limitesDe(S.presupuestos, q).total, ms = movs(), r = resumen(ms, V.y, V.m, ahora());
  const serie = serieMensual(gs, V.y, V.m, rango).map(s => ({ ...s, total: adj(s.total, s.y, s.m), hormiga: adj(s.hormiga, s.y, s.m) })), desde = serie.findIndex(s => s.total > 0), llenos = desde < 0 ? [] : serie.slice(desde), top = llenos.reduce((a, s) => !a || s.total > a.total ? s : a, null);
  const chips = el("div", "chips vistas", { role: "radiogroup", "aria-label": "Cuántos meses ver", style: { margin: "10px 0" } });
  opciones(chips, [[6, "6 meses"], [12, "12 meses"]], rango, n => { rango = n; guardarPref("gastos.rango", String(n)); render(); });
  const prev = new Date(V.y, V.m - 1, 1), act = esMesActual(), va = variacionMes(gs, V.y, V.m, ahora()), nomP = mes(prev.getFullYear(), prev.getMonth());
  const [uy, um] = ipc ? ipc.ultimo.split("-").map(Number) : [], sw = el("input", null, { type: "checkbox", role: "switch", checked: ajuste, onchange: () => { ajuste = sw.checked; guardarPref("gastos.ajuste", ajuste ? "1" : "0"); render(); if (ajuste) cargarIPC(); } });
  const th = (t, scope = "col") => el("th", null, { scope }, t), cuotas = cuotasPendientes(gs, ahora()), antes = acumulado(movimientosDelMes(gs, prev.getFullYear(), prev.getMonth()), prev.getFullYear(), prev.getMonth()), aca = acumulado(ms, V.y, V.m, act ? ahora().getDate() : 31);
  return cols([enGastos(), el("div", "chips one-row vistas", botonMes(), botonQuien(render, "chip")),
    el("section", "ajusta", el("div", "sub titulo-g", `Gastado en ${mes(V.y, V.m)}`), grande(r.total), va ? el("p", "frase", el("b", null, va.pct === 0 ? "Lo mismo" : `${Math.abs(va.pct)} % ${va.pct < 0 ? "menos" : "más"}`), el("span", "sub", { style: { fontSize: "15px" } }, ` que en ${nomP}${va.actual ? " a esta altura" : ""}`)) : el("p", "sub", "Sin gastos el mes anterior para comparar.")),
    r.total || antes.at(-1) ? lineaContra(aca, antes, [cap(mes(V.y, V.m)), cap(nomP)]) : null,
    ...porCategoria(gs, r, prev),
    ...(r.porMedio.length ? [seccion("Por medio de pago"), barras(r.porMedio, id => MEDIO[id] ?? id, null, "var(--yo)")] : [])], [
    ...comoViene(ms, r), ...seccionHallazgos(),
    el("button", "card line", { onclick: () => ir("resumen") }, el("span", "ic auto", icono("duo")), el("span", "grow", el("b", null, `${cap(mes(V.y, V.m))} de a dos`), el("span", null, "Cuánto, quién puso más y qué cambió")), icono("chev")),
    ...(pc.matches ? [] : [seccion("Día por día"), calendario(ms)]),
    seccion("Mes a mes"), chips,
    el("p", "sub", llenos.length ? `En promedio ${pesos(llenos.reduce((a, s) => a + s.total, 0) / llenos.length)} por mes. El más alto fue ${mesAnio(top.y, top.m).toLowerCase()}, con ${pesos(top.total)}.` : "Sin gastos en estos meses."),
    el("section", null, { style: { margin: "14px 0" } }, el("div", "legend", el("span", null, el("i", "key k-hormiga"), "Hormiga"), el("span", null, el("i", "key k-resto"), "Resto"), limite && el("span", null, el("i", "key k-limit"), `Límite ${fmt(limite)}`)), grafico(serie, limite),
      el("details", null, el("summary", null, "Ver como tabla"), el("div", "tabla", el("table", null, el("thead", null, el("tr", null, th("Mes"), th("Total"), th("Hormiga"))), el("tbody", null, ...[...serie].reverse().map(s => el("tr", null, th(mesAnio(s.y, s.m), "row"), el("td", "num", fmt(s.total)), el("td", "num", fmt(s.hormiga)))))))),
      el("label", "switch", "Ajustar por inflación", sw), ajuste ? el("p", "sub", ipc ? `En pesos de ${mesAnio(uy, um - 1).toLowerCase()}, el último mes que publicó el INDEC. Los siguientes van sin ajustar. Fuente: INDEC, vía ArgentinaDatos.` : "Bajando los datos de inflación…") : null),
    ...(cuotas.length ? [seccion("Cuotas que vienen", fmt(cuotas.reduce((s, c) => s + c.total, 0))), el("div", "list", ...tramosIguales(cuotas).slice(0, 8).map(({ de: c, a, n }) => el("button", "fila", { onclick: () => { vistaGastos = "lista"; V.y = c.y; V.m = c.m; ir("gastos"); } }, el("span", "grow", n > 1 ? `${cap(mes(c.y, c.m))}${c.y === a.y ? "" : ` ${c.y}`} a ${mesAnio(a.y, a.m).toLowerCase()}` : mesAnio(c.y, c.m), el("span", null, [c.compras === 1 ? "1 compra" : `${c.compras} compras`, n > 1 && `${n} meses`].filter(Boolean).join(" · "))), el("span", "num", `${fmt(c.total)}${n > 1 ? " c/u" : ""}`), icono("chev"))), tramosIguales(cuotas).length > 8 && el("p", "empty", `Siguen hasta ${mesAnio(cuotas.at(-1).y, cuotas.at(-1).m).toLowerCase()}.`))] : [])]);
}

// Months in a row with the same purchases and the same total read as one line.
const tramosIguales = cs => cs.reduce((l, c) => { const u = l.at(-1); if (u && u.a.total === c.total && u.a.compras === c.compras && c.y * 12 + c.m === u.a.y * 12 + u.a.m + 1) { u.a = c; u.n++; } else l.push({ de: c, a: c, n: 1 }); return l; }, []);

/* ---------- render ---------- */
// A page under Plan: its tabs go on top, in the first column if there are two.
const conSolapas = f => () => { const n = f().filter(Boolean); if (n[0]?.classList?.contains("col")) { n[0].prepend(enPlan()); return n; } return [enPlan(), ...n]; };
const PAGINAS = { inicio: paginaInicio, gastos: paginaGastos, revisar: paginaRevisar, compartido: paginaCompartido, meses: paginaMeses, fijos: aj.paginaFijos, ajustes: aj.paginaAjustes, fuentes: aj.paginaFuentes, viajes: paginaViajes, resumen: () => paginaResumen(cols, saldar),
  plan: conSolapas(() => cols(...agenda(ir, render))), presupuestos: conSolapas(aj.paginaPresupuestos), metas: conSolapas(paginaMetas), tarjetas: conSolapas(paginaTarjetas), comprar: () => cols(...paginaComprar(ir)), cuentas: paginaCuentas };
function render() {
  cabecera();
  const [tab] = RUTAS[ruta], n = pendientesMios().length;
  for (const b of document.querySelectorAll("[data-go]")) b.setAttribute("aria-current", String(b.dataset.go === tab));
  $("punto").hidden = !n;
  $("punto").replaceChildren(String(n), el("span", "vh", " para revisar"));
  $("buscarBox").hidden = ruta !== "gastos" || !buscando;
  const nodos = PAGINAS[ruta]().filter(Boolean);
  $("pagina").replaceChildren(...nodos);
  $("pagina").classList.toggle("dos-col", nodos[0]?.classList?.contains("col") ?? false);
  refrescarHoja();
}
cuandoGuarda(ok => {
  if (!ok) { say("No se pudo guardar en el teléfono. Liberá espacio y probá de nuevo.", "err"); return; }
  render();
  nube.programar();
});

panel($("hoja"), $("hojaHead"), $("hojaClose"));
alEditar(id => { if (hojaAbierta()) $("hoja").close(); cargar.editarGasto(id); }, id => { if (hojaAbierta()) $("hoja").close(); cargar.editarIngreso(id); });
cargar.conectar({ abrirCategorias: aj.hojaCategorias, alResolver: resolver });
aj.conectar({ ir, render, recibir });
charla.conectar(() => render());
cuenta.conectar({ copiarFila: aj.copiarFila, volver: aj.hojaNube, render });
respaldo.conectar({ render, hojaNube: aj.hojaNube });

/* ---------- install ---------- */
// Chrome and Android hand over a prompt; Safari on iPhone never does, so there the button explains the Share menu.
let pedirInstalar = null;
function instalarOculto() { return !!pref("gastos.instalarCerrado") || matchMedia("(display-mode: standalone)").matches || navigator.standalone === true; }
addEventListener("beforeinstallprompt", e => { e.preventDefault(); pedirInstalar = e; });
addEventListener("appinstalled", () => { guardarPref("gastos.instalarCerrado", "1"); render(); });
async function instalar() {
  if (!pedirInstalar) { say(`En Safari tocá Compartir (el cuadrado con la flecha) y después “Agregar a inicio”.${S.gastos.length ? " La app instalada empieza vacía: restaurá ahí tu copia." : ""}`, "info"); return; }
  pedirInstalar.prompt();
  if ((await pedirInstalar.userChoice).outcome === "accepted") guardarPref("gastos.instalarCerrado", "1");
  pedirInstalar = null;
  render();
}

/* ---------- start ---------- */
// Notices that came through the server are read here, only on the phone of the person who paid.
const leerLlegados = () => {
  const llegaron = S.pendientes.filter(p => !p.leido && p.estado === "pendiente" && p.pago === yo()), dichos = new Set(anotarDichos(llegaron.filter(p => esDicho(p.texto))));
  recibir(llegaron.filter(p => !dichos.has(p.id)), { callado: true });
};
// What was said to the phone's assistant: noted right away, as it was asked for. Without an amount, or in dollars, it waits in Para revisar.
function anotarDichos(lista) {
  const ps = [], gastos = [], entro = [];
  for (const p of lista) {
    const d = leerDicho(p.texto, yo(), hogar().nombres);
    if (!d?.monto || d.usd) continue;
    const fecha = iso(new Date(p.recibido)), id = `p:${p.id}`;
    if (d.tipo === "ingreso") entro.push(conCuenta({ id, ts: Date.now(), monto: d.monto, concepto: d.nota || "Ingreso", fecha, de: yo(), auto: true, ...(cobros.privados() ? { privado: true } : {}) }));
    else gastos.push(conTarjeta({ id, ...gastoSuelto(d, fecha), ts: Date.now() }));
    ps.push({ ...p, leido: true, estado: "anotado", solo: true, monto: d.monto, moneda: "ARS", comercio: d.nota, fecha, tipo: d.tipo === "ingreso" ? "ingreso" : "consumo", cuotas: null });
  }
  if (!ps.length) return [];
  const ids = new Set(ps.map(p => p.id)), suyos = new Set(ps.map(p => `p:${p.id}`)), sin = l => l.filter(x => !suyos.has(x.id)), privados = new Set(entro.filter(x => x.privado).map(x => x.id));
  if (!guardar({ gastos: [...sin(S.gastos), ...gastos], ingresos: [...sin(S.ingresos), ...entro], pendientes: [...S.pendientes.filter(p => !ids.has(p.id)), ...ps.filter(p => !privados.has(`p:${p.id}`))] })) return [];
  const x = gastos[0] ?? entro[0];
  say(ps.length === 1 ? `Lo que dictaste quedó anotado: ${fmt(x.monto)}, ${x.nota || x.concepto || etiquetaCat(x.cat)}.` : `Se anotaron ${ps.length} movimientos que dictaste.`, "", [["Deshacer", () => {
    if (guardar({ gastos: sin(S.gastos), ingresos: sin(S.ingresos), pendientes: [...S.pendientes.filter(p => !ids.has(p.id)), ...ps.map(({ solo, ...p }) => ({ ...p, estado: "pendiente" }))] })) say("Deshecho. Quedó en Para revisar.");
  }]]);
  return [...ids];
}
const gastoSuelto = (d, fecha) => { const cat = categoriaDe(S.gastos, d.nota); return { monto: d.monto, cat, nota: d.nota, medio: "efectivo", cuotas: 1, hormiga: !!CAT[cat]?.h, fecha, de: d.de, pago: yo(), ...(d.de === "ab" ? divisionPara(fecha) : {}) }; };
navigator.serviceWorker?.addEventListener("message", e => { if (RUTAS[e.data?.ruta]) { if (e.data.ruta === "resumen" && recienCerro()) verAnterior(); ir(e.data.ruta); nube.sincronizarYa(); } }); // a notification was tapped
nube.alCambiar(() => { if (["compartido", "ajustes", "fuentes"].includes(ruta)) render(); }, () => { render(); leerLlegados(); charla.refrescarHilo(); });

// With two phones, the other one's changes come first, so nothing already deleted there is generated again.
async function ponerseAlDia() {
  leerLlegados();
  if (nube.conectada()) await nube.sincronizarYa();
  const n = aplicarFijos();
  if (n) say((n === 1 ? "Se anotó 1 gasto fijo." : `Se anotaron ${n} gastos fijos.`) + (sinIngresos.length ? ` Falta un ingreso para dividir ${sinIngresos.join(" y ")}: quedó mitad y mitad.` : ""));
  nube.repasarAvisos();
  if (await copia.siToca()) render();
}

const [primera, ...extras] = location.hash.slice(1).split("&");
bloqueo.vigilar(); // before anything is drawn
if (primera === "resumen" && recienCerro()) verAnterior(); // from the notification of the 1st
navegar(RUTAS[primera] ? primera : pref("gastos.pantalla", "inicio"));
if (!RUTAS[primera]) history.replaceState(null, "", `${location.pathname}${location.search}#${ruta}`);
bloqueo.cuandoAbra(ponerseAlDia);

// Text shared from another app (Android) or passed in the address.
const direccion = new URL(location.href), traido = ["title", "text", "texto"].map(k => direccion.searchParams.get(k)).filter(Boolean).join("\n");
if (traido && !demo) {
  history.replaceState(null, "", `${location.pathname}#revisar`); // so reloading does not add it twice
  navegar("revisar");
  bloqueo.cuandoAbra(() => recibir([nuevoPendiente(traido, yo(), "pegado", ahora().getTime())]));
}
// An expense typed in the address, from a shortcut: fills the + panel in, or saves it when it says guardar=1.
const enlace = traido ? null : leerEnlace(direccion.searchParams, yo(), hogar().nombres);
if (enlace && !demo) {
  history.replaceState(null, "", `${location.pathname}#${ruta}`);
  bloqueo.cuandoAbra(() => {
    if (!enlace.guardar || enlace.usd) { cargar.cargarCon(enlace); return; }
    if (enlace.tipo === "gasto") { guardarGasto(gastoSuelto(enlace, hoyIso()), null, true); return; }
    const d = guardar({ ingresos: [...S.ingresos, conCuenta({ id: crypto.randomUUID(), ts: Date.now(), monto: enlace.monto, concepto: enlace.nota || "Ingreso", fecha: hoyIso(), de: yo() })] });
    if (d) say(`Ingreso guardado: ${fmt(enlace.monto)}.`, "", [["Deshacer", d]]);
  });
}

let dia = hoyIso();
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  if (dia !== hoyIso()) { // the installed app can stay open for days
    if (dia.startsWith(`${V.y}-${String(V.m + 1).padStart(2, "0")}`)) { V.y = ahora().getFullYear(); V.m = ahora().getMonth(); }
    dia = hoyIso();
    cargar.refrescarFecha();
    render();
  }
  bloqueo.cuandoAbra(ponerseAlDia);
});
let ajusteAncho = 0;
addEventListener("resize", () => { clearTimeout(ajusteAncho); ajusteAncho = setTimeout(() => { if (["meses", "inicio"].includes(ruta)) render(); }, 150); });
if (ajuste) cargarIPC();

if (demo) {
  // Screenshots: ?demo=1#inicio&tema=oscuro&filtro=yo&panel=nuevo
  const o = Object.fromEntries(extras.map(x => x.split("=")));
  if (o.tema) document.documentElement.dataset.tema = o.tema;
  if (o.filtro) V.filtro = o.filtro;
  if (o.vista) vistaGastos = o.vista;
  render();
  if (o.panel === "nuevo" || o.panel === "teclado") {
    cargar.nuevoGasto({ de: "ab", cat: "super", medio: "credito", catManual: true });
    $("nota").value = "Coto"; $("monto").value = "48.600";
    $("monto").dispatchEvent(new Event("input"));
    if (o.panel === "nuevo") $("form").classList.remove("tecleando");
  } else if (o.panel === "privado") {
    cargar.nuevoGasto({ de: "a", cat: "otros", catManual: true, privado: true });
    $("nota").value = "Sorpresa de cumpleaños"; $("monto").value = "85.000"; $("monto").dispatchEvent(new Event("input"));
    $("form").classList.remove("tecleando");
  } else if (o.panel === "ingresos") {
    cargar.nuevoGasto({ de: "ab", cat: "super", catManual: true, porIngresos: true });
    $("nota").value = "Coto"; $("monto").value = "48.600"; $("monto").dispatchEvent(new Event("input"));
    $("form").classList.remove("tecleando");
  } else if (o.panel === "saldar") saldar();
  else if (o.panel === "personas") aj.hojaPersonas();
  else if (o.panel === "traspaso") hojaTraspaso();
  else if (o.panel === "cuenta") hojaCuentaDe("cuenta|1");
  else if (o.panel === "meta") $("pagina").querySelector(".metas-g .line")?.click();
  else if (o.panel === "tarjeta") hojaTarjeta(S.tarjetas[0].id);
  else if (o.panel === "viaje") hojaViaje(S.viajes[0].id);
  else if (o.panel === "hilo") charla.hojaHilo(S.comentarios[0].gasto);
  else if (o.panel === "pagar") { const v = loQueVence().find(x => x.tipo === "fijo"); if (v) hojaPagar(v); }
} else {
  navigator.storage?.persist?.();
  // iOS ignores user-scalable=no in Safari; these block pinch and ctrl+wheel zoom; touch-action handles double-tap everywhere.
  for (const t of ["gesturestart", "gesturechange", "gestureend"]) document.addEventListener(t, e => e.preventDefault(), { passive: false });
  document.addEventListener("touchmove", e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
  document.addEventListener("wheel", e => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
}

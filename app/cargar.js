// The + panel: loads and edits expenses and income, and completes by hand a detected notice.
import { CATS, CAT, MEDIOS, MEDIO, CASAS_DOLAR, limitesDe, movimientosDelMes, vista, parseMonto, parteCuota, parteDe, evaluarMonto, teclear, sugerirCategoria, notasUsadas, ordenarCategorias, leerDolares } from "./logic.js";
import { categoriaDe, compraEnCuotas, totalDe, notaDe, ingresoDePendiente } from "./bandeja.js";
import { tarjetaPara, viajesEn, mesMas, diaDe } from "./calculos.js";
import { tarjetasDe, enQueResumen } from "./tarjetas.js";
import { cuentas, conMarca, sinMarca } from "./plata.js";
import { cuentasDe, hojaTraspaso } from "./cuentas.js";
import { hojaHilo } from "./comentarios.js";
import { hojaTicket } from "./ticket.js";
import { S, ahora, hogar, guardar, pref, guardarPref, leer, demo } from "./almacen.js";
import { $, el, icono, ic, fmt, inputFmt, hoyIso, ayerIso, iso, fechaLarga, say, abrir, cerrar, panel, opciones, calm, mesAnio } from "./ui.js";
import { V, yo, pareja, nombrePareja, tuPareja, deParejaTxt, miParte, ingresosDel, faltaIngreso, aFavor, saldoHoy, etiquetaCat, guardarGasto, borrarGasto, borrarDe, esMesActual, cotizacion, sinAviso } from "./comun.js";

const DOLAR_URL = "https://dolarapi.com/v1/dolares";
const vacio = () => ({ modo: "gasto", id: null, pend: null, cat: S.gastos.length ? ordenarCategorias(CATS, S.gastos, ahora())[0][0] : CATS[0][0], medio: "efectivo", de: yo(), pago: yo(), parte: hogar().division, porIngresos: !!hogar().porIngresos, fijada: false, otro: false, privado: false,
  otroDia: false, usd: false, casa: pref("gastos.casa", "bolsa"), catManual: false, hormigaManual: false, cotizManual: false, antes: null,
  tarjeta: null, tarjetaManual: false, viaje: null, viajeManual: false, texto: "",
  porCuota: false, movida: 0, fechaManual: false, cuenta: null, cajon: null });
let P = vacio();
let abrirCategorias = () => {}, alResolver = () => {};
export const conectar = o => { abrirCategorias = o.abrirCategorias; alResolver = o.alResolver; };
const primeroDelMes = () => `${V.y}-${String(V.m + 1).padStart(2, "0")}-01`;

function limpiar(cambios = {}) {
  P = { ...vacio(), ...cambios };
  for (const id of ["monto", "nota", "cotiz"]) $(id).value = "";
  $("cuotas").value = "1"; $("previas").value = "0"; $("fecha").value = hoyIso(); $("esHormiga").checked = !!CAT[P.cat]?.h;
  $("catAuto").textContent = ""; $("formErr").hidden = true;
}
const teclado = si => $("form").classList.toggle("tecleando", si);

// The amount in pesos: typed in pesos, or dollars times the rate.
function enPesos() {
  const v = evaluarMonto($("monto").value);
  const veces = P.porCuota ? cuotasDe() : 1;
  if (!P.usd) return v > 0 ? Math.round(v * veces * 100) / 100 : NaN;
  const c = parseMonto($("cotiz").value);
  return v > 0 && c > 0 ? Math.round(v * veces * c * 100) / 100 : NaN;
}

function dibujar() {
  const gasto = P.modo === "gasto", editando = !!P.id, monto = enPesos();
  for (const b of $("modo").children) b.setAttribute("aria-checked", String(b.dataset.modo === P.modo));
  $("modo").hidden = editando || !!P.pend; // a saved expense cannot turn into income
  const g = gasto && P.id && S.gastos.find(x => x.id === P.id);
  $("formTitle").textContent = P.pend ? "Completar el aviso" : g ? (g.cuotas > 1 ? `Compra en ${g.cuotas} cuotas (total)` : "Editar gasto") : editando ? "Editar ingreso" : gasto ? "Nuevo gasto" : "Nuevo ingreso";
  $("formTitle").classList.toggle("vh", !$("modo").hidden);
  for (const e of document.querySelectorAll(".solo-gasto")) e.hidden = !gasto;

  $("form").classList.toggle("usd", P.usd);
  $("moneda").disabled = !gasto;
  $("moneda").textContent = P.usd ? "US$" : "$";
  $("moneda").setAttribute("aria-label", !gasto ? "Moneda: pesos" : P.usd ? "Moneda: dólares. Tocá para cargar en pesos" : "Moneda: pesos. Tocá para cargar en dólares");
  $("monto").setAttribute("aria-label", P.usd ? "Monto en dólares" : "Monto en pesos");
  $("monto").classList.toggle("largo", $("monto").value.length > 10);
  $("monto").style.setProperty("--n", $("monto").value.length || 1);
  $("usdRow").hidden = !P.usd;
  if (P.usd) {
    opciones($("casas"), CASAS_DOLAR.map(([id, l]) => [id, cotizacion(id) ? `${l} ${fmt(cotizacion(id))}` : l]), P.casa, id => { P.casa = id; P.cotizManual = false; guardarPref("gastos.casa", id); dibujar(); });
    if (!P.cotizManual && document.activeElement !== $("cotiz")) $("cotiz").value = cotizacion(P.casa) ? inputFmt(cotizacion(P.casa)) : "";
  }
  const suma = $("monto").value.includes("+") ? evaluarMonto($("monto").value) : NaN;
  $("montoCalc").textContent = P.usd ? (enPesos() > 0 ? `= ${fmt(enPesos())}` : "") : suma > 0 ? `= ${fmt(suma)}` : "";

  const nota = $("nota").value.trim(), fechaG = $("fecha").value || hoyIso();
  $("nota").placeholder = gasto ? "Coto, Netflix, Uber…" : "Sueldo, changa, venta…";
  $("nota").setAttribute("aria-label", gasto ? "En qué fue el gasto" : "Concepto del ingreso");
  $("nota").maxLength = gasto ? 80 : 40;
  if (gasto) $("nota").setAttribute("list", "notasList"); else $("nota").removeAttribute("list");
  $("notaBtn").replaceChildren(gasto ? ic(P.cat) : ic("ingreso", "in"), el("span", "grow", el("b", null, nota || (gasto ? "¿En qué fue?" : "¿De qué es?")), el("span", "sub", gasto ? etiquetaCat(P.cat) : "Concepto")));

  opciones($("cats"), ordenarCategorias(CATS, S.gastos, ahora()).map(([id, l]) => [id, ic(id), el("span", null, l)]), P.cat, id => {
    P.cat = id; P.catManual = true; $("catAuto").textContent = "";
    if (!P.hormigaManual) $("esHormiga").checked = CAT[id].h;
    dibujar();
  }, "");

  $("deLbl").textContent = gasto ? "Es de" : "Lo cobró";
  opciones($("de"), gasto ? [[yo(), "Mío"], ["ab", "Los dos"], [pareja(), deParejaTxt()]] : [[yo(), "Yo"], [pareja(), nombrePareja()]], P.de, q => { P.de = q; dibujar(); }, "");

  // private only makes sense for what is entirely mine
  const puede = P.de === yo() && (!gasto || P.pago === yo());
  $("privadoBox").hidden = !puede;
  $("privado").setAttribute("aria-pressed", String(puede && P.privado));
  $("privado").replaceChildren(icono("candado"), "Solo yo lo veo");
  $("privadoTxt").hidden = !(puede && P.privado);

  // how it was paid
  const n = cuotasDe(), previas = previasDe(), mias = gasto && P.medio === "credito" ? tarjetasDe(P.pago) : [];
  opciones($("pago"), [[yo(), "Yo"], [pareja(), nombrePareja()]], P.pago, p => { P.pago = p; dibujar(); });
  opciones($("medios"), MEDIOS, P.medio, m => { P.medio = m; if (m !== "credito") { ponerCuotas(1); ponerPrevias(0); P.porCuota = false; } dibujar(); });
  // The card and the trip follow the rest until one is picked by hand.
  if (!P.tarjetaManual || !mias.some(t => t.id === P.tarjeta)) P.tarjeta = tarjetaPara(S.tarjetas, { medio: P.medio, pago: P.pago, origen: P.pend?.origen }) ?? (P.tarjetaManual && P.tarjeta === "" ? "" : null);
  $("tarjetaRow").hidden = !mias.length;
  if (mias.length) {
    opciones($("tarjetas"), [...mias.map(t => [t.id, t.nombre]), ["", "Otra"]], P.tarjeta ?? "", id => { P.tarjeta = id; P.tarjetaManual = true; dibujar(); });
    $("tarjetaTxt").textContent = P.tarjeta ? enQueResumen(P.tarjeta, fechaG, previas) : "";
  }
  $("cuotasRow").hidden = P.medio !== "credito";
  $("cuotasMas1").hidden = n < 2;
  opciones($("cuotasChips"), [1, 3, 6, 9, 12, 18, 24].map(x => [x, x === 1 ? "1 pago" : String(x)]), n, x => { ponerCuotas(x); dibujar(); });
  for (const [b, x] of [...$("cuotasChips").children].entries()) if (b) x.setAttribute("aria-label", `${x.textContent} cuotas`);
  if (n > 1) opciones($("montoEs"), [[false, "El total"], [true, "Cada cuota"]], P.porCuota, v => { P.porCuota = v; dibujar(); });
  const proxima = previas ? mesMas(fechaG.slice(0, 7), previas) : "";
  $("cuotaInfo").textContent = n > 1 ? [monto > 0 && `${n} cuotas de ${fmt(parteCuota(monto, n, 0))}, en total ${fmt(monto)}.`, previas && `Falta${n - previas === 1 ? "" : "n"} ${n - previas}${monto > 0 ? `: ${fmt(Math.round((monto - parteCuota(monto, n, 0) * previas) * 100) / 100)}` : ""}. La próxima es la ${previas + 1}${P.tarjeta ? "" : `, en ${mesAnio(+proxima.slice(0, 4), proxima.slice(5) - 1).toLowerCase()}`}.`].filter(Boolean).join(" ") : "";
  const tarj = P.medio === "credito" && S.tarjetas.find(t => t.id === P.tarjeta)?.nombre;
  renglon("medioBtn", P.pago === yo() ? "Pagaste con" : `${nombrePareja()} pagó con`, `${tarj || MEDIO[P.medio]}${P.medio === "credito" ? `, ${n === 1 ? "1 pago" : `${n} cuotas`}` : ""}`);
  $("medioBtn").hidden = !gasto;

  // which account, only when there is more than one it could be
  const posibles = gasto ? cuentasDe(P.medio, P.pago) : cuentasDe("transferencia", P.de);
  if (!posibles.some(c => c.id === P.cuenta)) P.cuenta = null;
  $("cuentaBtn").hidden = posibles.length < 2;
  if (posibles.length > 1) {
    const esta = posibles.find(c => c.id === P.cuenta) ?? posibles[0];
    renglon("cuentaBtn", gasto ? "Sale de" : "Entra en", esta.nombre);
    opciones($("cuentas"), posibles.map(c => [c.id, icono(c.tipo), c.nombre]), esta.id, id => { P.cuenta = id; dibujar(); });
  }

  const activos = gasto ? viajesEn(S.viajes, fechaG) : [], deViaje = gasto ? [...activos, ...S.viajes.filter(v => v.id === P.viaje && !activos.includes(v))] : [];
  if (!P.viajeManual) P.viaje = activos.length === 1 ? activos[0].id : null;
  $("viajeBox").hidden = !deViaje.length;
  if (deViaje.length) opciones($("viajes"), [...deViaje.map(v => [v.id, icono("avion"), v.nombre]), [null, "No es de un viaje"]], S.viajes.some(v => v.id === P.viaje) ? P.viaje : null, id => { P.viaje = id; P.viajeManual = true; dibujar(); });

  const comp = gasto && P.de === "ab";
  $("divideBtn").hidden = !comp;
  if (comp) {
    // An expense already saved keeps its percentage; a new one takes the income of its month.
    const falta = P.porIngresos && !P.fijada ? faltaIngreso(fechaG) : "";
    if (P.porIngresos && !P.fijada) P.parte = ingresosDel(fechaG).parte ?? 50;
    const mia = miParte(P.parte), fijas = [...new Set([50, 60, miParte(hogar().division)])], otro = !P.porIngresos && (P.otro || !fijas.includes(mia));
    opciones($("divide"), [...fijas.map(v => [v, v === 50 ? "Mitad y mitad" : `${v} / ${100 - v}`]), ["ingresos", "Según ingresos"], ["otro", "Otro"]], P.porIngresos ? "ingresos" : otro ? "otro" : mia, v => {
      P.porIngresos = v === "ingresos"; P.fijada = false; P.otro = v === "otro";
      if (typeof v === "number") P.parte = miParte(v);
      dibujar();
    });
    $("ingresosTxt").hidden = !P.porIngresos;
    $("ingresosTxt").textContent = falta || `Vos ${mia} % y ${nombrePareja()} ${100 - mia} %, según lo que entró ese mes. Queda fijo en este gasto.`;
    $("ingresosTxt").classList.toggle("ojo", !!falta);
    [...$("divide").children].forEach((b, i) => { if (fijas[i] && fijas[i] !== 50) b.setAttribute("aria-label", `Vos ${fijas[i]} %, ${nombrePareja()} ${100 - fijas[i]} %`); });
    $("otroBox").hidden = !otro;
    if (document.activeElement !== $("parte")) $("parte").value = mia;
    $("parteTxt").textContent = `Vos ${mia} % · ${nombrePareja()} ${100 - mia} %`;
    renglon("divideBtn", "Se divide", mia === 50 ? "Mitad y mitad" : `Vos ${mia} %, ${nombrePareja()} ${100 - mia} %`);
  }
  const frase = gasto && monto > 0 ? explicar(monto) : "";
  $("res").hidden = !frase;
  if ($("res").textContent !== frase) $("res").textContent = frase;

  const f = $("fecha").value, sel = P.otroDia || (f !== hoyIso() && f !== ayerIso()) ? "otro" : f === hoyIso() ? "hoy" : "ayer";
  opciones($("fechas"), [["hoy", "Hoy"], ["ayer", "Ayer"], ["otro", icono("cal"), "Otro día"]], sel, id => {
    P.otroDia = id === "otro"; P.fechaManual = true;
    if (id !== "otro") $("fecha").value = id === "hoy" ? hoyIso() : ayerIso();
    dibujar();
    if (P.otroDia) { $("fecha").focus(); try { $("fecha").showPicker(); } catch {} }
  });
  $("fecha").hidden = sel !== "otro";
  renglon("fechaBtn", "Cuándo", sel === "otro" ? fechaLarga(f || hoyIso()) : sel === "hoy" ? "Hoy" : "Ayer");
  for (const [caja, boton] of CAJONES) { const si = P.cajon === caja && !$(boton).hidden; $(caja).hidden = !si; $(boton).setAttribute("aria-expanded", String(si)); }
  $("quedan").textContent = gasto && monto > 0 ? cuantoQueda(monto, fechaG) : "";
  $("guardar").textContent = `Guardar ${monto > 0 ? fmt(monto) : gasto ? "gasto" : "ingreso"}`;
  $("repetirHoy").hidden = !(editando && gasto);
  $("borrarEste").hidden = !editando;
  $("fotoBtn").hidden = !gasto || editando || !!P.pend;
  const charla = editando && g?.de === "ab" ? S.comentarios.filter(c => c.gasto === g.id).length : -1;
  $("comentar").hidden = charla < 0;
  $("comentar").replaceChildren(icono("globo"), charla > 0 ? `Ver ${charla === 1 ? "1 comentario" : `${charla} comentarios`}` : "Comentar este gasto");
}

const CAJONES = [["detalle", "notaBtn"], ["divideBox", "divideBtn"], ["mediosBox", "medioBtn"], ["cuentaBox", "cuentaBtn"], ["fechaBox", "fechaBtn"]];
const renglon = (id, rotulo, valor) => $(id).replaceChildren(el("span", "rot", rotulo), el("span", "val", valor), icono("abajo"));
// What the category's limit leaves after this one: the shared limit for what is shared, otherwise the owner's.
function cuantoQueda(monto, fecha) {
  const [y, m] = mesMas(fecha.slice(0, 7), previasDe()).split("-").map(Number), n = cuotasDe(), este = { ...datos(monto), id: "", ts: 0, fecha: `${mesMas(fecha.slice(0, 7), previasDe())}-01`, monto: n > 1 ? parteCuota(monto, n, 0) : monto, cuotas: 1, previas: undefined };
  for (const q of P.de === "ab" ? ["ab", yo()] : [P.de]) {
    const lim = limitesDe(S.presupuestos, q).cat[P.cat];
    if (!lim) continue;
    const ms = movimientosDelMes(vista([...S.gastos.filter(g => g.id !== P.id), este], q), y, m - 1), queda = Math.round((lim - ms.filter(g => g.cat === P.cat).reduce((s, g) => s + g.monto, 0)) * 100) / 100;
    return queda >= 0 ? `Después de este gasto quedan ${fmt(queda)} en ${etiquetaCat(P.cat)}` : `Con este gasto se pasan ${fmt(-queda)} en ${etiquetaCat(P.cat)}`.replace("se pasan", q === "ab" ? "se pasan" : q === yo() ? "te pasás" : "se pasa");
  }
  return "";
}
/* ---------- installments: any number, by the total or by each one, and the ones already paid ---------- */
const CUOTAS_MAX = 60;
const entero = (id, min, max) => Math.min(max, Math.max(min, parseInt($(id).value, 10) || min));
const cuotasDe = () => P.modo === "gasto" && P.medio === "credito" ? entero("cuotas", 1, CUOTAS_MAX) : 1;
const previasDe = () => { const n = cuotasDe(); return n > 1 ? entero("previas", 0, n - 1) : 0; };
function ponerCuotas(n) { $("cuotas").value = String(Math.min(CUOTAS_MAX, Math.max(1, n))); if (previasDe() !== entero("previas", 0, CUOTAS_MAX)) ponerPrevias(previasDe()); }
// Something half paid: its date goes back as many months as installments were paid, so the next one falls this month.
function ponerPrevias(k) {
  const antes = P.movida ?? 0;
  $("previas").value = String(k);
  if (P.id || P.fechaManual || antes === k) return;
  const hoy = hoyIso();
  P.movida = k; P.otroDia = k > 0;
  $("fecha").value = k ? diaDe(mesMas(hoy.slice(0, 7), -k), Number(hoy.slice(8))) : hoy;
}

// The split in pesos and where it leaves the balance between the two.
function explicar(monto) {
  const g = { ...datos(monto), id: "" }, lineas = [];
  if (g.de === "ab") {
    const mia = parteDe(monto, g, yo()), otra = parteDe(monto, g, pareja());
    lineas.push(mia === otra ? `A cada uno le tocan ${fmt(mia)}.` : `Te tocan ${fmt(mia)} y a ${tuPareja()}, ${fmt(otra)}.`);
  } else if (g.de === g.pago) return "";
  const neto = aFavor(saldoHoy([...S.gastos.filter(x => x.id !== P.id), g]).neto);
  lineas.push(neto > 0 ? `${nombrePareja()} pasa a deberte ${fmt(neto)}.` : neto < 0 ? `Pasás a deberle ${fmt(-neto)}.` : "Quedan a mano.");
  return lineas.join("\n");
}

function datos(monto, fecha = $("fecha").value || hoyIso()) {
  return { monto, cat: P.cat, medio: P.medio, cuotas: cuotasDe(), previas: previasDe() || undefined, cuenta: P.medio !== "credito" && conMarca(cuentas(S), P.cuenta, P.medio, P.pago) || undefined, nota: $("nota").value.trim(), fecha, hormiga: $("esHormiga").checked,
    de: P.de, pago: P.pago, parte: P.de === "ab" ? P.parte : undefined, porIngresos: P.de === "ab" && P.porIngresos && (P.fijada || ingresosDel(fecha).parte != null) || undefined,
    privado: P.privado && P.de === yo() && P.pago === yo() || undefined, tarjeta: P.medio === "credito" && P.tarjeta || undefined, viaje: P.viaje || undefined,
    // always set, so editing a dollar expense back to pesos clears them
    ...(P.usd ? { usd: Math.round(evaluarMonto($("monto").value) * (P.porCuota ? cuotasDe() : 1) * 100) / 100, cotizacion: parseMonto($("cotiz").value), tipoDolar: P.casa } : { usd: undefined, cotizacion: undefined, tipoDolar: undefined }) };
}
function montoValido() {
  if (P.usd && evaluarMonto($("monto").value) > 0 && isNaN(parseMonto($("cotiz").value))) { say("Escribí la cotización del dólar, por ejemplo 1.565.", "err"); $("cotiz").focus(); return null; }
  const m = enPesos();
  if (isNaN(m)) { $("formErr").hidden = false; $("monto").focus(); return null; }
  return m;
}

function mostrarPanel(conTeclado) {
  $("notasList").replaceChildren(...notasUsadas(S.gastos).map(n => el("option", null, { value: n })));
  const texto = P.pend?.texto ?? P.texto;
  $("aviso").hidden = !texto;
  $("aviso").textContent = texto;
  dibujar();
  abrir($("nuevo"));
  $("nuevoMid").scrollTop = 0;
  if (conTeclado) $("monto").focus(); else document.activeElement?.blur();
  teclado(conTeclado);
}
export function nuevoGasto(cambios = {}) {
  // a draft keeps what was typed; an empty panel starts over
  const { monto, nota, cuotas, ...resto } = cambios;
  if (!$("monto").value || P.id || P.pend || Object.keys(cambios).length) limpiar({ de: V.filtro === "ab" ? "ab" : yo(), ...resto });
  if (monto) $("monto").value = inputFmt(monto);
  if (nota) { $("nota").value = nota; const s = sugerirCategoria(S.gastos, nota) ?? categoriaDe([], nota); if (!P.catManual && s) { P.cat = s; $("esHormiga").checked = !!CAT[s]?.h; } }
  if (cuotas) ponerCuotas(cuotas);
  mostrarPanel(!monto);
}
export function nuevoIngreso() {
  limpiar({ modo: "ingreso", otroDia: !esMesActual() });
  if (!esMesActual()) $("fecha").value = primeroDelMes();
  mostrarPanel(true);
}
export function editarGasto(id) {
  const g = S.gastos.find(x => x.id === id);
  if (!g) return;
  limpiar({ id, cat: g.cat, medio: g.medio, de: g.de, pago: g.pago, parte: g.parte ?? hogar().division, porIngresos: g.de === "ab" ? !!g.porIngresos : !!hogar().porIngresos, fijada: !!g.porIngresos, privado: !!g.privado, usd: !!g.usd, casa: g.tipoDolar ?? pref("gastos.casa", "bolsa"), cotizManual: !!g.usd,
    tarjeta: g.tarjeta ?? "", tarjetaManual: true, viaje: g.viaje ?? null, viajeManual: true, cuenta: sinMarca(g.cuenta) ?? null, fechaManual: true });
  $("monto").value = inputFmt(g.usd ?? g.monto); $("nota").value = g.nota || ""; $("fecha").value = g.fecha; $("esHormiga").checked = !!g.hormiga;
  ponerCuotas(g.cuotas || 1); $("previas").value = String(g.previas ?? 0);
  if (g.usd) { $("cotiz").value = inputFmt(g.cotizacion); cargarDolares(); } // keeps the rate it was saved with
  mostrarPanel(false);
}
// Filled in from outside: an address, something said out loud or the photo of a receipt. Nothing is saved until it is confirmed.
export function cargarCon({ tipo = "gasto", monto, usd = false, nota = "", de = yo(), cat, fecha, texto = "" }) {
  const gasto = tipo === "gasto";
  limpiar({ modo: tipo, de, usd: gasto && usd, casa: usd ? "tarjeta" : pref("gastos.casa", "bolsa"), texto, ...(gasto && cat ? { cat, catManual: cat !== "otros" } : {}) });
  if (gasto && nota) { const propia = sugerirCategoria(S.gastos, nota); if (propia) { P.cat = propia; $("esHormiga").checked = !!CAT[propia]?.h; } }
  if (monto) $("monto").value = inputFmt(monto);
  $("nota").value = nota;
  if (fecha) $("fecha").value = fecha;
  if (P.usd) cargarDolares();
  mostrarPanel(!monto);
}
export function editarIngreso(id) {
  const x = S.ingresos.find(i => i.id === id);
  if (!x) return;
  limpiar({ modo: "ingreso", id, de: x.de, privado: !!x.privado, cuenta: sinMarca(x.cuenta) ?? null });
  $("monto").value = inputFmt(x.monto); $("nota").value = x.concepto; $("fecha").value = x.fecha;
  mostrarPanel(false);
}
// Money in whose amount could not be read (or came in dollars: income is kept in pesos).
export function completarIngreso(p) {
  limpiar({ pend: p, modo: "ingreso", de: p.pago });
  if (p.monto && p.moneda !== "USD") $("monto").value = inputFmt(p.monto);
  $("nota").value = (p.comercio || "").slice(0, 40);
  $("fecha").value = p.fecha || iso(new Date(p.recibido));
  mostrarPanel(!p.monto || p.moneda === "USD");
}
export function completarAviso(p) {
  limpiar({ pend: p, cat: categoriaDe(S.gastos, p.comercio || ""), catManual: !!p.comercio, medio: compraEnCuotas(p) ? "credito" : p.medio || "debito", pago: p.pago, usd: p.moneda === "USD", casa: "tarjeta" });
  if (p.monto) $("monto").value = inputFmt(totalDe(p));
  if (compraEnCuotas(p)) ponerCuotas(compraEnCuotas(p));
  $("nota").value = notaDe(p);
  $("fecha").value = p.fecha || iso(new Date(p.recibido));
  if (P.usd) cargarDolares();
  if (!p.comercio) P.cajon = "detalle";
  mostrarPanel(!p.monto);
}

/* ---------- events ---------- */
panel($("nuevo"), $("nuevoHead"), $("nuevoClose"));
for (const b of $("modo").children) b.onclick = () => {
  if (b.dataset.modo === "traspaso") { const m = enPesos() > 0 ? inputFmt(enPesos()) : ""; limpiar(); $("nuevo").close(); hojaTraspaso(undefined, m); return; }
  P.modo = b.dataset.modo; P.cuenta = null; P.cajon = null;
  if (P.modo === "ingreso") {
    P.usd = false; // income is always in pesos and one person's
    if (P.de === "ab") P.de = yo();
    if (!esMesActual() && !P.otroDia) { P.otroDia = true; $("fecha").value = primeroDelMes(); }
  }
  dibujar();
};
$("nuevo").addEventListener("close", () => { if (P.id || P.pend) limpiar(); });
$("keypad").addEventListener("click", e => {
  const k = e.target.closest("button")?.dataset.k;
  if (!k) return;
  if (k === "listo") { teclado(false); $("monto").blur(); return; }
  $("monto").value = teclear($("monto").value, k);
  $("formErr").hidden = true;
  dibujar();
});
$("monto").addEventListener("focus", () => teclado(true));
$("monto").addEventListener("input", () => { $("formErr").hidden = true; dibujar(); });
// Any other control needs the room more than the keypad does.
$("nuevoMid").addEventListener("click", e => { if (e.target.closest("button, select, label, .cajon") && !e.target.closest("#moneda")) teclado(false); });
for (const [caja, boton] of CAJONES) $(boton).addEventListener("click", () => {
  P.cajon = P.cajon === caja ? null : caja;
  dibujar();
  if (P.cajon) $(boton).scrollIntoView({ block: "nearest", behavior: calm.matches ? "auto" : "smooth" });
});
$("notaBtn").addEventListener("click", () => {
  if ($("detalle").hidden) return;
  $("nota").focus();
  const b = $("cats").querySelector('[aria-checked="true"]');
  if (b) $("cats").scrollTo({ left: b.offsetLeft - $("cats").offsetLeft - ($("cats").clientWidth - b.offsetWidth) / 2, behavior: calm.matches ? "auto" : "smooth" });
});
$("comentar").onclick = () => hojaHilo(P.id, dibujar);
$("fotoBtn").onclick = () => { const { de, pago } = P; hojaTicket(t => { cargarCon({ ...t, de }); P.pago = pago; dibujar(); }); };
$("privado").onclick = () => { P.privado = !P.privado; dibujar(); };
$("parte").addEventListener("input", () => { P.parte = miParte(Number($("parte").value)); P.otro = true; P.porIngresos = false; dibujar(); });
for (const [id, poner, leerN] of [["cuotas", ponerCuotas, cuotasDe], ["previas", ponerPrevias, previasDe]]) {
  $(id).addEventListener("focus", () => $(id).select());
  $(id).addEventListener("input", () => { if (id === "previas" && $(id).value) ponerPrevias(previasDe()); dibujar(); });
  // Only when the number had to be corrected: redrawing here would swallow the tap that took the focus away.
  $(id).addEventListener("change", () => { if ($(id).value !== String(leerN())) { poner(leerN()); dibujar(); } });
  $(`${id}Menos`).onclick = () => { poner(Math.max(id === "cuotas" ? 1 : 0, leerN() - 1)); dibujar(); };
  $(`${id}Mas`).onclick = () => { poner(id === "cuotas" ? leerN() + 1 : Math.min(cuotasDe() - 1, leerN() + 1)); dibujar(); };
}
$("fecha").addEventListener("change", () => { P.fijada = false; P.fechaManual = true; dibujar(); });
$("esHormiga").addEventListener("change", () => { P.hormigaManual = true; });
$("editarCats").onclick = () => abrirCategorias(id => {
  if (id) { P.cat = id; P.catManual = true; if (!P.hormigaManual) $("esHormiga").checked = CAT[id].h; }
  else if (!P.id && !CATS.some(([c]) => c === P.cat)) P.cat = "otros"; // the one picked was just hidden
  dibujar();
});
$("nota").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); $("nota").blur(); P.cajon = null; dibujar(); } });
// Typing a note picks the category used before with it, until one is tapped by hand; edits are left alone.
$("nota").addEventListener("input", () => {
  if (P.modo === "gasto" && !P.id && !P.catManual) {
    const nota = $("nota").value, propia = sugerirCategoria(S.gastos, nota), general = nota.trim().length >= 3 ? categoriaDe([], nota) : "otros";
    const s = propia ?? (general === "otros" ? null : general), txt = s ? `${propia ? "Categoría según tus gastos anteriores" : "Categoría sugerida"}: ${etiquetaCat(s)}` : "";
    if ($("catAuto").textContent !== txt) $("catAuto").textContent = txt; // VoiceOver may re-read identical text
    if (!s && P.antes) { P.cat = P.antes.cat; if (!P.hormigaManual) $("esHormiga").checked = P.antes.h; P.antes = null; }
    else if (s && s !== P.cat) { P.antes ??= { cat: P.cat, h: $("esHormiga").checked }; P.cat = s; if (!P.hormigaManual) $("esHormiga").checked = CAT[s].h; }
  }
  dibujar();
});
// Switching keeps the amount's meaning: dollars become their pesos; pesos are cleared, since the rate may not be known yet.
$("moneda").onclick = () => {
  if (P.usd) { const p = enPesos(); P.usd = false; P.porCuota = false; if (p > 0) $("monto").value = inputFmt(p); }
  else { P.usd = true; $("monto").value = ""; cargarDolares(); }
  dibujar();
  $("monto").focus();
};
$("cotiz").addEventListener("input", () => { P.cotizManual = true; dibujar(); });
$("cotiz").addEventListener("focus", () => teclado(false));
$("cotiz").addEventListener("blur", dibujar); // a quote that arrived while typing fills the field afterwards

// Dollar quotes: refreshed at most once an hour; offline, the last ones saved (or a rate typed by hand) are used.
export async function cargarDolares(callado = false) {
  const cache = leer("gastos.dolares", null);
  if (demo || (cache && Date.now() - cache.ts < 36e5)) return;
  try {
    const res = await fetch(DOLAR_URL);
    if (!res.ok) throw new Error(res.status);
    const data = await res.json();
    leerDolares(data); // throws if broken
    guardarPref("gastos.dolares", JSON.stringify({ ts: Date.now(), data }));
  } catch { if (!cache && !callado) say("No se pudo bajar la cotización. Escribila a mano.", "err"); }
  if ($("nuevo").open) dibujar();
}

function guardarIngreso(monto) {
  const x = { monto, concepto: $("nota").value.trim() || "Ingreso", fecha: $("fecha").value || hoyIso(), de: P.de, cuenta: conMarca(cuentas(S), P.cuenta, "transferencia", P.de), privado: P.privado && P.de === yo() || undefined }, prev = P.id && S.ingresos.find(i => i.id === P.id);
  for (const k of ["privado", "cuenta"]) if (!x[k]) delete x[k];
  const limpio = ({ privado, cuenta, ...i }) => i;
  const nuevo = P.pend ? { ...ingresoDePendiente(P.pend), ...x } : { id: P.id ?? crypto.randomUUID(), ts: Date.now(), ...x };
  const pendientes = P.pend && { pendientes: S.pendientes.map(p => p.id === P.pend.id ? { ...p, estado: "anotado" } : p) };
  if (!guardar({ ingresos: prev ? S.ingresos.map(i => i.id === P.id ? { ...limpio(i), ...x } : i) : [...S.ingresos.filter(i => i.id !== nuevo.id), nuevo], ...pendientes, ...sinAviso(prev ? { ...x, id: P.id } : nuevo) })) return false;
  const [y, m] = x.fecha.split("-").map(Number);
  say(P.id ? "Ingreso actualizado." : y !== V.y || m - 1 !== V.m ? `Ingreso guardado en ${mesAnio(y, m - 1).toLowerCase()}.` : `Ingreso guardado: ${fmt(monto)}.`);
  return true;
}
function guardarAviso(monto) {
  const p = P.pend, g = { id: `p:${p.id}`, ts: Date.now(), auto: true, ...(p.origen ? { origen: p.origen.slice(0, 40) } : {}), ...(p.hora ? { hora: p.hora } : {}), ...datos(monto) };
  for (const k of Object.keys(g)) if (g[k] === undefined) delete g[k];
  return alResolver({ ...p, comercio: p.comercio || g.nota }, g);
}
$("form").addEventListener("submit", ev => {
  ev.preventDefault();
  if ($("nuevo").classList.contains("closing")) return; // a double tap must not save twice
  const monto = montoValido();
  if (monto == null || !(P.modo === "ingreso" ? guardarIngreso(monto) : P.pend ? guardarAviso(monto) : guardarGasto(datos(monto), P.id))) return;
  limpiar();
  cerrar($("nuevo"));
});
// Copies the expense being edited as a new one dated today, at today's rate if it was in dollars.
$("repetirHoy").onclick = () => {
  if (P.usd && cotizacion(P.casa)) { P.cotizManual = false; dibujar(); }
  $("fecha").value = hoyIso(); $("previas").value = "0"; P.fijada = false; dibujar(); // a new purchase has every installment ahead
  const monto = montoValido();
  if (monto == null || !guardarGasto(datos(monto, hoyIso()), null, true)) return;
  limpiar();
  cerrar($("nuevo"));
};
export const borrarIngreso = id => borrarDe("ingresos", id, x => `Borraste el ingreso de ${fmt(x.monto)}.`);
$("borrarEste").onclick = () => {
  const { id, modo } = P;
  cerrar($("nuevo"));
  if (modo === "ingreso") borrarIngreso(id); else borrarGasto(id);
};
// The app can stay open for days: an empty panel moves on to today.
export const refrescarFecha = () => { if (!$("nuevo").open && !$("monto").value) limpiar(); };
limpiar();

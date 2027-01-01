// What every screen needs to know: the month and the filter being looked at, who is who, and saving with its notices.
import { CAT, MEDIO, otraPersona, parteDe, vista, vistaFijos, movimientosDelMes, resumen, saldo, limitesDe, avisoPresupuesto, estadoPresupuesto, porDia, fijosParaAnotar, parteIngresos } from "./logic.js";
import { tarjetaPara, noLeidos, mesMas } from "./calculos.js";
import { cuentas, conMarca, medioDeIngreso } from "./plata.js";
import { S, ahora, hogar, persona, guardar, pref, guardarPref, meta, leer } from "./almacen.js";
import { $, el, icono, ic, fmt, pesos, usd, fechaCorta, hoyIso, mes, say, cerrar, hoja, deslizable } from "./ui.js";

export const V = { y: ahora().getFullYear(), m: ahora().getMonth(), filtro: pref("gastos.filtro", "todos") };
if (!["todos", "yo", "pareja", "ab"].includes(V.filtro)) V.filtro = "todos";
export const esMesActual = () => V.y === ahora().getFullYear() && V.m === ahora().getMonth();

/* ---------- who is who ---------- */
export const yo = () => S.yo;
export const pareja = () => otraPersona(S.yo);
export const cls = p => p === "ab" ? "co" : p === S.yo ? "yo" : "pa";
export const nombrePareja = () => hogar().nombres[pareja()] || "Pareja";
export const tuPareja = () => hogar().nombres[pareja()] || "tu pareja";
export const nombre = p => p === S.yo ? "Vos" : nombrePareja();
export const deParejaTxt = () => hogar().nombres[pareja()] ? `De ${nombrePareja()}` : "De pareja";
export const inicial = p => (hogar().nombres[p] || (p === S.yo ? "Yo" : "Pareja"))[0].toUpperCase();
export function av(p, extra = "") {
  const foto = p !== "ab" && persona(p).foto;
  return el("span", `av ${cls(p)} ${extra}`, { "aria-hidden": "true", ...(foto ? { style: { backgroundImage: `url("${foto}")` } } : {}) }, foto ? "" : p === "ab" ? `${inicial(S.yo)}+${inicial(pareja())}` : inicial(p));
}
// Whose it is, as faces: one, or the two together when it is shared.
export const caras = (de, clase = "sm") => el("span", "avs", ...(de === "ab" ? [S.yo, pareja()] : [de]).map(p => av(p, clase)));
export const etiqueta = (de, privado) => { const e = caras(de); if (privado) e.prepend(icono("candado")); e.append(el("span", "vh", privado ? "Solo vos" : de === "ab" ? "Compartido" : de === S.yo ? "Mío" : nombrePareja())); return e; };
// The split as this phone's person sees it: `parte` is always the percentage of "a".
export const miParte = parte => S.yo === "a" ? parte : 100 - parte;
// The split a new shared expense gets. The percentage is fixed when it is saved: income loaded later never changes accounts already settled.
export const ingresosDel = fecha => parteIngresos(S.ingresos, Number(fecha.slice(0, 4)), fecha.slice(5, 7) - 1);
export function divisionPara(fecha = hoyIso()) {
  const h = hogar(), parte = h.porIngresos ? ingresosDel(fecha).parte : null;
  return !h.porIngresos ? { parte: h.division } : parte == null ? { parte: 50 } : { parte, porIngresos: true };
}
// Why a split by income is not possible yet, in words; "" when it is.
export function faltaIngreso(fecha = hoyIso()) {
  const i = ingresosDel(fecha), nom = mes(Number(fecha.slice(0, 4)), fecha.slice(5, 7) - 1);
  if (i.parte != null) return "";
  const mio = !i[S.yo], suyo = !i[pareja()];
  return `Falta${mio && suyo ? "n los ingresos de los dos" : mio ? " tu ingreso" : ` el ingreso de ${tuPareja()}`} de ${nom}: queda mitad y mitad.`;
}
export const quien = (f = V.filtro) => ({ todos: "todos", yo: S.yo, pareja: pareja(), ab: "ab" })[f];

// Whose money is being looked at: one button that opens the four options.
export const txtQuien = (f = V.filtro) => ({ todos: "Los dos", yo: "Lo mío", pareja: `Lo de ${tuPareja()}`, ab: "Lo compartido" })[f];
const carasQuien = f => f === "yo" ? caras(S.yo, "") : f === "pareja" ? caras(pareja(), "") : caras("ab", "");
export function elegirQuien(render) {
  hoja("Qué querés ver", () => [el("div", "list", ...[["todos", "Todo lo de ustedes, junto"], ["yo", "Lo tuyo y tu parte de lo compartido"], ["pareja", `Lo de ${tuPareja()} y su parte de lo compartido`], ["ab", "Solo los gastos de los dos"]].map(([f, sub]) =>
    el("button", "fila", { "aria-pressed": String(V.filtro === f), onclick: () => { V.filtro = f; guardarPref("gastos.filtro", f); cerrar($("hoja")); render(); } }, carasQuien(f), el("span", "grow", txtQuien(f), el("span", null, sub)), V.filtro === f ? icono("tilde") : null)))]);
}
export const botonQuien = (render, clase = "quien") => el("button", clase, { onclick: () => elegirQuien(render), "aria-label": `Viendo ${txtQuien().toLowerCase()}. Cambiar` }, clase === "quien" ? carasQuien(V.filtro) : caras(V.filtro === "yo" ? S.yo : V.filtro === "pareja" ? pareja() : "ab"), txtQuien(), icono("abajo"));

// Width of one column of the page: charts are drawn to measure. 1000px is the same number as in style.css.
export const pc = matchMedia("(min-width: 1000px)");
export function anchoColumna() {
  const w = $("pagina").clientWidth || Math.min(560, innerWidth) - 40;
  return pc.matches ? (w - 56) / 2 : w;
}

/* ---------- numbers ---------- */
export const gastosVista = (q = quien()) => vista(S.gastos, q);
export const movs = (q = quien()) => movimientosDelMes(gastosVista(q), V.y, V.m);
export const fijosVista = (q = quien()) => vistaFijos(S.fijos, q);
export const saldoHoy = (gastos = S.gastos, pagos = S.pagos) => { const d = ahora(); return saldo(gastos, pagos, d.getFullYear(), d.getMonth()); };
export const montoVista = g => g.para ? parteDe(g.monto, g, g.para) : g.monto;
export const aFavor = neto => S.yo === "a" ? neto : -neto; // positive: they owe me
export function fraseSaldo(neto) {
  const v = aFavor(neto);
  return v > 0 ? `${nombrePareja()} te debe` : v < 0 ? `Le debés a ${tuPareja()}` : "Están a mano";
}
export const etiquetaCat = id => CAT[id]?.label ?? id;

// Dollar quotes saved on the phone; the "tarjeta" one prices purchases detected in dollars.
export const cotizacion = casa => leer("gastos.dolares", null)?.data?.find?.(x => x.casa === casa)?.venta ?? 0;

const ESTADO = { bien: "Vas bien", cerca: "Cerca del límite", pasado: "Te pasaste" };
export function medida(e, conDia = false) {
  if (!e) return null;
  const pd = conDia ? porDia(e.queda, V.y, V.m, ahora()) : null;
  return el("div", "medida", el("div", `track ${e.estado}`, el("b", null, { style: { width: `${Math.min(100, e.pct * 100)}%` } })),
    el("div", "sub", el("span", `estado ${e.estado}`, ESTADO[e.estado]),
      e.queda >= 0 ? `Quedan ${fmt(e.queda)} de ${fmt(e.limite)}` : `${fmt(-e.queda)} más que el límite de ${fmt(e.limite)}`, pd ? ` · ${fmt(pd)} por día` : ""));
}
export const estadoDe = estadoPresupuesto;

/* ---------- saving ---------- */
const totales = (gastos, y, m) => {
  const r = resumen(movimientosDelMes(gastos, y, m), y, m, ahora());
  return { total: r.total, hormiga: r.hormiga, cat: Object.fromEntries(r.porCat) };
};
// Budget warnings of the month the expense lands in: yours, and the shared ones if it is shared. Most serious first.
export function avisos(antes, g) {
  const [y, m] = mesQueCuenta(g), out = [];
  for (const q of g.de === "ab" ? [S.yo, "ab"] : g.de === S.yo ? [S.yo] : []) {
    const p = limitesDe(S.presupuestos, q), a = totales(vista(antes, q), y, m - 1), d = totales(vista(S.gastos, q), y, m - 1), del = q === "ab" ? " compartido" : "";
    for (const [x, z, l, donde] of [[a.cat[g.cat] ?? 0, d.cat[g.cat] ?? 0, p.cat[g.cat], `en ${etiquetaCat(g.cat)}${del}`], [a.hormiga, d.hormiga, p.hormiga, `de gastos hormiga${del}`], [a.total, d.total, p.total, `del presupuesto${del || " del mes"}`]]) {
      const v = avisoPresupuesto(x, z, l);
      if (v) out.push({ v, donde });
    }
  }
  return out.sort((x, z) => (z.v.tipo === "pasado") - (x.v.tipo === "pasado")).map(({ v, donde }) => v.tipo === "pasado" ? `Te pasaste ${fmt(v.monto)} ${donde}.` : `Te quedan ${fmt(v.monto)} ${donde}.`);
}
export function decir(ok, antes, g, acciones = []) {
  const a = avisos(antes, g);
  say([ok, ...a.slice(0, 2)].join(" "), a.some(x => x.startsWith("Te pasaste")) ? "err" : a.length ? "warn" : "", acciones);
}
// The notice a private expense came from says the same as the expense, so it goes too.
export const sinAviso = g => g.privado && S.pendientes.some(p => `p:${p.id}` === g.id) ? { pendientes: S.pendientes.filter(p => `p:${p.id}` !== g.id) } : {};
// The credit card a purchase goes to, when it can be told without asking.
// And the account the money comes out of, so it stays there whatever accounts are added or deleted later.
export const conTarjeta = g => {
  if (g.medio === "credito") { const tarjeta = tarjetaPara(S.tarjetas, g); return tarjeta ? { ...g, tarjeta } : g; }
  const cuenta = g.cuenta ?? conMarca(cuentas(S), null, g.medio, g.pago);
  return cuenta ? { ...g, cuenta } : g;
};
export const conCuenta = x => { const cuenta = x.cuenta ?? conMarca(cuentas(S), null, medioDeIngreso(x), x.de); return cuenta ? { ...x, cuenta } : x; };
// The month an expense starts to count in: with installments already paid, the one of the next.
const mesQueCuenta = g => mesMas(g.fecha.slice(0, 7), g.previas ?? 0).split("-").map(Number);
export function guardarGasto(datos, id = null, conDeshacer = false) {
  const antes = S.gastos, previo = id && antes.find(g => g.id === id);
  // an expense deleted on the other phone meanwhile comes back with the edit
  const g = { ...(previo || { id: id ?? crypto.randomUUID(), ts: Date.now(), ...conTarjeta(datos) }), ...datos };
  for (const k of Object.keys(g)) if (g[k] === undefined) delete g[k];
  const deshacer = guardar({ gastos: previo ? antes.map(x => x.id === id ? g : x) : [...antes, g], ...sinAviso(g) });
  if (!deshacer) return null;
  const [y, m] = mesQueCuenta(g);
  decir(id ? "Cambios guardados." : y !== V.y || m - 1 !== V.m ? `Guardado en ${mes(y, m - 1)} de ${y}.` : `Guardado: ${fmt(g.monto)} en ${etiquetaCat(g.cat)}.`, antes, g, conDeshacer ? [["Deshacer", deshacer]] : []);
  return g;
}
export function borrarDe(tabla, id, texto) {
  const x = S[tabla].find(r => r.id === id);
  if (!x) return;
  const deshacer = guardar({ [tabla]: S[tabla].filter(r => r.id !== id) });
  if (deshacer) say(texto(x), "", [["Deshacer", deshacer]]);
}
export const borrarGasto = id => borrarDe("gastos", id, g => g.cuotas > 1 ? `Borraste la compra en ${g.cuotas} cuotas.` : `Borraste ${fmt(g.monto)}.`);

export let sinIngresos = []; // fixed expenses just created at half and half because somebody's income was missing
export function aplicarFijos() {
  const r = fijosParaAnotar(S.fijos, S.gastos, meta.borrados?.gastos, ahora(), (y, m) => parteIngresos(S.ingresos, y, m).parte);
  sinIngresos = r.gastos.filter(g => g.porIngresos && ingresosDel(g.fecha).parte == null).map(g => g.nota);
  if (r.fijos.every((f, i) => f === S.fijos[i])) return 0;
  return guardar({ fijos: r.fijos, ...(r.gastos.length ? { gastos: [...S.gastos, ...r.gastos.map(conTarjeta)] } : {}) }, { silenciosas: ["fijos"] }) ? r.gastos.length : 0;
}

/* ---------- comments: which ones this phone already showed ---------- */
const VISTOS = "gastos.comentariosVistos", vistos = new Set(leer(VISTOS, []));
export const sinLeer = () => noLeidos(S.comentarios, S.gastos, vistos, S.yo, ahora().getTime());
export function marcarVistos(lista) {
  const nuevos = lista.filter(c => !vistos.has(c.id));
  for (const c of nuevos) vistos.add(c.id);
  if (nuevos.length) guardarPref(VISTOS, JSON.stringify([...vistos].slice(-1000)));
  return nuevos.length;
}

/* ---------- rows ---------- */
let editar = () => {}, editarCobro = () => {};
export const alEditar = (gasto, ingreso) => { editar = gasto; editarCobro = ingreso; };
// `quitar` adds a button to take it out right there, for the ones nobody was asked about.
export function filaIngreso(x, { quitar = false } = {}) {
  const monto = `+ ${fmt(x.monto)}`, partes = [fechaCorta(x.fecha), quitar ? x.origen : nombre(x.de)].filter(Boolean).join(" · ");
  const boton = el("button", quitar ? "abre" : "fila", { onclick: () => editarCobro(x.id) }, ic("ingreso", "in"), el("span", "grow", el("b", "corta2", x.concepto), el("span", "meta", x.auto && icono("zap", "zap"), el("span", null, x.auto && el("span", "vh", "Se anotó solo. "), partes, x.privado ? " · solo vos" : ""))), el("span", "num", monto));
  return quitar ? el("div", "fila", boton, el("button", "x mini-x", { "aria-label": `Borrar el ingreso ${x.concepto} de ${fmt(x.monto)}`, onclick: () => borrarDe("ingresos", x.id, i => `Borraste el ingreso de ${fmt(i.monto)}.`) }, icono("x"))) : boton;
}
// In the shared list each row says who paid and what each one takes on.
export const reparto = g => { const [mia, suya] = [parteDe(g.monto, g, S.yo), parteDe(g.monto, g, pareja())]; return mia === suya ? `${fmt(mia)}\u00a0c/u` : `vos ${fmt(mia)}, ${nombrePareja()} ${fmt(suya)}`; };
export function fila(g, { fecha = true, detalle = false } = {}) {
  const titulo = g.nota || etiquetaCat(g.cat), partes = [fecha && fechaCorta(g.fecha)];
  if (detalle) {
    partes.push(g.pago === S.yo ? "pagaste" : `pagó ${nombre(g.pago)}`, reparto(g));
    if (g.cuota) partes.push(`cuota ${g.cuota}/${g.cuotas}`);
  } else if (g.para && g.de === "ab") {
    const mia = g.para === S.yo;
    partes.push(`${g.parte === 50 ? (mia ? "tu mitad" : "su mitad") : `${mia ? "tu" : "su"} ${g.para === "a" ? g.parte : 100 - g.parte} %`} de ${fmt(g.entero ?? g.monto)}`);
  } else if (g.pago !== g.de || (!g.para && g.pago !== S.yo)) partes.push(g.pago === S.yo ? "pagaste vos" : `pagó ${nombre(g.pago)}`);
  if (!detalle) {
    if (g.cuota || g.cuotas > 1) partes.push(g.cuota ? `cuota ${g.cuota}/${g.cuotas}` : `${g.cuotas} cuotas`);
    partes.push(g.origen || (MEDIO[g.medio] ?? g.medio));
    if (g.usd) partes.push(`${usd(g.usd)} a ${fmt(g.cotizacion)}`);
    if (g.hormiga) partes.push("hormiga");
    if (g.fijoId) partes.push("fijo");
  }
  const charla = g.de === "ab" ? S.comentarios.filter(c => c.gasto === g.id).length : 0, nuevos = charla ? sinLeer().filter(c => c.gasto === g.id).length : 0;
  const monto = fmt(g.entero != null ? g.monto : montoVista(g));
  const row = el("div", "it", el("button", "edit", { onclick: () => editar(g.id) }, ic(g.cat),
    el("span", "grow", el("b", null, titulo), el("span", "meta", g.auto && icono("zap", "zap"), el("span", null, g.auto && el("span", "vh", "Se anotó solo. "), g.privado && el("span", "vh", "Privado, solo lo ves vos. "), partes.filter(Boolean).join(" · "))), charla > 0 && el("span", `charla ${nuevos ? "nueva" : ""}`, icono("globo"), String(charla), el("span", "vh", nuevos ? ` comentarios, ${nuevos} sin leer` : " comentarios"), nuevos > 0 && el("span", null, { "aria-hidden": "true" }, `· ${nuevos === 1 ? "1 nuevo" : `${nuevos} nuevos`}`))),
    el("span", "am", el("b", "num", monto), detalle ? null : etiqueta(g.de, g.privado))),
  el("button", "del", { "aria-label": `Borrar ${titulo} ${monto}`, onclick: () => borrarGasto(g.id) }, "Borrar"));
  deslizable(row, () => borrarGasto(g.id));
  return row;
}
export function grande(n, clase = "", f = pesos) {
  const [, signo, t] = /^(\D*?)\s?(\d.*)$/.exec(f(Math.abs(n)));
  return el("span", `big num ${clase}`, { style: { "--n": t.length + signo.length * .5 + 1 } }, el("i", null, signo), `${n < 0 ? "−" : ""}${t}`);
}
export const seccion = (titulo, accion, alTocar) => el("div", "sec", el("h2", null, titulo), alTocar ? el("button", "link", { onclick: alTocar }, accion) : accion && el("span", "num", accion));

// The inbox of detected expenses: what each notice turns into, rules per merchant, and what the app learns from past answers.
// Pure, no DOM: tested by bandeja.test.mjs.
import { parsearAviso, taparCodigos, claveComercio, buscarDuplicado, separarDuplicados } from "./avisos.js";
import { CATS, parteCuota, sugerirCategoria } from "./logic.js";

const pad = n => String(n).padStart(2, "0");
const plano = s => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// Common Argentine merchants, only used while there is no history of your own. [category, words at the start of the merchant's name]
const RUBROS = [
  ["super", "coto|dia|carrefour|jumbo|disco|vea|chango mas|changomas|la anonima|makro|diarco|vital|supermercado|super|verduleria|carniceria"],
  ["transporte", "ypf|shell|axion|puma|uber|cabify|didi|sube|autopista|ausa|estacionamiento|telepase"],
  ["delivery", "rappi|pedidosya|pedidos ya"],
  ["cafe", "cafe|starbucks|havanna|bonafide"],
  ["comida", "mcdonald|burger|mostaza|pizzeria|panaderia|restaurant|resto|parrilla|heladeria"],
  ["kiosco", "kiosco|maxikiosco|drugstore|open 25"],
  ["salud", "farmacity|farmacia|osde|swiss medical|galeno|optica"],
  ["suscripciones", "netflix|spotify|disney|hbo|max|youtube|apple|icloud|google|openai|amazon prime|flow"],
  ["servicios", "edenor|edesur|metrogas|naturgy|aysa|personal|movistar|claro|telecentro|fibertel|camuzzi|litoral gas|epec"],
  ["ropa", "zara|dexter|adidas|nike|renner"],
  ["hogar", "easy|sodimac|fravega|garbarino|musimundo"],
].map(([cat, s]) => [cat, new RegExp(`^(?:${s})(?: |$|s\\b)`)]);

// Your own history first, then the list above, and "otros" when nothing matches.
export function categoriaDe(gastos, comercio) {
  const propia = sugerirCategoria(gastos, comercio);
  if (propia) return propia;
  const k = plano(comercio), id = k && RUBROS.find(([, re]) => re.test(k))?.[0];
  return id && CATS.some(([c]) => c === id) ? id : "otros";
}

// Everything a new notice could be repeating. An installment purchase counts once per installment, because statements list each one.
// Expenses that came from the inbox are left out: their inbox record keeps the merchant and date as they arrived
// (except a purchase in installments, where it is the expense that knows every installment).
export function yaAnotados(gastos, todos) {
  const pendientes = todos.filter(p => p.tipo !== "ingreso");
  const out = [], enCuotas = new Set(gastos.filter(g => g.cuotas > 1).map(g => g.id));
  const enBandeja = new Set(pendientes.filter(p => p.leido).map(p => `p:${p.id}`)); // each phone only gets the notices of its person
  for (const g of gastos) {
    if (enBandeja.has(g.id) && !(g.cuotas > 1)) continue;
    const base = { id: g.id, moneda: g.usd ? "USD" : "ARS", fecha: g.fecha, hora: g.hora, comercio: g.nota || "" };
    if (g.cuotas > 1) for (let k = 0; k < g.cuotas; k++) out.push({ ...base, monto: parteCuota(g.monto, g.cuotas, k), cuotas: { nro: k + 1, total: g.cuotas } });
    else out.push({ ...base, monto: g.usd ?? g.monto });
  }
  for (const p of pendientes) if (p.leido && !enCuotas.has(`p:${p.id}`)) out.push({ id: p.id, monto: p.monto, moneda: p.moneda, fecha: p.fecha, hora: p.hora, comercio: p.comercio, texto: p.texto, cuotas: p.cuotas });
  return out;
}

// The same for money that came in. Settlements count too: the couple's transfer may already be registered by hand.
export function yaCobrados({ ingresos = [], pagos = [], pendientes = [] }, persona) {
  const cobros = pendientes.filter(p => p.leido && p.tipo === "ingreso" && p.pago === persona), enBandeja = new Set(cobros.map(p => `p:${p.id}`));
  return [...cobros.map(p => ({ id: p.id, monto: p.monto, moneda: p.moneda, fecha: p.fecha, hora: p.hora, comercio: p.comercio, texto: p.texto })),
    ...ingresos.filter(x => x.de === persona && !enBandeja.has(x.id)).map(x => ({ id: x.id, monto: x.monto, moneda: "ARS", fecha: x.fecha, hora: x.hora, comercio: x.concepto === "Ingreso" ? "" : x.concepto })),
    ...pagos.filter(x => x.de !== persona && !enBandeja.has(x.id)).map(x => ({ id: x.id, monto: x.monto, moneda: "ARS", fecha: x.fecha, comercio: "" }))];
}

const datosDe = mov => ({ leido: true, monto: mov.monto, moneda: mov.moneda, comercio: mov.comercio, fecha: mov.fecha, hora: mov.hora,
  medio: mov.medio, origen: mov.origen, cuotas: mov.cuotas, tipo: mov.tipo, ...(mov.cobro ? { cobro: mov.cobro } : {}) });

// A notice as it arrived becomes an inbox record. One without a date happened the day it was received.
export function leerPendiente(p, gastos, pendientes, entro = {}) {
  const dia = new Date(p.recibido || Date.now()), mov = parsearAviso(p.texto, dia);
  if (!mov.fecha) mov.fecha = iso(dia);
  const dup = mov.monto ? buscarDuplicado({ ...mov, texto: p.texto }, mov.tipo === "ingreso"
    ? yaCobrados({ ...entro, pendientes: pendientes.filter(x => x.id !== p.id) }, p.pago) : yaAnotados(gastos, pendientes.filter(x => x.id !== p.id))) : null;
  return { ...p, texto: mov.tipo === "desconocido" ? taparCodigos(p.texto) : p.texto, ...datosDe(mov), ...(dup ? { posible: { id: dup.con.id, nivel: dup.nivel, comercio: dup.con.comercio || "", fecha: dup.con.fecha } } : {}) };
}

export const nuevoPendiente = (texto, pago, via, ahora = Date.now()) =>
  ({ id: crypto.randomUUID(), texto: String(texto).slice(0, 2000), pago, estado: "pendiente", via, recibido: ahora });

// Statement rows for the inbox: exact repeats stay out and are counted; doubtful ones go in with a warning.
export function pendientesDeResumen(movs, pago, gastos, pendientes, ahora = Date.now(), entro = {}) {
  const partes = [separarDuplicados(movs.filter(m => m.tipo !== "ingreso"), yaAnotados(gastos, pendientes)), separarDuplicados(movs.filter(m => m.tipo === "ingreso"), yaCobrados({ ...entro, pendientes }, pago))];
  return { repetidos: partes.flatMap(x => x.repetidos), pendientes: partes.flatMap(x => x.nuevos).map(({ posible, ...mov }) => ({ ...nuevoPendiente(mov.texto, pago, "resumen", ahora), ...datosDe(mov), fecha: mov.fecha ?? iso(new Date(ahora)),
    ...(posible ? { posible: { id: posible.id, nivel: "posible", comercio: posible.comercio || "", fecha: posible.fecha } } : {}) })) };
}

// Shared rules work for whoever paid; a personal one only for the person who made it. Your own rule goes first.
export function reglaPara(reglas, p) {
  const k = claveComercio(p.comercio);
  if (!k) return null;
  const con = reglas.filter(r => r.clave === k && r.tipo !== "ingreso");
  return con.find(r => r.persona === p.pago) ?? con.find(r => r.de === "ab") ?? null;
}

export const nuevaRegla = (comercio, persona, de, parte) => {
  const clave = claveComercio(comercio);
  return { id: `${persona}|${clave}`, clave, nombre: comercio, persona, de, ...(de === "ab" && parte != null ? { parte } : {}) };
};

// How earlier expenses at this merchant were assigned, when they agree: { de, veces }.
export function costumbre(gastos, comercio, pago) {
  const k = claveComercio(comercio);
  if (!k) return null;
  const mismos = gastos.filter(g => !g.fijoId && g.pago === pago && g.nota && claveComercio(g.nota.replace(/ · cuota .*$/, "")) === k)
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.ts - a.ts);
  if (!mismos.length) return null;
  const n = mismos.findIndex(g => g.de !== mismos[0].de), veces = n < 0 ? mismos.length : n;
  return { de: mismos[0].de, veces };
}

// Three answers in a row that agree make a rule.
export const VECES_PARA_REGLA = 3;

// Can it be saved without asking? Only a plain purchase with a merchant and no sign of being repeated.
const directo = (p, cotizacion) => p.tipo === "consumo" && p.monto > 0 && !!p.comercio && !p.posible && (p.moneda !== "USD" || cotizacion > 0);

// An installment from a statement carries the purchase date; it is paid nro - 1 months later, like the app's own installments.
function fechaDePago(p) {
  if (!(p.cuotas?.nro > 1)) return p.fecha;
  const [y, m, d] = p.fecha.split("-").map(Number), mes = new Date(y, m - 1 + p.cuotas.nro - 1, 1);
  const ultimo = new Date(mes.getFullYear(), mes.getMonth() + 1, 0).getDate();
  return iso(new Date(mes.getFullYear(), mes.getMonth(), Math.min(d, ultimo)));
}

// "30.000 en 3 cuotas" is told once, so it is saved as one purchase in 3; a statement lists each installment on its own.
export const compraEnCuotas = p => p.cuotas?.nro === 1 && p.cuotas.total > 1 && p.via !== "resumen" ? p.cuotas.total : 0;
export const totalDe = p => Math.round(p.monto * (compraEnCuotas(p) || 1) * 100) / 100;
export const notaDe = p => (p.comercio || "").slice(0, 60) + (p.cuotas && !compraEnCuotas(p) ? ` · cuota ${p.cuotas.nro}/${p.cuotas.total}` : "");

// The id comes from the inbox record, so resolving it on two phones at once still leaves a single expense.
export function gastoDePendiente(p, { de, parte = 50, porIngresos = false, cat, hormiga, cotizacion = 0, tipoDolar = "tarjeta", ts = Date.now() }) {
  const usd = p.moneda === "USD";
  if (!(p.monto > 0) || (usd && !(cotizacion > 0))) return null;
  return {
    id: `p:${p.id}`, ts,
    monto: usd ? Math.round(totalDe(p) * cotizacion * 100) / 100 : totalDe(p),
    ...(usd ? { usd: totalDe(p), cotizacion, tipoDolar } : {}),
    cat, medio: compraEnCuotas(p) ? "credito" : p.medio || "debito", cuotas: compraEnCuotas(p) || 1,
    nota: notaDe(p),
    fecha: fechaDePago(p), hormiga: !!hormiga,
    de, pago: p.pago, ...(de === "ab" ? { parte, ...(porIngresos ? { porIngresos } : {}) } : {}),
    auto: true, ...(p.origen ? { origen: p.origen.slice(0, 40) } : {}), ...(p.hora ? { hora: p.hora } : {}),
  };
}

// ---------- Money that comes in ----------

// "Don't note what comes from this sender". It lives with the other rules, so it syncs and goes in the backup.
export const reglaIgnorar = (remitente, persona) => {
  const clave = claveComercio(remitente);
  return { id: `${persona}|cobro|${clave}`, clave, nombre: remitente, persona, de: "no", tipo: "ingreso" };
};

// Does this sender look like that person? The saved name is usually short ("Sol") and the bank writes the full one, in any order.
// A single name also matches as a beginning ("Ale", "ALEJANDRO"): a wrong match only means the app asks.
export function esPersona(remitente, nombre) {
  const partes = s => plano(s).split(/[^\p{L}\d]+/u).filter(Boolean), r = partes(remitente), n = partes(nombre).filter(x => x.length > 1);
  if (!n.some(x => x.length > 2)) return false;
  return n.length > 1 ? n.every(x => r.includes(x)) : r.some(x => x.startsWith(n[0]));
}

const POCO = .05; // how far from the debt an amount can be and still look like its payment

// Why income has to be looked at instead of being noted by itself; "" when it is clear, "ignorar" when there is a rule against it.
// mio, suyo: names of who received it and of the other person. deuda: what the other one owes them right now.
export function motivoCobro(p, { mio = "", suyo = "", alias = "", deuda = 0, reglas = [] } = {}) {
  const clave = claveComercio(p.comercio);
  if (clave && reglas.some(r => r.tipo === "ingreso" && r.persona === p.pago && r.clave === clave)) return "ignorar";
  if (!(p.monto > 0)) return "monto";
  if (p.moneda === "USD") return "dolares";
  if (p.cobro === "propia") return "propia";
  const sueldo = p.comercio === "Sueldo";
  if (esPersona(p.comercio, suyo) || (alias && plano(p.texto).includes(plano(alias))) || (!sueldo && p.cobro !== "prestamo" && deuda > 0 && Math.abs(p.monto - deuda) <= Math.max(1, deuda * POCO))) return "pareja";
  if (esPersona(p.comercio, mio)) return "propia";
  if (p.cobro !== "claro") return p.cobro === "prestamo" ? "prestamo" : "dudoso";
  return p.posible ? "repetido" : "";
}

// The id comes from the notice, like the expenses, so two phones never save it twice. `auto`: nobody was asked.
export const ingresoDePendiente = (p, { auto = false, privado = false, ts = Date.now() } = {}) => ({ id: `p:${p.id}`, ts, monto: p.monto, concepto: (p.comercio || "Ingreso").slice(0, 40), fecha: p.fecha, de: p.pago,
  ...(auto ? { auto } : {}), ...(privado ? { privado } : {}), ...(p.origen ? { origen: p.origen.slice(0, 40) } : {}), ...(p.hora ? { hora: p.hora } : {}) });

// New notices against the rules: what is saved straight away and what waits for an answer.
export function repartir(entrantes, { gastos, reglas, division = () => ({ parte: 50 }), cotizacion = 0, esHormiga = () => false, cobros = null, ts = Date.now() }) {
  // cobros: { solos: note them without asking, privado: whose are saved as private, de: person => what motivoCobro needs to know }
  const nuevos = [], ingresos = [], pendientes = entrantes.map(p => {
    if (p.tipo === "ingreso" && p.estado === "pendiente") {
      const m = motivoCobro(p, cobros?.de(p.pago));
      if (m === "ignorar") return { ...p, estado: "descartado" };
      if (m || !cobros?.solos) return p;
      ingresos.push(ingresoDePendiente(p, { auto: true, privado: cobros.privado === p.pago, ts }));
      return { ...p, estado: "anotado", solo: true };
    }
    const r = directo(p, cotizacion) ? reglaPara(reglas, p) : null;
    if (!r) return p;
    const cat = categoriaDe(gastos, p.comercio);
    nuevos.push(gastoDePendiente(p, { de: r.de, ...(r.parte != null ? { parte: r.parte } : division(fechaDePago(p))), cat, hormiga: esHormiga(cat), cotizacion, ts }));
    return { ...p, estado: "anotado", solo: true };
  });
  return { gastos: nuevos, ingresos, pendientes };
}

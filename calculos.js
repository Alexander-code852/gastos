// Pure logic of cards, due dates, trips, comments, the month's summary and what is said or linked. No DOM: tested by calculos.test.mjs.
import { CASAS_DOLAR, movimientosDelMes, parteCuota, parteDe, parseMonto, resumenCompartido, compararCategorias, serieMensual, saldo, otraPersona } from "./logic.js";
import { categoriaDe } from "./bandeja.js";

const pad = n => String(n).padStart(2, "0");
const round2 = n => Math.round(n * 100) / 100;
const suma = (l, f = x => x.monto) => round2(l.reduce((s, x) => s + f(x), 0));
const isoDe = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/* ---------- months and days ---------- */
export const mesDe = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
export function mesMas(k, n) { const [y, m] = k.split("-").map(Number); return mesDe(new Date(y, m - 1 + n, 1)); }
// Day 31 is the last one in shorter months.
export function diaDe(k, dia) { const [y, m] = k.split("-").map(Number); return `${k}-${pad(Math.min(dia, new Date(y, m, 0).getDate()))}`; }
export const diasEntre = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5);

/* ---------- credit cards ---------- */
// Month in which a purchase of that date is due: its statement closes on `cierre`, and is paid on the next `vence` day.
export function mesDelResumen(t, fecha) {
  const k = fecha.slice(0, 7), cierra = fecha <= diaDe(k, t.cierre) ? k : mesMas(k, 1);
  return t.vence > t.cierre ? cierra : mesMas(cierra, 1);
}
export const cierreDe = (t, k) => diaDe(t.vence > t.cierre ? k : mesMas(k, -1), t.cierre);

// Every statement with something in it, by due month. Installment 1 goes in the first one, 2 in the next, and so on.
export function resumenesDe(t, gastos) {
  const out = new Map();
  for (const g of gastos) {
    if (g.tarjeta !== t.id) continue;
    const n = g.cuotas > 1 ? g.cuotas : 1, k0 = mesDelResumen(t, g.fecha);
    for (let i = n > 1 ? g.previas || 0 : 0; i < n; i++) {
      const k = mesMas(k0, i), monto = n > 1 ? parteCuota(g.monto, n, i) : g.monto;
      if (!out.has(k)) out.set(k, []);
      out.get(k).push({ ...g, monto, cuota: n > 1 ? i + 1 : 0 });
    }
  }
  return [...out].sort(([a], [b]) => a.localeCompare(b)).map(([k, lineas]) => ({ k, vence: diaDe(k, t.vence), cierra: cierreDe(t, k), total: suma(lineas), lineas: lineas.sort((a, b) => b.fecha.localeCompare(a.fecha) || b.ts - a.ts), pagado: !!t.pagados?.includes(k) }));
}
// The one to pay next, and the ones after it. One that was due long ago and never marked is taken as paid.
export function resumenesPorVenir(t, gastos, hoy) {
  const h = isoDe(hoy), desde = t.ts ? isoDe(new Date(t.ts)) : h;
  return resumenesDe(t, gastos).filter(r => !r.pagado && (r.vence >= h || (r.vence >= desde && diasEntre(r.vence, h) <= 31)));
}
// Which card a purchase was made with: the last 4 digits in the notice, or the only card its payer has.
export function tarjetaPara(tarjetas, g) {
  if (g.medio !== "credito") return undefined;
  const suyas = tarjetas.filter(t => t.de === g.pago), num = /(\d{4})\D*$/.exec(g.origen ?? "")?.[1];
  if (num && suyas.some(t => t.ultimos)) return suyas.find(t => t.ultimos === num)?.id ?? (suyas.length === 1 && !suyas[0].ultimos ? suyas[0].id : undefined);
  return suyas.length === 1 ? suyas[0].id : undefined;
}
export const sinTarjeta = (gastos, t) => gastos.filter(g => g.medio === "credito" && g.pago === t.de && !g.tarjeta);

/* ---------- due dates ---------- */
const estadoDe = n => n < 0 ? "vencido" : n === 0 ? "hoy" : n === 1 ? "manana" : "pronto";
// What has to be paid by hand in the next days, and what was left unpaid, oldest first.
export function vencimientos({ fijos, gastos, tarjetas }, hoy, dias = 10) {
  const h = isoDe(hoy), k = mesDe(hoy), pagados = new Set(gastos.map(g => g.id)), out = [];
  const sumar = x => { const faltan = diasEntre(h, x.fecha); if (faltan <= dias) out.push({ ...x, faltan, estado: estadoDe(faltan) }); };
  for (const f of fijos) if (f.aPagar) for (const mes of [mesMas(k, -1), k, mesMas(k, 1)]) {
    if (mes <= f.ultimoMes || f.saltados?.includes(mes) || pagados.has(`${f.id}:${mes}`)) continue;
    sumar({ tipo: "fijo", id: f.id, nombre: f.nombre, monto: f.monto, pago: f.pago, de: f.de, cat: f.cat, mes, fecha: diaDe(mes, f.dia) });
  }
  for (const t of tarjetas) for (const r of resumenesPorVenir(t, gastos, hoy)) sumar({ tipo: "tarjeta", id: t.id, nombre: t.nombre, monto: r.total, pago: t.de, de: t.de, mes: r.k, fecha: r.vence });
  return out.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.nombre.localeCompare(b.nombre));
}
// The expense that marks a fixed one as paid. Its id is the one the automatic ones use, so it can never be noted twice.
export const gastoDeFijo = (f, mes, { monto, fecha, pago = f.pago, parte = f.parte }, ts = Date.now()) => ({ id: `${f.id}:${mes}`, fijoId: f.id, monto, cat: f.cat, medio: f.medio, cuotas: 1, nota: f.nombre, fecha, hormiga: false, ts, de: f.de, pago,
  ...(f.de === "ab" ? { parte: parte ?? 50, ...(f.porIngresos ? { porIngresos: true } : {}) } : {}) });

/* ---------- trips ---------- */
export const viajesEn = (viajes, fecha) => viajes.filter(v => v.desde <= fecha && fecha <= v.hasta);
// A trip counts what was bought for it, whole: installments are how it is paid, not what it cost.
export function resumenViaje(v, gastos, hoy) {
  const movs = gastos.filter(g => g.viaje === v.id).sort((a, b) => b.fecha.localeCompare(a.fecha) || b.ts - a.ts), total = suma(movs), h = isoDe(hoy), acc = {};
  for (const g of movs) acc[g.cat] = round2((acc[g.cat] ?? 0) + g.monto);
  const de = f => ({ a: suma(movs, g => f(g, "a")), b: suma(movs, g => f(g, "b")) }), dias = diasEntre(v.desde, v.hasta) + 1;
  return { movs, total, dias, porDia: total / dias, porCat: Object.entries(acc).sort((a, b) => b[1] - a[1]), pago: de((g, p) => g.pago === p ? g.monto : 0), toca: de((g, p) => parteDe(g.monto, g, p)),
    estado: h < v.desde ? "antes" : h > v.hasta ? "despues" : "durante", faltan: diasEntre(h, v.desde), queda: v.presupuesto > 0 ? round2(v.presupuesto - total) : null };
}
// Expenses of those days that could belong to the trip: nothing fixed, and not already in another one.
export const deEsasFechas = (v, gastos) => gastos.filter(g => !g.viaje && !g.fijoId && v.desde <= g.fecha && g.fecha <= v.hasta);

/* ---------- comments ---------- */
export const hilo = (comentarios, gasto) => comentarios.filter(c => c.gasto === gasto).sort((a, b) => a.ts - b.ts || a.id.localeCompare(b.id));
// Only what the other one wrote in the last month: a phone that starts over does not light up with old talk.
export function noLeidos(comentarios, gastos, vistos, yo, ahora) {
  const sirven = new Set(gastos.filter(g => g.de === "ab").map(g => g.id));
  return comentarios.filter(c => c.de !== yo && !vistos.has(c.id) && ahora - c.ts < 30 * 864e5 && sirven.has(c.gasto));
}

/* ---------- findings ---------- */
const variable = movs => movs.filter(g => !g.fijoId && !g.cuota);
// Two or three things worth saying about a month, only from numbers: what, how much and against what, never why.
// The current month is compared up to the same day, and not before the 10th. Fixed expenses and installments are left out.
export function hallazgos(gastos, y, m, hoy = new Date()) {
  const actual = y === hoy.getFullYear() && m === hoy.getMonth(), dia = actual ? hoy.getDate() : 31;
  if ((actual && dia < 10) || y * 12 + m > hoy.getFullYear() * 12 + hoy.getMonth()) return [];
  const movsDe = i => { const d = new Date(y, m - i, 1); return variable(movimientosDelMes(gastos, d.getFullYear(), d.getMonth())).filter(g => Number(g.fecha.slice(8)) <= dia); };
  const este = movsDe(0), total = suma(este), antes = [1, 2, 3].map(movsDe).filter(l => l.length >= 3), out = [];
  if (este.length < 5 || total <= 0) return [];
  const porCat = movs => { const acc = {}; for (const g of movs) { const x = acc[g.cat] ??= { monto: 0, n: 0 }; x.monto += g.monto; x.n++; } return acc; };
  const hoyCat = porCat(este), antesCat = antes.map(porCat), cats = new Set([...Object.keys(hoyCat), ...antesCat.flatMap(Object.keys)]);
  if (antes.length >= 2) for (const cat of cats) {
    const x = hoyCat[cat] ?? { monto: 0, n: 0 }, prom = antesCat.reduce((s, c) => s + (c[cat]?.monto ?? 0), 0) / antes.length, n = antesCat.reduce((s, c) => s + (c[cat]?.n ?? 0), 0), dif = x.monto - prom;
    if (!prom || x.n + n < 4 || antesCat.filter(c => c[cat]).length < 2 || Math.abs(dif) < total * .05 || Math.abs(dif) / prom < .2) continue;
    if (dif > 0 && x.n < 2) continue; // one big purchase is not a habit
    const [c1, c2, c3] = antesCat.map(c => c[cat]?.monto ?? 0);
    if (dif > 0 && antes.length === 3 && c3 > 0 && c2 > c3 * 1.05 && c1 > c2 * 1.05 && x.monto > c1 * 1.05) out.push({ tipo: "racha", cat, meses: 3, monto: round2(x.monto), peso: dif * 1.2 });
    else out.push({ tipo: dif > 0 ? "sube" : "baja", cat, pct: Math.round(Math.abs(dif) / prom * 100), dif: round2(Math.abs(dif)), meses: antes.length, peso: Math.abs(dif) });
  }
  const hormiga = este.filter(g => g.hormiga), sh = suma(hormiga);
  if (hormiga.length >= 5 && sh >= total * .1) out.push({ tipo: "hormiga", n: hormiga.length, monto: sh, promedio: round2(sh / hormiga.length), peso: sh * .5 });
  if (antes.length === 3 && !actual) { const t = antes.map(l => suma(l)); if (t.every(v => total < v * .95)) out.push({ tipo: "menor", monto: round2(Math.min(...t) - total), peso: total }); }
  return out.sort((a, b) => b.peso - a.peso).slice(0, 3).map(({ peso, ...x }) => x);
}

/* ---------- the month of the two ---------- */
// The same figures on both phones: what somebody keeps private is left out for everybody.
export function resumenDelMes({ gastos, pagos, metas, aportes }, y, m) {
  const vis = gastos.filter(g => !g.privado), movs = movimientosDelMes(vis, y, m), [prev] = serieMensual(vis, y, m - 1, 1), total = suma(movs), c = resumenCompartido(vis, y, m), k = `${y}-${pad(m + 1)}`;
  const comp = prev.total ? compararCategorias(vis, y, m).filter(r => Math.abs(r.delta) >= Math.max(1, total * .01)) : [], toca = p => suma(movs, g => parteDe(g.monto, g, p));
  const deMetas = aportes.filter(x => x.fecha.startsWith(k)).map(x => ({ ...x, usd: metas.find(g => g.id === x.meta)?.moneda === "USD", nombre: metas.find(g => g.id === x.meta)?.nombre })).filter(x => x.nombre);
  return { total, anterior: prev.total, pct: prev.total ? Math.round((total - prev.total) / prev.total * 100) : null, toca: { a: toca("a"), b: toca("b") }, compartido: c.total, pago: c.pago, leToca: c.toca,
    puso: c.pago.a === c.pago.b ? null : c.pago.a > c.pago.b ? "a" : "b", suben: comp.filter(r => r.delta > 0).sort((a, b) => b.delta - a.delta).slice(0, 3), bajan: comp.filter(r => r.delta < 0).sort((a, b) => a.delta - b.delta).slice(0, 3),
    hormiga: suma(movs.filter(g => g.hormiga)), hormigaN: movs.filter(g => g.hormiga).length, metas: { pesos: suma(deMetas.filter(x => !x.usd)), usd: suma(deMetas.filter(x => x.usd)), nombres: [...new Set(deMetas.map(x => x.nombre))] },
    saldo: saldo(vis, pagos, y, m).neto, movs: movs.length };
}

/* ---------- typed in an address or said out loud ---------- */
const plano = s => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const MONTO_MAX = 1e10;
// ?monto=4800&nota=Café&de=compartido&tipo=ingreso&guardar=1, or ?anotar=4.800 en café. null when there is nothing to load.
export function leerEnlace(q, yo, nombres = {}) {
  const dicho = q.get("anotar");
  if (dicho) { const d = leerDicho(dicho, yo, nombres); return d ? { ...d, guardar: q.get("guardar") === "1" && d.monto > 0 } : null; }
  if (q.get("nuevo")) return { tipo: q.get("nuevo") === "ingreso" ? "ingreso" : "gasto", guardar: false };
  if (!q.has("monto") && !q.has("nota")) return null;
  const monto = parseMonto(q.get("monto")), de = plano(q.get("de")).trim(), tipo = q.get("tipo") === "ingreso" ? "ingreso" : "gasto", nota = (q.get("nota") ?? "").trim().slice(0, 80), quien = duenoDe(de, yo, nombres);
  return { tipo, ...(monto > 0 && monto < MONTO_MAX ? { monto } : {}), nota, de: tipo === "ingreso" && quien === "ab" ? yo : quien, ...(tipo === "gasto" && nota ? { cat: categoriaDe([], nota) } : {}), guardar: q.get("guardar") === "1" && monto > 0 && monto < MONTO_MAX };
}
function duenoDe(txt, yo, nombres) {
  const otro = plano(nombres[otraPersona(yo)]).trim();
  return /^(compartido|los dos|ambos|nuestro|ab)$/.test(txt) ? "ab" : txt && (/^(pareja|suyo)$/.test(txt) || txt === otro) ? otraPersona(yo) : yo;
}
// "4.800 en café compartido", "gasté 12 mil en nafta", "cobré 50.000 de Juan". What is not understood is left in the note, never lost.
export function leerDicho(texto, yo, nombres = {}) {
  let t = ` ${String(texto ?? "").replace(/\s+/g, " ").trim().slice(0, 200)} `;
  const quitar = re => { const m = re.exec(plano(t)); if (!m) return null; t = t.slice(0, m.index) + " " + t.slice(m.index + m[0].length); return m; };
  t = t.normalize("NFC"); // one character per letter, so positions in the plain copy match
  if (!t.trim()) return null;
  quitar(/^ (?:anotar|anotame|anota|cargar|cargame|carga)(?: un gasto| un ingreso)?(?: de)? ?:? /);
  const ingreso = !!quitar(/^ (?:cobre|me pagaron|me transfirieron|ingreso|entraron|entro)(?: de)? /);
  if (!ingreso) quitar(/^ (?:gaste|pague|compre|gasto)(?: de)? /);
  // The amount: digits, with "mil", "lucas" or "millones" after them.
  let monto = NaN;
  const n = /(?:^|[\s$])(\d[\d.]*(?:,\d{1,2})?)(?: ?(mil|lucas|luca|k|millones|millon|palos|palo)(?: (\d{3})(?= ))?)?(?: ?pesos)?(?=[\s,.;:]|$)/.exec(plano(t)) ?? /( )(mil)(?= )/.exec(plano(t));
  if (n) {
    const base = n[1].trim() ? parseMonto(n[1].replace(/\.$/, "")) : 1, x = !n[2] ? 1 : /^mill|^palo/.test(n[2]) ? 1e6 : 1000;
    monto = round2(base * x + (n[3] && x === 1000 ? Number(n[3]) : 0));
    t = `${t.slice(0, n.index)} ${t.slice(n.index + n[0].length)}`;
  }
  let de = yo;
  const otro = plano(nombres[otraPersona(yo)]).trim().replace(/[^a-z0-9 ]/g, "");
  if (quitar(/ (?:es |va )?(?:compartido|compartida|entre los dos|de los dos|a medias)(?=[ ,.;])/)) { de = "ab"; if (otro) quitar(new RegExp(` con ${otro}(?=[ ,.;])`)); }
  else if (quitar(/ (?:es |va )?(?:de|para) mi pareja(?=[ ,.;])/) || (!ingreso && otro && quitar(new RegExp(` (?:es )?de ${otro} (?=$)`)))) de = otraPersona(yo);
  else quitar(/ (?:es |va )?(?:mio|mia|para mi)(?=[ ,.;])/);
  const usd = !!quitar(/ (?:dolares|dolar|usd|u\$s)(?=[ ,.;])/);
  const nota = t.replace(/\s+/g, " ").trim().replace(/^[,.;:\s]*(?:(?:en|de|por|para)\s+(?:(?:el|la|los|las|un|una)\s+)?)?/i, "").replace(/[,.;:\s]+$/, "").slice(0, 80), bien = nota ? nota[0].toUpperCase() + nota.slice(1) : "";
  if (!(monto > 0) && !bien) return null;
  return { tipo: ingreso ? "ingreso" : "gasto", ...(monto > 0 && monto < MONTO_MAX ? { monto } : {}), ...(usd ? { usd: true } : {}), nota: bien, de: ingreso && de === "ab" ? yo : de, ...(ingreso ? {} : { cat: categoriaDe([], bien) }) };
}
// What the Siri shortcut sends starts with this word, so it is never mistaken for a notice from the bank.
export const esDicho = texto => /^\s*anotar\s*:/i.test(texto ?? "");

/* ---------- goals in dollars ---------- */
export const CASAS_META = CASAS_DOLAR.filter(([c]) => c !== "tarjeta");
export const aDolares = (pesos, cotizacion) => pesos > 0 && cotizacion > 0 ? round2(pesos / cotizacion) : NaN;

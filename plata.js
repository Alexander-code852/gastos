// Pure logic of money: accounts, what is free until payday, what is coming, and whether something can be bought. No DOM: tested by plata.test.mjs.
// Accounts, transfers, the shopping list and each one's payday live in the `ajustes` list, told apart by their id ("cuenta|…", "traspaso|…",
// "compra|…", "plan|a"). That list already travels between the phones, and an older version leaves ids it does not know alone.
import { movimientosDelMes, parteCuota, gastoVariable, fijoActivo } from "./logic.js";
import { mesDe, mesMas, diaDe, diasEntre, vencimientos } from "./calculos.js";

const pad = n => String(n).padStart(2, "0");
const round2 = n => Math.round(n * 100) / 100;
const suma = (l, f = x => x.monto) => round2(l.reduce((s, x) => s + f(x), 0));
const isoDe = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const plano = s => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const masDias = (f, n) => { const [y, m, d] = f.split("-").map(Number); return isoDe(new Date(y, m - 1, d + n)); };
const personasDe = quien => quien === "a" || quien === "b" ? [quien] : ["a", "b"];

const extra = tipo => S => S.ajustes.filter(x => x.id.startsWith(`${tipo}|`));
// A deleted account stays written down with the moment it was deleted, so what went through it does not fall on another one.
const todasLasCuentas = extra("cuenta");
export const cuentas = S => todasLasCuentas(S).filter(c => !c.borrada);
export const traspasos = extra("traspaso"), compras = extra("compra");
export const planDe = (S, p) => S.ajustes.find(x => x.id === `plan|${p}`);

/* ---------- accounts ---------- */
const SIRVE = { efectivo: ["efectivo"], mp: ["mp"], debito: ["banco", "mp"], transferencia: ["banco", "mp"] };
// Accounts a payment could have come out of, the likeliest first. Credit takes nothing out until the statement is paid.
export function cuentasPara(lista, medio, persona) {
  const orden = SIRVE[medio] ?? [];
  return lista.filter(c => orden.includes(c.tipo) && (c.de === persona || c.de === "ab"))
    .sort((a, b) => orden.indexOf(a.tipo) - orden.indexOf(b.tipo) || (a.de === "ab") - (b.de === "ab") || nacio(a) - nacio(b) || a.id.localeCompare(b.id));
}
// `desde` moves every time the balance is adjusted; `creada` does not, so the usual account stays the usual one.
const nacio = c => c.creada ?? c.desde;
// An account only its owner sees is written with a mark: the other phone does not have it, and must not take the money out of a different one.
const SOLO = "solo:";
export const sinMarca = id => id?.startsWith(SOLO) ? id.slice(SOLO.length) : id;
export const marcada = c => c.privado ? SOLO + c.id : c.id;
// What a new expense or income keeps: the account picked, or the usual one. Written down, adding accounts later does not move it.
export function conMarca(lista, id, medio, persona) {
  const c = lista.find(x => x.id === id) ?? cuentasPara(lista, medio, persona)[0];
  return c && marcada(c);
}
// Without an account written down: the usual one among those there were at that moment. Adding or deleting one never changes what was already counted.
function elegida(lista, id, medio, persona, ts = 0) {
  if (id) return lista.find(c => c.id === sinMarca(id))?.id;
  const habia = lista.filter(c => nacio(c) <= ts && !(c.borrada <= ts));
  return cuentasPara(habia.length ? habia : lista, medio, persona)[0]?.id;
}

// Everything that moved some account, signed, whatever the date. Each row: { cuenta, fecha, ts, monto, tipo, ref }.
export function movimientosDeCuentas(S) {
  const lista = todasLasCuentas(S), ids = new Set(lista.map(c => c.id)), out = [], poner = (cuenta, monto, x, tipo) => { if (cuenta) out.push({ cuenta, fecha: x.fecha, ts: x.ts ?? 0, monto, tipo, ref: x }); };
  if (!lista.length) return out;
  for (const g of S.gastos) if (g.medio !== "credito") poner(elegida(lista, g.cuenta, g.medio, g.pago, g.ts), -g.monto, g, "gasto");
  for (const x of S.ingresos) poner(elegida(lista, x.cuenta, medioDeIngreso(x), x.de, x.ts), x.monto, x, "ingreso");
  for (const p of S.pagos) {
    poner(elegida(lista, null, "transferencia", p.de, p.ts), -p.monto, p, "pago");
    poner(elegida(lista, null, "transferencia", p.de === "a" ? "b" : "a", p.ts), p.monto, p, "pago");
  }
  for (const t of traspasos(S)) {
    const sale = sinMarca(t.sale), entra = sinMarca(t.entra);
    if (ids.has(sale)) poner(sale, -t.monto, t, "traspaso");
    if (ids.has(entra)) poner(entra, t.llega ?? t.monto, t, "traspaso");
  }
  return out;
}
export const medioDeIngreso = x => /mercado ?pago/i.test(x.origen ?? "") ? "mp" : "transferencia";
// The balance somebody wrote down, plus what was loaded after that. Something loaded later but dated before was already inside that balance.
export function saldosDe(S, hoy, movs = movimientosDeCuentas(S)) {
  const h = isoDe(hoy);
  return cuentas(S).map(c => {
    const dia = isoDe(new Date(c.desde)), suyos = movs.filter(m => m.cuenta === c.id && m.ts > c.desde && m.fecha >= dia && m.fecha <= h);
    return { ...c, hay: round2(c.saldo + suma(suyos)), movs: suyos.sort((a, b) => b.fecha.localeCompare(a.fecha) || b.ts - a.ts) };
  });
}

/* ---------- payday ---------- */
// The day each one gets paid: the one they set, or the day of their main income of the last two months.
export function cobroDe(S, p, hoy) {
  const h = isoDe(hoy), desde = masDias(h, -62), suyos = S.ingresos.filter(x => x.de === p && x.fecha >= desde && x.fecha <= h);
  const sueldo = suyos.filter(x => /sueldo|haberes|salario|jubilaci/.test(plano(x.concepto))), base = (sueldo.length ? sueldo : suyos).sort((a, b) => b.fecha.localeCompare(a.fecha));
  const x = base.reduce((m, i) => !m || i.monto > m.monto * 1.2 ? i : m, null), dia = planDe(S, p)?.cobro ?? (x ? Number(x.fecha.slice(8)) : 0);
  if (!dia) return null;
  const k = h.slice(0, 7), este = diaDe(k, dia);
  return { persona: p, fecha: este > h ? este : diaDe(mesMas(k, 1), dia), monto: x?.monto ?? 0, concepto: x?.concepto ?? "Cobro" };
}
// Until when the money has to last. Without any income loaded, until the month ends.
export function proximoCobro(S, quien, hoy) {
  const c = personasDe(quien).map(p => cobroDe(S, p, hoy)).filter(Boolean).sort((a, b) => a.fecha.localeCompare(b.fecha));
  return c[0] ? { fecha: c[0].fecha, cobro: true } : { fecha: `${mesMas(mesDe(hoy), 1)}-01`, cobro: false };
}

/* ---------- what is coming ---------- */
// Payments up to a date (not included), by who pays: the ones paid by hand, card statements, and the ones debited on their own.
// A fixed expense charged to a card is left out: it is paid inside the statement.
export function porPagar(S, quien, hoy, hasta) {
  const h = isoDe(hoy), ps = personasDe(quien), out = vencimientos(S, hoy, diasEntre(h, hasta) - 1), ids = new Set(S.gastos.map(g => g.id));
  for (const f of S.fijos) {
    if (!f.activo || f.aPagar || f.medio === "credito") continue;
    for (let k = mesDe(hoy); k <= hasta.slice(0, 7); k = mesMas(k, 1)) {
      const fecha = diaDe(k, f.dia);
      if (k <= f.ultimoMes || fecha < h || fecha >= hasta || ids.has(`${f.id}:${k}`)) continue;
      out.push({ tipo: "solo", id: f.id, nombre: f.nombre, monto: f.monto, pago: f.pago, de: f.de, cat: f.cat, mes: k, fecha, faltan: diasEntre(h, fecha), estado: "pronto" });
    }
  }
  return out.filter(x => ps.includes(x.pago) && x.monto > 0).sort((a, b) => a.fecha.localeCompare(b.fecha) || a.nombre.localeCompare(b.nombre));
}
// Fixed expenses whose last amount was higher than the one before: { id: percent }.
export function aumentos(gastos, fijos) {
  const out = {};
  for (const f of fijos) {
    const [u, p] = gastos.filter(g => g.fijoId === f.id).sort((a, b) => b.fecha.localeCompare(a.fecha)), ahora = Math.max(f.monto, u?.monto ?? 0), antes = ahora > (u?.monto ?? 0) ? u : p;
    const pct = antes ? Math.round((ahora - antes.monto) / antes.monto * 100) : 0;
    if (pct >= 3) out[f.id] = pct;
  }
  return out;
}
// Something loaded by hand once a month, three months in a row, for about the same: it is probably a fixed expense.
export function recurrentes(gastos, fijos, hoy) {
  const k = mesDe(hoy), meses = [1, 2, 3].map(n => mesMas(k, -n)), ya = new Set(fijos.map(f => plano(f.nombre))), grupos = new Map();
  for (const g of gastos) { const n = plano(g.nota); if (n && !g.fijoId && !(g.cuotas > 1) && !g.privado && !ya.has(n)) grupos.set(n, [...(grupos.get(n) ?? []), g]); }
  const out = [];
  for (const gs of grupos.values()) {
    const de = meses.map(m => gs.filter(g => g.fecha.startsWith(m)));
    if (de.some(l => l.length !== 1) || gs.filter(g => g.fecha.startsWith(k)).length > 1) continue;
    const montos = de.map(([g]) => g.monto), u = gs.sort((a, b) => b.fecha.localeCompare(a.fecha))[0];
    if (Math.max(...montos) > Math.min(...montos) * 1.35) continue;
    out.push({ nombre: u.nota.slice(0, 40), monto: u.monto, cat: u.cat, medio: u.medio, dia: Number(u.fecha.slice(8)), de: u.de, pago: u.pago, ...(u.de === "ab" ? { parte: u.parte ?? 50 } : {}), esteMes: u.fecha.startsWith(k) });
  }
  return out.sort((a, b) => b.monto - a.monto);
}

/* ---------- free until payday ---------- */
// What is in the accounts, minus what has to be paid before the next income and what is set aside for goals. null without accounts in pesos.
export function libre(S, quien, hoy) {
  const ps = personasDe(quien), h = isoDe(hoy), movs = movimientosDeCuentas(S), peso = c => c.de === "ab" ? ps.length / 2 : ps.includes(c.de) ? 1 : 0;
  const saldos = saldosDe(S, hoy, movs).map(c => ({ ...c, mio: peso(c) })).filter(c => c.mio), enPesos = saldos.filter(c => c.tipo !== "dolares");
  if (!enPesos.length) return null;
  const hasta = proximoCobro(S, quien, hoy), pagos = porPagar(S, quien, hoy, hasta.fecha), total = suma(enPesos, c => c.hay * c.mio), falta = suma(pagos);
  const metas = new Set(S.metas.filter(m => m.enCuentas && m.moneda !== "USD").map(m => m.id)), apartado = suma(S.aportes.filter(a => metas.has(a.meta) && ps.includes(a.de)));
  const dias = Math.max(1, diasEntre(h, hasta.fecha)), queda = round2(total - falta - apartado), ritmo = ritmoDiario(S.gastos, ps, hoy, S.fijos);
  // Backwards from today: each past day is today's money without what moved afterwards.
  const pesoDe = new Map(enPesos.map(c => [c.id, c.mio])), porDia = {};
  for (const m of movs) if (pesoDe.has(m.cuenta) && m.fecha <= h) porDia[m.fecha] = (porDia[m.fecha] ?? 0) + m.monto * pesoDe.get(m.cuenta);
  const antes = [];
  for (let f = h, v = total - apartado; f >= `${h.slice(0, 7)}-01`; f = masDias(f, -1)) { antes.unshift({ fecha: f, v: round2(v) }); v -= porDia[f] ?? 0; }
  const despues = [{ fecha: h, v: round2(total - apartado) }];
  let v = total - apartado - suma(pagos.filter(p => p.fecha <= h));
  if (v !== total - apartado) despues.push({ fecha: h, v: round2(v), pago: true });
  for (let i = 1; i <= dias; i++) {
    const f = masDias(h, i), hoyPagan = pagos.filter(p => p.fecha === f);
    v -= ritmo ?? 0;
    if (hoyPagan.length) { despues.push({ fecha: f, v: round2(v) }); v -= suma(hoyPagan); }
    despues.push({ fecha: f, v: round2(v), ...(hoyPagan.length ? { pago: true } : {}) });
  }
  return { saldos, total, falta, apartado, libre: queda, hasta, dias, porDia: queda > 0 ? Math.floor(queda / dias) : 0, pagos, ritmo, llega: ritmo == null ? null : round2(queda - ritmo * dias), antes, despues,
    dolares: suma(saldos.filter(c => c.tipo === "dolares"), c => c.hay * c.mio) };
}
// Average of a day's spending that takes money out right away, in the last 30 days. null with less than a week of history.
// A payment typed by hand before it was made fixed is not an everyday expense: it is already counted as fixed.
const noEsFijo = fijos => { const n = new Set((fijos ?? []).filter(fijoActivo).map(f => plano(f.nombre))); return g => !g.fijoId && !n.has(plano(g.nota)); };
export function ritmoDiario(gastos, ps, hoy, fijos = []) {
  const suelto = noEsFijo(fijos);
  const h = isoDe(hoy), desde = masDias(h, -29), suyos = gastos.filter(g => ps.includes(g.pago)), primero = suyos.reduce((m, g) => g.fecha < m ? g.fecha : m, h), dias = Math.min(30, diasEntre(primero, h) + 1);
  if (dias < 7) return null;
  // The biggest one of the month is usually the rent typed by hand: one payment like that is not a habit.
  const l = suyos.filter(g => g.fecha >= desde && g.fecha <= h && suelto(g) && g.medio !== "credito").map(g => g.monto).sort((a, b) => b - a), total = l.reduce((s, x) => s + x, 0);
  return round2((l.length > 4 && l[0] > total * .4 ? total - l[0] : total) / dias);
}

/* ---------- spent so far against the month before ---------- */
export function acumulado(movs, y, m, hasta = 31) {
  const dias = Math.min(hasta, new Date(y, m + 1, 0).getDate()), out = Array(dias).fill(0);
  for (const g of movs) { const d = Number(g.fecha.slice(8)); if (d <= dias) out[d - 1] += g.monto; }
  for (let i = 1; i < dias; i++) out[i] += out[i - 1];
  return out.map(round2);
}

/* ---------- can we buy it? ---------- */
export const CUOTAS = [1, 3, 6, 9, 12, 18, 24];
// A usual month: income minus fixed expenses, minus the everyday spending. Averages of up to three whole months; null if there is no income to go by.
export function mesTipico(S, quien, hoy) {
  const suelto = noEsFijo(S.fijos), ps = personasDe(quien), meses = [1, 2, 3].map(n => mesMas(mesDe(hoy), -n));
  const ing = k => suma(S.ingresos.filter(x => ps.includes(x.de) && x.fecha.startsWith(k))), vari = k => gastoVariable(movimientosDelMes(S.gastos.filter(g => ps.includes(g.pago) && suelto(g)), +k.slice(0, 4), k.slice(5) - 1));
  const prom = l => l.length ? round2(l.reduce((a, b) => a + b, 0) / l.length) : 0, ingresos = meses.map(ing).filter(Boolean), gastos = meses.map(vari).filter(Boolean);
  const ingreso = prom(ingresos) || ing(mesDe(hoy));
  if (!ingreso) return null;
  return { ingreso, fijos: suma(S.fijos.filter(f => fijoActivo(f) && ps.includes(f.pago))), variable: prom(gastos), meses: Math.max(ingresos.length, 1), sinGastos: !gastos.length };
}
// The months ahead with and without the purchase. `cuota` is what each installment costs, which may include interest.
export function simular(S, quien, hoy, { monto, cuotas = 1, cuota = monto / cuotas }) {
  const t = mesTipico(S, quien, hoy);
  if (!t || !(cuota > 0)) return null;
  const ps = personasDe(quien), con = S.gastos.filter(g => g.cuotas > 1 && ps.includes(g.pago)), n = Math.min(12, Math.max(6, cuotas)), meses = [];
  for (let i = 1; i <= n; i++) {
    const k = mesMas(mesDe(hoy), i), ya = suma(movimientosDelMes(con, +k.slice(0, 4), k.slice(5) - 1)), sin = round2(t.ingreso - t.fijos - t.variable - ya);
    meses.push({ k, sin, paga: i <= cuotas ? round2(cuota) : 0, queda: round2(sin - (i <= cuotas ? cuota : 0)) });
  }
  const pagando = meses.filter(m => m.paga), peor = pagando.reduce((a, m) => !a || m.queda < a.queda ? m : a, null);
  return { ...t, meses, peor, total: round2(cuota * cuotas), recargo: round2(cuota * cuotas - monto), estado: peor.queda < 0 ? "no" : peor.queda < t.ingreso * .1 ? "justo" : "si" };
}
// The shortest plan that leaves every month comfortable, when the one chosen does not.
export function mejorPlan(S, quien, hoy, monto, cuotas) {
  const rango = { no: 0, justo: 1, si: 2 }, actual = simular(S, quien, hoy, { monto, cuotas });
  if (!actual || actual.estado === "si") return null;
  let mejor = null;
  for (const n of CUOTAS) if (n > cuotas) { const r = simular(S, quien, hoy, { monto, cuotas: n }); if (rango[r.estado] > rango[mejor?.estado ?? actual.estado]) mejor = { ...r, cuotas: n, cuota: parteCuota(monto, n, 0) }; }
  return mejor;
}

/* ---------- shopping list ---------- */
// What is still to buy, and what the last one cost for suggesting a price.
export function listaDeCompras(S) {
  const todas = compras(S), faltan = todas.filter(c => !c.comprado).sort((a, b) => !!a.hecho - !!b.hecho || a.ts - b.ts), con = faltan.filter(c => c.precio > 0);
  return { faltan, total: suma(con, c => c.precio), sinPrecio: faltan.length - con.length, marcadas: faltan.filter(c => c.hecho) };
}
export const precioAnterior = (S, texto) => compras(S).filter(c => c.comprado && c.precio > 0 && plano(c.texto) === plano(texto)).sort((a, b) => b.comprado - a.comprado)[0]?.precio;
// Typed as "Leche 1.800": the price at the end is optional.
export function leerCompra(texto) {
  const t = String(texto ?? "").replace(/\s+/g, " ").trim().slice(0, 60), m = /^(.*[^\d.,])\s*\$?\s?(\d{1,3}(?:\.\d{3})+|\d{3,7})$/.exec(t), nombre = (m ? m[1] : t).replace(/[\s$,:;-]+$/, "");
  return nombre ? { texto: nombre[0].toUpperCase() + nombre.slice(1), ...(m && nombre ? { precio: Number(m[2].replace(/\./g, "")) } : {}) } : null;
}

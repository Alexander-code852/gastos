// Credit cards and what is due: the cards page, the "Lo que vence" list and paying something by hand.
import { CAT, parseMonto, parteIngresos, parteCuota } from "./logic.js";
import { vencimientos, resumenesDe, resumenesPorVenir, sinTarjeta, gastoDeFijo, mesMas, mesDe, mesDelResumen, diaDe } from "./calculos.js";
import { S, ahora, guardar } from "./almacen.js";
import { el, icono, ic, fmt, inputFmt, hoyIso, fechaCorta, say, hoja, mesAnio, mes } from "./ui.js";
import { yo, pareja, nombrePareja, tuPareja, av, conTarjeta, grande, seccion, quien } from "./comun.js";
import { campo, entrada, formulario, boton, enviar, alerta, grupo, cerrarHoja, revisar } from "./formulario.js";

import { nuevoGasto, editarGasto as abrirGasto } from "./cargar.js";
import { cuentasDe } from "./cuentas.js";

const tarjeta = id => S.tarjetas.find(t => t.id === id);
const deshacer = d => [["Deshacer", d]];
const nombreMes = k => mes(+k.slice(0, 4), k.slice(5) - 1);
const ajenas = "No incluye lo que haya marcado como privado.";

/* ---------- Lo que vence ---------- */
const ESTADO = { vencido: ["pasado", "Vencido"], hoy: ["cerca", "Vence hoy"], manana: ["cerca", "Vence mañana"], pronto: ["", ""] };
export const loQueVence = () => vencimientos(S, ahora());
export function listaVence() {
  const vs = loQueVence();
  if (!vs.length) return [];
  return [seccion("Lo que vence"), el("div", "list", ...vs.map(v => {
    const [c, t] = ESTADO[v.estado], cuando = v.estado === "vencido" ? `era el ${fechaCorta(v.fecha)}` : v.estado === "pronto" ? fechaCorta(v.fecha) : "";
    return el("button", "fila vence", { onclick: () => v.tipo === "fijo" ? hojaPagar(v) : hojaTarjeta(v.id) }, v.tipo === "fijo" ? ic(v.cat) : el("span", "ic", icono("card")),
      el("span", "grow", v.nombre, el("span", null, t && el("span", `estado ${c}`, t), [cuando, v.pago === yo() ? "te toca a vos" : `le toca a ${tuPareja()}`].filter(Boolean).join(" · "))), el("span", "num", fmt(v.monto)), icono("chev"));
  }))];
}

export function hojaPagar(v) {
  const f = S.fijos.find(x => x.id === v.id);
  if (!f) return;
  let pago = f.pago;
  hoja(f.nombre, () => {
    const monto = entrada({ inputMode: "decimal", value: inputFmt(f.monto) }), fecha = entrada({ type: "date", value: hoyIso() }), err = alerta();
    return [el("p", "sub", `Vence el ${fechaCorta(v.fecha)}${v.mes === mesDe(ahora()) ? "" : ` (${nombreMes(v.mes)})`}. Al marcarlo como pagado se anota el gasto, ${f.de === "ab" ? "compartido" : f.de === yo() ? "tuyo" : `de ${tuPareja()}`}.`),
      formulario(() => {
        const m = parseMonto(monto.value);
        if (!revisar(err, [isNaN(m), "Escribí cuánto se pagó.", monto])) return;
        const fe = fecha.value || hoyIso(), parte = f.porIngresos ? parteIngresos(S.ingresos, +fe.slice(0, 4), fe.slice(5, 7) - 1).parte ?? 50 : f.parte;
        const g = conTarjeta(gastoDeFijo(f, v.mes, { monto: m, fecha: fe, pago, parte })), d = guardar({ gastos: [...S.gastos.filter(x => x.id !== g.id), g] });
        if (!d) return;
        cerrarHoja();
        const pct = Math.round((m - f.monto) / f.monto * 100), nuevo = () => { const x = guardar({ fijos: S.fijos.map(y => y.id === f.id ? { ...y, monto: m } : y) }); if (x) say(`${f.nombre} queda en ${fmt(m)} por mes.`, "", deshacer(x)); };
        say(`${f.nombre} pagado: ${fmt(m)}.${pct >= 1 ? ` Subió ${pct} %.` : pct <= -1 ? ` Bajó ${-pct} %.` : ""}`, "", [...(m !== f.monto ? [["Usar este monto", nuevo]] : []), ...deshacer(d)]);
      }, el("div", "par", campo("Cuánto fue", monto), campo("Cuándo", fecha)), grupo("¿Quién lo pagó?", () => [[yo(), "Yo"], [pareja(), nombrePareja()]], () => pago, p => { pago = p; }), err, enviar("Marcar como pagado")),
      boton("Ya lo cargué aparte", () => {
        const d = guardar({ fijos: S.fijos.map(x => x.id === f.id ? { ...x, saltados: [...(x.saltados ?? []), v.mes].slice(-24) } : x) });
        if (d) { cerrarHoja(); say(`Listo: ${f.nombre} de ${nombreMes(v.mes)} no figura más como pendiente.`, "", deshacer(d)); }
      }, "btn soft ancho")];
  });
}

/* ---------- Tarjetas ---------- */
const describir = (t, r) => r ? `${r.vence < hoyIso() ? "Venció" : "Vence"} ${fechaCorta(r.vence)} · ${r.cierra < hoyIso() ? "cerró" : "cierra"} ${fechaCorta(r.cierra)}` : `Cierra el día ${t.cierre} y vence el ${t.vence}`;
export function paginaTarjetas() {
  const q = quien(), lista = S.tarjetas.filter(t => q === "todos" || q === "ab" || t.de === q).sort((a, b) => (a.de !== yo()) - (b.de !== yo()) || a.nombre.localeCompare(b.nombre)), con = lista.map(t => [t, resumenesPorVenir(t, S.gastos, ahora())]), total = con.reduce((s, [, rs]) => s + (rs[0]?.total ?? 0), 0);
  return [
    con.length ? el("div", "card ajusta", el("div", "lbl", con.length === 1 ? "En el próximo resumen" : "Entre los próximos resúmenes"), grande(total), el("div", "sub", "Consumos y cuotas cargados en la app. No incluye impuestos ni intereses.")) : null,
    el("div", "metas-g", ...(con.length ? con.map(([t, rs]) => el("section", "card", { "aria-label": t.nombre }, el("button", "line", { onclick: () => hojaTarjeta(t.id) }, av(t.de), el("span", "grow", el("b", null, t.nombre), el("span", null, rs[0] ? describir(t, rs[0]).split(" · ")[0] : describir(t))), el("b", "num", fmt(rs[0]?.total ?? 0)), icono("chev")),
      boton("Cargar una compra en cuotas", () => cargarCuotas(t), "btn soft ancho"),
      rs.length > 1 || rs[0]?.cierra >= hoyIso() ? el("div", "sub despues", rs[0].cierra >= hoyIso() ? `Cierra ${fechaCorta(rs[0].cierra)}.${rs.length > 1 ? " " : ""}` : "", rs.length > 1 ? "Después: " : "", rs.slice(1, 4).map(r => `${nombreMes(r.k)}\u00a0${fmt(r.total)}`).join(" · ")) : null))
      : [el("div", "card", el("p", "empty", "Cargá tus tarjetas con el día de cierre y el de vencimiento, y vas a ver cuánto viene en cada resumen, con las cuotas incluidas."))])),
    boton("Agregar una tarjeta", () => editarTarjeta())];
}
function marcar(t, k, si, pago) {
  const id = `traspaso|${t.id}:${k}`, otros = S.ajustes.filter(x => x.id !== id), mueve = si && pago?.cuenta ? [...otros, { id, ts: Date.now(), fecha: hoyIso(), sale: pago.cuenta.id, monto: pago.monto, tarjeta: t.id, mes: k, ...(pago.cuenta.privado ? { privado: true } : {}) }] : otros;
  const d = guardar({ ...(mueve.length !== S.ajustes.length || si && pago?.cuenta ? { ajustes: mueve } : {}), tarjetas: S.tarjetas.map(x => x.id === t.id ? { ...x, pagados: si ? [...new Set([...(x.pagados ?? []), k])].slice(-36) : (x.pagados ?? []).filter(m => m !== k) } : x) });
  if (d) say(si ? `Resumen de ${nombreMes(k)} pagado${pago?.cuenta ? `: salieron ${fmt(pago.monto)} de ${pago.cuenta.nombre}` : ""}. No se anota otro gasto: los consumos ya están cargados.` : `El resumen de ${nombreMes(k)} vuelve a figurar por pagar.`, "", deshacer(d));
}
// With accounts loaded, paying a statement takes the money out of one. What was paid can differ: taxes, interest, or only a part.
function pagarResumen(t, r) {
  const posibles = cuentasDe("debito", t.de);
  if (!posibles.length) { marcar(t, r.k, true); return; }
  let cuenta = posibles[0];
  hoja(`Pagar ${t.nombre}`, () => {
    const i = entrada({ inputMode: "decimal", value: inputFmt(r.total) }), err = alerta();
    return [formulario(() => {
      const m = parseMonto(i.value);
      if (!revisar(err, [isNaN(m), "Escribí cuánto pagaste.", i])) return;
      cerrarHoja(); marcar(t, r.k, true, { cuenta, monto: m });
    }, campo("Cuánto pagaste", i, `En la app hay ${fmt(r.total)} cargados. El banco suele sumar impuestos.`), grupo("Sale de", () => posibles.map(c => [c.id, icono(c.tipo), c.nombre]), () => cuenta.id, v => { cuenta = posibles.find(c => c.id === v); }), err, enviar("Marcar como pagado"))];
  });
}
// Purchases in installments that are still being paid, with how far each one is.
function enCuotas(t) {
  const k = mesDe(ahora()), lista = S.gastos.filter(g => g.tarjeta === t.id && g.cuotas > 1).map(g => {
    const k0 = mesDelResumen(t, g.fecha), pagas = Math.max(g.previas ?? 0, Array.from({ length: g.cuotas }, (_, i) => mesMas(k0, i)).filter(m => m < k || t.pagados?.includes(m)).length);
    return { g, pagas, cuota: parteCuota(g.monto, g.cuotas, 0), falta: Math.round(Array.from({ length: g.cuotas - pagas }, (_, i) => parteCuota(g.monto, g.cuotas, pagas + i)).reduce((a, b) => a + b, 0) * 100) / 100 };
  }).filter(x => x.pagas < x.g.cuotas).sort((a, b) => b.falta - a.falta);
  return lista.length ? [seccion("Compras en cuotas", lista.length > 1 ? `faltan ${fmt(lista.reduce((s, x) => s + x.falta, 0))}` : null), el("div", "list", ...lista.map(({ g, pagas, cuota, falta }) => el("button", "cat", { onclick: () => editarGasto(g.id) }, el("div", null, el("span", null, g.nota || CAT[g.cat]?.label || "Compra"), el("span", "num", fmt(cuota))), el("div", "track", el("b", null, { style: { width: `${pagas / g.cuotas * 100}%`, background: "var(--yo)" } })), el("div", "sub", { style: { marginTop: "7px" } }, `${pagas ? `Pagaste ${pagas} de ${g.cuotas}` : `${g.cuotas} cuotas, ninguna paga`} · faltan ${fmt(falta)}`))))] : [];
}
export function hojaTarjeta(id) {
  if (!tarjeta(id)) return;
  hoja(tarjeta(id).nombre, () => {
    const t = tarjeta(id);
    if (!t) return [el("p", "empty", "Esta tarjeta se borró.")];
    const todos = resumenesDe(t, S.gastos), rs = resumenesPorVenir(t, S.gastos, ahora()), r = rs[0], sueltos = sinTarjeta(S.gastos, t), pagados = todos.filter(x => x.pagado).slice(-3).reverse();
    return [
      el("div", "card ajusta", el("div", "lbl", r ? `Resumen de ${nombreMes(r.k)}` : "Próximo resumen", ` · ${t.de === yo() ? "tuya" : `de ${tuPareja()}`}`), grande(r?.total ?? 0, "s"), el("div", "sub", describir(t, r)), t.de === yo() ? null : el("div", "sub", ajenas),
        r ? el("button", "btn ancho", { style: { marginTop: "14px" }, onclick: () => pagarResumen(t, r) }, "Marcar como pagado") : null,
        boton("Cargar una compra en cuotas", () => cargarCuotas(t), "btn soft ancho")),
      ...enCuotas(t),
      sueltos.length ? el("div", "card", el("p", "sub", { style: { marginBottom: "12px" } }, `Hay ${sueltos.length === 1 ? "1 gasto" : `${sueltos.length} gastos`} con crédito sin tarjeta asignada.`), boton(`Sumar${sueltos.length === 1 ? "lo" : "los"} a ${t.nombre}`, () => {
        const ids = new Set(sueltos.map(g => g.id)), d = guardar({ gastos: S.gastos.map(g => ids.has(g.id) ? { ...g, tarjeta: t.id } : g) });
        if (d) say(sueltos.length === 1 ? "Sumaste 1 gasto." : `Sumaste ${sueltos.length} gastos.`, "", deshacer(d));
      }, "btn soft ancho")) : null,
      ...rs.slice(0, 6).flatMap((x, i) => [el("details", "resumen-t", { open: i === 0 }, el("summary", null, el("span", "grow", mesAnio(+x.k.slice(0, 4), x.k.slice(5) - 1)), el("span", "num", fmt(x.total))),
        el("div", "list", ...x.lineas.map(g => el("div", "fila", ic(g.cat), el("span", "grow", g.nota || CAT[g.cat]?.label || "Gasto", el("span", null, [fechaCorta(g.fecha), g.cuota && `cuota ${g.cuota}/${g.cuotas}`].filter(Boolean).join(" · "))), el("span", "num", fmt(g.monto))))))]),
      ...(pagados.length ? [seccion("Ya pagados"), el("div", "list", ...pagados.map(x => el("div", "fila", el("span", "grow", mesAnio(+x.k.slice(0, 4), x.k.slice(5) - 1), el("span", null, fmt(x.total))), el("button", "link", { onclick: () => marcar(t, x.k, false), "aria-label": `Desmarcar el resumen de ${nombreMes(x.k)}` }, "Desmarcar"))))] : []),
      el("div", "actions", boton("Editar", () => editarTarjeta(t), "btn soft ancho"), boton("Borrar", () => {
        const d = guardar({ tarjetas: S.tarjetas.filter(x => x.id !== t.id) });
        if (d) { cerrarHoja(); say(`Borraste ${t.nombre}. Los gastos quedan.`, "", deshacer(d)); }
      }, "btn soft ancho peligro"))];
  });
}
const editarGasto = id => { cerrarYa(); abrirGasto(id); };
const cerrarYa = () => document.getElementById("hoja").close();
function cargarCuotas(t) { if (document.getElementById("hoja").open) cerrarYa(); nuevoGasto({ medio: "credito", de: t.de, pago: t.de, tarjeta: t.id, tarjetaManual: true, cuotas: 3, cajon: "mediosBox" }); }
export function editarTarjeta(t) {
  let de = t?.de ?? yo();
  hoja(t ? "Editar la tarjeta" : "Nueva tarjeta", () => {
    const nom = entrada({ value: t?.nombre ?? "", maxLength: 30, placeholder: "Visa Galicia, Naranja…" }), num = v => entrada({ type: "number", inputMode: "numeric", min: 1, max: 31, value: v ?? "", placeholder: "1 a 31" }), cierre = num(t?.cierre), vence = num(t?.vence);
    const ult = entrada({ value: t?.ultimos ?? "", maxLength: 4, inputMode: "numeric", placeholder: "4821" }), err = alerta(), dia = i => { const d = Number(i.value); return Number.isInteger(d) && d >= 1 && d <= 31 ? d : 0; };
    return [formulario(() => {
      if (!revisar(err, [!nom.value.trim(), "Poné un nombre, por ejemplo Visa.", nom], [!dia(cierre), "El cierre tiene que ser un día del 1 al 31.", cierre], [!dia(vence), "El vencimiento tiene que ser un día del 1 al 31.", vence], [dia(cierre) === dia(vence), "El cierre y el vencimiento no pueden ser el mismo día.", vence], [ult.value && !/^\d{4}$/.test(ult.value), "Son los últimos 4 números de la tarjeta.", ult])) return;
      const { ultimos, ...base } = t ? tarjeta(t.id) ?? t : { id: crypto.randomUUID(), ts: Date.now() }, n = { ...base, nombre: nom.value.trim(), de, cierre: dia(cierre), vence: dia(vence), ...(ult.value ? { ultimos: ult.value } : {}) };
      if (!guardar({ tarjetas: [...S.tarjetas.filter(x => x.id !== n.id), n] })) return;
      say(t ? "Tarjeta actualizada." : `Agregaste ${n.nombre}. Los gastos con crédito nuevos van ahí.`);
      hojaTarjeta(n.id);
    }, campo("Nombre", nom), grupo("¿De quién es?", () => [[yo(), "Mía"], [pareja(), nombrePareja()]], () => de, v => { de = v; }), el("div", "par", campo("Cierra el día", cierre), campo("Vence el día", vence)),
      campo("Últimos 4 números (opcional)", ult, "Sirven para saber cuál fue cuando el aviso del banco los trae."), el("p", "sub", "Los dos ven las tarjetas. Las fechas exactas cambian un poco cada mes: usá las del último resumen."), err, enviar(t ? "Guardar" : "Agregar"))];
  });
}
// For the + panel: the cards of whoever pays, and the statement a purchase falls in.
export const tarjetasDe = p => S.tarjetas.filter(t => t.de === p).sort((a, b) => a.nombre.localeCompare(b.nombre));
// `previas`: installments already paid, so it is the statement of the next one.
export function enQueResumen(id, fecha, previas = 0) {
  const t = tarjeta(id);
  return t ? `Entra en el resumen que vence el ${fechaCorta(diaDe(mesMas(mesDelResumen(t, fecha), previas), t.vence))}.` : "";
}

// Credit cards and what is due: the cards page, the "Lo que vence" list and paying something by hand.
import { CAT, parseMonto, parteIngresos } from "./logic.js";
import { vencimientos, resumenesDe, resumenesPorVenir, sinTarjeta, gastoDeFijo, mesDe, mesDelResumen, diaDe } from "./calculos.js";
import { S, ahora, guardar } from "./almacen.js";
import { el, icono, ic, fmt, inputFmt, hoyIso, fechaCorta, say, hoja, mesAnio, mes } from "./ui.js";
import { yo, pareja, nombrePareja, tuPareja, av, conTarjeta, grande, seccion } from "./comun.js";
import { campo, entrada, formulario, boton, enviar, alerta, grupo, cerrarHoja, revisar } from "./formulario.js";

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
    const [c, t] = ESTADO[v.estado], cuando = v.estado === "vencido" ? `era el ${fechaCorta(v.fecha)}` : v.estado === "pronto" ? `${fechaCorta(v.fecha)}, en ${v.faltan} días` : "";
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
        if (d) { cerrarHoja(); say(`${f.nombre} pagado: ${fmt(m)}.`, "", deshacer(d)); }
      }, el("div", "par", campo("Cuánto fue", monto), campo("Cuándo", fecha)), grupo("¿Quién lo pagó?", () => [[yo(), "Yo"], [pareja(), nombrePareja()]], () => pago, p => { pago = p; }), err, enviar("Marcar como pagado")),
      boton("Ya lo cargué aparte", () => {
        const d = guardar({ fijos: S.fijos.map(x => x.id === f.id ? { ...x, saltados: [...(x.saltados ?? []), v.mes].slice(-24) } : x) });
        if (d) { cerrarHoja(); say(`Listo: ${f.nombre} de ${nombreMes(v.mes)} no figura más como pendiente.`, "", deshacer(d)); }
      }, "btn soft ancho")];
  });
}

/* ---------- Tarjetas ---------- */
const describir = (t, r) => r ? `${r.vence < hoyIso() ? "Venció" : "Vence"} el ${fechaCorta(r.vence)} · ${r.cierra < hoyIso() ? "cerró" : "cierra"} el ${fechaCorta(r.cierra)}` : `Cierra el día ${t.cierre} y vence el ${t.vence}`;
export function paginaTarjetas() {
  const lista = [...S.tarjetas].sort((a, b) => (a.de !== yo()) - (b.de !== yo()) || a.nombre.localeCompare(b.nombre)), con = lista.map(t => [t, resumenesPorVenir(t, S.gastos, ahora())]), total = con.reduce((s, [, rs]) => s + (rs[0]?.total ?? 0), 0);
  return [
    con.length ? el("div", "card ajusta", el("div", "lbl", con.length === 1 ? "En el próximo resumen" : "Entre los próximos resúmenes"), grande(total), el("div", "sub", "Consumos y cuotas cargados en la app. No incluye impuestos ni intereses.")) : null,
    el("div", "metas-g", ...(con.length ? con.map(([t, rs]) => el("section", "card", { "aria-label": t.nombre }, el("button", "line", { onclick: () => hojaTarjeta(t.id) }, av(t.de), el("span", "grow", el("b", null, t.nombre), el("span", null, describir(t, rs[0]))), el("b", "num", fmt(rs[0]?.total ?? 0)), icono("chev")),
      rs.length > 1 ? el("div", "sub despues", "Después: ", rs.slice(1, 4).map(r => `${nombreMes(r.k)} ${fmt(r.total)}`).join(" · ")) : null))
      : [el("div", "card", el("p", "empty", "Cargá tus tarjetas con el día de cierre y el de vencimiento, y vas a ver cuánto viene en cada resumen, con las cuotas incluidas."))])),
    boton("Agregar una tarjeta", () => editarTarjeta())];
}
function marcar(t, k, si) {
  const d = guardar({ tarjetas: S.tarjetas.map(x => x.id === t.id ? { ...x, pagados: si ? [...new Set([...(x.pagados ?? []), k])].slice(-36) : (x.pagados ?? []).filter(m => m !== k) } : x) });
  if (d) say(si ? `Resumen de ${nombreMes(k)} pagado. No se anota otro gasto: los consumos ya están cargados.` : `El resumen de ${nombreMes(k)} vuelve a figurar por pagar.`, "", deshacer(d));
}
export function hojaTarjeta(id) {
  if (!tarjeta(id)) return;
  hoja(tarjeta(id).nombre, () => {
    const t = tarjeta(id);
    if (!t) return [el("p", "empty", "Esta tarjeta se borró.")];
    const todos = resumenesDe(t, S.gastos), rs = resumenesPorVenir(t, S.gastos, ahora()), r = rs[0], sueltos = sinTarjeta(S.gastos, t), pagados = todos.filter(x => x.pagado).slice(-3).reverse();
    return [
      el("div", "card ajusta", el("div", "lbl", r ? `Resumen de ${nombreMes(r.k)}` : "Próximo resumen", ` · ${t.de === yo() ? "tuya" : `de ${tuPareja()}`}`), grande(r?.total ?? 0, "s"), el("div", "sub", describir(t, r)), t.de === yo() ? null : el("div", "sub", ajenas),
        r ? el("button", "btn ancho", { style: { marginTop: "14px" }, onclick: () => marcar(t, r.k, true) }, "Marcar como pagado") : null),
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
export function enQueResumen(id, fecha) {
  const t = tarjeta(id);
  return t ? `Entra en el resumen que vence el ${fechaCorta(diaDe(mesDelResumen(t, fecha), t.vence))}.` : "";
}

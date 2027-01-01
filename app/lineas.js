// Line charts: the month's money until payday, and spending against the month before.
import { el, svg, pesos, fechaCorta } from "./ui.js";
import { anchoColumna } from "./comun.js";

const H = 132, TOPE = 16;
const camino = ps => ps.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");
const texto = (x, y, t, clase = "", ancla = "start") => svg("text", { x, y, "text-anchor": ancla, class: clase }, t);
const lienzo = (W, txt) => svg("svg", { viewBox: `0 0 ${W} ${H + 24}`, width: W, height: H + 24, role: "img", "aria-label": txt });
const dia = f => Number(f.slice(8));
const diasDe = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

// What there was each day so far (solid) and what will be left if nothing changes (dotted), with a ring on each payment.
export function lineaLibre(r, txtFin) {
  const W = anchoColumna(), desde = r.antes[0].fecha, hoy = r.antes.at(-1), total = Math.max(1, diasDe(desde, r.hasta.fecha)), todos = [...r.antes, ...r.despues].map(p => p.v), max = Math.max(1, ...todos), min = Math.min(0, ...todos);
  const X = f => diasDe(desde, f) / total * W, Y = v => TOPE + (max - v) / (max - min) * (H - TOPE), fin = r.despues.at(-1), xh = X(hoy.fecha), yh = Y(hoy.v), piso = Y(0);
  const s = lienzo(W, `Plata disponible: hoy ${pesos(hoy.v)}, y ${pesos(fin.v)} el ${fechaCorta(fin.fecha)}`), real = r.antes.map(p => [X(p.fecha), Y(p.v)]), va = r.despues.map(p => [X(p.fecha), Y(p.v)]);
  s.append(svg("path", { class: "area", d: `${camino(real)}L${xh.toFixed(1)} ${piso}L${real[0][0]} ${piso}Z` }), svg("path", { class: "piso", d: `M0 ${piso}H${W}` }), svg("path", { class: "real", d: camino(real) }), svg("path", { class: "va", d: camino(va) }));
  for (const p of r.despues) if (p.pago) s.append(svg("circle", { class: "p", cx: X(p.fecha), cy: Y(p.v), r: 3.5 }));
  s.append(svg("circle", { class: "hoy", cx: xh, cy: yh, r: 5.5 }));
  const abajo = H + 19, medio = xh > 70 && xh < W - 110;
  s.append(texto(xh > W - 60 ? xh - 9 : xh + 9, Math.max(10, yh - 8), "Hoy", "f", xh > W - 60 ? "end" : "start"));
  if (W - xh > 120) s.append(texto(W, Math.max(10, Y(fin.v) - 18), pesos(fin.v), "f", "end"));
  if (xh > 70) s.append(texto(0, abajo, fechaCorta(desde)));
  if (medio) s.append(texto(xh, abajo, String(dia(hoy.fecha)), "", "middle"));
  s.append(texto(W, abajo, txtFin, "", "end"));
  return el("div", "linea", s);
}

// Spent so far, day by day, over the whole month before.
export function lineaContra(actual, anterior, nombres) {
  const W = anchoColumna(), dias = Math.max(actual.length, anterior.length, 28), max = Math.max(1, ...actual, ...anterior), X = i => i / (dias - 1) * W, Y = v => TOPE + (1 - v / max) * (H - TOPE), ult = actual.length - 1, x = X(ult), y = Y(actual[ult]);
  const s = lienzo(W, `${nombres[0]}: ${pesos(actual[ult])} al día ${ult + 1}. ${nombres[1]}: ${pesos(anterior[ult] ?? anterior.at(-1))} a esa altura`);
  s.append(svg("path", { class: "piso", d: `M0 ${H}H${W}` }), svg("path", { class: "antes", d: camino(anterior.map((v, i) => [X(i), Y(v)])) }), svg("path", { class: "real", d: camino(actual.map((v, i) => [X(i), Y(v)])) }), svg("circle", { class: "hoy", cx: x, cy: y, r: 5.5 }));
  // Each name sits on the free side of its own line.
  const fin = Y(anterior.at(-1)), corto = ult < dias - 6, arriba = actual[ult] > (anterior[ult] ?? 0);
  s.append(texto(corto ? Math.max(x + (arriba ? -6 : 8), 44) : W, arriba ? Math.max(11, y - 11) : Math.min(H - 6, y + 20), nombres[0], "az", corto && !arriba ? "start" : "end"));
  if (corto || Math.abs(fin - y) > 30) s.append(texto(W, fin < 24 ? fin + 20 : fin - 9, nombres[1], "", "end"));
  s.append(texto(0, H + 19, "1"), texto(W, H + 19, String(dias), "", "end"));
  if (ult > 2 && ult < dias - 3) s.append(texto(x, H + 19, String(ult + 1), "", "middle"));
  return el("div", "linea", s);
}

// Sample data for ?demo=1, dated around "today". Names and amounts are made up; the totals are the ones in the design mockup.
// ?demo=viejo gives instead the data of the previous, single-person version, to look at the migration.
const pad = n => String(n).padStart(2, "0");

export function datosDemo(hoy, cual, pareja = "Sol") {
  const dia = (d, mes = 0) => { // day d of the month `mes` months away, never after today in the current one
    const y = hoy.getFullYear(), m = hoy.getMonth() + mes, f = new Date(y, m, Math.min(d, new Date(y, m + 1, 0).getDate(), mes ? 31 : hoy.getDate()));
    return `${f.getFullYear()}-${pad(f.getMonth() + 1)}-${pad(f.getDate())}`;
  };
  const h = hoy.getDate();
  let n = 0;
  const g = (de, pago, monto, cat, nota, d, mes = 0, extra = {}) => ({ id: `d${++n}`, ts: 1000 + n, monto, cat, nota, medio: "debito", cuotas: 1, hormiga: false, fecha: dia(d, mes), de, pago, ...(de === "ab" ? { parte: 50 } : {}), ...extra });
  const sumar = n => { const f = new Date(hoy.getFullYear(), hoy.getMonth(), h + n); return { dia: f.getDate(), iso: `${f.getFullYear()}-${pad(f.getMonth() + 1)}-${pad(f.getDate())}` }; };
  const visa = { medio: "credito", auto: true, origen: "Visa" }, mp = { medio: "mp", auto: true, origen: "Mercado Pago" };

  if (cual === "viejo") {
    const viejo = [g("", "", 4800, "cafe", "Café Martínez", h, 0, { hormiga: true }), g("", "", 280000, "hogar", "Alquiler", 5), g("", "", 90000, "ropa", "Zapatillas", 8, -1, { cuotas: 3, medio: "credito" })]
      .map(({ de, pago, ...x }) => x);
    return { "gastos.v1": viejo, "gastos.presupuestos": { total: 800000, hormiga: 40000, cat: { cafe: 20000 } }, "gastos.ingresos": [{ id: "i", ts: 1, monto: 900000, concepto: "Sueldo", fecha: dia(1) }],
      "gastos.fijos": [{ id: "f", nombre: "Spotify", monto: 3900, cat: "suscripciones", medio: "credito", dia: 1, activo: true, ultimoMes: dia(1).slice(0, 7) }] };
  }

  const gastos = [
    // shared: 516.000, of which "a" paid 296.400
    g("ab", "b", 219600, "hogar", "Alquiler, primera parte", 3, 0, { medio: "transferencia" }), g("ab", "a", 60400, "hogar", "Alquiler, segunda parte", 3, 0, { medio: "transferencia" }),
    g("ab", "a", 93900, "super", "Carrefour", 12, 0, visa), g("ab", "a", 48600, "super", "Coto", h - 1, 0, { ...visa, ts: 9001, viaje: "v1" }),
    g("ab", "a", 61300, "servicios", "Edenor y Metrogas", 9), g("ab", "a", 32200, "salidas", "Cine", 14, 0, { ...mp, viaje: "v1" }),
    // only "a": 412.300
    g("a", "a", 4800, "cafe", "Café Martínez", h, 0, { ...mp, ts: 9002, hormiga: true }), g("a", "a", 168000, "ropa", "Regalo de aniversario", 10, 0, { medio: "credito", privado: true }), g("a", "a", 74500, "transporte", "YPF", 16, 0, visa),
    g("a", "a", 56000, "salud", "Gimnasio", 4), g("a", "a", 38200, "kiosco", "Kiosco", 18, 0, { hormiga: true, medio: "efectivo" }), g("a", "a", 3900, "suscripciones", "Spotify", 6, 0, visa), g("a", "a", 66900, "comida", "Almuerzos", 20, 0, mp),
    // only "b": 356.200
    g("b", "b", 12900, "salud", "Farmacity", h - 1, 0, { ts: 9000, viaje: "v1" }), g("b", "b", 143300, "ropa", "Ropa", 15, 0, { medio: "credito" }), g("b", "b", 200000, "otros", "Curso", 7),
    // the month before: a bit more by this day, and even between the two
    ...[["a", 79000, "transporte", "YPF", 11], ["a", 53000, "salud", "Gimnasio", 4], ["a", 55100, "comida", "Almuerzos", 14], ["a", 7100, "cafe", "Café Martínez", 9], ["a", 41300, "kiosco", "Kiosco", 16], ["a", 130600, "ropa", "Zapatillas", 6], ["a", 103900, "otros", "Varios", 2],
      ["b", 15200, "salud", "Farmacity", 7], ["b", 200000, "otros", "Curso", 7], ["b", 151000, "ropa", "Ropa", 17]].map(([p, m, cat, nota, d]) => g(p, p, m, cat, nota, d, -1)), g("ab", "a", 280000, "hogar", "Alquiler", 3, -1), g("ab", "b", 280000, "super", "Supermercado", 8, -1),
  ];
  for (let i = 2; i <= 7; i++) gastos.push(g("a", "a", 300000 + i * 23000 % 90000, "otros", "Varios", 8, -i), g("a", "a", 30000 + i * 7000 % 25000, "cafe", "Cafés", 12, -i, { hormiga: true }),
    g("b", "b", 280000 + i * 31000 % 80000, "otros", "Varios", 9, -i), g("ab", i === 3 ? "b" : "a", 260000, "hogar", "Alquiler", 3, -i), g("ab", i === 2 ? "a" : "b", 260000, "super", "Supermercado", 10, -i));

  for (const x of gastos) if (x.medio === "credito") x.tarjeta = x.pago === "a" ? "t1" : "t2";
  gastos.push(g("a", "a", 540000, "otros", "Celular nuevo", 12, -2, { medio: "credito", cuotas: 12, tarjeta: "t1" }));
  gastos.push(g("a", "a", 40500, "transporte", "Seguro del auto", sumar(7).dia, sumar(7).dia > h ? -1 : 0, { fijoId: "f5" }));
  const coto = gastos.find(x => x.nota === "Coto").id;
  const pend = (id, comercio, monto, hora, origen, medio) => ({ id, texto: `Pagaste $ ${monto} en ${comercio}`, pago: "a", estado: "pendiente", via: "servidor", recibido: hoy.getTime(), leido: true, monto, moneda: "ARS", comercio, fecha: dia(h), hora, medio, origen, cuotas: null, tipo: "consumo" });
  const real = l => l.map(x => ({ ...x, ts: Date.parse(`${x.fecha}T12:00`) + x.ts })); // the accounts need to know what came after their balance
  return {
    "gastos.v1": real(gastos),
    "gastos.hogar": [{ id: "hogar", nombres: { a: "Ale", b: pareja }, division: 50 }, { id: "persona|a", alias: "ale.gastos.mp", foto: "" }, { id: "persona|b", alias: "sol.gastos.mp", foto: "" },
      ...[["mp", "Mercado Pago", "a", 212300], ["banco", "Banco Galicia", "a", 186200], ["banco", "Cuenta DNI", "b", 118900], ["efectivo", "Efectivo", "ab", 104000], ["dolares", "Dólares", "ab", 640]].map(([tipo, nombre, de, saldo], i) => ({ id: `cuenta|${i + 1}`, tipo, nombre, de, saldo, desde: new Date(hoy.getFullYear(), hoy.getMonth(), 1).getTime() + i })),
      ...[["Café", "b", 9800, true], ["Leche, 2", "a", 3600], ["Detergente", "b", 2900], ["Yerba", "a"]].map(([texto, de, precio, hecho], i) => ({ id: `compra|${i}`, ts: i, texto, de, ...(precio ? { precio } : {}), ...(hecho ? { hecho } : {}) }))],
    "gastos.limites": [{ id: "a|total", monto: 800000 }, { id: "a|cafe", monto: 20000 }, { id: "a|transporte", monto: 90000 }, { id: "ab|total", monto: 600000 }, { id: "ab|super", monto: 150000 }],
    "gastos.pendientes": [pend("p1", "Rappi · La Birra Bar", 27400, "21:14", "Mercado Pago", "mp"), pend("p2", "YPF Av. Mitre", 35000, "18:02", "Visa Galicia ···4821", "credito"),
      { ...pend("p3", "Café Martínez", 4800, "09:36", "Mercado Pago", "mp") },
      { ...pend("p4", pareja || "Transferencia", 38400, "08:15", "Mercado Pago", "transferencia"), texto: `Recibiste $ 38.400${pareja ? ` de ${pareja}` : ""}`, tipo: "ingreso", cobro: "claro" }],
    "gastos.reglas": [{ id: "a|spotify", clave: "spotify", nombre: "Spotify", persona: "a", de: "a" }, ...["Coto", "Día", "Carrefour"].map(c => ({ id: `a|${c.toLowerCase()}`, clave: c === "Día" ? "dia" : c.toLowerCase(), nombre: c, persona: "a", de: "ab", parte: 50 }))],
    "gastos.fijos": [{ id: "f1", nombre: "Alquiler", monto: 280000, cat: "hogar", medio: "transferencia", dia: 3, activo: true, ultimoMes: dia(1).slice(0, 7), de: "ab", pago: "a", parte: 50 },
      { id: "f3", nombre: "Internet", monto: 28900, cat: "servicios", medio: "transferencia", dia: sumar(1).dia, activo: false, aPagar: true, ultimoMes: sumar(-32).iso.slice(0, 7), de: "ab", pago: "a", parte: 50 },
      { id: "f4", nombre: "Expensas", monto: 98000, cat: "hogar", medio: "transferencia", dia: sumar(3).dia, activo: false, aPagar: true, ultimoMes: sumar(-29).iso.slice(0, 7), de: "ab", pago: "b", parte: 50 },
      { id: "f5", nombre: "Seguro del auto", monto: 46200, cat: "transporte", medio: "debito", dia: sumar(7).dia, activo: true, ultimoMes: sumar(-23).iso.slice(0, 7), de: "a", pago: "a" },
      { id: "f2", nombre: "Spotify", monto: 3900, cat: "suscripciones", medio: "credito", dia: 6, activo: true, ultimoMes: dia(1).slice(0, 7), de: "a", pago: "a" }],
    "gastos.ingresos": real([{ id: "i1", ts: 1, monto: 1100000, concepto: "Sueldo", fecha: dia(1), de: "a" }, { id: "i2", ts: 2, monto: 980000, concepto: "Sueldo", fecha: dia(2), de: "b" }, { id: "p:c1", ts: 9003, monto: 45000, concepto: "Juan Pérez", fecha: dia(h - 1), hora: "11:20", origen: "Mercado Pago", de: "a", auto: true }]),
    // settled two and three months ago, so they do not move this month's balance
    "gastos.pagos": [{ id: "pg1", ts: 1, de: "b", monto: 260000, fecha: dia(27, -2) }, { id: "pg2", ts: 2, de: "a", monto: 260000, fecha: dia(26, -3) }],
    "gastos.metas": [{ id: "m1", ts: 1, nombre: "Vacaciones en la costa", objetivo: 1800000, fecha: `${hoy.getFullYear() + 1}-07-15` }, { id: "m2", ts: 2, nombre: "Lavarropas", objetivo: 750000 }, { id: "m3", ts: 3, nombre: "Viaje a Brasil", objetivo: 3000, moneda: "USD" }],
    "gastos.tarjetas": [{ id: "t1", ts: 1, nombre: "Visa Galicia", de: "a", cierre: sumar(-6).dia, vence: sumar(5).dia, ultimos: "4821", pagados: [-26, -57].map(n => sumar(n).iso.slice(0, 7)) }, { id: "t2", ts: 1, nombre: "Mastercard", de: "b", cierre: sumar(9).dia, vence: sumar(19).dia, pagados: [] }],
    "gastos.viajes": [{ id: "v1", ts: 1, nombre: "Mar del Plata", desde: sumar(-3).iso, hasta: sumar(2).iso, presupuesto: 250000 }],
    "gastos.comentarios": [{ id: "k1", gasto: coto, de: "a", texto: "Compré para toda la semana.", ts: hoy.getTime() - 5 * 36e5 }, { id: "k2", gasto: coto, de: "b", texto: "¿Trajiste café? No queda.", ts: hoy.getTime() - 4 * 36e5 }],
    "gastos.aportes": [["m1", "a", 300000, 5, -2], ["m1", "b", 250000, 6, -2], ["m1", "a", 180000, 5, -1], ["m1", "b", 200000, 8, -1], ["m2", "b", 220000, 12, -1], ["m2", "a", 110000, 4, 0], ["m3", "a", 400, 6, -1], ["m3", "b", 250, 7, 0]]
      .map(([meta, de, monto, d, mes], i) => ({ id: `ap${i}`, ts: i, meta, de, monto, fecha: dia(d, mes) })),
    "gastos.ultimaCopia": String(hoy.getTime() - 3 * 864e5),
    "gastos.instalarCerrado": "1",
    "gastos.dolares": { ts: Date.now(), data: [{ casa: "bolsa", venta: 1565 }, { casa: "blue", venta: 1590 }, { casa: "oficial", venta: 1510 }, { casa: "tarjeta", venta: 1963 }] },
  };
}

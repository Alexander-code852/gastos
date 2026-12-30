// Photo of a receipt: made smaller here, read by the server, and shown in the + panel to be checked. It is never saved.
import { categoriaDe } from "./bandeja.js";
import { S, demo } from "./almacen.js";
import { el, icono, fmt, usd, hoyIso, iso, say, hoja } from "./ui.js";
import { boton, alerta, cerrarHoja } from "./formulario.js";
import * as nube from "./nube.js";

const LADO = 2000, TOPE = 3.4e6;
export async function achicarFoto(archivo) {
  const img = await createImageBitmap(archivo, { imageOrientation: "from-image" });
  let lado = LADO, calidad = .82;
  try {
    for (;;) {
      const f = Math.min(1, lado / Math.max(img.width, img.height)), c = el("canvas", null, { width: Math.max(1, Math.round(img.width * f)), height: Math.max(1, Math.round(img.height * f)) }), x = c.getContext("2d");
      x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
      x.drawImage(img, 0, 0, c.width, c.height);
      const s = c.toDataURL("image/jpeg", calidad).split(",")[1];
      if (s.length <= TOPE || lado < 900) return s;
      lado *= .8; calidad = .75;
    }
  } finally { img.close(); }
}
// What was read, ready for the + panel. A date in the future or too old is more likely a misread.
export function deTicket(t, gastos, hoy) {
  const d = new Date(`${hoy}T12:00`); d.setFullYear(d.getFullYear() - 1);
  const fecha = t.fecha && t.fecha <= hoy && t.fecha >= iso(d) ? t.fecha : hoy, plata = t.moneda === "USD" ? usd : fmt;
  return { monto: t.total, usd: t.moneda === "USD", nota: t.comercio, fecha, cat: categoriaDe(gastos, t.comercio), texto: ["Leído de la foto. Revisá que esté bien antes de guardar.", t.moneda === "otra" ? "Parece estar en otra moneda." : "", !t.fecha ? "No se leyó la fecha: quedó la de hoy." : "", ...t.items.map(i => `${i.nombre}${i.monto ? `  ${plata(i.monto)}` : ""}`)].filter(Boolean).join("\n") };
}

let lista = false;
export function hojaTicket(alLeer) {
  const err = alerta(), elegir = boton("Sacar o elegir la foto", () => archivo.click(), "go"), estado = el("p", "sub", { role: "status" });
  const archivo = el("input", "vh", { type: "file", accept: "image/*", tabIndex: -1, "aria-hidden": "true", onchange: async () => {
    const f = archivo.files[0];
    archivo.value = "";
    if (!f) return;
    err.textContent = ""; elegir.disabled = true; estado.textContent = "Leyendo el ticket… tarda unos segundos.";
    try {
      let foto;
      try { foto = await achicarFoto(f); } catch { err.textContent = "No se pudo abrir esa foto. Probá con otra."; return; }
      const t = await nube.tickets.leer(foto);
      if (!elegir.isConnected) { say("Se leyó el ticket, pero cerraste el panel."); return; }
      cerrarHoja();
      alLeer(deTicket(t, S.gastos, hoyIso()));
    } catch (e) { err.textContent = e.name === "ErrorSync" ? e.message : "No se pudo leer el ticket. Cargalo a mano."; if (e.name !== "ErrorSync") console.error(e); } finally { estado.textContent = ""; elegir.disabled = false; }
  } });
  hoja("Foto del ticket", () => {
    const que = [el("div", "card line", el("span", "ic auto", icono("foto")), el("span", "grow", el("b", null, "Se completa solo"), el("span", null, "Lee el total, el comercio, la fecha y los productos"))), el("p", "sub", "La foto se manda por tu servidor a Claude, de Anthropic, solo para leerla. No se guarda en la app ni en tu servidor. Si el ticket muestra datos de la tarjeta o tu nombre, podés taparlos antes.")];
    if (demo) return [...que, el("p", "sub", "En la demostración no se mandan fotos.")];
    if (!nube.conectada()) return [...que, el("p", "sub", "Para usarlo hay que conectar la app en Ajustes → Compartir con tu pareja.")];
    elegir.disabled = !lista;
    if (!lista) nube.tickets.consultar().then(() => { lista = true; elegir.disabled = false; }, e => { err.textContent = e.message; });
    return [...que, archivo, err, estado, elegir];
  });
}

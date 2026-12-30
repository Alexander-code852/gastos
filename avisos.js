// Pure logic, no DOM and no network: reads purchase notices and statements. Tested by avisos.test.mjs with `node --test`.
//
// The real formats of each bank are not known, so nothing here targets one: these are generic, tolerant patterns.
//   Notices: a verb or noun ("pagaste", "compra", "consumo", "transferiste"), an amount with currency or after a label
//     ("Importe:"), a shop after "en"/"a" or after a label ("Comercio:"), plus optional date, time, card, last 4, installments.
//     Plain text or raw mail HTML.
//   CSV: ; tab , or | with a header anywhere in the first 40 rows, columns found by approximate name.
//   Pasted statement: "<date> [receipt no.] <description> [installment] <amount> [amount]", also split over a few lines.
// Bank and wallet names are only used to label where a notice came from.
//   Money coming in: "recibiste", "te transfirió", "se acreditó", salary deposits... `cobro` says if it is clearly income ("claro"),
//     the person's own money moving around ("propia"), a loan, or something that needs a look ("dudoso").
// What is not understood comes back with empty fields (or in `omitidos`) and its original text.

import { parteCuota } from "./logic.js";

const MAX_TEXTO = 2000, MAX_LINEA = 5000;
const pad = n => String(n).padStart(2, "0");
const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const cent = n => Math.round(n * 100);

// Lowercase without accents, one character for each original one, so positions found here are valid in the original.
const plano = s => String(s ?? "").replace(/[A-Z]+|[^\x00-\x7f]/g, c => {
  if (c.length > 1 || c < "\x80") return c.toLowerCase();
  const p = c.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return p.length === 1 ? p : c;
});

// ---------- Text cleanup ----------

const ENTIDADES = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", aacute: "á", eacute: "é", iacute: "í", oacute: "ó", uacute: "ú",
  ntilde: "ñ", uuml: "ü", Aacute: "Á", Eacute: "É", Iacute: "Í", Oacute: "Ó", Uacute: "Ú", Ntilde: "Ñ", dollar: "$", ordm: "º", deg: "°",
  middot: "·", bull: "•", hellip: "…", ndash: "-", mdash: "-", iexcl: "¡", iquest: "¿", zwnj: "", zwj: "", shy: "" };

const esHTML = s => /<(?:!doctype|html|body|table|tr|td|div|p|br|span|b|strong|h[1-6]|style)\b[^<>]*>/i.test(s);

// indexOf instead of a lazy regex: thousands of unclosed tags would make the regex quadratic.
function sinBloques(s, abre, cierra) {
  const low = s.toLowerCase();
  if (low.length !== s.length) return s;
  let out = "", i = 0;
  for (;;) {
    const a = low.indexOf(abre, i);
    const b = a < 0 ? -1 : low.indexOf(cierra, a + abre.length);
    if (b < 0) return out + s.slice(i);
    out += s.slice(i, a) + " ";
    i = b + cierra.length;
  }
}

function sinHTML(s) {
  for (const [a, b] of [["<!--", "-->"], ["<style", "</style>"], ["<script", "</script>"], ["<title", "</title>"]]) s = sinBloques(s, a, b);
  return s
    .replace(/[\r\n\t ]+/g, " ") // in HTML only the tags break lines
    .replace(/(\d)\s?<sup[^<>]*>\s?(\d\d)\s?<\/sup>/gi, "$1,$2") // cents written as superscript
    .replace(/<\/t[dh]\s*>/gi, "\t")
    .replace(/<(?:br|\/?(?:p|div|tr|table|li|ul|h[1-6]|section|header|footer|blockquote))\b[^<>]*>/gi, "\n")
    .replace(/<\/?[a-z!][^<>]*>/gi, "")
    .replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]{2,8}));/gi, (t, d, h, n) => {
      if (n) return ENTIDADES[n] ?? ENTIDADES[n.toLowerCase()] ?? t;
      const c = d ? Number(d) : parseInt(h, 16);
      return c > 0 && c <= 0x10ffff ? String.fromCodePoint(c) : " ";
    });
}

const normalizar = s => s.normalize("NFC").replace(/[\u200b-\u200f\u2060\ufeff\u00ad]/g, "").replace(/[\u00a0\u2000-\u200a\u202f\u3000]/g, " ")
  .replace(/[\u2212\u2013\u2014]/g, "-").replace(/\r\n?/g, "\n");

const ordenar = s => s.replace(/[ \t]+/g, " ").replace(/ ?\n[ \n]*/g, "\n").trim();

// ---------- Amounts ----------

// "1.234,56" "1,234.56" "1234.56" "27.400". With one kind of separator, exactly three digits after it mean thousands
// ("1.234" is 1234, never 1.23), in pesos and in dollars. Badly grouped numbers (dates, IPs, codes) are null.
function leerNumero(s) {
  s = s.replace(/[.,]+$/, "");
  if (/^\d+$/.test(s)) return s.length > 12 ? null : Number(s);
  if (/^0[.,]\d+$/.test(s) || /^\d+[.,]\d{1,2}$/.test(s) || /^\d{4,}[.,]\d{3}$/.test(s)) return cent(Number(s.replace(",", "."))) / 100;
  const m = /^(\d{1,3}(?:\.\d{3})+)(?:,(\d{1,2}))?$/.exec(s) ?? /^(\d{1,3}(?:,\d{3})+)(?:\.(\d{1,2}))?$/.exec(s);
  return m ? Number(`${m[1].replace(/[.,]/g, "")}.${m[2] ?? 0}`) : null;
}

const esUSD = s => /u\$[sd]|us\$|usd|dolar|dls/.test(s);
const RE_MONTO = /(?<![a-z])(u\$[sd]|us\$|usd|ar\$|ars|\$)\s{0,3}(?:-\s?)?(\d[\d.,]{0,19})(?!\d)|(?<![\d.,/-])(\d[\d.,]{0,19})\s{0,2}(pesos|ars|usd|dolares|us\$|u\$s)(?![a-z])/g;
const RE_MONTO_ETIQUETA = /\b(?:importe|monto|total|valor|suma de|pesos)(?: de| total)?\s{0,3}:?\s{0,3}(\d[\d.,]{0,19})(?![\d/:-])|\bpor\s(\d{1,3}(?:\.\d{3})*,\d\d)(?!\d)/g;

const AFAVOR = "reintegr\\w*|devol\\w*|devuel\\w*|reembols\\w*";
const RE_NO_MONTO = "cashback|ahorr\\w*|descuentos?|tope|hasta|minim[oa]|bonific\\w*|quedan?|impuestos?|iva|percepcion\\w*|puntos|mas de|superior\\w*|mayor\\w*|subtotal|comision|propina|cotizacion|tipo de cambio|disponibles?|costo de envio";
const RE_SI_MONTO = "compra|consumo|pago|pagaste|importe|monto|total|transferiste|transferencia|enviaste|gastaste|debit\\w+|cuotas? de|valor|por|recibiste|acredit\\w+";

// Every amount of the text, each judged by the words right before and after it.
function montosDe(p, tipo) {
  const hallados = [];
  for (const m of p.matchAll(RE_MONTO)) {
    const fin = m.index + m[0].length;
    const n = leerNumero(m[2] ?? m[3]);
    if (n > 0) hallados.push({ n, ini: m.index, fin, moneda: esUSD(m[1] ?? m[4]) || /^\s?(?:usd|dolares)\b/.test(p.slice(fin, fin + 10)) ? "USD" : "ARS" });
  }
  if (!hallados.length) for (const m of p.matchAll(RE_MONTO_ETIQUETA)) {
    const n = leerNumero(m[1] ?? m[2]), fin = m.index + m[0].length;
    if (n > 0) hallados.push({ n, ini: fin - (m[1] ?? m[2]).length, fin, moneda: "ARS" });
  }
  const aFavor = tipo === "devolucion" || tipo === "ingreso";
  const claves = new RegExp(`\\b(?:(${RE_NO_MONTO}${aFavor ? "" : "|" + AFAVOR})|(${RE_SI_MONTO}${aFavor ? "|" + AFAVOR : ""}))\\b`, "g");
  let previo = 0;
  for (const h of hallados) {
    // The label can sit on the line above the amount, so trailing blanks go before cutting at the last break.
    const antes = p.slice(Math.max(previo, h.ini - 60), h.ini).trimEnd().split(/[\n;]|[.!?]\s/).at(-1);
    const despues = p.slice(h.fin, h.fin + 40);
    previo = h.fin;
    const ultima = [...antes.matchAll(claves)].at(-1);
    if (/\b(?:saldo|limite|cupo)\b(?! insuf)(?:\W+\w+){0,4}\W*$/.test(antes) || ultima?.[1]
      || /^\s?(?:de|en)\s(?:descuento|ahorro|cashback|regalo|saldo|bonific|puntos)|^\s?(?:off|disponibles?)\b/.test(despues)
      || (!aFavor && /^\s?(?:de|en)\s(?:reintegro|devolucion)/.test(despues))) h.puntos = 0;
    else if (/\b(?:cuotas?(?: fijas?| iguales)?(?: sin interes)?(?: de)?|valor (?:de (?:la |cada )?)?cuota)\W*$/.test(antes)) { h.puntos = 4; h.deCuota = true; }
    else h.puntos = /\btotal\b[^\d]{0,20}$/.test(antes) ? 3 : ultima ? 2 : 1;
  }
  return hallados;
}

const elegirMonto = lista => lista.reduce((a, h) => h.puntos > (a?.puntos ?? 0) ? h : a, null);

// ---------- Dates and times ----------

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const NOMBRE_MES = "ene(?:ro)?|feb(?:rero)?|mar(?:zo)?|abr(?:il)?|may(?:o)?|jun(?:io)?|jul(?:io)?|ago(?:sto)?|sep(?:t(?:iembre)?)?|set(?:iembre)?|oct(?:ubre)?|nov(?:iembre)?|dic(?:iembre)?";
const numMes = s => MESES.indexOf(s.slice(0, 3) === "set" ? "sep" : s.slice(0, 3)) + 1;
const existe = (y, m, d) => m >= 1 && m <= 12 && d >= 1 && d <= new Date(y, m, 0).getDate();

const RE_FECHA = new RegExp([
  "(?<![\\d/.,-])(\\d{4})[-/](\\d{1,2})[-/](\\d{1,2})(?!\\d)", // 1-3
  "(?<![\\d/.,-])(\\d{1,2})([/.-])(\\d{1,2})\\5(\\d{4}|\\d{2})(?![\\d/-]|[.,]\\d)", // 4-7
  "(?<![\\d/.,-])(\\d{1,2})[/-](\\d{1,2})(?![\\d/-]|[.,]\\d)", // 8-9
  `(?<![\\d/.,-])(\\d{1,2})(?:\\s?[-/]\\s?|\\.?\\s(?:de\\s)?)(${NOMBRE_MES})\\b\\.?(?:(\\s?[-/]\\s?|\\s(?:del?\\s)?)(\\d{4}|\\d{2})(?![\\d:%/]|[.,]\\d|\\s?h))?`, // 10-13
  "\\b(hoy|ayer|anteayer)\\b", // 14
].join("|"), "g");

// Every date written in the text. iso is null when it is written like a date but no such day exists.
function fechasDe(p, hoy) {
  const out = [], hoyISO = iso(hoy.getFullYear(), hoy.getMonth() + 1, hoy.getDate());
  // Without a year: the most recent year in which that day exists and is not in the future.
  const sinAnio = (m, d) => {
    for (let y = hoy.getFullYear(), i = 0; i < 9; i++, y--) if (existe(y, m, d) && iso(y, m, d) <= hoyISO) return iso(y, m, d);
    return null;
  };
  const conAnio = (y, m, d) => existe(y, m, d) ? iso(y, m, d) : null;
  for (const x of p.matchAll(RE_FECHA)) {
    const antes = p.slice(Math.max(0, x.index - 24), x.index);
    const f = { ini: x.index, fin: x.index + x[0].length };
    if (x[1]) f.iso = conAnio(+x[1], +x[2], +x[3]);
    else if (x[4]) f.iso = conAnio(x[7].length === 2 ? 2000 + +x[7] : +x[7], +x[6], +x[4]);
    else if (x[8]) {
      if (x[0] === "24/7" || +x[9] > 12 || +x[8] > 31 || !+x[8] || !+x[9]) continue;
      if (/\b(?:cuotas?|cuo|cta|c)[.:\s]{0,3}(?:n\S{0,3}\s?)?$/.test(antes) || /^\s?cuotas?/.test(p.slice(f.fin, f.fin + 8))) continue;
      f.iso = sinAnio(+x[9], +x[8]);
    } else if (x[10]) {
      const m = numMes(x[11]);
      let y = x[13] ? (x[13].length === 2 ? 2000 + +x[13] : +x[13]) : null;
      // "12 dic 14 empanadas": after a plain space, a number that is not a recent year belongs to something else.
      if (y && x[12].trim() === "" && Math.abs(y - hoy.getFullYear()) > 5) { y = null; f.fin -= x[12].length + x[13].length; }
      f.iso = y ? conAnio(y, m, +x[10]) : sinAnio(m, +x[10]);
    } else {
      if (/\b(?:de|desde|hasta)\s$/.test(antes)) continue;
      f.relativa = true;
      const d = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - ["hoy", "ayer", "anteayer"].indexOf(x[14]));
      f.iso = iso(d.getFullYear(), d.getMonth() + 1, d.getDate());
    }
    f.ajena = /\b(?:vence|vencimiento|venc|hasta|cierre|valid[ao]|llega|entrega)\b[^\d]*$/.test(antes);
    out.push(f);
  }
  return out;
}

function elegirFecha(p, hoy) {
  const f = fechasDe(p, hoy).filter(x => !x.ajena);
  return f.find(x => !x.relativa) ?? f[0] ?? null;
}

const RE_HORA = /(?<![\d:.,$/-])([01]?\d|2[0-3])(?::([0-5]\d)(?::[0-5]\d)?(?![\d:])(?:\s?([ap])\.?\s?m\b)?|[.h]([0-5]\d)\s?hs?\b|\s?hs\b)/g;
// Mails can carry their own sending time, so the time next to the purchase date is preferred.
function horaDe(p, fecha) {
  const horas = [...p.matchAll(RE_HORA)];
  const m = (fecha && horas.find(h => h.index >= fecha.fin && h.index - fecha.fin < 25)) ?? horas[0];
  if (!m) return "";
  let h = +m[1];
  if (m[3] === "p" && h < 12) h += 12;
  if (m[3] === "a" && h === 12) h = 0;
  return `${pad(h)}:${m[2] ?? m[4] ?? "00"}`;
}

// ---------- Installments ----------

const cuotasOk = (nro, total) => nro >= 1 && nro <= total && total > 1 && total <= 60 ? { nro, total } : null;
const RE_CUOTA = /\b(?:cuotas?|cuo|cta|c)(?:\.|\b)?[\s:]{0,2}(?:n\S{0,3}\s)?(\d{1,2})\s?(?:\/|de)\s?(\d{1,2})(?![\d/])|(?<![\d/])(\d{1,2})\/(\d{1,2})\s?cuotas?\b/;

function cuotasDe(p) {
  const m = RE_CUOTA.exec(p);
  if (m) return cuotasOk(+(m[1] ?? m[3]), +(m[2] ?? m[4]));
  for (const x of p.matchAll(/(?<![\d/.,])(\d{1,2})\s(?:cuotas|pagos)\b/g))
    if (!/\b(?:hasta|desde|o)\s$/.test(p.slice(Math.max(0, x.index - 8), x.index))) return cuotasOk(1, +x[1]);
  return null;
}

// ---------- Payment method and origin ----------

const MARCAS = [["Visa", /\bvisa\b/], ["Mastercard", /\bmaster\s?card\b|\bmaster\b/], ["American Express", /\bamerican express\b|\bamex\b/],
  ["Cabal", /\bcabal\b/], ["Maestro", /\bmaestro\b/], ["Naranja", /\btarjeta naranja\b|\bnaranja (?:clasica|visa|mastercard)\b/]];
const BILLETERAS = [["Mercado Pago", /\bmercado\s?pago\b(?!\*)/], ["Ualá", /\buala\b/], ["Naranja X", /\bnaranja x\b/], ["Personal Pay", /\bpersonal pay\b/],
  ["Cuenta DNI", /\bcuenta dni\b/], ["MODO", /\b(?:con|en|desde|app) modo\b|^modo\b/], ["Brubank", /\bbrubank\b/], ["Lemon", /\blemon (?:cash|card)\b/],
  ["Prex", /\bprex\b/], ["Belo", /\b(?:tarjeta|app) belo\b/], ["AstroPay", /\bastropay\b/], ["Claro Pay", /\bclaro pay\b/]];
const BANCOS = [["Galicia"], ["Santander"], ["BBVA"], ["ICBC"], ["HSBC"], ["Supervielle"], ["Credicoop"], ["Comafi"], ["Macro", 1], ["Nación", 1],
  ["Provincia", 1], ["Patagonia", 1], ["Ciudad", 1], ["Hipotecario", 1], ["Itaú", 1]]
  // Names that are also common words only count next to "banco" or a card brand.
  .map(([n, comun]) => [n, new RegExp(`${comun ? "\\b(?:banco|visa|mastercard|amex|cabal)(?: de(?: la)?)? " : "\\b"}${plano(n)}\\b`)]);
const RE_ULTIMOS4 = /(?:terminad[ao]s? en|finalizad[ao]s? en|termina en|terminacion|\*{2,}|x{3,}|[•·.…]{2,}|…|[*x](?=\d{4}\b))[\s-]{0,2}(\d{4})\b(?![.,/-]\d)|\b(?:tarjeta|visa|mastercard|master|amex|cabal|maestro|debito|credito|tc|td|galicia|santander|bbva|icbc)(?: nro\.?| n[°º])?\s(\d{4})\b(?![.,/-]\d)/;

function medioYOrigen(p) {
  const buscarEn = lista => lista.find(([, re]) => re.test(p))?.[0] ?? "";
  const marca = buscarEn(MARCAS), billetera = buscarEn(BILLETERAS), banco = buscarEn(BANCOS);
  const u = RE_ULTIMOS4.exec(p), ultimos = u?.[1] ?? u?.[2];
  const tarjeta = [marca, banco, ultimos ? `···${ultimos}` : ""].filter(Boolean).join(" ");
  const origen = [billetera, ultimos && !marca && !banco ? `Tarjeta ···${ultimos}` : tarjeta].filter(Boolean).join(" · ");
  let medio = null;
  if (/\btransf(?:erencia|eriste|erimos|erido|\.|\b)|\benviaste\b/.test(p)) medio = "transferencia";
  else if (/\bdebito\b|\bdeb\b|\btd\b/.test(p) || marca === "Maestro") medio = "debito";
  // A card named without "débito" is taken as credit: debit ones usually say so.
  else if (/\bcredito\b|\btc\b/.test(p) || marca) medio = "credito";
  else if (billetera === "Mercado Pago") medio = "mp";
  return { medio, origen };
}

// ---------- Shop names ----------

const RE_PROCESADOR = /^(?:(?:merpago|mercado ?pago|mercpago|mpago|mp|payu|dlo?|dlocal|google|paypal|pp|ebanx|sumup|sq|stripe|tiendanube|mobbex|getnet|decidir|todopago|gocuotas|viumi)\s{0,2}\*+\s{0,2}|merpago\s+)(?=.*[a-z]{2})/;
const RE_SUCURSAL = /[\s-]+(?:suc(?:ursal)?|local|loc|tienda|terminal|term|caja|nro|n[°º])(?:\.\s?|\s)?#?\d+\b.*$/;
const RE_SOCIEDAD = /[\s,]+(?:s\.? ?a\.?|s\.? ?r\.? ?l\.?|s\.? ?a\.? ?s\.?|s\.?a\.?c\.?i\.?f?\.?(?:i\.?a\.?)?|s\.?a\.?i\.?c\.?|c\.?i\.?c\.?s\.?a\.?)$/;
const SIGLAS = new Set(["bbva", "icbc", "sube", "arca", "afip", "aysa", "osde", "oca", "aca", "uba", "hbo", "tv", "sa", "sas", "atm", "usa", "iva"]);
const MENORES = new Set(["de", "del", "la", "las", "el", "los", "y", "e", "con", "en", "a"]);

function quitar(nombre, re) {
  const m = re.exec(plano(nombre));
  if (!m) return nombre;
  const resto = m.index === 0 ? nombre.slice(m[0].length) : nombre.slice(0, m.index);
  return /[\p{L}\d]/u.test(resto) ? resto : nombre;
}

function capitalizar(s) {
  if (/\p{Ll}/u.test(s) && /\p{Lu}/u.test(s)) return s; // already written by someone: "McDonald's"
  return s.toLowerCase().split(" ").map((w, i) => {
    const p = plano(w).replace(/[^a-z]/g, "");
    if (i && MENORES.has(p)) return w;
    if (SIGLAS.has(p) || /^(?:[a-z]\.){2,}[a-z]?$/.test(w) || (/^[^aeiou]{2,4}$/.test(p) && !["mc", "dr", "sr", "st"].includes(p))) return w.toUpperCase();
    return w.replace(/(^|[^\p{L}\d'’])(\p{L})/gu, (t, a, b) => a + (a === "." ? b : b.toUpperCase()));
  }).join(" ");
}

function limpiarComercio(crudo) {
  let s = String(crudo ?? "").replace(/\p{Extended_Pictographic}|\ufe0f/gu, " ").replace(/\s+/g, " ").replace(/^[\s*:;,.'"“”«»()-]+|[\s*:;,'"“”«»(-]+$/g, "").slice(0, 80);
  s = quitar(quitar(s, RE_PROCESADOR), RE_SUCURSAL);
  s = quitar(s, /\s#?\d{5,}\b.*$/).replace(/\*+/g, " ").replace(/\s+/g, " ").replace(/(?<=[\p{L}\d]{2})\.$/u, "").trim().slice(0, 60);
  return /\p{L}/u.test(s) ? capitalizar(s) : "";
}

// How the app names an expense that came from one row of a statement: "Fravega · cuota 3/12".
const RE_NOTA_CUOTA = /\s·\scuota \d{1,2}\/\d{1,2}$/;

// Comparison key, letters and digits only: "Pedidos Ya" and "PEDIDOSYA" match. Drops the processor, branch, legal suffix and
// domain. It is compared whole, never by prefix, so "Día" and "Diarco" stay apart, and so do "Rappi" and "Rappi Prime":
// one is an order and the other a subscription, which usually deserve different categories.
export function claveComercio(nombre) {
  let s = quitar(quitar(quitar(plano(nombre).trim().slice(0, 200), RE_NOTA_CUOTA), RE_PROCESADOR), RE_SUCURSAL);
  s = quitar(s, /^(?:https?:\/\/)?www\./);
  s = quitar(s, RE_SOCIEDAD);
  s = quitar(s, /(?<=[a-z\d]{2})\.com(?:\.ar)?\b.*$/);
  s = quitar(s, /(?<=[a-z].*[a-z])\s#?\d{3,}$/);
  return s.replace(/[^\p{L}\d]/gu, "") || plano(nombre).slice(0, 200).replace(/[^\p{L}\d]/gu, "");
}

const RE_ETIQUETA_COMERCIO = /\b(?:nombre del comercio|comercio|establecimiento|local|negocio|destinatario|beneficiario|vendedor|empresa)(?:\s{0,3}:\s{0,3}|\s?\n)(?=\S)/g;
const RE_ETIQUETA = /^(?:fecha|hora|monto|importe|tarjeta|total|cuotas?|moneda|codigo|estado|nro|numero|comercio|medio)\b/;
const RE_PALABRA_AVISO = /\b(?:\w+[ai]ste|compra|consumo|pago|pagaste|gastaste|transferencia|transferiste|recibiste|extraccion|retiro|importe|monto|total|valor|saldo|limite|disponible|debito|credito|cuotas?|tarjeta|visa|mastercard|amex|cabal|banco|mercado pago|uala|devolucion|reintegro|aviso|alerta|hola|tu|te|por|ars|usd|fecha|hora|precio|descuento|promo|terminada)\b/;
// What follows "en" or "a" without being a shop.
const RE_NO_COMERCIO = /^(?:\d{1,2}\s(?:cuotas?|pagos?|hs)|\d{1,2}[:/]|\d[\d.,]*(?:\s|$)|u?\$|us\$|ars\b|usd\b|un(?:a|os)?\s(?:pago|cuota|minuto)|cuotas?\b|pesos\b|dolares\b|efectivo\b|linea\b|curso\b|caso\b|total\b|tu\b|tus\b|su\b|sus\b|vos\b|nuestr|las?\s(?:\d|cuentas?|tarjetas?|app|web|fecha|hora|sucursal)|el\s(?:dia|cajero|resumen|exterior|pais|momento|\d)|los\s(?:proximos|datos)|esta\b|este\b|traves\b|partir\b|nombre\b|cuenta\b|pagar\b|confirmar\b|autorizar\b|terceros\b|hoy\b|ayer\b|(?:visa|mastercard)\s(?:terminad|\d))/;
const RE_FIN = /\n|\t|;|\||\s-\s|[!?](?:\s|$)|,\s|\s(?:por|de)\s(?=(?:un |el |la )?(?:total|monto|importe|valor|suma|u?\$|us\$|usd|ars|\d))|\s(?:u\$[sd]|us\$|usd|ars|ar\$|\$)|\scon\s(?=(?:tu|su|la|el|una?|tarjeta|visa|master|mastercard|amex|cabal|maestro|debito|credito|dinero|saldo|qr|modo|mercado|naranja|uala|cuenta|terminac)\b)|\s(?:mediante|usando|desde|a traves|a las|el dia|hoy|ayer|en \d{1,2} (?:cuotas?|pagos?)|en cuotas|en (?:un|1) pago|cuotas?|c\.\d|fecha|importe|monto|tarjeta|terminad[ao]|saldo|disponible|cod(?:igo)?|autoriz\w*|aprobad[ao]|(?:fue|ha sido|esta|se|no (?:se|pudo|fue))\s|ya\s|nro|usd|a tu|en tu|en la (?:cuenta|tarjeta))\b|\sy\s(?=(?:ganaste|ahorraste|sumaste|tenes|recibi\w+|te|tu|el|se)\b)|\sel\s(?=\d)|\s\(|\s\d{1,2}[/-]\d{1,2}(?!\d)|\s\d{1,2}\s(?:ene|feb|mar|abr|may|jun|jul|ago|sep|set|oct|nov|dic)[a-z]*\b|\s\d{1,2}:\d\d|\s\d{4}-\d\d-|\s\*{2,}/;

function recortar(texto, p, ini) {
  const trozo = p.slice(ini, ini + 90), m = RE_FIN.exec(trozo);
  let fin = m ? m.index : trozo.length;
  // A full stop ends the name unless it belongs to an abbreviation ("Dr. ", "S.A. ").
  for (const x of trozo.slice(0, fin).matchAll(/([a-z\d]+)\.\s/g)) if (x[1].length > 2 || /^\d+$/.test(x[1])) { fin = x.index + x[1].length; break; }
  return texto.slice(ini, ini + fin);
}

function comercioDe(texto, p, tipo, monto) {
  const limpio = ini => {
    const m = /^(?:(?:el |la )?(?:comercio|local|establecimiento|tienda)\s)/.exec(p.slice(ini, ini + 24));
    const crudo = recortar(texto, p, ini + (m?.[0].length ?? 0));
    return [limpiarComercio(crudo), crudo];
  };
  if (tipo === "ingreso") return remitenteDe(texto, p, limpio);
  for (const m of p.matchAll(RE_ETIQUETA_COMERCIO)) {
    const ini = m.index + m[0].length;
    if (RE_ETIQUETA.test(p.slice(ini, ini + 20))) continue;
    const r = limpio(ini);
    if (r[0]) return r;
  }
  const verbo = /\b(?:pagaste|pagar|pago|transferiste|transferencia|transferido|enviaste|envio|mandaste|debito automatico|suscripcion)\b/;
  for (const m of p.matchAll(/(?<![a-z\d])(en|a|de)\s+/g)) {
    const ini = m.index + m[0].length, sigue = p.slice(ini, ini + 30), antes = p.slice(Math.max(0, m.index - 70), m.index);
    if (RE_NO_COMERCIO.test(sigue)) continue;
    if (m[1] === "a" && !verbo.test(antes)) continue;
    if (m[1] === "de" && !/\b(?:debito automatico|suscripcion|factura|boleta|servicio)\s$/.test(antes)) continue;
    const r = limpio(ini);
    if (r[0]) return r;
  }
  // "VISA 4821: COTO SUC 123 $ 12.500": no preposition, so only words in capitals on the amount's line are trusted.
  if (monto) {
    const desde = texto.lastIndexOf("\n", monto.ini) + 1, hasta = texto.indexOf("\n", monto.fin);
    for (const parte of [texto.slice(desde, monto.ini).slice(-120), texto.slice(monto.fin, hasta < 0 ? undefined : hasta).slice(0, 120)]) {
      let s = parte;
      for (const re of [RE_ULTIMOS4, ...[...MARCAS, ...BILLETERAS, ...BANCOS].map(x => x[1])]) s = tapar(s, re);
      s = s.replace(/(?<![\p{L}\d])(?:\d{1,2}[/:-]\d{1,2}(?:[/:-]\d{2,4})?|COMPRA|CONSUMO|PAGO|TARJETA|BANCO|D[EÉ]BITO|CR[EÉ]DITO|APROBAD[AO]|AUTORIZAD[AO]|RECHAZAD[AO]|DENEGAD[AO]|AVISO|POR|DE|CON|EN|IMPORTE|MONTO|TOTAL|ARS|USD|HS|SALDO|FECHA|CUOTAS?)(?![\p{L}\d]):?/gu, x => "  ".padEnd(x.length));
      const m = /(?<![\p{L}\d])(?:(?:LA|EL|MC|DR) )?\p{Lu}[\p{Lu}\d&.'*]{2,}(?: [\p{Lu}\d&.'*]+)*(?![\p{L}])/u.exec(s);
      if (m) return [limpiarComercio(m[0]), m[0]];
    }
    // "Farmacia Central $ 6.700": capitalized words right before the amount, if none is a word of the notice itself.
    const m = /(?:^|[.:!]\s|\s-\s)(\p{Lu}[\p{L}\d&.'’]*(?: [\p{Lu}\d][\p{L}\d&.'’]*){0,4})\s?:?\s?$/u.exec(texto.slice(desde, monto.ini).slice(-80));
    if (m && !RE_PALABRA_AVISO.test(plano(m[1]))) return [limpiarComercio(m[1]), m[1]];
  }
  return ["", ""];
}

// Who sent the money, or failing that what it is for. The salary goes first: it says more than the employer's legal name.
const RE_HABERES = /\b(?:haberes|(?<!\b(?:cuenta|cta\.?|caja|ahorro) )sueldo|aguinaldo|jubilacion)\b/;
const RE_REMITENTE = /\b(?:remitente|ordenante|originante|enviad[ao] por|de parte de|titular(?: de)?(?: la cuenta)?(?: de)? origen|(?<=\n\s?)(?:de|origen|nombre))\s?(?::|\n|(?<=(?:por|de)))\s?(?=\S)/g;
const RE_SUJETO = /(?<![\p{L}\d])(\p{Lu}[\p{L}'’.]*(?:\s(?:\p{Lu}[\p{L}'’.]*|de|del|la|las|los|y)){0,5})\s(?:ya\s)?te\s(?:transfiri|envi|mand|deposit|pag|pas)/gu;
const RE_NO_REMITENTE = /^(?:hola|ya|se|hoy|ayer|aviso|alerta|tu|una?|el|la|haberes|terceros|dinero|plata|mercado pago|uala|cuenta|caja|transferencia|pago|deposito|fondos)\b/;
const RE_COLA_REMITENTE = /[\s,(-]+(?:cuit|cuil|cbu|cvu|alias|dni|desde|motivo|concepto|referencia|ref|banco|bco|coelsa|id|el|a las|fue|se|ya|y(?=$|\s\$))\b.*$/;
function remitenteDe(texto, p, limpio) {
  const sueldo = RE_HABERES.exec(p);
  if (sueldo) return [{ aguinaldo: "Aguinaldo", jubilacion: "Jubilación" }[sueldo[0]] ?? "Sueldo", ""];
  const probar = ini => {
    if (!/^\p{L}/u.test(texto.slice(ini, ini + 1)) || RE_NO_REMITENTE.test(p.slice(ini, ini + 20))) return null;
    const [n, crudo] = limpio(ini), corto = limpiarComercio(quitar(n, RE_COLA_REMITENTE));
    return corto ? [corto, crudo] : null;
  };
  for (const m of p.matchAll(RE_REMITENTE)) { const r = probar(m.index + m[0].length); if (r) return r; }
  for (const m of texto.matchAll(RE_SUJETO)) {
    const s = m[1].replace(/^(?:Hola|Ya|Hoy|Aviso|Alerta)\s+/, "");
    if (!RE_NO_REMITENTE.test(plano(s))) return [limpiarComercio(s), s];
  }
  for (const m of p.matchAll(/\bde\s+/g)) {
    const ini = m.index + m[0].length, r = /^\p{Lu}/u.test(texto.slice(ini, ini + 2)) && probar(ini);
    if (r) return r;
  }
  for (const m of p.matchAll(/\b(?:motivo|concepto|referencia|detalle)\s?:\s?(?=\p{L}{3})/gu)) { const r = probar(m.index + m[0].length); if (r && !/^(?:varios|var|otros|sin )/.test(plano(r[0]))) return r; }
  return ["", ""];
}

// Blanks out what matches, keeping positions.
function tapar(s, re) {
  const m = re.exec(plano(s));
  return m ? s.slice(0, m.index) + " ".repeat(m[0].length) + s.slice(m.index + m[0].length) : s;
}

// ---------- Kind of notice ----------

// Security footers ("si no reconocés esta compra...", "nunca te pediremos tu clave") would read as rejections or codes.
const sinPie = p => p.replace(/[^\n.!?]+(?:[.!?](?!\s|$)[^\n.!?]*)*[.!?\n]*/g, o =>
  /^\W*(?:si\s|nunca|jamas|no compartas|record[ae]|te recordamos|ante cualquier)/.test(o) || (/^\W*(?:por|para) (?:tu|mayor|su) seguridad/.test(o) && !/\$\s?\d/.test(o))
    ? o.replace(/[^\n]/g, " ") : o);

const RE_CODIGO = /\b(?:codigo|clave|token|pin|otp)\b(?!\s?(?:de )?(?:la )?(?:autoriz|operaci|comerc|barra|transacc|refer|aprobac|pago|reserva|seguim|postal|cliente|qr))[^\n.$]{0,70}?(?<![\d.,$/-])(?!08[01]0)\d{3,4}[ -]?\d{0,4}\b(?![.,/:]\d)|(?<![\d.,$/-])\d{4,8}\s(?:es|como)\s(?:tu|el|su)\s(?:codigo|clave|token|pin)\b/;
const RE_RECHAZO = /\brechaz|\bdeneg|\bdeclinad|\bno (?:se pudo|pudimos|pudo|fue (?:aprobad|autorizad|posible|procesad)|autorizad|aprobad)|\bfondos insuficientes|\bsaldo insuficiente|\bsin fondos|\bfallid|\bfallo (?:el|tu) (?:pago|compra)/;
const RE_DEVOLUCION = /\bdevoluci|\bdevolvi|\bdevuel|\breintegr|\bcontracargo|\breembols|\breverso|\breversad|\banulaci|\bnota de credito/;
const RE_ANULADA = /\b(?:compra|pago|consumo|operacion|transaccion)\b(?:[^\n.]|\.\d){0,60}\b(?:anulad|cancelad|devuelt|reversad)[ao]/;
const RE_INGRESO = /\brecibiste\b|\bte (?:transfirio|transfirieron|envio|enviaron|mando|mandaron|deposit\w+|pago|pagaron)\b|\b(?:transferencia|dinero|deposito|pago)s? recibid[ao]|\brecibimos (?:una |tu )?(?:transferencia|deposito)|\bingres(?:o|aron|aste)\s(?:dinero|plata|u?\$|una transferencia)|\bacredit(?:o|amos|aron|acion|ado|ada)\b|\bcobraste\b|\btransferencia\b(?:[^\n.]|\.\d){0,60}\b(?:a|en) tu (?:cuenta|favor)|\bdeposito de haberes/;
const RE_FUERTE = /\b(?:pagaste|compraste|gastaste|consumiste|transferiste|enviaste|retiraste|extrajiste)\b|\b(?:realizaste|hiciste|registramos|registro|registraste|efectuaste|aprobamos|autorizamos|detectamos|tuviste|realizo|efectuo)\b(?:[^\n.]|\.\d){0,30}\b(?:compra|consumo|pago|gasto|transaccion|operacion|transferencia|extraccion)|\b(?:compra|consumo|pago|transaccion|transferencia|operacion|debito)\b(?:[^\n.]|\.\d){0,30}\b(?:aprobad|autorizad|realizad|exitos|efectuad|confirmad|registrad|enviad)[ao]|\b(?:se debito|debitamos|se te debito|te cobramos)\b/;
const RE_DEBIL = /\b(?:suscripcion|factura|compra|consumo|pago|importe|debito|extraccion|transferencia|comercio|establecimiento)\b/;
const RE_PAGO_TARJETA = /\b(?:pagaste|pago|recibimos|abonaste)\b[^\n.$]{0,25}\b(?:resumen|tarjeta de credito|tu (?:tarjeta|visa|mastercard|amex))\b(?! terminad)/;
const RE_AVISO_SUELTO = /\d\s?%|\bpromo|\baprovech|\bsorteo|\boferta|\bhasta \d+ cuotas|\bresumen\b|\bvence|\bvencio|\bvencimiento|\bdispositivo|\binici\w+ sesion|\bprestamo|\bpreaprobad|\bpre-aprobad|\bproxima compra|\bsuma puntos|\bgana\b|\bbeneficio/;

// Money that comes in but is not new: it was already theirs, or has to be paid back.
const RE_PROPIA = /\bentre (?:tus |mis |sus )?cuentas\b|\bcuentas? propias?\b|\bpropia cuenta\b|\bmism[ao] titular|\bdesde (?:tu|mi) (?:cuenta|caja)|\brescat\w+|\bfondos? comun|\bfci\b|\bplazos? fijos?\b|\binversion(?:es)?\b|\bventa de (?:dolares|usd|acciones|bonos|cedears)|\bingresaste\b/;
const RE_PRESTAMO = /\bprestamo|\badelanto\b|\bcredito (?:otorgado|personal|preaprobado)/;
// Words that make it a request, a promise, a promotion or something of yours that reached somebody else.
const RE_COBRO_DUDOSO = /\bsolicitud|\bsolicit[aoe]|\bpedid[oa]|\bpidio|\binvitacion|\bpendiente|\bprogramad|\ben proceso|\ba confirmar|\bestimad|\bvas a (?:recibir|cobrar)|\bpodes (?:recibir|cobrar)|\bcup[oó]n|\bvoucher|\bregalo|\bcashback|\bbonificaci|\bpremio|\bdescuento|\bcredito de\b|\b(?:tu|su|el) (?:pago|compra|consumo|cuota|factura|transferencia|envio)\b|\bcompra\b|\bconsumo\b|\bfactura|\bpago de (?:servicios?|tarjeta|la |tu |impuestos)|\btransferencia (?:enviada|a (?!tu|favor|su ))|\b(?:cuenta|saldo) de(?:l)? (?:destin|benefici)|\bdestinatari|\bbeneficiari|\bno (?:recib|se acredit|fue acredit)|\bsi (?:recib|te transf)/;
const claseCobro = p => RE_PROPIA.test(p) ? "propia" : RE_PRESTAMO.test(p) ? "prestamo" : null;

const traeCodigo = p => p.split(/\n|[.!?]\s/).some(o => RE_CODIGO.test(o) && !/\b(?:nunca|jamas)\b/.test(o));
// Security codes have no place in an expense list: their digits are hidden, amounts stay readable.
export function taparCodigos(texto) {
  const plano = String(texto).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return traeCodigo(plano) ? String(texto).replace(/(?<![\d.,$/-]|\$ )(?:\d{3,4}[ -]\d{3,4}|\d{3,8})(?!\d|[.,/:-]\d)/g, "••••") : texto;
}

// { tipo, vacio }: vacio means its figures are not a movement (codes, promotions, "tu resumen ya está").
function tipoDe(crudo, p) {
  if (traeCodigo(crudo) && !/\bpagaste\b|\brealizaste\b/.test(p)) return { tipo: "desconocido", vacio: true };
  if (RE_RECHAZO.test(p)) return { tipo: "rechazado" };
  if (RE_ANULADA.test(p)) return { tipo: "devolucion" };
  const pos = re => { const i = p.search(re); return i < 0 ? Infinity : i; };
  const fuerte = pos(RE_FUERTE), devolucion = pos(RE_DEVOLUCION), ingreso = pos(RE_INGRESO);
  const suelto = RE_AVISO_SUELTO.test(p), promo = suelto && ingreso === Infinity && !/\bte (?:devolv|reintegr|reembols)/.test(p);
  // The first thing the notice says is what it is about: "compra por $ 5.400 ... reintegro de $ 500" is still a purchase.
  if (devolucion < fuerte && !promo) {
    const debil = pos(/\b(?:compra|consumo)\b/);
    if (devolucion < debil || !/\$/.test(p.slice(debil, devolucion))) return { tipo: "devolucion" };
  }
  if (ingreso < fuerte) return { tipo: "ingreso" };
  if (RE_PAGO_TARJETA.test(p) && !/\bcon (?:tu|la) (?:tarjeta|visa|mastercard|amex)/.test(p)) return { tipo: "desconocido" };
  if (fuerte < Infinity) return { tipo: "consumo" };
  if (suelto) return { tipo: "desconocido", vacio: true };
  return { tipo: null };
}

const vacio = texto => ({ monto: null, moneda: "ARS", comercio: "", fecha: null, hora: "", medio: null, origen: "", cuotas: null, tipo: "desconocido", texto });

// `texto` keeps the notice as it came; from an HTML mail it keeps the readable text, since the raw one starts with styles.
// `monto` is always one installment when `cuotas` is set: "$30.000 en 3 cuotas" gives 10.000 and { nro: 1, total: 3 }.
export function parsearAviso(texto, hoy = new Date()) {
  const crudo = String(texto ?? "").slice(0, 1_000_000);
  const html = esHTML(crudo);
  const t = ordenar(normalizar(html ? sinHTML(crudo) : crudo)).slice(0, 20_000);
  const out = vacio((html ? t : crudo).slice(0, MAX_TEXTO));
  if (!t) return out;
  const entero = plano(t), p = sinPie(entero);
  const { tipo, vacio: nada } = tipoDe(entero, p);
  if (nada) return out;

  const montos = montosDe(p, tipo), monto = elegirMonto(montos);
  const [comercio, crudoComercio] = comercioDe(t, p, tipo, monto);
  // Without the shop's name: "Hotel Galicia" must not become the bank, nor "Bar 12 de Octubre" the date.
  const corte = crudoComercio ? t.indexOf(crudoComercio) : -1;
  const resto = corte < 0 ? p : p.slice(0, corte) + " ".repeat(crudoComercio.length) + p.slice(corte + crudoComercio.length);
  const { medio, origen } = medioYOrigen(resto);
  out.tipo = tipo ?? (monto && (RE_DEBIL.test(p) || comercio || /·\d{4}/.test(origen)) ? "consumo" : "desconocido");
  const fecha = elegirFecha(resto, hoy);
  Object.assign(out, { comercio, medio, origen, fecha: fecha?.iso ?? null, hora: horaDe(resto, fecha), cuotas: cuotasDe(p) });
  if (!comercio && /\b(?:extraccion|retiraste|extrajiste)\b/.test(p)) out.comercio = "Extracción de efectivo";
  if (out.cuotas && !out.medio) out.medio = "credito";
  if (tipo === "ingreso") {
    // Two different amounts, without counting balances and the like: which one came in is a guess.
    const varios = new Set(montos.filter(h => h.puntos > 0).map(h => h.n)).size > 1;
    out.cobro = claseCobro(p) ?? (!monto || varios || RE_COBRO_DUDOSO.test(p) || RE_AVISO_SUELTO.test(p) ? "dudoso" : "claro");
    out.cuotas = null;
  }
  if (monto) {
    out.moneda = monto.moneda;
    out.monto = out.cuotas && !monto.deCuota && !RE_CUOTA.test(p) ? parteCuota(monto.n, out.cuotas.total, 0) : monto.n;
  }
  return out;
}

// ---------- Statements: reading rows ----------

// A cell or column that is an amount, with its sign: "-1.234,56" "1.234,56-" "(1.234,56)" "$ -5" "USD 15,99".
function leerCelda(s) {
  const m = /^(\(|-)?\s*(u\$[sd]|us\$|usd|ar\$|ars|\$)?\s*([-+])?\s*(\d[\d.,]{0,19})\s*(usd|ars|pesos)?\s*(-|\))?$/.exec(plano(s).trim());
  const n = m && leerNumero(m[4]);
  if (n == null) return null;
  return { n: m[1] || m[3] === "-" || m[6] === "-" ? -n : n, usd: esUSD(`${m[2]} ${m[5]}`), marcado: !!(m[2] || m[5]) };
}

// Splits into records, keeping each one's raw text. A quote that never closes properly is taken as a plain character,
// and so is one that would swallow the next dated line.
function leerRegistros(texto, sep) {
  const out = [], n = texto.length;
  let i = 0, ini = 0, celdas = [], sinCierre = false;
  while (i <= n) {
    let celda = null;
    if (texto[i] === '"' && !sinCierre) {
      let j = i + 1;
      for (;;) {
        j = texto.indexOf('"', j);
        if (j < 0) { sinCierre = true; break; }
        if (j - i > MAX_LINEA) break;
        if (texto[j + 1] === '"') { j += 2; continue; }
        if (j + 1 >= n || texto[j + 1] === sep || texto[j + 1] === "\n") {
          const dentro = texto.slice(i + 1, j);
          if (!/\n\s*"?\d{1,4}[/-]\d{1,2}[/-]\d/.test(dentro)) { celda = dentro.replace(/""/g, '"'); i = j + 1; }
          break;
        }
        j++;
      }
    }
    if (celda == null) {
      let j = i;
      while (j < n && texto[j] !== sep && texto[j] !== "\n") j++;
      celda = texto.slice(i, j);
      i = j;
    }
    celdas.push(celda.trim());
    if (i >= n || texto[i] === "\n") {
      const linea = texto.slice(ini, i).trim();
      if (linea && celdas.some(Boolean)) out.push({ celdas, linea });
      celdas = [];
      ini = i + 1;
    }
    i++;
  }
  return out;
}

const COLUMNAS = [ // the first match wins, so the specific ones go first
  ["ignorar", /saldo|balance|vencimiento|cierre|comprobante|cotizacion|^(?:numero|nro|n[°º]|id|codigo)\b(?!.*tarjeta)|\bid$|relacionad/], ["cuotas", /cuota|installment/], ["fecha", /^fecha|\bdate\b|^dia$/], ["hora", /^hora/],
  ["estado", /^estado|^status/], ["medio", /tarjeta|medio|forma de pago|^cuenta|metodo/], ["moneda", /^moneda|currency/], ["categoria", /categoria|rubro|hormiga/],
  ["tipo", /^tipo|\btype\b/], ["dolares", /dolar|usd|u\$s|us\$/], ["debito", /debito|^debe$|egreso|cargo|\bdebit\b|^salidas?$|^gastos?$/],
  ["credito", /credito|^haber|ingreso|abono|\bcredit\b|^entradas?$/], ["monto", /monto|importe|^valor|amount|^total$/], ["pesos", /pesos|^ars$|^\$$/],
  ["desc", /comercio|establecimiento/], ["desc", /descripcion|description/], ["desc", /detalle/], ["desc", /concepto|movimiento|operacion/], ["desc", /nota|leyenda|referencia|destinatario|nombre/],
];

function leerEncabezado(celdas) {
  const col = { desc: [] }, orden = [];
  if (celdas.length < 2) return null;
  celdas.forEach((c, i) => {
    const h = plano(c).replace(/[_*:.]+/g, " ").trim();
    if (!h || h.length > 40 || /\d{2}/.test(h)) return;
    const k = COLUMNAS.findIndex(([, re]) => re.test(h));
    if (k < 0) return;
    const nombre = COLUMNAS[k][0];
    if (nombre === "desc") orden.push([k, i]);
    // Between "Fecha de proceso" and "Fecha de compra", the purchase one.
    else if (col[nombre] == null || (nombre === "fecha" && /compra|operacion|consumo|origen|transaccion/.test(h))) col[nombre] = i;
  });
  col.desc = orden.sort((a, b) => a[0] - b[0]).map(x => x[1]);
  const conMonto = ["monto", "pesos", "dolares", "debito", "credito"].some(k => col[k] != null);
  if (col.fecha == null || !conMonto) return null;
  col.puntos = orden.length + Object.keys(col).length;
  col.propio = plano(celdas.join("|")).startsWith("fecha|tipo|monto|categoria|medio de pago|cuotas|hormiga");
  return col;
}

function detectarCSV(texto) {
  let mejor = null;
  const muestra = texto.slice(0, 40_000);
  for (const sep of [";", "\t", ",", "|"]) {
    if (!muestra.includes(sep)) continue;
    const cols = leerRegistros(muestra, sep).slice(0, 40).map(r => leerEncabezado(r.celdas));
    const i = cols.findIndex(Boolean);
    if (i >= 0 && (!mejor || cols[i].puntos > mejor.col.puntos)) mejor = { sep, i, col: cols[i] };
  }
  return mejor;
}

const MOTIVO = {
  antes: "Está antes del encabezado de la tabla", sinMonto: "No tiene un monto que se pueda leer", cero: "El monto es cero",
  pago: "Es un pago de la tarjeta, no un gasto", total: "Es un total o un saldo, no un movimiento", devolucion: "Es una devolución o un crédito a favor",
  ingreso: "Parece un ingreso, no un gasto", rechazado: "El pago fue rechazado o cancelado", nada: "No parece un movimiento", sinFecha: "Tiene un monto, pero no una fecha ni forma de compra", larga: "La línea es demasiado larga para leerla",
};

const RE_ES_PAGO = /^(?:su|tu) pago\b|\bpago (?:en|de|del) (?:pesos|dolares|usd|resumen|tarjeta|tarj|visa|master\w*|amex)\b|\bpago (?:tarjeta|tarj|visa|master\w*|amex|recibido|resumen)\b|\bgracias por (?:su|tu) pago\b/;
const RE_ES_TOTAL = /^(?:sub-?total|total(?=$| (?:de|del|consumos?|general|a pagar|tarjeta|cuotas|pesos|dolares|en|resumen|\$|\d))|saldo\b|pago minimo|limite)|\bsaldo (?:anterior|actual|inicial|final|pendiente|al)\b/;
const RE_ES_DEVOLUCION = /\bdevol|\breintegr|\bcontracargo|\breembols|\bbonific|\bnota de credito|\breverso|\breversa|\banulaci|\bcashback/;
const RE_ES_INGRESO = /\bsueldo|\bhaberes|\bacreditaci|\brecibid[ao]|\btransf\w* de (?:terceros|[a-z]+ [a-z]+)|^deposito (?:en|de|por|efectivo)|^deposito$|\bcredito inmediato|\brendimiento|\bingreso de dinero|^cobro\b/;
const RE_ES_COMPRA = /\bcompra|\bconsumo|\bdebito|^deb\b|\bextraccion|\btransf\w* (?:a|enviada)\b/;

// Which sign means spending in this file. All positive: a card statement, positives are spending. With both signs, the rows
// whose text gives them away decide: a negative "SU PAGO" or refund says card; a negative purchase or a positive salary says
// bank account, where negatives are spending. With no clues, the more common sign is spending; a tie, or a balance column,
// counts as an account.
function signoDeGasto(filas, conSaldo) {
  let tarjeta = 0, cuenta = 0, pos = 0, neg = 0;
  for (const f of filas) {
    if (f.lado || RE_ES_TOTAL.test(f.p)) continue;
    const menos = f.n < 0;
    if (menos) neg++; else pos++;
    if (RE_ES_DEVOLUCION.test(f.p) || /^(?:su|tu) pago\b/.test(f.p)) menos ? tarjeta++ : cuenta++;
    else if (RE_ES_INGRESO.test(f.p)) { if (!menos) cuenta++; }
    else if (RE_ES_COMPRA.test(f.p)) menos ? cuenta++ : tarjeta++;
  }
  if (!neg) return 1;
  if (tarjeta !== cuenta) return tarjeta > cuenta ? 1 : -1;
  return conSaldo || neg >= pos ? -1 : 1;
}

// Reason to leave a row out, or "" when it is spending.
function motivoDe(f, gasto, haySignos) {
  if (/\b(?:rechazad|cancelad|anulad)[ao]\b/.test(f.estado ?? "")) return MOTIVO.rechazado;
  if (RE_ES_TOTAL.test(f.p)) return MOTIVO.total;
  if (RE_ES_PAGO.test(f.p)) return MOTIVO.pago;
  const lado = f.lado ?? (Math.sign(f.n) === gasto ? "gasto" : "ingreso");
  if (RE_ES_DEVOLUCION.test(f.p) && (lado === "ingreso" || !f.lado)) return MOTIVO.devolucion;
  if (lado === "ingreso") return gasto === 1 && !f.lado ? MOTIVO.devolucion : MOTIVO.ingreso;
  // When the file does mark the sign, it is trusted over the words: "DEPOSITO DENTAL" can be a shop.
  return !f.lado && !haySignos && RE_ES_INGRESO.test(f.p) ? MOTIVO.ingreso : "";
}

const RE_GENERICO = /^(?:(?:compra|consumo)(?: con)?(?: en)?(?: (?:tarjeta|tarj\.?|tj\.?))?(?: de)?(?: (?:visa|mastercard|maestro|cabal|amex))?(?: (?:debito|credito|deb\.?|cred\.?))?(?: (?:x{2,}|\*+)?\d{4}(?=\s))?|deb(?:ito|\.)? ?aut(?:omatico|om|o)?\.?(?: de)?|pago(?: de servicios?| a| con qr| qr)?(?!\s(?:facil|mis))|transf(?:erencia|\.)?(?: (?:enviada|inmediata|realizada))?(?: a(?: terceros)?)?)(?:\s*[-:/]\s*|\s+)(?:en |a )?/;

// What a bank writes before the shop in an account statement ("COMPRA DEBITO COTO").
const comercioDeFila = desc => limpiarComercio(quitar(quitar(desc, RE_CUOTA).trim(), RE_GENERICO));

function aMovimiento(f, contexto) {
  const propio = medioYOrigen(plano(f.medio ?? ""));
  const { medio } = medioYOrigen(f.p.replace(RE_PROCESADOR, ""));
  return {
    monto: Math.abs(f.n), moneda: f.usd ? "USD" : "ARS", comercio: f.comercio ?? comercioDeFila(f.desc), fecha: f.fecha, hora: f.hora,
    medio: propio.medio ?? (medio === "transferencia" || medio === "debito" ? medio : contexto.medio ?? medio) ?? (f.cuotas ? "credito" : null),
    origen: propio.origen || (f.medio ?? "").slice(0, 40) || contexto.origen,
    cuotas: f.cuotas, tipo: "consumo", texto: f.linea.slice(0, MAX_TEXTO),
  };
}

// Money in, from a statement row. A credit whose words do not say what it is (a shop giving money back, for example) needs a look.
const RE_GENERICO_COBRO = /^(?:(?:transf(?:erencia|\.)?|credito|cred\.?|cr\.?|deposito|acreditacion|cobro|pago|ingreso|dinero)(?: (?:inmediat[ao]|recibid[ao]|electronic[ao]|bancari[ao]|transf(?:erencia|\.)?|dinero))*(?:\s(?:de|por)(?: terceros)?)?)(?:\s*[-:/]\s*|\s+)(?=\S)/;
function aIngreso(f, contexto, propio) {
  const m = aMovimiento(f, contexto), sueldo = RE_HABERES.exec(f.p);
  const nombre = sueldo ? { aguinaldo: "Aguinaldo", jubilacion: "Jubilación" }[sueldo[0]] ?? "Sueldo" : propio ? m.comercio : limpiarComercio(quitar(quitar(f.desc, RE_GENERICO_COBRO), RE_COLA_REMITENTE));
  return { ...m, comercio: nombre, cuotas: null, tipo: "ingreso", cobro: propio ? "claro" : claseCobro(f.p) ?? (RE_ES_INGRESO.test(f.p) && !RE_ES_COMPRA.test(f.p) ? "claro" : "dudoso") };
}

const omitir = (linea, motivo) => ({ linea: linea.slice(0, MAX_TEXTO), motivo });

function leerCSV(texto, { sep, i, col }, hoy) {
  const omitidos = [], filas = [];
  const registros = leerRegistros(texto, sep), cuerpo = registros.slice(i + 1);
  for (const r of registros.slice(0, i)) omitidos.push(omitir(r.linea, MOTIVO.antes));
  // "Tipo" tells debits from credits only if the file really uses both words; otherwise it is some other kind of type.
  const ladoDe = c => /^(?:debito|egreso|gasto|d|db|debit)$/.test(c) ? "gasto" : /^(?:credito|ingreso|c|cr|credit)$/.test(c) ? "ingreso" : null;
  const usaTipo = col.tipo != null && cuerpo.some(r => ladoDe(plano(r.celdas[col.tipo])) === "gasto");
  for (const { celdas, linea } of cuerpo) {
    if (linea.length > 20 * MAX_LINEA) { omitidos.push(omitir(linea, MOTIVO.larga)); continue; }
    const cel = k => col[k] == null ? "" : (celdas[col[k]] ?? "").slice(0, MAX_TEXTO);
    // The app's own export puts an apostrophe before text that Excel would run as a formula.
    const descs = col.desc.map(j => (celdas[j] ?? "").slice(0, MAX_TEXTO).replace(/^'(?=[=+\-@])/, "")).filter(Boolean);
    // Some wallets describe the operation only in its type ("Pago Kiosco Luna").
    if (!descs.length && cel("tipo") && !ladoDe(plano(cel("tipo")))) descs.push(cel("tipo"));
    const p = plano(descs.join(" ") || (celdas.find(c => /\p{L}{3}/u.test(c)) ?? "").slice(0, MAX_TEXTO));
    const monto = k => { const c = leerCelda(cel(k)); return c?.n ? c : null; };
    let m = monto("monto") ?? monto("pesos"), lado = null;
    if (!m && (m = monto("dolares"))) m.usd = true;
    if (!m && (m = monto("debito"))) lado = "gasto";
    if (!m && (m = monto("credito"))) lado = "ingreso";
    if (!m) {
      const cero = ["monto", "pesos", "dolares", "debito", "credito"].some(k => leerCelda(cel(k))?.n === 0);
      omitidos.push(omitir(linea, RE_ES_TOTAL.test(p) ? MOTIVO.total : cero ? MOTIVO.cero : MOTIVO.sinMonto));
      continue;
    }
    if (usaTipo) lado = ladoDe(plano(cel("tipo"))) ?? lado;
    const pf = plano(cel("fecha")), desc = descs[0] ?? "";
    const c = plano(cel("cuotas")), par = /^(\d{1,2})\s?(?:\/|de)\s?(\d{1,2})$/.exec(c);
    let cuotas = par ? cuotasOk(+par[1], +par[2]) : col.propio ? cuotasOk(1, +c) : cuotasDe(c) ?? cuotasDe(p);
    const f = { n: m.n, usd: m.usd || esUSD(plano(cel("moneda"))), fecha: elegirFecha(pf, hoy)?.iso ?? null,
      hora: horaDe(plano(cel("hora")), null) || horaDe(pf.replace("t", " "), null), p, desc, lado, linea, medio: cel("medio"), estado: plano(cel("estado")), cuotas };
    if (col.propio) {
      f.comercio = quitar(desc, RE_NOTA_CUOTA);
      // The app exports the whole purchase; here the amount is one installment.
      if (cuotas) f.n = parteCuota(f.n, cuotas.total, 0);
      else if (RE_NOTA_CUOTA.test(p)) f.cuotas = cuotasDe(p);
    }
    filas.push(f);
  }
  return cerrar(filas, omitidos, medioYOrigen(plano(omitidos.slice(0, i).map(o => o.linea).join("\n"))), "csv", /saldo|balance/.test(plano(registros[i].linea)), col.propio);
}

// `encabezado` is the card or bank named above the rows; without a name, words like "débito" there say nothing about them.
function cerrar(filas, omitidos, encabezado, formato, conSaldo, propio = false) {
  const contexto = encabezado.origen ? encabezado : { medio: null, origen: "" };
  const gasto = signoDeGasto(filas, conSaldo), haySignos = filas.some(f => f.n < 0), movimientos = [], ingresos = [];
  for (const f of filas) {
    const motivo = propio ? (f.lado === "ingreso" ? MOTIVO.ingreso : "") : motivoDe(f, gasto, haySignos);
    if (motivo === MOTIVO.ingreso) ingresos.push(aIngreso(f, contexto, propio));
    else if (motivo) omitidos.push(omitir(f.linea, motivo));
    else movimientos.push(aMovimiento(f, contexto));
  }
  return { movimientos, ingresos, omitidos, formato };
}

// In an account statement pasted without signs, the running balance tells which side each row is on.
function ladosPorSaldo(filas) {
  const saldo = f => f.montos.length > 1 ? f.montos.at(-1).n : null;
  for (let i = 1; i < filas.length; i++) {
    const a = filas[i - 1], b = filas[i], sa = saldo(a), sb = saldo(b);
    if (sa == null || sb == null) continue;
    const d = cent(sb) - cent(sa);
    if (Math.abs(d) === cent(Math.abs(b.n))) b.lado = d < 0 ? "gasto" : "ingreso"; // oldest first
    else if (Math.abs(d) === cent(Math.abs(a.n))) a.lado = d > 0 ? "gasto" : "ingreso"; // newest first
  }
  // The row at the end has nothing to compare with. If positive rows turned out to be spending, its sign says nothing either.
  if (filas.some(f => f.lado === "gasto" && f.n > 0)) for (const f of filas) f.lado ??= f.n > 0 && RE_ES_INGRESO.test(f.p) ? "ingreso" : "gasto";
}

// Amount columns at the end of a statement line; the rest is the description.
function separarMontos(s) {
  const partes = s.replace(/(u\$[sd]|us\$|usd|ars|\$)\s+(?=[-\d(])/gi, "$1").replace(/(^|\s)-\s?(?=(?:u\$[sd]|us\$|\$)?\d)/gi, "$1-")
    .replace(/(,\d\d)\s-(?=\s|$)/g, "$1-").trim().split(/\s+/);
  const montos = [];
  while (partes.length && montos.length < 4) {
    const c = leerCelda(partes.at(-1));
    // A bare whole number at the end is a receipt or a branch, not an amount.
    if (!c || !(c.marcado || /\d[.,]\d{2}\D?$/.test(partes.at(-1)) || /\d\.\d{3}\D?$/.test(partes.at(-1)))) break;
    montos.unshift(c);
    partes.pop();
  }
  return { montos, resto: partes.join(" ") };
}

function leerLinea(linea, hoy, columnas) {
  const p = plano(linea);
  const fechas = fechasDe(p, hoy).filter(f => !f.relativa);
  const f1 = fechas[0];
  if (!f1 || /[a-z\d]/.test(p.slice(0, f1.ini))) return null;
  let ini = f1.fin;
  // A second date right after is the posting date; the first is the purchase.
  if (fechas[1] && !p.slice(ini, fechas[1].ini).trim()) ini = fechas[1].fin;
  let resto = linea.slice(ini).trim(), hora = "";
  const h = /^(?:t|-|a las)?\s*\d{1,2}:\d\d(?::\d\d)?(?:\s?hs?\b)?/.exec(plano(resto));
  if (h) { hora = horaDe(h[0].replace(/^t/, ""), null); resto = resto.slice(h[0].length).trim(); }
  const { montos, resto: cuerpo } = separarMontos(resto);
  const conValor = montos.filter(m => m.n);
  if (!conValor.length) return { fecha: f1.iso, montos, cero: montos.length > 0 };
  let desc = cuerpo.replace(/^\s*[-|]\s*/, "").replace(/^(?:\d{4,}[*A-Z]?|\*)\s+(?:[*A-Z]\s+)?(?=\S{2})/, "").replace(/^\*\s*/, "");
  let cuotas = cuotasDe(plano(desc));
  if (cuotas) desc = quitar(desc, RE_CUOTA);
  else {
    // "FRAVEGA 02/06 12.345,67": a bare pair just before the amount.
    const m = /\s(\d{1,2})\/(\d{1,2})$/.exec(desc);
    if (m && (cuotas = cuotasOk(+m[1], +m[2]))) desc = desc.slice(0, m.index);
  }
  let m = conValor[0];
  const ult = conValor.at(-1);
  let usd = m.usd || /\b(?:usd|u\$s|us\$)/.test(plano(desc));
  if (conValor.length > 1 && m.usd && !ult.usd && ult.n !== m.n && !columnas.saldo) { m = ult; usd = false; }
  // Pesos and dollars side by side, with zero pesos.
  if (columnas.dolares && montos.length === 2 && montos[0].n === 0) usd = true;
  desc = desc.replace(/\s(?:usd|u\$s|us\$)(?:\s?[\d.,]+)?$/i, "").replace(/\s\d{5,}[*A-Z]?$/, "").trim();
  return { fecha: f1.iso, hora, n: m.n, usd, desc, p: plano(desc), cuotas, lado: null, linea, montos };
}

// Some statements print year, month, day ("26 Diciembre 05"). It is only assumed for the whole text, when the first number is
// always a recent year and the last one cannot always be.
function anioPrimero(lineas, hoy) {
  const re = new RegExp(`^(\\d{2}) (${NOMBRE_MES})\\.? (\\d{2})(?=\\s)`), aa = hoy.getFullYear() % 100;
  const m = lineas.map(l => re.exec(plano(l))).filter(Boolean);
  const reciente = s => +s <= aa && +s >= aa - 2;
  if (!m.length || !m.every(x => reciente(x[1])) || m.every(x => reciente(x[3]))) return l => l;
  return l => { const x = re.exec(plano(l)); return x ? `${x[3]}-${x[2].slice(0, 3)}-${x[1]}${l.slice(x[0].length)}` : l; };
}

function leerTexto(texto, hoy) {
  const lineas = texto.split("\n").map(l => l.trim()).filter(Boolean);
  const girar = anioPrimero(lineas, hoy);
  const cabecera = plano(lineas.filter(l => l.length < 300 && /pesos|d[oó]lares|saldo|detalle|descripci/i.test(l) && !/\d[.,]\d\d\b/.test(l)).slice(0, 5).join(" "));
  const columnas = { dolares: /dolares|u\$s|usd/.test(cabecera), saldo: /saldo/.test(cabecera) };
  const preparada = l => girar(l).replace(/[;\t|]+/g, " ").replace(/\s+/g, " ");
  const filas = [], omitidos = [], previas = [], avisos = [], cobros = [];
  for (let i = 0; i < lineas.length; i++) {
    let linea = lineas[i];
    if (linea.length > MAX_LINEA) { omitidos.push(omitir(linea, MOTIVO.larga)); continue; }
    let f = leerLinea(preparada(linea), hoy, columnas);
    // Copying from a PDF can leave the date, the shop and the amount on separate lines.
    if (f && !f.montos.length) {
      let junta = linea;
      for (let j = i + 1; j <= i + 4 && j < lineas.length; j++) {
        if (lineas[j].length > 200 || leerLinea(preparada(lineas[j]), hoy, columnas) || RE_ES_TOTAL.test(plano(lineas[j]))) break;
        junta += " " + lineas[j];
        const g = leerLinea(preparada(junta), hoy, columnas);
        if (g?.montos.length) { f = g; linea = junta; i = j; break; }
      }
    }
    if (f?.n) { filas.push({ ...f, linea }); continue; }
    if (f?.cero) { omitidos.push(omitir(linea, MOTIVO.cero)); continue; }
    if (!filas.length) previas.push(linea);
    const p = plano(linea);
    if (RE_ES_TOTAL.test(p)) { omitidos.push(omitir(linea, MOTIVO.total)); continue; }
    if (RE_ES_PAGO.test(p)) { omitidos.push(omitir(linea, MOTIVO.pago)); continue; }
    const a = parsearAviso(linea, hoy);
    if (a.tipo === "consumo" && a.monto && a.comercio) avisos.push(a);
    else if (a.tipo === "ingreso" && a.monto) cobros.push(a);
    else omitidos.push(omitir(linea, MOTIVO[a.tipo] ?? (f ? MOTIVO.sinMonto : a.monto ? MOTIVO.sinFecha : MOTIVO.nada)));
  }
  if (!filas.length && avisos.length + cobros.length <= 1 && lineas.length > 1) {
    // Not a list: maybe a single notice spread over several lines.
    const a = parsearAviso(texto, hoy);
    if (a.tipo === "consumo" && a.monto) return { movimientos: [a], ingresos: [], omitidos: [], formato: "texto" };
    if (a.tipo === "ingreso" && a.monto) return { movimientos: [], ingresos: [a], omitidos: [], formato: "texto" };
  }
  if (columnas.saldo) ladosPorSaldo(filas);
  const r = cerrar(filas, omitidos, medioYOrigen(plano(previas.slice(0, 30).join("\n"))), "texto", columnas.saldo);
  r.movimientos.push(...avisos);
  r.ingresos.push(...cobros);
  return r;
}

// Every non-blank line ends up either in `movimientos`, in `ingresos` or in `omitidos` with the reason; only a CSV's header is in neither.
export function leerMovimientos(texto, hoy = new Date()) {
  let t = String(texto ?? "");
  if (esHTML(t.slice(0, 100_000))) t = sinHTML(t);
  t = normalizar(t);
  if (!t.trim()) return { movimientos: [], ingresos: [], omitidos: [], formato: "texto" };
  const csv = detectarCSV(t);
  return csv ? leerCSV(t, csv, hoy) : leerTexto(t, hoy);
}

// ---------- Duplicates ----------

const textoClave = s => String(s ?? "").replace(/\s+/g, " ").trim();
const diaDe = f => /^\d{4}-\d{2}-\d{2}$/.test(f ?? "") ? Date.UTC(+f.slice(0, 4), +f.slice(5, 7) - 1, +f.slice(8)) / 864e5 : null;
const preparar = x => ({ x, clave: claveComercio(x.comercio), dia: diaDe(x.fecha), c: cent(x.monto ?? 0), texto: textoClave(x.texto) });

// { nivel, lejos } or null. nivel ranks how strong the match is: 3 and up is "seguro". lejos is the days between both.
function comparar(a, b) {
  const m = a.x, e = b.x;
  // Next month's statement repeats the purchase (same date, shop and amount) with another installment number: a new payment.
  // When only one side knows its installment, installments say nothing.
  if (m.cuotas && e.cuotas && (m.cuotas.nro !== e.cuotas.nro || m.cuotas.total !== e.cuotas.total)) return null;
  if (a.texto && a.texto === b.texto) {
    const cortado = String(m.texto).length >= MAX_TEXTO; // equal only as far as it was kept
    if (!cortado && /(?<!\d)(?:[01]?\d|2[0-3]):[0-5]\d(?!\d)/.test(a.texto)) return { nivel: 6, lejos: 0 };
  }
  const igualTexto = a.texto && a.texto === b.texto ? { nivel: 2.5, lejos: 0 } : null;
  if (!(a.c > 0) || a.c !== b.c || (m.moneda ?? "ARS") !== (e.moneda ?? "ARS") || a.dia == null || b.dia == null) return igualTexto;
  const lejos = Math.abs(a.dia - b.dia);
  if (lejos > 3) return null;
  const mismo = a.clave !== "" && a.clave === b.clave;
  if (mismo && !lejos && !(m.hora && e.hora && m.hora !== e.hora)) return { nivel: m.hora && e.hora ? 5 : !m.hora && !e.hora ? 4 : 3, lejos };
  return igualTexto ?? { nivel: mismo ? 2 : 1, lejos };
}

// "seguro": same amount, currency, shop and day (and time, if both have it), or the same text including a time.
// "posible": same amount within 3 days, whatever the shop; or the same text without a time. A bank can post a purchase a day
// later, so the same shop on a nearby day is worth a question, but never certain: it can be two equal coffees.
export function buscarDuplicado(mov, existentes) {
  const a = preparar(mov);
  let mejor = null;
  for (const e of existentes ?? []) {
    const r = comparar(a, preparar(e));
    if (r && (!mejor || r.nivel > mejor.nivel || (r.nivel === mejor.nivel && r.lejos < mejor.lejos))) mejor = { ...r, con: e };
  }
  return mejor && { nivel: mejor.nivel >= 3 ? "seguro" : "posible", con: mejor.con };
}

// Pairs each movement with at most one saved expense, best matches first, so two identical trips against one saved leave one
// new. Movements are never compared with each other: two equal rows in a file are two expenses.
export function separarDuplicados(movs, existentes) {
  const as = movs.map(preparar), bs = (existentes ?? []).map(preparar), pares = [];
  as.forEach((a, i) => bs.forEach((b, j) => { const r = comparar(a, b); if (r) pares.push({ ...r, i, j }); }));
  pares.sort((x, y) => y.nivel - x.nivel || x.lejos - y.lejos || x.i - y.i || x.j - y.j);
  const usados = new Set(), destino = new Map();
  for (const { i, j, nivel } of pares) {
    if (destino.has(i) || usados.has(j)) continue;
    usados.add(j);
    destino.set(i, { seguro: nivel >= 3, con: existentes[j] });
  }
  const nuevos = [], repetidos = [];
  movs.forEach((m, i) => {
    const d = destino.get(i);
    if (d?.seguro) repetidos.push(m);
    else nuevos.push({ ...m, posible: d?.con ?? null });
  });
  return { nuevos, repetidos };
}

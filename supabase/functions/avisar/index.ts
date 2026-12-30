// Sends notifications to the phones with standard Web Push: RFC 8291 (encryption), RFC 8292 (VAPID) and RFC 8030 (delivery).
// Written with the platform's own crypto, so it can be pasted in the Supabase editor and needs no packages.
// It must be deployed with "Verify JWT" off: it checks by itself the person's session, the shortcut's x-token or the scheduled job's x-cron.
// It never logs anything: the messages say what somebody spent.

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "content-type, x-token, apikey, authorization",
};
const responder = (status: number, cuerpo: Record<string, unknown>) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" } });

type Bytes = Uint8Array<ArrayBuffer>;
type Destino = { endpoint: string; p256dh: string; auth: string };

const texto = (s: string): Bytes => new TextEncoder().encode(s) as Bytes;
const deBase64 = (s: string): Bytes => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const aBase64 = (b: ArrayBuffer | Bytes) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
function unir(...partes: Bytes[]): Bytes {
  const out = new Uint8Array(partes.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of partes) { out.set(p, i); i += p.length; }
  return out;
}

// "extract" and "expand" in one step, as both RFCs describe it.
async function hkdf(sal: Bytes, clave: Bytes, info: Bytes, largo: number): Promise<Bytes> {
  const k = await crypto.subtle.importKey("raw", clave, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: sal, info }, k, largo * 8));
}

// RFC 8291: only the phone that subscribed can read it, not the push service in the middle. `fijo` is for the RFC's own test.
export async function cifrar(mensaje: Bytes, d: { p256dh: string; auth: string }, fijo?: { par: CryptoKeyPair; sal: Bytes }): Promise<Bytes> {
  const curva = { name: "ECDH", namedCurve: "P-256" };
  const publicaTelefono = deBase64(d.p256dh);
  const par = fijo?.par ?? await crypto.subtle.generateKey(curva, true, ["deriveBits"]) as CryptoKeyPair;
  const sal = fijo?.sal ?? crypto.getRandomValues(new Uint8Array(16));
  const propia = new Uint8Array(await crypto.subtle.exportKey("raw", par.publicKey));
  const telefono = await crypto.subtle.importKey("raw", publicaTelefono, curva, false, []);
  const compartido = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: telefono }, par.privateKey, 256));
  const ikm = await hkdf(deBase64(d.auth), compartido, unir(texto("WebPush: info\0"), publicaTelefono, propia), 32);
  const cek = await hkdf(sal, ikm, texto("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(sal, ikm, texto("Content-Encoding: nonce\0"), 12);
  const aes = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  // 2 marks the last (and only) record.
  const cifrado = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aes, unir(mensaje, new Uint8Array([2]))));
  const cabeza = new Uint8Array(21);
  cabeza.set(sal);
  new DataView(cabeza.buffer).setUint32(16, 4096);
  cabeza[20] = propia.length;
  return unir(cabeza, propia, cifrado);
}

// RFC 8292: a short-lived signature that tells the push service who is sending.
export async function firmar(endpoint: string, publica: string, privada: string, contacto: string, ahora = Date.now()): Promise<string> {
  const p = deBase64(publica);
  const jwk = { kty: "EC", crv: "P-256", x: aBase64(p.slice(1, 33)), y: aBase64(p.slice(33, 65)), d: privada.replace(/=+$/, "") };
  const clave = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const parte = (o: unknown) => aBase64(texto(JSON.stringify(o)));
  const datos = `${parte({ typ: "JWT", alg: "ES256" })}.${parte({ aud: new URL(endpoint).origin, exp: Math.floor(ahora / 1000) + 12 * 3600, sub: contacto })}`;
  const firma = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, clave, texto(datos));
  return `vapid t=${datos}.${aBase64(firma)}, k=${publica.replace(/=+$/, "")}`;
}

const env = (n: string) => (Deno.env.get(n) ?? "").trim();
// Hosted projects set the new keys as a JSON dictionary; older ones only have the legacy key.
function clave(nuevas: string, vieja: string): string {
  try {
    const claves = JSON.parse(env(nuevas) || "{}");
    const c = claves.default ?? Object.values(claves)[0];
    if (typeof c === "string") return c;
  } catch { /* falls back to the legacy key */ }
  return env(vieja);
}

async function rpc(nombre: string, args: unknown) {
  const secreta = clave("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY");
  const r = await fetch(`${env("SUPABASE_URL")}/rest/v1/rpc/${nombre}`, {
    method: "POST",
    // The legacy key is a JWT and also goes in Authorization; the new ones only work in apikey.
    headers: { apikey: secreta, "Content-Type": "application/json", ...(secreta.startsWith("eyJ") ? { Authorization: `Bearer ${secreta}` } : {}) },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) throw new Error(`rpc ${r.status}`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}

// Asks Auth instead of reading the token here: a closed or forged session never passes.
async function usuarioDe(autorizacion: string): Promise<string | null> {
  if (!autorizacion.startsWith("Bearer ")) return null;
  const r = await fetch(`${env("SUPABASE_URL")}/auth/v1/user`, {
    headers: { apikey: clave("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY"), Authorization: autorizacion },
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) return null;
  const id = (await r.json())?.id;
  return typeof id === "string" ? id : null;
}

async function mandar(d: Destino, mensaje: Bytes, llaves: { publica: string; privada: string; contacto: string }): Promise<boolean> {
  try {
    const r = await fetch(d.endpoint, {
      method: "POST",
      redirect: "error",
      headers: {
        Authorization: await firmar(d.endpoint, llaves.publica, llaves.privada, llaves.contacto),
        "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "86400", Urgency: "normal",
      },
      body: await cifrar(mensaje, d),
      signal: AbortSignal.timeout(10_000),
    });
    await r.body?.cancel();
    if (r.status === 404 || r.status === 410) await rpc("olvidar_suscripcion", { endpoint: d.endpoint });
    return r.ok;
  } catch { return false; }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return responder(405, { error: "Usá el método POST." });
  const llaves = { publica: env("VAPID_PUBLIC_KEY"), privada: env("VAPID_PRIVATE_KEY"), contacto: env("VAPID_CONTACTO") };
  if (!llaves.publica || !llaves.privada || !/^(mailto:|https:)/.test(llaves.contacto)) {
    return responder(503, { error: "Faltan las claves de avisos en Supabase. Están en el paso 7 de LEEME.md." });
  }

  let pedido: Record<string, unknown>;
  try {
    const crudo = await req.text();
    if (crudo.length > 2000) return responder(413, { error: "El pedido es demasiado largo." });
    const p = JSON.parse(crudo || "{}");
    if (!p || typeof p !== "object" || Array.isArray(p)) throw 0;
    pedido = p;
  } catch { return responder(400, { error: "No se pudo leer el pedido." }); }

  try {
    // The scheduled job: the database knows its password and what is due today, and has already marked it as told.
    const cron = (req.headers.get("x-cron") ?? "").trim();
    if (cron) {
      const avisos: { texto: string; ruta: string; destinos: Destino[] }[] | null = await rpc("avisos_del_dia", { clave: cron });
      if (!avisos) return responder(403, { error: "La clave del aviso programado no es la correcta." });
      const r = await Promise.all(avisos.flatMap(({ destinos, ...m }) => destinos.map((d) => mandar(d, texto(JSON.stringify(m)), llaves))));
      return responder(200, { enviados: r.filter(Boolean).length, telefonos: r.length });
    }

    const token = (req.headers.get("x-token") ?? "").trim();
    const quien = token ? null : await usuarioDe(req.headers.get("authorization") ?? "");
    if (!token && !quien) return responder(401, { error: "Tu sesión venció. Entrá de nuevo." });
    if (!token && pedido.tipo === "clave") return responder(200, { clave: llaves.publica.replace(/=+$/, "") });

    const a = await rpc("preparar_aviso", { quien, token: token || null, pedido });
    if (a?.error) return responder(403, { error: "Tu cuenta no está en un hogar." });
    const destinos: Destino[] = a?.destinos ?? [];
    const mensaje = texto(JSON.stringify({ texto: a?.texto, ruta: a?.ruta }));
    const r = await Promise.all(destinos.map((d) => mandar(d, mensaje, llaves)));
    return responder(200, { enviados: r.filter(Boolean).length, telefonos: destinos.length });
  } catch {
    return responder(502, { error: "No se pudo mandar el aviso. Revisá que esquema.sql esté actualizado." });
  }
});

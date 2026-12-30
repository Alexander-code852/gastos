// Passwords without depending on a mail: change it, keep a recovery code, or let the partner ask for a short-lived one.
// It must be deployed with "Verify JWT" off: whoever forgot the password has no session. Everything else checks the session here.
// It never logs anything, and it never says whether a mail has an account.

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "content-type, apikey, authorization",
};
const responder = (status: number, cuerpo: Record<string, unknown>) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { ...CORS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });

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
async function usuarioDe(autorizacion: string): Promise<{ id: string; mail: string } | null> {
  if (!autorizacion.startsWith("Bearer ")) return null;
  const r = await fetch(`${env("SUPABASE_URL")}/auth/v1/user`, {
    headers: { apikey: clave("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY"), Authorization: autorizacion },
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) return null;
  const u = await r.json();
  return typeof u?.id === "string" ? { id: u.id, mail: String(u.email ?? "") } : null;
}

const auth = (ruta: string, metodo: string, llave: string, cuerpo?: unknown, sesion?: string) => {
  const portador = sesion ?? (llave.startsWith("eyJ") ? llave : "");
  return fetch(`${env("SUPABASE_URL")}/auth/v1/${ruta}`, {
    method: metodo,
    headers: { apikey: llave, "Content-Type": "application/json", ...(portador ? { Authorization: `Bearer ${portador}` } : {}) },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    signal: AbortSignal.timeout(10_000),
  });
};
const publica = () => clave("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY");

async function entrar(mail: string, password: string): Promise<Record<string, unknown> | null> {
  const r = await auth("token?grant_type=password", "POST", publica(), { email: mail, password });
  if (r.status === 429 || r.status >= 500) throw new Error(`auth ${r.status}`);
  const s = await r.json().catch(() => null);
  return r.ok && typeof s?.access_token === "string" ? s : null;
}

// An open phone in the wrong hands is not enough: these ask for the password again. The session made to check it is closed.
async function conClave(u: { id: string; mail: string }, password: string): Promise<Response | null> {
  if (!await rpc("puede_probar_clave", { quien: u.id })) return responder(429, { error: "Demasiados intentos. Probá de nuevo en una hora." });
  const s = password ? await entrar(u.mail, password) : null;
  if (!s) return responder(403, { error: "La contraseña no es correcta." });
  await auth("logout?scope=local", "POST", publica(), undefined, String(s.access_token)).then((r) => r.body?.cancel()).catch(() => {});
  return null;
}

// The phones of whoever is affected get a notice. It is an extra: it never stops the rest.
const avisar = (sesion: string, tipo: string) =>
  fetch(`${env("SUPABASE_URL")}/functions/v1/avisar`, {
    method: "POST",
    headers: { apikey: publica(), Authorization: `Bearer ${sesion}`, "Content-Type": "application/json" },
    body: JSON.stringify({ tipo }),
    signal: AbortSignal.timeout(8_000),
  }).then((r) => r.body?.cancel()).catch(() => {});

// Changes it, closes every other session and answers with a new one. From the moment it changed, nothing that fails later
// is told as "it did not work": the answer says it changed, and with luck brings the session too.
async function poner(id: string, mail: string, nueva: string, recuperada: boolean): Promise<Response> {
  const r = await auth(`admin/users/${id}`, "PUT", clave("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY"), { password: nueva });
  const cuerpo = await r.json().catch(() => null);
  if (r.status === 422) return responder(400, { error: cuerpo?.error_code === "same_password" ? "La contraseña nueva tiene que ser distinta." : "Esa contraseña es muy fácil. Probá con una más larga." });
  if (!r.ok) throw new Error(`auth ${r.status}`);
  const intentar = async <T>(f: () => Promise<T>): Promise<T | null> => { try { return await f(); } catch { return null; } };
  // The code that was used stops working, and so does one the partner had asked for.
  const codigo = recuperada ? (await intentar(() => rpc("crear_recuperacion", { quien: id })))?.codigo : undefined;
  if (!codigo) await intentar(() => rpc("cerrar_ayuda", { quien: id }));
  const s = await intentar(() => entrar(mail, nueva));
  if (s) {
    await intentar(() => auth("logout?scope=others", "POST", publica(), undefined, String(s.access_token)).then((x) => x.body?.cancel()));
    await avisar(String(s.access_token), "cambio");
    await intentar(() => rpc("olvidar_telefonos", { quien: id }));
  }
  return responder(200, { cambiada: true, ...(codigo ? { codigo } : {}), ...(s ? { sesion: s } : {}) });
}

const cadena = (v: unknown, tope: number) => typeof v === "string" && v.length <= tope ? v : "";
const NUEVA = "La contraseña nueva tiene que tener entre 8 y 72 caracteres.";
const sirve = (c: string) => c.length >= 8 && new TextEncoder().encode(c).length <= 72;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return responder(405, { error: "Usá el método POST." });
  let p: Record<string, unknown>;
  try {
    const crudo = await req.text();
    if (crudo.length > 4000) return responder(413, { error: "El pedido es demasiado largo." });
    p = JSON.parse(crudo);
    if (!p || typeof p !== "object" || Array.isArray(p)) throw 0;
  } catch { return responder(400, { error: "No se pudo leer el pedido." }); }

  try {
    const nueva = cadena(p.nueva, 200);
    if (p.accion === "recuperar") {
      if (!sirve(nueva)) return responder(400, { error: NUEVA });
      const mail = cadena(p.mail, 320).trim().toLowerCase();
      const a = await rpc("probar_recuperacion", { mail, codigo: cadena(p.codigo, 80) });
      if (a?.error === "demasiados_intentos") return responder(429, { error: "Demasiados intentos con ese mail. Probá de nuevo en una hora." });
      if (!a?.usuario) return responder(403, { error: "El mail o el código no son correctos, o el código venció." });
      return await poner(a.usuario, mail, nueva, true);
    }

    const autorizacion = req.headers.get("authorization") ?? "";
    const u = await usuarioDe(autorizacion);
    if (!u) return responder(401, { error: "Tu sesión venció. Entrá de nuevo." });
    if (!["cambiar", "codigo", "ayuda", "permitir"].includes(String(p.accion))) return responder(400, { error: "No se reconoce el pedido." });
    if (p.accion === "cambiar" && !sirve(nueva)) return responder(400, { error: NUEVA });
    const no = await conClave(u, cadena(p.clave, 200));
    if (no) return no;

    if (p.accion === "cambiar") return await poner(u.id, u.mail, nueva, false);
    if (p.accion === "permitir") return responder(200, await rpc("encender_ayuda", { quien: u.id }));
    if (p.accion === "codigo") return responder(200, await rpc("crear_recuperacion", { quien: u.id }));
    const a = await rpc("crear_ayuda", { quien: u.id });
    if (a?.error) return responder(409, { error: a.error === "ayuda_apagada" ? "Tu pareja eligió que no se pueda ayudar con su cuenta." : "Todavía no hay otra persona en el hogar." });
    await avisar(autorizacion.slice(7), "ayuda");
    return responder(200, a);
  } catch {
    return responder(502, { error: "No se pudo completar. Probá de nuevo en un rato." });
  }
});

// Receives a notice from the phone (an iPhone shortcut, for example) and leaves it as pending in the home.
// It must be deployed with "Verify JWT" off: whoever calls has no session, only the x-token header.
// It never logs anything, because the text says what somebody spent.

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "content-type, x-token, apikey, authorization",
};
const MAX_BYTES = 20_000;

const ERRORES: Record<string, [number, string]> = {
  token_invalido: [401, "El token no es válido. Creá uno nuevo en la app, en Fuentes."],
  sin_texto: [400, "Falta el texto del aviso."],
  limite_diario: [429, "Se llegó al límite de avisos por hoy."],
};

const responder = (status: number, cuerpo: Record<string, unknown>) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" } });

// Hosted projects set the new keys as a JSON dictionary; older ones only have the anon key.
function clavePublica(): string {
  try {
    const claves = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") ?? "{}");
    const clave = claves.default ?? Object.values(claves)[0];
    if (typeof clave === "string") return clave;
  } catch { /* falls back to the anon key */ }
  return Deno.env.get("SUPABASE_ANON_KEY") ?? "";
}

// Tells the person's phone that something arrived. The notice is already saved, so if this fails nothing is lost.
async function avisar(token: string) {
  try {
    await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/avisar`, {
      method: "POST",
      headers: { apikey: clavePublica(), "x-token": token, "Content-Type": "application/json" },
      body: "{}",
      signal: AbortSignal.timeout(10_000),
    });
  } catch { /* the app shows it the next time it is opened */ }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return responder(405, { error: "Usá el método POST." });

  const token = (req.headers.get("x-token") ?? "").trim();
  if (!token) return responder(401, { error: "Falta el token en el encabezado x-token." });
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BYTES) return responder(413, { error: "El texto es demasiado largo." });

  let texto: unknown;
  try {
    const crudo = await req.text();
    if (crudo.length > MAX_BYTES) return responder(413, { error: "El texto es demasiado largo." });
    texto = (req.headers.get("content-type") ?? "").includes("json") ? JSON.parse(crudo)?.texto : crudo;
  } catch {
    return responder(400, { error: "No se pudo leer el pedido. Mandá un JSON con el campo texto, o texto plano." });
  }
  if (typeof texto !== "string") return responder(400, { error: "Falta el campo texto." });

  try {
    const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/rpc/recibir_aviso`, {
      method: "POST",
      headers: { apikey: clavePublica(), "Content-Type": "application/json" },
      // Postgres cannot store the null character.
      body: JSON.stringify({ token, texto: texto.replaceAll("\0", "") }),
      signal: AbortSignal.timeout(10_000),
    });
    const datos = await r.json();
    if (r.ok && datos?.ok) {
      // Goes on after answering, so the shortcut does not wait for it.
      const tarea = avisar(token);
      // deno-lint-ignore no-explicit-any
      (globalThis as any).EdgeRuntime?.waitUntil?.(tarea);
      return responder(200, { ok: true });
    }
    const conocido = r.ok ? ERRORES[datos?.error] : undefined;
    if (conocido) return responder(conocido[0], { error: conocido[1] });
  } catch { /* answered below */ }
  return responder(502, { error: "No se pudo guardar el aviso. Revisá que esquema.sql esté instalado y probá de nuevo." });
});

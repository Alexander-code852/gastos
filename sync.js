// Optional layer over the local data: merges two phones through a Supabase project. No DOM, no storage: tested by sync.test.mjs.

export const TABLAS = ["gastos", "ingresos", "presupuestos", "fijos", "reglas", "pendientes", "pagos", "categorias", "ajustes", "metas", "aportes", "tarjetas", "viajes", "comentarios"];

const LOTE = 200;
const ESPERA_MS = 20000;
// Renew a bit before it expires, so a long upload does not start with a dying token.
const MARGEN_MS = 60000;

export class ErrorSync extends Error {
  constructor(tipo, message) {
    super(message);
    this.name = "ErrorSync";
    this.tipo = tipo;
  }
}

// ---------- Marks and merge (pure) ----------

export function metaVacia() {
  return { borrados: {}, sucios: {}, cursor: 0 };
}

const esObjeto = v => !!v && typeof v === "object" && !Array.isArray(v);
const version = v => (Number.isSafeInteger(v) && v > 0 ? v : 0);

// A copy that can be changed freely; tolerates an empty or incomplete meta.
function copiarMeta(meta) {
  const copiar = marcas => Object.fromEntries(TABLAS.filter(t => esObjeto(marcas?.[t])).map(t => [t, { ...marcas[t] }]));
  return { borrados: copiar(meta?.borrados), sucios: copiar(meta?.sucios), cursor: version(meta?.cursor) };
}

// hasOwn, because an id could be "constructor".
function marca(marcas, tabla, id) {
  const m = marcas[tabla];
  return m && Object.hasOwn(m, id) && Number.isSafeInteger(m[id]) ? m[id] : undefined;
}
const poner = (marcas, tabla, id, v) => { (marcas[tabla] ??= {})[id] = v; };
const quitar = (marcas, tabla, id) => { if (marcas[tabla]) delete marcas[tabla][id]; };

// Same content once stored as JSON: key order and undefined fields do not count.
function iguales(a, b, omitir = []) {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => iguales(v, b[i]));
  if (!esObjeto(a) || !esObjeto(b)) return false;
  const claves = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...claves].every(k => omitir.includes(k) || iguales(a[k], b[k]));
}

// ultimoMes moves on its own in each phone when it generates the month's expenses; counting it as an edit
// would let a phone that was only opened overwrite a real change made on the other one.
const NO_ES_EDICION = { fijos: ["actualizado", "ultimoMes"] };
const sinEdicion = tabla => NO_ES_EDICION[tabla] ?? ["actualizado"];

// Call it on every local write. antes/despues carry only the tables that changed.
export function marcarCambios(antes, despues, meta, ahora = Date.now()) {
  const m = copiarMeta(meta);
  const colecciones = {};
  for (const tabla of TABLAS) {
    if (!Array.isArray(despues?.[tabla])) continue;
    const previos = new Map((antes?.[tabla] ?? []).map(r => [r.id, r]));
    colecciones[tabla] = despues[tabla].map(r => {
      const previo = previos.get(r.id);
      previos.delete(r.id);
      if (previo === r) return r;
      if (previo && iguales(previo, r, sinEdicion(tabla))) {
        if (previo.actualizado === r.actualizado) return r;
        const { actualizado, ...resto } = r;
        return previo.actualizado === undefined ? resto : { ...resto, actualizado: previo.actualizado };
      }
      const lapida = marca(m.borrados, tabla, r.id);
      if (esPrivado(r)) {
        const v = Math.max(Math.trunc(ahora), version((previo ?? r).actualizado) + 1, (lapida ?? 0) + 1);
        if (previo && !esPrivado(previo)) { poner(m.borrados, tabla, r.id, v); poner(m.sucios, tabla, r.id, v); }
        return { ...r, actualizado: v };
      }
      // Fixed expenses are generated on both phones with the same id and date, so that date must survive
      // for them to never beat an edit or a deletion.
      const actualizado = !previo && lapida === undefined && version(r.actualizado)
        ? r.actualizado
        : Math.max(Math.trunc(ahora), version((previo ?? r).actualizado) + 1, (lapida ?? 0) + 1);
      quitar(m.borrados, tabla, r.id);
      poner(m.sucios, tabla, r.id, actualizado);
      return { ...r, actualizado };
    });
    for (const [id, previo] of previos) {
      if (esPrivado(previo)) continue;
      const v = Math.max(Math.trunc(ahora), version(previo.actualizado) + 1, (marca(m.borrados, tabla, id) ?? 0) + 1);
      poner(m.borrados, tabla, id, v);
      poner(m.sucios, tabla, id, v);
    }
  }
  return { colecciones, meta: m };
}

// A private record never leaves this phone. If it used to be visible, the other one is told it was deleted.
const esPrivado = r => r?.privado === true;

const mayorMes = (a, b) => ((a ?? "") > (b ?? "") ? a : b);

// Applies rows from the server. The highest actualizado wins and the server wins ties: it ignores anything
// not strictly newer, so both phones end up with what it kept.
export function fusionar(colecciones, meta, filas) {
  const m = copiarMeta(meta);
  const tocadas = {};
  let cambios = 0;
  for (const f of filas) {
    if (!TABLAS.includes(f?.tabla) || typeof f.id !== "string" || !(f.borrado || esObjeto(f.datos))) continue;
    const { tabla, id } = f;
    const registros = tocadas[tabla] ?? new Map((colecciones?.[tabla] ?? []).map(r => [r.id, r]));
    const local = registros.get(id);
    const remota = version(f.actualizado);
    if (esPrivado(local)) {
      // The other phone may have edited it before knowing it is gone: the deletion wins, and the record here stays as it is.
      const v = f.borrado ? Math.max(remota, marca(m.borrados, tabla, id) ?? 0) : Math.max(remota + 1, marca(m.borrados, tabla, id) ?? 0);
      poner(m.borrados, tabla, id, v);
      if (v > remota || !f.borrado) poner(m.sucios, tabla, id, v); else quitar(m.sucios, tabla, id);
      continue;
    }
    const propia = local ? version(local.actualizado) : marca(m.borrados, tabla, id) ?? -1;
    const cambiar = nuevo => {
      if (nuevo) registros.set(id, nuevo);
      else registros.delete(id);
      tocadas[tabla] = registros;
      cambios++;
    };

    if (remota < propia) {
      // The server is behind, so ours still has to go up even if it was once confirmed (a restored project, for example).
      poner(m.sucios, tabla, id, propia);
      if (tabla === "fijos" && local && !f.borrado) {
        const ultimoMes = mayorMes(f.datos.ultimoMes, local.ultimoMes);
        if (ultimoMes !== local.ultimoMes) cambiar({ ...local, ultimoMes });
      }
      continue;
    }
    quitar(m.sucios, tabla, id);
    if (f.borrado) {
      poner(m.borrados, tabla, id, remota);
      if (local) cambiar(null);
      continue;
    }
    quitar(m.borrados, tabla, id);
    const nuevo = { ...f.datos, id, actualizado: remota };
    if (tabla === "fijos" && local) nuevo.ultimoMes = mayorMes(local.ultimoMes, nuevo.ultimoMes);
    if (!local || !iguales({ ...local, actualizado: remota }, nuevo)) cambiar(nuevo);
    else if (local.actualizado !== remota) {
      registros.set(id, nuevo);
      tocadas[tabla] = registros;
    }
  }
  return {
    colecciones: Object.fromEntries(Object.entries(tocadas).map(([t, registros]) => [t, [...registros.values()]])),
    meta: m, cambios,
  };
}

export function filasParaSubir(colecciones, meta) {
  const m = copiarMeta(meta);
  const filas = [];
  for (const tabla of TABLAS) {
    const ids = Object.keys(m.sucios[tabla] ?? {});
    if (!ids.length) continue;
    const registros = new Map((colecciones?.[tabla] ?? []).map(r => [r.id, r]));
    for (const id of ids) {
      const r = registros.get(id), lapida = marca(m.borrados, tabla, id);
      if (r && !esPrivado(r)) {
        const { actualizado, ...datos } = r;
        filas.push({ tabla, id, datos, actualizado: version(actualizado), borrado: false });
      } else if (lapida !== undefined) filas.push({ tabla, id, datos: null, actualizado: lapida, borrado: true });
    }
  }
  return filas;
}

// A record edited while it was going up carries a newer mark, and stays dirty.
export function confirmarSubida(meta, filas) {
  const m = copiarMeta(meta);
  for (const f of filas) if ((marca(m.sucios, f.tabla, f.id) ?? Infinity) <= f.actualizado) quitar(m.sucios, f.tabla, f.id);
  return m;
}

// For the first upload to a home. The cursor goes back to 0 because it belongs to the previous home, if there was one.
// Untouched default categories and settings stay out, so they do not overwrite what the other person chose.
export function marcarTodo(colecciones, meta) {
  const m = copiarMeta(meta);
  m.cursor = 0;
  for (const tabla of TABLAS) {
    for (const id of Object.keys(m.borrados[tabla] ?? {})) {
      const lapida = marca(m.borrados, tabla, id);
      if (lapida !== undefined) poner(m.sucios, tabla, id, lapida);
    }
    const soloEditados = tabla === "categorias" || tabla === "ajustes";
    for (const r of colecciones?.[tabla] ?? []) {
      if (!esPrivado(r) && (!soloEditados || version(r.actualizado))) poner(m.sucios, tabla, r.id, version(r.actualizado));
    }
  }
  return m;
}

// ---------- Server ----------

// [error code from Auth, the database or our own functions]: [tipo, message]
const ERRORES = {
  invalid_credentials: ["datos", "El mail o la contraseña no coinciden."],
  email_not_confirmed: ["datos", "Falta confirmar el mail. Buscá el mensaje en tu correo o desactivá la confirmación en Supabase."],
  user_already_exists: ["datos", "Ya hay una cuenta con ese mail. Entrá con tu contraseña."],
  email_exists: ["datos", "Ya hay una cuenta con ese mail. Entrá con tu contraseña."],
  weak_password: ["datos", "La contraseña es muy corta o fácil de adivinar. Probá con una más larga."],
  email_address_invalid: ["datos", "Ese mail no es válido."],
  validation_failed: ["datos", "Revisá el mail y la contraseña."],
  email_address_not_authorized: ["servidor", "Supabase no puede mandar el mail de confirmación a esa dirección. Desactivá \"Confirm email\" en el proyecto y probá de nuevo."],
  over_email_send_rate_limit: ["servidor", "Supabase ya mandó demasiados mails. Esperá una hora o desactivá \"Confirm email\" en el proyecto."],
  over_request_rate_limit: ["servidor", "Hubo demasiados intentos. Esperá unos minutos."],
  signup_disabled: ["servidor", "El proyecto no acepta cuentas nuevas. Activá \"Allow new users to sign up\" en Supabase."],
  email_provider_disabled: ["servidor", "El ingreso con mail está desactivado en Supabase."],
  user_banned: ["sesion", "Esta cuenta está bloqueada en Supabase."],
  sin_hogar: ["datos", "Tu cuenta todavía no está en un hogar. Creá uno o uníte con un código."],
  ya_tiene_hogar: ["datos", "Tu cuenta ya está en un hogar."],
  codigo_invalido: ["datos", "Ese código no sirve: puede estar mal escrito, vencido o ya usado. Pedí uno nuevo."],
  codigo_propio: ["datos", "Ese código es de tu propio hogar. Lo tiene que usar tu pareja, con su cuenta."],
  demasiados_intentos: ["datos", "Probaste demasiados códigos. Esperá una hora."],
  hogar_completo: ["datos", "Ese hogar ya tiene dos personas."],
  dato_privado: ["datos", "El servidor rechazó un gasto privado, que no tiene que salir de este teléfono. Actualizá la app."],
  copia_invalida: ["datos", "La copia es demasiado grande para guardarla en el servidor. Guardá una copia en un archivo."],
  suscripcion_invalida: ["datos", "El servidor no reconoce el servicio de avisos de este navegador."],
  filas_invalidas: ["datos", "Hay un dato que el servidor no acepta. Revisá que la fecha y la hora del teléfono estén bien."],
  PGRST202: ["servidor", "A tu proyecto de Supabase le falta el esquema. Pegá esquema.sql actualizado en el SQL Editor."],
  PGRST205: ["servidor", "A tu proyecto de Supabase le falta el esquema. Pegá esquema.sql en el SQL Editor."],
  42501: ["servidor", "El servidor no dio permiso. Volvé a pegar esquema.sql en el SQL Editor."],
};
// The only answers that mean the refresh token is dead. A wrong key or an outage must not log anybody out.
const REFRESH_RECHAZADO = ["refresh_token_not_found", "refresh_token_already_used", "session_not_found", "session_expired", "user_not_found", "user_banned", "invalid_grant"];

const codigoDe = cuerpo => [cuerpo?.error_code, cuerpo?.message, cuerpo?.code, cuerpo?.error].find(c => typeof c === "string" && Object.hasOwn(ERRORES, c));

function errorDe(status, cuerpo) {
  const codigo = codigoDe(cuerpo);
  if (codigo) return new ErrorSync(...ERRORES[codigo]);
  if (/api key/i.test(`${cuerpo?.message ?? ""} ${cuerpo?.msg ?? ""}`)) return new ErrorSync("servidor", "Supabase no acepta la clave. Copiá de nuevo la clave pública del proyecto.");
  if (status === 401) return new ErrorSync("sesion", "Tu sesión venció. Entrá de nuevo.");
  if (status === 429) return new ErrorSync("servidor", "Hubo demasiados pedidos seguidos. Esperá unos minutos.");
  if (status === 540) return new ErrorSync("servidor", "El proyecto de Supabase está en pausa. Entrá a supabase.com y tocá \"Resume project\".");
  return new ErrorSync("servidor", `El servidor respondió con un error (${status}). Tus datos siguen en el teléfono; probá más tarde.`);
}

function leerUrl(url) {
  let u;
  try { u = new URL(String(url ?? "").trim()); } catch { u = null; }
  const local = u && ["localhost", "127.0.0.1"].includes(u.hostname);
  if (!u || !(u.protocol === "https:" || (local && u.protocol === "http:"))) throw new ErrorSync("datos", "La dirección del proyecto no es válida. Es parecida a https://abcdefgh.supabase.co");
  return u.origin;
}

// Pasting the secret key would skip every permission in the database, so it is refused before it is ever sent.
function leerClave(clave) {
  const c = String(clave ?? "").trim();
  let rol = "";
  try { rol = JSON.parse(atob(c.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).role; } catch { /* the new keys are not JWTs */ }
  if (c.startsWith("sb_secret_") || rol === "service_role") throw new ErrorSync("datos", "Esa es la clave secreta: no la pegues en ningún lado. Usá la pública, que empieza con sb_publishable_.");
  if (!/^[\w.-]{20,}$/.test(c)) throw new ErrorSync("datos", "La clave no es válida. Copiá la clave pública entera, sin espacios.");
  return c;
}

export function crearCliente({ url, clave, sesion = null, alCambiarSesion = () => {}, fetch = globalThis.fetch, ahora = Date.now }) {
  const base = leerUrl(url), publica = leerClave(clave);
  let actual = sesion?.access_token && sesion?.refresh_token ? sesion : null;
  let renovando = null;

  const cambiarSesion = s => { actual = s; alCambiarSesion(s); };
  // The expiry uses this phone's own clock on both ends, so a wrong clock does not matter.
  const armarSesion = r => ({
    access_token: r.access_token, refresh_token: r.refresh_token,
    vence: ahora() + (Number(r.expires_in) || 3600) * 1000,
    usuario: { id: r.user?.id ?? actual?.usuario?.id ?? null, mail: r.user?.email ?? actual?.usuario?.mail ?? null },
  });

  async function pedir(ruta, cuerpo, token, espera = ESPERA_MS) {
    const corte = new AbortController();
    const reloj = setTimeout(() => corte.abort(), espera);
    let r, texto;
    try {
      // New publishable keys are not JWTs: they go only in apikey, and Authorization is kept for the person's token.
      const headers = { apikey: publica, "Content-Type": "application/json" };
      if (token) headers.Authorization = `Bearer ${token}`;
      r = await fetch(base + ruta, { method: "POST", headers, body: JSON.stringify(cuerpo ?? {}), signal: corte.signal, cache: "no-store" });
      texto = await r.text();
    } catch {
      throw new ErrorSync("red", "No hay conexión con el servidor. Tus datos siguen en el teléfono.");
    } finally {
      clearTimeout(reloj);
    }
    let datos = null, legible = true;
    try { datos = texto ? JSON.parse(texto) : null; } catch { legible = false; }
    // A Wi-Fi login page answers 200 with HTML.
    if (r.ok && !legible) throw new ErrorSync("red", "La red respondió algo que no es el servidor. Fijate si el Wi-Fi te pide iniciar sesión.");
    return { ok: r.ok, status: r.status, datos };
  }

  // The refresh token works once, so everybody waits for the same renewal.
  function renovar() {
    renovando ??= (async () => {
      const usada = actual;
      const r = await pedir("/auth/v1/token?grant_type=refresh_token", { refresh_token: usada.refresh_token });
      // They may have logged out, or in with another account, while this was on its way.
      if (actual !== usada) return;
      if (r.ok && r.datos?.access_token && r.datos?.refresh_token) return cambiarSesion(armarSesion(r.datos));
      if ([r.datos?.error_code, r.datos?.error].some(c => REFRESH_RECHAZADO.includes(c))) {
        cambiarSesion(null);
        throw new ErrorSync("sesion", "Tu sesión venció. Entrá de nuevo.");
      }
      throw errorDe(r.ok ? 502 : r.status, r.datos);
    })().finally(() => { renovando = null; });
    return renovando;
  }

  const exigirSesion = () => { if (!actual) throw new ErrorSync("sesion", "Entrá con tu cuenta para compartir los datos."); };

  async function rpc(nombre, args, espera) {
    exigirSesion();
    if (renovando || ahora() > actual.vence - MARGEN_MS) await renovar();
    exigirSesion();
    let token = actual.access_token;
    let r = await pedir(`/rest/v1/rpc/${nombre}`, args, token, espera);
    if (r.status === 401) {
      exigirSesion();
      // If another request already renewed it, trying again is enough.
      if (actual.access_token === token) await renovar();
      exigirSesion();
      token = actual.access_token;
      r = await pedir(`/rest/v1/rpc/${nombre}`, args, token, espera);
    }
    if (!r.ok || r.datos?.error) throw errorDe(r.status, r.datos);
    return r.datos;
  }

  // Supabase answers 404 to the preflight of a missing function, and the browser reports that as a network failure.
  // A GET without headers has no preflight, so its 404 can be read.
  async function noInstalada(nombre) {
    const corte = new AbortController();
    const reloj = setTimeout(() => corte.abort(), ESPERA_MS);
    try {
      return (await fetch(`${base}/functions/v1/${nombre}`, { signal: corte.signal, cache: "no-store" })).status === 404;
    } catch {
      return false;
    } finally {
      clearTimeout(reloj);
    }
  }

  // [what it does, step of LEEME.md]
  const FUNCIONES = { avisar: ["de avisos", 7], cuenta: ["de contraseñas", 9], ticket: ["de tickets", 10] };
  async function funcion(nombre, cuerpo, { espera, sinSesion = false } = {}) {
    if (!sinSesion) {
      exigirSesion();
      if (renovando || ahora() > actual.vence - MARGEN_MS) await renovar();
      exigirSesion();
    }
    const [que, paso] = FUNCIONES[nombre], falta = () => new ErrorSync("servidor", `Falta instalar la función ${que} en Supabase. Está en el paso ${paso} de LEEME.md.`);
    let r;
    try {
      r = await pedir(`/functions/v1/${nombre}`, cuerpo, sinSesion ? null : actual.access_token, espera);
    } catch (e) {
      if (await noInstalada(nombre)) throw falta();
      throw e;
    }
    if (r.status === 404) throw falta();
    if (!r.ok) throw typeof r.datos?.error === "string" && !codigoDe(r.datos) ? new ErrorSync("servidor", r.datos.error) : errorDe(r.status, r.datos);
    return r.datos;
  }

  const raro = () => new ErrorSync("servidor", "El servidor respondió algo inesperado. Probá más tarde.");
  const leerHogar = h => {
    if (typeof h?.hogar !== "string" || !["a", "b"].includes(h.persona)) throw raro();
    return { hogar: h.hogar, persona: h.persona, miembros: h.miembros };
  };

  return {
    get sesion() { return actual; },

    async registrar(mail, pass) {
      const r = await pedir("/auth/v1/signup", { email: String(mail).trim(), password: pass });
      if (!r.ok) throw errorDe(r.status, r.datos);
      if (r.datos?.access_token) {
        cambiarSesion(armarSesion(r.datos));
        return { confirmar: false };
      }
      // With confirmation on, Supabase hides that the mail is taken: it answers a user with no identities.
      const usuario = r.datos?.user ?? r.datos;
      if (!usuario?.id) throw raro();
      if (Array.isArray(usuario.identities) && !usuario.identities.length) throw new ErrorSync(...ERRORES.user_already_exists);
      return { confirmar: true };
    },

    async entrar(mail, pass) {
      const r = await pedir("/auth/v1/token?grant_type=password", { email: String(mail).trim(), password: pass });
      if (!r.ok) throw errorDe(r.status, r.datos);
      if (!r.datos?.access_token) throw raro();
      cambiarSesion(armarSesion(r.datos));
    },

    // Leaves this phone right away; telling the server is best effort.
    async salir() {
      const token = actual?.access_token;
      if (!token) return;
      cambiarSesion(null);
      try { await pedir("/auth/v1/logout?scope=local", {}, token); } catch { /* the token expires on its own */ }
    },

    async miHogar() {
      const h = await rpc("mi_hogar");
      return h === null ? null : leerHogar(h);
    },
    crearHogar: async () => leerHogar(await rpc("crear_hogar")),
    unirse: async codigo => leerHogar(await rpc("unirse_hogar", { codigo: String(codigo ?? "") })),
    async crearCodigo() {
      const { codigo, vence } = (await rpc("crear_codigo")) ?? {};
      if (!codigo) throw raro();
      return { codigo, vence };
    },
    async crearToken() {
      const r = await rpc("crear_token");
      if (!r?.token) throw raro();
      return r.token;
    },
    urlEntrada: () => `${base}/functions/v1/entrada`,

    // Notifications: the subscription goes to the database, and the "avisar" function sends them.
    guardarSuscripcion: s => rpc("guardar_suscripcion", { endpoint: s.endpoint, p256dh: s.keys?.p256dh, auth: s.keys?.auth }),
    borrarSuscripcion: endpoint => rpc("borrar_suscripcion", { endpoint }),
    async claveAvisos() {
      const r = await funcion("avisar", { tipo: "clave" });
      if (typeof r?.clave !== "string") throw raro();
      return r.clave;
    },
    avisar: pedido => funcion("avisar", pedido),

    // Password: change it, keep a code to recover it, or help the partner recover theirs.
    miCuenta: () => rpc("mi_cuenta"),
    // Turning it off is free; turning it on asks for the password, like everything that opens a way in.
    apagarAyuda: () => rpc("permitir_ayuda", { si: false }),
    encenderAyuda: clave => funcion("cuenta", { accion: "permitir", clave }),
    async cambiarClave(clave, nueva) {
      const r = await funcion("cuenta", { accion: "cambiar", clave, nueva }, { espera: 60000 });
      if (r?.cambiada && !r.sesion) throw new ErrorSync("datos", "La contraseña ya cambió. Cerrá sesión y entrá con la nueva.");
      if (!r?.sesion?.access_token) throw raro();
      cambiarSesion(armarSesion(r.sesion)); // every other session was closed, this one included
    },
    async crearRecuperacion(clave) {
      const r = await funcion("cuenta", { accion: "codigo", clave });
      if (!r?.codigo) throw raro();
      return r.codigo;
    },
    async crearAyuda(clave) {
      const r = await funcion("cuenta", { accion: "ayuda", clave });
      if (!r?.codigo) throw raro();
      return r;
    },
    async recuperar(mail, codigo, nueva) {
      const r = await funcion("cuenta", { accion: "recuperar", mail: String(mail).trim(), codigo, nueva }, { sinSesion: true, espera: 60000 });
      if (!r?.cambiada) throw raro();
      if (r.sesion) cambiarSesion(armarSesion(r.sesion));
      return { codigo: r.codigo, entro: !!r.sesion };
    },

    // Backups travel already encrypted.
    guardarCopia: datos => rpc("guardar_copia", { datos }, 60000),
    misCopias: () => rpc("mis_copias"),
    bajarCopia: async id => (await rpc("bajar_copia", { cual: id }, 60000))?.datos ?? null,
    borrarCopias: (salvo = null) => rpc("borrar_copias", { salvo }),

    consultarTickets: () => funcion("ticket", { accion: "consultar" }),
    leerTicket: imagen => funcion("ticket", { imagen }, { espera: 75000 }),

    async bajar(cursor) {
      const r = await rpc("bajar_cambios", { desde: version(cursor) });
      if (!Array.isArray(r?.filas) || !Number.isSafeInteger(r.cursor)) throw raro();
      return { filas: r.filas, cursor: r.cursor, hayMas: !!r.hayMas };
    },
    // ignoradas: rows the server did not take because it already had something as new or newer.
    async subir(filas) {
      const r = await rpc("subir_cambios", { filas });
      if (!Number.isSafeInteger(r?.ignoradas)) throw raro();
      return { ignoradas: r.ignoradas };
    },
  };
}

// ---------- Sync ----------

const enCurso = new WeakMap();

// Downloads, merges and uploads; alSubir gets each batch the server took. Two calls at once with the same client share one run.
export function sincronizar({ cliente, leer, guardar, alSubir }) {
  let vuelta = enCurso.get(cliente);
  if (!vuelta) {
    vuelta = unaVuelta({ cliente, leer, guardar, alSubir }).finally(() => enCurso.delete(cliente));
    enCurso.set(cliente, vuelta);
  }
  return vuelta;
}

async function unaVuelta({ cliente, leer, guardar, alSubir }) {
  let bajados = 0, subidos = 0;
  const escribir = cambios => {
    if (guardar(cambios) === false) throw new ErrorSync("datos", "No se pudo guardar en el teléfono: puede no haber más lugar. No se perdió nada; liberá espacio y probá de nuevo.");
  };

  // leer() runs again after every await: the person can be editing in the meantime.
  const bajarTodo = async () => {
    for (let hayMas = true; hayMas;) {
      const cursor = version(leer().meta?.cursor);
      const pagina = await cliente.bajar(cursor);
      const { colecciones, meta } = leer();
      // Another tab moved on, or they switched homes: this page no longer follows from what we have.
      if (version(meta?.cursor) !== cursor) continue;
      hayMas = pagina.hayMas && pagina.filas.length > 0;
      if (!pagina.filas.length && pagina.cursor === cursor) continue;
      const f = fusionar(colecciones, meta, pagina.filas);
      const cambios = { meta: { ...f.meta, cursor: pagina.cursor } };
      if (Object.keys(f.colecciones).length) cambios.colecciones = f.colecciones;
      escribir(cambios);
      bajados += f.cambios;
    }
  };

  await bajarTodo();
  let ignoradas = 0;
  // Each version goes up once per run, so an inconsistent mark can never loop forever.
  const enviadas = new Set();
  const clave = f => JSON.stringify([f.tabla, f.id, f.actualizado]);
  for (;;) {
    const { colecciones, meta } = leer();
    const lote = filasParaSubir(colecciones, meta).filter(f => !enviadas.has(clave(f))).slice(0, LOTE);
    if (!lote.length) break;
    const r = await cliente.subir(lote);
    for (const f of lote) enviadas.add(clave(f));
    escribir({ meta: confirmarSubida(leer().meta, lote) });
    subidos += lote.length;
    alSubir?.(lote);
    ignoradas += r?.ignoradas ?? 0;
  }
  // The other phone got there first with some of them: bring its version now instead of on the next sync.
  if (ignoradas) await bajarTodo();
  return { bajados, subidos };
}

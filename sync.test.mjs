import { test } from "node:test";
import assert from "node:assert/strict";
import {
  TABLAS, ErrorSync, metaVacia, marcarCambios, fusionar, filasParaSubir, confirmarSubida, marcarTodo, crearCliente, sincronizar,
} from "./sync.js";

const CLAVE = "sb_publishable_clave_de_prueba";
const URL_BASE = "https://ejemplo.supabase.co";
const copia = v => structuredClone(v);

// Behaves like supabase/esquema.sql plus the bits of Auth that the client uses, at the HTTP level.
function crearServidor({ limite = 500 } = {}) {
  const s = {
    usuarios: new Map(), accesos: new Map(), refrescos: new Map(), hogares: [], codigos: new Map(), pedidos: [],
    caido: false, confirmarMail: false, antes: null, renovaciones: 0, serie: 0,
  };
  const json = (status, cuerpo) => new Response(cuerpo === undefined ? null : JSON.stringify(cuerpo), { status });
  const abrir = u => {
    const n = ++s.serie;
    s.accesos.set(`acceso-${n}`, u.id);
    s.refrescos.set(`refresco-${n}`, u.id);
    return { access_token: `acceso-${n}`, refresh_token: `refresco-${n}`, expires_in: 3600, user: { id: u.id, email: u.mail } };
  };
  const hogarDe = id => s.hogares.find(h => Object.values(h.miembros).includes(id));
  const describir = id => {
    const h = hogarDe(id);
    return h ? { hogar: h.id, persona: h.miembros.a === id ? "a" : "b", miembros: Object.keys(h.miembros).length } : null;
  };
  const auth = (ruta, c) => {
    const u = s.usuarios.get(c.email);
    if (ruta === "signup") {
      if (u) return s.confirmarMail ? json(200, { id: "falso", identities: [] }) : json(422, { code: 422, error_code: "user_already_exists", msg: "User already registered" });
      const nuevo = { id: `u${s.usuarios.size + 1}`, mail: c.email, pass: c.password };
      s.usuarios.set(c.email, nuevo);
      return json(200, s.confirmarMail ? { id: nuevo.id, email: c.email, identities: [{}] } : abrir(nuevo));
    }
    if (ruta === "token?grant_type=password") return u?.pass === c.password ? json(200, abrir(u)) : json(400, { code: 400, error_code: "invalid_credentials", msg: "x" });
    if (ruta === "token?grant_type=refresh_token") {
      s.renovaciones++;
      const id = s.refrescos.get(c.refresh_token);
      if (!id) return json(400, { code: 400, error_code: "refresh_token_not_found", msg: "x" });
      s.refrescos.delete(c.refresh_token);
      return json(200, abrir([...s.usuarios.values()].find(x => x.id === id)));
    }
    return json(204);
  };
  const rpc = {
    mi_hogar: yo => describir(yo),
    crear_hogar(yo) {
      if (!hogarDe(yo)) s.hogares.push({ id: `h${s.hogares.length + 1}`, rev: 0, miembros: { a: yo }, filas: new Map() });
      return describir(yo);
    },
    crear_codigo(yo) {
      const h = hogarDe(yo);
      if (!h) return { error: "sin_hogar" };
      s.codigos.clear();
      s.codigos.set("ABCDEFGH", h);
      return { codigo: "ABCD-EFGH", vence: 1 };
    },
    unirse_hogar(yo, { codigo }) {
      const limpio = codigo.toUpperCase().replace(/[^A-Z0-9]/g, ""), h = s.codigos.get(limpio);
      if (!h) return { error: "codigo_invalido" };
      if (hogarDe(yo)) return { error: "ya_tiene_hogar" };
      if (h.miembros.b) return { error: "hogar_completo" };
      h.miembros.b = yo;
      s.codigos.delete(limpio);
      return describir(yo);
    },
    crear_token: () => ({ token: "0123456789abcdef" }),
    bajar_cambios(yo, { desde }) {
      const h = hogarDe(yo);
      if (!h) return null;
      const inicio = desde > h.rev ? 0 : desde;
      const todas = [...h.filas.values()].filter(f => f.rev > inicio).sort((x, y) => x.rev - y.rev);
      const pagina = todas.slice(0, limite);
      return { filas: pagina.map(({ rev, ...f }) => f), cursor: pagina.at(-1)?.rev ?? inicio, hayMas: todas.length > limite };
    },
    subir_cambios(yo, { filas }) {
      const h = hogarDe(yo);
      let ignoradas = 0;
      for (const f of filas) {
        const k = `${f.tabla}/${f.id}`, hay = h.filas.get(k);
        if (hay && f.actualizado <= hay.actualizado) ignoradas++;
        else h.filas.set(k, { ...f, rev: ++h.rev });
      }
      return { ignoradas };
    },
  };
  s.fetch = async (url, { method = "GET", headers, body }) => {
    const ruta = url.slice(URL_BASE.length);
    s.pedidos.push(ruta);
    await s.antes?.(ruta);
    if (s.caido) throw new TypeError("Failed to fetch");
    // No functions installed: like in a browser, the preflight's 404 blocks the POST and only a GET without headers can read it.
    if (ruta.startsWith("/functions/v1/")) {
      if (method !== "GET" || headers) throw new TypeError("Failed to fetch");
      return json(404, { code: "NOT_FOUND", message: "Requested function was not found" });
    }
    assert.equal(headers.apikey, CLAVE);
    const c = JSON.parse(body);
    if (ruta.startsWith("/auth/v1/")) return auth(ruta.slice(9), c);
    const yo = s.accesos.get(headers.Authorization?.replace("Bearer ", ""));
    if (!yo) return json(401, { code: "PGRST303", message: "JWT expired" });
    const nombre = ruta.split("/").pop();
    const r = rpc[nombre](yo, c);
    if (r === null && nombre === "bajar_cambios") return json(400, { code: "P0001", message: "sin_hogar" });
    const respuesta = json(200, r);
    // The write happened, but the answer never arrives.
    if (s.perderRespuesta === nombre) { s.perderRespuesta = null; throw new TypeError("Failed to fetch"); }
    return respuesta;
  };
  return s;
}

// A phone: its data, its clock and how the interface writes.
function crearTelefono(servidor, { reloj = () => 1000, sesion } = {}) {
  const t = { datos: Object.fromEntries(TABLAS.map(x => [x, []])), meta: metaVacia(), sesiones: [], lleno: false, guardados: 0 };
  t.cliente = crearCliente({ url: URL_BASE, clave: CLAVE, sesion, fetch: servidor.fetch, ahora: reloj, alCambiarSesion: s => t.sesiones.push(s) });
  const guardar = ({ colecciones, meta }) => {
    if (t.lleno) return false;
    t.guardados++;
    Object.assign(t.datos, copia(colecciones ?? {}));
    t.meta = copia(meta);
  };
  t.cambiar = (tabla, fn) => guardar(marcarCambios({ [tabla]: t.datos[tabla] }, { [tabla]: fn(t.datos[tabla]) }, t.meta, reloj()));
  t.poner = (id, monto, tabla = "gastos") => t.cambiar(tabla, l => l.some(r => r.id === id) ? l.map(r => (r.id === id ? { ...r, monto } : r)) : [...l, { id, monto }]);
  t.borrar = (id, tabla = "gastos") => t.cambiar(tabla, l => l.filter(r => r.id !== id));
  t.ver = (id, tabla = "gastos") => t.datos[tabla].find(r => r.id === id)?.monto;
  t.sincronizar = () => sincronizar({ cliente: t.cliente, leer: () => ({ colecciones: t.datos, meta: t.meta }), guardar });
  return t;
}

const ordenado = t => Object.fromEntries(TABLAS.map(x => [x, t.datos[x].toSorted((p, q) => (p.id < q.id ? -1 : 1))]));
const iguales = (a, b) => assert.deepEqual(ordenado(a), ordenado(b));

async function pareja(opciones) {
  const s = crearServidor(opciones);
  let hora = 1000;
  const reloj = () => ++hora;
  const a = crearTelefono(s, { reloj }), b = crearTelefono(s, { reloj: () => reloj() + (opciones?.corrimiento ?? 0) });
  await a.cliente.registrar("ana@mail.com", "clave-larga");
  await b.cliente.registrar("beto@mail.com", "clave-larga");
  await a.cliente.crearHogar();
  await b.cliente.unirse((await a.cliente.crearCodigo()).codigo);
  return { s, a, b };
}
const falla = (tipo, texto = /./) => e => e instanceof ErrorSync && e.tipo === tipo && texto.test(e.message);

// ---------- Marks ----------

test("marcarCambios sella lo nuevo y lo cambiado, y deja igual lo demás", () => {
  const viejo = { id: "1", monto: 5 }, otro = { id: "2", monto: 7, actualizado: 900 };
  const { colecciones, meta } = marcarCambios({ gastos: [viejo, otro] }, { gastos: [viejo, { ...otro, monto: 8 }, { id: "3", monto: 1 }] }, {}, 500);
  assert.equal(colecciones.gastos[0], viejo);
  assert.deepEqual(colecciones.gastos.slice(1), [{ id: "2", monto: 8, actualizado: 901 }, { id: "3", monto: 1, actualizado: 500 }]);
  assert.deepEqual(meta.sucios, { gastos: { 2: 901, 3: 500 } });
});

test("reescribir un registro con el mismo contenido no es un cambio y conserva su fecha", () => {
  const { colecciones, meta } = marcarCambios({ gastos: [{ id: "1", monto: 5, nota: undefined, actualizado: 10 }] }, { gastos: [{ monto: 5, id: "1" }] }, metaVacia(), 99);
  assert.deepEqual(colecciones.gastos, [{ id: "1", monto: 5, actualizado: 10 }]);
  assert.deepEqual(meta.sucios, {});
});

test("borrar deja una lápida más nueva que el registro, y deshacer le gana a la lápida", () => {
  const r = { id: "1", monto: 5, actualizado: 900 };
  const borrado = marcarCambios({ gastos: [r] }, { gastos: [] }, metaVacia(), 100);
  assert.deepEqual(borrado.meta.borrados, { gastos: { 1: 901 } });
  const vuelta = marcarCambios({ gastos: [] }, { gastos: [r] }, borrado.meta, 100);
  assert.equal(vuelta.colecciones.gastos[0].actualizado, 902);
  assert.deepEqual(vuelta.meta.borrados, { gastos: {} });
});

test("un registro nuevo que ya trae fecha la conserva", () => {
  const { colecciones } = marcarCambios({ gastos: [] }, { gastos: [{ id: "f:2026-12", actualizado: 50 }] }, {}, 9999);
  assert.equal(colecciones.gastos[0].actualizado, 50);
});

test("ultimoMes avanza sin contar como edición, pero otro cambio del fijo sí cuenta", () => {
  const f = { id: "f", dia: 5, ultimoMes: "2026-11", actualizado: 10 };
  const solo = marcarCambios({ fijos: [f] }, { fijos: [{ ...f, ultimoMes: "2026-12" }] }, {}, 99);
  assert.deepEqual(solo.colecciones.fijos, [{ ...f, ultimoMes: "2026-12" }]);
  assert.deepEqual(solo.meta.sucios, {});
  assert.deepEqual(marcarCambios({ fijos: [f] }, { fijos: [{ ...f, dia: 6 }] }, {}, 99).meta.sucios, { fijos: { f: 99 } });
});

test("las funciones no modifican lo que reciben", () => {
  const congelar = o => { Object.values(o).forEach(v => v && typeof v === "object" && congelar(v)); return Object.freeze(o); };
  const datos = congelar({ gastos: [{ id: "1", monto: 1, actualizado: 5 }] }), meta = congelar({ borrados: { gastos: { 2: 4 } }, sucios: { gastos: { 1: 5 } }, cursor: 1 });
  marcarCambios(datos, { gastos: [] }, meta, 10);
  fusionar(datos, meta, [{ tabla: "gastos", id: "1", datos: { id: "1", monto: 2 }, actualizado: 9, borrado: false }]);
  confirmarSubida(meta, filasParaSubir(datos, meta));
  marcarTodo(datos, meta);
});

// ---------- Merge ----------

const fila = (id, actualizado, datos, tabla = "gastos") => ({ tabla, id, datos: datos && { id, ...datos }, actualizado, borrado: !datos });

test("fusionar: gana lo más nuevo y el empate es del servidor", () => {
  const datos = { gastos: [{ id: "1", monto: 1, actualizado: 5 }] }, meta = { sucios: { gastos: { 1: 5 } } };
  assert.equal(fusionar(datos, meta, [fila("1", 4, { monto: 9 })]).cambios, 0);
  const empate = fusionar(datos, meta, [fila("1", 5, { monto: 9 })]);
  assert.deepEqual(empate.colecciones, { gastos: [{ id: "1", monto: 9, actualizado: 5 }] });
  assert.deepEqual(empate.meta.sucios, { gastos: {} });
  assert.deepEqual(fusionar(datos, {}, [fila("1", 5, { monto: 1 })]).colecciones, {});
});

test("fusionar guarda lápidas de registros que no tenemos y respeta las propias más nuevas", () => {
  const r = fusionar({}, {}, [fila("x", 8, null)]);
  assert.deepEqual([r.meta.borrados, r.cambios, r.colecciones], [{ gastos: { x: 8 } }, 0, {}]);
  assert.equal(fusionar({}, r.meta, [fila("x", 7, { monto: 1 })]).cambios, 0);
  assert.equal(fusionar({}, r.meta, [fila("x", 9, { monto: 1 })]).cambios, 1);
});

test("fusionar deja el ultimoMes mayor en los fijos, gane quien gane", () => {
  const local = { fijos: [{ id: "f", dia: 1, ultimoMes: "2026-12", actualizado: 5 }] };
  assert.deepEqual(fusionar(local, {}, [fila("f", 9, { dia: 2, ultimoMes: "2026-10" }, "fijos")]).colecciones.fijos, [{ id: "f", dia: 2, ultimoMes: "2026-12", actualizado: 9 }]);
  assert.deepEqual(fusionar(local, {}, [fila("f", 3, { dia: 2, ultimoMes: "2027-01" }, "fijos")]).colecciones.fijos, [{ id: "f", dia: 1, ultimoMes: "2027-01", actualizado: 5 }]);
});

test("fusionar ignora tablas desconocidas y filas rotas, y soporta ids raros", () => {
  assert.equal(fusionar({}, {}, [fila("1", 1, { a: 1 }, "otra"), { tabla: "gastos", id: 3 }, null, { tabla: "gastos", id: "1", datos: null, actualizado: 1 }]).cambios, 0);
  assert.equal(fusionar({}, { borrados: { gastos: {} } }, [fila("constructor", 1, { monto: 1 })]).cambios, 1);
});

test("marcarTodo sube todo menos las categorías y ajustes sin tocar, y reinicia el cursor", () => {
  const m = marcarTodo({ gastos: [{ id: "1" }], categorias: [{ id: "c" }, { id: "d", actualizado: 4 }], ajustes: [{ id: "hogar" }] }, { cursor: 8, borrados: { pagos: { p: 3 } } });
  assert.deepEqual(m, { cursor: 0, borrados: { pagos: { p: 3 } }, sucios: { gastos: { 1: 0 }, categorias: { d: 4 }, pagos: { p: 3 } } });
});

// ---------- Two phones ----------

test("dos teléfonos convergen, con ediciones cruzadas", async () => {
  const { a, b } = await pareja();
  a.poner("1", 100); b.poner("2", 200); a.poner("a|total", 5, "presupuestos");
  assert.deepEqual(await a.sincronizar(), { bajados: 0, subidos: 2 });
  assert.deepEqual(await b.sincronizar(), { bajados: 2, subidos: 1 });
  a.poner("1", 101); b.poner("1", 102);
  await a.sincronizar(); await b.sincronizar(); await a.sincronizar();
  iguales(a, b);
  assert.equal(a.ver("1"), 102);
});

test("borrado contra edición: gana lo último, y un borrado se puede deshacer", async () => {
  const { a, b } = await pareja();
  a.poner("1", 1); a.poner("2", 2);
  await a.sincronizar(); await b.sincronizar();
  a.borrar("1"); b.poner("1", 10); b.poner("2", 20); a.borrar("2");
  await a.sincronizar(); await b.sincronizar(); await a.sincronizar();
  iguales(a, b);
  assert.deepEqual([a.ver("1"), a.ver("2")], [10, undefined]);
  const guardado = b.datos.gastos[0];
  b.borrar("1");
  await b.sincronizar(); await a.sincronizar();
  assert.equal(a.ver("1"), undefined);
  b.cambiar("gastos", l => [...l, guardado]);
  await b.sincronizar(); await a.sincronizar();
  assert.equal(a.ver("1"), 10);
});

test("con el reloj atrasado, una edición posterior igual gana", async () => {
  const { a, b } = await pareja({ corrimiento: -900 });
  a.poner("1", 1);
  await a.sincronizar(); await b.sincronizar();
  b.poner("1", 2);
  await b.sincronizar(); await a.sincronizar();
  assert.equal(a.ver("1"), 2);
  b.borrar("1");
  await b.sincronizar(); await a.sincronizar();
  assert.equal(a.ver("1"), undefined);
  iguales(a, b);
});

test("editar mientras se baja o se sube no pierde nada", async () => {
  const { s, a, b } = await pareja();
  b.poner("1", 1); await b.sincronizar();
  a.poner("2", 2);
  s.antes = ruta => {
    if (ruta.endsWith("bajar_cambios") && !a.ver("3")) a.poner("3", 3);
    if (ruta.endsWith("subir_cambios") && a.ver("2") === 2) a.poner("2", 22);
  };
  await a.sincronizar();
  s.antes = null;
  assert.deepEqual(filasParaSubir(a.datos, a.meta), []);
  await b.sincronizar();
  iguales(a, b);
  assert.deepEqual([b.ver("1"), b.ver("2"), b.ver("3")], [1, 22, 3]);
});

test("si el otro sube justo antes, su versión llega en la misma vuelta", async () => {
  const { s, a, b } = await pareja();
  a.poner("1", 1); b.poner("1", 2);
  let una = true;
  s.antes = async ruta => { if (una && ruta.endsWith("subir_cambios")) { una = false; await b.sincronizar(); } };
  await a.sincronizar();
  assert.equal(a.ver("1"), 2);
  iguales(a, b);
});

test("baja en páginas y sube en lotes", async () => {
  const { s, a, b } = await pareja({ limite: 100 });
  a.cambiar("gastos", () => Array.from({ length: 450 }, (_, i) => ({ id: `g${i}`, monto: i })));
  assert.equal((await a.sincronizar()).subidos, 450);
  assert.equal(s.pedidos.filter(p => p.endsWith("subir_cambios")).length, 3);
  s.pedidos.length = 0;
  assert.equal((await b.sincronizar()).bajados, 450);
  assert.equal(s.pedidos.filter(p => p.endsWith("bajar_cambios")).length, 5);
  iguales(a, b);
});

test("sin conexión avisa, no cierra la sesión ni toca los datos", async () => {
  const { s, a } = await pareja();
  a.poner("1", 1);
  s.caido = true;
  await assert.rejects(a.sincronizar(), falla("red", /conexión/));
  assert.ok(a.cliente.sesion);
  assert.equal(filasParaSubir(a.datos, a.meta).length, 1);
  s.caido = false;
  assert.equal((await a.sincronizar()).subidos, 1);
});

test("si se corta entre páginas, sigue desde la última guardada", async () => {
  const { s, a, b } = await pareja({ limite: 2 });
  for (let i = 0; i < 5; i++) a.poner(`g${i}`, i + 1);
  await a.sincronizar();
  let n = 0;
  s.antes = () => { s.caido = ++n === 2; };
  await assert.rejects(b.sincronizar(), falla("red"));
  assert.equal(b.datos.gastos.length, 2);
  s.antes = null; s.caido = false;
  assert.equal((await b.sincronizar()).bajados, 3);
  iguales(a, b);
});

test("si se pierde la respuesta de una subida, reintentar no duplica", async () => {
  const { s, a, b } = await pareja();
  a.poner("1", 1);
  s.perderRespuesta = "subir_cambios";
  await assert.rejects(a.sincronizar(), falla("red"));
  await a.sincronizar(); await b.sincronizar();
  assert.deepEqual(a.meta.sucios.gastos, {});
  iguales(a, b);
});

test("sin lugar en el teléfono no avanza el cursor ni confirma", async () => {
  const { a, b } = await pareja();
  a.poner("1", 1); await a.sincronizar();
  b.poner("2", 2); b.lleno = true;
  await assert.rejects(b.sincronizar(), falla("datos", /lugar/));
  assert.equal(b.meta.cursor, 0);
  assert.equal(filasParaSubir(b.datos, b.meta).length, 1);
  b.lleno = false;
  await b.sincronizar(); await a.sincronizar();
  iguales(a, b);
});

test("sin novedades no escribe nada", async () => {
  const { a } = await pareja();
  a.poner("1", 1);
  await a.sincronizar(); await a.sincronizar();
  const antes = a.guardados;
  assert.deepEqual(await a.sincronizar(), { bajados: 0, subidos: 0 });
  assert.equal(a.guardados, antes);
});

test("un fijo generado en los dos teléfonos no se duplica ni pisa una edición o un borrado", async () => {
  const { a, b } = await pareja();
  const generado = id => ({ id, fijoId: "f", monto: 500, actualizado: 50 });
  a.cambiar("gastos", l => [...l, generado("f:2026-11"), generado("f:2026-12")]);
  a.poner("f:2026-11", 650); a.borrar("f:2026-12");
  await a.sincronizar();
  b.cambiar("gastos", l => [...l, generado("f:2026-11"), generado("f:2026-12")]);
  await b.sincronizar(); await a.sincronizar();
  iguales(a, b);
  assert.deepEqual([b.datos.gastos.length, b.ver("f:2026-11")], [1, 650]);
});

test("datos viejos sin fecha: la primera subida llega entera", async () => {
  const { a, b } = await pareja();
  a.datos.gastos = [{ id: "1", monto: 1 }, { id: "2", monto: 2 }];
  a.meta = marcarTodo(a.datos, a.meta);
  await a.sincronizar(); await b.sincronizar();
  assert.equal(b.datos.gastos.length, 2);
  b.poner("1", 9);
  await b.sincronizar(); await a.sincronizar();
  assert.equal(a.ver("1"), 9);
  iguales(a, b);
});

test("si el servidor vuelve atrás, baja todo de nuevo y repone lo que falta", async () => {
  const { s, a, b } = await pareja();
  a.poner("1", 1); a.poner("2", 2); await a.sincronizar(); await b.sincronizar();
  const h = s.hogares[0];
  h.filas.get("gastos/1").actualizado = 1;
  h.rev = 1;
  await a.sincronizar();
  assert.ok(h.filas.get("gastos/1").actualizado > 1);
});

test("operaciones al azar: siempre terminan iguales", async () => {
  let semilla = 7;
  const azar = n => (semilla = (semilla * 48271) % 2147483647) % n;
  for (let vuelta = 0; vuelta < 40; vuelta++) {
    const { s, a, b } = await pareja({ limite: 3, corrimiento: azar(400) - 200 });
    for (let i = 0; i < 60; i++) {
      const t = azar(2) ? a : b, id = `g${azar(6)}`;
      const op = azar(6);
      if (op < 3) t.poner(id, azar(1000) + 1);
      else if (op === 3) t.borrar(id);
      else {
        s.antes = azar(3) ? null : () => { if (!azar(4)) t.poner(id, azar(1000) + 1); };
        if (!azar(6)) s.perderRespuesta = "subir_cambios";
        await t.sincronizar().catch(e => assert.equal(e.tipo, "red"));
        s.antes = s.perderRespuesta = null;
      }
    }
    await a.sincronizar(); await b.sincronizar(); await a.sincronizar(); await b.sincronizar();
    iguales(a, b);
  }
});

// ---------- Client ----------

test("con el token vencido renueva una sola vez aunque haya varios pedidos", async () => {
  const { s, a } = await pareja();
  s.accesos.clear();
  const r = await Promise.all([a.cliente.miHogar(), a.cliente.miHogar(), a.cliente.bajar(0)]);
  assert.equal(r[0].persona, "a");
  assert.equal(s.renovaciones, 1);
  assert.equal(a.sesiones.at(-1), a.cliente.sesion);
});

test("renueva antes de que venza y conserva el mail", async () => {
  const s = crearServidor();
  let hora = 0;
  const a = crearTelefono(s, { reloj: () => hora });
  await a.cliente.registrar("ana@mail.com", "x");
  hora = 3590e3;
  assert.equal(await a.cliente.miHogar(), null);
  assert.equal(s.renovaciones, 1);
  assert.equal(a.cliente.sesion.usuario.mail, "ana@mail.com");
});

test("solo cierra la sesión si el servidor rechaza la renovación", async () => {
  const { s, a } = await pareja();
  s.accesos.clear();
  s.antes = ruta => { s.caido = ruta.includes("refresh_token"); };
  await assert.rejects(a.cliente.miHogar(), falla("red"));
  assert.ok(a.cliente.sesion);
  s.antes = null; s.caido = false;
  s.refrescos.clear();
  await assert.rejects(a.cliente.miHogar(), falla("sesion"));
  assert.equal(a.cliente.sesion, null);
  assert.equal(a.sesiones.at(-1), null);
});

test("un 401 que sigue después de renovar no entra en bucle", async () => {
  let n = 0;
  const fetch = async url => { n++; return url.includes("/auth/") ? Response.json({ access_token: `t${n}`, refresh_token: `r${n}` }) : Response.json({ message: "no" }, { status: 401 }); };
  const c = crearCliente({ url: URL_BASE, clave: CLAVE, fetch, sesion: { access_token: "t", refresh_token: "r", vence: Date.now() + 1e7 } });
  await assert.rejects(c.miHogar(), falla("sesion"));
  assert.equal(n, 3);
});

test("salir durante una renovación no revive la sesión", async () => {
  const { s, a } = await pareja();
  s.accesos.clear();
  s.antes = ruta => { if (ruta.includes("refresh_token")) return a.cliente.salir(); };
  await assert.rejects(a.cliente.miHogar(), falla("sesion"));
  assert.equal(a.cliente.sesion, null);
});

test("registrar, entrar y sus errores", async () => {
  const s = crearServidor();
  const { cliente } = crearTelefono(s);
  s.confirmarMail = true;
  assert.deepEqual(await cliente.registrar("ana@mail.com", "x"), { confirmar: true });
  assert.equal(cliente.sesion, null);
  await assert.rejects(cliente.registrar("ana@mail.com", "x"), falla("datos", /Ya hay una cuenta/));
  await assert.rejects(cliente.entrar("ana@mail.com", "mal"), falla("datos", /no coinciden/));
  await cliente.entrar(" ana@mail.com ", "x");
  assert.equal(cliente.sesion.usuario.mail, "ana@mail.com");
  s.caido = true;
  await cliente.salir();
  assert.equal(cliente.sesion, null);
  await assert.rejects(cliente.miHogar(), falla("sesion"));
});

test("unirse con código: posición b, un solo uso, y sin lugar para un tercero", async () => {
  const { s, a, b } = await pareja();
  assert.deepEqual(await b.cliente.miHogar(), { hogar: "h1", persona: "b", miembros: 2 });
  const c = crearTelefono(s);
  await c.cliente.registrar("otro@mail.com", "x");
  await assert.rejects(c.cliente.unirse("ABCD-EFGH"), falla("datos", /no sirve/));
  await assert.rejects(c.sincronizar(), falla("datos", /hogar/));
  await a.cliente.crearCodigo();
  await assert.rejects(c.cliente.unirse("abcd efgh"), falla("datos", /dos personas/));
});

test("dirección y clave: normaliza la dirección y rechaza la clave secreta", () => {
  const c = crearCliente({ url: ` ${URL_BASE}/rest/v1/ `, clave: CLAVE });
  assert.equal(c.urlEntrada(), `${URL_BASE}/functions/v1/entrada`);
  const jwt = rol => `eyJhbGciOiJIUzI1NiJ9.${btoa(JSON.stringify({ role: rol })).replace(/=/g, "")}.firma-de-prueba`;
  crearCliente({ url: URL_BASE, clave: jwt("anon") });
  for (const clave of ["sb_secret_abcdefghijklmnopq", jwt("service_role")]) assert.throws(() => crearCliente({ url: URL_BASE, clave }), falla("datos", /secreta/));
  for (const url of ["", "hola", "http://ejemplo.com"]) assert.throws(() => crearCliente({ url, clave: CLAVE }), falla("datos", /dirección/));
});

test("la función de avisos sin instalar no se confunde con falta de conexión", async () => {
  const { s, a } = await pareja();
  await assert.rejects(a.cliente.avisar({ tipo: "prueba" }), falla("servidor", /paso 7/));
  await assert.rejects(a.cliente.claveAvisos(), falla("servidor", /paso 7/));
  s.caido = true;
  await assert.rejects(a.cliente.avisar({ tipo: "prueba" }), falla("red", /conexión/));
});

test("errores del servidor en español y con su tipo", async () => {
  const con = (cuerpo, status) => crearCliente({
    url: URL_BASE, clave: CLAVE, sesion: { access_token: "t", refresh_token: "r", vence: Date.now() + 1e7 },
    fetch: async () => new Response(typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo), { status }),
  });
  await assert.rejects(con("<html>", 200).miHogar(), falla("red", /Wi-Fi/));
  await assert.rejects(con("<html>", 503).miHogar(), falla("servidor", /503/));
  await assert.rejects(con("", 540).miHogar(), falla("servidor", /pausa/));
  await assert.rejects(con({ code: "PGRST202", message: "x" }, 404).miHogar(), falla("servidor", /esquema/));
  const mala = con({ message: "Invalid API key" }, 401);
  await assert.rejects(mala.miHogar(), falla("servidor", /clave/));
  assert.ok(mala.sesion);
});

// ---------- Private ----------

const priv = (id, monto) => ({ id, monto, de: "a", pago: "a", privado: true });

test("lo privado nunca sale: ni al crearlo, editarlo, borrarlo, ni en la primera subida", async () => {
  const { s, a, b } = await pareja();
  a.cambiar("gastos", l => [...l, priv("p", 85000), { id: "c", monto: 10 }]);
  a.meta = marcarTodo(a.datos, a.meta);
  await a.sincronizar();
  a.cambiar("gastos", l => l.map(r => (r.id === "p" ? { ...r, monto: 90000 } : r)));
  await a.sincronizar(); await b.sincronizar();
  assert.deepEqual(b.datos.gastos.map(r => r.id), ["c"]);
  a.borrar("p"); await a.sincronizar();
  assert.equal([...s.hogares[0].filas.values()].some(f => f.id === "p"), false);
  assert.deepEqual(filasParaSubir(a.datos, a.meta), []);
});

test("volver privado algo compartido lo borra del otro teléfono, aunque lo haya editado; y al revés aparece", async () => {
  const { s, a, b } = await pareja();
  a.cambiar("gastos", l => [...l, { id: "p", monto: 1, de: "a", pago: "a" }]);
  await a.sincronizar(); await b.sincronizar();
  a.cambiar("gastos", l => l.map(r => ({ ...r, privado: true })));
  b.poner("p", 2); await b.sincronizar();
  for (let n = 0; n < 2; n++) { await a.sincronizar(); await b.sincronizar(); }
  assert.deepEqual(b.datos.gastos, []);
  assert.deepEqual([a.ver("p"), a.datos.gastos[0].privado], [1, true]);
  assert.equal([...s.hogares[0].filas.values()].find(f => f.id === "p").datos, null);
  a.cambiar("gastos", l => l.map(({ privado, ...r }) => r));
  await a.sincronizar(); await b.sincronizar();
  assert.equal(b.ver("p"), 1);
});

test("una cuenta privada no sale del teléfono; una visible y la lista de compras sí", () => {
  const ajustes = [{ id: "cuenta|1", privado: true }, { id: "cuenta|2" }, { id: "compra|1" }], r = marcarCambios({ ajustes: [] }, { ajustes }, metaVacia());
  assert.deepEqual(Object.keys((r.meta ?? r).sucios.ajustes ?? {}).sort(), ["compra|1", "cuenta|2"]);
});

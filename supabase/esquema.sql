-- Esquema de Gastos para dos personas. Pegalo entero en el SQL Editor de Supabase y tocá "Run".
-- Se puede volver a ejecutar cuando quieras: no borra datos.
--
-- public:  lo único que se ve desde internet (once tablas de solo lectura para el hogar, y las funciones).
-- privado: hogares, miembros, códigos, tokens y teléfonos que reciben avisos. La API no expone este esquema.
-- Los gastos marcados "solo yo lo veo" no se guardan acá: la app no los manda, y si llegara uno se rechaza.
-- Toda escritura pasa por una función; nadie tiene permiso directo de insertar, cambiar ni borrar.

begin;

create schema if not exists privado;
revoke all on schema privado from public, anon, authenticated;
grant usage on schema privado to authenticated;

-- ---------- Hogares ----------

-- rev is a counter per home, not a sequence: its row lock lasts until commit, so revs always become visible
-- in order and a phone that is downloading can never skip one that was still being written.
create table if not exists privado.hogares (
  id uuid primary key default gen_random_uuid(),
  rev bigint not null default 0,
  creado timestamptz not null default now()
);

-- The keys do the work: one home per user, and only positions a and b in each home.
create table if not exists privado.miembros (
  usuario uuid primary key references auth.users (id) on delete cascade,
  hogar_id uuid not null references privado.hogares (id) on delete cascade,
  persona text not null check (persona in ('a', 'b')),
  creado timestamptz not null default now(),
  unique (hogar_id, persona)
);

create table if not exists privado.invitaciones (
  hogar_id uuid primary key references privado.hogares (id) on delete cascade,
  hash bytea not null unique,
  vence timestamptz not null
);

create table if not exists privado.intentos (
  usuario uuid not null references auth.users (id) on delete cascade,
  momento timestamptz not null default now()
);
create index if not exists intentos_usuario on privado.intentos (usuario, momento);

create table if not exists privado.tokens (
  usuario uuid primary key references privado.miembros (usuario) on delete cascade,
  hash bytea not null unique,
  dia date,
  usados int not null default 0
);

-- Where to send each person's notifications. The address works as a password, so nobody can read it back.
create table if not exists privado.suscripciones (
  endpoint text primary key,
  usuario uuid not null references privado.miembros (usuario) on delete cascade,
  p256dh text not null,
  auth text not null,
  creado timestamptz not null default now()
);
create index if not exists suscripciones_usuario on privado.suscripciones (usuario);

-- What was already notified, so editing an expense or retrying never tells it twice.
create table if not exists privado.avisados (
  hogar_id uuid not null references privado.hogares (id) on delete cascade,
  clave text not null,
  usuario uuid not null,
  momento timestamptz not null default now(),
  primary key (hogar_id, clave)
);

alter table privado.suscripciones enable row level security;
alter table privado.avisados enable row level security;
alter table privado.hogares enable row level security;
alter table privado.miembros enable row level security;
alter table privado.invitaciones enable row level security;
alter table privado.intentos enable row level security;
alter table privado.tokens enable row level security;
revoke all on all tables in schema privado from public, anon, authenticated;

-- ---------- Funciones internas ----------

create or replace function privado.tablas() returns text[]
language sql immutable set search_path = '' as $$
  select array['gastos','ingresos','presupuestos','fijos','reglas','pendientes','pagos','categorias','ajustes','metas','aportes']
$$;

create or replace function privado.mi_hogar_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select m.hogar_id from privado.miembros m where m.usuario = auth.uid()
$$;

create or replace function privado.mi_persona() returns text
language sql stable security definer set search_path = '' as $$
  select m.persona from privado.miembros m where m.usuario = auth.uid()
$$;

create or replace function privado.mi_rev() returns bigint
language sql stable security definer set search_path = '' as $$
  select h.rev from privado.hogares h join privado.miembros m on m.hogar_id = h.id where m.usuario = auth.uid()
$$;

create or replace function privado.describir(quien uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('hogar', m.hogar_id, 'persona', m.persona,
    'miembros', (select count(*) from privado.miembros o where o.hogar_id = m.hogar_id))
  from privado.miembros m where m.usuario = quien
$$;

create or replace function privado.hash(texto text) returns bytea
language sql immutable set search_path = '' as $$
  select sha256(convert_to(texto, 'UTF8'))
$$;

revoke all on all functions in schema privado from public, anon, authenticated;
grant execute on function privado.tablas(), privado.mi_hogar_id(), privado.mi_rev(), privado.mi_persona() to authenticated;

-- ---------- Datos ----------

do $$
declare t text;
begin
  foreach t in array privado.tablas() loop
    execute format('create table if not exists public.%I (
      hogar_id uuid not null references privado.hogares (id) on delete cascade,
      id text not null check (length(id) between 1 and 200),
      datos jsonb,
      actualizado bigint not null check (actualizado >= 0),
      borrado boolean not null default false,
      rev bigint not null,
      primary key (hogar_id, id),
      check (borrado or jsonb_typeof(datos) is not distinct from ''object'')
    )', t);
    execute format('create unique index if not exists %I on public.%I (hogar_id, rev)', t || '_rev', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('drop policy if exists solo_mi_hogar on public.%I', t);
    execute format('create policy solo_mi_hogar on public.%I for select to authenticated
      using (hogar_id = (select privado.mi_hogar_id()))', t);
  end loop;
end $$;

-- A notice waiting for an answer may be a present: only the person who paid can read it. Deletions carry no data.
drop policy if exists solo_mi_hogar on public.pendientes;
create policy solo_mi_hogar on public.pendientes for select to authenticated
  using (hogar_id = (select privado.mi_hogar_id()) and (borrado or datos ->> 'pago' = (select privado.mi_persona())));

-- ---------- Hogar y códigos ----------

create or replace function public.mi_hogar() returns jsonb
language sql stable security definer set search_path = '' as $$
  select privado.describir(auth.uid())
$$;

-- Calling it twice returns the same home, so a lost answer can be retried.
create or replace function public.crear_hogar() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  yo uuid := auth.uid();
  nuevo uuid;
begin
  if yo is null then raise exception 'sin_sesion' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(yo::text, 0));
  if privado.mi_hogar_id() is null then
    insert into privado.hogares default values returning id into nuevo;
    insert into privado.miembros (usuario, hogar_id, persona) values (yo, nuevo, 'a');
  end if;
  return privado.describir(yo);
end $$;

-- 8 characters out of 32 (no 0, O, 1 or I). A new code replaces the previous one.
create or replace function public.crear_codigo() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  mio uuid := privado.mi_hogar_id();
  letras constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  azar bytea := uuid_send(gen_random_uuid());
  nuevo text := '';
  hasta timestamptz := now() + interval '1 hour';
  i int;
begin
  if mio is null then return jsonb_build_object('error', 'sin_hogar'); end if;
  if (select count(*) from privado.miembros m where m.hogar_id = mio) >= 2 then
    return jsonb_build_object('error', 'hogar_completo');
  end if;
  -- Bytes 6 and 8 of a random uuid carry fixed bits.
  foreach i in array array[0, 1, 2, 3, 4, 5, 9, 10] loop
    nuevo := nuevo || substr(letras, get_byte(azar, i) % 32 + 1, 1);
  end loop;
  insert into privado.invitaciones as v (hogar_id, hash, vence) values (mio, privado.hash(nuevo), hasta)
    on conflict (hogar_id) do update set hash = excluded.hash, vence = excluded.vence;
  return jsonb_build_object('codigo', substr(nuevo, 1, 4) || '-' || substr(nuevo, 5),
    'vence', floor(extract(epoch from hasta) * 1000)::bigint);
end $$;

-- Failures are returned, not raised: an exception would roll back the record of the attempt.
create or replace function public.unirse_hogar(codigo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  yo uuid := auth.uid();
  limpio text := regexp_replace(upper(left(coalesce(codigo, ''), 40)), '[^A-Z0-9]', '', 'g');
  mio uuid;
  destino uuid;
  lugar text;
begin
  if yo is null then raise exception 'sin_sesion' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(yo::text, 0));
  delete from privado.intentos i where i.momento < now() - interval '1 day';
  if (select count(*) from privado.intentos i where i.usuario = yo and i.momento > now() - interval '1 hour') >= 10 then
    return jsonb_build_object('error', 'demasiados_intentos');
  end if;

  select v.hogar_id into destino from privado.invitaciones v
    where v.hash = privado.hash(limpio) and v.vence > now() for update;
  if destino is null then
    insert into privado.intentos (usuario) values (yo);
    return jsonb_build_object('error', 'codigo_invalido');
  end if;

  mio := privado.mi_hogar_id();
  if mio = destino then return jsonb_build_object('error', 'codigo_propio'); end if;
  if mio is not null then
    -- Both tapped "Crear hogar": one with nobody else and nothing uploaded can be dropped.
    delete from privado.hogares h where h.id = mio and h.rev = 0
      and (select count(*) from privado.miembros m where m.hogar_id = mio) = 1;
    if not found then return jsonb_build_object('error', 'ya_tiene_hogar'); end if;
  end if;

  perform 1 from privado.hogares h where h.id = destino for no key update;
  select p into lugar from unnest(array['b', 'a']) with ordinality as l (p, orden)
    where not exists (select 1 from privado.miembros m where m.hogar_id = destino and m.persona = p)
    order by orden limit 1;
  if lugar is null then return jsonb_build_object('error', 'hogar_completo'); end if;
  insert into privado.miembros (usuario, hogar_id, persona) values (yo, destino, lugar);
  delete from privado.invitaciones v where v.hogar_id = destino;
  return privado.describir(yo);
end $$;

-- ---------- Sincronización ----------

-- Runs with the caller's permissions: row level security filters it too. A single query, so a single snapshot.
create or replace function public.bajar_cambios(desde bigint default 0, limite int default 500) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  mio uuid := privado.mi_hogar_id();
  tope int := least(greatest(coalesce(limite, 500), 1), 500);
  -- A cursor ahead of the server means the project was restored or replaced: start over.
  inicio bigint := case when desde between 0 and privado.mi_rev() then desde else 0 end;
  consulta text;
  salida jsonb;
begin
  if mio is null then raise exception 'sin_hogar'; end if;
  select string_agg(format('(select %L::text as tabla, id, datos, actualizado, borrado, rev from public.%I
    where hogar_id = $1 and rev > $2 order by rev limit $3 + 1)', t, t), ' union all ')
    into consulta from unnest(privado.tablas()) as t;
  execute format('with todo as (select * from (%s) x order by rev limit $3 + 1),
      pagina as (select * from todo order by rev limit $3)
    select jsonb_build_object(
      ''filas'', coalesce((select jsonb_agg(to_jsonb(p) - ''rev'' order by p.rev) from pagina p), ''[]''::jsonb),
      ''cursor'', coalesce((select max(p.rev) from pagina p), $2),
      ''hayMas'', (select count(*) from todo) > $3)', consulta)
    into salida using mio, inicio, tope;
  return salida;
end $$;

-- The home comes from the session, never from the request. Only a strictly newer version replaces a row.
create or replace function public.subir_cambios(filas jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  mio uuid := privado.mi_hogar_id();
  f jsonb;
  siguiente bigint;
  aplicada int;
  ignoradas int := 0;
begin
  if mio is null then raise exception 'sin_hogar'; end if;
  if jsonb_typeof(filas) is distinct from 'array' or jsonb_array_length(filas) > 500 then
    raise exception 'filas_invalidas';
  end if;
  select h.rev into siguiente from privado.hogares h where h.id = mio for no key update;

  for f in select e from jsonb_array_elements(filas) as e loop
    -- Nested so each check only runs once the previous one holds: SQL does not promise the order of "or".
    if jsonb_typeof(f) is distinct from 'object' or not coalesce(f ->> 'tabla' = any (privado.tablas()), false)
      or jsonb_typeof(f -> 'id') is distinct from 'string' or length(f ->> 'id') not between 1 and 200
      or jsonb_typeof(f -> 'borrado') is distinct from 'boolean'
      or coalesce(f ->> 'actualizado', '') !~ '^[0-9]{1,15}$' then
      raise exception 'filas_invalidas';
    end if;
    -- Year 2100: a broken clock cannot leave a record that nobody can edit again.
    if (f ->> 'actualizado')::bigint > 4102444800000 then raise exception 'filas_invalidas'; end if;
    if not (f ->> 'borrado')::boolean
      and (jsonb_typeof(f -> 'datos') is distinct from 'object' or length((f -> 'datos')::text) > 65536) then
      raise exception 'filas_invalidas';
    end if;
    -- The app never sends these. A second lock, in case a version with a mistake does.
    if not (f ->> 'borrado')::boolean and coalesce(f -> 'datos' ->> 'privado', 'false') <> 'false' then raise exception 'dato_privado'; end if;

    execute format('insert into public.%I as t (hogar_id, id, datos, actualizado, borrado, rev)
      values ($1, $2, $3, $4, $5, $6)
      on conflict (hogar_id, id) do update
        set datos = excluded.datos, actualizado = excluded.actualizado, borrado = excluded.borrado, rev = excluded.rev
        where excluded.actualizado > t.actualizado', f ->> 'tabla')
      using mio, f ->> 'id', case when (f ->> 'borrado')::boolean then null else f -> 'datos' end,
        (f ->> 'actualizado')::bigint, (f ->> 'borrado')::boolean, siguiente + 1;
    get diagnostics aplicada = row_count;
    if aplicada = 1 then siguiente := siguiente + 1; else ignoradas := ignoradas + 1; end if;
  end loop;

  update privado.hogares h set rev = siguiente where h.id = mio;
  return jsonb_build_object('ignoradas', ignoradas);
end $$;

-- ---------- Entrada de avisos ----------

-- The token is shown once; only its hash is kept. A new one replaces the previous one but keeps the day's count.
create or replace function public.crear_token() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  nuevo text := encode(substr(sha256(uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid())), 1, 16), 'hex');
begin
  if privado.mi_hogar_id() is null then return jsonb_build_object('error', 'sin_hogar'); end if;
  insert into privado.tokens as k (usuario, hash) values (auth.uid(), privado.hash(nuevo))
    on conflict (usuario) do update set hash = excluded.hash;
  return jsonb_build_object('token', nuevo);
end $$;

-- Leaves the text as it came, for the phone to read. Longer than 2000 is cut: the amount is always near the start.
create or replace function public.recibir_aviso(token text, texto text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  quien uuid;
  mio uuid;
  lugar text;
  hoy date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
  ahora bigint := floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
  nuevo text := gen_random_uuid()::text;
  limpio text := left(btrim(coalesce(texto, ''), E' \t\r\n'), 2000);
  siguiente bigint;
begin
  select m.usuario, m.hogar_id, m.persona into quien, mio, lugar
    from privado.tokens k join privado.miembros m on m.usuario = k.usuario
    where k.hash = privado.hash(left(coalesce(token, ''), 200));
  if quien is null then return jsonb_build_object('error', 'token_invalido'); end if;
  if limpio = '' then return jsonb_build_object('error', 'sin_texto'); end if;

  update privado.tokens k set dia = hoy, usados = case when k.dia = hoy then k.usados + 1 else 1 end
    where k.usuario = quien and (k.dia is distinct from hoy or k.usados < 200);
  if not found then return jsonb_build_object('error', 'limite_diario'); end if;

  update privado.hogares h set rev = h.rev + 1 where h.id = mio returning h.rev into siguiente;
  insert into public.pendientes (hogar_id, id, datos, actualizado, rev) values (mio, nuevo,
    jsonb_build_object('id', nuevo, 'texto', limpio, 'pago', lugar, 'estado', 'pendiente', 'via', 'servidor', 'recibido', ahora),
    ahora, siguiente);
  return jsonb_build_object('ok', true);
end $$;

-- ---------- Avisos al teléfono ----------

-- Only the push services of the browsers: the function that sends must never be pointed anywhere else.
create or replace function public.guardar_suscripcion(endpoint text, p256dh text, auth text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  yo uuid := auth.uid();
begin
  if privado.mi_hogar_id() is null then return jsonb_build_object('error', 'sin_hogar'); end if;
  if coalesce(length(endpoint), 0) not between 20 and 1000
    or endpoint !~ '^https://([a-z0-9-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)/[^[:space:]]+$'
    or coalesce(p256dh, '') !~ '^[A-Za-z0-9_-]{87}=?$' or coalesce(auth, '') !~ '^[A-Za-z0-9_-]{22}(==)?$' then
    return jsonb_build_object('error', 'suscripcion_invalida');
  end if;
  insert into privado.suscripciones as s (endpoint, usuario, p256dh, auth) values ($1, yo, $2, $3)
    on conflict on constraint suscripciones_pkey do update set usuario = excluded.usuario, p256dh = excluded.p256dh, auth = excluded.auth, creado = now();
  delete from privado.suscripciones s where s.usuario = yo and s.endpoint not in
    (select r.endpoint from privado.suscripciones r where r.usuario = yo order by r.creado desc limit 5);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.borrar_suscripcion(endpoint text) returns jsonb
language sql security definer set search_path = '' as $$
  delete from privado.suscripciones s where s.usuario = auth.uid() and s.endpoint = $1;
  select jsonb_build_object('ok', true)
$$;

-- Only for the "avisar" function, which already checked who is asking. The text is written here, from the saved data,
-- so a phone can only cause these messages and never choose what they say.
create or replace function public.preparar_aviso(quien uuid, token text, pedido jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  yo uuid;
  mio uuid;
  lugar text;
  destino uuid;
  tipo text := pedido ->> 'tipo';
  g jsonb;
  nombre text;
  cosa text;
  unica text;
  texto text;
  ruta text := 'compartido';
begin
  if token is not null then
    select k.usuario into yo from privado.tokens k where k.hash = privado.hash(left(token, 200));
    tipo := 'revisar';
  else
    yo := quien;
    if tipo = 'revisar' then return jsonb_build_object('nada', true); end if;
  end if;
  select m.hogar_id, m.persona into mio, lugar from privado.miembros m where m.usuario = yo;
  if mio is null then return jsonb_build_object('error', 'sin_permiso'); end if;

  delete from privado.avisados v where v.momento < now() - interval '60 days';
  if (select count(*) from privado.avisados v where v.usuario = yo and v.momento > now() - interval '1 day') >= 100 then
    return jsonb_build_object('nada', true);
  end if;

  select m.usuario into destino from privado.miembros m where m.hogar_id = mio and m.usuario <> yo;
  select nullif(btrim(left(a.datos -> 'nombres' ->> lugar, 20)), '') into nombre from public.ajustes a where a.hogar_id = mio and a.id = 'hogar';
  nombre := coalesce(nombre, 'Tu pareja');

  if tipo = 'gasto' then
    select x.datos into g from public.gastos x where x.hogar_id = mio and x.id = pedido ->> 'id' and not x.borrado;
    if g is null or g ->> 'de' is distinct from 'ab' or jsonb_typeof(g -> 'monto') is distinct from 'number' then return jsonb_build_object('nada', true); end if;
    unica := 'gasto|' || (pedido ->> 'id');
    texto := nombre || ' cargó ' || coalesce(nullif(btrim(left(g ->> 'nota', 40)), ''), 'un gasto compartido') || ': $ '
      || replace(to_char(round((g ->> 'monto')::numeric), 'FM999,999,999,999,990'), ',', '.');
  elsif tipo = 'varios' then
    if coalesce(pedido ->> 'n', '') !~ '^[1-9][0-9]{0,2}$' then return jsonb_build_object('nada', true); end if;
    unica := 'varios|' || floor(extract(epoch from now()) / 600);
    texto := nombre || ' cargó ' || (pedido ->> 'n') || ' gastos compartidos';
  elsif tipo = 'presupuesto' then
    if coalesce(pedido ->> 'mes', '') !~ '^20[0-9]{2}-[01][0-9]$' or not exists (select 1 from public.presupuestos p
      where p.hogar_id = mio and p.id = 'ab|' || (pedido ->> 'clave') and not p.borrado) then return jsonb_build_object('nada', true); end if;
    select c.datos ->> 'label' into cosa from public.categorias c where c.hogar_id = mio and c.id = pedido ->> 'clave' and not c.borrado;
    cosa := case pedido ->> 'clave' when 'total' then 'del mes' when 'hormiga' then 'de gastos hormiga'
      else 'de ' || left(coalesce(nullif(btrim(cosa), ''), nullif(btrim(pedido ->> 'nombre'), ''), 'una categoría'), 24) end;
    unica := 'presupuesto|' || (pedido ->> 'clave') || '|' || (pedido ->> 'mes');
    texto := 'Se pasaron del presupuesto compartido ' || cosa;
  elsif tipo = 'revisar' then
    destino := yo;
    unica := 'revisar|' || gen_random_uuid();
    texto := 'Llegó un aviso de pago o de cobro. Tocá para verlo.';
    ruta := 'revisar';
  elsif tipo = 'prueba' then
    destino := yo;
    unica := 'prueba|' || gen_random_uuid();
    texto := 'Listo: así te van a llegar los avisos.';
    ruta := 'ajustes';
  else
    return jsonb_build_object('nada', true);
  end if;

  insert into privado.avisados (hogar_id, clave, usuario) values (mio, left(unica, 300), yo) on conflict do nothing;
  if not found then return jsonb_build_object('nada', true); end if;
  return jsonb_build_object('texto', texto, 'ruta', ruta, 'destinos', coalesce((select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
    from privado.suscripciones s where s.usuario = destino), '[]'::jsonb));
end $$;

-- The push service says that phone no longer exists.
create or replace function public.olvidar_suscripcion(endpoint text) returns void
language sql security definer set search_path = '' as $$
  delete from privado.suscripciones s where s.endpoint = $1
$$;

-- ---------- Permisos de las funciones ----------

-- Older projects give execute to everybody by default; newer ones to nobody. This leaves both the same.
revoke all on function public.mi_hogar(), public.crear_hogar(), public.crear_codigo(), public.unirse_hogar(text),
  public.bajar_cambios(bigint, int), public.subir_cambios(jsonb), public.crear_token(), public.recibir_aviso(text, text),
  public.guardar_suscripcion(text, text, text), public.borrar_suscripcion(text), public.preparar_aviso(uuid, text, jsonb), public.olvidar_suscripcion(text)
  from public, anon, authenticated;
grant execute on function public.mi_hogar(), public.crear_hogar(), public.crear_codigo(), public.unirse_hogar(text),
  public.bajar_cambios(bigint, int), public.subir_cambios(jsonb), public.crear_token(),
  public.guardar_suscripcion(text, text, text), public.borrar_suscripcion(text) to authenticated;
grant execute on function public.preparar_aviso(uuid, text, jsonb), public.olvidar_suscripcion(text) to service_role;
grant execute on function public.recibir_aviso(text, text) to anon;

commit;

notify pgrst, 'reload schema';

select 'Listo: el esquema quedó instalado.' as resultado;

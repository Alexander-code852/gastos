-- Esquema de Gastos para dos personas. Pegalo entero en el SQL Editor de Supabase y tocá "Run".
-- Se puede volver a ejecutar cuando quieras: no borra datos.
--
-- public:  lo único que se ve desde internet (catorce tablas de solo lectura para el hogar, y las funciones).
-- privado: hogares, miembros, códigos, tokens, teléfonos que reciben avisos y copias cifradas. La API no expone este esquema.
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

-- Ways back into an account without a mail: a long code the person keeps, and a short-lived one their partner asks for. Only hashes.
create table if not exists privado.cuentas (
  usuario uuid primary key references auth.users (id) on delete cascade,
  codigo bytea,
  codigo_creado timestamptz,
  ayuda bytea,
  ayuda_vence timestamptz,
  ayuda_pedida timestamptz,
  permite_ayuda boolean not null default true
);

-- Attempts to guess a code or a password. The key is a hash, and it is written the same for mails that do not exist.
create table if not exists privado.pruebas (
  clave bytea not null,
  momento timestamptz not null default now()
);
create index if not exists pruebas_clave on privado.pruebas (clave, momento);

-- Backups encrypted on the phone. Nothing here can open them.
create table if not exists privado.copias (
  id uuid primary key default gen_random_uuid(),
  usuario uuid not null references auth.users (id) on delete cascade,
  creada timestamptz not null default clock_timestamp(),
  datos text not null
);
create index if not exists copias_usuario on privado.copias (usuario, creada);

create table if not exists privado.tickets (
  hogar_id uuid primary key references privado.hogares (id) on delete cascade,
  dia date not null,
  usados int not null
);

-- Address and password that the scheduled job uses to call the "avisar" function. Filled in by avisos-programados.sql.
create table if not exists privado.interno (
  clave text primary key,
  valor text not null
);

alter table privado.cuentas enable row level security;
alter table privado.pruebas enable row level security;
alter table privado.copias enable row level security;
alter table privado.tickets enable row level security;
alter table privado.interno enable row level security;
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
  select array['gastos','ingresos','presupuestos','fijos','reglas','pendientes','pagos','categorias','ajustes','metas','aportes','tarjetas','viajes','comentarios']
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
  -- Asking for the partner's code is never silent, so it does not count for the limit; it is told once per code.
  if tipo is distinct from 'ayuda' and (select count(*) from privado.avisados v where v.usuario = yo and v.momento > now() - interval '1 day') >= 100 then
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
  elsif tipo = 'comentario' then
    -- Only what I wrote, on an expense that is still shared.
    select c.datos into g from public.comentarios c where c.hogar_id = mio and c.id = pedido ->> 'id' and not c.borrado;
    if g is null or g ->> 'de' is distinct from lugar then return jsonb_build_object('nada', true); end if;
    select coalesce(nullif(btrim(left(x.datos ->> 'nota', 30)), ''), 'un gasto') into cosa from public.gastos x
      where x.hogar_id = mio and x.id = g ->> 'gasto' and not x.borrado and x.datos ->> 'de' = 'ab';
    if cosa is null then return jsonb_build_object('nada', true); end if;
    unica := 'comentario|' || (pedido ->> 'id');
    texto := nombre || ' comentó en ' || cosa || ': ' || left(btrim(coalesce(g ->> 'texto', '')), 100);
  elsif tipo = 'ayuda' then
    -- The person whose account can be opened with a code always gets to know.
    if not exists (select 1 from privado.cuentas k where k.usuario = destino and k.ayuda_vence > now()) then return jsonb_build_object('nada', true); end if;
    select 'ayuda|' || extract(epoch from k.ayuda_vence) into unica from privado.cuentas k where k.usuario = destino;
    texto := nombre || ' pidió un código para cambiar la contraseña de tu cuenta. Si no lo hablaron, apagá esa opción en Ajustes.';
    ruta := 'ajustes';
  elsif tipo = 'cambio' then
    destino := yo;
    unica := 'cambio|' || gen_random_uuid();
    texto := 'Se cambió la contraseña de tu cuenta.';
    ruta := 'ajustes';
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

-- ---------- Volver a entrar sin mail ----------

-- Up to 32 characters out of 32 (no 0, O, 1 or I): 5 bits each.
create or replace function privado.al_azar(largo int) returns text
language plpgsql volatile set search_path = '' as $$
declare
  letras constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  azar bytea := sha256(uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid()));
  salida text := '';
begin
  for i in 0 .. largo - 1 loop salida := salida || substr(letras, get_byte(azar, i) % 32 + 1, 1); end loop;
  return salida;
end $$;

-- "ABCDEFGH" as "ABCD-EFGH".
create or replace function privado.de_a_cuatro(codigo text) returns text
language sql immutable set search_path = '' as $$
  select rtrim(regexp_replace(codigo, '(.{4})', '\1-', 'g'), '-')
$$;

-- True when there is still room to try. Every call counts, and calls for the same key wait for each other.
create or replace function privado.puede_probar(que text) returns boolean
language plpgsql volatile set search_path = '' as $$
declare
  k bytea := privado.hash(que);
begin
  perform pg_advisory_xact_lock(hashtextextended(encode(k, 'hex'), 0));
  delete from privado.pruebas p where p.momento < now() - interval '1 day';
  if (select count(*) from privado.pruebas p where p.clave = k and p.momento > now() - interval '1 hour') >= 10 then return false; end if;
  insert into privado.pruebas (clave) values (k);
  return true;
end $$;

create or replace function public.mi_cuenta() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('ayuda', coalesce((select k.permite_ayuda from privado.cuentas k where k.usuario = auth.uid()), true),
    'codigo', (select floor(extract(epoch from k.codigo_creado) * 1000)::bigint from privado.cuentas k where k.usuario = auth.uid() and k.codigo is not null),
    'pedida', (select floor(extract(epoch from k.ayuda_pedida) * 1000)::bigint from privado.cuentas k where k.usuario = auth.uid() and k.ayuda_pedida > now() - interval '30 days'))
$$;

create or replace function public.permitir_ayuda(si boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'sin_sesion' using errcode = '42501'; end if;
  -- Turning it on opens a way in, so it goes through "cuenta", which asks for the password.
  if si is distinct from false then return jsonb_build_object('error', 'falta_clave'); end if;
  insert into privado.cuentas as k (usuario, permite_ayuda) values (auth.uid(), false)
    on conflict (usuario) do update set permite_ayuda = false, ayuda = null, ayuda_vence = null;
  return jsonb_build_object('ok', true);
end $$;

-- The rest of this section is only for the "cuenta" function, which checks the password first.
create or replace function public.puede_probar_clave(quien uuid) returns boolean
language sql volatile security definer set search_path = '' as $$
  select privado.puede_probar('clave|' || quien::text)
$$;

create or replace function public.encender_ayuda(quien uuid) returns jsonb
language sql volatile security definer set search_path = '' as $$
  update privado.cuentas k set permite_ayuda = true where k.usuario = quien;
  select jsonb_build_object('ok', true)
$$;

-- After a new password: a code the partner had asked for stops working, and a lost phone stops getting notifications.
create or replace function public.cerrar_ayuda(quien uuid) returns jsonb
language sql volatile security definer set search_path = '' as $$
  update privado.cuentas k set ayuda = null, ayuda_vence = null where k.usuario = quien;
  select jsonb_build_object('ok', true)
$$;
create or replace function public.olvidar_telefonos(quien uuid) returns jsonb
language sql volatile security definer set search_path = '' as $$
  delete from privado.suscripciones s where s.usuario = quien;
  select jsonb_build_object('ok', true)
$$;

-- 20 characters are 100 bits: it cannot be guessed, so a plain hash is enough.
create or replace function public.crear_recuperacion(quien uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  nuevo text := privado.al_azar(20);
begin
  insert into privado.cuentas as k (usuario, codigo, codigo_creado) values (quien, privado.hash(nuevo), now())
    on conflict (usuario) do update set codigo = excluded.codigo, codigo_creado = excluded.codigo_creado, ayuda = null, ayuda_vence = null;
  return jsonb_build_object('codigo', privado.de_a_cuatro(nuevo));
end $$;

-- A code for the other person of the home, asked by the one who is still inside. 60 bits, half an hour, one use.
create or replace function public.crear_ayuda(quien uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  otro uuid;
  nuevo text := privado.al_azar(12);
  hasta timestamptz := now() + interval '30 minutes';
begin
  select o.usuario into otro from privado.miembros m join privado.miembros o on o.hogar_id = m.hogar_id and o.usuario <> m.usuario where m.usuario = quien;
  if otro is null then return jsonb_build_object('error', 'sin_pareja'); end if;
  if not coalesce((select k.permite_ayuda from privado.cuentas k where k.usuario = otro), true) then return jsonb_build_object('error', 'ayuda_apagada'); end if;
  insert into privado.cuentas as k (usuario, ayuda, ayuda_vence, ayuda_pedida) values (otro, privado.hash(nuevo), hasta, now())
    on conflict (usuario) do update set ayuda = excluded.ayuda, ayuda_vence = excluded.ayuda_vence, ayuda_pedida = excluded.ayuda_pedida;
  return jsonb_build_object('codigo', privado.de_a_cuatro(nuevo), 'vence', floor(extract(epoch from hasta) * 1000)::bigint);
end $$;

-- The answer is the same for a mail with no account and for a wrong code.
create or replace function public.probar_recuperacion(mail text, codigo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  limpio bytea := privado.hash(regexp_replace(upper(left(coalesce(codigo, ''), 80)), '[^A-Z0-9]', '', 'g'));
  correo text := lower(btrim(left(coalesce(mail, ''), 320)));
  dueno uuid;
begin
  -- The right code always works: only failures count, so nobody can lock another person out by failing on purpose.
  select k.usuario into dueno from privado.cuentas k join auth.users u on u.id = k.usuario
    where lower(u.email) = correo and (k.codigo = limpio or (k.ayuda = limpio and k.ayuda_vence > now() and k.permite_ayuda));
  if dueno is null then
    if not privado.puede_probar('mail|' || correo) then return jsonb_build_object('error', 'demasiados_intentos'); end if;
    return jsonb_build_object('error', 'no_coincide');
  end if;
  return jsonb_build_object('usuario', dueno);
end $$;

-- ---------- Copias cifradas ----------

create or replace function public.guardar_copia(datos text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  yo uuid := auth.uid();
  cuando timestamptz;
  nueva uuid;
begin
  if privado.mi_hogar_id() is null then return jsonb_build_object('error', 'sin_hogar'); end if;
  if length(coalesce(datos, '')) not between 50 and 4000000 or left(datos, 7) <> '{"v":1,' then return jsonb_build_object('error', 'copia_invalida'); end if;
  insert into privado.copias as c (usuario, datos) values (yo, $1) returning c.creada, c.id into cuando, nueva;
  delete from privado.copias c where c.usuario = yo and c.id not in
    (select r.id from privado.copias r where r.usuario = yo order by r.creada desc limit 5);
  return jsonb_build_object('id', nueva, 'creada', floor(extract(epoch from cuando) * 1000)::bigint);
end $$;

create or replace function public.mis_copias() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'creada', floor(extract(epoch from c.creada) * 1000)::bigint) order by c.creada desc), '[]'::jsonb)
  from privado.copias c where c.usuario = auth.uid()
$$;

create or replace function public.bajar_copia(cual uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('datos', (select c.datos from privado.copias c where c.usuario = auth.uid() and c.id = cual))
$$;

create or replace function public.borrar_copias(salvo uuid default null) returns jsonb
language sql security definer set search_path = '' as $$
  delete from privado.copias c where c.usuario = auth.uid() and c.id is distinct from salvo;
  select jsonb_build_object('ok', true)
$$;

-- ---------- Fotos de tickets ----------

-- Only for the "ticket" function, which already checked who is asking. Each photo costs money, so there is a daily limit per home.
create or replace function public.usar_ticket(quien uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  mio uuid;
  hoy date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
  van int;
begin
  select m.hogar_id into mio from privado.miembros m where m.usuario = quien;
  if mio is null then return jsonb_build_object('error', 'sin_hogar'); end if;
  -- And one for the whole project, in case somebody makes accounts just to spend.
  if (select coalesce(sum(k.usados), 0) from privado.tickets k where k.dia = hoy) >= 100 then return jsonb_build_object('error', 'limite_diario'); end if;
  insert into privado.tickets as k (hogar_id, dia, usados) values (mio, hoy, 1)
    on conflict (hogar_id) do update set dia = hoy, usados = case when k.dia = hoy then k.usados + 1 else 1 end
    where k.dia <> hoy or k.usados < 30
    returning k.usados into van;
  if van is null then return jsonb_build_object('error', 'limite_diario'); end if;
  return jsonb_build_object('quedan', 30 - van);
end $$;

-- ---------- Avisos programados ----------

-- What people save is free-form JSON, and a single odd value must never stop everybody's reminders: these return null instead of failing.
create or replace function privado.dia_valido(texto text) returns int
language sql immutable set search_path = '' as $$
  select case when texto ~ '^[0-9]{1,2}$' then case when texto::int between 1 and 31 then texto::int end end
$$;
create or replace function privado.plata(valor jsonb) returns text
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(valor) = 'number' then case when (valor #>> '{}')::numeric between 1 and 1e13
    then '$ ' || replace(to_char(round((valor #>> '{}')::numeric), 'FM999,999,999,999,990'), ',', '.') end end
$$;

-- What a person has to pay by hand on that day and is not marked as paid. Day 31 is the last one in shorter months.
create or replace function privado.vencen(dia date) returns table (hogar_id uuid, persona text, nombre text, monto text)
language sql stable set search_path = '' as $$
  with d as (select to_char(dia, 'YYYY-MM') as mes, extract(day from dia)::int as n, extract(month from dia + 1) <> extract(month from dia) as ultimo)
  select f.hogar_id, f.datos ->> 'pago', coalesce(nullif(btrim(left(f.datos ->> 'nombre', 30)), ''), 'un gasto fijo'), privado.plata(f.datos -> 'monto')
  from public.fijos f, d
  where not f.borrado and f.datos -> 'aPagar' = 'true'::jsonb
    and (privado.dia_valido(f.datos ->> 'dia') = d.n or (d.ultimo and privado.dia_valido(f.datos ->> 'dia') > d.n))
    and coalesce(f.datos ->> 'ultimoMes', '') < d.mes and not coalesce(f.datos -> 'saltados' ? d.mes, false)
    and not exists (select 1 from public.gastos g where g.hogar_id = f.hogar_id and g.id = f.id || ':' || d.mes and not g.borrado)
  union all
  select t.hogar_id, t.datos ->> 'de', coalesce(nullif(btrim(left(t.datos ->> 'nombre', 30)), ''), 'la tarjeta'), null
  from public.tarjetas t, d
  where not t.borrado
    and (privado.dia_valido(t.datos ->> 'vence') = d.n or (d.ultimo and privado.dia_valido(t.datos ->> 'vence') > d.n))
    and not coalesce(t.datos -> 'pagados' ? d.mes, false)
    and exists (select 1 from public.gastos g where g.hogar_id = t.hogar_id and not g.borrado and g.datos ->> 'tarjeta' = t.id)
$$;

-- Everything to tell on a given day, already marked as told: running it again the same day sends nothing twice.
-- Only for phones that receive notifications, so turning them on later the same day still works.
create or replace function privado.avisos_de(hoy date) returns jsonb
language plpgsql volatile set search_path = '' as $$
declare
  meses constant text[] := array['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
  previo text := to_char(hoy - 1, 'YYYY-MM');
  a record;
  salida jsonb := '[]'::jsonb;
begin
  delete from privado.avisados v where v.momento < now() - interval '60 days';
  for a in
    with todo as (
      select v.hogar_id, v.persona, 1 as orden, 'vence|' || (hoy + n) || '|' || n as clave, 'inicio' as ruta,
        case when count(*) = 1 then (case n when 0 then 'Hoy vence ' else 'Mañana vence ' end) || min(v.nombre) || coalesce(': ' || min(v.monto), '')
          else (case n when 0 then 'Hoy vencen ' else 'Mañana vencen ' end) || array_to_string((array_agg(v.nombre order by v.nombre))[1:3], ', ')
            || case when count(*) > 3 then ' y ' || (count(*) - 3) || ' más' else '' end end as texto
      from generate_series(0, 1) as n, lateral privado.vencen(hoy + n) as v group by v.hogar_id, v.persona, n
      union all
      select h.id, p.persona, 2, 'resumen|' || previo, 'resumen', 'Ya está el resumen de ' || meses[extract(month from hoy - 1)::int] || '. Tocá para ver cómo les fue.'
      from privado.hogares h cross join (values ('a'), ('b')) as p (persona)
      where extract(day from hoy) = 1 and exists (select 1 from public.gastos g where g.hogar_id = h.id and not g.borrado and left(g.datos ->> 'fecha', 7) = previo)
    )
    select t.*, m.usuario from todo t join privado.miembros m on m.hogar_id = t.hogar_id and m.persona = t.persona
    where exists (select 1 from privado.suscripciones s where s.usuario = m.usuario) order by t.orden
  loop
    insert into privado.avisados (hogar_id, clave, usuario) values (a.hogar_id, a.clave || '|' || a.persona, a.usuario) on conflict do nothing;
    if found then
      salida := salida || jsonb_build_object('texto', a.texto, 'ruta', a.ruta, 'destinos',
        (select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)) from privado.suscripciones s where s.usuario = a.usuario));
    end if;
  end loop;
  return salida;
end $$;

-- Only for the "avisar" function, called by the scheduled job. Null when the password is not the job's.
create or replace function public.avisos_del_dia(clave text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from privado.interno i where i.clave = 'cron' and privado.hash(i.valor) = privado.hash(coalesce($1, ''))) then return null; end if;
  return privado.avisos_de((now() at time zone 'America/Argentina/Buenos_Aires')::date);
end $$;

-- A light question that needs no account, so a scheduled task can keep a free project from being paused.
create or replace function public.latido() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('ok', exists (select 1 from privado.hogares) or true)
$$;

-- ---------- Permisos de las funciones ----------

revoke all on all functions in schema privado from public, anon, authenticated;
grant execute on function privado.tablas(), privado.mi_hogar_id(), privado.mi_rev(), privado.mi_persona() to authenticated;

-- Older projects give execute to everybody by default; newer ones to nobody. This leaves both the same.
revoke all on function public.mi_hogar(), public.crear_hogar(), public.crear_codigo(), public.unirse_hogar(text),
  public.bajar_cambios(bigint, int), public.subir_cambios(jsonb), public.crear_token(), public.recibir_aviso(text, text),
  public.guardar_suscripcion(text, text, text), public.borrar_suscripcion(text), public.preparar_aviso(uuid, text, jsonb), public.olvidar_suscripcion(text),
  public.mi_cuenta(), public.permitir_ayuda(boolean), public.puede_probar_clave(uuid), public.crear_recuperacion(uuid), public.crear_ayuda(uuid), public.probar_recuperacion(text, text), public.encender_ayuda(uuid), public.cerrar_ayuda(uuid), public.olvidar_telefonos(uuid),
  public.guardar_copia(text), public.mis_copias(), public.bajar_copia(uuid), public.borrar_copias(uuid), public.usar_ticket(uuid), public.avisos_del_dia(text), public.latido()
  from public, anon, authenticated;
grant execute on function public.mi_hogar(), public.crear_hogar(), public.crear_codigo(), public.unirse_hogar(text),
  public.bajar_cambios(bigint, int), public.subir_cambios(jsonb), public.crear_token(),
  public.guardar_suscripcion(text, text, text), public.borrar_suscripcion(text),
  public.mi_cuenta(), public.permitir_ayuda(boolean), public.guardar_copia(text), public.mis_copias(), public.bajar_copia(uuid), public.borrar_copias(uuid) to authenticated;
grant execute on function public.preparar_aviso(uuid, text, jsonb), public.olvidar_suscripcion(text), public.puede_probar_clave(uuid), public.crear_recuperacion(uuid),
  public.crear_ayuda(uuid), public.probar_recuperacion(text, text), public.encender_ayuda(uuid), public.cerrar_ayuda(uuid), public.olvidar_telefonos(uuid), public.usar_ticket(uuid), public.avisos_del_dia(text) to service_role;
grant execute on function public.recibir_aviso(text, text), public.latido() to anon;

commit;

notify pgrst, 'reload schema';

select 'Listo: el esquema quedó instalado.' as resultado;

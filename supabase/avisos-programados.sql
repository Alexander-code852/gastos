-- Avisos de vencimientos y resumen del mes, sin que nadie abra la app. Opcional: paso 8 de LEEME.md.
-- Antes: esquema.sql actualizado y la función "avisar" desplegada con sus claves.
-- Cambiá TU_PROYECTO por la primera parte de la dirección de tu proyecto y ejecutalo entero en el SQL Editor. Se puede repetir.

create extension if not exists pg_cron;
create extension if not exists pg_net;

insert into privado.interno (clave, valor) values ('url', 'https://TU_PROYECTO.supabase.co')
  on conflict (clave) do update set valor = excluded.valor;
-- A password only for this job, made here and never shown. "avisar" asks the database whether it is the right one.
insert into privado.interno (clave, valor)
  values ('cron', encode(sha256(uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid())), 'hex'))
  on conflict (clave) do nothing;

create or replace function privado.disparar_avisos() returns void
language sql security definer set search_path = '' as $$
  select net.http_post(
    url := (select i.valor from privado.interno i where i.clave = 'url') || '/functions/v1/avisar',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron', (select i.valor from privado.interno i where i.clave = 'cron')),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000)
$$;
revoke all on function privado.disparar_avisos() from public, anon, authenticated;

-- 9 and 13 h in Argentina (the job runs in UTC). Nothing is told twice: the second run is for phones or due dates added in the morning.
select cron.schedule('gastos-avisos', '0 12,16 * * *', 'select privado.disparar_avisos()');

select 'Listo: los avisos programados quedaron activos.' as resultado;

-- Inscritos a los webinars. Solo escribe el servidor (función webinars); la sala puede leer la lista. anon queda sin acceso.
-- Darse de baja borra la fila completa: el id es también la clave del enlace de baja.
create table public.inscripciones (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email) and length(email) <= 254 and email like '%_@_%'),
  idioma text not null check (idioma in ('es','en')),
  consentimiento text not null default 'webinars-v1',
  creado_en timestamptz not null default now(),
  confirmado_en timestamptz default now(),
  -- Versión de la programación (config.webinar.version) ya avisada y recordada: si cambia, se escribe de nuevo.
  avisado timestamptz, recordado timestamptz
);
alter table public.inscripciones enable row level security;
create policy lectura_sala on public.inscripciones for select to authenticated using (public.es_miembro_sala());
revoke all on public.inscripciones from public, anon, authenticated;
grant select on public.inscripciones to authenticated;
grant select, insert, update, delete on public.inscripciones to service_role;

-- Devuelve el id solo si corresponde enviar la confirmación: a lo más una al día por correo, aunque repitan el formulario.
create function public.inscribir_webinar(p_email text, p_idioma text) returns uuid
language sql security invoker set search_path = '' as $$
  insert into public.inscripciones as i (email, idioma) values (p_email, p_idioma)
  on conflict (email) do update set confirmado_en = pg_catalog.now()
    where i.confirmado_en is null or i.confirmado_en < pg_catalog.now() - interval '1 day'
  returning id
$$;
-- Aparta destinatarios antes de enviar, para que dos procesos a la vez no escriban a la misma persona.
create function public.reclamar_webinar(p_tipo text, p_version timestamptz, p_limite integer)
returns table(id uuid, email text, idioma text)
language sql security invoker set search_path = '' as $$
  update public.inscripciones i set avisado = p_version,
    recordado = case when p_tipo = 'recordatorio' then p_version else i.recordado end
  where i.id in (
    select x.id from public.inscripciones x
    where (case when p_tipo = 'recordatorio' then x.recordado else x.avisado end) is distinct from p_version
    order by x.creado_en limit p_limite for update skip locked)
  returning i.id, i.email, i.idioma
$$;
revoke all on function public.inscribir_webinar(text,text), public.reclamar_webinar(text,timestamptz,integer) from public, anon, authenticated;
grant execute on function public.inscribir_webinar(text,text), public.reclamar_webinar(text,timestamptz,integer) to service_role;

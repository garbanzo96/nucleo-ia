-- Desde cuándo está tomado el bloqueo: una publicación cortada a medias solo se reconcilia cuando ya no puede seguir en curso.
alter table public.publicacion_lock add column if not exists tomado_en timestamptz;
create or replace function public.tomar_publicacion(p_id uuid, p_revision integer) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(9210441);
  if exists(select 1 from public.publicacion_lock where post_id is not null) then return false; end if;
  update public.posts set estado='publicando' where id=p_id and revision=p_revision and estado='aprobado';
  if not found then return false; end if;
  update public.publicacion_lock set post_id=p_id, tomado_en=pg_catalog.now() where id=true;
  return true;
end $$;

-- Corregir una nota publicada conserva su fecha original: la rotación y el orden del sitio dependen de ella.
create or replace function public.soltar_publicacion(p_id uuid, p_publicado boolean, p_url text default null) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(9210441);
  if not exists(select 1 from public.publicacion_lock where post_id=p_id) then return false; end if;
  if p_publicado then
    update public.posts set estado='publicado', publicado_en=coalesce(publicado_en,pg_catalog.now()), url_web=p_url where id=p_id and estado='publicando';
  else
    update public.posts set estado='aprobado' where id=p_id and estado='publicando';
  end if;
  if not found then return false; end if;
  update public.publicacion_lock set post_id=null where id=true;
  return true;
end $$;

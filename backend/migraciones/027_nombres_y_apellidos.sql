-- 027: nombres y apellidos en la cuenta (Etapa 8, T1; revisión del 50 %)
--
-- La revisión pidió que el registro pida los nombres y los apellidos en dos campos, para
-- obligar a escribir los dos, y que el perfil los edite también en dos campos, con al
-- menos 3 caracteres cada uno. Hasta ahora profiles tenía un solo `nombre`, que se
-- llenaba después del registro (o nunca: el 2 dic los 5 perfiles lo tenían vacío).
--
-- `nombres` y `apellidos` pasan a ser los datos; `nombre` queda como columna generada
-- (nombres + apellidos), de solo lectura. Así todo lo que hoy muestra el nombre completo
-- (miembros de la caja, panel del administrador, quién corrigió una fecha de ingreso)
-- sigue leyendo `nombre` sin cambios, y no hay dos datos que se puedan contradecir.
--
-- El registro manda los dos campos en los metadatos de signUp; handle_new_user los copia
-- al perfil. El backend los valida antes (utils/nombres.js); el trigger solo los limpia,
-- porque un error dentro de handle_new_user dejaría a Supabase con un mensaje genérico.

-- ─── Columnas ──────────────────────────────────────────────────────────────────────

alter table public.profiles add column if not exists nombres text not null default '';
alter table public.profiles add column if not exists apellidos text not null default '';

-- Un nombre ya escrito se conserva entero en `nombres`: no hay forma segura de saber
-- dónde empiezan los apellidos. La persona lo corrige en su perfil.
update public.profiles
   set nombres = regexp_replace(btrim(nombre), '[[:space:]]+', ' ', 'g')
 where btrim(coalesce(nombre, '')) <> '' and nombres = '';

revoke update (nombre) on public.profiles from authenticated;
alter table public.profiles drop column nombre;
alter table public.profiles
  add column nombre text generated always as (btrim(nombres || ' ' || apellidos)) stored;

grant update (nombres, apellidos) on public.profiles to authenticated;

-- ─── Regla común ───────────────────────────────────────────────────────────────────

-- Limpia espacios y revisa: obligatorio, solo letras (con tildes y ñ), espacios,
-- apóstrofo y guion ("María José", "O'Neil", "Ruiz-Tagle"), de 3 a 60 caracteres.
-- Devuelve el valor limpio. `p_que` es "nombres" o "apellidos", para el mensaje.
create or replace function private.validar_nombres(p_valor text, p_que text)
returns text language plpgsql immutable set search_path = '' as $$
declare
  v text := regexp_replace(btrim(coalesce(p_valor, '')), '[[:space:]]+', ' ', 'g');
begin
  if v = '' then
    raise exception 'Escribe tus %', p_que using errcode = 'DM400';
  end if;
  if v !~ '^[[:alpha:]][[:alpha:]'' -]*$' then
    raise exception 'Tus % llevan solo letras y espacios', p_que using errcode = 'DM400';
  end if;
  if length(v) < 3 then
    raise exception 'Tus % tienen al menos 3 caracteres', p_que using errcode = 'DM400';
  end if;
  if length(v) > 60 then
    raise exception 'Tus % tienen hasta 60 caracteres', p_que using errcode = 'DM400';
  end if;
  return v;
end;
$$;

-- ─── Perfil nuevo ──────────────────────────────────────────────────────────────────

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, nombres, apellidos, telefono)
  values (
    new.id,
    left(regexp_replace(btrim(coalesce(new.raw_user_meta_data->>'nombres', '')), '[[:space:]]+', ' ', 'g'), 60),
    left(regexp_replace(btrim(coalesce(new.raw_user_meta_data->>'apellidos', '')), '[[:space:]]+', ' ', 'g'), 60),
    ''
  )
  on conflict (id) do nothing;
  return new;
end;
$$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- ─── Edición del perfil ────────────────────────────────────────────────────────────

-- Se revisa lo que cambia, para no bloquear perfiles antiguos (igual que en la 005)
create or replace function private.validar_perfil() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user <> 'authenticated' then
    return new;
  end if;
  if new.nombres is distinct from old.nombres then
    new.nombres := private.validar_nombres(new.nombres, 'nombres');
  end if;
  if new.apellidos is distinct from old.apellidos then
    new.apellidos := private.validar_nombres(new.apellidos, 'apellidos');
  end if;
  if new.telefono is distinct from old.telefono then
    new.telefono := private.solo_digitos(new.telefono);
    if new.telefono !~ '^([0-9]{10})?$' then
      raise exception 'El teléfono tiene exactamente 10 dígitos' using errcode = 'DM400';
    end if;
  end if;
  return new;
end;
$$;

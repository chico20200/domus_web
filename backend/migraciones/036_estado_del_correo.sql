-- 036: en qué estado está la cuenta de un correo (11 dic, E9-T5, C-01 opción A)
--
-- Desde el 3 dic el registro y el login dicen si un correo tiene cuenta (030). El 11 dic se
-- decidió decirlo también en "¿Olvidaste tu contraseña?" y en el reenvío del enlace de
-- activación. Ese reenvío además necesita saber si la cuenta ya está confirmada, para
-- decirlo en lugar de "te enviamos otro enlace" (Supabase no envía nada en ese caso).
--
-- Devuelve 'sin_cuenta', 'pendiente' (sin confirmar el correo) o 'confirmada'. Como
-- existe_cuenta (030), que se conserva para el login: auth.users no se lee por la API, y
-- solo el backend la llama con la clave de servicio. Nadie con la clave pública ni con un
-- token de usuario puede usarla para probar correos.

create or replace function public.estado_correo(p_correo text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select case when u.email_confirmed_at is null then 'pendiente' else 'confirmada' end
       from auth.users u
      where lower(u.email) = lower(btrim(coalesce(p_correo, '')))
      order by u.email_confirmed_at is null, u.created_at
      limit 1),
    'sin_cuenta'
  );
$$;

revoke all on function public.estado_correo(text) from public, anon, authenticated;
grant execute on function public.estado_correo(text) to service_role;

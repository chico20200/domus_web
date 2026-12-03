-- 030: saber si un correo tiene cuenta, para el inicio de sesión (3 dic, pedido del usuario)
--
-- Supabase responde "invalid_credentials" igual para un correo sin cuenta y para una
-- contraseña equivocada. El usuario decidió que DOMUS diga cuál de los dos pasó y sugiera
-- crear la cuenta cuando no existe (como ya hace el registro con un correo repetido).
--
-- auth.users no se puede leer por la API, así que esta función responde solo sí o no.
-- Solo la llama el backend con la clave de servicio: nadie con la clave pública ni con un
-- token de usuario puede usarla para probar correos.

create or replace function public.existe_cuenta(p_correo text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from auth.users where lower(email) = lower(btrim(coalesce(p_correo, '')))
  );
$$;

revoke all on function public.existe_cuenta(text) from public, anon, authenticated;
grant execute on function public.existe_cuenta(text) to service_role;

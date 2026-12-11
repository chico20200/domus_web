-- 034: el nombre de la caja con la misma regla en las tres capas (11 dic, E9-T3, O-02)
--
-- Regla decidida (opción A): de 3 a 80 caracteres con letras (con tildes y ñ), números del
-- 0 al 9, espacios, punto, guion, apóstrofo y los signos º, ° y &, con al menos 3 letras o
-- números ("---" o "º°&" no pasan; "123" sí). Los espacios repetidos se juntan, los de los
-- extremos se quitan y las tildes se guardan en su forma compuesta (NFC), como hacen el
-- formulario (validarNombreCaja) y el backend (errorNombreCaja), con los mismos mensajes y
-- en el mismo orden.
--
-- - º cuenta como letra en la base ([[:alpha:]] con en_US.UTF-8) y en JavaScript (\p{L});
--   ° no. Por eso los dos van en la lista, y º se descuenta a mano al contar letras.
-- - Se usa 0-9 y no [[:digit:]] para no aceptar "²" ni "½".
-- - Como en la 005 y la 029, el nombre se revisa solo al crear la caja o al cambiarlo:
--   una caja con un nombre antiguo (hay una eliminada con 1 carácter) se edita sin tocarlo.
--
-- La descripción sigue igual que en la 029; solo se agrega la forma compuesta (NFC).
-- Una caja bloqueada o eliminada no se edita: el RLS de la 004 ya lo impide (la política de
-- update exige private.caja_operable) y pruebas/descripcion_caja.sql lo comprueba.

create or replace function private.validar_caja()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_nombre text;
begin
  if tg_op = 'INSERT' or new.nombre is distinct from old.nombre then
    v_nombre := regexp_replace(btrim(normalize(coalesce(new.nombre, ''), NFC)), '[[:space:]]+', ' ', 'g');
    new.nombre := v_nombre;
    if v_nombre = '' then
      raise exception 'Escribe el nombre de la caja' using errcode = 'DM400';
    end if;
    if length(v_nombre) < 3 or length(v_nombre) > 80 then
      raise exception 'El nombre tiene de 3 a 80 caracteres' using errcode = 'DM400';
    end if;
    if v_nombre !~ '^[[:alpha:]0-9 .''º°&-]+$' then
      raise exception 'El nombre lleva letras, números, espacios, punto, guion, apóstrofo, º, ° o &'
        using errcode = 'DM400';
    end if;
    if length(replace(regexp_replace(v_nombre, '[^[:alpha:]0-9]', '', 'g'), 'º', '')) < 3 then
      raise exception 'El nombre lleva al menos 3 letras o números' using errcode = 'DM400';
    end if;
  end if;

  if tg_op = 'INSERT' or new.descripcion is distinct from old.descripcion then
    new.descripcion := regexp_replace(btrim(normalize(coalesce(new.descripcion, ''), NFC)), '[[:space:]]+', ' ', 'g');
    if length(new.descripcion) < 20 then
      raise exception 'Cuenta en al menos 20 caracteres para quién es la caja y qué hace'
        using errcode = 'DM400';
    end if;
    if length(new.descripcion) > 300 then
      raise exception 'La descripción tiene hasta 300 caracteres' using errcode = 'DM400';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists validar_caja on public.cajas;
create trigger validar_caja
  before insert or update of nombre, descripcion on public.cajas
  for each row execute function private.validar_caja();

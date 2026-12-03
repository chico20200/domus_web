-- 029: la descripción de la caja dice algo (Etapa 8, T7; revisión del 50 %)
--
-- La revisión pidió que la descripción sea obligatoria con un mínimo de caracteres, en el
-- formulario y en la base. Hasta ahora solo el backend exigía que no estuviera vacía, y
-- una "d" pasaba. Desde aquí: de 20 a 300 caracteres, lo justo para decir para quién es la
-- caja y qué hace ("Caja del barrio Norte").
--
-- Va en un trigger y no solo en crear_caja: el coordinador puede editar la descripción
-- directo con su token (004). Como en la 005, se revisa solo al crear la caja o al cambiar
-- la descripción: las cajas que ya tenían una corta (2 de 4 el 2 dic) siguen igual hasta
-- que se edite.

create or replace function private.validar_caja()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.descripcion is distinct from old.descripcion then
    new.descripcion := regexp_replace(btrim(coalesce(new.descripcion, '')), '[[:space:]]+', ' ', 'g');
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
  before insert or update of descripcion on public.cajas
  for each row execute function private.validar_caja();

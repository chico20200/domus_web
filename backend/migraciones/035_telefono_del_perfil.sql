-- 035: el teléfono del perfil con la regla de la ficha (11 dic, E9-T4, C-07)
--
-- Decisión del 11 dic: los campos que son el mismo dato llevan la misma regla. Nombres y
-- apellidos ya la compartían (027 y 028) y el correo usa validarCorreo en todas partes; el
-- único dato con dos reglas era el teléfono: el perfil aceptaba cualquier número de 10
-- dígitos (027) y la ficha, un celular 09 de 10 o un fijo 02–07 de 9 (028).
--
-- Desde aquí el perfil usa private.telefono_valido (028), con el mismo mensaje de la
-- ficha. Como antes, se revisa solo si el teléfono cambia; vaciarlo sigue permitido. El
-- 11 dic ningún perfil tenía teléfono, así que ninguno queda fuera de la regla. El
-- formulario (validarTelefono) y el backend (errorTelefono) aplican la misma regla.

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
    if not private.telefono_valido(new.telefono) then
      raise exception 'Usa un celular de 10 dígitos (09…) o un fijo de 9 con el código de provincia'
        using errcode = 'DM400';
    end if;
  end if;
  return new;
end;
$$;

-- 028: las mismas reglas para nombre, cédula, teléfono y dirección (Etapa 8, T3)
--
-- La revisión del 50 % pidió los mismos controles al crear, editar y reactivar una ficha
-- que en la cuenta: nombres de al menos 3 caracteres y solo letras, cédula y teléfono
-- con dígitos y hasta 10, y una dirección que sea texto real (no un ".").
--
-- Como en la 005, se revisa solo lo que se inserta o cambia: las fichas antiguas que no
-- cumplen (el 2 dic: 1 nombre, 2 apellidos y una dirección ".") se siguen editando sin
-- tocar ese dato. La importación desde Excel inserta fichas, así que también las cumple.

-- ─── Nombre o apellido de una ficha ────────────────────────────────────────────────

-- La misma regla que private.validar_nombres (027), con el mensaje en tercera persona.
-- `p_que` es "nombres" o "apellidos", como se llaman los campos del formulario (las
-- columnas de la ficha siguen siendo nombre y apellido). Devuelve el valor limpio.
create or replace function private.validar_nombre_ficha(p_valor text, p_que text)
returns text language plpgsql immutable set search_path = '' as $$
declare
  v text := regexp_replace(btrim(coalesce(p_valor, '')), '[[:space:]]+', ' ', 'g');
begin
  if v = '' then
    raise exception 'Escribe los %', p_que using errcode = 'DM400';
  end if;
  if v !~ '^[[:alpha:]][[:alpha:]'' -]*$' then
    raise exception 'Los % llevan solo letras y espacios', p_que using errcode = 'DM400';
  end if;
  if length(v) < 3 then
    raise exception 'Los % tienen al menos 3 caracteres', p_que using errcode = 'DM400';
  end if;
  if length(v) > 60 then
    raise exception 'Los % tienen hasta 60 caracteres', p_que using errcode = 'DM400';
  end if;
  return v;
end;
$$;

-- ─── Teléfono ──────────────────────────────────────────────────────────────────────

-- Hasta 10 dígitos: celular (09 y 8 más) o fijo con el código de provincia (02…07 y 7
-- más). Sale la forma con +593, que no se puede escribir en un campo de solo dígitos.
-- El 2 dic ninguna ficha la usaba.
create or replace function private.telefono_valido(p text)
returns boolean language sql immutable set search_path = '' as $$
  select private.solo_digitos(p) ~ '^(|09[0-9]{8}|0[2-7][0-9]{7})$'
$$;

-- ─── Dirección ─────────────────────────────────────────────────────────────────────

-- Opcional (salvo al reactivar, 023); si se escribe, al menos 5 caracteres y 3 letras:
-- "Calle 1" o "Quito" sí, "." o "s/n" no.
create or replace function private.direccion_valida(p text)
returns boolean language sql immutable set search_path = '' as $$
  select btrim(coalesce(p, '')) = ''
      or (length(btrim(p)) >= 5 and length(regexp_replace(p, '[^[:alpha:]]', '', 'g')) >= 3)
$$;

-- ─── La ficha ──────────────────────────────────────────────────────────────────────

create or replace function private.validar_ficha()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.nombre is distinct from old.nombre then
    new.nombre := private.validar_nombre_ficha(new.nombre, 'nombres');
  end if;
  if tg_op = 'INSERT' or new.apellido is distinct from old.apellido then
    new.apellido := private.validar_nombre_ficha(new.apellido, 'apellidos');
  end if;
  if tg_op = 'INSERT' or new.cedula is distinct from old.cedula then
    new.cedula := private.solo_digitos(new.cedula);
    if not private.cedula_valida(new.cedula) then
      raise exception 'La cédula no es válida: revisa los dígitos' using errcode = 'DM400';
    end if;
  end if;
  if tg_op = 'INSERT' or new.telefono is distinct from old.telefono then
    new.telefono := private.solo_digitos(new.telefono);
    if not private.telefono_valido(new.telefono) then
      raise exception 'Usa un celular de 10 dígitos (09…) o un fijo de 9 con el código de provincia'
        using errcode = 'DM400';
    end if;
  end if;
  if tg_op = 'INSERT' or new.email is distinct from old.email then
    new.email := btrim(coalesce(new.email, ''));
    if not private.correo_valido(new.email) then
      raise exception 'Revisa el correo: falta la @ o el dominio' using errcode = 'DM400';
    end if;
  end if;
  if tg_op = 'INSERT' or new.direccion is distinct from old.direccion then
    new.direccion := regexp_replace(btrim(coalesce(new.direccion, '')), '[[:space:]]+', ' ', 'g');
    if not private.direccion_valida(new.direccion) then
      raise exception 'Escribe una dirección real: al menos 5 caracteres, con calle o sector'
        using errcode = 'DM400';
    end if;
    if length(new.direccion) > 160 then
      raise exception 'La dirección tiene hasta 160 caracteres' using errcode = 'DM400';
    end if;
  end if;
  return new;
end;
$$;

-- 038: foto de comprobante obligatoria en todo movimiento de dinero (Etapa 11)
--
-- La tutora pidió que no se registre dinero sin una foto que lo respalde. Hasta ahora
-- (011) la foto era opcional y se unía después del registro. Desde aquí se sube primero
-- (el backend la pone en el bucket comprobantes) y el registro viaja con su ruta: la
-- función que registra la valida con private.validar_comprobante y guarda todo junto.
-- Sin una foto válida no se registra nada.
--
-- Llevan foto: depósitos y retiros de ahorro, pago de cuota, abono, pago adelantado,
-- depósitos y retiros de los fondos, el desembolso al aprobar un crédito y la salida de un
-- socio cuando mueve dinero. No llevan: la importación desde Excel (no pasa por estas
-- funciones), el traspaso del sobrante del ciclo a un fondo y la salida sin dinero.
--
-- Las columnas siguen admitiendo null: los registros viejos y los importados no tienen
-- foto. La regla la imponen las funciones públicas de registro.

-- ─── 1. Columnas ──────────────────────────────────────────────────────────────────────
alter table public.movimientos_fondo add column if not exists comprobante text;
alter table public.creditos add column if not exists comprobante_desembolso text;
alter table public.liquidaciones add column if not exists comprobante text;

-- ─── 2. Validar la foto ───────────────────────────────────────────────────────────────
-- Si el fondo es de esa caja (para la carpeta de fondos del bucket)
create or replace function private.fondo_de_caja(p_fondo uuid, p_caja uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.fondos_caja where id = p_fondo and caja_id = p_caja)
$$;

grant execute on function private.fondo_de_caja(uuid, uuid) to authenticated;

-- p_carpeta: el uuid del socio como texto, o 'fondos/' || fondo.
-- Comprueba que la ruta esté en {caja}/{carpeta}/, que el archivo exista y que ningún otro
-- registro la use. No devuelve nada: si algo falla, lanza el error y no se registra.
-- Dos registros a la vez con la misma ruta: el candado por ruta (hasta el fin de la
-- transacción) hace esperar al segundo, y como la función es volatile, su consulta de
-- "ya usada" se hace después de esperar y ve lo que guardó el primero (revisión final).
create or replace function private.validar_comprobante(p_caja uuid, p_carpeta text, p_ruta text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_ruta is null or btrim(p_ruta) = '' then
    raise exception 'Falta la foto del comprobante' using errcode = 'DM400';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_ruta, 0));
  if p_caja is null or p_carpeta is null
     or left(p_ruta, length(p_caja::text || '/' || p_carpeta || '/')) <> p_caja::text || '/' || p_carpeta || '/'
     or position('/' in substr(p_ruta, length(p_caja::text || '/' || p_carpeta || '/') + 1)) > 0 then
    raise exception 'La foto no corresponde a este registro' using errcode = 'DM400';
  end if;
  if not exists (select 1 from storage.objects where bucket_id = 'comprobantes' and name = p_ruta) then
    raise exception 'La foto no se encuentra' using errcode = 'DM400';
  end if;
  if exists (select 1 from public.transacciones where comprobante = p_ruta)
     or exists (select 1 from public.pagos_credito where comprobante = p_ruta)
     or exists (select 1 from public.movimientos_fondo where comprobante = p_ruta)
     or exists (select 1 from public.creditos where comprobante_desembolso = p_ruta)
     or exists (select 1 from public.liquidaciones where comprobante = p_ruta) then
    raise exception 'Esta foto ya está en otro registro' using errcode = 'DM400';
  end if;
end;
$$;

revoke execute on function private.validar_comprobante(uuid, text, text) from public, anon, authenticated;

-- ─── 3. Carpeta de los fondos en el bucket ────────────────────────────────────────────
-- Igual que en 010, más {caja}/fondos/{fondo}/…: los fondos no tienen socio. "Ver" no
-- cambia: el tesorero entra por la primera carpeta y el socio no ve los fondos.
drop policy if exists "comprobantes: subir" on storage.objects;
create policy "comprobantes: subir" on storage.objects for insert to authenticated with check (
  bucket_id = 'comprobantes'
  and private.tiene_rol(private.carpeta_uuid(name, 1), 'tesorero')
  and private.caja_operable(private.carpeta_uuid(name, 1))
  and (
    private.socio_de_caja(private.carpeta_uuid(name, 2), private.carpeta_uuid(name, 1))
    or (
      split_part(name, '/', 2) = 'fondos'
      and private.fondo_de_caja(private.carpeta_uuid(name, 3), private.carpeta_uuid(name, 1))
    )
  )
);

-- ─── 4. Las funciones de registro exigen la foto ──────────────────────────────────────
-- Cada función de siempre pasa tal cual a private.<nombre>_interno (renombrada, sin copiar
-- su cuerpo) y ya no la llama nadie desde afuera. La pública nueva comprueba el rol, valida
-- la foto, llama a la interna y escribe la ruta en el registro que esta creó. Las llamadas
-- internas que no llevan foto (la salida, el sobrante del ciclo) usan la interna.

-- 4.1 Depósito y retiro de ahorro
alter function public.registrar_movimiento(uuid, uuid, public.tipo_transaccion, numeric, text)
  rename to registrar_movimiento_interno;
alter function public.registrar_movimiento_interno(uuid, uuid, public.tipo_transaccion, numeric, text)
  set schema private;
revoke execute on function private.registrar_movimiento_interno(uuid, uuid, public.tipo_transaccion, numeric, text)
  from public, anon, authenticated;

create function public.registrar_movimiento(
  p_caja uuid, p_cuenta uuid, p_tipo public.tipo_transaccion, p_monto numeric,
  p_comprobante text, p_descripcion text default ''
) returns json language plpgsql security definer set search_path = '' as $$
declare
  v_socio uuid;
  v_res jsonb;
begin
  if not private.tiene_rol(p_caja, 'tesorero') then
    raise exception 'Cuenta no encontrada' using errcode = 'DM404';
  end if;
  select socio_id into v_socio from public.cuentas_ahorro where id = p_cuenta and caja_id = p_caja;
  if v_socio is null then
    raise exception 'Cuenta no encontrada' using errcode = 'DM404';
  end if;
  perform private.validar_comprobante(p_caja, v_socio::text, p_comprobante);

  v_res := private.registrar_movimiento_interno(p_caja, p_cuenta, p_tipo, p_monto, p_descripcion)::jsonb;
  update public.transacciones set comprobante = p_comprobante
  where id = (v_res->'transaccion'->>'id')::uuid;
  return jsonb_set(v_res, '{transaccion,comprobante}', to_jsonb(p_comprobante))::json;
end;
$$;

revoke execute on function public.registrar_movimiento(uuid, uuid, public.tipo_transaccion, numeric, text, text) from public, anon;
grant execute on function public.registrar_movimiento(uuid, uuid, public.tipo_transaccion, numeric, text, text) to authenticated;

-- 4.2 Pago de cuota y abono
alter function public.registrar_pago_credito(uuid, uuid, numeric, int, numeric, numeric, text, text, numeric, date)
  rename to registrar_pago_credito_interno;
alter function public.registrar_pago_credito_interno(uuid, uuid, numeric, int, numeric, numeric, text, text, numeric, date)
  set schema private;
revoke execute on function private.registrar_pago_credito_interno(uuid, uuid, numeric, int, numeric, numeric, text, text, numeric, date)
  from public, anon, authenticated;

create function public.registrar_pago_credito(
  p_caja uuid,
  p_credito uuid,
  p_saldo_esperado numeric,
  p_numero_cuota int,
  p_capital numeric,
  p_interes numeric,
  p_tipo text,                       -- 'cuota' | 'prepago' | 'abono'
  p_comprobante text,
  p_motivo text default null,
  p_interes_condonado numeric default 0,
  p_fecha date default null
) returns json language plpgsql security definer set search_path = '' as $$
declare
  v_socio uuid;
  v_res jsonb;
begin
  if not private.tiene_rol(p_caja, 'tesorero') then
    raise exception 'Crédito no encontrado' using errcode = 'DM404';
  end if;
  select socio_id into v_socio from public.creditos where id = p_credito and caja_id = p_caja;
  if v_socio is null then
    raise exception 'Crédito no encontrado' using errcode = 'DM404';
  end if;
  perform private.validar_comprobante(p_caja, v_socio::text, p_comprobante);

  v_res := private.registrar_pago_credito_interno(p_caja, p_credito, p_saldo_esperado, p_numero_cuota,
    p_capital, p_interes, p_tipo, p_motivo, p_interes_condonado, p_fecha)::jsonb;
  update public.pagos_credito set comprobante = p_comprobante where id = (v_res->'pago'->>'id')::uuid;
  return jsonb_set(v_res, '{pago,comprobante}', to_jsonb(p_comprobante))::json;
end;
$$;

revoke execute on function public.registrar_pago_credito(uuid, uuid, numeric, int, numeric, numeric, text, text, text, numeric, date) from public, anon;
grant execute on function public.registrar_pago_credito(uuid, uuid, numeric, int, numeric, numeric, text, text, text, numeric, date) to authenticated;

-- 4.3 Pago adelantado: la versión de 013 pasa a interna y llama a la interna del pago (no
-- se renombra sin más porque su cuerpo llamaba a la pública). Una sola foto para todo el
-- adelanto, en cada pago que lo forma.
drop function public.registrar_pago_adelantado(uuid, uuid, numeric, jsonb, date);
create function private.registrar_pago_adelantado_interno(
  p_caja uuid,
  p_credito uuid,
  p_saldo_esperado numeric,
  p_partes jsonb,
  p_fecha date default null
) returns json language plpgsql security definer set search_path = '' as $$
declare
  v_credito public.creditos;
  v_hoy date := (now() at time zone 'America/Guayaquil')::date;
  v_parte jsonb;
  v_cuota int;
  v_capital numeric;
  v_condonado numeric;
  v_vence date;
  v_vistas int[] := '{}';
  v_saldo numeric := p_saldo_esperado;
  v_registro json;
  v_pagos json[] := '{}';
  v_total_capital numeric := 0;
  v_total_condonado numeric := 0;
begin
  if not private.tiene_rol(p_caja, 'tesorero') then
    raise exception 'Crédito no encontrado' using errcode = 'DM404';
  end if;
  if p_partes is null or jsonb_typeof(p_partes) <> 'array' or jsonb_array_length(p_partes) = 0 then
    raise exception 'El pago adelantado no tiene cuotas' using errcode = 'DM400';
  end if;

  select * into v_credito from public.creditos
  where id = p_credito and caja_id = p_caja for update;
  if not found then
    raise exception 'Crédito no encontrado' using errcode = 'DM404';
  end if;
  if v_credito.estado <> 'activo' or v_credito.fecha_desembolso is null then
    raise exception 'Solo se puede hacer un pago adelantado en un crédito activo' using errcode = 'DM400';
  end if;

  for v_parte in select * from jsonb_array_elements(p_partes) loop
    v_cuota := (v_parte->>'numero_cuota')::int;
    v_capital := coalesce((v_parte->>'capital')::numeric, 0);
    v_condonado := coalesce((v_parte->>'interes_condonado')::numeric, 0);

    if v_cuota is null or v_cuota = any(v_vistas) then
      raise exception 'Número de cuota inválido' using errcode = 'DM400';
    end if;
    v_vistas := v_vistas || v_cuota;

    -- Vence el último día del mes, n meses después del desembolso (amortizacion.js)
    v_vence := (date_trunc('month', v_credito.fecha_desembolso)
                + make_interval(months => v_cuota + 1) - interval '1 day')::date;
    if date_trunc('month', v_vence) <= date_trunc('month', v_hoy) then
      raise exception 'Solo se adelantan cuotas que vencen después de este mes' using errcode = 'DM400';
    end if;

    -- registrar_pago_credito_interno revisa el rol, la caja, los montos, la cuota y el saldo
    v_registro := private.registrar_pago_credito_interno(
      p_caja, p_credito, v_saldo, v_cuota, v_capital, 0,
      case when v_condonado > 0 then 'prepago' else 'cuota' end,
      null, v_condonado, p_fecha);

    v_saldo := (v_registro->>'saldo_pendiente')::numeric;
    v_pagos := v_pagos || (v_registro->'pago');
    v_total_capital := v_total_capital + v_capital;
    v_total_condonado := v_total_condonado + v_condonado;
  end loop;

  return json_build_object(
    'pagos', to_json(v_pagos),
    'capital_pagado', v_total_capital,
    'interes_condonado', v_total_condonado,
    'saldo_pendiente', v_saldo,
    'credito_pagado', v_saldo <= 0.001
  );
end;
$$;

revoke execute on function private.registrar_pago_adelantado_interno(uuid, uuid, numeric, jsonb, date)
  from public, anon, authenticated;

create function public.registrar_pago_adelantado(
  p_caja uuid,
  p_credito uuid,
  p_saldo_esperado numeric,
  p_partes jsonb,
  p_comprobante text,
  p_fecha date default null
) returns json language plpgsql security definer set search_path = '' as $$
declare
  v_socio uuid;
  v_res json;
begin
  if not private.tiene_rol(p_caja, 'tesorero') then
    raise exception 'Crédito no encontrado' using errcode = 'DM404';
  end if;
  select socio_id into v_socio from public.creditos where id = p_credito and caja_id = p_caja;
  if v_socio is null then
    raise exception 'Crédito no encontrado' using errcode = 'DM404';
  end if;
  perform private.validar_comprobante(p_caja, v_socio::text, p_comprobante);

  v_res := private.registrar_pago_adelantado_interno(p_caja, p_credito, p_saldo_esperado, p_partes, p_fecha);
  update public.pagos_credito set comprobante = p_comprobante
  where id in (select (p->>'id')::uuid from json_array_elements(v_res->'pagos') p);
  return v_res;
end;
$$;

revoke execute on function public.registrar_pago_adelantado(uuid, uuid, numeric, jsonb, text, date) from public, anon;
grant execute on function public.registrar_pago_adelantado(uuid, uuid, numeric, jsonb, text, date) to authenticated;

-- 4.4 Depósito y retiro de un fondo
alter function public.registrar_movimiento_fondo(uuid, uuid, text, numeric, text)
  rename to registrar_movimiento_fondo_interno;
alter function public.registrar_movimiento_fondo_interno(uuid, uuid, text, numeric, text)
  set schema private;
revoke execute on function private.registrar_movimiento_fondo_interno(uuid, uuid, text, numeric, text)
  from public, anon, authenticated;

create function public.registrar_movimiento_fondo(
  p_caja uuid, p_fondo uuid, p_tipo text, p_monto numeric, p_descripcion text, p_comprobante text
) returns json language plpgsql security definer set search_path = '' as $$
declare
  v_res jsonb;
begin
  if not private.tiene_rol(p_caja, 'tesorero') or not private.fondo_de_caja(p_fondo, p_caja) then
    raise exception 'Fondo no encontrado' using errcode = 'DM404';
  end if;
  perform private.validar_comprobante(p_caja, 'fondos/' || p_fondo::text, p_comprobante);

  v_res := private.registrar_movimiento_fondo_interno(p_caja, p_fondo, p_tipo, p_monto, p_descripcion)::jsonb;
  update public.movimientos_fondo set comprobante = p_comprobante
  where id = (v_res->'movimiento'->>'id')::uuid;
  return jsonb_set(v_res, '{movimiento,comprobante}', to_jsonb(p_comprobante))::json;
end;
$$;

revoke execute on function public.registrar_movimiento_fondo(uuid, uuid, text, numeric, text, text) from public, anon;
grant execute on function public.registrar_movimiento_fondo(uuid, uuid, text, numeric, text, text) to authenticated;

-- 4.5 El sobrante del ciclo pasa a un fondo sin foto: es un traspaso interno. Misma
-- función de 017; solo cambia a quién llama.
create or replace function public.pasar_sobrante_a_fondo(
  p_caja uuid, p_inicio date, p_fin date, p_monto numeric, p_fondo uuid)
returns json
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_hoy date := (now() at time zone 'America/Guayaquil')::date;
  v_previo public.sobrantes_ciclo;
  v_socios int;
  v_mov json;
  v_fila public.sobrantes_ciclo;
begin
  if not private.tiene_rol(p_caja, 'tesorero') then
    raise exception 'Caja no encontrada' using errcode = 'DM404';
  end if;
  if p_inicio is null or p_fin is null or p_fin < p_inicio then
    raise exception 'Ciclo inválido' using errcode = 'DM400';
  end if;
  if p_fin >= v_hoy or p_inicio >= private.inicio_ciclo_vigente(p_caja, v_hoy) then
    raise exception 'El sobrante se pasa cuando el ciclo ya cerró' using errcode = 'DM400';
  end if;
  if p_monto is null or p_monto <= 0 or round(p_monto, 2) <> p_monto then
    raise exception 'No hay centavos que pasar' using errcode = 'DM400';
  end if;
  -- Cada socio deja menos de un centavo: el sobrante no puede ser mayor
  select count(*) into v_socios from public.socios where caja_id = p_caja;
  if p_monto > greatest(v_socios, 1) * 0.01 then
    raise exception 'El sobrante no puede ser mayor que un centavo por socio' using errcode = 'DM400';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('sobrante:' || p_caja::text || p_inicio::text, 0));
  select * into v_previo from public.sobrantes_ciclo where caja_id = p_caja and inicio = p_inicio;
  if found then
    raise exception 'El sobrante de este ciclo ya se pasó a Fondos' using errcode = 'DM409';
  end if;

  -- El depósito lo hace la función interna, sin foto: revisa el fondo, la caja y el rol
  v_mov := private.registrar_movimiento_fondo_interno(p_caja, p_fondo, 'deposito', p_monto,
    'Centavos que sobraron del reparto de intereses del ciclo '
      || to_char(p_inicio, 'DD/MM/YYYY') || ' – ' || to_char(p_fin, 'DD/MM/YYYY'));

  insert into public.sobrantes_ciclo (caja_id, inicio, fin, monto, fondo_id, movimiento_id, registrado_por)
  values (p_caja, p_inicio, p_fin, p_monto, p_fondo, (v_mov->'movimiento'->>'id')::uuid, auth.uid())
  returning * into v_fila;

  return row_to_json(v_fila);
end;
$$;

-- ─── 5. Desembolso: aprobar un crédito pasa por una función ───────────────────────────
-- Hasta ahora la ruta aprobaba con un update directo (las columnas estado y fechas se
-- pueden actualizar con el token, 005). Desde aquí lo hace aprobar_credito, que exige la
-- foto del desembolso, y un trigger impide pasar de pendiente a activo por otro camino.
create or replace function public.aprobar_credito(
  p_caja uuid, p_credito uuid, p_fecha date, p_comprobante text
) returns json language plpgsql security definer set search_path = '' as $$
declare
  v_credito public.creditos;
  v_fecha date := coalesce(p_fecha, (now() at time zone 'America/Guayaquil')::date);
begin
  if not private.tiene_rol(p_caja, 'tesorero') then
    raise exception 'Crédito no encontrado' using errcode = 'DM404';
  end if;
  if not private.caja_operable(p_caja) then
    raise exception 'La caja no admite registros nuevos' using errcode = 'DM409';
  end if;
  select * into v_credito from public.creditos where id = p_credito and caja_id = p_caja for update;
  if not found then
    raise exception 'Crédito no encontrado' using errcode = 'DM404';
  end if;
  if v_credito.estado <> 'pendiente' then
    raise exception 'Sólo se pueden aprobar solicitudes pendientes' using errcode = 'DM400';
  end if;
  perform private.validar_comprobante(p_caja, v_credito.socio_id::text, p_comprobante);

  update public.creditos set
    estado = 'activo',
    fecha_desembolso = v_fecha,
    fecha_vencimiento = (v_fecha + make_interval(months => v_credito.plazo_meses))::date,
    aprobado_por = auth.uid(),
    comprobante_desembolso = p_comprobante,
    updated_at = now()
  where id = p_credito
  returning * into v_credito;

  return row_to_json(v_credito);
end;
$$;

revoke execute on function public.aprobar_credito(uuid, uuid, date, text) from public, anon;
grant execute on function public.aprobar_credito(uuid, uuid, date, text) to authenticated;

-- Con el token, nadie pasa un crédito de pendiente a activo: eso es aprobar y lleva foto.
-- Dentro de aprobar_credito (security definer) el usuario actual es el dueño, no
-- authenticated, así que la función sí puede.
create or replace function private.aprobar_solo_con_foto()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.estado = 'pendiente' and new.estado = 'activo' and current_user in ('authenticated', 'anon') then
    raise exception 'Para aprobar un crédito hace falta la foto del desembolso' using errcode = 'DM400';
  end if;
  return new;
end;
$$;

drop trigger if exists aprobar_solo_con_foto on public.creditos;
create trigger aprobar_solo_con_foto before update of estado on public.creditos
  for each row execute function private.aprobar_solo_con_foto();

-- ─── 6. Salida con la foto de la liquidación firmada ──────────────────────────────────
-- La misma función de 025, con tres cambios: valida p_plan->>'comprobante' cuando la
-- salida mueve dinero (ahorros, interés del ciclo o créditos en curso), lo guarda en la
-- liquidación, los retiros y los pagos que crea, y llama a la interna del pago.
create or replace function public.registrar_salida(p_caja uuid, p_socio uuid, p_plan jsonb)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_hoy date := (now() at time zone 'America/Guayaquil')::date;
  v_socio public.socios;
  v_cta record;
  v_cr public.creditos;
  v_item jsonb;
  v_parte jsonb;
  v_reg json;
  v_saldo numeric(12,2);
  v_capital_plan numeric(12,2);
  v_capital_falta numeric(12,2);
  v_ahorros numeric(12,2) := 0;
  v_deuda numeric(12,2) := 0;
  v_condonado numeric(12,2) := 0;
  v_interes numeric(12,2);
  v_por_pagar numeric(12,2);
  v_retiro numeric(12,2);
  v_vistas uuid[] := '{}';
  v_liq public.liquidaciones;
  v_acceso boolean := false;
  v_propia boolean;
  v_comprobante text := nullif(btrim(p_plan->>'comprobante'), '');
begin
  -- Quién y dónde
  if not private.tiene_rol(p_caja, 'coordinador') then
    raise exception 'Socio no encontrado' using errcode = 'DM404';
  end if;
  if not private.caja_operable(p_caja) then
    raise exception 'La caja no admite registros nuevos' using errcode = 'DM409';
  end if;
  select * into v_socio from public.socios where id = p_socio and caja_id = p_caja for update;
  if not found then
    raise exception 'Socio no encontrado' using errcode = 'DM404';
  end if;
  if not v_socio.activo then
    raise exception 'La ficha ya está inactiva: ya salió de la caja' using errcode = 'DM409';
  end if;
  -- Nadie registra su propia salida (022), salvo el último socio activo de la caja (025):
  -- así un coordinador que también ahorra puede cerrar su caja
  v_propia := v_socio.user_id is not null and v_socio.user_id = auth.uid();
  if v_propia and exists (select 1 from public.socios
                           where caja_id = p_caja and activo and id <> p_socio) then
    raise exception 'No puedes registrar tu propia salida mientras haya otros socios activos: la registra otro coordinador'
      using errcode = 'DM409';
  end if;
  if coalesce((p_plan->>'ahorros_entregados')::boolean, false) is not true
     or coalesce((p_plan->>'interes_entregado')::boolean, false) is not true then
    raise exception 'Antes de registrar la salida, confirma que se le entregaron sus ahorros y el interés del ciclo'
      using errcode = 'DM400';
  end if;

  v_interes := coalesce((p_plan->'interes'->>'monto')::numeric, 0);
  if v_interes < 0 or round(v_interes, 2) <> v_interes then
    raise exception 'El interés del ciclo no es válido' using errcode = 'DM400';
  end if;

  -- Las cuentas: las mismas, con los mismos saldos que en la vista previa
  for v_cta in
    select * from public.cuentas_ahorro where socio_id = p_socio and caja_id = p_caja for update
  loop
    v_item := null;
    select x into v_item from jsonb_array_elements(coalesce(p_plan->'cuentas', '[]')) x
     where (x->>'id')::uuid = v_cta.id;
    if v_item is null and v_cta.saldo > 0 then
      raise exception 'Sus cuentas cambiaron mientras se preparaba la liquidación. Vuelve a calcularla.'
        using errcode = 'DM409';
    end if;
    if v_item is not null and (v_item->>'saldo')::numeric <> v_cta.saldo then
      raise exception 'El saldo de la cuenta % cambió mientras se preparaba la liquidación. Vuelve a calcularla.',
        v_cta.numero_cuenta using errcode = 'DM409';
    end if;
    if v_cta.saldo > 0 and v_cta.estado <> 'activa' then
      raise exception 'La cuenta % está %: reábrela antes de liquidarla', v_cta.numero_cuenta, v_cta.estado
        using errcode = 'DM409';
    end if;
    v_ahorros := v_ahorros + v_cta.saldo;
  end loop;

  -- La foto de la liquidación firmada (038): obligatoria si la salida mueve dinero, con las
  -- cifras de la base y no las del plan. Si no mueve dinero y viene una, también se revisa
  if v_ahorros > 0 or v_interes > 0
     or exists (select 1 from public.creditos c where c.socio_id = p_socio and c.caja_id = p_caja
                 and c.estado in ('activo', 'vencido'))
     or v_comprobante is not null then
    perform private.validar_comprobante(p_caja, p_socio::text, v_comprobante);
  end if;

  -- 1. Los créditos en curso: todos en el plan y saldados
  if exists (select 1 from public.creditos c
              where c.socio_id = p_socio and c.caja_id = p_caja and c.estado in ('activo', 'vencido')
                and not exists (select 1 from jsonb_array_elements(coalesce(p_plan->'creditos', '[]')) x
                                 where (x->>'id')::uuid = c.id)) then
    raise exception 'Sus créditos cambiaron mientras se preparaba la liquidación. Vuelve a calcularla.'
      using errcode = 'DM409';
  end if;

  for v_item in select * from jsonb_array_elements(coalesce(p_plan->'creditos', '[]')) loop
    select * into v_cr from public.creditos
     where id = (v_item->>'id')::uuid and caja_id = p_caja and socio_id = p_socio for update;
    if not found or v_cr.estado not in ('activo', 'vencido') or v_cr.id = any(v_vistas) then
      raise exception 'Sus créditos cambiaron mientras se preparaba la liquidación. Vuelve a calcularla.'
        using errcode = 'DM409';
    end if;
    v_vistas := v_vistas || v_cr.id;

    -- Todo el capital que falta, ni un centavo condonado
    select coalesce(sum((x->>'capital')::numeric), 0) into v_capital_plan
      from jsonb_array_elements(coalesce(v_item->'partes', '[]')) x;
    select v_cr.monto_solicitado - coalesce(sum(p.monto_capital), 0) into v_capital_falta
      from public.pagos_credito p where p.credito_id = v_cr.id;
    if abs(v_capital_plan - v_capital_falta) > 0.01 then
      raise exception 'La liquidación del crédito N.º % no cubre todo su capital pendiente ($%)',
        v_cr.numero, to_char(v_capital_falta, 'FM999999990.00') using errcode = 'DM409';
    end if;

    v_saldo := (v_item->>'saldo_pendiente')::numeric;
    for v_parte in select * from jsonb_array_elements(coalesce(v_item->'partes', '[]')) loop
      -- registrar_pago_credito_interno revisa el rol, los montos, la cuota y el saldo esperado
      v_reg := private.registrar_pago_credito_interno(
        p_caja, v_cr.id, v_saldo,
        (v_parte->>'numero_cuota')::int,
        coalesce((v_parte->>'capital')::numeric, 0),
        coalesce((v_parte->>'interes')::numeric, 0),
        case when coalesce((v_parte->>'interes_condonado')::numeric, 0) > 0 then 'prepago' else 'cuota' end,
        null,
        coalesce((v_parte->>'interes_condonado')::numeric, 0),
        v_hoy);
      update public.pagos_credito set comprobante = v_comprobante where id = (v_reg->'pago'->>'id')::uuid;
      v_saldo := (v_reg->>'saldo_pendiente')::numeric;
      v_deuda := v_deuda + coalesce((v_parte->>'capital')::numeric, 0)
                         + coalesce((v_parte->>'interes')::numeric, 0);
      v_condonado := v_condonado + coalesce((v_parte->>'interes_condonado')::numeric, 0);
    end loop;
    if v_saldo > 0.001 then
      raise exception 'El crédito N.º % no queda saldado con la liquidación (faltan $%)',
        v_cr.numero, to_char(v_saldo, 'FM999999990.00') using errcode = 'DM409';
    end if;
  end loop;

  if v_ahorros < v_deuda then
    raise exception 'Sus ahorros ($%) no cubren su deuda ($%)',
      to_char(v_ahorros, 'FM999999990.00'), to_char(v_deuda, 'FM999999990.00') using errcode = 'DM409';
  end if;

  -- 2. Las solicitudes sin aprobar: las del plan y ninguna otra
  if (select count(*) from public.creditos
       where socio_id = p_socio and caja_id = p_caja and estado = 'pendiente')
     <> jsonb_array_length(coalesce(p_plan->'solicitudes', '[]')) then
    raise exception 'Sus solicitudes de crédito cambiaron mientras se preparaba la liquidación. Vuelve a calcularla.'
      using errcode = 'DM409';
  end if;
  delete from public.creditos
   where socio_id = p_socio and caja_id = p_caja and estado = 'pendiente'
     and id in (select (x #>> '{}')::uuid from jsonb_array_elements(coalesce(p_plan->'solicitudes', '[]')) x);

  -- 3. Retiros: primero lo que pagó los créditos, después lo que se le entrega
  v_por_pagar := v_deuda;
  for v_cta in
    select * from public.cuentas_ahorro
     where socio_id = p_socio and caja_id = p_caja and saldo > 0 order by numero_cuenta
  loop
    v_saldo := v_cta.saldo;
    if v_por_pagar > 0 then
      v_retiro := least(v_por_pagar, v_saldo);
      insert into public.transacciones
        (caja_id, cuenta_id, tipo, monto, saldo_anterior, saldo_posterior, descripcion, registrado_por, fecha, comprobante)
      values (p_caja, v_cta.id, 'retiro', v_retiro, v_saldo, v_saldo - v_retiro,
              'Liquidación de salida: pago de sus créditos', auth.uid(), v_hoy, v_comprobante);
      v_saldo := v_saldo - v_retiro;
      v_por_pagar := v_por_pagar - v_retiro;
    end if;
    if v_saldo > 0 then
      insert into public.transacciones
        (caja_id, cuenta_id, tipo, monto, saldo_anterior, saldo_posterior, descripcion, registrado_por, fecha, comprobante)
      values (p_caja, v_cta.id, 'retiro', v_saldo, v_saldo, 0,
              'Liquidación de salida: entrega de sus ahorros', auth.uid(), v_hoy, v_comprobante);
    end if;
    update public.cuentas_ahorro set saldo = 0, updated_at = now() where id = v_cta.id;
  end loop;
  update public.cuentas_ahorro
     set estado = 'cerrada', fecha_cierre = v_hoy, updated_at = now()
   where socio_id = p_socio and caja_id = p_caja and estado <> 'cerrada';

  -- 4. La ficha: fecha de salida (018) y fin de su periodo (020)
  update public.socios set activo = false, updated_at = now() where id = p_socio;

  -- 4b. Pierde el acceso a la caja (022), como al quitarlo en Miembros. Si vuelve, entra
  -- de nuevo con un código de invitación
  -- Quien registra su propia salida (el último socio) conserva el acceso: lo necesita para
  -- eliminar la caja (025)
  if v_socio.user_id is not null and not v_propia then
    update public.miembros_caja set activo = false
     where caja_id = p_caja and user_id = v_socio.user_id and activo;
    v_acceso := found;
  end if;

  -- 5. La liquidación
  insert into public.liquidaciones
    (caja_id, socio_id, fecha, ahorros, interes, ciclo_numero, ciclo_inicio, ciclo_fin, tipo_reparto,
     deuda, interes_condonado, neto, detalle, ahorros_entregados, interes_entregado, registrado_por, comprobante)
  values
    (p_caja, p_socio, v_hoy, v_ahorros, v_interes,
     (p_plan->'interes'->>'ciclo_numero')::int,
     (p_plan->'interes'->>'ciclo_inicio')::date,
     (p_plan->'interes'->>'ciclo_fin')::date,
     p_plan->'interes'->>'tipo',
     v_deuda, v_condonado, v_ahorros + v_interes - v_deuda,
     coalesce(p_plan->'detalle', '{}'::jsonb) || jsonb_build_object('acceso_retirado', v_acceso),
     true, true, auth.uid(), v_comprobante)
  returning * into v_liq;

  return row_to_json(v_liq);
end;
$$;

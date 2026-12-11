-- 033: rechazar una solicitud de crédito con fecha y motivo (11 dic, E9-T2, C-08)
--
-- Decisión del usuario (11 dic): una solicitud pendiente se puede rechazar, con la fecha y
-- el motivo guardados, y el socio los ve. Hasta ahora solo se podía aprobar o, con la
-- salida del socio, borrar.
--
-- - creditos.rechazado_en, rechazado_por y motivo_rechazo. Nadie las escribe a mano: el
--   rol authenticated no tiene permiso sobre esas columnas, solo la función de abajo.
-- - private.validar_credito admite pendiente → rechazado solo con un motivo de 10 a 300
--   caracteres (sin contar los espacios de los extremos) y con la fecha y quién. Esta parte
--   se revisa para todos, también dentro de las funciones con permisos propios.
--   "rechazado" es final: no pasa a ningún otro estado. Tampoco recibe pagos, porque las
--   funciones de pago solo aceptan créditos activos o vencidos.
-- - public.rechazar_solicitud_credito: el tesorero (o el coordinador) rechaza una
--   solicitud pendiente de su caja, con la caja operable. Todo o nada.
-- - La rechazada conserva su número y no impide eliminar la caja: requisitos_eliminar_caja
--   (024) solo cuenta los créditos pendientes, activos o vencidos.

alter table public.creditos
  add column if not exists rechazado_en date,
  add column if not exists rechazado_por uuid,
  add column if not exists motivo_rechazo text;

create or replace function private.validar_credito() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_motivo text;
begin
  if tg_op = 'INSERT' then
    if new.monto_solicitado is null or new.monto_solicitado <= 0
       or round(new.monto_solicitado, 2) <> new.monto_solicitado then
      raise exception 'El monto debe ser mayor a 0, con hasta dos decimales' using errcode = 'DM400';
    end if;
    if new.tasa_interes is null or new.tasa_interes <= 0 or new.tasa_interes > 100
       or round(new.tasa_interes, 2) <> new.tasa_interes then
      raise exception 'La tasa anual va de 0,01 %% a 100 %%, con hasta dos decimales' using errcode = 'DM400';
    end if;
    if new.plazo_meses is null or new.plazo_meses < 1 or new.plazo_meses > 120 then
      raise exception 'El plazo va de 1 a 120 meses' using errcode = 'DM400';
    end if;
    if new.estado = 'rechazado' then
      raise exception 'Una solicitud se rechaza después de registrarla' using errcode = 'DM400';
    end if;
    if current_user = 'authenticated' then
      new.monto_total := round(new.monto_solicitado * (1 + new.tasa_interes / 100 * new.plazo_meses / 12.0), 2);
      new.cuota_mensual := round(new.monto_total / new.plazo_meses, 2);
      new.saldo_pendiente := new.monto_total;
      new.estado := 'pendiente';
      new.interes_condonado := 0;
      new.fecha_desembolso := null;
      new.fecha_vencimiento := null;
      new.aprobado_por := null;
    end if;
    new.rechazado_en := null;
    new.rechazado_por := null;
    new.motivo_rechazo := null;
    return new;
  end if;

  -- El rechazo se revisa para todos, también dentro de las funciones con permisos propios
  if old.estado = 'rechazado' then
    if new.estado is distinct from old.estado then
      raise exception 'Una solicitud rechazada ya no se aprueba ni cambia de estado' using errcode = 'DM409';
    end if;
    if new.rechazado_en is distinct from old.rechazado_en
       or new.rechazado_por is distinct from old.rechazado_por
       or new.motivo_rechazo is distinct from old.motivo_rechazo then
      raise exception 'El rechazo de una solicitud no se cambia' using errcode = 'DM409';
    end if;
  elsif new.estado = 'rechazado' then
    if old.estado <> 'pendiente' then
      raise exception 'Solo se rechaza una solicitud pendiente' using errcode = 'DM409';
    end if;
    v_motivo := btrim(coalesce(new.motivo_rechazo, ''));
    if char_length(v_motivo) < 10 then
      raise exception 'Escribe el motivo del rechazo (al menos 10 caracteres)' using errcode = 'DM400';
    end if;
    if char_length(v_motivo) > 300 then
      raise exception 'El motivo del rechazo tiene como máximo 300 caracteres' using errcode = 'DM400';
    end if;
    if new.rechazado_en is null or new.rechazado_por is null then
      raise exception 'Falta la fecha del rechazo o quién lo hizo' using errcode = 'DM400';
    end if;
    new.motivo_rechazo := v_motivo;
  elsif new.rechazado_en is not null or new.rechazado_por is not null or new.motivo_rechazo is not null then
    raise exception 'Solo una solicitud rechazada lleva motivo de rechazo' using errcode = 'DM400';
  end if;

  if current_user <> 'authenticated' then
    return new;
  end if;
  if new.estado is distinct from old.estado then
    if old.estado = 'pendiente' and new.estado = 'activo' then
      if new.fecha_desembolso is null or new.fecha_vencimiento is null then
        raise exception 'Falta la fecha de desembolso' using errcode = 'DM400';
      end if;
      new.aprobado_por := auth.uid();
    elsif (old.estado = 'activo' and new.estado = 'vencido')
       or (old.estado = 'vencido' and new.estado = 'activo') then
      null;
    elsif new.estado = 'rechazado' then
      -- Solo por public.rechazar_solicitud_credito; con el token no se llega aquí, porque
      -- authenticated no puede escribir el motivo y la revisión de arriba lo exige
      null;
    else
      raise exception 'Un crédito % no puede pasar a %', old.estado, new.estado using errcode = 'DM400';
    end if;
  elsif new.fecha_desembolso is distinct from old.fecha_desembolso
     or new.fecha_vencimiento is distinct from old.fecha_vencimiento
     or new.aprobado_por is distinct from old.aprobado_por then
    raise exception 'Las fechas del crédito se fijan al aprobarlo' using errcode = 'DM400';
  end if;
  return new;
end;
$$;

create or replace function public.rechazar_solicitud_credito(p_caja uuid, p_credito uuid, p_motivo text)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_credito public.creditos;
  v_motivo text := btrim(coalesce(p_motivo, ''));
begin
  if not private.tiene_rol(p_caja, 'tesorero') then
    raise exception 'Solicitud no encontrada' using errcode = 'DM404';
  end if;
  select * into v_credito from public.creditos
   where id = p_credito and caja_id = p_caja for update;
  if not found then
    raise exception 'Solicitud no encontrada' using errcode = 'DM404';
  end if;
  if not private.caja_operable(p_caja) then
    raise exception 'La caja no admite cambios' using errcode = 'DM409';
  end if;
  if v_credito.estado <> 'pendiente' then
    raise exception 'Solo se rechaza una solicitud pendiente' using errcode = 'DM409';
  end if;
  if char_length(v_motivo) < 10 then
    raise exception 'Escribe el motivo del rechazo (al menos 10 caracteres)' using errcode = 'DM400';
  end if;
  if char_length(v_motivo) > 300 then
    raise exception 'El motivo del rechazo tiene como máximo 300 caracteres' using errcode = 'DM400';
  end if;

  update public.creditos
     set estado = 'rechazado',
         rechazado_en = (now() at time zone 'America/Guayaquil')::date,
         rechazado_por = auth.uid(),
         motivo_rechazo = v_motivo,
         updated_at = now()
   where id = p_credito
  returning * into v_credito;

  return row_to_json(v_credito);
end;
$$;

revoke all on function public.rechazar_solicitud_credito(uuid, uuid, text) from public, anon;
grant execute on function public.rechazar_solicitud_credito(uuid, uuid, text) to authenticated;

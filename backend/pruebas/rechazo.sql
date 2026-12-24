-- Prueba del rechazo de una solicitud de crédito (Etapa 9, T2; migraciones 032 y 033).
--
-- QUÉ HACE: dentro de una transacción crea dos cajas. En la primera, Ana (con cuenta
-- propia) tiene dos solicitudes y un crédito activo. Comprueba quién puede rechazar, que
-- el motivo tenga de 10 a 300 caracteres, que queden la fecha de hoy y quién, que la
-- rechazada no se apruebe ni reciba pagos ni cambie, que conserve su número y que Ana vea
-- el motivo. En la segunda, una caja con solo una solicitud rechazada se puede eliminar.
--
-- NO DEJA RASTRO, igual que aislamiento.sql.
--
-- CÓMO SE CORRE: Supabase → SQL Editor, pegar el archivo y ejecutarlo. El resultado sale
-- como mensaje de error: "RECHAZO: N de N casos pasan" y la lista de casos.

begin;

create temp table resultados (n serial, caso text, ok boolean, detalle text) on commit drop;
grant insert, select on resultados to authenticated, anon;
grant usage on sequence resultados_n_seq to authenticated, anon;

create function pg_temp.como(p_usuario uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_usuario, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

create function pg_temp.error_de(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return 'sin error';
exception when others then
  return sqlstate || ' ' || sqlerrm;
end $$;

create function pg_temp.anotar(p_caso text, p_ok boolean, p_detalle text) returns void
language sql as $$ insert into resultados (caso, ok, detalle) values (p_caso, p_ok, coalesce(p_detalle, 'null')) $$;

-- Desde la 038 todo registro de dinero lleva la foto del comprobante. Esta la pone en el
-- bucket (como lo haría Storage) en la carpeta del socio o del fondo y devuelve su ruta.
create function pg_temp.foto(p_tipo text, p_id uuid) returns text
language plpgsql security definer as $$
declare v_caja uuid; v_carpeta text; v_ruta text;
begin
  case p_tipo
    when 'cuenta' then select caja_id, socio_id::text into v_caja, v_carpeta from public.cuentas_ahorro where id = p_id;
    when 'credito' then select caja_id, socio_id::text into v_caja, v_carpeta from public.creditos where id = p_id;
    when 'socio' then select caja_id, id::text into v_caja, v_carpeta from public.socios where id = p_id;
    when 'fondo' then select caja_id, 'fondos/' || id into v_caja, v_carpeta from public.fondos_caja where id = p_id;
  end case;
  v_ruta := v_caja || '/' || v_carpeta || '/' || gen_random_uuid() || '.jpg';
  insert into storage.objects (bucket_id, name) values ('comprobantes', v_ruta);
  return v_ruta;
end $$;

grant execute on all functions in schema pg_temp to authenticated, anon;

do $casos$
declare
  coord uuid := 'd0000000-0000-4000-8000-0000000000a1';
  tes uuid := 'd0000000-0000-4000-8000-0000000000a2';
  usu_ana uuid := 'd0000000-0000-4000-8000-0000000000a3';
  coord_b uuid := 'd0000000-0000-4000-8000-0000000000a4';
  caja uuid; caja_b uuid; ana uuid; sol uuid; sol2 uuid; activo uuid; sol_b uuid; socio_b uuid;
  e text; t text; n int; r record;
  hoy date := (now() at time zone 'America/Guayaquil')::date;
  rechazar text := 'select public.rechazar_solicitud_credito(%L, %L, %L)';
begin
  insert into auth.users (id, email, aud, role) values
    (coord, 'coord.rechazo@prueba.domus', 'authenticated', 'authenticated'),
    (tes, 'tes.rechazo@prueba.domus', 'authenticated', 'authenticated'),
    (usu_ana, 'ana.rechazo@prueba.domus', 'authenticated', 'authenticated'),
    (coord_b, 'coordb.rechazo@prueba.domus', 'authenticated', 'authenticated');
  perform pg_temp.como(coord);
  caja := (public.crear_caja('Caja de rechazos', 'Caja creada para una prueba automática', '2024-01-01', 1, 12, 'prueba')->>'id')::uuid;
  perform pg_temp.como(coord_b);
  caja_b := (public.crear_caja('Otra caja de rechazos', 'Caja creada para una prueba automática', '2024-01-01', 1, 12, 'prueba')->>'id')::uuid;

  perform set_config('role', 'postgres', true);
  insert into public.miembros_caja (caja_id, user_id, rol, activo) values
    (caja, tes, 'tesorero', true), (caja, usu_ana, 'socio', true);
  insert into public.socios (caja_id, cedula, nombre, apellido, fecha_ingreso, user_id) values
    (caja, '0102030400', 'Ana', 'Pérez', '2024-01-01', usu_ana) returning id into ana;
  insert into public.socios (caja_id, cedula, nombre, apellido, fecha_ingreso) values
    (caja_b, '1710034065', 'Luis', 'Mora', '2024-01-01') returning id into socio_b;

  perform pg_temp.como(tes);
  insert into public.creditos (caja_id, socio_id, monto_solicitado, tasa_interes, plazo_meses)
  values (caja, ana, 300, 12, 3) returning id into sol;
  insert into public.creditos (caja_id, socio_id, monto_solicitado, tasa_interes, plazo_meses)
  values (caja, ana, 200, 12, 2) returning id into sol2;
  insert into public.creditos (caja_id, socio_id, monto_solicitado, tasa_interes, plazo_meses)
  values (caja, ana, 100, 12, 1) returning id into activo;
  perform set_config('role', 'postgres', true);
  update public.creditos set estado = 'activo', fecha_desembolso = hoy, fecha_vencimiento = hoy + 30,
         updated_at = now() where id = activo;
  perform pg_temp.como(coord_b);
  insert into public.creditos (caja_id, socio_id, monto_solicitado, tasa_interes, plazo_meses)
  values (caja_b, socio_b, 100, 12, 1) returning id into sol_b;

  -- Quién
  perform pg_temp.como(usu_ana);
  e := pg_temp.error_de(format(rechazar, caja, sol, 'No cumple con los requisitos'));
  perform pg_temp.anotar('Un socio no rechaza (ni la suya)', e like 'DM404%', e);
  perform pg_temp.como(coord_b);
  e := pg_temp.error_de(format(rechazar, caja, sol, 'No cumple con los requisitos'));
  perform pg_temp.anotar('El coordinador de otra caja no rechaza', e like 'DM404%', e);
  e := pg_temp.error_de(format(rechazar, caja_b, sol, 'No cumple con los requisitos'));
  perform pg_temp.anotar('Ni pasando su propia caja con un crédito ajeno', e like 'DM404%', e);

  -- El motivo
  perform pg_temp.como(tes);
  e := pg_temp.error_de(format(rechazar, caja, sol, null));
  perform pg_temp.anotar('Sin motivo: rechazado', e like 'DM400%al menos 10%', e);
  e := pg_temp.error_de(format(rechazar, caja, sol, '   123456789   '));
  perform pg_temp.anotar('Motivo de 9 caracteres (los espacios no cuentan): rechazado', e like 'DM400%al menos 10%', e);
  e := pg_temp.error_de(format(rechazar, caja, sol, repeat('a', 301)));
  perform pg_temp.anotar('Motivo de 301 caracteres: rechazado', e like 'DM400%300%', e);

  -- A mano, con el token
  e := pg_temp.error_de(format('update public.creditos set motivo_rechazo = %L where id = %L', 'Lo escribo a mano', sol));
  perform pg_temp.anotar('Nadie escribe el motivo a mano', e like '42501%', e);
  e := pg_temp.error_de(format('update public.creditos set estado = %L, updated_at = now() where id = %L', 'rechazado', sol));
  perform pg_temp.anotar('Pasarla a rechazada a mano, sin motivo: rechazado', e like 'DM400%al menos 10%', e);

  -- El crédito activo
  e := pg_temp.error_de(format(rechazar, caja, activo, 'No cumple con los requisitos'));
  perform pg_temp.anotar('Un crédito activo no se rechaza', e like 'DM409%pendiente%', e);

  -- El rechazo válido
  e := pg_temp.error_de(format(rechazar, caja, sol, '  No presentó el garante que pide la caja  '));
  select * into r from public.creditos where id = sol;
  perform pg_temp.anotar('El tesorero rechaza: estado, fecha de hoy, quién y el motivo sin espacios',
    e = 'sin error' and r.estado = 'rechazado' and r.rechazado_en = hoy and r.rechazado_por = tes
    and r.motivo_rechazo = 'No presentó el garante que pide la caja',
    format('%s · %s %s %s %s', e, r.estado, r.rechazado_en, r.rechazado_por = tes, r.motivo_rechazo));
  perform pg_temp.anotar('Conserva su número', r.numero = 1, r.numero::text);
  e := pg_temp.error_de(format(rechazar, caja, sol, 'Otra vez el mismo rechazo'));
  perform pg_temp.anotar('Ya rechazada: no se rechaza otra vez', e like 'DM409%pendiente%', e);

  -- Es final
  e := pg_temp.error_de(format('update public.creditos set estado = %L, fecha_desembolso = %L, fecha_vencimiento = %L, updated_at = now() where id = %L',
    'activo', hoy, hoy + 90, sol));
  perform pg_temp.anotar('No se aprueba después', e like 'DM409%rechazada%', e);
  e := pg_temp.error_de(format('select public.registrar_pago_credito(%L, %L, 0, 1, 100, 3, %L, pg_temp.foto(''credito'', %2$L))', caja, sol, 'cuota'));
  perform pg_temp.anotar('No recibe pagos', e like 'DM4%', e);
  perform set_config('role', 'postgres', true);
  e := pg_temp.error_de(format('update public.creditos set motivo_rechazo = %L where id = %L', 'Cambiado por el servidor', sol));
  perform pg_temp.anotar('Ni con permisos propios se cambia el motivo', e like 'DM409%', e);

  -- El coordinador también puede (el rol mínimo es tesorero)
  perform pg_temp.como(coord);
  e := pg_temp.error_de(format(rechazar, caja, sol2, 'La caja no tiene fondos este mes'));
  perform pg_temp.anotar('El coordinador también rechaza', e = 'sin error', e);

  -- Lo que ve Ana
  perform pg_temp.como(usu_ana);
  select string_agg(numero || ' ' || estado || ' ' || rechazado_en || ' ' || motivo_rechazo, ' | ' order by numero) into t
    from public.creditos where caja_id = caja and estado = 'rechazado';
  perform pg_temp.anotar('Ana ve la fecha y el motivo de sus solicitudes rechazadas',
    t = format('1 rechazado %s No presentó el garante que pide la caja | 2 rechazado %s La caja no tiene fondos este mes', hoy, hoy), t);

  -- Eliminar la caja con solo una rechazada
  perform pg_temp.como(coord_b);
  e := pg_temp.error_de(format(rechazar, caja_b, sol_b, 'El socio retiró su pedido'));
  perform pg_temp.anotar('El coordinador de la otra caja rechaza la suya', e = 'sin error', e);
  perform set_config('role', 'postgres', true);
  update public.socios set activo = false, updated_at = now() where id = socio_b;
  perform pg_temp.como(coord_b);
  select (public.requisitos_eliminar_caja(caja_b)->>'creditos')::int into n;
  perform pg_temp.anotar('Una rechazada no cuenta en los requisitos para eliminar', n = 0, n::text);
  e := pg_temp.error_de(format('select public.eliminar_caja(%L, %L)', caja_b, 'Otra caja de rechazos'));
  select estado::text into t from public.cajas where id = caja_b;
  perform pg_temp.anotar('Y la caja se elimina', e = 'sin error' and t = 'eliminada', e || ', ' || t);

  -- Caja bloqueada
  perform pg_temp.como(tes);
  insert into public.creditos (caja_id, socio_id, monto_solicitado, tasa_interes, plazo_meses)
  values (caja, ana, 50, 12, 1) returning id into sol;
  perform set_config('role', 'postgres', true);
  update public.cajas set estado = 'bloqueada' where id = caja;
  perform pg_temp.como(tes);
  e := pg_temp.error_de(format(rechazar, caja, sol, 'No cumple con los requisitos'));
  perform pg_temp.anotar('Caja bloqueada: no se rechaza', e like 'DM409%no admite%', e);

  perform set_config('role', 'postgres', true);
end
$casos$;

do $resumen$
declare
  total int; pasan int; texto text;
begin
  select count(*), count(*) filter (where ok) into total, pasan from resultados;
  select string_agg(format('%s %s. %s (%s)', case when ok then 'PASA ' else 'FALLA' end, n, caso, detalle), E'\n' order by n)
    into texto from resultados;
  raise exception E'RECHAZO: % de % casos pasan\n%', pasan, total, texto;
end
$resumen$;

-- Prueba de la tasa de interés de la caja (Etapa 10, T2; migración 037).
--
-- QUÉ HACE: dentro de una transacción crea una caja con su coordinador, un tesorero y una
-- socia con cuenta. Comprueba que la caja nace con 12 %, que solo el coordinador cambia la
-- tasa y dentro de sus límites, que una solicitud hecha con el token toma la tasa de la
-- caja aunque mande otra, que los créditos ya solicitados conservan la suya y que una
-- inserción con permisos propios (como la importación desde Excel) trae su propia tasa.
--
-- NO DEJA RASTRO, igual que aislamiento.sql.
--
-- CÓMO SE CORRE: Supabase → SQL Editor, pegar el archivo y ejecutarlo. El resultado sale
-- como mensaje de error: "TASA: N de N casos pasan" y la lista de casos.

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

grant execute on all functions in schema pg_temp to authenticated, anon;

do $casos$
declare
  coord uuid := 'd0000000-0000-4000-8000-0000000000b1';
  tes uuid := 'd0000000-0000-4000-8000-0000000000b2';
  usu_ana uuid := 'd0000000-0000-4000-8000-0000000000b3';
  caja uuid; ana uuid; antes uuid; despues uuid; importado uuid;
  e text; t text;
  cambiar text := 'update public.cajas set tasa_interes = %s where id = %L';
begin
  insert into auth.users (id, email, aud, role) values
    (coord, 'coord.tasa@prueba.domus', 'authenticated', 'authenticated'),
    (tes, 'tes.tasa@prueba.domus', 'authenticated', 'authenticated'),
    (usu_ana, 'ana.tasa@prueba.domus', 'authenticated', 'authenticated');
  perform pg_temp.como(coord);
  caja := (public.crear_caja('Caja de tasas', 'Caja creada para una prueba automática', '2024-01-01', 1, 12, 'prueba')->>'id')::uuid;

  perform set_config('role', 'postgres', true);
  insert into public.miembros_caja (caja_id, user_id, rol, activo) values
    (caja, tes, 'tesorero', true), (caja, usu_ana, 'socio', true);
  insert into public.socios (caja_id, cedula, nombre, apellido, fecha_ingreso, user_id) values
    (caja, '0102030400', 'Ana', 'Pérez', '2024-01-01', usu_ana) returning id into ana;

  select tasa_interes::text into t from public.cajas where id = caja;
  perform pg_temp.anotar('La caja nueva tiene 12 %', t = '12.00', t);

  -- Una solicitud con la tasa de 12 %, antes del cambio
  perform pg_temp.como(tes);
  insert into public.creditos (caja_id, socio_id, monto_solicitado, tasa_interes, plazo_meses)
  values (caja, ana, 1000, 12, 12) returning id into antes;

  -- Quién cambia la tasa
  perform pg_temp.como(tes);
  e := pg_temp.error_de(format(cambiar, '20', caja));
  select tasa_interes::text into t from public.cajas where id = caja;
  perform pg_temp.anotar('El tesorero no cambia la tasa', t = '12.00', e || ', ' || t);
  perform pg_temp.como(usu_ana);
  e := pg_temp.error_de(format(cambiar, '20', caja));
  select tasa_interes::text into t from public.cajas where id = caja;
  perform pg_temp.anotar('La socia no cambia la tasa', t = '12.00', e || ', ' || t);
  perform pg_temp.como(coord);
  e := pg_temp.error_de(format(cambiar, '10.5', caja));
  select tasa_interes::text into t from public.cajas where id = caja;
  perform pg_temp.anotar('El coordinador cambia la tasa', e = 'sin error' and t = '10.50', e || ', ' || t);

  -- Límites
  e := pg_temp.error_de(format(cambiar, '0', caja));
  perform pg_temp.anotar('Tasa de 0 %: rechazada', e like '23514%', e);
  e := pg_temp.error_de(format(cambiar, '100.01', caja));
  perform pg_temp.anotar('Tasa de 100,01 %: rechazada', e like '22003%' or e like '23514%', e);
  e := pg_temp.error_de(format(cambiar, '100', caja));
  perform pg_temp.anotar('Tasa de 100 %: aceptada', e = 'sin error', e);
  e := pg_temp.error_de(format(cambiar, 'null', caja));
  perform pg_temp.anotar('Sin tasa: rechazada', e like '23502%', e);
  perform pg_temp.error_de(format(cambiar, '10.5', caja));

  -- La solicitud toma la tasa de la caja, se mande lo que se mande
  perform pg_temp.como(tes);
  insert into public.creditos (caja_id, socio_id, monto_solicitado, tasa_interes, plazo_meses)
  values (caja, ana, 1000, 30, 12) returning id into despues;
  select tasa_interes || ' ' || monto_total || ' ' || cuota_mensual into t from public.creditos where id = despues;
  perform pg_temp.anotar('La solicitud toma la tasa de la caja y el total sale con ella',
    t = '10.50 1105.00 92.08', t);

  -- La solicitud de antes conserva la suya
  select tasa_interes || ' ' || monto_total into t from public.creditos where id = antes;
  perform pg_temp.anotar('La solicitud de antes conserva su tasa', t = '12.00 1120.00', t);

  -- Con permisos propios (como importar_excel) la tasa es la que se manda
  perform set_config('role', 'postgres', true);
  insert into public.creditos (caja_id, socio_id, monto_solicitado, tasa_interes, plazo_meses,
                               monto_total, cuota_mensual, saldo_pendiente)
  values (caja, ana, 500, 9, 5, 518.75, 103.75, 518.75) returning id into importado;
  select tasa_interes::text into t from public.creditos where id = importado;
  perform pg_temp.anotar('Con permisos propios (importación) se conserva la tasa del crédito', t = '9.00', t);
end
$casos$;

do $resumen$
declare
  total int; pasan int; texto text;
begin
  select count(*), count(*) filter (where ok) into total, pasan from resultados;
  select string_agg(format('%s %s. %s (%s)', case when ok then 'PASA ' else 'FALLA' end, n, caso, detalle), E'\n' order by n)
    into texto from resultados;
  raise exception E'TASA: % de % casos pasan\n%', pasan, total, texto;
end
$resumen$;

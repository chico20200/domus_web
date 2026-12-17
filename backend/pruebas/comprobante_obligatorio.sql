-- Prueba del comprobante obligatorio (Etapa 11; migración 038).
--
-- QUÉ HACE: dentro de una transacción arma una caja con socios, una cuenta, un crédito y
-- un fondo, pone filas en el bucket comprobantes (como lo haría la API de Storage) y
-- comprueba que la base solo acepte una foto válida: de la carpeta correcta, que exista y
-- que no esté en otro registro.
--
-- NO DEJA RASTRO, igual que aislamiento.sql.
--
-- CÓMO SE CORRE: Supabase → SQL Editor, pegar el archivo y ejecutarlo. El resultado sale
-- como mensaje de error: "COMPROBANTE OBLIGATORIO: n de n casos pasan" y la lista.
-- Antes de aplicar la 038 se puede correr pegando la migración justo después de `begin;`.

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

-- El mensaje del error, o 'sin error'
create function pg_temp.error_de(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return 'sin error';
exception when others then
  return sqlerrm;
end $$;

create function pg_temp.anotar(p_caso text, p_ok boolean, p_detalle text) returns void
language sql as $$ insert into resultados (caso, ok, detalle) values (p_caso, p_ok, p_detalle) $$;

grant execute on all functions in schema pg_temp to authenticated, anon;

do $casos$
declare
  coord uuid := 'd0000000-0000-4000-8000-0000000000e1';
  caja uuid; otra uuid; s1 uuid; s2 uuid; fondo uuid; fondo_otra uuid; cuenta uuid; credito uuid; s3 uuid; s4 uuid; cuenta2 uuid; sol uuid; sol2 uuid; plan jsonb;
  desembolso date := (date_trunc('month', (now() at time zone 'America/Guayaquil')::date) - interval '2 months')::date;
  e text; t text; n int; v_saldo numeric; candado boolean;
  validar text := 'select private.validar_comprobante(%L, %L, %L)';
  subir text := 'insert into storage.objects (bucket_id, name) values (''comprobantes'', %L)';
  falta text := 'Falta la foto del comprobante';
  ajena text := 'La foto no corresponde a este registro';
begin
  insert into auth.users (id, email, aud, role) values
    (coord, 'coord.obligatorio@prueba.domus', 'authenticated', 'authenticated');
  perform pg_temp.como(coord);
  caja := (public.crear_caja('Caja de fotos', 'Caja creada para una prueba automática', '2025-01-01', 1, 12, 'prueba')->>'id')::uuid;
  otra := (public.crear_caja('Otra caja de fotos', 'Caja creada para una prueba automática', '2025-01-01', 1, 12, 'prueba')->>'id')::uuid;
  insert into public.socios (caja_id, cedula, nombre, apellido) values (caja, '1710034065', 'Ana', 'Uno') returning id into s1;
  insert into public.socios (caja_id, cedula, nombre, apellido) values (caja, '1104680135', 'Beto', 'Dos') returning id into s2;
  insert into public.cuentas_ahorro (caja_id, socio_id, numero_cuenta) values (caja, s1, 'CA-OBL-1') returning id into cuenta;
  fondo := (public.crear_fondo(caja, 'Fondo social', 'Para actividades')->>'id')::uuid;
  fondo_otra := (public.crear_fondo(otra, 'Fondo social', 'Para actividades')->>'id')::uuid;
  execute format(subir, caja || '/' || s1 || '/a.jpg');
  execute format(subir, caja || '/' || s1 || '/usada.jpg');
  execute format(subir, caja || '/' || s2 || '/b.jpg');

  -- ─── T2: validar_comprobante ───
  perform set_config('role', 'postgres', true);
  -- Una foto de s1 puesta en la otra caja (la política no la dejaría subir: s1 no es de ella)
  execute format(subir, otra || '/' || s1 || '/c.jpg');
  e := pg_temp.error_de(format(validar, caja, s1, null));
  perform pg_temp.anotar('Sin ruta: falta la foto', e = falta, e);
  e := pg_temp.error_de(format(validar, caja, s1, '  '));
  perform pg_temp.anotar('Ruta en blanco: falta la foto', e = falta, e);
  e := pg_temp.error_de(format(validar, caja, s1, otra || '/' || s1 || '/c.jpg'));
  perform pg_temp.anotar('Ruta de otra caja: rechazada', e = ajena, e);
  e := pg_temp.error_de(format(validar, caja, s1, caja || '/' || s2 || '/b.jpg'));
  perform pg_temp.anotar('Ruta de otro socio: rechazada', e = ajena, e);
  e := pg_temp.error_de(format(validar, caja, s1, caja || '/' || s1 || '/no-existe.jpg'));
  perform pg_temp.anotar('Archivo que no existe: rechazado', e = 'La foto no se encuentra', e);
  insert into public.transacciones (caja_id, cuenta_id, tipo, monto, saldo_anterior, saldo_posterior, descripcion, comprobante)
  values (caja, cuenta, 'deposito', 1, 0, 1, '', caja || '/' || s1 || '/usada.jpg');
  e := pg_temp.error_de(format(validar, caja, s1, caja || '/' || s1 || '/usada.jpg'));
  perform pg_temp.anotar('Foto ya usada: rechazada', e = 'Esta foto ya está en otro registro', e);
  e := pg_temp.error_de(format(validar, caja, s1, caja || '/' || s1 || '/a.jpg'));
  perform pg_temp.anotar('Foto válida: aceptada', e = 'sin error', e);

  -- ─── T2: carpeta de fondos en el bucket ───
  perform pg_temp.como(coord);
  e := pg_temp.error_de(format(subir, caja || '/fondos/' || fondo || '/f.jpg'));
  perform pg_temp.anotar('El tesorero sube a la carpeta de un fondo de su caja', e = 'sin error', e);
  e := pg_temp.error_de(format(subir, caja || '/fondos/' || fondo_otra || '/f.jpg'));
  perform pg_temp.anotar('Fondo de otra caja: no se sube', e <> 'sin error', e);
  e := pg_temp.error_de(format(subir, caja || '/fondos/' || s1 || '/f.jpg'));
  perform pg_temp.anotar('Un socio en lugar del fondo: no se sube', e <> 'sin error', e);
  perform set_config('role', 'postgres', true);
  e := pg_temp.error_de(format(validar, caja, 'fondos/' || fondo, caja || '/fondos/' || fondo || '/f.jpg'));
  perform pg_temp.anotar('Foto de fondo válida: aceptada', e = 'sin error', e);

  -- ─── T3: las funciones de registro exigen la foto ───
  perform pg_temp.como(coord);
  execute format(subir, caja || '/' || s1 || '/dep.jpg');
  execute format(subir, caja || '/' || s1 || '/cuota1.jpg');
  execute format(subir, caja || '/' || s1 || '/cuota2.jpg');
  execute format(subir, caja || '/' || s1 || '/adelanto.jpg');
  execute format(subir, caja || '/fondos/' || fondo || '/mov.jpg');

  e := pg_temp.error_de(format('select public.registrar_movimiento(%L, %L, %L, 50, null)', caja, cuenta, 'deposito'));
  select c.saldo into v_saldo from public.cuentas_ahorro c where id = cuenta;
  perform pg_temp.anotar('Depósito sin foto: rechazado y el saldo no cambia', e = falta and v_saldo = 0, e || ' / saldo ' || v_saldo);
  e := pg_temp.error_de(format('select public.registrar_movimiento(%L, %L, %L, 50, %L)', caja, cuenta, 'deposito', caja || '/' || s1 || '/dep.jpg'));
  select count(*) into n from public.transacciones where cuenta_id = cuenta and comprobante = caja || '/' || s1 || '/dep.jpg';
  perform pg_temp.anotar('Depósito con foto: queda con su ruta', e = 'sin error' and n = 1, e || ' / ' || n);
  e := pg_temp.error_de(format('select public.registrar_movimiento(%L, %L, %L, 10, %L)', caja, cuenta, 'retiro', caja || '/' || s1 || '/dep.jpg'));
  perform pg_temp.anotar('Doble envío con la misma foto: rechazado', e = 'Esta foto ya está en otro registro', e);

  -- Se crea con el token (los triggers calculan el total) y se activa como postgres, sin foto
  insert into public.creditos (caja_id, socio_id, monto_solicitado, tasa_interes, plazo_meses)
  values (caja, s1, 600, 12, 6) returning id into credito;
  perform set_config('role', 'postgres', true);
  update public.creditos set estado = 'activo', fecha_desembolso = desembolso,
    fecha_vencimiento = (desembolso + interval '6 months')::date where id = credito;
  perform pg_temp.como(coord);
  e := pg_temp.error_de(format('select public.registrar_pago_credito(%L, %L, 636, 1, 100, 6, %L, null)', caja, credito, 'cuota'));
  select count(*) into n from public.pagos_credito where credito_id = credito;
  perform pg_temp.anotar('Pago de cuota sin foto: rechazado', e = falta and n = 0, e);
  e := pg_temp.error_de(format('select public.registrar_pago_credito(%L, %L, 636, 1, 100, 6, %L, %L)', caja, credito, 'cuota', caja || '/' || s1 || '/cuota1.jpg'));
  t := (select comprobante from public.pagos_credito where credito_id = credito and numero_cuota = 1);
  perform pg_temp.anotar('Pago de cuota con foto: queda con su ruta', e = 'sin error' and t = caja || '/' || s1 || '/cuota1.jpg', e || ' / ' || coalesce(t, 'nada'));
  perform public.registrar_pago_credito(caja, credito, 530, 2, 100, 6, 'cuota', caja || '/' || s1 || '/cuota2.jpg');

  e := pg_temp.error_de(format('select public.registrar_pago_adelantado(%L, %L, 424, %L::jsonb, null)', caja, credito,
    '[{"numero_cuota":6,"capital":100,"interes_condonado":6},{"numero_cuota":5,"capital":100,"interes_condonado":6}]'));
  perform pg_temp.anotar('Adelanto sin foto: rechazado', e = falta, e);
  e := pg_temp.error_de(format('select public.registrar_pago_adelantado(%L, %L, 424, %L::jsonb, %L)', caja, credito,
    '[{"numero_cuota":6,"capital":100,"interes_condonado":6},{"numero_cuota":5,"capital":100,"interes_condonado":6}]',
    caja || '/' || s1 || '/adelanto.jpg'));
  select count(*) into n from public.pagos_credito where credito_id = credito and comprobante = caja || '/' || s1 || '/adelanto.jpg';
  perform pg_temp.anotar('Adelanto de dos cuotas con una foto: los dos pagos la llevan', e = 'sin error' and n = 2, e || ' / ' || n);

  e := pg_temp.error_de(format('select public.registrar_movimiento_fondo(%L, %L, %L, 20, %L, null)', caja, fondo, 'deposito', 'Rifa'));
  perform pg_temp.anotar('Movimiento de fondo sin foto: rechazado', e = falta, e);
  e := pg_temp.error_de(format('select public.registrar_movimiento_fondo(%L, %L, %L, 20, %L, %L)', caja, fondo, 'deposito', 'Rifa', caja || '/' || s1 || '/a.jpg'));
  perform pg_temp.anotar('Movimiento de fondo con foto de un socio: rechazado', e = ajena, e);
  e := pg_temp.error_de(format('select public.registrar_movimiento_fondo(%L, %L, %L, 20, %L, %L)', caja, fondo, 'deposito', 'Rifa', caja || '/fondos/' || fondo || '/mov.jpg'));
  select count(*) into n from public.movimientos_fondo where fondo_id = fondo and comprobante = caja || '/fondos/' || fondo || '/mov.jpg';
  perform pg_temp.anotar('Movimiento de fondo con su foto: queda con su ruta', e = 'sin error' and n = 1, e || ' / ' || n);

  e := pg_temp.error_de(format('select public.pasar_sobrante_a_fondo(%L, %L, %L, 0.01, %L)', caja, '2024-01-01', '2024-12-31', fondo));
  perform pg_temp.anotar('El sobrante del ciclo pasa a un fondo sin foto', e = 'sin error', e);
  e := pg_temp.error_de(format('select private.registrar_movimiento_interno(%L, %L, %L, 5, %L)', caja, cuenta, 'deposito', ''));
  perform pg_temp.anotar('Nadie llama a la función interna desde afuera', e like 'permission denied%', e);

  -- ─── T4: desembolso y salida ───
  perform pg_temp.como(coord);
  insert into public.socios (caja_id, cedula, nombre, apellido) values (caja, '0926687856', 'Carla', 'Tres') returning id into s3;
  insert into public.socios (caja_id, cedula, nombre, apellido) values (caja, '0912345675', 'Dino', 'Cuatro') returning id into s4;
  insert into public.creditos (caja_id, socio_id, monto_solicitado, plazo_meses) values (caja, s3, 300, 3) returning id into sol;
  insert into public.creditos (caja_id, socio_id, monto_solicitado, plazo_meses) values (caja, s3, 200, 2) returning id into sol2;
  execute format(subir, caja || '/' || s3 || '/desembolso.jpg');

  e := pg_temp.error_de(format('select public.aprobar_credito(%L, %L, null, null)', caja, sol));
  t := (select estado::text from public.creditos where id = sol);
  perform pg_temp.anotar('Aprobar sin foto: rechazado y sigue pendiente', e = falta and t = 'pendiente', e || ' / ' || t);
  e := pg_temp.error_de(format('select public.aprobar_credito(%L, %L, null, %L)', caja, sol, caja || '/' || s3 || '/desembolso.jpg'));
  select estado::text || ' ' || coalesce(comprobante_desembolso, 'nada') into t from public.creditos where id = sol;
  perform pg_temp.anotar('Aprobar con foto: activo con la foto del desembolso', e = 'sin error' and t = 'activo ' || caja || '/' || s3 || '/desembolso.jpg', e || ' / ' || t);
  e := pg_temp.error_de(format('update public.creditos set estado = %L where id = %L', 'activo', sol2));
  perform pg_temp.anotar('Aprobar con un update directo: rechazado', e = 'Para aprobar un crédito hace falta la foto del desembolso', e);

  insert into public.cuentas_ahorro (caja_id, socio_id, numero_cuenta) values (caja, s2, 'CA-OBL-2') returning id into cuenta2;
  perform public.registrar_movimiento(caja, cuenta2, 'deposito', 30, caja || '/' || s2 || '/b.jpg');
  execute format(subir, caja || '/' || s2 || '/liquidacion.jpg');
  plan := jsonb_build_object(
    'cuentas', jsonb_build_array(jsonb_build_object('id', cuenta2, 'saldo', 30)),
    'creditos', '[]'::jsonb, 'solicitudes', '[]'::jsonb, 'interes', null,
    'ahorros_entregados', true, 'interes_entregado', true);
  e := pg_temp.error_de(format('select public.registrar_salida(%L, %L, %L::jsonb)', caja, s2, plan));
  select count(*) into n from public.liquidaciones where socio_id = s2;
  perform pg_temp.anotar('Salida con ahorros sin foto: rechazada', e = falta and n = 0, e || ' / ' || n);
  e := pg_temp.error_de(format('select public.registrar_salida(%L, %L, %L::jsonb)', caja, s2,
    plan || jsonb_build_object('comprobante', caja || '/' || s2 || '/liquidacion.jpg')));
  t := (select comprobante from public.liquidaciones where socio_id = s2);
  select count(*) into n from public.transacciones where cuenta_id = cuenta2 and tipo = 'retiro' and comprobante = caja || '/' || s2 || '/liquidacion.jpg';
  perform pg_temp.anotar('Salida con ahorros y foto: la liquidación y el retiro la llevan', e = 'sin error' and t = caja || '/' || s2 || '/liquidacion.jpg' and n = 1, e || ' / ' || coalesce(t, 'nada') || ' / ' || n);
  e := pg_temp.error_de(format('select public.registrar_salida(%L, %L, %L::jsonb)', caja, s4, jsonb_build_object(
    'cuentas', '[]'::jsonb, 'creditos', '[]'::jsonb, 'solicitudes', '[]'::jsonb, 'interes', null,
    'ahorros_entregados', true, 'interes_entregado', true)));
  perform pg_temp.anotar('Salida sin dinero y sin foto: registrada', e = 'sin error', e);

  perform set_config('role', 'postgres', true);

  -- Dos registros a la vez con la misma ruta (revisión final): sin candado, los dos ven la
  -- foto libre antes de que el otro guarde. validar_comprobante toma un candado por la ruta
  -- y es volatile, así que su consulta de "ya usada" ve lo que el primero guardó.
  select p.provolatile = 'v' and p.prosrc like '%pg_advisory_xact_lock(hashtextextended(p_ruta, 0))%'
    into candado from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
   where ns.nspname = 'private' and p.proname = 'validar_comprobante';
  perform pg_temp.anotar('La misma foto en dos registros a la vez: el segundo espera al primero (candado por ruta)', coalesce(candado, false), coalesce(candado::text, 'no existe'));
end
$casos$;

do $resumen$
declare
  total int; pasan int; texto text;
begin
  select count(*), count(*) filter (where ok) into total, pasan from resultados;
  select string_agg(format('%s %s. %s (%s)', case when ok then 'PASA ' else 'FALLA' end, n, caso, detalle), E'\n' order by n)
    into texto from resultados;
  raise exception E'COMPROBANTE OBLIGATORIO: % de % casos pasan\n%', pasan, total, texto;
end
$resumen$;

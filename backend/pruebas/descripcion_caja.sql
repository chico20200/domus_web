-- Prueba del nombre y la descripción de la caja (Etapa 8, T7, migración 029; Etapa 9, T3,
-- migración 034).
--
-- QUÉ HACE: inserta cajas con nombres y descripciones de distintos largos; el nombre con
-- los mismos casos y mensajes que pruebas/nombre_caja.js (formulario y backend). Después,
-- con el token de un coordinador, cambia el nombre directo en la tabla, comprueba que una
-- caja con un nombre o una descripción antiguos se edita sin tocarlos, que en una caja
-- bloqueada o eliminada no se cambia nada (E9-T9) y que la confirmación de eliminar
-- funciona con º, ° y &.
-- Necesita la 034 aplicada (o pegada antes, dentro de la misma transacción).
--
-- NO DEJA RASTRO: todo va en una transacción que termina con un error a propósito.
--
-- CÓMO SE CORRE: Supabase → SQL Editor, pegar el archivo y ejecutarlo. El resultado sale
-- como mensaje de error: "NOMBRE Y DESCRIPCIÓN: N de N casos pasan" y la lista de casos.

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
  desc_ok text := 'Caja creada para una prueba automática';
  vacio text := 'Escribe el nombre de la caja';
  largo text := 'El nombre tiene de 3 a 80 caracteres';
  signos text := 'El nombre lleva letras, números, espacios, punto, guion, apóstrofo, º, ° o &';
  pocas text := 'El nombre lleva al menos 3 letras o números';
  -- Los mismos casos de pruebas/nombre_caja.js: nombre, mensaje esperado ('' si pasa) y
  -- cómo se guarda si pasa (null: igual que se escribió)
  nombres text[][] := array[
    ['Caja N.º 3', '', null], ['Caja N° 3', '', null], ['Ahorro & Crédito', '', null],
    ['Caja Señor de los Milagros', '', null], ['D''Alessio-2', '', null], ['123', '', null],
    ['Ñandú', '', null], ['  Caja    Norte  ', '', 'Caja Norte'],
    [E'Caja\tdel\nbarrio', '', 'Caja del barrio'], ['e' || chr(769) || 'xito', '', 'éxito'],
    [repeat('a', 80), '', null],
    ['', vacio, null], ['   ', vacio, null], ['AB', largo, null], ['#1', largo, null],
    [repeat('a', 81), largo, null], ['---', pocas, null], ['º°&', pocas, null],
    ['A-B', pocas, null], ['Nºº', pocas, null], ['Caja @Norte', signos, null],
    ['Caja ²', signos, null], ['Caja ½', signos, null], ['Caja_Norte', signos, null]
  ];
  -- Descripción (029): texto y si debe pasar
  descripciones text[][] := array[
    ['', 'no'], ['d', 'no'], ['Caja del barrio', 'no'], ['   Caja    del   barrio   ', 'no'],
    ['Caja del barrio Norte', 'si'], ['  Caja   de ahorro   del barrio Norte  ', 'si'],
    [repeat('a', 300), 'si'], [repeat('a', 301), 'no']
  ];
  i int; e text; t text; n int; esperado text; guardado text;
  caja uuid; vieja uuid; bloqueada uuid;
begin
  insert into auth.users (id, email, aud, role) values
    (coord, 'coord.nombre@prueba.domus', 'authenticated', 'authenticated');

  -- 1. El nombre al crear la caja (insert directo, como el servidor)
  for i in 1 .. array_length(nombres, 1) loop
    e := pg_temp.error_de(format(
      'insert into public.cajas (nombre, descripcion, creado_por, fecha_fundacion, mes_inicio_ciclo, duracion_ciclo)
       values (%L, %L, %L, current_date, 1, 12)', nombres[i][1], desc_ok, coord));
    esperado := case when nombres[i][2] = '' then 'sin error' else 'DM400 ' || nombres[i][2] end;
    guardado := null;
    if e = 'sin error' then
      select nombre into guardado from public.cajas where creado_por = coord order by created_at desc, id limit 1;
      delete from public.cajas where creado_por = coord;
    end if;
    perform pg_temp.anotar(format('Nombre %s: %s', left(replace(nombres[i][1], E'\n', '\n'), 20),
        coalesce(nullif(nombres[i][2], ''), 'pasa')),
      e = esperado and (e <> 'sin error' or guardado = coalesce(nombres[i][3], nombres[i][1])),
      e || coalesce(', guardado ' || guardado, ''));
  end loop;

  -- 2. La descripción al crear la caja (029, sin cambios)
  for i in 1 .. array_length(descripciones, 1) loop
    e := pg_temp.error_de(format(
      'insert into public.cajas (nombre, descripcion, creado_por, fecha_fundacion, mes_inicio_ciclo, duracion_ciclo)
       values (%L, %L, %L, current_date, 1, 12)', 'Caja de prueba 029', descripciones[i][1], coord));
    perform pg_temp.anotar(format('Descripción de %s caracteres: %s', length(descripciones[i][1]),
        case descripciones[i][2] when 'si' then 'pasa' else 'no pasa' end),
      (e = 'sin error') = (descripciones[i][2] = 'si'), e);
  end loop;
  select count(*) into n from public.cajas where creado_por = coord and descripcion = 'Caja de ahorro del barrio Norte';
  perform pg_temp.anotar('La descripción se guarda sin espacios de más', n = 1, n::text);
  delete from public.cajas where creado_por = coord;

  -- 3. Con el token del coordinador, directo en la tabla
  perform pg_temp.como(coord);
  caja := (public.crear_caja('Caja de nombres', desc_ok, '2024-01-01', 1, 12, 'prueba')->>'id')::uuid;
  e := pg_temp.error_de(format('update public.cajas set nombre = %L where id = %L', 'Caja @Norte', caja));
  perform pg_temp.anotar('Coordinador: un nombre con @ se rechaza con el mismo mensaje', e = 'DM400 ' || signos, e);
  e := pg_temp.error_de(format('update public.cajas set nombre = %L where id = %L', 'AB', caja));
  perform pg_temp.anotar('Coordinador: un nombre de 2 caracteres se rechaza', e = 'DM400 ' || largo, e);
  e := pg_temp.error_de(format('update public.cajas set nombre = %L where id = %L', '  Caja  N.º 3 & Cía  ', caja));
  select nombre into t from public.cajas where id = caja;
  perform pg_temp.anotar('Coordinador: cambia el nombre y se guarda limpio', e = 'sin error' and t = 'Caja N.º 3 & Cía', e || ', ' || t);

  -- 4. Datos antiguos: se edita el otro dato sin tocarlos
  perform set_config('role', 'postgres', true);
  alter table public.cajas disable trigger validar_caja;
  update public.cajas set nombre = 'X', descripcion = 'corta' where id = caja;
  alter table public.cajas enable trigger validar_caja;
  perform pg_temp.como(coord);
  e := pg_temp.error_de(format('update public.cajas set descripcion = %L where id = %L', 'Caja de ahorro del barrio Norte', caja));
  perform pg_temp.anotar('Nombre antiguo de 1 carácter: se cambia solo la descripción', e = 'sin error', e);
  e := pg_temp.error_de(format('update public.cajas set nombre = %L, descripcion = %L where id = %L', 'X', 'Caja de ahorro del barrio Sur', caja));
  perform pg_temp.anotar('Enviar el mismo nombre antiguo no lo revisa', e = 'sin error', e);
  perform set_config('role', 'postgres', true);
  alter table public.cajas disable trigger validar_caja;
  update public.cajas set descripcion = 'corta' where id = caja;
  alter table public.cajas enable trigger validar_caja;
  perform pg_temp.como(coord);
  e := pg_temp.error_de(format('update public.cajas set nombre = %L where id = %L', 'Caja Las Orquídeas', caja));
  perform pg_temp.anotar('Descripción antigua corta: se cambia solo el nombre', e = 'sin error', e);
  e := pg_temp.error_de(format('update public.cajas set descripcion = %L where id = %L', 'otra corta', caja));
  perform pg_temp.anotar('Pero una descripción corta nueva no pasa', e like 'DM400%20 caracteres%', e);

  -- 5. Caja bloqueada: el RLS no deja cambiar nada (004)
  perform set_config('role', 'postgres', true);
  update public.cajas set estado = 'bloqueada' where id = caja;
  perform pg_temp.como(coord);
  e := pg_temp.error_de(format('update public.cajas set nombre = %L where id = %L', 'Caja Cambiada', caja));
  perform set_config('role', 'postgres', true);
  select nombre into t from public.cajas where id = caja;
  perform pg_temp.anotar('Caja bloqueada: el nombre no cambia', t = 'Caja Las Orquídeas', e || ', ' || t);
  update public.cajas set estado = 'activa' where id = caja;

  -- 6. La confirmación de eliminar con º, ° y &
  perform pg_temp.como(coord);
  e := pg_temp.error_de(format('update public.cajas set nombre = %L where id = %L', 'Caja N.º 3 & Cía N° 1', caja));
  e := pg_temp.error_de(format('select public.eliminar_caja(%L, %L)', caja, 'Caja N.º 3 & Cia N° 1'));
  perform pg_temp.anotar('Eliminar: un nombre distinto (sin la tilde) no confirma', e like 'DM400%tal como aparece%', e);
  e := pg_temp.error_de(format('select public.eliminar_caja(%L, %L)', caja, '  Caja N.º 3 & Cía N° 1 '));
  perform set_config('role', 'postgres', true);
  select estado::text into t from public.cajas where id = caja;
  perform pg_temp.anotar('Eliminar: con º, ° y & el nombre exacto confirma', e = 'sin error' and t = 'eliminada', e || ', ' || t);

  -- 7. Caja eliminada: tampoco cambia (E9-T9)
  select descripcion into guardado from public.cajas where id = caja;
  perform pg_temp.como(coord);
  e := pg_temp.error_de(format('update public.cajas set descripcion = %L where id = %L', 'Caja de ahorro del barrio Oeste', caja));
  perform set_config('role', 'postgres', true);
  select descripcion into t from public.cajas where id = caja;
  perform pg_temp.anotar('Caja eliminada: la descripción no cambia', t = guardado, e || ', ' || t);
end
$casos$;

do $resumen$
declare
  total int; pasan int; texto text;
begin
  select count(*), count(*) filter (where ok) into total, pasan from resultados;
  select string_agg(format('%s %s. %s (%s)', case when ok then 'PASA ' else 'FALLA' end, n, caso, detalle), E'\n' order by n)
    into texto from resultados;
  raise exception E'NOMBRE Y DESCRIPCIÓN: % de % casos pasan\n%', pasan, total, texto;
end
$resumen$;

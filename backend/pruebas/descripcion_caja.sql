-- Prueba de la descripción de la caja (Etapa 8, T7; migración 029).
--
-- QUÉ HACE: inserta cajas con descripciones de distintos largos y edita una caja vieja
-- con descripción corta. Necesita la 029 aplicada.
--
-- NO DEJA RASTRO: todo va en una transacción que termina con un error a propósito.
--
-- CÓMO SE CORRE: Supabase → SQL Editor, pegar el archivo y ejecutarlo. El resultado sale
-- como mensaje de error: "RESULTADO N de N" y los casos que fallan.

begin;

do $$
declare
  v_user uuid := (select id from auth.users order by created_at limit 1);
  v_vieja uuid := (select id from public.cajas where length(btrim(coalesce(descripcion, ''))) < 20 limit 1);
  v_id uuid;
  r text := '';
  ok int := 0;
  total int := 0;
  -- Cada caso: descripción y si debe pasar
  casos text[][] := array[
    ['', 'no'], ['d', 'no'], ['Caja del barrio', 'no'],
    ['   Caja    del   barrio   ', 'no'],
    ['Caja del barrio Norte', 'si'],
    ['  Caja   de ahorro   del barrio Norte  ', 'si'],
    [repeat('a', 300), 'si'], [repeat('a', 301), 'no']
  ];
  i int;
  paso boolean;
  guardada text;
begin
  for i in 1 .. array_length(casos, 1) loop
    total := total + 1;
    begin
      insert into public.cajas (nombre, descripcion, creado_por, fecha_fundacion, mes_inicio_ciclo, duracion_ciclo)
      values ('Caja de prueba 029', casos[i][1], v_user, current_date, 1, 12)
      returning id, descripcion into v_id, guardada;
      paso := true;
    exception when sqlstate 'DM400' then paso := false;
    end;
    if paso = (casos[i][2] = 'si') then ok := ok + 1;
    else r := r || format(' FALLA insert %L;', left(casos[i][1], 30)); end if;
  end loop;

  -- Se guarda limpia
  total := total + 1;
  if guardada is not null and (select descripcion from public.cajas where descripcion = 'Caja de ahorro del barrio Norte' limit 1) is not null
  then ok := ok + 1; else r := r || ' FALLA no limpia los espacios;'; end if;

  -- Una caja vieja con descripción corta se edita sin tocar la descripción
  if v_vieja is not null then
    total := total + 1;
    begin
      update public.cajas set nombre = nombre where id = v_vieja;
      ok := ok + 1;
    exception when sqlstate 'DM400' then r := r || ' FALLA bloquea editar una caja vieja;';
    end;
    total := total + 1;
    begin
      update public.cajas set descripcion = 'corta' where id = v_vieja;
      r := r || ' FALLA deja poner una descripción corta al editar;';
    exception when sqlstate 'DM400' then ok := ok + 1;
    end;
  end if;

  raise exception 'RESULTADO % de %:%', ok, total, r;
end $$;

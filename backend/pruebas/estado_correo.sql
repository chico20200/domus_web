-- Prueba de estado_correo (E9-T5, migración 036).
--
-- QUÉ HACE: crea una cuenta pendiente y una confirmada y pregunta por ellas, por un correo
-- sin cuenta, con mayúsculas y espacios, nulo y vacío. Comprueba que la clave pública
-- (anon) y un token de usuario (authenticated) no pueden llamarla (42501) y que la clave
-- de servicio sí. Necesita la 036 aplicada.
--
-- NO DEJA RASTRO: todo va en una transacción que termina con un error a propósito.
--
-- CÓMO SE CORRE: Supabase → SQL Editor, pegar el archivo y ejecutarlo. El resultado sale
-- como mensaje de error: "ESTADO DEL CORREO: N de N casos pasan" y la lista de casos.

begin;

create temp table resultados (n serial, caso text, ok boolean, detalle text) on commit drop;

do $$
declare e text; v text; c record;
  pend uuid := 'd0000000-0000-4000-8000-0000000000c1';
  conf uuid := 'd0000000-0000-4000-8000-0000000000c2';
begin
  insert into auth.users (id, email, aud, role) values (pend, 'pendiente.correo@prueba.domus', 'authenticated', 'authenticated');
  insert into auth.users (id, email, aud, role, email_confirmed_at) values (conf, 'confirmada.correo@prueba.domus', 'authenticated', 'authenticated', now());

  for c in select * from (values
      ('Sin cuenta', 'nadie.correo@prueba.domus', 'sin_cuenta'),
      ('Pendiente', 'pendiente.correo@prueba.domus', 'pendiente'),
      ('Confirmada', 'confirmada.correo@prueba.domus', 'confirmada'),
      ('Con mayúsculas y espacios', '  Confirmada.Correo@PRUEBA.domus ', 'confirmada'),
      ('Nulo', null, 'sin_cuenta'),
      ('Vacío', '', 'sin_cuenta')) as x(caso, correo, esperado) loop
    v := public.estado_correo(c.correo);
    insert into resultados (caso, ok, detalle) values (c.caso, v = c.esperado, v);
  end loop;

  -- Solo la clave de servicio la usa
  foreach v in array array['anon', 'authenticated', 'service_role'] loop
    perform set_config('role', v, true);
    begin
      e := public.estado_correo('confirmada.correo@prueba.domus');
    exception when others then e := sqlstate;
    end;
    perform set_config('role', 'postgres', true);
    insert into resultados (caso, ok, detalle) values ('Rol ' || v,
      case when v = 'service_role' then e = 'confirmada' else e = '42501' end, e);
  end loop;
end $$;

do $$
declare t text; total int; pasan int;
begin
  select count(*), count(*) filter (where ok) into total, pasan from resultados;
  select string_agg(format('%s %s. %s (%s)', case when ok then 'PASA ' else 'FALLA' end, n, caso, detalle), E'\n' order by n) into t from resultados;
  raise exception E'ESTADO DEL CORREO: % de % casos pasan\n%', pasan, total, t;
end $$;

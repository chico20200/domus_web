-- 031: número de ciclo de las liquidaciones con la regla de E9-T1 (11 dic, O-01 y O-04)
--
-- Desde E9-T1 el ciclo 1 es el que contiene la fecha de fundación (utils/ciclos.js). Antes,
-- con ciclos de menos de 12 meses, el ciclo 1 podía terminar antes de la fundación y los
-- números quedaban corridos en uno o más. Las fechas de cada ciclo no cambian: solo el número.
--
-- liquidaciones guarda una copia del número al registrar la salida (salida.routes.js), en la
-- columna ciclo_numero y en el detalle (detalle.interes.ciclo.numero; el formato del plan de
-- la 021 usa detalle.interes.ciclo_numero). Esta migración los recalcula a partir de
-- ciclo_inicio y de la configuración de la caja, con la misma regla que el código:
--
--   ancla   = mes de inicio del año de fundación (o del anterior si nació antes de ese mes)
--   primero = ancla + k·duración meses, el último inicio que es igual o anterior a la fundación
--   número  = (meses entre primero y ciclo_inicio) / duración + 1
--
-- No se toca nada más: repartos_ciclo y sobrantes_ciclo se guardan por fecha de inicio (017),
-- private.inicio_ciclo_vigente (009) calcula el inicio del ciclo en curso, que no cambia, y las
-- pantallas y el PDF muestran el ciclo con su etiqueta de fechas.

create or replace function private.numero_de_ciclo(p_fundacion date, p_mes int, p_duracion int, p_inicio date)
returns int language sql immutable set search_path = '' as $$
  with ancla as (
    select make_date(
      extract(year from p_fundacion)::int
        - case when extract(month from p_fundacion)::int < p_mes then 1 else 0 end,
      p_mes, 1) as a
  ), primero as (
    select (a + make_interval(months =>
      ((extract(year from p_fundacion)::int * 12 + extract(month from p_fundacion)::int)
       - (extract(year from a)::int * 12 + extract(month from a)::int)) / p_duracion * p_duracion
    ))::date as p
    from ancla
  )
  select ((extract(year from p_inicio)::int * 12 + extract(month from p_inicio)::int)
          - (extract(year from p)::int * 12 + extract(month from p)::int)) / p_duracion + 1
  from primero
$$;

revoke all on function private.numero_de_ciclo(date, int, int, date) from public, anon, authenticated;

with nuevos as (
  select l.id,
    private.numero_de_ciclo(c.fecha_fundacion, c.mes_inicio_ciclo, c.duracion_ciclo, l.ciclo_inicio) as n
  from public.liquidaciones l
  join public.cajas c on c.id = l.caja_id
  where l.ciclo_inicio is not null and c.fecha_fundacion is not null
), cambios as (
  select l.id, n.n,
    -- el número en los dos lugares del detalle donde puede estar
    case when l.detalle #> '{interes,ciclo_numero}' is null then d1
         else jsonb_set(d1, '{interes,ciclo_numero}', to_jsonb(n.n)) end as detalle
  from public.liquidaciones l
  join nuevos n on n.id = l.id and n.n is not null
  cross join lateral (
    select case when l.detalle #> '{interes,ciclo,numero}' is null then l.detalle
                else jsonb_set(l.detalle, '{interes,ciclo,numero}', to_jsonb(n.n)) end as d1
  ) x
  where l.ciclo_numero is distinct from n.n
     or coalesce((l.detalle #>> '{interes,ciclo,numero}')::int, n.n) <> n.n
     or coalesce((l.detalle #>> '{interes,ciclo_numero}')::int, n.n) <> n.n
)
update public.liquidaciones l
set ciclo_numero = cambios.n, detalle = cambios.detalle
from cambios
where l.id = cambios.id;

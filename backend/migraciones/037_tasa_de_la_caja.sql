-- 037: una sola tasa de interés por caja (16 dic, E10-T2; revisión de la tutora del 11 dic)
--
-- Decisión del usuario (16 dic): la tasa deja de escribirse en cada solicitud. Cada caja
-- tiene una tasa anual, 12 % por defecto, que solo el coordinador cambia en Configuración.
--
-- - cajas.tasa_interes: de 0,01 a 100, con dos decimales; las cajas que ya existen quedan
--   en 12. La cambia quien ya puede configurar la caja (política "coordinador configura la
--   caja" de la 004), como el monto máximo de la 008.
-- - private.fijar_tasa_credito: en una solicitud hecha con el token, la tasa es la de la
--   caja, se mande lo que se mande, como el total y la cuota que calcula validar_credito.
--   Corre antes que validar_credito (orden alfabético de los triggers), así el total sale
--   con la tasa de la caja.
-- - Lo que no cambia: los créditos ya solicitados conservan su tasa (el trigger es solo
--   de inserción), y la importación desde Excel (public.importar_excel, 016, con permisos
--   propios) trae la tasa de cada crédito tal como se pactó.

alter table public.cajas
  add column if not exists tasa_interes numeric(5, 2) not null default 12;

alter table public.cajas drop constraint if exists cajas_tasa_interes_check;
alter table public.cajas add constraint cajas_tasa_interes_check
  check (tasa_interes > 0 and tasa_interes <= 100);

grant update (tasa_interes) on public.cajas to authenticated;

create or replace function private.fijar_tasa_credito() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated' then
    select tasa_interes into new.tasa_interes from public.cajas where id = new.caja_id;
  end if;
  return new;
end;
$$;

drop trigger if exists fijar_tasa_credito on public.creditos;
create trigger fijar_tasa_credito before insert on public.creditos
  for each row execute function private.fijar_tasa_credito();

-- 032: estado "rechazado" para las solicitudes de crédito (11 dic, E9-T2, C-08)
--
-- Va sola: un valor nuevo de un enum no se puede usar en la misma transacción que lo
-- crea, y la 033 lo usa en el trigger y en la función de rechazo.

alter type public.estado_credito add value if not exists 'rechazado';

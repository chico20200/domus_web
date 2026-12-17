# API DOMUS — Documentación de Endpoints

Backend Express + Supabase. Base URL local: `http://localhost:3000` (puerto configurable vía `PORT`).

## Autenticación

La mayoría de los endpoints requieren el header:

```
Authorization: Bearer <access_token>
```

El token es el `access_token` de sesión devuelto por Supabase en `/api/auth/login`. El middleware `verifyToken` (`middlewares/auth.middleware.js`) valida el token contra Supabase Auth y expone el usuario en `req.user`.

Respuestas de error de autenticación:

- `401 { error: 'Inicia sesión para continuar' }` — falta el header `Authorization`.
- `403 { error: 'Tu sesión expiró. Vuelve a iniciar sesión' }` — el token no es válido.
- `403 { error, codigo: 'cuenta_bloqueada', motivo, bloqueada_en }` — la administración de DOMUS bloqueó la cuenta (tabla `bloqueos_cuenta`, migración 003). Vale también para una sesión abierta antes del bloqueo.

Las rutas de administración del sistema usan además `requiereAdminSistema` (`middlewares/adminSistema.middleware.js`), que solo deja pasar a las cuentas de la tabla `administradores_sistema` y responde `403 { error }` a las demás.

## Roles y permisos por caja

Las rutas anidadas bajo `/api/cajas/:cajaId/...` validan el rol del usuario dentro de esa caja específica (tabla `miembros_caja`), con jerarquía:

```
socio (1) < tesorero (2) < coordinador (3)
```

La verificación la hace un solo middleware, `requierePermiso("<permiso>")` en `middlewares/permisos.middleware.js`. Ahí está la tabla única que asigna a cada permiso su rol mínimo (`caja.ver` → socio, `movimientos.registrar` → tesorero, `caja.configurar` → coordinador, etc.). Cada endpoint indica el **rol mínimo** requerido.

- `403 { error: 'Sin acceso a esta caja' }` — el usuario no es miembro activo de la caja.
- `403 { error: 'Tu rol no permite esta acción' }` — no alcanza el rol mínimo. Un rol que no está en la escalera tampoco pasa.

### Aislamiento en la base (RLS, Etapa 6)

Desde la migración `004`, las rutas de una caja consultan Supabase con el token de quien hace la petición (`req.db`, creado en `verifyToken` con la clave pública). Las políticas de fila repiten la escalera de roles dentro de la base: aunque una ruta olvidara un filtro, nadie lee ni escribe datos de una caja de la que no es miembro. Una caja que no está `activa` (bloqueada o eliminada) se puede leer, pero no admite registros nuevos.

La clave de servicio (`supabaseAdmin`) queda solo para el panel del administrador (`/api/admin`) y para leer el estado de la cuenta (bloqueos).

Las escrituras que tocan dos tablas son funciones de Postgres, todo o nada:

| Ruta                                             | Función                                             |
| ------------------------------------------------ | --------------------------------------------------- |
| `POST /cuentas/:id/deposito`, `/retiro`          | `registrar_movimiento`                              |
| `POST /creditos/:id/pagos`, `/abono`            | `registrar_pago_credito`                            |
| `POST /creditos/:id/pagos/prepago`               | `registrar_pago_adelantado` (varios pagos juntos)   |
| `POST /api/cajas`                                | `crear_caja` (límite de 3 cajas creadas por cuenta) |
| `POST /api/cajas/unirse`                         | `unirse_con_codigo`                                 |
| `GET /cuentas/mias`, `GET /creditos/mios`        | `vincular_mi_ficha`                                 |
| `GET /miembros` (correos)                        | `correos_miembros`                                  |
| `GET /api/cajas/mis-cajas` (cupo)                | `cajas_creadas`                                     |
| `POST …/comprobante` (foto de un registro)        | `adjuntar_comprobante`                              |
| `PUT`/`DELETE /api/profiles/me/foto`             | `poner_foto_perfil`                                 |
| `PUT`/`DELETE /api/cajas/:id/foto`               | `poner_foto_caja`                                   |
| `POST /api/cajas/:id/fondos`, `PUT …/:fondoId`  | `crear_fondo`, `editar_fondo`                       |
| `PUT …/fondos/:fondoId/estado`                   | `cambiar_estado_fondo`                              |
| `POST …/fondos/:fondoId/deposito`, `/retiro`     | `registrar_movimiento_fondo`                        |
| `PUT /creditos/:id/aprobar`                      | `aprobar_credito` (foto del desembolso, 038)        |
| `POST /socios/:id/salida`                        | `registrar_salida`                                  |

Errores que pueden devolver además de los de cada ruta:

- `400`, `404`: el mensaje viene de la base (por ejemplo, "Saldo insuficiente…").
- `409 { error: 'La caja no admite registros nuevos' }` — la caja está bloqueada o eliminada.
- `409 { error: 'Ya creaste tres cajas, que es el máximo por cuenta' }`.
- `409 { error: 'El crédito cambió mientras se registraba el pago. Vuelve a intentarlo.' }` — otro pago cambió el saldo entre el cálculo de la cuota y la escritura.
- `403 { error: 'Tu rol no permite esta acción en esta caja' }` — una escritura que el RLS rechazó.
- `409 { error: 'Ya existe un registro con esos datos en esta caja' }` — un dato que no se puede repetir, como la cédula.

### Reglas de los datos en la base (migración 005)

Con el token de la persona y la clave pública se puede hablar directo con Supabase, sin pasar por este backend. Por eso las reglas de los datos también están en la base y no se pueden saltar:

- Saldos, movimientos y pagos solo cambian con `registrar_movimiento` y `registrar_pago_credito`. Nadie escribe a mano un saldo, un movimiento ni un pago, y nadie borra filas.
- Fichas: cédula ecuatoriana válida, teléfono y correo con forma correcta. Se guardan solo los dígitos. Desde la `028`, nombres y apellidos de 3 a 60 letras (como el perfil), teléfono de hasta 10 dígitos (celular `09…` o fijo de 9; sin `+593`) y dirección opcional que, si se escribe, tiene al menos 5 caracteres y 3 letras. Cada dato se revisa solo si se inserta o cambia: una ficha antigua se puede editar sin tocar lo que no cumple.
- Créditos: monto mayor a 0, tasa anual de 0,01 % a 100 %, plazo de 1 a 120 meses. La base calcula el total, la cuota y el saldo, y la solicitud nace `pendiente`. Cambios de estado permitidos: `pendiente → activo` (al aprobar, con fechas), `activo ↔ vencido` y, desde la `033`, `pendiente → rechazado` (solo con `rechazar_solicitud_credito`, con motivo). `pagado` lo pone el último pago. `rechazado` es final: no cambia de estado ni recibe pagos.
- Cuentas: nacen activas y en 0. Solo se cierran con saldo 0.
- Perfil: nombres y apellidos por separado, cada uno de 3 a 60 letras (`027`; el nombre completo lo arma la base y no se escribe). Desde la `035` (E9-T4), el teléfono con la regla y el mensaje de la ficha (celular de 10 dígitos que empieza en `09` o fijo de 9 con el código de provincia (`02`–`07`); vacío está permitido); se revisa solo si cambia. La foto la pone `poner_foto_perfil` (`012`).
- Cuentas: `existe_cuenta` (`030`) y `estado_correo` (`036`, E9-T5: `'sin_cuenta'`, `'pendiente'` o `'confirmada'`) leen `auth.users` para las pantallas de acceso. Son `security definer` y solo las ejecuta la clave de servicio: con la clave pública o un token de usuario responden 42501.
- Cajas: desde la `029`, descripción de 20 a 300 caracteres, sin espacios de más. Desde la `034`, el nombre de 3 a 80 caracteres con letras (con tildes y ñ), números del 0 al 9, espacios, punto, guion, apóstrofo, `º`, `°` y `&`, y al menos 3 letras o números ("---" o "º°&" no pasan; "123" sí). Se quitan los espacios de los extremos, se juntan los repetidos y las tildes se guardan compuestas (NFC); los mensajes son los mismos del formulario y del backend. Cada dato se revisa al crear la caja o al cambiarlo: una caja antigua con un nombre o una descripción que no cumplen se edita sin tocarlos.

Una regla incumplida responde `400` con el mismo mensaje del formulario. El backend revisa antes lo que la base no ve, como los tres decimales (una columna `numeric(12,2)` los redondea sin avisar) o un plazo con decimales.

El prepago (en pantalla, "pago adelantado") solo se acepta con el crédito al día; ver "Pago adelantado por monto". El abono sí se acepta en un crédito `vencido`.

### Rechazo de solicitudes de crédito (E9-T2, migraciones 032 y 033)

- `032` agrega el valor `rechazado` al enum `estado_credito` (va sola: un valor nuevo de un enum no se usa en la misma transacción que lo crea).
- `033` agrega a `creditos` las columnas `rechazado_en` (fecha de Ecuador), `rechazado_por` y `motivo_rechazo`. Nadie las escribe a mano: `authenticated` no tiene permiso sobre ellas.
- `public.rechazar_solicitud_credito(p_caja, p_credito, p_motivo)`, todo o nada: exige el rol tesorero (o coordinador), la caja operable, que el crédito sea de la caja y esté `pendiente`, y un motivo de 10 a 300 caracteres sin contar los espacios de los extremos.
- El trigger `validar_credito` revisa lo mismo para cualquiera, también dentro de las funciones con permisos propios: solo `pendiente → rechazado`, con motivo, fecha y quién; una rechazada no vuelve a ningún estado y su rechazo no se cambia.
- La rechazada conserva su número. No cuenta como deuda ni como pendiente en ningún lado (resumen, Reportes, campana, panel del administrador, salida) y no impide eliminar la caja: `requisitos_eliminar_caja` solo cuenta las `pendiente`, `activo` y `vencido`.
- El socio dueño ve la fecha y el motivo (el RLS de `creditos` ya le deja ver lo suyo); los demás socios no ven la fila.

### Fondos de caja (T18, migración 014)

Dinero de la organización para sus actividades, aparte del que se presta. Cada caja crea sus fondos con nombre; cada uno tiene su saldo, sus depósitos y sus retiros. Los movimientos no se relacionan con socios. Los fondos no cuentan en el "disponible en caja" de Reportes (`en_caja`), que es el dinero para prestar. Los ve y los maneja el tesorero o el coordinador.

| Ruta                                              | Permiso                 | Cuerpo y respuesta                                                                                          |
| ------------------------------------------------- | ----------------------- | ----------------------------------------------------------------------------------------------------------- |
| `GET /api/cajas/:cajaId/fondos`                   | `datos.ver`             | `{ fondos: [{ id, nombre, descripcion, saldo, activo, created_at }], total }`, abiertos primero              |
| `POST /api/cajas/:cajaId/fondos`                  | `fondos.gestionar`      | `{ nombre, descripcion? }` → `201 { fondo }`                                                                |
| `PUT /api/cajas/:cajaId/fondos/:fondoId`          | `fondos.gestionar`      | `{ nombre, descripcion? }` → `{ fondo }`                                                                    |
| `PUT /api/cajas/:cajaId/fondos/:fondoId/estado`   | `fondos.gestionar`      | `{ activo: boolean }` → `{ fondo }`. Cerrar pide saldo 0; un fondo cerrado se puede abrir de nuevo         |
| `GET /api/cajas/:cajaId/fondos/:fondoId/movimientos` | `datos.ver`          | `{ fondo, movimientos: [{ id, tipo, monto, saldo_anterior, saldo_posterior, descripcion, fecha, created_at }] }`, el más reciente primero |
| `POST /api/cajas/:cajaId/fondos/:fondoId/deposito`, `/retiro` | `movimientos.registrar` | `{ monto, descripcion }` → `201 { movimiento, saldo_anterior, saldo_posterior }`                |

Reglas (en la base): nombre de 3 a 60 caracteres, único en la caja sin importar mayúsculas (`409`); descripción del fondo de hasta 200; monto mayor que 0 con hasta dos decimales; descripción del movimiento obligatoria, de 3 a 200 caracteres; un retiro no supera el saldo (`400`); un fondo cerrado no recibe movimientos (`409`). Nadie escribe un saldo ni un movimiento a mano, y los movimientos no se editan ni se borran. Prueba: `backend/pruebas/fondos.sql`.

### Reparto de intereses por ciclo (T23, migración 017)

El coordinador elige cómo se reparte el interés del ciclo actual: **diferenciada** (según el saldo de cada socio, mes a mes; la de siempre) o **equitativa** (el interés de cada mes en partes iguales entre los socios activos que ya habían ingresado ese mes). El tipo de un ciclo es el de la fila más reciente de `repartos_ciclo` con inicio igual o anterior al suyo; sin filas, diferenciada. Cambiarlo no toca los ciclos anteriores.

Cada socio recibe su total del ciclo redondeado hacia abajo al centavo. Los centavos que sobran se pasan a un fondo una sola vez por ciclo, cuando ya cerró.

| Ruta                                                     | Permiso            | Cuerpo y respuesta                                                                                                                         |
| -------------------------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /api/cajas/:cajaId/reparto`                         | `caja.ver`         | `{ configurado, tipo, ciclo: { numero, label, inicio, fin } \| null }`, el tipo del ciclo actual                                           |
| `PUT /api/cajas/:cajaId/reparto`                         | `caja.configurar`  | `{ tipo: 'equitativa' \| 'diferenciada' }` → `{ message, tipo }`. Caja bloqueada: `409`                                                     |
| `GET /api/cajas/:cajaId/reportes/distribucion-interes?ciclo=` | `reportes.generar` | Agrega `tipo`; cada mes, `participantes` y `parte` (equitativa, si no `null`); `validacion.sobrante` (centavos que sobran) y `validacion.diferencia` (interés que nadie pudo recibir: meses sin socios o sin ahorro; `cuadra` es `diferencia = 0`); `sobrante_registrado: { monto, fondo, fecha } \| null` |
| `POST /api/cajas/:cajaId/reportes/sobrante`              | `fondos.gestionar` | `{ ciclo, fondo_id }` → `201 { message, sobrante: { monto, fecha } }`. El monto lo calcula el backend con el mismo reparto                   |

Reglas del sobrante (en la base, `pasar_sobrante_a_fondo`): el ciclo tiene que haber cerrado (`400`); el monto es mayor que 0 y no pasa de un centavo por socio (`400`); una segunda vez en el mismo ciclo, `409`; el depósito lo hace `registrar_movimiento_fondo`, así que un fondo cerrado responde `409`. El movimiento lleva la descripción «Centavos que sobraron del reparto de intereses del ciclo dd/mm/aaaa – dd/mm/aaaa». Prueba: `backend/pruebas/reparto.sql`.

### Reportes por las fechas del ciclo (T24, migración 018)

- **Socios del ciclo:** `distribucion-interes` incluye a los socios que estuvieron en el ciclo: ingresaron hasta su fin y no habían salido antes de su inicio, aunque hoy estén inactivos. Cada socio trae `activo` y `fecha_salida`. En la equitativa recibe los meses en que estuvo; el mes en que entró y el mes en que salió cuentan enteros. Desde la migración `020` se usan sus **periodos de membresía** (`periodos_socio`): quien salió y volvió cuenta en los meses de cada periodo y no en los que estuvo fuera. Desde T5, quien salió con liquidación en el ciclo trae `interes_entregado: true`: hasta el mes de su salida recibe exactamente lo que se le entregó (el detalle mes a mes guardado en la liquidación) y el resto del interés de esos meses se reparte entre los demás; lo cobrado después ya no le toca.
- **Fecha de salida:** `socios.fecha_salida` la pone la base al desactivar la ficha (hoy) y la quita si vuelve a activarse. Nadie la escribe a mano. Prueba: `backend/pruebas/salida.sql`.
- **Saldos al corte:** `estado-caja` mide todo a `corte`: el fin del ciclo si ya cerró, hoy si está en curso. Devuelve `corte` y `ciclo.cerrado`. Al corte se calculan:
  - ahorros = suma de los movimientos hasta esa fecha;
  - por cobrar = saldo de cada crédito desembolsado hasta el corte, tomado de su último pago hasta esa fecha (`saldo_despues`), o `monto_total` si no había pagado;
  - interés cobrado hasta el corte;
  - disponible = ahorros + interés − por cobrar.
- **Mora:** solo se calcula en el ciclo en curso; en uno cerrado, `creditos.en_mora` es 0.
- **Lo que faltó por cobrar (T25):** `estado-caja` devuelve `falta_por_cobrar: { total, interes, cuotas, creditos }`. Es lo que no se había pagado al corte de las cuotas que vencieron dentro del ciclo; en uno en curso, solo las que vencieron antes de hoy. Usa el mismo análisis de cuotas que la mora, con los pagos hasta el corte.

### Pago adelantado por monto (T30, migración 013)

`GET …/pagos/proxima-cuota` trae `adelanto`:

- `{ disponible: true, maximo, cuotas: [{ numero_cuota, falta_capital, interes }] }`: las cuotas que se pueden adelantar, de la última a la primera, y el capital que suman.
- `{ disponible: false, motivo }`: por qué no. Pasa con el crédito no `activo`, con cuotas vencidas, con la cuota de este mes sin pagar, o cuando solo queda la próxima cuota.

`POST …/pagos/prepago { monto }` adelanta ese capital. El backend lo reparte desde la última cuota hacia atrás. Una cuota cubierta entera queda pagada y se condona su interés (`es_prepago`). La cuota que queda a medias recibe un pago de solo capital y conserva su interés completo: el interés es fijo cada mes. La próxima cuota por pagar no se adelanta; se paga en su mes.

Respuesta `201`: `{ pagos, capital_pagado, interes_condonado, cuotas_adelantadas: [6, 5], cuota_a_medias: { numero_cuota, capital } | null, saldo_pendiente, credito_pagado }`.

Errores `400`: el monto no es mayor que 0 o tiene más de dos decimales; el monto supera el máximo ("Se pueden adelantar hasta $X de capital."); o el `motivo` de `proxima-cuota`.

`registrar_pago_adelantado` registra todas las partes juntas, o ninguna. Además revisa que quien lo pide sea tesorero, que la caja sea operable y el crédito `activo`, que ninguna cuota venza este mes o antes, que no se repita una cuota y que el saldo no haya cambiado.

Las pruebas `backend/pruebas/aislamiento.sql` y `backend/pruebas/validacion.sql` se corren en el SQL Editor de Supabase y no dejan rastro. Lo mismo las de la Etapa 7: `liquidacion.sql` (salida con liquidación), `salida.sql` (fecha de salida), `reactivar.sql` (reactivar una ficha) y `eliminar_caja.sql` (eliminar la caja y quitarla de la lista). Cada una termina con un error a propósito que trae el resumen, por ejemplo "ELIMINAR CAJA: 28 de 28 casos pasan", y deshace todo lo que creó.

---

## 1. Auth — `/api/auth`

### POST /api/auth/register

Crea un usuario nuevo en Supabase Auth. Con "Confirm email" activado en Supabase, la cuenta no entra hasta abrir el enlace del correo, que vuelve a `${FRONTEND_URL}/login`. Si el correo ya tiene una cuenta confirmada responde 409 (desde el 3 dic, por decisión del usuario; ver abajo).

- Auth: No
- Body: `{ email, password, nombres, apellidos }`. La contraseña: al menos 8 caracteres, con letras y números (`utils/contrasena.js`). Nombres y apellidos (Etapa 8, T1): obligatorios, solo letras, espacios, apóstrofo y guion, de 3 a 60 caracteres cada uno (`utils/nombres.js`); van en los metadatos de `signUp` y `handle_new_user` los copia al perfil (migración `027`)
- 201: `{ message, confirmacion_pendiente, user: { id, email } }`; `confirmacion_pendiente` es `true` cuando no se abrió sesión y hay que confirmar el correo
- 429: `{ error }` si Supabase limita el envío de correos
- 503: `{ error }` si el servidor de correo no pudo enviar el enlace (Supabase deshace la cuenta)
- 400: `{ error, campo? }` si faltan campos, los nombres o apellidos no cumplen la regla (`campo: "nombres"` o `"apellidos"`), la contraseña no cumple la política (`campo: "password"`) o Supabase rechaza el registro por otra causa: entonces el mensaje es general y en español ("No pudimos crear la cuenta…"), y el texto de Supabase queda en el registro del servidor (E9-T5)
- 409: `{ error: 'Ya existe una cuenta con este correo', campo: 'email', codigo: 'correo_registrado' }` si el correo ya tiene una cuenta confirmada (Supabase no envía nada en ese caso). Con una cuenta sin confirmar responde 201 y llega otro enlace.

### POST /api/auth/login

Inicia sesión y devuelve el JWT de sesión.

- Auth: No
- Body: `{ email, password }`
- 200: `{ message, token, user: { id, email } }`
- 400: `{ error }` si faltan campos
- 401: `{ error, campo: 'email', codigo: 'correo_sin_cuenta' }` si el correo no tiene cuenta ("No hay ninguna cuenta con este correo"), o `{ error, campo: 'password', codigo: 'contrasena_incorrecta' }` si la cuenta existe y la contraseña no es la correcta. Lo decide la función `existe_cuenta` (migración `030`, solo con la clave de servicio). Si esa consulta falla: `{ error: 'El correo o la contraseña no son correctos' }`, sin código.
- 403: `{ error, codigo: 'correo_sin_confirmar' }` si la contraseña es correcta pero el correo no se confirmó
- 403: `{ error, codigo: 'cuenta_bloqueada', motivo, bloqueada_en }` si la contraseña es correcta pero la cuenta está bloqueada; no se entrega el token

### POST /api/auth/resend-confirmation

Reenvía el correo de confirmación de registro (el enlace vuelve a `${FRONTEND_URL}/login`). Desde E9-T5 (C-01, opción A) dice en qué estado está el correo, con la función `estado_correo` (migración `036`, solo con la clave de servicio).

- Auth: No
- Body: `{ email }`
- 200: `{ message: 'Te enviamos otro enlace', enviado: true }` si la cuenta está sin confirmar y el enlace salió. Si la consulta del estado falla, se intenta el envío y responde `{ message, enviado: false }`, sin afirmar que salió
- 400: `{ error }` sin correo, o "No pudimos enviarte el correo. Revisa el correo y vuelve a intentarlo" si Supabase rechaza el envío por otra causa
- 404: `{ error: 'No hay ninguna cuenta con este correo', campo: 'email', codigo: 'correo_sin_cuenta' }`
- 409: `{ error: 'Este correo ya está confirmado. Inicia sesión', codigo: 'correo_confirmado' }`, sin llamar a Supabase
- 429: `{ error }` si se pidieron demasiados correos seguidos
- 503: `{ error }` si el servidor de correo no pudo enviarlo

### POST /api/auth/confirm

Confirma el correo de una cuenta nueva con el `token_hash` del enlace del correo (Etapa 8, T12). La página `/confirmar` lo llama cuando la persona pulsa "Confirmar mi correo", no al abrirse, para que un escáner de correo no gaste el enlace. Ver `correos/README.md`.

- Auth: No
- Body: `{ token_hash }`
- 200: `{ message }`
- 400: `{ error, codigo: 'enlace_vencido' }` si falta, venció o ya se usó
- 429: `{ error }` si hubo demasiados intentos seguidos

### POST /api/auth/reset-password

Pone una contraseña nueva con el `token_hash` del correo de recuperación (Etapa 8, T12). La contraseña se valida antes de usar el enlace: si no cumple, el enlace sigue sirviendo.

- Auth: No
- Body: `{ token_hash, password }`
- 200: `{ message }`
- 400: `{ error, campo: 'password' }` si la contraseña no cumple la política; `{ error, codigo: 'enlace_vencido' }` si el enlace falta, venció o ya se usó
- 429: `{ error }` si hubo demasiados intentos seguidos
- 500: `{ error }` si no se pudo guardar

### POST /api/auth/forgot-password

Envía el correo para cambiar la contraseña (el enlace lleva a `${FRONTEND_URL}/reset-password`). Desde E9-T5 (C-01, opción A) dice si el correo no tiene cuenta, con `estado_correo` (migración `036`); si esa consulta falla, se intenta el envío igual. Nunca devuelve el texto de Supabase: queda en el registro del servidor.

- Auth: No
- Body: `{ email }`
- 200: `{ message: 'Correo de recuperación enviado' }`
- 400: `{ error }` sin correo, o "No pudimos enviarte el correo. Revisa el correo y vuelve a intentarlo" si Supabase lo rechaza por otra causa
- 404: `{ error: 'No hay ninguna cuenta con este correo', campo: 'email', codigo: 'correo_sin_cuenta' }`; no se envía nada
- 429: `{ error }` si se pidieron demasiados correos seguidos
- 503: `{ error: 'No pudimos enviarte el correo. Intenta de nuevo en unos minutos' }` si el servidor de correo falló

### POST /api/auth/update-password

Actualiza la contraseña del usuario autenticado (requiere token, incluyendo el token de recuperación recibido por correo).

- Auth: Sí (Bearer token)
- Body: `{ password }` (al menos 8 caracteres, con letras y números)
- 200: `{ message }`
- 400: `{ error, campo? }` si la contraseña no cumple la política o es igual a la actual (`campo: "password"`), o "No se pudo cambiar la contraseña. Vuelve a intentarlo" si Supabase rechaza el cambio por otra causa (su texto queda en el registro del servidor, E9-T5)
- 401: `{ error: 'Tu sesión expiró. Vuelve a iniciar sesión' }` si la sesión no pudo establecerse

### POST /api/auth/change-password

Cambia la contraseña con la sesión abierta, desde el menú de la cuenta (Etapa 8, T5). Pide la actual: una sesión abierta en un equipo prestado no basta. La actual se comprueba iniciando sesión con ella; la nueva la pone la clave de servicio y la sesión de quien la cambia sigue abierta.

- Auth: Sí (Bearer token)
- Body: `{ actual, nueva }` (`nueva`: al menos 8 caracteres, con letras y números, y distinta de la actual)
- 200: `{ message }`
- 400: `{ error, campo }`: falta la actual o no es correcta (`campo: "actual"`); la nueva no cumple la política o es igual a la actual (`campo: "nueva"`)
- 429: `{ error }` demasiados intentos seguidos

---

## 2. Perfiles — `/api/profiles`

Todas requieren Auth (Bearer token).

### GET /api/profiles/me

Devuelve el perfil del usuario autenticado, el estado de su cuenta y si administra DOMUS.

- 200: `{ profile, estado_cuenta: { estado, motivo, desde }, es_admin_sistema }`
- `estado`: `'activa'` (correo confirmado y sin bloqueo). Los otros dos estados, `'pendiente'` (correo sin confirmar) y `'bloqueada'` (con `motivo` y `desde`), no llegan aquí porque esas cuentas no pasan la autenticación; se ven en el login y en el panel de administración. Desde la Etapa 8 (T4) el estado es solo de la persona: ya no hay `'inactiva'` por no tener caja ni `cajas_activas`; las cajas están en `GET /api/cajas/mis-cajas`.

- `profile`: `{ id, nombres, apellidos, nombre, telefono, foto_url }`. `nombre` es el nombre completo, que arma la base con nombres y apellidos (columna generada, migración `027`). `foto_url` es un enlace firmado a la foto de perfil, válido por una hora, o `null` si no hay foto (T17).
- 404: `{ error: 'Perfil no encontrado' }`

### PUT /api/profiles/me

Actualiza el perfil propio.

- Body (al menos uno): `{ nombres?, apellidos?, telefono? }`. La foto va por `PUT /me/foto`; un `foto_url` o un `nombre` en el cuerpo se ignoran.
  - `telefono`: la misma regla de la ficha (E9-T4): celular de 10 dígitos que empieza en `09` o fijo de 9 con el código de provincia (`02`–`07`); vacío está permitido. Se guarda solo con dígitos. Como en la base, se revisa solo si cambia: un teléfono de antes que no cumple no impide cambiar los nombres.
- 200: `{ message, profile }`
- 400: `{ error, campo: "telefono" }` si el teléfono no cumple la regla ("Usa un celular de 10 dígitos (09…) o un fijo de 9 con el código de provincia"); `{ error }` si no se envía ningún campo o si los nombres o los apellidos no son válidos (lo dice la base)

### PUT /api/profiles/me/foto · DELETE /api/profiles/me/foto

Pone, cambia o quita la foto de perfil (T17). La ven la cuenta y quienes comparten una caja con ella.

- Body del PUT: la imagen tal cual, con `Content-Type: image/jpeg`, `image/png` o `image/webp`, hasta 2 MB. El frontend la reduce antes a 512 px.
- 200: `{ message, foto_url }`. Después del DELETE, `foto_url` es `null`.
- 400: `{ error }` si no es una imagen válida; 413 si pesa más de 2 MB

Se guarda en el bucket privado `perfiles`, en `{cuenta}/{uuid}.jpg`. `poner_foto_perfil` (migración 012) comprueba que la ruta sea de la cuenta y que el archivo exista, y devuelve la ruta anterior. El backend borra la foto anterior: cada cuenta tiene una sola.

---

## 3. Cajas — `/api/cajas`

Todas requieren Auth (Bearer token).

### GET /api/cajas/mis-cajas

Lista las cajas a las que pertenece el usuario, junto con su rol en cada una. Incluye las bloqueadas y, desde T11, las eliminadas: se entran solo a consultar hasta que cada miembro las quite de su lista.

- 200: `{ cajas: [{ id, nombre, descripcion, rol, politicas_aceptadas, estado, estado_motivo, estado_cambiado_en, foto_url }], creacion }`. `estado` es `activa`, `bloqueada` o `eliminada`; `estado_cambiado_en`, cuándo se bloqueó o se eliminó.
- `politicas_aceptadas`: si aceptó la versión vigente de las políticas de esa caja (HU-S04).
- `foto_url`: enlace firmado de la foto de la caja, válido por una hora, o `null` (T17). Todos los enlaces se firman en una sola llamada.

### GET /api/cajas/:cajaId/foto · PUT /api/cajas/:cajaId/foto · DELETE /api/cajas/:cajaId/foto

La foto de la caja (T17).

- GET: permiso `caja.ver` (todo miembro). 200: `{ foto_url }`, firmado por una hora, o `null`.
- PUT y DELETE: permiso `caja.configurar` (coordinador), con la caja activa. El cuerpo del PUT es la imagen, igual que en `PUT /api/profiles/me/foto` (hasta 2 MB).
- 200: `{ message, foto_url }`
- 403: `{ error: 'Solo el coordinador cambia la foto de la caja' }`, cuando Storage la rechaza
- 409: `{ error: 'La caja no admite registros nuevos' }`

Se guarda en el bucket privado `cajas`, en `{caja}/{uuid}.jpg`. `poner_foto_caja` (migración 012) la revisa igual que la de perfil, y el backend borra la anterior.

### POST /api/cajas

Crea una caja con su periodo (asistente `/cajas/nueva`). El creador queda registrado como `coordinador` y se guarda su aceptación de las políticas de uso en `aceptaciones_politicas` (migración `002`).

- Body: `{ nombre, descripcion, fecha_fundacion, mes_inicio_ciclo, duracion_ciclo?, politicas_version }`
  - `nombre`: obligatorio, de 3 a 80 caracteres con letras (con tildes y ñ), números del 0 al 9, espacios, punto, guion, apóstrofo, `º`, `°` y `&`, y al menos 3 letras o números ("---" o "º°&" no pasan; "123" sí). Se quitan los espacios de los extremos, se juntan los repetidos y las tildes se guardan compuestas (NFC). La misma regla y los mismos mensajes en el formulario, aquí y en la base (E9-T3, migración `034`). `descripcion`: obligatoria, de 20 a 300 caracteres (Etapa 8, T7; también la revisa la base, migración `029`).
  - `fecha_fundacion`: `AAAA-MM-DD`, no posterior a hoy. `mes_inicio_ciclo`: entero 1–12. `duracion_ciclo`: entero 1–24, 12 si no se envía. Misma validación que `PUT /configuracion-ciclo`.
  - `politicas_version`: la versión de las políticas que se aceptó; tiene que ser la vigente (`utils/politicas.js`).
- 201: `{ message, caja: { id, nombre, descripcion, fecha_fundacion, mes_inicio_ciclo, duracion_ciclo, rol }, ciclo_actual }`
- 400: `{ error, campo? }`; `campo` es `nombre` o `descripcion` cuando el fallo es de ese campo. Con una versión de políticas que no es la vigente, también `politicas_version` con la vigente
- 500: `{ error }` (si falla el registro del miembro o de la aceptación, la caja creada se borra)

### POST /api/cajas/:cajaId/politicas

Registra la aceptación de las políticas de uso de la caja (HU-S04). Aceptar dos veces no duplica la fila.

- Rol mínimo: `socio`
- Body: `{ version }`, que tiene que ser la vigente (`utils/politicas.js`)
- 201: `{ version, aceptada_en }` (200 si ya estaba aceptada)
- 400: `{ error, version }` si la versión no es la vigente

### GET /api/cajas/:cajaId/resumen

Devuelve el detalle de la caja, el rol del usuario y un resumen de indicadores (miembros, socios, saldo total en ahorros, créditos activos, saldo pendiente, últimas 5 transacciones). Rol mínimo: `tesorero` (permiso `datos.ver`).

- 200: `{ caja, rol, resumen: { totalMiembros, totalSocios, saldoTotal, creditosActivos, creditosEnMora, saldoPendiente }, transaccionesRecientes }`. `creditosActivos` y `saldoPendiente` cuentan los créditos `activo` y `vencido` (desembolsados y sin terminar de pagar); `creditosEnMora`, los que de esos tienen una cuota vencida sin pagar. Las `transaccionesRecientes` son las cinco de fecha más reciente (`fecha`, el día del movimiento; migración 015).
- 403: `{ error: 'Sin acceso a esta caja' }`

### PUT /api/cajas/:cajaId

Edita el nombre, la descripción o los dos. Lo usa Configuración → "Editar nombre y descripción" (E9-T9), que solo ve el coordinador de una caja activa y envía solo lo que cambió. Cada dato se revisa solo si se envía: una caja con un nombre o una descripción antiguos que no cumplen la regla puede cambiar el otro sin tocarlos.

- Rol mínimo: `coordinador`
- Body (al menos uno): `{ nombre?, descripcion? }`. `nombre` con la regla de `POST /cajas` (un nombre vacío se rechaza, no se ignora); `descripcion` de 20 a 300 caracteres. Los dos se limpian como en `POST /cajas`
- 200: `{ message, caja }`
- 400: `{ error, campo }` con `campo` `nombre` o `descripcion`; `{ error }` si no se envía ningún campo. Si la base rechaza el dato (029 o 034), su mensaje también va con su `campo`
- 403: `{ error: 'Tu rol no permite esta acción en esta caja' }`
- 409: `{ error: 'La caja no admite cambios' }` en una caja bloqueada o eliminada (el RLS de la `004` tampoco deja cambiarla)

### GET /api/cajas/:cajaId/configuracion-credito

Reglas de crédito de la caja: la tasa de interés anual (Etapa 10, T2; migración `037`) y el monto máximo (Etapa 6, T12; migración `008`).

- Rol mínimo: `socio` (permiso `caja.ver`): todos los miembros saben cuánto se puede pedir y a qué tasa
- 200: `{ tasa_interes, monto_maximo_credito }`. `tasa_interes`: número de 0,01 a 100 (12 por defecto). `monto_maximo_credito`: número, o `null` si la caja no tiene límite

### PUT /api/cajas/:cajaId/configuracion-credito

Cambia la tasa de interés anual de la caja, el monto máximo de un crédito o los dos.

- Rol mínimo: `coordinador` (permiso `caja.configurar`)
- Body (al menos uno): `{ tasa_interes?: number, monto_maximo_credito?: number | null }`. La tasa va de 0,01 a 100, con hasta dos decimales. `null` quita el límite del monto; un número tiene que ser mayor que 0 y con hasta dos decimales.
- 200: `{ message, tasa_interes, monto_maximo_credito }`
- 400: `{ error }` si no se envía ningún campo; `{ error, campo }` con `campo` `tasa_interes` o `monto_maximo_credito` si el dato no es válido
- La base aplica las dos reglas en cada solicitud nueva (`POST /creditos`): la solicitud lleva la tasa de la caja, y por encima del monto máximo responde 400 con "El monto máximo de crédito de esta caja es $1.500,00". Los créditos ya solicitados conservan su tasa.

### POST /api/cajas/:cajaId/quitar-de-mi-lista

Quita de "Mis cajas" una caja eliminada (Etapa 7, T11; `quitar_caja_eliminada`, migración `026`): desactiva la propia membresía. Los datos de la caja y el acceso de los demás miembros no cambian.

- Permiso `caja.ver` (todo miembro)
- 200: `{ message }`
- 409: la caja no está eliminada (de una caja que opera se sale con la liquidación o lo quita el coordinador).

### GET /api/cajas/:cajaId/eliminacion

Lo que falta para eliminar la caja (Etapa 7, T9; `requisitos_eliminar_caja`, migración `024`).

- Rol mínimo: `coordinador`
- 200: `{ creditos, cuentas_con_saldo, ahorros, fondos_con_saldo, saldo_fondos, socios_activos, puede_eliminar }`. `creditos` cuenta los pendientes, activos y vencidos; `puede_eliminar` es que todo esté en 0.

### POST /api/cajas/:cajaId/eliminar

Elimina la caja (Etapa 7, T9; `eliminar_caja`, migración `024`). No borra nada: la caja pasa a `eliminada`, con quién y cuándo (`eliminada_por`, `estado_cambiado_en`), sus códigos de invitación se desactivan y nadie registra nada más en ella. La base vuelve a comprobar los requisitos con la caja bloqueada para escritura.

- Rol mínimo: `coordinador`
- Body: `{ nombre }`, el nombre de la caja escrito como confirmación (se compara sin espacios al inicio ni al final).
- 200: `{ message, caja: { id, nombre, estado, estado_cambiado_en } }`
- 400: falta el nombre o no coincide.
- 409: queda algún socio activo, crédito pendiente o en curso, ahorro o fondo con saldo (el mensaje dice cuál); la caja ya está eliminada o la bloqueó la administración de DOMUS.

### GET /api/cajas/:cajaId/ciclos

Los ciclos de la caja desde su fundación hasta el actual, calculados al leer (`utils/ciclos.js`); no se guardan. **El ciclo 1 es el que contiene la fecha de fundación**, con cualquier duración (E9-T1): la cuadrícula arranca en el mes de inicio y se descartan los ciclos que terminan antes de la fundación.

- Permiso `caja.ver` (todo miembro)
- 200: `{ configurado: true, config: { fecha_fundacion, mes_inicio_ciclo, duracion_ciclo }, ciclos, ciclo_actual }`. Cada ciclo: `{ numero, inicio, fin, meses: ['AAAA-MM', …], label, cerrado, actual }`; `label` como `"abr 2026 – mar 2027"`. `ciclo_actual` es el que contiene hoy
- 200 sin periodo: `{ configurado: false, ciclos: [], ciclo_actual: null, mensaje: 'El periodo de la caja aún no está configurado' }`
- 404: `{ error: 'Caja no encontrada' }`

### PUT /api/cajas/:cajaId/configuracion-ciclo

Fija el periodo de la caja (HU-C03): fecha de fundación, mes en que empieza cada ciclo y duración. La misma validación que `POST /api/cajas` (`validarConfigCiclo`).

- Rol mínimo: `coordinador` (permiso `caja.configurar`)
- Body: `{ fecha_fundacion: 'AAAA-MM-DD', mes_inicio_ciclo: 1–12, duracion_ciclo?: 1–24 }` (12 si no se envía). La fecha no puede ser posterior a hoy
- 200: `{ message, ciclos, ciclo_actual }`, ya con la configuración nueva
- 400: `{ error }`: "Indica la fecha en que se fundó la caja", "La fecha de fundación no es válida (AAAA-MM-DD)", "La fecha de fundación no puede ser posterior a hoy", "El mes de inicio debe estar entre 1 y 12" o "La duración debe estar entre 1 y 24 meses"
- En una caja bloqueada o eliminada el RLS de la `004` no deja cambiar la fila, pero sin error: la ruta responde 200 con los ciclos calculados y la caja queda igual (lo mismo `PUT /configuracion-credito`; ver Hallazgos en `ESTADO.md`).

### GET /api/cajas/:cajaId/reparto · PUT /api/cajas/:cajaId/reparto

El tipo de reparto de intereses del ciclo actual (T23). Cuerpos, respuestas y reglas en "Reparto de intereses por ciclo", al comienzo.

- GET: permiso `caja.ver`. 200: `{ configurado, tipo, ciclo }`; sin periodo, `{ configurado: false, tipo: 'diferenciada', ciclo: null }`
- PUT: rol mínimo `coordinador` (permiso `caja.configurar`). Body `{ tipo: 'equitativa' | 'diferenciada' }`; 200 `{ message, tipo }`

### POST /api/cajas/unirse

El usuario se une a una caja mediante un código de invitación. Quien fue removido de la caja vuelve a entrar con el rol del código nuevo. Si existe un socio en la caja con el mismo email (sin distinguir mayúsculas) y sin `user_id` vinculado, se vincula automáticamente.

- Body: `{ codigo }`
- 200: `{ message, socioVinculado, caja: { id, nombre, rol } }`
- 400: `{ error }` si falta el código o ya es miembro activo
- 404: `{ error: 'Código inválido o expirado' }`

---

## 4. Socios — `/api/cajas/:cajaId/socios`

Todas requieren Auth. Roles mínimos indicados por endpoint.

### GET /api/cajas/:cajaId/socios

Lista los socios de la caja, ordenados por apellido.

- Rol mínimo: `tesorero` (permiso `datos.ver`: el socio no ve los datos de los demás)
- 200: `{ socios }`
- 403: `{ error: 'Sin acceso a esta caja' }`

### GET /api/cajas/:cajaId/socios/:socioId

Detalle de un socio.

- Rol mínimo: `tesorero` (permiso `datos.ver`: el socio no ve los datos de los demás)
- 200: `{ socio }`
- 404: `{ error: 'Socio no encontrado' }`

### POST /api/cajas/:cajaId/socios

Registra un nuevo socio.

- Rol mínimo: `tesorero`
- Body: `{ nombre, apellido, cedula, telefono?, email?, direccion?, fecha_ingreso? }`
- 201: `{ message, socio }`
- `telefono`: celular de 10 dígitos que empieza en `09` o fijo de 9 con el código de provincia (`02`–`07`); vacío está permitido. Lo revisa el backend antes de la base (E9-T4) y se guarda solo con dígitos.
- 400: `{ error }` si faltan campos requeridos, la cédula ya existe en la caja o un dato no cumple las reglas de la ficha (ver "Reglas de los datos en la base"); `{ error, campo: "telefono" }` si es el teléfono

### PUT /api/cajas/:cajaId/socios/:socioId

Actualiza datos del socio.

- Rol mínimo: `tesorero`
- Body (al menos uno): `{ nombre?, apellido?, cedula?, telefono?, email?, direccion? }`. `telefono` con la regla de `POST`; si es el mismo que ya tenía la ficha, no se revisa (fichas antiguas)
- 200: `{ message, socio }`
- 400: `{ error }` si no se envían campos o un dato no cumple las reglas de la ficha; `{ error, campo: "telefono" }` si es el teléfono

### DELETE /api/cajas/:cajaId/socios/:socioId

Desactiva (soft delete) un socio.

- Rol mínimo: `coordinador`
- 200: `{ message: 'Socio desactivado correctamente' }`

### POST /api/cajas/:cajaId/socios/:socioId/reactivar

Reactiva a un socio que salió (Etapa 7, T8). Llegan sus datos revisados y la dirección escrita de nuevo. La base borra la fecha de salida y abre un periodo nuevo desde hoy (migraciones `018` y `020`); sus cuentas siguen cerradas hasta que se reabran. Si vuelve a usar DOMUS, entra a la caja con un código de invitación.

- Rol mínimo: `coordinador`. Desde la migración `023`, la base también exige el coordinador para cambiar el estado de una ficha, en los dos sentidos.
- Body: `{ nombre, apellido, cedula, telefono?, email?, direccion }`
- 200: `{ message, socio }`
- 400: faltan nombre, apellido o cédula; falta la dirección (`campo: "direccion"`); el teléfono no cumple la regla de `POST` y no es el que ya tenía (`campo: "telefono"`); la cédula es de otra ficha de la caja.
- 404: la ficha no existe. 409: la ficha ya está activa.

### GET /api/cajas/:cajaId/socios/:socioId/correcciones-ingreso

Correcciones de la fecha de ingreso del socio, la más reciente primero (Etapa 6, T14; migración `009`).

- Rol mínimo: `tesorero` (permiso `datos.ver`)
- 200: `{ correcciones: [{ id, fecha_anterior, fecha_nueva, motivo, corregido_por_nombre, creado_en }] }`

### POST /api/cajas/:cajaId/socios/:socioId/correcciones-ingreso

Corrige la fecha de ingreso. Es la única forma de cambiarla: `PUT /socios/:id` no la toca y la base no deja editar la columna.

- Rol mínimo: `coordinador` (permiso `socios.corregir_ingreso`)
- Body: `{ fecha_ingreso: 'AAAA-MM-DD', motivo }`
- 201: `{ message, id, fecha_anterior, fecha_ingreso }`
- 400: fecha mal escrita, motivo de menos de 10 caracteres, fecha futura, la misma fecha, o fecha nueva anterior al inicio del ciclo en curso ("La fecha nueva cae en un ciclo cerrado. Usa una fecha desde el 01/01/2026")
- 404: la ficha no es de esta caja
- 409: la fecha actual ya está en un ciclo cerrado (se usó para repartir intereses), o la caja está bloqueada
- La base (`corregir_fecha_ingreso`) cambia la fecha y registra la corrección en `correcciones_fecha_ingreso` en una sola transacción. Sin periodo configurado no hay ciclos cerrados.

---

## 5. Cuentas de ahorro — `/api/cajas/:cajaId/cuentas`

Todas requieren Auth.

### GET /api/cajas/:cajaId/cuentas

Lista todas las cuentas de ahorro de la caja, con datos del socio.

- Rol mínimo: `tesorero` (permiso `datos.ver`: el socio no ve los datos de los demás)
- 200: `{ cuentas }`

### GET /api/cajas/:cajaId/cuentas/mias

Las cuentas del usuario en esta caja ("Mis ahorros"). El servidor busca su ficha de socio: la vinculada a su cuenta o, si no hay, la que tiene su mismo correo sin distinguir mayúsculas, que queda vinculada.

- Rol mínimo: `socio`
- 200: `{ vinculado: true, socio: { id, nombre, apellido }, cuentas }` o `{ vinculado: false, cuentas: [] }`

### GET /api/cajas/:cajaId/cuentas/:cuentaId

Detalle de una cuenta y sus transacciones.

- Rol mínimo: `socio`, solo para sus propias cuentas (una ajena responde 404); `tesorero` y `coordinador`, cualquiera
- 200: `{ cuenta, transacciones }`. Cada transacción trae `fecha`, el día del movimiento (migración 015: hoy al registrarlo, el del Excel al importarlo), y `created_at`, cuándo se registró. Ordenadas por `fecha` y luego `created_at`, la más reciente primero.
- 404: `{ error: 'Cuenta no encontrada' }`

### GET /api/cajas/:cajaId/cuentas/socio/:socioId

Cuentas de un socio específico.

- Rol mínimo: `tesorero` (permiso `datos.ver`: el socio no ve los datos de los demás)
- 200: `{ cuentas }`

### POST /api/cajas/:cajaId/cuentas

Abre una nueva cuenta de ahorro (saldo inicial 0, número de cuenta autogenerado `CA-####`).

- Rol mínimo: `tesorero`
- Body: `{ socio_id }`
- 201: `{ message, cuenta }`
- 400: `{ error: 'Elige el socio' }`
- 404: `{ error: 'Socio no encontrado en esta caja' }`

### POST /api/cajas/:cajaId/cuentas/:cuentaId/deposito

Registra un depósito y actualiza el saldo. Lleva la foto del comprobante (ver 8.1).

- Rol mínimo: `tesorero`
- Body: `{ monto, comprobante, descripcion? }`
- 200: `{ message, transaccion, saldo_anterior, saldo_posterior }`
- 400: `{ error }` si el monto es inválido o la cuenta no está activa
- 404: `{ error: 'Cuenta no encontrada' }`

### POST /api/cajas/:cajaId/cuentas/:cuentaId/retiro

Registra un retiro, validando saldo suficiente. Lleva la foto del comprobante (ver 8.1).

- Rol mínimo: `tesorero`
- Body: `{ monto, comprobante, descripcion? }`
- 200: `{ message, transaccion, saldo_anterior, saldo_posterior }`
- 400: `{ error }` si el monto es inválido, la cuenta no está activa, o el saldo es insuficiente
- 404: `{ error: 'Cuenta no encontrada' }`

### PUT /api/cajas/:cajaId/cuentas/:cuentaId/estado

Cambia el estado de la cuenta.

- Rol mínimo: `coordinador`
- Body: `{ estado }` — uno de `activa | cerrada | suspendida`
- 200: `{ message, cuenta }`
- 400: `{ error: 'Estado inválido' }`, o la cuenta tiene saldo y se pidió cerrarla (`DM400`: "Para cerrar la cuenta, el saldo tiene que estar en 0…"). Al cerrarla, la base pone `fecha_cierre` en hoy.
- 409: se pidió reabrir una cuenta cerrada y la ficha del titular está inactiva (`DM409`, migración `019`).

El detalle (`GET /:cuentaId`) trae `socios.activo`, para que la pantalla sepa si se puede reabrir.

---

## 6. Miembros de la caja — `/api/cajas/:cajaId/miembros`

Todas requieren Auth.

### GET /api/cajas/:cajaId/miembros

Lista los miembros de la caja con perfil y email.

- Rol mínimo: `tesorero` (permiso `datos.ver`: el socio no ve los datos de los demás)
- 200: `{ miembros: [{ id, rol, activo, created_at, profiles, email }] }`

### PUT /api/cajas/:cajaId/miembros/:userId

Cambia el rol de un miembro.

- Rol mínimo: `coordinador`
- Body: `{ nuevoRol }` — uno de `coordinador | tesorero | socio`
- 200: `{ message, miembro }`
- 400: `{ error: 'Rol inválido' }` o `{ error: 'No puedes cambiar tu propio rol' }`

### DELETE /api/cajas/:cajaId/miembros/:userId

Remueve (desactiva) a un miembro.

- Rol mínimo: `coordinador`
- 200: `{ message: 'Miembro removido correctamente' }`
- 400: `{ error: 'No puedes removerte a ti mismo' }`

### POST /api/cajas/:cajaId/miembros/invitaciones

Genera un código de invitación (8 caracteres, expira en 7 días). Desactiva cualquier código anterior sin usar.

- Rol mínimo: `coordinador`
- Body: `{ rolInvitado? }` (default `'socio'`)
- 201: `{ message, codigo, expira, rol }`

### GET /api/cajas/:cajaId/miembros/invitaciones

Devuelve el código de invitación activo (no usado, no expirado) más reciente de la caja.

- Rol mínimo: `coordinador`
- 200: `{ invitacion }` (o `null` si no hay ninguno activo)

---

## 7. Créditos — `/api/cajas/:cajaId/creditos`

Todas requieren Auth.

### GET /api/cajas/:cajaId/creditos

Lista los créditos de la caja con datos del socio.

- Rol mínimo: `tesorero` (permiso `datos.ver`: el socio no ve los datos de los demás)
- 200: `{ creditos }`. Cada crédito trae `mora`, calculada al leer (no se guarda): `{ cuotas_vencidas, monto_vencido, desde }` si tiene al menos una cuota vencida sin pagar, o `null` si está al día o no está en curso. Una cuota vence el último día de su mes y está vencida desde el mes siguiente; `desde` es el vencimiento de la más antigua. Solo los créditos `activo` o `vencido` pueden estar en mora.
- `estado` es el de la base: `pendiente`, `activo`, `pagado`, `vencido` o `rechazado` (desde la `032`; final, ver "Rechazo de solicitudes de crédito"). La mora no es un estado: un crédito `activo` puede estar en mora.
- Una solicitud rechazada trae `rechazado_en`, `rechazado_por` y `motivo_rechazo`; en las demás van en `null`.
- `numero`: 1, 2, 3… dentro de la caja, en el orden de solicitud (migración `007`). Lo asigna la base al registrar la solicitud; lo que se envíe se ignora y después no se cambia. La tabla de amortización (`GET /creditos/:id/amortizacion`) también lo devuelve en `credito.numero`.

### GET /api/cajas/:cajaId/creditos/mios

Los créditos y solicitudes del usuario en esta caja ("Mis créditos", T27). La ficha se busca como en `GET /cuentas/mias`.

- Rol mínimo: `socio`
- 200: `{ vinculado: true, creditos }` (con `mora` como en el listado, sin datos del socio) o `{ vinculado: false, creditos: [] }`

### GET /api/cajas/:cajaId/creditos/:creditoId

Detalle de un crédito y sus pagos asociados.

- Rol mínimo: `socio`, solo para sus propios créditos (uno ajeno responde 404, igual que uno que no existe); `tesorero` y `coordinador`, cualquiera (T27). El RLS ya esconde lo ajeno; la ruta lo comprueba también
- 200: `{ credito, pagos }`; `credito.mora` como en el listado. En una solicitud rechazada, `credito.rechazado_por_nombre` es el nombre de quien la rechazó, o `null` si ya no comparte la caja con quien consulta
- 404: `{ error: 'Crédito no encontrado' }`

`GET /creditos/:creditoId/amortizacion` y `GET /creditos/:creditoId/pagos/proxima-cuota` siguen la misma regla: el socio, solo en sus propios créditos. Registrar pagos, solicitar y aprobar sigue siendo del tesorero.

### GET /api/cajas/:cajaId/creditos/:creditoId/amortizacion

La tabla de amortización con lo pagado en cada cuota (`utils/amortizacion.js`).

- Permiso `caja.ver`: el socio, solo en sus propios créditos (uno ajeno responde 404); el tesorero y el coordinador, cualquiera
- 200: `{ credito: { id, numero, socio, monto_solicitado, tasa_interes, plazo_meses, monto_total, interes_total, estado, saldo_pendiente, fecha_desembolso }, tabla, resumen }`
  - `tabla`: una fila por cuota, `{ numero_cuota, capital, interes, cuota, saldo_restante, fecha_vencimiento, capital_pagado, interes_pagado, falta_capital, falta_interes, interes_condonado, pagada, parcial, vencida, es_prepago, fecha_pago, movimientos, abonos, tiene_abonos, es_fraccionada }`. `movimientos` son los pagos de esa cuota (`{ monto, capital, interes, es_abono, es_prepago, motivo, fecha_pago }`)
  - `resumen`: `{ capital_pagado, interes_pagado, interes_condonado, cuotas_pagadas, cuotas_vencidas, cuotas_totales, total_abonos }`
- 404: `{ error: 'Crédito no encontrado' }`

### GET /api/cajas/:cajaId/creditos/socio/:socioId

Créditos de un socio específico.

- Rol mínimo: `tesorero` (permiso `datos.ver`: el socio no ve los datos de los demás)
- 200: `{ creditos }`, con `mora` como en el listado

### POST /api/cajas/:cajaId/creditos

Crea una solicitud de crédito (estado `pendiente`) con la tasa de interés de la caja (`GET /configuracion-credito`), que pone la base (migración `037`). Calcula `monto_total` con interés simple anual proporcional al plazo, y `cuota_mensual`.

- Rol mínimo: `tesorero`
- Body: `{ socio_id, monto_solicitado, plazo_meses }`. Desde la Etapa 10 la tasa no se envía; si llega `tasa_interes`, se ignora
- 201: `{ message, credito }`
- 400: `{ error }` con el dato que falta o no cumple las reglas
- 404: `{ error: 'Socio no encontrado en esta caja' }`

### PUT /api/cajas/:cajaId/creditos/:creditoId/aprobar

Aprueba una solicitud pendiente con la foto del desembolso (038, obligatoria; ver 8.1): fija fecha de desembolso/vencimiento y pasa a estado `activo`. Lo hace `aprobar_credito`; un trigger impide aprobar con un `update` directo.

- Rol mínimo: `tesorero`
- Body: `{ comprobante, fecha_desembolso? }` (default: hoy)
- 200: `{ message, credito }` (con `comprobante_desembolso`)
- 400: `{ error: 'Falta la foto del comprobante' }`, la foto no vale (ver 8.1) o `{ error: 'Sólo se pueden aprobar solicitudes pendientes' }`
- 404: `{ error: 'Crédito no encontrado' }`

### GET /api/cajas/:cajaId/creditos/:creditoId/desembolso/comprobante

Enlace firmado para ver la foto del desembolso (038). Permiso `caja.ver`: el socio, solo la de sus propios créditos. 200 `{ url, vence_en: 300 }`; 404 si el crédito no existe o no tiene foto.

### PUT /api/cajas/:cajaId/creditos/:creditoId/rechazar

Rechaza una solicitud pendiente con un motivo (E9-T2). Queda `rechazado` con la fecha de hoy y quién la rechazó; ya no se aprueba ni recibe pagos. El socio dueño ve la fecha y el motivo en "Mis créditos". Llama a `rechazar_solicitud_credito` (migración `033`).

- Rol mínimo: `tesorero` (permiso `creditos.rechazar`, el mismo nivel que aprobar)
- Body: `{ motivo }`, de 10 a 300 caracteres sin contar los espacios de los extremos
- 200: `{ message: 'Solicitud rechazada', credito }`
- 400: `{ error: 'Escribe el motivo del rechazo (al menos 10 caracteres)', campo: 'motivo' }` o `{ error: 'El motivo del rechazo tiene como máximo 300 caracteres', campo: 'motivo' }`
- 404: `{ error: 'Solicitud no encontrada' }` (no existe, es de otra caja o no hay permiso)
- 409: `{ error: 'Solo se rechaza una solicitud pendiente' }` (activa, pagada o ya rechazada) o `{ error: 'La caja no admite cambios' }` (bloqueada o eliminada)

### PUT /api/cajas/:cajaId/creditos/:creditoId/estado

Marca un crédito desembolsado como `vencido` o lo devuelve a `activo`. Aprobar va por `/aprobar`, rechazar por `/rechazar` y `pagado` lo pone el último pago. La mora no es un estado: se calcula al leer.

- Rol mínimo: `coordinador` (permiso `creditos.cambiar_estado`)
- Body: `{ estado }`: `activo` o `vencido`
- 200: `{ message: 'Estado actualizado', credito }`
- 400: `{ error: 'El estado no es válido' }` con cualquier otro valor; la base rechaza además un cambio que no sea `activo ↔ vencido` (migración `005`)

---

## 8. Pagos — `/api/cajas/:cajaId/creditos/:creditoId/pagos`

Todas requieren Auth. Los pagos de un crédito, por cuota (tabla `pagos_credito`). Cada pago se registra con su saldo de crédito en una sola transacción (`registrar_pago_credito` o `registrar_pago_adelantado`); si otro pago cambió el saldo mientras tanto, responde 409 ("El crédito cambió mientras se registraba el pago. Vuelve a intentarlo."). La cuota que se paga es siempre la primera que debe algo, con la misma regla del detalle (`analizarEstadoCredito`, `utils/amortizacion.js`). La fecha del pago es la de hoy en Ecuador.

### GET /api/cajas/:cajaId/creditos/:creditoId/pagos

Los pagos del crédito, por número de cuota.

- Rol mínimo: `tesorero` (permiso `datos.ver`). El socio ve los pagos de sus créditos en el detalle (`GET /creditos/:creditoId`)
- 200: `{ pagos }`: las filas de `pagos_credito` (`numero_cuota`, `monto_pagado`, `monto_capital`, `monto_interes`, `saldo_antes`, `saldo_despues`, `fecha_pago`, `comprobante`, …)

### POST /api/cajas/:cajaId/creditos/:creditoId/pagos

Paga la cuota corriente: completa, solo el capital o solo el interés que le falta.

- Rol mínimo: `tesorero` (permiso `movimientos.registrar`)
- Body: `{ tipo_pago, comprobante }`: `comprobante` es la ruta de la foto ya subida (ver 8.1). `tipo_pago`: `completo` (lo que falte de los dos; también si no se envía), `solo_capital` o `solo_interes`. El monto no se envía: lo calcula el servidor
- 201: `{ message, pago, desglose: { cuota, capital, interes, total }, saldo_pendiente, credito_pagado }`
- 400: `{ error }`: "Este crédito ya está pagado", "Solo se registran pagos de créditos activos" (pendiente o rechazado), "Todas las cuotas ya están pagadas", "El capital de la cuota N ya está pagado", "El interés de la cuota N ya está pagado" o "No hay nada pendiente por pagar en esta cuota"
- 404: `{ error: 'Crédito no encontrado' }`
- 409: el saldo cambió (ver arriba) o la caja no admite registros nuevos

### GET /api/cajas/:cajaId/creditos/:creditoId/pagos/proxima-cuota

Cuánto falta de la cuota corriente, las cuotas atrasadas y si se puede adelantar.

- Permiso `caja.ver`: el socio, solo en sus propios créditos (uno ajeno responde 404)
- 200: `{ pendiente: true, numero_cuota, total_cuotas, es_ultima, fecha_vencimiento, vencida, falta_capital, falta_interes, falta_total, cuotas_vencidas: [{ numero_cuota, fecha_vencimiento, falta_total }], adelanto }`. `adelanto` en "Pago adelantado por monto", al comienzo
- 200 sin cuotas por pagar: `{ pendiente: false, mensaje }` ("Crédito pagado por completo" o "No hay cuotas pendientes")
- 404: `{ error: 'Crédito no encontrado' }`

### POST /api/cajas/:cajaId/creditos/:creditoId/pagos/abono

Abono parcial de monto libre a la cuota corriente: primero al capital y lo que sobra al interés. Se acepta también en un crédito `vencido`.

- Rol mínimo: `tesorero` (permiso `movimientos.registrar`)
- Body: `{ monto, motivo, comprobante }`. `monto` mayor que 0 con hasta dos decimales y no mayor que lo que falta de la cuota
- 201: `{ message, pago, aplicado: { cuota, capital, interes, total }, resta_en_cuota: { capital, interes, total }, saldo_pendiente, credito_pagado }`
- 400: `{ error }`: "El monto debe ser mayor a 0", "El monto admite hasta dos decimales", "Escribe el motivo del abono", "Solo se puede abonar a un crédito activo", "No hay cuotas pendientes" o "El abono excede lo pendiente de la cuota N ($X). Usa el pago completo de cuota."
- 404: `{ error: 'Crédito no encontrado' }`
- 409: el saldo cambió o la caja no admite registros nuevos

### POST /api/cajas/:cajaId/creditos/:creditoId/pagos/prepago

Pago adelantado por monto (en pantalla, "Registrar pago adelantado"; T30). Reglas, respuesta y errores en "Pago adelantado por monto", al comienzo.

- Rol mínimo: `tesorero` (permiso `movimientos.registrar`)
- Body: `{ monto, comprobante }`. Una sola foto para todo el adelanto: queda en cada pago que lo forma
- 201: `{ pagos, capital_pagado, interes_condonado, cuotas_adelantadas, cuota_a_medias, saldo_pendiente, credito_pagado }`
- 400: monto no válido, mayor que el máximo, o el `motivo` de `proxima-cuota`. 404: el crédito no existe

---

## 8.1 Comprobantes (foto de un movimiento de dinero)

**Desde la Etapa 11 (migración `038`) la foto es obligatoria y va antes que el dinero.** Llevan foto: depósito y retiro de ahorro, pago de cuota, abono, pago adelantado, depósito y retiro de un fondo, aprobación de un crédito (desembolso) y la salida de un socio cuando mueve dinero (`pide_comprobante` en la vista previa). No la llevan la importación desde Excel ni el traspaso del sobrante del ciclo a un fondo.

1. El frontend sube la foto con `POST /api/cajas/:cajaId/comprobantes?carpeta=…` y recibe `{ ruta }`.
2. Manda el registro con `comprobante: ruta` en el JSON de siempre.
3. La función de la base la valida con `private.validar_comprobante` y guarda todo junto. Sin foto válida no se registra nada.

Errores de la foto (400): `Falta la foto del comprobante` (no vino; lo responde ya el backend), `La foto no corresponde a este registro` (otra caja, otro socio u otro fondo), `La foto no se encuentra` o `Esta foto ya está en otro registro` (por ejemplo, un doble envío). Si el registro responde con cualquier error (400, 404, 409…), el backend borra la foto con la clave de servicio, salvo que algún registro ya la use (`borrarComprobante`, `utils/comprobantes.js`).

### POST /api/cajas/:cajaId/comprobantes

Sube la foto antes de registrar el dinero.

- Rol mínimo: `tesorero` (permiso `movimientos.registrar`). La caja tiene que estar activa.
- Query: `carpeta=socio:<uuid>` (ahorro, pagos, desembolso y liquidación: el socio del registro) o `carpeta=fondo:<uuid>` (movimientos de un fondo). La ruta la arma el backend: `{caja}/{socio}/{uuid}.jpg` o `{caja}/fondos/{fondo}/{uuid}.jpg`.
- Body: la imagen tal cual, como abajo (JPEG, PNG o WebP, hasta 5 MB).
- 201: `{ ruta }`
- 400: `{ error: 'Indica de quién es la foto' }` o la imagen no vale. 403: Storage la rechaza. 404: `Socio no encontrado` o `Fondo no encontrado` en esta caja. 413: pesa más de 5 MB.

### Fotos de registros viejos

Los registros anteriores a la `038` pueden no tener foto, y se quedan así. Se les puede agregar una después:

La foto se guarda en el bucket privado `comprobantes`, en `{caja}/{socio}/{uuid}.jpg` (migración 010). Se sube con el token de la persona, así que las políticas del bucket deciden quién puede. Luego `adjuntar_comprobante` (migración 011) la une al registro: comprueba que la ruta sea de esa caja y ese socio, que el archivo exista y que el registro aún no tenga foto. La columna `comprobante` de `transacciones` y `pagos_credito` guarda la ruta.

### POST /api/cajas/:cajaId/cuentas/:cuentaId/movimientos/:movimientoId/comprobante

### POST /api/cajas/:cajaId/creditos/:creditoId/pagos/:pagoId/comprobante

Guardan la foto de un depósito o retiro, o de un pago (cuota, pago adelantado o abono).

- Rol mínimo: `tesorero` (permiso `movimientos.registrar`). La caja tiene que estar activa.
- Body: la imagen tal cual, no en JSON. Lleva `Content-Type: image/jpeg`, `image/png` o `image/webp`, y pesa hasta 5 MB. El frontend la reduce antes a JPEG de 1600 px por el lado mayor.
- 201: `{ message: 'Comprobante guardado', comprobante: true }`
- 400: `{ error }` si el tipo no es de imagen, el cuerpo está vacío o los primeros bytes no corresponden al tipo
- 403: `{ error: 'No tienes permiso para subir comprobantes en esta caja' }`, cuando Storage lo rechaza
- 404: `{ error: 'Movimiento no encontrado' }` o `{ error: 'Pago no encontrado' }`
- 409: `{ error: 'Este movimiento ya tiene su comprobante' }`; también `La caja no admite registros nuevos`
- 413: `{ error: 'La foto pesa más de 5 MB. Toma otra o redúcela.' }`

Si la base rechaza la unión después de subir, el backend borra esa foto recién subida con la clave de servicio, para que no queden archivos sueltos.

### GET /api/cajas/:cajaId/cuentas/:cuentaId/movimientos/:movimientoId/comprobante · GET /api/cajas/:cajaId/creditos/:creditoId/pagos/:pagoId/comprobante

Devuelven un enlace firmado para ver la foto.

- Permiso `caja.ver`. El tesorero ve los comprobantes de toda la caja; el socio, solo los de sus propias cuentas y créditos (lo deciden el RLS y la política del bucket).
- 200: `{ url, vence_en: 300 }`. El enlace vale 5 minutos.
- 404: `{ error: 'Este registro no tiene comprobante' }`, o el registro no se encuentra

---

## 8.2 Importación desde Excel — `/api/cajas/:cajaId/importar`

El frontend lee la plantilla y revisa el archivo (T21); aquí llegan las filas ya convertidas. La base (`importar_excel`, migración 016) vuelve a revisar todo y guarda todo o nada. Las reglas están en el encabezado de la migración.

### POST /api/cajas/:cajaId/importar/:modulo

`:modulo` es `socios`, `ahorros`, `creditos` o `fondos`.

- Permiso: el mismo que registrar a mano (`socios.gestionar`, `movimientos.registrar` o `fondos.gestionar`). La caja tiene que estar activa y tener fecha de fundación.
- Body (hasta 4 MB, más que el límite general): `{ filas: [...], simular?: boolean }`. Con `simular: true` la base hace la importación entera y la deshace: es la vista previa, con los saldos y números que quedarían de verdad.
- Filas, todas con `fila` (la de Excel, para los mensajes) y fechas `aaaa-mm-dd`:
  - socios: `{ cedula, nombre, apellido, fecha_ingreso, telefono, email, direccion }`
  - ahorros: `{ cedula, fecha, tipo: 'deposito' | 'retiro', monto, descripcion }`
  - fondos: `{ fondo, fecha, tipo, monto, descripcion }` (el nombre del fondo; si no existe, se crea)
  - creditos: `{ referencia, cedula, monto, tasa_interes, plazo_meses, fecha_desembolso, pagos: [{ fila, fecha, capital, interes }] }`
- 200 (simulacro) o 201: `{ simulado, ... }` con, según el módulo:
  - `socios: n`
  - `cuentas: [{ socio, numero_cuenta, nueva, movimientos, saldo_antes, saldo_despues }]`
  - `fondos: [{ fondo, nuevo, movimientos, saldo_antes, saldo_despues }]`
  - `creditos: [{ referencia, numero, socio, monto, estado, pagos, capital_pagado, interes_pagado, interes_condonado, saldo_pendiente }]`
- 400: `{ error }` con la hoja, la fila y la columna del primer problema, por ejemplo `Movimientos, fila 3 (Monto): El 01/06/2024 la cuenta de Ana Pérez tiene $100,50: no alcanza para retirar $200,00`. No se guarda nada.
- 404: módulo desconocido, o la caja no es de la persona. 409: `La caja no admite registros nuevos`.
- 413: `{ error: 'El archivo tiene demasiados datos (más de 4 MB). Divídelo en partes.' }`

Los pagos importados quedan con `es_importado = true` en `pagos_credito`.

---

## 9. Administración del sistema — `/api/admin`

Solo para las cuentas de la tabla `administradores_sistema` (`verifyToken` + `requiereAdminSistema`). No depende de ninguna caja.

### GET /api/admin/acuerdo

Versión vigente del acuerdo de confidencialidad (HU021) y si esta cuenta la aceptó.

- 200: `{ version, aceptado, aceptado_en }`

### POST /api/admin/acuerdo

Registra la aceptación del acuerdo (HU-S03). Aceptar dos veces no duplica la fila.

- Body: `{ version }`, que tiene que ser la vigente (`utils/confidencialidad.js`)
- 201: `{ version, aceptado_en }` (200 si ya estaba aceptada)
- 400: `{ error, version }` si la versión no es la vigente

Todas las demás rutas de `/api/admin` exigen la versión vigente aceptada; sin ella responden `403 { error, codigo: 'acuerdo_pendiente', version }`.

### GET /api/admin/cajas

Cada caja con su estado, fundación, ciclo vigente y conteos, sin montos (HU019, HU-S01). Las eliminadas no se listan.

- 200: `{ cajas: [{ id, nombre, creada_en, fecha_fundacion, ciclo_vigente, estado, estado_motivo, estado_cambiado_en, miembros, socios, creditos_vigentes }] }`. `estado`: `activa` o `bloqueada`; `estado_motivo` solo con `bloqueada`. `ciclo_vigente`: el ciclo en curso, como `"abr 2026 – mar 2027"`, o `null` sin fecha de fundación. `miembros`: cuentas con acceso activo; `socios`: fichas activas; `creditos_vigentes`: en estado `pendiente`, `activo` o `vencido`.

### POST /api/admin/cajas/:id/bloqueo · POST /api/admin/cajas/:id/restablecimiento

Bloquea o restablece una caja (HU020) y lo anota en la bitácora, en la misma transacción (`admin_estado_caja`, migración 006). Una caja bloqueada se sigue leyendo, pero nadie registra nada en ella, ni su coordinador puede desbloquearla (migración 004). Sus miembros ven el motivo en Mis cajas y dentro de la caja.

- Body: `{ motivo }`, de 10 a 500 caracteres
- 201 (bloqueo) / 200 (restablecimiento): `{ caja: { id, estado, estado_motivo, estado_cambiado_en } }`
- 400: motivo inválido (`campo: 'motivo'`) · 404: la caja no existe · 409: ya estaba bloqueada, no estaba bloqueada o fue eliminada

### GET /api/admin/cuentas

Cada cuenta de Supabase Auth con su estado, sus cajas y su rol en cada una.

- 200: `{ cuentas: [{ id, correo, nombre, creada_en, ultimo_ingreso, es_admin_sistema, cajas: [{ caja_id, nombre, rol }], estado, motivo, desde }] }`. `estado`: `pendiente`, `activa` o `bloqueada` (sin `inactiva` desde la Etapa 8, T4: las cajas de cada cuenta van en `cajas`); `motivo` y `desde` solo con `bloqueada`.

### POST /api/admin/cuentas/:id/bloqueo

Bloquea una cuenta (HU-S02) y lo anota en la bitácora. Si la bitácora falla, el bloqueo se deshace.

- Body: `{ motivo }`, de 10 a 500 caracteres
- 201: `{ bloqueo: { motivo, bloqueada_en } }`
- 400: motivo inválido (`campo: 'motivo'`), la propia cuenta o la de otro administrador
- 404: la cuenta no existe · 409: ya estaba bloqueada

### POST /api/admin/cuentas/:id/restablecimiento

Quita el bloqueo y lo anota en la bitácora. Si la bitácora falla, el bloqueo vuelve.

- Body: `{ motivo }`, de 10 a 500 caracteres
- 200: `{ message }` · 400: motivo inválido · 404: la cuenta no existe · 409: no estaba bloqueada

### GET /api/admin/bitacora

Las últimas 200 acciones, la más reciente primero: bloqueos y restablecimientos, y aceptaciones del acuerdo de confidencialidad (HU021, T28).

- 200: `{ registros: [{ id, accion, cuenta_id, cuenta_correo, caja_id, caja_nombre, motivo, version, fecha, admin_correo }] }`. `accion`: `bloquear` o `restablecer` (sobre una cuenta: `cuenta_correo`) o `bloquear_caja` o `restablecer_caja` (sobre una caja: `caja_nombre`, el nombre al momento de la acción), o `aceptar_acuerdo` (`version` aceptada, `motivo` null, `admin_correo` es quien aceptó).
- Las aceptaciones se leen de `aceptaciones_confidencialidad` al consultar, no se copian a `bitacora_administracion`: salen también las de antes de T28.

---

## Salida de un socio — `/api/cajas/:cajaId/socios/:socioId/salida`

### GET /api/cajas/:cajaId/socios/:socioId/salida

Vista previa de la liquidación de salida (Etapa 7, T3). No cambia nada; el cálculo está en `utils/liquidacion.js`.

- Rol mínimo: `tesorero`
- 200: `{ socio, cuentas, ahorros, interes, creditos, deuda, solicitudes, neto, pide_comprobante, puede_salir, impedimentos }`
  - `pide_comprobante`: la salida mueve dinero (ahorros, interés o deuda), así que pide la foto de la liquidación firmada (038).
  - `cuentas`: `[{ id, numero_cuenta, estado, saldo }]`; `ahorros` es la suma de sus saldos.
  - `interes`: `{ ciclo: { numero, label, inicio, fin }, tipo, monto, por_mes }`, lo que le toca del reparto del ciclo actual hasta hoy (el mismo cálculo de Reportes, `utils/repartoCiclo.js`), menos lo que ya se le entregó si salió antes en el mismo ciclo; `por_mes` es su detalle mes a mes en centavos exactos, que la liquidación guarda para fijarlo (T5). `null` si la caja no tiene configurado su periodo.
  - `creditos`: cada crédito en curso con `{ id, numero, capital_pendiente, interes_vencido, cuotas_vencidas, interes_condonado, deuda }`. `deuda` = capital pendiente + interés de las cuotas vencidas; `interes_condonado` es el de las cuotas que aún no vencen, que no se cobra.
  - `solicitudes`: créditos sin aprobar `[{ id, numero, monto }]`; se anulan al registrar la salida.
  - `neto` = ahorros + interés − deuda.
  - `socio.pierde_acceso`: su cuenta de usuario entra hoy a la caja; al salir pierde el acceso (migración `022`).
  - `impedimentos`: `[{ codigo, mensaje }]`, con `codigo` `inactivo` (la ficha ya salió), `propia` (es la ficha de quien consulta y quedan otros socios activos: su salida la registra otro coordinador; si es el último socio, no hay impedimento y `pierde_acceso` es false) o `deuda` (sus ahorros no cubren la deuda). `puede_salir` es que no haya ninguno.
- 404: la ficha no existe en la caja.

### POST /api/cajas/:cajaId/socios/:socioId/salida

Registra la salida (Etapa 7, T4). Si la salida mueve dinero (`pide_comprobante`), lleva la foto de la liquidación firmada (038): el PDF se descarga de la vista previa, se firma y se fotografía antes de registrar. Vuelve a calcular la liquidación en el servidor y, si el neto coincide con el que vio la pantalla, la registra toda junta con `registrar_salida` (migración `021`): paga cada crédito en curso (cuotas vencidas con su interés; las demás solo capital, con el interés condonado), anula las solicitudes sin aprobar, retira de sus cuentas primero lo que pagó los créditos y después lo que se le entrega, cierra las cuentas, desactiva la ficha (fecha de salida y fin de su periodo), le quita el acceso a la caja si entraba con su cuenta (migración `022`; vuelve con un código de invitación) y guarda la liquidación (`detalle.acceso_retirado`). Nadie registra su propia salida, salvo el último socio activo de la caja, que además conserva el acceso para poder eliminarla (migración `025`).

- Rol mínimo: `coordinador`
- Body: `{ neto_esperado, ahorros_entregados: true, interes_entregado: true, comprobante? }` (`comprobante` obligatorio si `pide_comprobante`)
- 201: `{ message, liquidacion }`, la fila de `liquidaciones` (`ahorros`, `interes`, `ciclo_*`, `tipo_reparto`, `deuda`, `interes_condonado`, `neto`, `detalle`, `fecha`, …)
- 400: falta marcar la lista (ahorros e interés entregados), o falta la foto o no vale (ver 8.1). La liquidación, los retiros y los pagos que crea guardan la ruta de la foto.
- 409: `{ error, liquidacion }` si no puede salir (el primer impedimento) o si la liquidación cambió desde la vista previa (`liquidacion` trae las cifras nuevas). La base también responde 409 si un saldo, un crédito o una solicitud cambió, o si el plan no cubre todo el capital pendiente.

Desde la migración `021`, `DELETE /socios/:socioId` (desactivar) responde 409 si la ficha tiene ahorros o créditos en curso: esa ficha sale con la liquidación. Desde T6 la pantalla ya no lo usa: toda salida va por la liquidación.

### GET /api/cajas/:cajaId/socios/:socioId/salida/liquidaciones

Historial de sus liquidaciones de salida (T6), la más reciente primero: una por cada vez que salió.

- Rol mínimo: `tesorero`
- 200: `{ liquidaciones: [{ id, fecha, ahorros, interes, deuda, interes_condonado, neto, ciclo_numero, tipo_reparto, detalle, created_at, comprobante }] }`

### GET /api/cajas/:cajaId/socios/:socioId/salida/liquidaciones/:liquidacionId/comprobante

Enlace firmado para ver la foto de la liquidación firmada (038). Rol mínimo `tesorero`. 200 `{ url, vence_en: 300 }`; 404 si la liquidación no existe o no tiene foto.

---

## Pendientes — `/api/cajas/:cajaId/pendientes`

### GET /api/cajas/:cajaId/pendientes

Lo que muestra la campana de la barra superior (T29). Se calcula al leer, con el token de la persona; no se guarda ni se marca como leído.

- Rol mínimo: `socio`
- 200: `{ solicitudes, mora, ciclo_por_cerrar, nuevos_miembros, mis_cuotas }`
  - Solo `tesorero` y `coordinador` (para el socio, `null`): `solicitudes` (créditos `pendiente`), `mora` (`{ creditos, cuotas, monto }` de los créditos en mora, o `null`), `ciclo_por_cerrar` (`{ numero, label, fin, dias }` si el ciclo actual cierra en 30 días o menos, o `null`) y `nuevos_miembros` (`{ total, sin_ficha, dias: 14 }`: miembros activos que entraron en los últimos 14 días y cuántos no tienen ficha vinculada, o `null`).
  - Para todos: `mis_cuotas`, la próxima cuota de cada crédito en curso de la ficha de quien consulta (`{ credito_id, numero, numero_cuota, fecha_vencimiento, falta_total, dias, vencidas, monto_vencido }`), la que vence antes primero. Sin ficha, `[]`.

---

## Fondos de caja — `/api/cajas/:cajaId/fondos`

Qué son, el cuerpo y la respuesta de cada ruta y sus reglas: "Fondos de caja", al comienzo. Todas requieren Auth y las ve el tesorero o el coordinador.

### GET /api/cajas/:cajaId/fondos

Los fondos de la caja, abiertos primero, y el total. Permiso `datos.ver`. 200: `{ fondos, total }`.

### POST /api/cajas/:cajaId/fondos

Crea un fondo. Permiso `fondos.gestionar`. Body `{ nombre, descripcion? }`; 201 `{ message, fondo }`. 409 si ya hay un fondo con ese nombre en la caja.

### PUT /api/cajas/:cajaId/fondos/:fondoId

Cambia el nombre o la descripción. Permiso `fondos.gestionar`. Body `{ nombre, descripcion? }`; 200 `{ message, fondo }`.

### PUT /api/cajas/:cajaId/fondos/:fondoId/estado

Cierra o abre un fondo. Permiso `fondos.gestionar`. Body `{ activo: boolean }`; 200 `{ message, fondo }`. Cerrar pide saldo 0 (400).

### GET /api/cajas/:cajaId/fondos/:fondoId/movimientos

El fondo y sus movimientos, el más reciente primero, con su `comprobante` (ruta o null). Permiso `datos.ver`. 200: `{ fondo, movimientos }`. 404 si el fondo no es de la caja.

### GET /api/cajas/:cajaId/fondos/:fondoId/movimientos/:movimientoId/comprobante

Enlace firmado para ver la foto de un movimiento del fondo (038). Permiso `datos.ver`. 200 `{ url, vence_en: 300 }`; 404 si no existe o no tiene foto.

### POST /api/cajas/:cajaId/fondos/:fondoId/deposito · POST /api/cajas/:cajaId/fondos/:fondoId/retiro

Un depósito o un retiro, con la foto del comprobante (038; ver 8.1, carpeta `fondo:<uuid>`). Permiso `movimientos.registrar`. Body `{ monto, descripcion, comprobante }`; 201 `{ message, movimiento, saldo_anterior, saldo_posterior }`. 400 si el retiro supera el saldo; 409 si el fondo está cerrado.

---

## Reportes — `/api/cajas/:cajaId/reportes`

Todas requieren Auth. Se calculan al leer por las fechas del ciclo: ver "Reparto de intereses por ciclo" y "Reportes por las fechas del ciclo", al comienzo. `?ciclo=N` elige el ciclo por su número (desde E9-T1, el ciclo 1 es el que contiene la fundación); sin él, el actual.

### GET /api/cajas/:cajaId/reportes/distribucion-interes

El interés del ciclo y cuánto le toca a cada socio, mes a mes.

- Rol mínimo: `tesorero` (permiso `reportes.generar`)
- 200: `{ caja: { id, nombre }, ciclo, ciclos_disponibles: [{ numero, label, cerrado, actual }], tipo, meses, por_socio, interes_total, tasa_acumulada, validacion, sobrante_registrado }`
  - `meses`: `[{ mes, capital_total, interes_mes, tasa_mes, participantes, parte, saldos, reparto }]`; `saldos` y `reparto` por id de socio
  - `por_socio`: `[{ socio_id, nombre, cedula, saldo_final, activo, fecha_salida, interes_entregado?, por_mes: [{ mes, interes }], interes_total }]`
- 400: `{ error: 'Configura el periodo de la caja antes de generar reportes' }`
- 404: `{ error: 'Caja no encontrada' }` o `{ error: 'Ciclo no encontrado' }`

### GET /api/cajas/:cajaId/reportes/estado-caja

El estado de la caja al corte del ciclo: el fin si ya cerró, hoy si está en curso.

- Rol mínimo: `tesorero` (permiso `reportes.generar`)
- 200: `{ ciclo: { numero, label, inicio, fin, cerrado }, corte, total_ahorros, interes_recaudado, capital_recuperado, interes_historico, por_cobrar, interes_condonado, en_caja, falta_por_cobrar: { total, interes, cuotas, creditos }, creditos: { total, activos, pagados, pendientes, vencidos, en_mora } }`
- 400 y 404: como `distribucion-interes`

### POST /api/cajas/:cajaId/reportes/sobrante

Pasa a un fondo los centavos que sobraron del reparto de un ciclo cerrado (T23). Reglas en "Reparto de intereses por ciclo".

- Rol mínimo: `tesorero` (permiso `fondos.gestionar`)
- Body: `{ ciclo, fondo_id }`
- 201: `{ message, sobrante: { monto, fecha } }`
- 400: `{ error }`: "Indica el ciclo y el fondo", "El sobrante se pasa cuando el ciclo ya cerró" o "En este ciclo no sobraron centavos". 409: ya se pasó en ese ciclo, o el fondo está cerrado

---

## Resumen de montaje de rutas (`server.js`)

Copiado de `server.js`, en su orden. Express prueba los montajes de arriba abajo: `salida` va antes que `socios` y `pagos` está dentro de `creditos/:creditoId`.

```
/api/cajas/:cajaId/importar                    → importacion.routes.js (con su propio límite de 4 MB, antes del general)
/api/auth                                      → auth.routes.js
/api/profiles                                  → profile.routes.js
/api/cajas                                     → cajas.routes.js
/api/cajas/:cajaId/socios/:socioId/salida      → salida.routes.js
/api/cajas/:cajaId/socios                      → socios.routes.js
/api/cajas/:cajaId/cuentas                     → ahorros.routes.js
/api/cajas/:cajaId/miembros                    → miembros.routes.js
/api/cajas/:cajaId/creditos                    → creditos.routes.js
/api/cajas/:cajaId/creditos/:creditoId/pagos   → pagos.routes.js
/api/cajas/:cajaId/reportes                    → reportes.routes.js
/api/cajas/:cajaId/fondos                      → fondos.routes.js
/api/cajas/:cajaId/pendientes                  → pendientes.routes.js
/api/cajas/:cajaId/comprobantes                → comprobantes.routes.js (foto antes del registro, 038)
/api/admin                                     → admin.routes.js
```

Para comprobar que este documento y el servidor coinciden: `node backend/pruebas/rutas_api.js` (E9-T7). Compara cada `router.METODO("…")` con los encabezados `###` de este archivo.

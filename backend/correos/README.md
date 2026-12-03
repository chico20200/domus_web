# Correos de DOMUS (Etapa 8, T12)

Supabase Auth envía dos correos: la confirmación del registro y la recuperación de la
contraseña. Sus plantillas no viven en el código: se pegan en el panel de Supabase.
Aquí está la versión que vale de cada una.

| Archivo | Plantilla en Supabase | Asunto |
| --- | --- | --- |
| `confirmar-registro.html` | Confirm signup | Confirma tu correo para empezar a usar DOMUS |
| `recuperar-contrasena.html` | Reset password | Cambia tu contraseña de DOMUS |

Las demás plantillas (Magic link, Invite user, Change email address, Reauthentication)
no se usan: DOMUS no entra con enlace mágico, no invita por correo (usa códigos) y no
permite cambiar el correo.

## Por qué el enlace lleva a una página de DOMUS

Los escáneres de correo (los "vínculos seguros" de Outlook, por ejemplo) abren cada
enlace antes que la persona. Con el enlace de siempre de Supabase (`{{ .ConfirmationURL }}`)
esa visita lo gasta: el 27 nov un escáner confirmó la cuenta de la tutora y su propio clic
recibió "Email link is invalid or has expired".

Ahora el correo lleva a DOMUS con el `token_hash`:

- `/confirmar?token_hash=…&type=email` muestra "Confirmar mi correo" y confirma al pulsarlo
  (`POST /api/auth/confirm`).
- `/reset-password?token_hash=…&type=recovery` muestra el formulario y usa el enlace al
  guardar la contraseña nueva (`POST /api/auth/reset-password`).

Un escáner abre la página, pero no pulsa botones. Los enlaces con el formato anterior
siguen funcionando, así que no hay corte mientras se cambian las plantillas.

## Pasos en el panel de Supabase

**Orden importante:** primero desplegar el backend y el frontend con T12. Si se cambian
las plantillas antes, los enlaces llevan a `/confirmar`, que todavía no existe.

### 1. URL del sitio

Authentication → URL Configuration:

- **Site URL:** `https://domus-online.netlify.app` (las plantillas arman el enlace con
  `{{ .SiteURL }}`).
- **Redirect URLs:** que estén `https://domus-online.netlify.app/login` y
  `https://domus-online.netlify.app/reset-password` (los usa el formato anterior).

### 2. SMTP propio con remitente "DOMUS"

Sin SMTP propio los correos salen de `noreply@mail.app.supabase.io`, con un límite de
pocos correos por hora para todo el proyecto, y a menudo caen en spam.

Authentication → Emails → SMTP Settings → Enable custom SMTP:

- **Sender email:** la dirección desde la que salen los correos.
- **Sender name:** `DOMUS`
- **Host, puerto, usuario y contraseña:** los del proveedor. Dos opciones gratuitas:
  - Gmail: host `smtp.gmail.com`, puerto `587`, usuario la cuenta de Gmail y como
    contraseña una "contraseña de aplicación" (Cuenta de Google → Seguridad → verificación
    en dos pasos activada → Contraseñas de aplicaciones). No la contraseña normal.
  - Brevo o Resend: crean un usuario SMTP desde su panel; piden verificar el dominio o la
    dirección del remitente.

Después, en Authentication → Rate Limits, el límite de correos por hora se puede subir
(con SMTP propio deja de valer el de Supabase).

### 3. Plantillas

Authentication → Emails → Templates:

1. **Confirm signup:** asunto `Confirma tu correo para empezar a usar DOMUS`; en el
   cuerpo (pestaña Source) pegar todo `confirmar-registro.html`.
2. **Reset password:** asunto `Cambia tu contraseña de DOMUS`; pegar
   `recuperar-contrasena.html`.

Guardar cada una.

### 4. Probar

1. Crear una cuenta con un correo de Outlook o Hotmail (el caso del escáner) y otra con
   Gmail. Revisar que llegue de "DOMUS", en español y sin marca de Supabase.
2. Abrir el enlace, pulsar "Confirmar mi correo": tiene que llevar al inicio de sesión
   con "Tu correo quedó confirmado".
3. "¿Olvidaste tu contraseña?" con una de esas cuentas: el enlace abre el formulario,
   se guarda la contraseña nueva y se entra con ella.
4. Abrir un enlace por segunda vez: tiene que decir que no es válido y ofrecer el camino.

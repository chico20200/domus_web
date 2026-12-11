// backend/routes/auth.routes.js
const express = require("express")
const router = express.Router()
const supabaseAuth = require("../config/supabaseAuth")
const supabaseAdmin = require("../config/supabaseAdmin")
const verifyToken = require("../middlewares/auth.middleware")
const { validarContrasena } = require("../utils/contrasena")
const { errorNombres, limpiarNombres } = require("../utils/nombres")
const { leerBloqueo, responderBloqueada } = require("../utils/cuentaSistema")

const CORREO_NO_ENVIADO =
  "No pudimos enviarte el correo de confirmación y la cuenta no se creó. Intenta de nuevo en unos minutos"
const CORREO_REGISTRADO = "Ya existe una cuenta con este correo"
const LIMITE_INTENTOS = "Demasiados intentos seguidos. Espera un minuto y vuelve a intentarlo."
const LIMITE_CORREOS =
  "Se enviaron demasiados correos seguidos. Espera un minuto y vuelve a intentarlo."
const CORREO_FALLO = "No pudimos enviarte el correo. Intenta de nuevo en unos minutos"
const CORREO_REVISAR = "No pudimos enviarte el correo. Revisa el correo y vuelve a intentarlo"
const SIN_CUENTA = {
  error: "No hay ninguna cuenta con este correo",
  campo: "email",
  codigo: "correo_sin_cuenta",
}

/** El límite de envíos de Supabase (un correo por minuto por dirección, y un tope por hora) */
const esLimite = (error) => error.code === "over_email_send_rate_limit" || error.status === 429
/** El servidor de correo (SMTP) rechazó el envío */
const esFalloSmtp = (error) => /sending .*email/i.test(error.message ?? "")

/**
 * En qué estado está la cuenta de un correo: "sin_cuenta", "pendiente" o "confirmada"
 * (036, E9-T5). Si la consulta falla devuelve null y cada ruta sigue sin saberlo, como antes.
 */
async function estadoCorreo(email) {
  const { data, error } = await supabaseAdmin.rpc("estado_correo", { p_correo: email })
  if (error || typeof data !== "string") {
    if (error) console.error("estado_correo:", error.code, error.message)
    return null
  }
  return data
}

// POST /api/auth/register
router.post("/register", async (req, res) => {
  const { email, password, nombres, apellidos } = req.body

  if (!email || !password) {
    return res.status(400).json({ error: "Escribe tu correo y tu contraseña" })
  }
  // Nombres y apellidos en dos campos desde el registro (Etapa 8, T1)
  for (const [campo, valor] of [
    ["nombres", nombres],
    ["apellidos", apellidos],
  ]) {
    const mensaje = errorNombres(valor, campo)
    if (mensaje) return res.status(400).json({ error: mensaje, campo })
  }
  const errorContrasena = validarContrasena(password)
  if (errorContrasena) return res.status(400).json({ error: errorContrasena, campo: "password" })

  // Con "Confirm email" activado en Supabase, signUp no abre sesión: manda el correo
  // con el enlace de activación, que vuelve a /login (HU-A01). Los nombres y apellidos
  // van en los metadatos; handle_new_user los copia al perfil (migración 027).
  const { data, error } = await supabaseAuth.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${process.env.FRONTEND_URL}/login`,
      data: { nombres: limpiarNombres(nombres), apellidos: limpiarNombres(apellidos) },
    },
  })

  if (error) {
    if (esLimite(error)) {
      return res.status(429).json({ error: LIMITE_CORREOS })
    }
    if (error.code === "weak_password") {
      return res.status(400).json({ error: "La contraseña es muy débil", campo: "password" })
    }
    if (error.code === "email_address_invalid") {
      return res.status(400).json({ error: "Revisa el correo", campo: "email" })
    }
    // El servidor de correo (SMTP) rechazó el envío: Supabase deshace la cuenta
    if (esFalloSmtp(error)) {
      return res.status(503).json({ error: CORREO_NO_ENVIADO })
    }
    if (error.code === "user_already_exists" || error.code === "email_exists") {
      return res
        .status(409)
        .json({ error: CORREO_REGISTRADO, campo: "email", codigo: "correo_registrado" })
    }
    // Lo que Supabase dice en inglés queda en el registro del servidor (E9-T5, O-03)
    console.error("register:", error.code ?? error.status, error.message)
    return res
      .status(400)
      .json({ error: "No pudimos crear la cuenta. Revisa los datos y vuelve a intentarlo" })
  }

  // Si el correo ya tiene una cuenta confirmada, Supabase responde como si la creara pero
  // no envía nada, y el usuario que devuelve no tiene identidades. Antes no se distinguía
  // y la pantalla decía que llegaría un correo que nunca llegaba. Desde el 3 dic, por
  // decisión del usuario, se dice que el correo ya está registrado (revela que existe; para
  // DOMUS se acepta). Una cuenta sin confirmar sí recibe otro enlace y sigue el camino normal.
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    return res
      .status(409)
      .json({ error: CORREO_REGISTRADO, campo: "email", codigo: "correo_registrado" })
  }
  return res.status(201).json({
    message: "Usuario creado exitosamente",
    confirmacion_pendiente: !data.session,
    user: { id: data.user?.id, email: data.user?.email ?? email },
  })
})

// POST /api/auth/login
router.post("/login", async (req, res) => {
  const { email, password } = req.body

  if (!email || !password) {
    return res.status(400).json({ error: "Escribe tu correo y tu contraseña" })
  }

  const { data, error } = await supabaseAuth.auth.signInWithPassword({
    email,
    password,
  })

  if (error) {
    // Supabase solo dice "sin confirmar" cuando la contraseña es correcta. Desde E9-T5
    // (C-01, opción A) el acceso dice igual si un correo tiene cuenta; esto no agrega nada
    if (error.code === "email_not_confirmed") {
      return res.status(403).json({
        error:
          "Tu correo todavía no está confirmado. Abre el enlace que te enviamos para activar la cuenta.",
        codigo: "correo_sin_confirmar",
      })
    }
    // Supabase responde igual a un correo sin cuenta y a una contraseña mala. Desde el
    // 3 dic, por decisión del usuario, se distingue para sugerir crear la cuenta (como el
    // registro con un correo repetido). Si la consulta falla, queda el mensaje general.
    const { data: existe, error: errorExiste } = await supabaseAdmin.rpc("existe_cuenta", {
      p_correo: email,
    })
    if (!errorExiste && existe === false) {
      return res.status(401).json({
        error: "No hay ninguna cuenta con este correo",
        campo: "email",
        codigo: "correo_sin_cuenta",
      })
    }
    if (!errorExiste && existe === true) {
      return res.status(401).json({
        error: "La contraseña no es correcta",
        campo: "password",
        codigo: "contrasena_incorrecta",
      })
    }
    return res.status(401).json({ error: "El correo o la contraseña no son correctos" })
  }

  // La contraseña es correcta: solo entonces se dice que la cuenta está bloqueada, igual
  // que con el correo sin confirmar. El token emitido no se entrega
  let bloqueo
  try {
    bloqueo = await leerBloqueo(data.user.id)
  } catch (err) {
    console.error("login, leer el bloqueo:", err.message)
    return res
      .status(500)
      .json({ error: "No pudimos iniciar tu sesión. Intenta de nuevo en unos minutos" })
  }
  if (bloqueo) return responderBloqueada(res, bloqueo)

  return res.json({
    message: "Login exitoso",
    token: data.session.access_token, // JWT generado por Supabase
    user: { id: data.user.id, email: data.user.email },
  })
})

// POST /api/auth/resend-confirmation
// Reenvía el enlace de activación de una cuenta sin confirmar. Lo ofrecen dos pantallas
// (`ReenviarConfirmacion`): el login, solo cuando la contraseña es correcta y el correo no
// está confirmado, y el registro, después de crear la cuenta.
// Desde E9-T5 (C-01, opción A) dice en qué estado está el correo: sin cuenta (404), ya
// confirmado (409, sin llamar a Supabase, que no enviaría nada) o pendiente (se envía).
// Si la consulta del estado falla, se intenta el envío y se responde sin afirmar que salió.
router.post("/resend-confirmation", async (req, res) => {
  const { email } = req.body ?? {}

  if (!email || typeof email !== "string") {
    return res.status(400).json({ error: "Escribe tu correo" })
  }

  const estado = await estadoCorreo(email)
  if (estado === "sin_cuenta") return res.status(404).json(SIN_CUENTA)
  if (estado === "confirmada") {
    return res.status(409).json({
      error: "Este correo ya está confirmado. Inicia sesión",
      codigo: "correo_confirmado",
    })
  }

  const { error } = await supabaseAuth.auth.resend({
    type: "signup",
    email,
    options: { emailRedirectTo: `${process.env.FRONTEND_URL}/login` },
  })

  if (error) {
    if (esLimite(error)) return res.status(429).json({ error: LIMITE_CORREOS })
    console.error("resend-confirmation:", error.code ?? error.status, error.message)
    if (estado === "pendiente") {
      if (esFalloSmtp(error)) return res.status(503).json({ error: CORREO_FALLO })
      return res.status(400).json({ error: CORREO_REVISAR })
    }
  }

  if (estado === "pendiente") return res.json({ message: "Te enviamos otro enlace", enviado: true })
  // Sin saber el estado no se afirma que el correo salió
  return res.json({
    message: "Si hay una cuenta sin confirmar con ese correo, se envió el enlace",
    enviado: false,
  })
})

// POST /api/auth/forgot-password
// Envía el correo para cambiar la contraseña. Desde E9-T5 (C-01, opción A) dice si el
// correo no tiene cuenta (404), como el registro y el login; antes respondía "enviado" y
// Supabase no enviaba nada. Si la consulta del estado falla, se intenta el envío igual.
// Los errores de Supabase se dicen en español; su texto queda en el registro del servidor.
router.post("/forgot-password", async (req, res) => {
  const { email } = req.body ?? {}

  if (!email || typeof email !== "string") {
    return res.status(400).json({ error: "Escribe tu correo" })
  }

  const estado = await estadoCorreo(email)
  if (estado === "sin_cuenta") return res.status(404).json(SIN_CUENTA)

  const { error } = await supabaseAuth.auth.resetPasswordForEmail(email, {
    // El enlace del correo lleva a /reset-password con el token_hash (Etapa 8, T12)
    redirectTo: `${process.env.FRONTEND_URL}/reset-password`,
  })

  if (error) {
    if (esLimite(error)) return res.status(429).json({ error: LIMITE_CORREOS })
    console.error("forgot-password:", error.code ?? error.status, error.message)
    if (esFalloSmtp(error)) return res.status(503).json({ error: CORREO_FALLO })
    return res.status(400).json({ error: CORREO_REVISAR })
  }

  return res.json({ message: "Correo de recuperación enviado" })
})

// POST /api/auth/update-password  ← requiere estar autenticado
// El usuario manda su nueva contraseña (ya tiene sesión activa o token de recovery)
router.post("/update-password", verifyToken, async (req, res) => {
  const { password } = req.body

  const errorContrasena = validarContrasena(password)
  if (errorContrasena) return res.status(400).json({ error: errorContrasena, campo: "password" })

  const { createClient } = require("@supabase/supabase-js")
  const userSupabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY)

  // Extraer el token del header
  const token = req.headers["authorization"].split(" ")[1]

  // Primero establecer la sesión manualmente
  const { error: sessionError } = await userSupabase.auth.setSession({
    access_token: token,
    refresh_token: token,
  })

  if (sessionError) {
    console.error(
      "update-password:",
      sessionError.code ?? sessionError.status,
      sessionError.message,
    )
    return res.status(401).json({ error: "Tu sesión expiró. Vuelve a iniciar sesión" })
  }

  // Ahora sí actualizar la contraseña
  const { error } = await userSupabase.auth.updateUser({ password })

  if (error) {
    if (error.code === "same_password") {
      return res.status(400).json({
        error: "La nueva contraseña tiene que ser distinta de la actual",
        campo: "password",
      })
    }
    // Lo que Supabase dice en inglés queda en el registro del servidor (E9-T5, O-03)
    console.error("update-password:", error.code ?? error.status, error.message)
    return res.status(400).json({ error: "No se pudo cambiar la contraseña. Vuelve a intentarlo" })
  }

  return res.json({ message: "Contraseña actualizada correctamente" })
})

// ─── Enlaces del correo que se usan con un clic de la persona (Etapa 8, T12) ─────────
// Los escáneres de correo (los "vínculos seguros" de Outlook) abren los enlaces antes que
// la persona: el 27 nov uno gastó el de confirmación de la tutora. Desde T12 las
// plantillas llevan a páginas de DOMUS con el `token_hash` y el enlace se usa recién
// cuando la persona pulsa el botón (confirmar) o guarda la contraseña (recuperar). Un
// escáner abre la página pero no pulsa nada.

const ENLACE_VENCIDO = "El enlace venció o ya se usó. Pide otro desde el inicio de sesión."

// POST /api/auth/confirm  { token_hash }
router.post("/confirm", async (req, res) => {
  const { token_hash } = req.body ?? {}
  if (!token_hash || typeof token_hash !== "string") {
    return res.status(400).json({ error: ENLACE_VENCIDO, codigo: "enlace_vencido" })
  }
  const { error } = await supabaseAuth.auth.verifyOtp({ token_hash, type: "email" })
  if (error) {
    if (error.status === 429) return res.status(429).json({ error: LIMITE_INTENTOS })
    return res.status(400).json({ error: ENLACE_VENCIDO, codigo: "enlace_vencido" })
  }
  return res.json({ message: "Correo confirmado" })
})

// POST /api/auth/reset-password  { token_hash, password }
// La contraseña se revisa antes de usar el enlace: si no cumple, el enlace sigue sirviendo.
router.post("/reset-password", async (req, res) => {
  const { token_hash, password } = req.body ?? {}
  const errorContrasena = validarContrasena(password)
  if (errorContrasena) return res.status(400).json({ error: errorContrasena, campo: "password" })
  if (!token_hash || typeof token_hash !== "string") {
    return res.status(400).json({ error: ENLACE_VENCIDO, codigo: "enlace_vencido" })
  }

  const { data, error } = await supabaseAuth.auth.verifyOtp({ token_hash, type: "recovery" })
  if (error || !data?.user) {
    if (error?.status === 429) return res.status(429).json({ error: LIMITE_INTENTOS })
    return res.status(400).json({ error: ENLACE_VENCIDO, codigo: "enlace_vencido" })
  }

  const { error: errorCambio } = await supabaseAdmin.auth.admin.updateUserById(data.user.id, {
    password,
  })
  if (errorCambio) return res.status(500).json({ error: "No se pudo cambiar la contraseña" })
  return res.json({ message: "Contraseña cambiada" })
})

// POST /api/auth/change-password  { actual, nueva }  ← con la sesión abierta (Etapa 8, T5)
// Cambiar la contraseña desde el menú de la cuenta. Pide la actual: una sesión abierta en
// un equipo prestado no basta para cambiarla. La actual se comprueba iniciando sesión con
// ella; la nueva cumple la misma política que el registro (HU-A01) y la pone la clave de
// servicio, sin tocar la sesión de quien la cambia.
router.post("/change-password", verifyToken, async (req, res) => {
  const { actual, nueva } = req.body ?? {}

  if (!actual) {
    return res.status(400).json({ error: "Escribe tu contraseña actual", campo: "actual" })
  }
  const errorContrasena = validarContrasena(nueva)
  if (errorContrasena) return res.status(400).json({ error: errorContrasena, campo: "nueva" })
  if (nueva === actual) {
    return res
      .status(400)
      .json({ error: "La nueva contraseña tiene que ser distinta de la actual", campo: "nueva" })
  }

  const { error: errorActual } = await supabaseAuth.auth.signInWithPassword({
    email: req.user.email,
    password: actual,
  })
  if (errorActual) {
    if (errorActual.status === 429) return res.status(429).json({ error: LIMITE_INTENTOS })
    return res.status(400).json({ error: "La contraseña actual no es correcta", campo: "actual" })
  }

  const { error } = await supabaseAdmin.auth.admin.updateUserById(req.user.id, {
    password: nueva,
  })
  if (error) return res.status(500).json({ error: "No se pudo cambiar la contraseña" })

  return res.json({ message: "Contraseña cambiada" })
})

module.exports = router
// crear productos

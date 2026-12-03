// backend/middlewares/auth.middleware.js
const supabaseAuth = require("../config/supabaseAuth")
const { leerBloqueo, responderBloqueada } = require("../utils/cuentaSistema")
const { clienteDeUsuario } = require("../config/supabaseUsuario")

const verifyToken = async (req, res, next) => {
  const authHeader = req.headers["authorization"]

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Inicia sesión para continuar" })
  }

  const token = authHeader.split(" ")[1]
  const { data, error } = await supabaseAuth.auth.getUser(token)

  if (error || !data.user) {
    return res.status(403).json({ error: "Tu sesión expiró. Vuelve a iniciar sesión" })
  }

  // Una cuenta bloqueada no hace nada, ni siquiera con una sesión abierta antes del
  // bloqueo: el token sigue siendo válido para Supabase hasta que vence
  let bloqueo
  try {
    bloqueo = await leerBloqueo(data.user.id)
  } catch (err) {
    return res.status(500).json({ error: err.message })
  }
  if (bloqueo) return responderBloqueada(res, bloqueo)

  req.user = data.user
  // Toda consulta de una caja va con el token de la persona: el RLS decide (migración 004)
  req.db = clienteDeUsuario(token)
  next()
}

module.exports = verifyToken

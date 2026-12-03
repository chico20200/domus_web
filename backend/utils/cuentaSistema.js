// backend/utils/cuentaSistema.js
const supabaseAdmin = require("../config/supabaseAdmin")

/**
 * Lo que la administración del sistema sabe de una cuenta de usuario (migración 003):
 * si está bloqueada y si administra DOMUS. Las dos tablas solo se leen con la clave de
 * servicio; la cuenta no puede cambiarlas.
 */

/** El bloqueo de la cuenta ({ motivo, bloqueada_en }) o null. Lanza si la consulta falla */
async function leerBloqueo(userId) {
  const { data, error } = await supabaseAdmin
    .from("bloqueos_cuenta")
    .select("motivo, bloqueada_en")
    .eq("user_id", userId)
    .maybeSingle()
  if (error) throw error
  return data
}

/** Si la cuenta administra DOMUS. Lanza si la consulta falla */
async function esAdminSistema(userId) {
  const { data, error } = await supabaseAdmin
    .from("administradores_sistema")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle()
  if (error) throw error
  return Boolean(data)
}

/**
 * Estado de la cuenta de usuario (Figura 1.2, HU-A03). Es solo de la persona, no de sus
 * cajas: desde la Etapa 8 (T4, revisión del 50 %) ya no existe "inactiva" por no tener
 * caja; eso lo muestra la página de las cajas. Solo el bloqueo se guarda; el resto se
 * calcula, en este orden de prioridad:
 *   bloqueada  la administración la bloqueó (motivo y fecha del bloqueo)
 *   pendiente  el correo no está confirmado
 *   activa     correo confirmado y sin bloqueo
 */
function calcularEstadoCuenta({ confirmada, bloqueo }) {
  if (bloqueo) {
    return { estado: "bloqueada", motivo: bloqueo.motivo, desde: bloqueo.bloqueada_en }
  }
  if (!confirmada) return { estado: "pendiente", motivo: null, desde: null }
  return { estado: "activa", motivo: null, desde: null }
}

/**
 * Respuesta para una cuenta bloqueada: 403 con `codigo: "cuenta_bloqueada"` y el motivo,
 * para que el login lo muestre y el frontend cierre una sesión abierta.
 */
function responderBloqueada(res, bloqueo) {
  return res.status(403).json({
    error: "Tu cuenta está bloqueada por la administración de DOMUS.",
    codigo: "cuenta_bloqueada",
    motivo: bloqueo.motivo,
    bloqueada_en: bloqueo.bloqueada_en,
  })
}

module.exports = {
  leerBloqueo,
  esAdminSistema,
  calcularEstadoCuenta,
  responderBloqueada,
}

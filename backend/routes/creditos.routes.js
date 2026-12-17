// backend/routes/creditos.routes.js
const express = require("express")
const { responderError } = require("../utils/errores")
const router = express.Router({ mergeParams: true })
const verifyToken = require("../middlewares/auth.middleware")
const { requierePermiso } = require("../middlewares/permisos.middleware")
const { fechaLocal, leerFecha } = require("../utils/fechas")
const { errorMonto, errorEntero } = require("../utils/validacion")
const { generarTablaAmortizacion, analizarEstadoCredito } = require("../utils/amortizacion")
const { agregarMora, calcularMora } = require("../utils/mora")
const { fichaDelUsuario, puedeVerDelSocio } = require("../utils/fichas")
const { exigirComprobante, enviarEnlace } = require("../utils/comprobantes")

router.use(verifyToken)

// ─────────────────────────────────────────────
// GET /api/cajas/:cajaId/creditos
// Lista créditos de la caja
// ─────────────────────────────────────────────
router.get("/", requierePermiso("datos.ver"), async (req, res) => {
  const { cajaId } = req.params

  const { data, error } = await req.db
    .from("creditos")
    .select(`*, socios ( nombre, apellido, cedula )`)
    .eq("caja_id", cajaId)
    .order("created_at", { ascending: false })

  if (error) return responderError(res, error)

  // Cada crédito con su mora calculada al leer (T13)
  const conMora = await agregarMora(req.db, data)
  if (conMora.error) return responderError(res, conMora.error)

  return res.json({ creditos: conMora.creditos })
})

// ─────────────────────────────────────────────
// GET /api/cajas/:cajaId/creditos/mios
// Los créditos y solicitudes del usuario en esta caja ("Mis créditos" del socio, T27).
// La ficha se resuelve como en /cuentas/mias. Va antes de /:creditoId.
// ─────────────────────────────────────────────
router.get("/mios", requierePermiso("caja.ver"), async (req, res) => {
  const { cajaId } = req.params

  let ficha
  try {
    ficha = await fichaDelUsuario(req.db, cajaId)
  } catch (err) {
    return responderError(res, err)
  }
  if (!ficha) return res.json({ vinculado: false, creditos: [] })

  const { data, error } = await req.db
    .from("creditos")
    .select("*")
    .eq("caja_id", cajaId)
    .eq("socio_id", ficha.id)
    .order("created_at", { ascending: false })

  if (error) return responderError(res, error)

  const conMora = await agregarMora(req.db, data)
  if (conMora.error) return responderError(res, conMora.error)

  return res.json({ vinculado: true, creditos: conMora.creditos })
})

/**
 * Un crédito de la caja con su socio. El tesorero lee cualquiera; el socio, solo los
 * suyos: uno ajeno se responde igual que uno que no existe. Quita el user_id del socio.
 */
async function leerCreditoVisible(req) {
  const { cajaId, creditoId } = req.params
  const { data: credito, error } = await req.db
    .from("creditos")
    .select(`*, socios ( nombre, apellido, cedula, user_id )`)
    .eq("id", creditoId)
    .eq("caja_id", cajaId)
    .maybeSingle()
  if (error || !credito || !puedeVerDelSocio(req, credito.socios?.user_id)) return null
  delete credito.socios.user_id
  return credito
}

// ─────────────────────────────────────────────
// GET /api/cajas/:cajaId/creditos/:creditoId
// Detalle de un crédito y sus pagos. El socio, solo de los suyos (T27)
// ─────────────────────────────────────────────
router.get("/:creditoId", requierePermiso("caja.ver"), async (req, res) => {
  const { creditoId } = req.params

  const credito = await leerCreditoVisible(req)
  if (!credito) return res.status(404).json({ error: "Crédito no encontrado" })

  const { data: pagos } = await req.db
    .from("pagos_credito")
    .select("*")
    .eq("credito_id", creditoId)
    .order("created_at", { ascending: false })

  // Quién rechazó la solicitud (E9-T2). Los miembros de la caja ven el nombre de los demás;
  // si ya no comparten caja, el detalle dice solo la fecha
  let rechazado_por_nombre = null
  if (credito.estado === "rechazado" && credito.rechazado_por) {
    const { data: perfil } = await req.db
      .from("profiles")
      .select("nombre")
      .eq("id", credito.rechazado_por)
      .maybeSingle()
    rechazado_por_nombre = perfil?.nombre ?? null
  }

  return res.json({
    credito: { ...credito, rechazado_por_nombre, mora: calcularMora(credito, pagos ?? []) },
    pagos: pagos ?? [],
  })
})

// ─────────────────────────────────────────────
// GET /api/cajas/:cajaId/creditos/socio/:socioId
// Créditos por socio
// ─────────────────────────────────────────────
router.get("/socio/:socioId", requierePermiso("datos.ver"), async (req, res) => {
  const { cajaId, socioId } = req.params

  const { data, error } = await req.db
    .from("creditos")
    .select("*")
    .eq("caja_id", cajaId)
    .eq("socio_id", socioId)
    .order("created_at", { ascending: false })

  if (error) return responderError(res, error)

  const conMora = await agregarMora(req.db, data)
  if (conMora.error) return responderError(res, conMora.error)

  return res.json({ creditos: conMora.creditos })
})

// ─────────────────────────────────────────────
// POST /api/cajas/:cajaId/creditos
// Crear solicitud de crédito (estado: 'pendiente')
// ─────────────────────────────────────────────
router.post("/", requierePermiso("movimientos.registrar"), async (req, res) => {
  const { cajaId } = req.params

  // La tasa no se recibe: es la de la caja, que pone la base (037, revisión del 11 dic)
  const { socio_id, monto_solicitado, plazo_meses } = req.body
  if (!socio_id) return res.status(400).json({ error: "Elige el socio" })
  // Los límites (plazo hasta 120 meses) los revisa también la base (005)
  const problema =
    errorMonto(monto_solicitado) ||
    errorEntero(plazo_meses, 1, 120, "El plazo es un número entero de 1 a 120 meses")
  if (problema) return res.status(400).json({ error: problema })

  // Valida que el socio pertenezca a la caja
  const { data: socio } = await req.db
    .from("socios")
    .select("id")
    .eq("id", socio_id)
    .eq("caja_id", cajaId)
    .eq("activo", true)
    .single()

  if (!socio) return res.status(404).json({ error: "Socio no encontrado en esta caja" })

  // La tasa la toma la base de la caja (037); el total, la cuota y el saldo los calcula
  // con interés simple (005), y la solicitud nace pendiente
  const { data, error } = await req.db
    .from("creditos")
    .insert({
      caja_id: cajaId,
      socio_id,
      monto_solicitado: Number(monto_solicitado),
      plazo_meses: Number(plazo_meses),
    })
    .select()
    .single()

  if (error) return responderError(res, error)

  return res.status(201).json({ message: "Solicitud registrada", credito: data })
})

// ─────────────────────────────────────────────
// PUT /api/cajas/:cajaId/creditos/:creditoId/aprobar   { comprobante, fecha_desembolso? }
// Aprueba la solicitud: el desembolso lleva la foto obligatoria (038). Lo hace
// aprobar_credito en la base: rol, caja, estado pendiente, foto, fechas y estado 'activo'
// ─────────────────────────────────────────────
router.put(
  "/:creditoId/aprobar",
  requierePermiso("creditos.aprobar"),
  exigirComprobante,
  async (req, res) => {
    const { cajaId, creditoId } = req.params
    const { fecha_desembolso } = req.body
    const fecha = fecha_desembolso ? leerFecha(fecha_desembolso) : new Date()

    const { data, error } = await req.db.rpc("aprobar_credito", {
      p_caja: cajaId,
      p_credito: creditoId,
      p_fecha: fechaLocal(fecha),
      p_comprobante: req.comprobante,
    })
    if (error) return responderError(res, error)

    return res.json({ message: "Crédito aprobado", credito: data })
  },
)

// ─────────────────────────────────────────────
// GET /api/cajas/:cajaId/creditos/:creditoId/desembolso/comprobante
// Enlace firmado y corto para ver la foto del desembolso (038)
// ─────────────────────────────────────────────
router.get("/:creditoId/desembolso/comprobante", requierePermiso("caja.ver"), async (req, res) => {
  const { data: credito } = await req.db
    .from("creditos")
    .select("comprobante_desembolso")
    .eq("id", req.params.creditoId)
    .eq("caja_id", req.params.cajaId)
    .maybeSingle()
  if (!credito) return res.status(404).json({ error: "Crédito no encontrado" })
  return enviarEnlace(req, res, credito.comprobante_desembolso)
})

// ─────────────────────────────────────────────
// PUT /api/cajas/:cajaId/creditos/:creditoId/rechazar
// Rechaza una solicitud pendiente con un motivo de 10 a 300 caracteres (E9-T2).
// Todo lo revisa la base (migración 033): rol, caja operable, estado y motivo
// ─────────────────────────────────────────────
router.put("/:creditoId/rechazar", requierePermiso("creditos.rechazar"), async (req, res) => {
  const { cajaId, creditoId } = req.params
  const motivo = typeof req.body?.motivo === "string" ? req.body.motivo.trim() : ""
  // Se cuentan caracteres, como char_length en la base (un emoji es uno, no dos)
  const largo = [...motivo].length
  if (largo < 10) {
    return res
      .status(400)
      .json({ error: "Escribe el motivo del rechazo (al menos 10 caracteres)", campo: "motivo" })
  }
  if (largo > 300) {
    return res
      .status(400)
      .json({ error: "El motivo del rechazo tiene como máximo 300 caracteres", campo: "motivo" })
  }

  const { data, error } = await req.db.rpc("rechazar_solicitud_credito", {
    p_caja: cajaId,
    p_credito: creditoId,
    p_motivo: motivo,
  })
  if (error) return responderError(res, error)

  return res.json({ message: "Solicitud rechazada", credito: data })
})

// ─────────────────────────────────────────────
// PUT /api/cajas/:cajaId/creditos/:creditoId/estado
// Cambia el estado del crédito (coordinador)
// ─────────────────────────────────────────────
router.put("/:creditoId/estado", requierePermiso("creditos.cambiar_estado"), async (req, res) => {
  const { cajaId, creditoId } = req.params

  const { estado } = req.body
  // Aprobar va por /aprobar y "pagado" lo pone el último pago; aquí solo se marca o se
  // quita el vencimiento. La base rechaza cualquier otro cambio (migración 005).
  const estadosValidos = ["activo", "vencido"]
  if (!estadosValidos.includes(estado))
    return res.status(400).json({ error: "El estado no es válido" })

  const { data, error } = await req.db
    .from("creditos")
    .update({ estado, updated_at: new Date().toISOString() })
    .eq("id", creditoId)
    .eq("caja_id", cajaId)
    .select()
    .single()

  if (error) return responderError(res, error)

  return res.json({ message: "Estado actualizado", credito: data })
})

// ─────────────────────────────────────────────
// GET /api/cajas/:cajaId/creditos/:creditoId/amortizacion
// Tabla de amortización con estado de cada cuota. El socio, solo de los suyos (T27)
// ─────────────────────────────────────────────
router.get("/:creditoId/amortizacion", requierePermiso("caja.ver"), async (req, res) => {
  const { creditoId } = req.params

  const credito = await leerCreditoVisible(req)
  if (!credito) return res.status(404).json({ error: "Crédito no encontrado" })

  const { data: pagos } = await req.db.from("pagos_credito").select("*").eq("credito_id", creditoId)

  const { filas, interesCondonadoTotal, totalAbonos } = analizarEstadoCredito(credito, pagos)

  const base = generarTablaAmortizacion(
    parseFloat(credito.monto_solicitado),
    parseFloat(credito.tasa_interes),
    credito.plazo_meses,
    credito.fecha_desembolso,
  )

  return res.json({
    credito: {
      id: credito.id,
      numero: credito.numero,
      socio: credito.socios,
      monto_solicitado: parseFloat(credito.monto_solicitado),
      tasa_interes: parseFloat(credito.tasa_interes),
      plazo_meses: credito.plazo_meses,
      monto_total: base.monto_total,
      interes_total: base.interes_total,
      estado: credito.estado,
      saldo_pendiente: parseFloat(credito.saldo_pendiente),
      fecha_desembolso: credito.fecha_desembolso,
    },
    tabla: filas,
    resumen: {
      capital_pagado: +filas.reduce((s, f) => s + f.capital_pagado, 0).toFixed(2),
      interes_pagado: +filas.reduce((s, f) => s + f.interes_pagado, 0).toFixed(2),
      interes_condonado: interesCondonadoTotal,
      cuotas_pagadas: filas.filter((f) => f.pagada).length,
      cuotas_vencidas: filas.filter((f) => f.vencida).length,
      cuotas_totales: credito.plazo_meses,
      total_abonos: totalAbonos,
    },
  })
})

module.exports = router

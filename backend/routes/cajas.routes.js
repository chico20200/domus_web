// backend/routes/cajas.routes.js
const express = require("express")
const router = express.Router()
const { POLITICAS_VERSION } = require("../utils/politicas")
const { responderError } = require("../utils/errores")
const verifyToken = require("../middlewares/auth.middleware")
const { requierePermiso } = require("../middlewares/permisos.middleware")
const { calcularCiclos, validarConfigCiclo } = require("../utils/ciclos")
const { EN_CURSO, agregarMora } = require("../utils/mora")
const { errorMonto, errorNombreCaja, limpiarNombreCaja } = require("../utils/validacion")
const { tipoDeReparto } = require("../utils/reportes")
const { leerFoto, subirFoto, quitarFoto, enlace, enlaces } = require("../utils/fotos")

// Largos máximos de los datos de una caja (los mismos que el formulario)
const MINIMO_DESCRIPCION = 20 // el mismo de la base (029)
const LARGO_DESCRIPCION = 300

/** La descripción como la guarda la base: sin espacios de más. Lo que no es texto queda vacío */
function limpiarDescripcion(valor) {
  return typeof valor === "string" ? valor.normalize("NFC").trim().replace(/\s+/g, " ") : ""
}

/** Descripción de 20 a 300 caracteres (029); devuelve el mensaje de error o "" */
function errorDescripcion(descripcion) {
  if (!descripcion) return "Cuenta en una frase para quién es la caja y qué hace"
  const largo = [...descripcion].length
  if (largo < MINIMO_DESCRIPCION) {
    return `Cuenta en al menos ${MINIMO_DESCRIPCION} caracteres para quién es la caja y qué hace`
  }
  if (largo > LARGO_DESCRIPCION) return `La descripción tiene hasta ${LARGO_DESCRIPCION} caracteres`
  return ""
}

router.use(verifyToken)

// ─────────────────────────────────────────────
// GET /api/cajas/mis-cajas
// Devuelve todas las cajas del usuario autenticado con su rol, y si aceptó la versión
// vigente de sus políticas de uso (HU-S04): sin ella el frontend las pide antes de entrar
// ─────────────────────────────────────────────
router.get("/mis-cajas", async (req, res) => {
  const userId = req.user.id

  const { data, error } = await req.db
    .from("miembros_caja")
    .select(
      `
      rol,
      cajas (
        id,
        nombre,
        descripcion,
        activa,
        estado,
        estado_motivo,
        estado_cambiado_en,
        foto
      )
    `,
    )
    .eq("user_id", userId)
    .eq("activo", true)

  if (error) {
    return responderError(res, error)
  }

  const { data: aceptaciones, error: errorAceptaciones } = await req.db
    .from("aceptaciones_politicas")
    .select("caja_id")
    .eq("user_id", userId)
    .eq("version", POLITICAS_VERSION)
  if (errorAceptaciones) {
    return responderError(res, errorAceptaciones)
  }
  const aceptadas = new Set((aceptaciones ?? []).map((a) => a.caja_id))

  // Transforma el resultado para aplanar la estructura
  const cajas = data
    // Las bloqueadas por el administrador se listan con su motivo: sus miembros siguen
    // viendo sus datos (T10). Las eliminadas también, como "caja eliminada", hasta que
    // cada uno la quite de su lista (Etapa 7, T11)
    .filter((m) => m.cajas && m.cajas.activa)
    .map((m) => ({
      id: m.cajas.id,
      nombre: m.cajas.nombre,
      descripcion: m.cajas.descripcion ?? "",
      rol: m.rol,
      politicas_aceptadas: aceptadas.has(m.cajas.id),
      estado: m.cajas.estado ?? "activa",
      estado_motivo: m.cajas.estado_motivo ?? null,
      // Cuándo se eliminó (o se bloqueó)
      estado_cambiado_en: m.cajas.estado_cambiado_en ?? null,
      foto: m.cajas.foto,
    }))

  // Las fotos de las cajas (T17), firmadas en una sola llamada
  const fotos = await enlaces(
    req.db,
    "cajas",
    cajas.map((c) => c.foto),
  )
  cajas.forEach((c) => {
    c.foto_url = fotos[c.foto] ?? null
    delete c.foto
  })

  // Cuántas cajas creó y el máximo (T9), para avisar antes del asistente. Si falla, la
  // lista se entrega igual: crear_caja vuelve a comprobar el límite al crear.
  const { data: creacion } = await req.db.rpc("cajas_creadas")

  return res.json({ cajas, creacion: creacion ?? null })
})

// ─────────────────────────────────────────────
// Foto de la caja (T17). La ven todos sus miembros; la cambia el coordinador.
// GET    /api/cajas/:cajaId/foto  → { foto_url } firmada por una hora, o null
// PUT    /api/cajas/:cajaId/foto  (la imagen como cuerpo, hasta 2 MB) → { foto_url }
// DELETE /api/cajas/:cajaId/foto
// ─────────────────────────────────────────────
router.get("/:cajaId/foto", requierePermiso("caja.ver"), async (req, res) => {
  const { data, error } = await req.db
    .from("cajas")
    .select("foto")
    .eq("id", req.params.cajaId)
    .single()
  if (error) return responderError(res, error)
  return res.json({ foto_url: await enlace(req.db, "cajas", data.foto) })
})

router.put("/:cajaId/foto", requierePermiso("caja.configurar"), leerFoto, (req, res) =>
  subirFoto(req, res, {
    bucket: "cajas",
    carpeta: req.params.cajaId,
    rpc: "poner_foto_caja",
    args: { p_caja: req.params.cajaId },
    sinPermiso: "Solo el coordinador cambia la foto de la caja",
  }),
)

router.delete("/:cajaId/foto", requierePermiso("caja.configurar"), (req, res) =>
  quitarFoto(req, res, {
    bucket: "cajas",
    rpc: "poner_foto_caja",
    args: { p_caja: req.params.cajaId },
  }),
)

// ─────────────────────────────────────────────
// POST /api/cajas
// Crea una caja con su periodo, registra al creador como coordinador y guarda su
// aceptación de las políticas de uso (asistente de §5.1, HU004 y HU022).
// Cuerpo: nombre, descripcion, fecha_fundacion, mes_inicio_ciclo, duracion_ciclo,
// politicas_version (la versión que se le mostró y aceptó).
// ─────────────────────────────────────────────
router.post("/", async (req, res) => {
  const { nombre, descripcion, politicas_version } = req.body

  // El nombre con la misma regla del formulario y de la base (E9-T3, 034)
  const nombreLimpio = limpiarNombreCaja(nombre)
  const errorNombre = errorNombreCaja(nombreLimpio)
  if (errorNombre) return res.status(400).json({ error: errorNombre, campo: "nombre" })
  const descripcionLimpia = limpiarDescripcion(descripcion)
  const errorDesc = errorDescripcion(descripcionLimpia)
  if (errorDesc) return res.status(400).json({ error: errorDesc, campo: "descripcion" })
  const { error: errorCiclo, config } = validarConfigCiclo(req.body)
  if (errorCiclo) return res.status(400).json({ error: errorCiclo })
  if (politicas_version !== POLITICAS_VERSION) {
    return res.status(400).json({
      error: "Hay que aceptar la versión vigente de las políticas de uso",
      politicas_version: POLITICAS_VERSION,
    })
  }

  // Caja, coordinador y aceptación de políticas en una sola operación (crear_caja,
  // migración 004). Ahí también se cumple el límite de tres cajas creadas por cuenta.
  const { data: caja, error: errorCaja } = await req.db.rpc("crear_caja", {
    p_nombre: nombreLimpio,
    p_descripcion: descripcionLimpia,
    p_fecha_fundacion: config.fecha_fundacion,
    p_mes_inicio: config.mes_inicio_ciclo,
    p_duracion: config.duracion_ciclo,
    p_politicas_version: POLITICAS_VERSION,
  })
  if (errorCaja) return responderError(res, errorCaja)

  const { cicloActual } = calcularCiclos(
    caja.fecha_fundacion,
    caja.mes_inicio_ciclo,
    caja.duracion_ciclo,
  )

  return res.status(201).json({
    message: "Caja creada correctamente",
    caja: { ...caja, rol: "coordinador" },
    ciclo_actual: cicloActual,
  })
})

// ─────────────────────────────────────────────
// GET /api/cajas/:cajaId/resumen
// Datos de la caja, totales y movimientos recientes — solo miembros
// ─────────────────────────────────────────────
router.get("/:cajaId/resumen", requierePermiso("datos.ver"), async (req, res) => {
  const { cajaId } = req.params

  try {
    const { data: caja, error: errorCaja } = await req.db
      .from("cajas")
      .select("id, nombre, descripcion, created_at")
      .eq("id", cajaId)
      .single()

    const { count: totalMiembros, error: errorMiembros } = await req.db
      .from("miembros_caja")
      .select("*", { count: "exact", head: true })
      .eq("caja_id", cajaId)
      .eq("activo", true)

    const { count: totalSocios, error: errorSocios } = await req.db
      .from("socios")
      .select("*", { count: "exact", head: true })
      .eq("caja_id", cajaId)
      .eq("activo", true)

    const { data: cuentas, error: errorCuentas } = await req.db
      .from("cuentas_ahorro")
      .select("saldo")
      .eq("caja_id", cajaId)
      .eq("estado", "activa")

    const { data: creditos, error: errorCreditos } = await req.db
      .from("creditos")
      .select(
        "id, estado, monto_solicitado, tasa_interes, plazo_meses, fecha_desembolso, saldo_pendiente",
      )
      .eq("caja_id", cajaId)
      .in("estado", EN_CURSO)

    const { data: transacciones, error: errorTx } = await req.db
      .from("transacciones")
      .select(
        `
        id,
        tipo,
        monto,
        descripcion,
        fecha,
        created_at,
        cuentas_ahorro (
          socios ( nombre, apellido )
        )
      `,
      )
      .eq("caja_id", cajaId)
      .order("fecha", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(5)

    const errorConsulta =
      errorCaja || errorMiembros || errorSocios || errorCuentas || errorCreditos || errorTx
    if (errorConsulta) throw errorConsulta

    // Activos y vencidos están desembolsados y sin pagar; la mora se calcula al leer (T13)
    const conMora = await agregarMora(req.db, creditos)
    if (conMora.error) throw conMora.error

    const saldoTotal = (cuentas ?? []).reduce((sum, c) => sum + parseFloat(c.saldo ?? 0), 0)
    const saldoPendiente = (creditos ?? []).reduce(
      (sum, c) => sum + parseFloat(c.saldo_pendiente ?? 0),
      0,
    )

    return res.json({
      caja,
      rol: req.rol,
      resumen: {
        totalMiembros: totalMiembros ?? 0,
        totalSocios: totalSocios ?? 0,
        saldoTotal,
        creditosActivos: creditos?.length ?? 0,
        creditosEnMora: conMora.creditos.filter((c) => c.mora).length,
        saldoPendiente,
      },
      transaccionesRecientes: transacciones ?? [],
    })
  } catch (err) {
    console.error("Error en resumen:", err.message)
    return responderError(res, err)
  }
})

// ─────────────────────────────────────────────
// POST /api/cajas/:cajaId/quitar-de-mi-lista
// Quita de "Mis cajas" una caja eliminada (Etapa 7, T11; migración 026): desactiva la
// propia membresía. Los datos de la caja y el acceso de los demás no cambian.
// ─────────────────────────────────────────────
router.post("/:cajaId/quitar-de-mi-lista", requierePermiso("caja.ver"), async (req, res) => {
  const { error } = await req.db.rpc("quitar_caja_eliminada", { p_caja: req.params.cajaId })
  if (error) return responderError(res, error)
  return res.json({ message: "La caja ya no aparece en tu lista" })
})

// ─────────────────────────────────────────────
// GET /api/cajas/:cajaId/eliminacion
// Lo que falta para eliminar la caja (Etapa 7, T9): créditos, ahorros, fondos y socios
// activos. Solo el coordinador.
// ─────────────────────────────────────────────
router.get("/:cajaId/eliminacion", requierePermiso("caja.eliminar"), async (req, res) => {
  const { data, error } = await req.db.rpc("requisitos_eliminar_caja", {
    p_caja: req.params.cajaId,
  })
  if (error) return responderError(res, error)
  return res.json(data)
})

// ─────────────────────────────────────────────
// POST /api/cajas/:cajaId/eliminar   { nombre }
// Elimina la caja (Etapa 7, T9; migración 024): queda 'eliminada', con sus datos, y nadie
// registra nada en ella. La base vuelve a comprobar que no quede nada en curso y que el
// nombre escrito sea el de la caja. Solo el coordinador.
// ─────────────────────────────────────────────
router.post("/:cajaId/eliminar", requierePermiso("caja.eliminar"), async (req, res) => {
  const nombre = typeof req.body?.nombre === "string" ? req.body.nombre : ""
  if (!nombre.trim()) {
    return res.status(400).json({ error: "Escribe el nombre de la caja para confirmar" })
  }
  const { data, error } = await req.db.rpc("eliminar_caja", {
    p_caja: req.params.cajaId,
    p_nombre: nombre,
  })
  if (error) return responderError(res, error)
  return res.json({ message: "Caja eliminada", caja: data })
})

// ─────────────────────────────────────────────
// PUT /api/cajas/:cajaId
// Edita el nombre, la descripción o los dos — solo coordinador. Cada dato se revisa solo
// si se envía: una caja con un dato antiguo que no cumple puede cambiar el otro (E9-T3).
// Las mismas reglas del asistente; la base las vuelve a revisar (029 y 034)
// ─────────────────────────────────────────────
router.put("/:cajaId", requierePermiso("caja.configurar"), async (req, res) => {
  const { cajaId } = req.params
  const { nombre, descripcion } = req.body ?? {}

  const updates = {}
  if (nombre !== undefined) {
    const limpio = limpiarNombreCaja(nombre)
    const problema = errorNombreCaja(limpio)
    if (problema) return res.status(400).json({ error: problema, campo: "nombre" })
    updates.nombre = limpio
  }
  if (descripcion !== undefined) {
    const limpia = limpiarDescripcion(descripcion)
    const problema = errorDescripcion(limpia)
    if (problema) return res.status(400).json({ error: problema, campo: "descripcion" })
    updates.descripcion = limpia
  }

  if (Object.keys(updates).length === 0) {
    return res.status(400).json({ error: "No se enviaron campos para actualizar" })
  }

  // En una caja bloqueada o eliminada el RLS no deja cambiar nada (004): la fila no se
  // actualiza y no hay error. Se avisa con el mismo mensaje que las funciones de la base
  const { data: actual, error: errorLeer } = await req.db
    .from("cajas")
    .select("estado")
    .eq("id", cajaId)
    .single()
  if (errorLeer) return responderError(res, errorLeer)
  if (actual.estado !== "activa") {
    return res.status(409).json({ error: "La caja no admite cambios" })
  }

  const { data, error } = await req.db
    .from("cajas")
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq("id", cajaId)
    .select()
    .single()

  if (error) {
    // La base revisa lo mismo; su mensaje va en el campo que lo causó
    const campo = /nombre/i.test(error.message ?? "")
      ? "nombre"
      : /descripci|para quién es la caja/i.test(error.message ?? "")
        ? "descripcion"
        : undefined
    if (campo && error.code === "DM400")
      return res.status(400).json({ error: error.message, campo })
    return responderError(res, error)
  }

  return res.json({ message: "Caja actualizada correctamente", caja: data })
})

// POST /api/cajas/unirse
// El usuario ingresa un código y se une a la caja
router.post("/unirse", async (req, res) => {
  const { codigo } = req.body
  if (!codigo || typeof codigo !== "string") {
    return res.status(400).json({ error: "Escribe el código de invitación" })
  }

  // unirse_con_codigo (migración 004) busca el código vigente, agrega o reactiva la
  // membresía con el rol del código, lo marca como usado y vincula la ficha con el mismo
  // correo, todo junto. Quien fue removido conserva su fila y vuelve con el rol del código.
  const { data, error } = await req.db.rpc("unirse_con_codigo", { p_codigo: codigo })
  if (error) return responderError(res, error)

  return res.json({
    message: `Te uniste a ${data.caja.nombre} correctamente`,
    socioVinculado: data.socio_vinculado, // el frontend muestra otro mensaje si se vinculó
    caja: data.caja,
  })
})

// ─────────────────────────────────────────────
// GET /api/cajas/:cajaId/ciclos
// Lista todos los ciclos de la caja
// ─────────────────────────────────────────────
// ─────────────────────────────────────────────
// POST /api/cajas/:cajaId/politicas  { version }
// Registra que el miembro aceptó las políticas de uso de la caja (HU-S04), al entrar por
// primera vez o después de un cambio de versión. Aceptar dos veces no duplica la fila.
// ─────────────────────────────────────────────
router.post("/:cajaId/politicas", requierePermiso("caja.ver"), async (req, res) => {
  if (req.body?.version !== POLITICAS_VERSION) {
    return res.status(400).json({
      error: "Las políticas cambiaron. Recarga la página para leer la versión vigente.",
      version: POLITICAS_VERSION,
    })
  }
  const fila = { user_id: req.user.id, caja_id: req.params.cajaId, version: POLITICAS_VERSION }
  const { data: previa, error: errorPrevia } = await req.db
    .from("aceptaciones_politicas")
    .select("aceptada_en")
    .match(fila)
    .maybeSingle()
  if (errorPrevia) return responderError(res, errorPrevia)
  if (previa) return res.json({ version: POLITICAS_VERSION, aceptada_en: previa.aceptada_en })

  const { data, error } = await req.db
    .from("aceptaciones_politicas")
    .insert(fila)
    .select("aceptada_en")
    .single()
  if (error) return responderError(res, error)
  return res.status(201).json({ version: POLITICAS_VERSION, aceptada_en: data.aceptada_en })
})

router.get("/:cajaId/ciclos", requierePermiso("caja.ver"), async (req, res) => {
  const { cajaId } = req.params

  const { data: caja } = await req.db
    .from("cajas")
    .select("fecha_fundacion, mes_inicio_ciclo, duracion_ciclo, created_at")
    .eq("id", cajaId)
    .single()
  if (!caja) return res.status(404).json({ error: "Caja no encontrada" })

  // Si no está configurado, no hay ciclos que mostrar
  if (!caja.fecha_fundacion) {
    return res.json({
      configurado: false,
      ciclos: [],
      ciclo_actual: null,
      mensaje: "El periodo de la caja aún no está configurado",
    })
  }

  const { ciclos, cicloActual } = calcularCiclos(
    caja.fecha_fundacion,
    caja.mes_inicio_ciclo,
    caja.duracion_ciclo,
  )

  return res.json({
    configurado: true,
    config: {
      fecha_fundacion: caja.fecha_fundacion,
      mes_inicio_ciclo: caja.mes_inicio_ciclo,
      duracion_ciclo: caja.duracion_ciclo,
    },
    ciclos,
    ciclo_actual: cicloActual,
  })
})

// ─────────────────────────────────────────────
// PUT /api/cajas/:cajaId/configuracion-ciclo
// Configura el periodo de la caja — solo coordinador
// ─────────────────────────────────────────────
router.put("/:cajaId/configuracion-ciclo", requierePermiso("caja.configurar"), async (req, res) => {
  const { cajaId } = req.params

  const { error: errorCiclo, config } = validarConfigCiclo(req.body)
  if (errorCiclo) return res.status(400).json({ error: errorCiclo })

  const { error } = await req.db
    .from("cajas")
    .update({
      ...config,
      updated_at: new Date().toISOString(),
    })
    .eq("id", cajaId)

  if (error) return responderError(res, error)

  const { ciclos, cicloActual } = calcularCiclos(
    config.fecha_fundacion,
    config.mes_inicio_ciclo,
    config.duracion_ciclo,
  )

  return res.json({
    message: "Configuración guardada correctamente",
    ciclos,
    ciclo_actual: cicloActual,
  })
})

// ─────────────────────────────────────────────
// GET /api/cajas/:cajaId/reparto
// Tipo de reparto de intereses del ciclo actual (T23). Lo ven todos los miembros.
// ─────────────────────────────────────────────
router.get("/:cajaId/reparto", requierePermiso("caja.ver"), async (req, res) => {
  const { data: caja, error } = await req.db
    .from("cajas")
    .select("fecha_fundacion, mes_inicio_ciclo, duracion_ciclo")
    .eq("id", req.params.cajaId)
    .single()
  if (error) return responderError(res, error)
  if (!caja.fecha_fundacion)
    return res.json({ configurado: false, tipo: "diferenciada", ciclo: null })

  const { cicloActual } = calcularCiclos(
    caja.fecha_fundacion,
    caja.mes_inicio_ciclo,
    caja.duracion_ciclo,
  )
  try {
    const tipo = await tipoDeReparto(req.db, req.params.cajaId, cicloActual.inicio)
    const { numero, label, inicio, fin } = cicloActual
    return res.json({ configurado: true, tipo, ciclo: { numero, label, inicio, fin } })
  } catch (err) {
    return responderError(res, err)
  }
})

// ─────────────────────────────────────────────
// PUT /api/cajas/:cajaId/reparto   { tipo: 'equitativa' | 'diferenciada' }
// Cambia el tipo del ciclo actual; los anteriores no cambian. Solo coordinador.
// ─────────────────────────────────────────────
router.put("/:cajaId/reparto", requierePermiso("caja.configurar"), async (req, res) => {
  const { error } = await req.db.rpc("cambiar_tipo_reparto", {
    p_caja: req.params.cajaId,
    p_tipo: req.body?.tipo ?? null,
  })
  if (error) return responderError(res, error)
  return res.json({
    message:
      req.body.tipo === "equitativa"
        ? "Este ciclo se reparte en partes iguales"
        : "Este ciclo se reparte según el ahorro de cada socio",
    tipo: req.body.tipo,
  })
})

// ─────────────────────────────────────────────
// GET /api/cajas/:cajaId/configuracion-credito
// Reglas de crédito de la caja (T12; tasa desde la 037). Las ven todos los miembros: el
// socio también tiene que saber cuánto puede pedir y a qué tasa.
// ─────────────────────────────────────────────
function configCredito(fila) {
  return {
    tasa_interes: Number(fila.tasa_interes),
    monto_maximo_credito:
      fila.monto_maximo_credito === null ? null : Number(fila.monto_maximo_credito),
  }
}

router.get("/:cajaId/configuracion-credito", requierePermiso("caja.ver"), async (req, res) => {
  const { data, error } = await req.db
    .from("cajas")
    .select("tasa_interes, monto_maximo_credito")
    .eq("id", req.params.cajaId)
    .single()

  if (error) return responderError(res, error)

  return res.json(configCredito(data))
})

// ─────────────────────────────────────────────
// PUT /api/cajas/:cajaId/configuracion-credito
//   { tasa_interes?: number, monto_maximo_credito?: number | null }
// Cambia lo que venga (al menos uno). Monto null quita el límite. Solo coordinador. La
// base aplica las dos reglas en cada solicitud nueva (008 y 037); los créditos ya
// solicitados conservan su tasa.
// ─────────────────────────────────────────────
router.put(
  "/:cajaId/configuracion-credito",
  requierePermiso("caja.configurar"),
  async (req, res) => {
    const { tasa_interes: tasa, monto_maximo_credito: maximo } = req.body ?? {}
    if (tasa === undefined && maximo === undefined) {
      return res.status(400).json({ error: "Indica la tasa de interés o el monto máximo" })
    }
    const cambios = {}
    if (tasa !== undefined) {
      const problema =
        errorMonto(tasa, "La tasa") ||
        (Number(tasa) > 100 ? "La tasa anual va de 0,01 % a 100 %" : "")
      if (problema) return res.status(400).json({ error: problema, campo: "tasa_interes" })
      cambios.tasa_interes = Number(tasa)
    }
    if (maximo !== undefined) {
      if (maximo !== null) {
        const problema = errorMonto(maximo, "El monto máximo")
        if (problema) {
          return res.status(400).json({ error: problema, campo: "monto_maximo_credito" })
        }
      }
      cambios.monto_maximo_credito = maximo === null ? null : Number(maximo)
    }

    const { data, error } = await req.db
      .from("cajas")
      .update({ ...cambios, updated_at: new Date().toISOString() })
      .eq("id", req.params.cajaId)
      .select("tasa_interes, monto_maximo_credito")
      .single()

    if (error) return responderError(res, error)

    return res.json({ message: "Reglas de crédito guardadas", ...configCredito(data) })
  },
)

module.exports = router

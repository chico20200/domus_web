/**
 * Fotos de comprobantes. Se suben con el token de la persona (req.db), así las políticas
 * del bucket comprobantes (migraciones 010 y 038) deciden quién puede.
 *
 * Desde la Etapa 11 (038) la foto es obligatoria y va antes que el dinero: el cliente la
 * sube con POST /api/cajas/:cajaId/comprobantes, recibe su ruta y la manda con el registro.
 * La función de la base valida la ruta y guarda todo junto. Si el registro falla, la foto
 * se borra (exigirComprobante), salvo que otro registro ya la use.
 *
 * Para los registros viejos sin foto sigue subirYAdjuntar (011): una foto después.
 */
const supabaseAdmin = require("../config/supabaseAdmin")
const { responderError } = require("./errores")
const {
  MB,
  leerImagen: lector,
  errorImagen,
  tipoDe,
  nombreArchivo,
  responderErrorSubida,
} = require("./imagenes")

const BUCKET = "comprobantes"
const MAXIMO = 5 * MB // el mismo límite del bucket
// Cuánto dura el enlace para ver la foto: lo justo para abrirla
const SEGUNDOS_ENLACE = 300

/** El cuerpo de la petición es la imagen tal cual (sin JSON ni base64) */
const leerImagen = lector(MAXIMO)

const FALTA = "Falta la foto del comprobante"
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** La carpeta que manda el cliente: "socio:<uuid>" o "fondo:<uuid>". null si no vale */
function leerCarpeta(texto) {
  const [tipo, id, ...resto] = String(texto ?? "").split(":")
  if (resto.length || !["socio", "fondo"].includes(tipo) || !UUID.test(id ?? "")) return null
  return { tipo, id }
}

/** Ruta en el bucket: {caja}/{socio}/{archivo} o {caja}/fondos/{fondo}/{archivo} */
function rutaDe(cajaId, carpeta, archivo) {
  return carpeta.tipo === "fondo"
    ? `${cajaId}/fondos/${carpeta.id}/${archivo}`
    : `${cajaId}/${carpeta.id}/${archivo}`
}

/** La ruta que llega con el registro, recortada; null si no hay */
function leerComprobante(body) {
  const v = body?.comprobante
  return typeof v === "string" && v.trim() ? v.trim() : null
}

/** Si algún registro ya usa la ruta (entonces no se borra) */
async function enUso(ruta) {
  const consultas = [
    ["transacciones", "comprobante"],
    ["pagos_credito", "comprobante"],
    ["movimientos_fondo", "comprobante"],
    ["creditos", "comprobante_desembolso"],
    ["liquidaciones", "comprobante"],
  ].map(([tabla, columna]) =>
    supabaseAdmin.from(tabla).select("id", { head: true, count: "exact" }).eq(columna, ruta),
  )
  const respuestas = await Promise.all(consultas)
  // Ante la duda (una consulta falla), se conserva
  return respuestas.some((r) => r.error || (r.count ?? 0) > 0)
}

/**
 * Borra una foto que quedó sin registro. Solo dentro de la carpeta de esa caja y si ningún
 * registro la usa: un doble envío con la misma ruta no debe borrar la foto del primero.
 * No lanza: es limpieza.
 */
async function borrarComprobante(cajaId, ruta) {
  try {
    if (!ruta || !ruta.startsWith(`${cajaId}/`) || ruta.includes("..")) return
    if (await enUso(ruta)) return
    await supabaseAdmin.storage.from(BUCKET).remove([ruta])
  } catch {
    // Una foto suelta no estorba; no se interrumpe la respuesta
  }
}

/** Al terminar la respuesta, si fue un error, borra la foto que llegó con el registro */
function limpiarSiFalla(req, res, ruta) {
  res.on("finish", () => {
    if (res.statusCode >= 400) module.exports.borrarComprobante(req.params.cajaId, ruta)
  })
}

/** Middleware: exige `comprobante` en el cuerpo y lo deja en req.comprobante */
function exigirComprobante(req, res, next) {
  const ruta = leerComprobante(req.body)
  if (!ruta) return res.status(400).json({ error: FALTA })
  req.comprobante = ruta
  limpiarSiFalla(req, res, ruta)
  return next()
}

/** Middleware: como exigirComprobante, pero la foto es opcional (la salida sin dinero) */
function aceptarComprobante(req, res, next) {
  req.comprobante = leerComprobante(req.body)
  if (req.comprobante) limpiarSiFalla(req, res, req.comprobante)
  return next()
}

/** Sube la foto a la carpeta pedida y responde 201 { ruta }. La carpeta ya se revisó */
async function subirComprobante(req, res, carpeta) {
  const problema = errorImagen(req)
  if (problema) return res.status(400).json({ error: problema })

  const ruta = rutaDe(req.params.cajaId, carpeta, nombreArchivo(req))
  const { error } = await req.db.storage
    .from(BUCKET)
    .upload(ruta, req.body, { contentType: tipoDe(req), upsert: false })
  if (error) {
    return responderErrorSubida(
      res,
      error,
      "No tienes permiso para subir comprobantes en esta caja",
    )
  }
  return res.status(201).json({ ruta })
}

/**
 * Sube la foto a {caja}/{socio}/{uuid}.ext y la une al registro.
 * tipo: 'movimiento' | 'pago'. Responde 201 con { comprobante: true } o el error.
 */
async function subirYAdjuntar(req, res, { tipo, id, cajaId, socioId }) {
  const problema = errorImagen(req)
  if (problema) return res.status(400).json({ error: problema })

  const ruta = `${cajaId}/${socioId}/${nombreArchivo(req)}`

  const { error: errorSubida } = await req.db.storage
    .from(BUCKET)
    .upload(ruta, req.body, { contentType: tipoDe(req), upsert: false })
  if (errorSubida) {
    // La política del bucket rechaza (rol, caja bloqueada) o Storage (tamaño, tipo)
    return responderErrorSubida(
      res,
      errorSubida,
      "No tienes permiso para subir comprobantes en esta caja",
    )
  }

  const { error } = await req.db.rpc("adjuntar_comprobante", {
    p_tipo: tipo,
    p_id: id,
    p_ruta: ruta,
  })
  if (error) {
    // La foto quedó subida pero sin registro (por ejemplo, otro la adjuntó antes). Nadie
    // puede borrar comprobantes con su token; se limpia con la clave de servicio para no
    // dejar archivos sueltos. Solo se borra esta ruta, recién creada en esta petición.
    await supabaseAdmin.storage
      .from(BUCKET)
      .remove([ruta])
      .catch(() => {})
    return responderError(res, error)
  }

  return res.status(201).json({ message: "Comprobante guardado", comprobante: true })
}

/** Enlace firmado y corto para ver la foto. Responde { url } o el error */
async function enviarEnlace(req, res, ruta) {
  if (!ruta) return res.status(404).json({ error: "Este registro no tiene comprobante" })
  const { data, error } = await req.db.storage.from(BUCKET).createSignedUrl(ruta, SEGUNDOS_ENLACE)
  if (error || !data?.signedUrl) {
    return res.status(404).json({ error: "No se pudo abrir el comprobante" })
  }
  return res.json({ url: data.signedUrl, vence_en: SEGUNDOS_ENLACE })
}

module.exports = {
  FALTA,
  leerImagen,
  errorImagen,
  subirYAdjuntar,
  enviarEnlace,
  MAXIMO,
  leerCarpeta,
  rutaDe,
  leerComprobante,
  borrarComprobante,
  exigirComprobante,
  aceptarComprobante,
  subirComprobante,
}

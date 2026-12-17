// backend/routes/comprobantes.routes.js
//
// Subir la foto del comprobante antes de registrar el dinero (Etapa 11; migración 038).
// POST /api/cajas/:cajaId/comprobantes?carpeta=socio:<uuid>|fondo:<uuid>  (imagen)
//   → 201 { ruta }. El registro viaja después con { comprobante: ruta }.
// La ruta la arma el backend; el cliente solo dice de quién es la foto.
const express = require("express")
const router = express.Router({ mergeParams: true })
const verifyToken = require("../middlewares/auth.middleware")
const { requierePermiso } = require("../middlewares/permisos.middleware")
const { leerImagen, leerCarpeta, subirComprobante } = require("../utils/comprobantes")

router.use(verifyToken)

router.post("/", requierePermiso("movimientos.registrar"), leerImagen, async (req, res) => {
  const carpeta = leerCarpeta(req.query.carpeta)
  if (!carpeta) return res.status(400).json({ error: "Indica de quién es la foto" })

  // El socio o el fondo tiene que ser de esta caja (además lo revisa la política del bucket)
  const tabla = carpeta.tipo === "fondo" ? "fondos_caja" : "socios"
  const { data } = await req.db
    .from(tabla)
    .select("id")
    .eq("id", carpeta.id)
    .eq("caja_id", req.params.cajaId)
    .maybeSingle()
  if (!data) {
    return res
      .status(404)
      .json({ error: carpeta.tipo === "fondo" ? "Fondo no encontrado" : "Socio no encontrado" })
  }

  return subirComprobante(req, res, carpeta)
})

module.exports = router

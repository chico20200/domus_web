// backend/pruebas/comprobante_ruta.js
// Prueba del comprobante obligatorio en el backend (Etapa 11, T5): la carpeta que manda el
// cliente, la ruta que arma el backend, la ruta que llega con el registro y la limpieza de
// la foto cuando el registro falla. Se corre con `node backend/pruebas/comprobante_ruta.js`,
// sin dependencias ni conexión. Termina con código 1 si algún caso falla.

process.env.SUPABASE_URL ??= "http://localhost"
process.env.SUPABASE_SERVICE_KEY ??= "clave-de-prueba"

const { EventEmitter } = require("events")
const comprobantes = require("../utils/comprobantes")
const { calcularLiquidacion } = require("../utils/liquidacion")
const { leerCarpeta, rutaDe, leerComprobante, exigirComprobante, aceptarComprobante } = comprobantes

const CAJA = "11111111-1111-4111-8111-111111111111"
const SOCIO = "22222222-2222-4222-8222-222222222222"

let fallas = 0
let total = 0
function caso(nombre, ok, detalle = "") {
  total++
  if (!ok) fallas++
  console.log(`${ok ? "PASA " : "FALLA"} ${nombre}${detalle ? ` (${detalle})` : ""}`)
}
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b)

// ─── La carpeta que manda el cliente ───
caso("socio:<uuid>", igual(leerCarpeta(`socio:${SOCIO}`), { tipo: "socio", id: SOCIO }))
caso("fondo:<uuid>", igual(leerCarpeta(`fondo:${SOCIO}`), { tipo: "fondo", id: SOCIO }))
caso("socio:../x no vale", leerCarpeta("socio:../x") === null)
caso("Otro tipo no vale", leerCarpeta(`admin:${SOCIO}`) === null)
caso("Vacía no vale", leerCarpeta("") === null && leerCarpeta(undefined) === null)

// ─── La ruta que arma el backend ───
caso(
  "Ruta de un socio",
  rutaDe(CAJA, { tipo: "socio", id: SOCIO }, "a.jpg") === `${CAJA}/${SOCIO}/a.jpg`,
)
caso(
  "Ruta de un fondo",
  rutaDe(CAJA, { tipo: "fondo", id: SOCIO }, "a.jpg") === `${CAJA}/fondos/${SOCIO}/a.jpg`,
)

// ─── La ruta que llega con el registro ───
caso("Se recorta", leerComprobante({ comprobante: "  a/b  " }) === "a/b")
caso("Sin campo: null", leerComprobante({}) === null && leerComprobante(undefined) === null)
caso(
  "En blanco o no texto: null",
  leerComprobante({ comprobante: " " }) === null && leerComprobante({ comprobante: 5 }) === null,
)

// ─── Si la salida pide foto ───
const socio = { id: SOCIO, nombre: "Ana", apellido: "Uno", cedula: "1710034065", activo: true }
const base = {
  socio,
  creditos: [],
  interes: null,
  acceso: { tiene: false, propia: false, ultimo: false },
}
const sinNada = calcularLiquidacion({ ...base, cuentas: [] })
const conAhorro = calcularLiquidacion({
  ...base,
  cuentas: [{ id: "c1", numero_cuenta: "CA-1", estado: "activa", saldo: 5 }],
})
caso("Salida sin dinero: no pide foto", sinNada.pide_comprobante === false)
caso("Salida con $5 de ahorro: pide foto", conAhorro.pide_comprobante === true)

// ─── Middleware: exige la foto y la borra si el registro falla ───
function simular(middleware, body, estadoFinal) {
  const borradas = []
  const original = comprobantes.borrarComprobante
  comprobantes.borrarComprobante = async (caja, ruta) => borradas.push([caja, ruta])
  const req = { body, params: { cajaId: CAJA } }
  const res = new EventEmitter()
  let respuesta = null
  res.statusCode = 200
  res.status = (s) => {
    res.statusCode = s
    return res
  }
  res.json = (j) => {
    respuesta = j
    return res
  }
  let siguio = false
  middleware(req, res, () => (siguio = true))
  if (siguio) {
    res.statusCode = estadoFinal
    res.emit("finish")
  }
  comprobantes.borrarComprobante = original
  return { req, siguio, respuesta, estado: res.statusCode, borradas }
}

const ruta = `${CAJA}/${SOCIO}/a.jpg`
let r = simular(exigirComprobante, {}, 201)
caso(
  "Sin foto: 400 y no sigue",
  !r.siguio && r.estado === 400 && r.respuesta?.error === "Falta la foto del comprobante",
)
r = simular(exigirComprobante, { comprobante: ruta }, 201)
caso(
  "Con foto y registro bien: sigue y no borra",
  r.siguio && r.req.comprobante === ruta && r.borradas.length === 0,
)
r = simular(exigirComprobante, { comprobante: ruta }, 400)
caso(
  "La foto sube pero el registro falla: se borra",
  igual(r.borradas, [[CAJA, ruta]]),
  JSON.stringify(r.borradas),
)
r = simular(aceptarComprobante, {}, 201)
caso("Opcional sin foto: sigue", r.siguio && r.req.comprobante === null && r.borradas.length === 0)
r = simular(aceptarComprobante, { comprobante: ruta }, 409)
caso("Opcional con foto y 409: se borra", igual(r.borradas, [[CAJA, ruta]]))

console.log(`\nCOMPROBANTE (backend): ${total - fallas} de ${total} casos pasan`)
process.exit(fallas ? 1 : 0)

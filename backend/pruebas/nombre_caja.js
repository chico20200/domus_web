// backend/pruebas/nombre_caja.js
// Prueba de la regla del nombre de la caja (E9-T3): el formulario (validarNombreCaja, en
// frontend/src/lib/validacion.ts) y el backend (errorNombreCaja) dan el mismo resultado y
// el mismo mensaje en cada caso. Los mismos casos y mensajes los comprueba la base en
// pruebas/descripcion_caja.sql (034).
// Se corre con `node backend/pruebas/nombre_caja.js` (Node 22.6+ lee el .ts del frontend).
// Termina con código 1 si algún caso falla.

const { errorNombreCaja, limpiarNombreCaja } = require("../utils/validacion")

const VACIO = "Escribe el nombre de la caja"
const LARGO = "El nombre tiene de 3 a 80 caracteres"
const SIGNOS = "El nombre lleva letras, números, espacios, punto, guion, apóstrofo, º, ° o &"
const POCAS = "El nombre lleva al menos 3 letras o números"

// [nombre, mensaje esperado ("" si pasa), cómo se guarda si pasa]
const casos = [
  ["Caja N.º 3", ""],
  ["Caja N° 3", ""],
  ["Ahorro & Crédito", ""],
  ["Caja Señor de los Milagros", ""],
  ["D'Alessio-2", ""],
  ["123", ""],
  ["Ñandú", ""],
  ["  Caja    Norte  ", "", "Caja Norte"],
  ["Caja\tdel\nbarrio", "", "Caja del barrio"],
  ["éxito", "", "éxito"], // tilde escrita aparte: se guarda compuesta
  ["a".repeat(80), ""],
  ["", VACIO],
  ["   ", VACIO],
  ["AB", LARGO],
  ["#1", LARGO],
  ["a".repeat(81), LARGO],
  ["---", POCAS],
  ["º°&", POCAS],
  ["A-B", POCAS],
  ["Nºº", POCAS],
  ["Caja @Norte", SIGNOS],
  ["Caja ²", SIGNOS],
  ["Caja ½", SIGNOS],
  ["Caja_Norte", SIGNOS],
]

async function main() {
  const { validarNombreCaja, limpiarNombreCaja: limpiarFront } =
    await import("../../frontend/src/lib/validacion.ts")
  let fallos = 0
  for (const [nombre, esperado, guardado] of casos) {
    const back = errorNombreCaja(limpiarNombreCaja(nombre))
    const front = validarNombreCaja(nombre)
    const limpio = limpiarNombreCaja(nombre)
    const errores = []
    if (back !== esperado) errores.push(`backend: "${back}"`)
    if (front !== esperado) errores.push(`formulario: "${front}"`)
    if (limpio !== limpiarFront(nombre)) errores.push("limpian distinto")
    if (guardado && limpio !== guardado) errores.push(`se guarda "${limpio}"`)
    const etiqueta = JSON.stringify(
      nombre.length > 20 ? `${nombre.slice(0, 8)}… (${nombre.length})` : nombre,
    )
    if (errores.length) {
      fallos++
      console.log(`✗ ${etiqueta}: se esperaba "${esperado}"; ${errores.join("; ")}`)
    } else {
      console.log(`✓ ${etiqueta}: ${esperado || "pasa"}`)
    }
  }
  console.log(`\n${casos.length - fallos} de ${casos.length}`)
  process.exit(fallos ? 1 : 0)
}

main()

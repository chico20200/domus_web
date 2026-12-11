// backend/pruebas/telefono.js
// Prueba del teléfono (E9-T4, C-07): el perfil y la ficha usan la misma regla. El
// formulario (validarTelefono, en frontend/src/lib/validacion.ts) y el backend
// (errorTelefono) dan el mismo resultado y el mismo mensaje en cada caso. La base aplica
// la misma regla (028 y 035); lo comprueba pruebas/validacion.sql.
// Se corre con `node backend/pruebas/telefono.js` (Node 22.6+ lee el .ts del frontend).
// Termina con código 1 si algún caso falla.

const { errorTelefono } = require("../utils/validacion")

const MENSAJE = "Usa un celular de 10 dígitos (09…) o un fijo de 9 con el código de provincia"

// [teléfono, ¿pasa?]
const casos = [
  ["0991234567", true],
  ["022345678", true],
  ["072345678", true],
  ["099 123-4567", true],
  ["", true],
  ["   ", true],
  ["1234567890", false],
  ["0812345678", false],
  ["099123456", false],
  ["02234567", false],
  ["0223456789", false],
  ["012345678", false],
  ["082345678", false],
  ["12345", false],
  ["+593991234567", false],
]

async function main() {
  const { validarTelefono } = await import("../../frontend/src/lib/validacion.ts")
  let fallos = 0
  for (const [telefono, pasa] of casos) {
    const esperado = pasa ? "" : MENSAJE
    const back = errorTelefono(telefono)
    const front = validarTelefono(telefono)
    const errores = []
    if (back !== esperado) errores.push(`backend: "${back}"`)
    if (front !== esperado) errores.push(`formulario: "${front}"`)
    if (errores.length) {
      fallos++
      console.log(
        `✗ "${telefono}": se esperaba ${pasa ? "que pase" : "el mensaje"}; ${errores.join("; ")}`,
      )
    } else {
      console.log(`✓ "${telefono}": ${pasa ? "pasa" : "rechazado con el mensaje de la ficha"}`)
    }
  }
  console.log(`\n${casos.length - fallos} de ${casos.length}`)
  process.exit(fallos ? 1 : 0)
}

main()

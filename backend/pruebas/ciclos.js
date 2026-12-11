// backend/pruebas/ciclos.js
// Prueba de calcularCiclos (E9-T1): el ciclo 1 contiene la fecha de fundación.
// Se corre con `node backend/pruebas/ciclos.js`, sin dependencias.
// Termina con código 1 si algún caso falla.
//
// Para cada caso comprueba:
//   1. el ciclo 1 contiene la fundación (y tiene las fechas esperadas),
//   2. el ciclo en curso tiene las mismas fechas que con la regla anterior,
//   3. el número del ciclo en curso es el esperado.
// "Hoy" se fija en el 11/12/2026 para que el resultado no dependa del día.

process.env.TZ = "America/Guayaquil"

const { calcularCiclos } = require("../utils/ciclos")

const HOY = new Date(2026, 11, 11)

// [fundación, mes de inicio, duración, ciclo 1 esperado (inicio, fin),
//  inicio del ciclo en curso, fin del ciclo en curso, número antes, número después]
const casos = [
  ["2024-07-01", 1, 6, "2024-07-01", "2024-12-31", 6, 5],
  ["2024-07-01", 1, 12, "2024-01-01", "2024-12-31", 3, 3],
  ["2024-03-15", 1, 6, "2024-01-01", "2024-06-30", 6, 6],
  ["2024-01-01", 1, 6, "2024-01-01", "2024-06-30", 6, 6],
  ["2024-12-20", 1, 6, "2024-07-01", "2024-12-31", 6, 5],
  ["2025-02-10", 4, 6, "2024-10-01", "2025-03-31", 6, 5],
  ["2023-04-01", 4, 12, "2023-04-01", "2024-03-31", 4, 4],
  ["2024-02-10", 4, 12, "2023-04-01", "2024-03-31", 4, 4],
  ["2025-11-01", 1, 24, "2025-01-01", "2026-12-31", 1, 1],
  ["2024-08-01", 3, 3, "2024-06-01", "2024-08-31", 12, 11],
  ["2024-06-30", 1, 6, "2024-01-01", "2024-06-30", 6, 6],
  ["2024-07-01", 7, 6, "2024-07-01", "2024-12-31", 5, 5],
  ["2026-12-11", 1, 6, "2026-07-01", "2026-12-31", 2, 1],
]

// El ciclo en curso de hoy con la regla anterior a E9-T1 (ancla en el mes de
// inicio del año de fundación, o del anterior), sin descartar ciclos. La
// corrección no mueve la cuadrícula, así que sus fechas deben coincidir.
function cicloEnCursoDeLaCuadricula(fund, mesInicio, duracion) {
  const pad = (n) => String(n).padStart(2, "0")
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  const [y, m] = fund.split("-").map(Number)
  let c = new Date(m < mesInicio ? y - 1 : y, mesInicio - 1, 1)
  for (;;) {
    const fin = new Date(c.getFullYear(), c.getMonth() + duracion, 0)
    if (iso(fin) >= iso(HOY)) return { inicio: iso(c), fin: iso(fin) }
    c = new Date(c.getFullYear(), c.getMonth() + duracion, 1)
  }
}

let fallos = 0
for (const [fund, mes, dur, ini1, fin1, antes, despues] of casos) {
  const { ciclos, cicloActual } = calcularCiclos(fund, mes, dur, HOY)
  const c1 = ciclos[0]
  const esperado = cicloEnCursoDeLaCuadricula(fund, mes, dur)
  const errores = []

  if (!(c1.inicio <= fund && fund <= c1.fin))
    errores.push(`el ciclo 1 (${c1.inicio} a ${c1.fin}) no contiene la fundación`)
  if (c1.inicio !== ini1 || c1.fin !== fin1)
    errores.push(`ciclo 1 ${c1.inicio} a ${c1.fin}, se esperaba ${ini1} a ${fin1}`)
  if (cicloActual.inicio !== esperado.inicio || cicloActual.fin !== esperado.fin) {
    errores.push(
      `ciclo en curso ${cicloActual.inicio} a ${cicloActual.fin}, se esperaba ${esperado.inicio} a ${esperado.fin}`,
    )
  }
  if (cicloActual.numero !== despues)
    errores.push(
      `ciclo en curso N.º ${cicloActual.numero}, se esperaba ${despues} (antes ${antes})`,
    )

  const nombre = `${fund}, mes ${mes}, ${dur} meses`
  if (errores.length) {
    fallos++
    console.log(`✗ ${nombre}: ${errores.join("; ")}`)
  } else {
    console.log(
      `✓ ${nombre}: ciclo 1 ${c1.inicio} a ${c1.fin}; en curso N.º ${antes} → ${cicloActual.numero}`,
    )
  }
}

console.log(`\n${casos.length - fallos} de ${casos.length}`)
process.exit(fallos ? 1 : 0)

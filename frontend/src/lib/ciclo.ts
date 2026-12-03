// src/lib/ciclo.ts
// Opciones del periodo de una caja, comunes a Configuración y al asistente de creación.
import type { SelectOption } from "../components/SelectField"

export const MESES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
]

export const OPCIONES_MES: SelectOption[] = MESES.map((nombre, i) => ({
  value: String(i + 1),
  label: nombre,
}))

export const DURACIONES: SelectOption[] = [
  { value: "6", label: "6 meses" },
  { value: "12", label: "12 meses (un año)" },
  { value: "24", label: "24 meses (dos años)" },
]

/** Textos de ayuda de los campos del periodo (§8, "Ciclo de la caja") */
export const AYUDA_CICLO = {
  fundacion: "Puede ser anterior a la fecha en que la caja se registró en DOMUS.",
  duracion:
    "Es el tiempo entre dos cortes de cuentas. Al cerrarse un ciclo se reparten los intereses entre los socios.",
}

const AÑOS_DESPUES = ["del mismo año", "del año siguiente", "de dos años después"]

/**
 * Ejemplo del ciclo con lo que se eligió, debajo del mes de inicio (Etapa 8, T7; revisión
 * del 50 %): con 12 meses desde abril, "cada ciclo va de abril a marzo del año siguiente".
 * Con ciclos de menos de un año dice también dónde empieza el siguiente.
 */
export function ejemploCiclo(mes: number, duracion: number): string {
  const nombre = (i: number) => MESES[((i % 12) + 12) % 12].toLowerCase()
  const fin = mes - 1 + duracion - 1
  const años = AÑOS_DESPUES[Math.floor(fin / 12)] ?? `${Math.floor(fin / 12)} años después`
  let texto = `Cada ciclo va de ${nombre(mes - 1)} a ${nombre(fin)} ${años}`
  if (duracion < 12) {
    texto += `; el siguiente, de ${nombre(fin + 1)} a ${nombre(fin + duracion)}`
  }
  return `${texto}.`
}

import type jsPDF from "jspdf"

/**
 * El logo de DOMUS para los PDF, dibujado con trazos: se ve nítido al imprimir y no hay que
 * esperar a que cargue una imagen. Mismas formas que public/domus-icono.svg (390 × 423).
 */

type RGB = [number, number, number]
const NARANJA: RGB = [221, 154, 76]
const MIEL: RGB = [221, 187, 76]
const TERRACOTA: RGB = [217, 97, 70]
const CARBON: RGB = [43, 43, 43]

const FORMAS: { color: RGB; puntos: [number, number][] }[] = [
  {
    color: NARANJA,
    puntos: [
      [187.3, 51.3],
      [346.1, 143],
      [346.1, 326.4],
      [187.3, 418.1],
      [28.5, 326.4],
      [28.5, 143],
    ],
  },
  {
    color: MIEL,
    puntos: [
      [187.3, 98.3],
      [305.9, 166.8],
      [305.9, 303.8],
      [187.3, 372.3],
      [68.7, 303.8],
      [68.7, 166.8],
    ],
  },
  {
    color: NARANJA,
    puntos: [
      [24.5, 45],
      [105, 0],
      [105, 78.4],
      [24.5, 124.9],
    ],
  },
  {
    color: TERRACOTA,
    puntos: [
      [206, 164.5],
      [386.5, 164.5],
      [386.5, 306.5],
      [206, 306.5],
    ],
  },
  {
    color: NARANJA,
    puntos: [
      [237, 207.5],
      [292.5, 207.5],
      [292.5, 262.5],
      [237, 262.5],
    ],
  },
]

const ALTO = 11 // mm

/** Logo y nombre arriba a la derecha de la página actual. No mueve el resto del contenido */
export function dibujarMarca(doc: jsPDF, margen: number, y = 8) {
  const k = ALTO / 423
  doc.setFont("helvetica", "bold")
  doc.setFontSize(14)
  doc.setTextColor(...CARBON)
  const x0 = doc.internal.pageSize.width - margen - doc.getTextWidth("DOMUS") - 2 - 390 * k
  doc.setDrawColor(...CARBON)
  doc.setLineWidth(7 * k)
  doc.setLineJoin("round")
  for (const { color, puntos } of FORMAS) {
    const [inicio, ...resto] = puntos
    let previo = inicio
    const tramos = resto.map((p) => {
      const t = [(p[0] - previo[0]) * k, (p[1] - previo[1]) * k]
      previo = p
      return t
    })
    doc.setFillColor(...color)
    doc.lines(tramos, x0 + inicio[0] * k, y + inicio[1] * k, [1, 1], "FD", true)
  }
  doc.text("DOMUS", doc.internal.pageSize.width - margen, y + 7.6, { align: "right" })
  // Deja el documento como estaba
  doc.setFont("helvetica", "normal")
  doc.setTextColor(0)
  doc.setLineWidth(0.2)
}

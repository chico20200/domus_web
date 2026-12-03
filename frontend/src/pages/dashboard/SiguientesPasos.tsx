import { Check } from "lucide-react"
import { Panel } from "../../components/Panel"
import { EnlaceIr } from "../../components/EnlaceIr"
import type { ResumenCaja } from "../../api/resumen.types"

/**
 * Último paso del asistente de creación (§5.1, HU-C01): lo que le falta a una caja nueva
 * para empezar a operar. Solo lo ve el coordinador, y desaparece cuando la caja tiene al
 * menos una ficha de socio y otra persona con acceso. Sale de los conteos del resumen,
 * así que no hace falta guardar si ya se vio.
 *
 * Desde la Etapa 8 (T8, revisión del 50 %) cada paso lleva su número y no un círculo
 * vacío, que se leía como un botón de opción para elegir uno; al cumplirse, el número
 * cambia por un visto solo. "Ir a…" es un enlace.
 */

interface Paso {
  titulo: string
  detalle: string
  hecho: boolean
  accion: string
  ruta: string
}

export function SiguientesPasos({ resumen }: { resumen: ResumenCaja }) {
  const pasos: Paso[] = [
    {
      titulo: "Registrar las fichas de los socios",
      detalle:
        "Cada socio necesita su ficha para abrirle una cuenta de ahorro o darle un crédito. No hace falta que tenga cuenta en DOMUS.",
      hecho: resumen.totalSocios > 0,
      accion: "Ir a Socios",
      ruta: "/socios",
    },
    {
      titulo: "Invitar al tesorero",
      detalle:
        "En Configuración genera un código de invitación con el rol Tesorero y compártelo. Quien lo use entra a la caja con ese rol.",
      hecho: resumen.totalMiembros > 1,
      accion: "Ir a Configuración",
      ruta: "/configuracion?invitar=tesorero",
    },
  ]

  if (pasos.every((p) => p.hecho)) return null

  return (
    <Panel titulo="Siguientes pasos" descripcion="Lo que falta para que la caja empiece a operar.">
      <ol className="flex flex-col gap-4">
        {pasos.map((p, i) => (
          <li key={p.titulo} className="flex flex-wrap items-start gap-4">
            {p.hecho ? (
              <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-surface-2 text-estado-ok">
                <Check size={16} strokeWidth={2.5} aria-hidden="true" />
                <span className="sr-only">Hecho:</span>
              </span>
            ) : (
              <span
                className="flex size-6 shrink-0 items-center justify-center rounded-md bg-surface-2 text-xs font-semibold text-secondary"
                aria-hidden="true"
              >
                {i + 1}
              </span>
            )}
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <p
                className={`pt-0.5 text-sm font-medium ${p.hecho ? "text-secondary line-through" : "text-primary"}`}
              >
                {p.titulo}
              </p>
              {!p.hecho && <p className="text-sm text-secondary">{p.detalle}</p>}
              {!p.hecho && <EnlaceIr to={p.ruta}>{p.accion}</EnlaceIr>}
            </div>
          </li>
        ))}
      </ol>
    </Panel>
  )
}

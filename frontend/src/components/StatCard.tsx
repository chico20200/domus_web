import type { LucideIcon } from "lucide-react"

/**
 * Tarjeta de métrica (especificaciones §3.1, división de Card). Un número con su etiqueta:
 *
 *   <StatCard etiqueta="Socios activos" valor={12} detalle="15 miembros del sistema"
 *     icono={Users} />
 *
 * `destacada` marca la métrica principal de una rejilla (el saldo total en el Dashboard).
 * No lleva relleno naranja como la Card vieja: el relleno de acción queda para el botón
 * principal (§2.2), y una tarjeta naranja competía con él. Se destaca con un borde de
 * 2 px en el color de acción y el valor un paso más grande en pantallas anchas.
 */

interface StatCardProps {
  etiqueta: string
  valor: string | number
  detalle?: string
  icono?: LucideIcon
  destacada?: boolean
}

export function StatCard({
  etiqueta,
  valor,
  detalle,
  icono: Icono,
  destacada = false,
}: StatCardProps) {
  return (
    <div
      className={[
        "flex flex-col gap-1 rounded-xl bg-surface",
        destacada ? "border-2 border-accion-texto p-[15px]" : "border border-base p-4",
      ].join(" ")}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-secondary">{etiqueta}</span>
        {Icono && <Icono size={20} className="shrink-0 text-muted" aria-hidden="true" />}
      </div>
      <span
        className={[
          "font-bold tracking-tight text-primary tabular-nums",
          destacada ? "text-2xl xl:text-3xl" : "text-2xl",
        ].join(" ")}
      >
        {valor}
      </span>
      {detalle && <span className="text-sm text-secondary">{detalle}</span>}
    </div>
  )
}

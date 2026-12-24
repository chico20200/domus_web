import type { LucideIcon } from "lucide-react"

/** Botón cuadrado de 32 px (36 px bajo 768 px, E9-T10) con solo un ícono. El texto va en aria-label */
export function BotonIcono({
  icono: Icono,
  etiqueta,
  onClick,
}: {
  icono: LucideIcon
  etiqueta: string
  onClick?: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={etiqueta}
      title={etiqueta}
      className="flex size-10 shrink-0 md:size-9 items-center justify-center rounded-lg border border-base text-secondary transition-colors hover:bg-surface-2 hover:text-primary focus-visible:outline-2 focus-visible:outline-focus"
    >
      <Icono size={18} aria-hidden="true" />
    </button>
  )
}

import { Link } from "react-router-dom"
import { ArrowRight } from "lucide-react"

/**
 * "Ir a…": lleva a otra sección, así que es un enlace y no un botón (Etapa 8, T8; revisión
 * del 50 %). Se puede abrir en otra pestaña y el lector de pantalla lo anuncia como enlace.
 * Los botones quedan para lo que hace algo en la misma pantalla.
 */
export function EnlaceIr({ to, children }: { to: string; children: string }) {
  return (
    <Link
      to={to}
      className="inline-flex w-fit items-center gap-1 rounded-sm text-sm max-md:-my-2 max-md:py-2 font-medium text-accion-texto underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      {children}
      <ArrowRight size={14} aria-hidden="true" />
    </Link>
  )
}

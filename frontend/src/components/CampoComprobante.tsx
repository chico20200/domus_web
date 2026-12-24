import { useEffect, useMemo, useRef, useState } from "react"
import { Camera, X } from "lucide-react"
import { Button } from "./Button"
import { ErrorImagen, reducirImagen } from "../lib/imagen"

/**
 * Foto del comprobante al registrar dinero. Desde la Etapa 11 (038) es obligatoria: el
 * formulario no se envía sin ella. En el celular el sistema ofrece la cámara o la galería.
 * La foto se reduce aquí y se sube justo antes de registrar (registrarConComprobante).
 */
export function CampoComprobante({
  valor,
  onCambio,
  titulo = "Foto del comprobante",
  ayuda = "Una foto del recibo, de la cartilla, de la hoja de registro o del dinero entregado, como respaldo del registro.",
  error: errorExterno,
}: {
  valor: Blob | null
  onCambio: (imagen: Blob | null) => void
  /** Sin "(obligatoria)": se agrega solo */
  titulo?: string
  ayuda?: string
  /** El del formulario al enviar sin foto */
  error?: string
}) {
  const entrada = useRef<HTMLInputElement>(null)
  const [procesando, setProcesando] = useState(false)
  const [error, setError] = useState("")

  // La vista previa sigue a la imagen elegida y se libera al cambiarla
  const vista = useMemo(() => (valor ? URL.createObjectURL(valor) : null), [valor])
  useEffect(() => {
    if (vista) return () => URL.revokeObjectURL(vista)
  }, [vista])

  async function elegir(archivo: File | undefined) {
    if (!archivo) return
    setError("")
    setProcesando(true)
    try {
      onCambio(await reducirImagen(archivo))
    } catch (err) {
      setError(err instanceof ErrorImagen ? err.message : "No se pudo preparar la foto")
    } finally {
      setProcesando(false)
      // Permite volver a elegir el mismo archivo después de quitarlo
      if (entrada.current) entrada.current.value = ""
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium text-primary">
        {titulo} <span className="text-secondary">(obligatoria)</span>
      </span>
      {vista ? (
        <div className="flex items-center gap-3">
          <img
            src={vista}
            alt="Vista previa del comprobante"
            className="h-16 w-16 rounded-lg border border-base object-cover"
          />
          <Button label="Quitar foto" variant="ghost" icon={X} onClick={() => onCambio(null)} />
        </div>
      ) : (
        <div>
          <Button
            label="Tomar o elegir foto"
            variant="secondary"
            icon={Camera}
            loading={procesando}
            onClick={() => entrada.current?.click()}
          />
        </div>
      )}
      <p className="text-sm text-secondary">{ayuda} Sin la foto no se puede registrar.</p>
      {(error || (!valor && errorExterno)) && (
        <p className="text-sm text-destructivo" role="alert">
          {error || errorExterno}
        </p>
      )}
      <input
        ref={entrada}
        type="file"
        accept="image/*"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => elegir(e.target.files?.[0])}
      />
    </div>
  )
}

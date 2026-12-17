import { useState } from "react"
import { Modal } from "../../components/Modal"
import { Form } from "../../components/Form"
import { Button } from "../../components/Button"
import { CampoComprobante } from "../../components/CampoComprobante"
import { creditosService } from "../../api/creditos.service"
import { registrarConComprobante } from "../../api/comprobantes.service"
import { moneda } from "../../lib/format"

/**
 * Aprobar una solicitud y desembolsar (Etapa 11). Antes era una confirmación; ahora pide
 * la foto del desembolso, obligatoria (038): el recibo firmado por el socio o el dinero
 * entregado. La foto se sube a la carpeta del socio y viaja con la aprobación.
 */

interface Props {
  cajaId: string
  creditoId: string
  socioId: string
  nombreSocio: string
  monto: number
  plazoMeses: number
  onCerrar: () => void
  onAprobado: () => void | Promise<void>
}

export function AprobarModal({
  cajaId,
  creditoId,
  socioId,
  nombreSocio,
  monto,
  plazoMeses,
  onCerrar,
  onAprobado,
}: Props) {
  const [foto, setFoto] = useState<Blob | null>(null)
  const [errorFoto, setErrorFoto] = useState("")
  const [error, setError] = useState("")
  const [enviando, setEnviando] = useState(false)

  async function aprobar() {
    setError("")
    if (!foto) return setErrorFoto("Agrega la foto del desembolso")
    setEnviando(true)
    try {
      await registrarConComprobante(cajaId, { socioId }, foto, (ruta) =>
        creditosService.aprobar(cajaId, creditoId, ruta),
      )
      await onAprobado()
    } catch (err) {
      // La foto se queda en el formulario para volver a intentar
      setError(err instanceof Error ? err.message : "No se pudo aprobar el crédito")
      setEnviando(false)
    }
  }

  return (
    <Modal
      abierto
      onCerrar={onCerrar}
      titulo={`¿Aprobar el crédito de ${nombreSocio}?`}
      cerrarAlClicFuera={false}
    >
      <Form
        onSubmit={aprobar}
        error={error}
        actions={
          <>
            <Button type="submit" label="Aprobar y desembolsar" loading={enviando} />
            <Button label="Cancelar" variant="ghost" onClick={onCerrar} disabled={enviando} />
          </>
        }
      >
        <p className="text-sm text-secondary">
          Se desembolsan {moneda(monto)} con fecha de hoy y se fijan los vencimientos de las{" "}
          {plazoMeses} cuotas. Después de aprobarlo ya no se puede editar.
        </p>
        <CampoComprobante
          titulo="Foto del desembolso"
          ayuda="Una foto del recibo firmado por el socio o del dinero entregado."
          valor={foto}
          onCambio={(f) => {
            setFoto(f)
            setErrorFoto("")
          }}
          error={errorFoto}
        />
      </Form>
    </Modal>
  )
}

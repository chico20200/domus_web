import { useState } from "react"
import { Modal } from "../../components/Modal"
import { Form } from "../../components/Form"
import { Button } from "../../components/Button"
import { TextareaField } from "../../components/TextareaField"
import { creditosService } from "../../api/creditos.service"
import { numeroCredito } from "../../lib/creditos"

/**
 * Rechazar una solicitud de crédito pendiente (E9-T2). Pide un motivo de 10 a 300
 * caracteres, que el socio verá en "Mis créditos". La base aplica las mismas reglas
 * (migración 033); aquí se avisan antes para no esperar al error.
 */

const MINIMO = 10
const MAXIMO = 300

interface Props {
  cajaId: string
  creditoId: string
  numero: number
  nombreSocio: string
  onCerrar: () => void
  onRechazada: () => void | Promise<void>
}

export function RechazarSolicitudModal({
  cajaId,
  creditoId,
  numero,
  nombreSocio,
  onCerrar,
  onRechazada,
}: Props) {
  const [motivo, setMotivo] = useState("")
  const [errorMotivo, setErrorMotivo] = useState("")
  const [error, setError] = useState("")
  const [enviando, setEnviando] = useState(false)

  async function rechazar() {
    setError("")
    // Se cuentan caracteres, como la base (un emoji es uno)
    const largo = [...motivo.trim()].length
    if (largo < MINIMO) {
      setErrorMotivo(`Escribe el motivo del rechazo (al menos ${MINIMO} caracteres)`)
      return
    }
    if (largo > MAXIMO) {
      setErrorMotivo(`El motivo del rechazo tiene como máximo ${MAXIMO} caracteres`)
      return
    }
    setEnviando(true)
    try {
      await creditosService.rechazar(cajaId, creditoId, motivo.trim())
      await onRechazada()
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : "No se pudo rechazar la solicitud"
      // Un error del motivo va en su campo; cualquier otro, arriba de los botones
      if (/motivo/i.test(mensaje)) setErrorMotivo(mensaje)
      else setError(mensaje)
      setEnviando(false)
    }
  }

  return (
    <Modal
      abierto
      onCerrar={onCerrar}
      titulo={`¿Rechazar la solicitud de ${nombreSocio}?`}
      cerrarAlClicFuera={false}
    >
      <Form
        onSubmit={rechazar}
        error={error}
        actions={
          <>
            <Button
              type="submit"
              label="Rechazar la solicitud"
              variant="destructive"
              loading={enviando}
            />
            <Button label="Cancelar" variant="ghost" onClick={onCerrar} disabled={enviando} />
          </>
        }
      >
        <p className="text-sm text-secondary">
          La solicitud {numeroCredito(numero)} queda rechazada y ya no se puede aprobar.{" "}
          {nombreSocio} verá el motivo.
        </p>
        <TextareaField
          label="Motivo"
          name="motivo"
          value={motivo}
          onChange={(e) => {
            setMotivo(e.target.value)
            setErrorMotivo("")
          }}
          hint="Por qué no se aprueba. Por ejemplo: la caja no tiene fondos suficientes este mes."
          error={errorMotivo}
          maxLength={MAXIMO}
          rows={3}
          required
        />
      </Form>
    </Modal>
  )
}

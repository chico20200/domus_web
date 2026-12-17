import { useState } from "react"
import { Modal } from "../../components/Modal"
import { Form } from "../../components/Form"
import { Button } from "../../components/Button"
import { TextField } from "../../components/TextField"
import { SelectField } from "../../components/SelectField"
import { AYUDA } from "../../lib/ayuda"
import { creditosService } from "../../api/creditos.service"
import type { Socio } from "../../api/socios.types"
import { moneda, porcentaje } from "../../lib/format"

/**
 * Solicitud de crédito para un socio de la caja. Queda pendiente hasta que se aprueba.
 * Pide socio, monto y plazo: la tasa es la de la caja, que fija el coordinador en
 * Configuración (revisión del 11 dic; la base la pone, 037). Muestra una estimación con
 * la misma fórmula de la base (interés simple sobre el capital:
 * total = capital × (1 + tasa anual × meses / 12)).
 */

interface Props {
  cajaId: string
  socios: Socio[]
  /** Lo que presta la caja como máximo en un crédito; null es sin límite */
  montoMaximo: number | null
  /** Tasa anual (%) de la caja, la que llevará la solicitud */
  tasa: number
  onCerrar: () => void
  onCreado: () => void | Promise<void>
}

type Errores = Partial<Record<"socio" | "monto" | "plazo", string>>

export function NuevaSolicitudModal({
  cajaId,
  socios,
  montoMaximo,
  tasa,
  onCerrar,
  onCreado,
}: Props) {
  const [socioId, setSocioId] = useState("")
  const [monto, setMonto] = useState("")
  const [plazo, setPlazo] = useState("")
  const [errores, setErrores] = useState<Errores>({})
  const [errorGeneral, setErrorGeneral] = useState("")
  const [guardando, setGuardando] = useState(false)

  const m = Number(monto)
  const p = Number(plazo)
  const estimacion =
    m > 0 && Number.isInteger(p) && p > 0
      ? (() => {
          const total = +(m * (1 + (tasa / 100) * (p / 12))).toFixed(2)
          return { total, interes: +(total - m).toFixed(2), cuota: +(total / p).toFixed(2) }
        })()
      : null

  function validar(): Errores {
    const e: Errores = {}
    if (!socioId) e.socio = "Elige el socio que recibe el crédito"
    // Los mismos límites que la base (migración 005)
    if (!(m > 0)) e.monto = "Indica un monto mayor que 0"
    else if (Math.round(m * 100) / 100 !== m) e.monto = "Usa hasta dos decimales"
    else if (montoMaximo !== null && m > montoMaximo)
      e.monto = `La caja presta hasta ${moneda(montoMaximo)} por crédito`
    if (!(Number.isInteger(p) && p > 0 && p <= 120))
      e.plazo = "Indica un número entero de 1 a 120 meses"
    return e
  }

  // Al editar un campo se borra su error; se vuelve a validar al enviar
  function limpiar(campo: keyof Errores) {
    if (errores[campo]) setErrores((e) => ({ ...e, [campo]: undefined }))
  }

  async function enviar() {
    const e = validar()
    setErrores(e)
    setErrorGeneral("")
    if (Object.keys(e).length > 0) return
    setGuardando(true)
    try {
      await creditosService.crear(cajaId, {
        socio_id: socioId,
        monto_solicitado: m,
        plazo_meses: p,
      })
      await onCreado()
    } catch (err) {
      setErrorGeneral(err instanceof Error ? err.message : "No se pudo crear la solicitud")
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Modal
      abierto
      onCerrar={onCerrar}
      titulo="Nueva solicitud de crédito"
      ayuda={AYUDA.crearCredito}
      descripcion="Se otorga solo a socios de esta caja. Queda pendiente hasta que se apruebe y desembolse."
      cerrarAlClicFuera={false}
    >
      <Form
        onSubmit={enviar}
        error={errorGeneral}
        actions={
          <>
            <Button type="submit" label="Crear solicitud" loading={guardando} />
            <Button label="Cancelar" variant="ghost" onClick={onCerrar} />
          </>
        }
      >
        <SelectField
          label="Socio"
          value={socioId}
          onChange={(e) => {
            setSocioId(e.target.value)
            limpiar("socio")
          }}
          placeholder="Selecciona un socio…"
          options={socios.map((s) => ({
            value: s.id,
            label: `${s.nombre} ${s.apellido} · ${s.cedula}`,
          }))}
          error={errores.socio}
          hint={socios.length === 0 ? "No hay socios activos en esta caja." : undefined}
          required
        />
        <TextField
          label="Monto ($)"
          type="number"
          inputMode="decimal"
          min={0}
          step="0.01"
          value={monto}
          onChange={(e) => {
            setMonto(e.target.value)
            limpiar("monto")
          }}
          placeholder="1000"
          max={montoMaximo ?? undefined}
          hint={
            montoMaximo !== null ? `Hasta ${moneda(montoMaximo)}, el máximo de la caja.` : undefined
          }
          error={errores.monto}
          required
        />
        <TextField
          label="Plazo (meses)"
          type="number"
          inputMode="numeric"
          min={1}
          step={1}
          value={plazo}
          onChange={(e) => {
            setPlazo(e.target.value)
            limpiar("plazo")
          }}
          placeholder="12"
          hint="Número de cuotas mensuales."
          error={errores.plazo}
          required
        />

        <dl
          aria-live="polite"
          className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-1 rounded-lg bg-surface-2 p-4 text-sm"
        >
          <dt className="text-secondary">Tasa anual de la caja</dt>
          <dd className="text-right text-primary tabular-nums">{porcentaje(tasa)}</dd>
          {estimacion && (
            <>
              <dt className="text-secondary">Interés total</dt>
              <dd className="text-right text-primary tabular-nums">
                {moneda(estimacion.interes)}
              </dd>
              <dt className="text-secondary">Total a pagar</dt>
              <dd className="text-right text-primary tabular-nums">{moneda(estimacion.total)}</dd>
              <dt className="text-secondary">Cuota mensual aproximada</dt>
              <dd className="text-right font-medium text-primary tabular-nums">
                {moneda(estimacion.cuota)}
              </dd>
            </>
          )}
        </dl>
      </Form>
    </Modal>
  )
}

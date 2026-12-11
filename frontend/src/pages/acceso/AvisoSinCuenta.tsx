import { EnlaceAcceso } from "../../components/layout/PaginaAcceso"

/**
 * Aviso para un correo sin cuenta (3 dic; E9-T5): sugiere crear la cuenta con ese correo,
 * que llega ya escrito al registro. Lo usan el login y "¿Olvidaste tu contraseña?".
 */
export function AvisoSinCuenta({ email }: { email: string }) {
  return (
    <div className="rounded-lg bg-surface-2 p-4 text-sm text-primary">
      <p>
        ¿Es tu primera vez en DOMUS?{" "}
        <EnlaceAcceso a="/register" estado={{ email }}>
          Crea una cuenta con este correo
        </EnlaceAcceso>
      </p>
    </div>
  )
}

// src/lib/ayuda.ts
import type { TextoAyuda } from "../components/InfoTip"

/**
 * Los once textos de ayuda de las especificaciones §8, uno por concepto, para `InfoTip`,
 * más los tres de la Etapa 7 (§12): salida con liquidación, reactivar una ficha y
 * eliminar la caja.
 *
 * BORRADOR: están escritos a partir de §8 y de lo que hace el código hoy. Deben coincidir
 * con el Marco Teórico del documento de TIC, que no está en el repositorio; ver ESTADO.md.
 * Cada texto se usa en todos los lugares donde aparece su concepto, así que corregirlo
 * aquí lo corrige en todas las pantallas.
 */

export type ConceptoAyuda =
  | "crearCaja"
  | "datosCaja"
  | "cicloCaja"
  | "codigoInvitacion"
  | "crearSocio"
  | "abrirCuenta"
  | "crearCredito"
  | "aprobarCredito"
  | "abonoPrepago"
  | "distribucionIntereses"
  | "estadoCuenta"
  | "rolMembresia"
  | "salidaSocio"
  | "reactivarSocio"
  | "eliminarCaja"

export const AYUDA: Record<ConceptoAyuda, TextoAyuda> = {
  crearCaja: {
    titulo: "Crear una caja",
    que: "Una caja en DOMUS representa una organización real: la caja de ahorro de un barrio, una asociación o un grupo de familias. Sus datos quedan separados de los de cualquier otra caja.",
    pasa: "La caja se crea con su periodo y tú quedas como su coordinador: configuras la caja, invitas a los demás miembros y decides el rol de cada uno.",
    necesitas:
      "El nombre de la organización, una frase de al menos 20 caracteres sobre para quién es y qué hace, su fecha de fundación y cada cuánto hace el corte de cuentas. El nombre y la descripción se pueden corregir después en Configuración.",
  },
  datosCaja: {
    titulo: "Nombre y descripción de la caja",
    que: "Cómo se llama la caja y una frase sobre para quién es y qué hace. Todos sus miembros los ven al elegirla en Mis cajas.",
    pasa: "El nombre nuevo se ve enseguida en todas las pantallas. Para eliminar la caja se escribe el nombre que tenga en ese momento.",
    necesitas:
      "Ser coordinador de una caja activa. El nombre tiene de 3 a 80 caracteres (letras, números, espacios, punto, guion, apóstrofo, º, ° y &) y la descripción, de 20 a 300.",
  },
  cicloCaja: {
    titulo: "Ciclo de la caja",
    que: "Es el periodo entre dos cortes de cuentas. Si el ciclo dura 12 meses y empieza en abril, va de abril a marzo del año siguiente.",
    pasa: "Al cerrarse un ciclo se reparten entre los socios los intereses que pagaron los créditos durante ese periodo, y empieza el siguiente.",
    necesitas:
      "La fecha de fundación de la caja, que puede ser anterior a su registro en DOMUS, cuántos meses dura cada ciclo y el mes en que empieza.",
  },
  codigoInvitacion: {
    titulo: "Código de invitación",
    que: "Es la forma de entrar a una caja que ya existe. Lo genera el coordinador de esa caja desde su Configuración.",
    pasa: "Quien lo usa entra a la caja con el rol que el coordinador eligió al generarlo. El código sirve una sola vez y vence a los 7 días.",
    necesitas:
      "Para generarlo, ser coordinador de la caja. Para usarlo, tener una cuenta en DOMUS y el código que te dieron.",
  },
  crearSocio: {
    titulo: "Registrar un socio",
    que: "La ficha de socio es el registro contable de una persona dentro de la caja: a su nombre se abren las cuentas de ahorro y se otorgan los créditos.",
    pasa: "La registra el coordinador o el tesorero, porque no todos los socios tienen teléfono o computadora. Si el socio entra después a la caja con un código de invitación y su cuenta de DOMUS usa el mismo correo, la ficha se vincula sola y puede ver sus ahorros.",
    necesitas:
      "Nombres y apellidos (solo letras, de 3 a 60 caracteres cada uno), cédula ecuatoriana de 10 dígitos y fecha de ingreso del socio. Teléfono, correo y dirección son opcionales; el correo solo sirve para el vínculo.",
  },
  abrirCuenta: {
    titulo: "Abrir una cuenta de ahorro",
    que: "Es la libreta de un socio dentro de esta caja: en ella se registran sus depósitos y retiros y se lleva su saldo.",
    pasa: "La cuenta empieza con saldo cero y queda lista para registrar depósitos. Un socio puede tener más de una cuenta.",
    necesitas: "Que el socio tenga su ficha registrada en la caja.",
  },
  crearCredito: {
    titulo: "Solicitar un crédito",
    que: "Es un préstamo de la caja a uno de sus socios. Solo se otorga entre socios de la misma caja, con el dinero que ahorran todos.",
    pasa: "La solicitud queda pendiente hasta que el tesorero la apruebe o la rechace con un motivo, que el socio puede ver. Lleva la tasa de interés anual de la caja, que fija el coordinador en Configuración. El plazo es el número de meses para devolverlo: el monto con su interés se divide en cuotas mensuales iguales, cada una con una parte de capital y una de interés. Esa es la tabla de amortización.",
    necesitas: "La ficha del socio, el monto y el plazo en meses.",
  },
  aprobarCredito: {
    titulo: "Aprobar un crédito",
    que: "Es el paso que convierte la solicitud en un préstamo entregado.",
    pasa: "Se registra el desembolso con la fecha de hoy y se fijan las fechas de las cuotas: cada una vence el último día de su mes. Desde ese momento el crédito no se puede editar.",
    necesitas:
      "Revisar el monto, la tasa y el plazo, tener el dinero para entregarlo al socio y una foto del desembolso: el recibo firmado o el dinero entregado. Sin la foto no se aprueba.",
  },
  abonoPrepago: {
    titulo: "Formas de pago",
    que: "Cada cuota tiene una parte de capital, que devuelve lo prestado, y una de interés, que es lo que gana la caja.",
    pasa: "El pago completo cubre las dos partes de la cuota. Solo interés deja el capital pendiente y solo capital deja el interés pendiente: la cuota no queda pagada hasta cubrir ambas. El pago adelantado entrega capital de más: se aplica desde la última cuota hacia atrás, y las cuotas que cubre enteras ya no cobran interés.",
    necesitas: "Que el crédito esté aprobado y tenga cuotas por pagar.",
  },
  distribucionIntereses: {
    titulo: "Distribución de intereses",
    que: "Es el reparto entre los socios de los intereses que la caja cobró por sus créditos. El coordinador elige en Configuración cómo se reparte cada ciclo: distribución equitativa o diferenciada.",
    pasa: "Equitativa: el interés de cada mes se divide en partes iguales entre los socios activos de ese mes. Diferenciada: cada mes el interés se divide para el ahorro total de la caja, y a cada socio le corresponde esa tasa sobre su saldo. En los dos, cada socio recibe su parte redondeada hacia abajo al centavo; los centavos que sobran se pasan a Fondos de caja cuando el ciclo cierra.",
    necesitas:
      "El periodo de la caja configurado, y depósitos y pagos de interés registrados en el ciclo.",
  },
  estadoCuenta: {
    titulo: "Estado de la cuenta",
    que: "Es la situación de tu cuenta de usuario en DOMUS, distinta de las cuentas de ahorro.",
    pasa: "Pendiente: falta confirmar el correo. Activa: el correo está confirmado y puedes usar DOMUS. Bloqueada: la administración de DOMUS la deshabilitó y el motivo se muestra junto al estado. Es el estado de tu cuenta, no el de tus cajas: tus cajas y tu rol en cada una están en Mis cajas.",
    necesitas:
      "Para activarla, confirmar tu correo con el enlace que te llegó al registrarte. Si está bloqueada, escribir a la administración de DOMUS.",
  },
  rolMembresia: {
    titulo: "Rol y membresía",
    que: "Ser miembro de una caja es tener acceso a ella. El rol dice qué puedes hacer ahí: socio consulta sus ahorros, créditos y solicitudes sin modificarlos, tesorero registra la operación y coordinador además configura la caja.",
    pasa: "El rol es de cada caja: la misma cuenta puede ser coordinador en una caja y socio en otra. Lo asigna el coordinador con el código de invitación y puede cambiarlo después.",
    necesitas: "Un código de invitación, o crear la caja, que te deja como coordinador.",
  },
  salidaSocio: {
    titulo: "Salida con liquidación",
    que: "Es el cierre de cuentas de un socio que deja la caja: recibe sus ahorros y su parte del interés del ciclo hasta el día de su salida, y de eso se le retiene lo que aún debe de sus créditos.",
    pasa: "Sus créditos quedan pagados con lo retenido (el interés de las cuotas que aún no vencían no se cobra), sus solicitudes sin aprobar se anulan, sus cuentas se cierran y su ficha queda inactiva. Si tenía acceso a la caja en DOMUS, lo pierde. La liquidación queda guardada y se descarga en PDF para firmar.",
    necesitas:
      "Ser coordinador, y que sus ahorros alcancen para cubrir lo que debe. Tu propia salida solo la registras si eres el último socio activo; si hay otros, la registra otro coordinador.",
  },
  reactivarSocio: {
    titulo: "Reactivar una ficha",
    que: "Es el reingreso de una persona que salió de la caja: su ficha vuelve a estar activa, con su historia anterior y su liquidación guardadas.",
    pasa: "Empieza un periodo nuevo de membresía desde hoy; el tiempo que estuvo fuera no cuenta para el reparto de intereses. Sus cuentas siguen cerradas hasta que se reabran en Ahorros, y si quiere volver a entrar a DOMUS necesita un código de invitación.",
    necesitas: "Ser coordinador, revisar sus datos de antes y escribir su dirección actual.",
  },
  eliminarCaja: {
    titulo: "Eliminar la caja",
    que: "Es el cierre definitivo de la caja, cuando la organización deja de funcionar y todos sus socios ya salieron con su liquidación.",
    pasa: "Nadie puede registrar nada más en ella y sus códigos de invitación dejan de servir. Sus datos se conservan: sus miembros la ven como caja eliminada, pueden consultarla y quitarla de su lista cuando quieran. No se deshace.",
    necesitas:
      "Ser coordinador, que no queden socios activos, créditos pendientes ni en curso, ahorros, ni dinero en los fondos de caja, y escribir el nombre de la caja para confirmar.",
  },
}

import type { ComponentType, SVGProps } from 'react'
import { LockIcon, ShieldCheckIcon, ZapIcon } from '../../../shared/components/icons'

interface Benefit {
  icon: ComponentType<SVGProps<SVGSVGElement>>
  text: string
}

// Las tres son ciertas hoy: vender exige correo UISEK verificado + aprobación; verificar es un código;
// y el perfil público del vendedor no incluye el correo institucional.
const BENEFITS: Benefit[] = [
  { icon: ShieldCheckIcon, text: 'Solo estudiantes verificados' },
  { icon: ZapIcon, text: 'Verificar toma menos de 1 minuto' },
  { icon: LockIcon, text: 'Tu correo no se muestra públicamente' },
]

export function TrustBenefits() {
  return (
    <ul className="space-y-2.5 px-1">
      {BENEFITS.map(({ icon: Icon, text }) => (
        <li key={text} className="flex items-center gap-2.5 text-[13px] text-ink-700">
          <Icon aria-hidden="true" className="h-4 w-4 shrink-0 text-brand-700" />
          {text}
        </li>
      ))}
    </ul>
  )
}

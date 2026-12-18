import { useMemo, useState } from 'react'
import { Button, EmptyState, PageHero } from '../../../shared/components'
import { BackButton } from '../../../shared/components/BackButton'
import { ChevronDownIcon, SearchIcon, XIcon } from '../../../shared/components/icons'
import { usePageTitle } from '../../../shared/hooks/usePageTitle'

type FaqCategoryId = 'account' | 'reservations' | 'qr' | 'strikes' | 'selling'

interface FaqItem {
  id: string
  category: FaqCategoryId
  question: string
  answer: string
  keywords: string[]
}

interface FaqCategory {
  id: FaqCategoryId
  title: string
}

const CATEGORIES: FaqCategory[] = [
  { id: 'account', title: 'Cuenta y verificación de correo' },
  { id: 'reservations', title: 'Reservar y pagar al retirar' },
  { id: 'qr', title: 'Usar el código QR' },
  { id: 'strikes', title: 'Strikes y disputas' },
  { id: 'selling', title: 'Vender en el campus' },
]

const FAQ_ITEMS: FaqItem[] = [
  {
    id: 'create-account',
    category: 'account',
    question: '¿Cómo creo mi cuenta y verifico mi correo?',
    answer:
      'Puedes explorar las ventas de hoy sin cuenta. Para reservar, crea una cuenta con tu correo personal o @uisek.edu.ec. Al entrar a la pantalla de verificación enviamos automáticamente un código de 6 dígitos a tu correo (vence en 10 minutos) y, al completar los dígitos, se valida al instante.',
    keywords: ['registro', 'crear cuenta', 'otp', 'código', 'correo', 'email', 'uisek'],
  },
  {
    id: 'otp-not-arriving',
    category: 'account',
    question: 'No me llega el código de verificación, ¿qué puedo hacer?',
    answer:
      'Revisa tu carpeta de spam o correo no deseado y confirma que escribiste bien tu dirección. Si no aparece, espera la cuenta regresiva de 60 segundos y presiona «Reenviar código». Por seguridad se permiten hasta 3 envíos cada 15 minutos.',
    keywords: ['spam', 'reenviar', 'no llega', 'código', 'otp', 'correo', 'verificación'],
  },
  {
    id: 'how-to-reserve',
    category: 'reservations',
    question: '¿Cómo reservo un producto y cuándo pago?',
    answer:
      'Abre una venta en Inicio, elige las cantidades y presiona «Revisar y reservar». Al confirmar, apartas tu stock sin ningún cobro en línea: U-Trade no procesa pagos ni pide tarjetas. Pagas directamente al vendedor cuando retiras tu pedido en efectivo, transferencia, DeUna o Peigo según los métodos de la venta.',
    keywords: ['reservar', 'pago', 'efectivo', 'transferencia', 'deuna', 'peigo', 'retirar', 'tarjeta'],
  },
  {
    id: 'cancel-limit',
    category: 'reservations',
    question: '¿Cuántas reservas activas puedo tener y hasta cuándo puedo cancelar?',
    answer:
      'Puedes tener hasta 5 reservas confirmadas al mismo tiempo. Si cambias de opinión, entra a Pedidos y cancela sin penalización (0 strikes) hasta 30 minutos antes de la hora de cierre de la venta.',
    keywords: ['cancelar', 'límite', '5 reservas', '30 minutos', 'plazo', 'sin strike'],
  },
  {
    id: 'qr-where-offline',
    category: 'qr',
    question: '¿Dónde encuentro mi código QR y funciona sin internet?',
    answer:
      'Apenas confirmas tu reserva, tu código aparece en la pestaña Pedidos. Al abrir el detalle de tu pedido, el ticket QR se guarda localmente en tu teléfono para que puedas mostrarlo incluso si no tienes señal en el campus.',
    keywords: ['qr', 'código', 'pedidos', 'offline', 'sin internet', 'ticket', 'retiro'],
  },
  {
    id: 'qr-manual-code',
    category: 'qr',
    question: '¿Qué pasa si la cámara del vendedor no puede leer mi QR?',
    answer:
      'Cada reserva tiene un código manual corto (por ejemplo UT-7K9P2M) visible justo encima del QR. El vendedor puede escribir ese código en la pestaña «Código manual» del validador para confirmar tu entrega.',
    keywords: ['manual', 'cámara', 'código', 'ut-', 'qr', 'entrega'],
  },
  {
    id: 'strikes-rules',
    category: 'strikes',
    question: '¿Cuándo se aplica un strike y qué pasa si acumulo dos?',
    answer:
      'Solo recibes un strike si confirmas una reserva y no la retiras antes de que termine la venta más sus 2 horas de conciliación (No-Show automático). Si acumulas 2 strikes vigentes en los últimos 30 días, las nuevas reservas se suspenden por 7 días. Cancelar a tiempo o que el vendedor libere tu reserva genera 0 strikes.',
    keywords: ['strike', 'suspensión', 'no-show', 'ausencia', '30 días', '7 días', 'penalización'],
  },
  {
    id: 'dispute-strike',
    category: 'strikes',
    question: '¿Cómo disputo un strike si sí retiré mi pedido o hubo un error?',
    answer:
      'Tienes 72 horas desde que se registró el strike para enviar una disputa. Hazlo desde Perfil → Strikes y disputas o directamente dentro del pedido marcado como no retirado.',
    keywords: ['disputa', 'reclamo', '72 horas', 'strike', 'error', 'perfil'],
  },
  {
    id: 'become-seller',
    category: 'selling',
    question: '¿Cómo puedo vender mi emprendimiento en U-Trade?',
    answer:
      'Vender es exclusivo para estudiantes UISEK. Entra a la pestaña Vender o desde tu Perfil, verifica tu correo institucional @uisek.edu.ec y completa los datos de tu emprendimiento. El equipo administrativo revisará y activará tu perfil de vendedor.',
    keywords: ['vender', 'vendedor', 'uisek', 'postular', 'emprendimiento', 'solicitud'],
  },
  {
    id: 'seller-qr-release',
    category: 'selling',
    question: 'Como vendedor, ¿cómo valido entregas con QR y cómo libero una reserva?',
    answer:
      'Mientras tu venta está en curso o en las 2 horas de conciliación, toca el acceso rápido «Escanear QR» en Mis ventas (o desde la píldora de Inicio) para escanear el QR o ingresar el código manual tras recibir el pago. Si un comprador no aparece y pasaron al menos 30 minutos con la venta en curso, puedes liberar su reserva indicando un motivo; el stock regresa al inventario y el comprador no recibe strike.',
    keywords: ['escanear', 'qr', 'vendedor', 'liberar', 'stock', 'conciliación', 'entregas'],
  },
]

function normalizeSearch(value: string): string {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim()
}

export function HelpPage() {
  usePageTitle('Centro de ayuda')
  const [query, setQuery] = useState('')
  const [selectedCategory, setSelectedCategory] = useState<'all' | FaqCategoryId>('all')

  const normalizedQuery = normalizeSearch(query)

  const filteredItems = useMemo(() => {
    return FAQ_ITEMS.filter((item) => {
      if (selectedCategory !== 'all' && item.category !== selectedCategory) return false
      if (!normalizedQuery) return true
      const haystack = normalizeSearch(
        `${item.question} ${item.answer} ${item.keywords.join(' ')}`,
      )
      return haystack.includes(normalizedQuery)
    })
  }, [normalizedQuery, selectedCategory])

  const groupedCategories = useMemo(() => {
    return CATEGORIES.map((category) => ({
      ...category,
      items: filteredItems.filter((item) => item.category === category.id),
    })).filter((group) => group.items.length > 0)
  }, [filteredItems])

  const hasFilters = Boolean(normalizedQuery) || selectedCategory !== 'all'

  return (
    <div className="space-y-5">
      <BackButton to="/profile" label="Mi perfil" ariaLabel="Volver a mi perfil" />

      <PageHero
        title="Centro de ayuda"
        subtitle="Respuestas rápidas para comprar, retirar y vender en el campus."
      />

      <div className="space-y-3">
        <div className="relative">
          <label htmlFor="help-search" className="sr-only">
            Buscar en preguntas frecuentes
          </label>
          <SearchIcon
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-4 h-5 w-5 -translate-y-1/2 text-ink-500"
          />
          <input
            id="help-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar tema (ej. QR, strike, pago, vender…)"
            className="h-12 w-full rounded-2xl border border-line bg-surface pr-11 pl-11 text-[15px] text-ink-900 shadow-soft placeholder:text-ink-500 focus:border-brand-700 focus:ring-2 focus:ring-brand-500/30 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Limpiar búsqueda"
              className="absolute top-1/2 right-1 inline-flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-xl text-ink-500 hover:bg-canvas hover:text-ink-900"
            >
              <XIcon className="h-4 w-4" />
            </button>
          )}
        </div>

        <div role="group" aria-label="Filtrar preguntas por tema" className="flex flex-wrap gap-1.5">
          <button
            type="button"
            aria-pressed={selectedCategory === 'all'}
            onClick={() => setSelectedCategory('all')}
            className={[
              'inline-flex min-h-11 cursor-pointer items-center rounded-full px-3.5 text-[13px] font-semibold transition-colors',
              selectedCategory === 'all'
                ? 'bg-brand-solid text-white'
                : 'bg-surface text-ink-700 ring-1 ring-line hover:bg-brand-50 hover:text-ink-900',
            ].join(' ')}
          >
            Todas ({FAQ_ITEMS.length})
          </button>
          {CATEGORIES.map((category) => {
            const active = selectedCategory === category.id
            return (
              <button
                key={category.id}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedCategory(active ? 'all' : category.id)}
                className={[
                  'inline-flex min-h-11 cursor-pointer items-center rounded-full px-3.5 text-[13px] font-semibold transition-colors',
                  active
                    ? 'bg-brand-solid text-white'
                    : 'bg-surface text-ink-700 ring-1 ring-line hover:bg-brand-50 hover:text-ink-900',
                ].join(' ')}
              >
                {category.title.split(' ')[0]}
              </button>
            )
          })}
        </div>
      </div>

      <p role="status" aria-live="polite" className="text-xs font-medium text-ink-500">
        {hasFilters
          ? `${filteredItems.length} ${filteredItems.length === 1 ? 'resultado encontrado' : 'resultados encontrados'}`
          : `${FAQ_ITEMS.length} preguntas frecuentes`}
      </p>

      {groupedCategories.length === 0 ? (
        <EmptyState
          title="No encontramos coincidencias"
          description="Prueba con palabras más cortas como «QR», «pago», «strike» o «vender»."
          actions={
            <Button
              variant="secondary"
              onClick={() => {
                setQuery('')
                setSelectedCategory('all')
              }}
            >
              Ver todas las preguntas
            </Button>
          }
        />
      ) : (
        <div className="space-y-5">
          {groupedCategories.map((group) => {
            const headingId = `faq-category-${group.id}`
            return (
              <section key={group.id} aria-labelledby={headingId} className="space-y-2.5">
                <h2 id={headingId} className="font-display text-lg font-bold text-ink-900">
                  {group.title}
                </h2>
                <div className="space-y-2">
                  {group.items.map((item) => (
                    <details
                      key={item.id}
                      open={Boolean(normalizedQuery)}
                      className="group rounded-2xl bg-surface shadow-soft ring-1 ring-line/60"
                    >
                      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-[15px] leading-snug font-semibold text-ink-900 [&::-webkit-details-marker]:hidden">
                        <span>{item.question}</span>
                        <ChevronDownIcon
                          aria-hidden="true"
                          className="h-4 w-4 shrink-0 text-ink-500 transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none"
                        />
                      </summary>
                      <p className="border-t border-line/70 px-4 py-3.5 text-sm leading-relaxed text-ink-700">
                        {item.answer}
                      </p>
                    </details>
                  ))}
                </div>
              </section>
            )
          })}
        </div>
      )}
    </div>
  )
}

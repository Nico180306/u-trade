import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ApiError } from '../../../api/client'
import { Alert, Badge, Button, Input, PageHero, ProgressSteps, Skeleton, Textarea } from '../../../shared/components'
import { BackButton } from '../../../shared/components/BackButton'
import { ArrowRightIcon, ClockIcon, ShieldCheckIcon } from '../../../shared/components/icons'
import { usePageTitle } from '../../../shared/hooks/usePageTitle'
import {
  formatWaitDuration,
  getErrorMessage,
  getFieldErrors,
  getRateLimitWaitSeconds,
} from '../../../shared/utils/errorMessages'
import { formatEcuadorDateTime } from '../../../shared/utils/format'
import { useCurrentUser } from '../../auth/hooks'
import {
  useCreateSellerApplication,
  useMySellerApplications,
  useRequestUisekOtp,
  useVerifyUisekOtp,
  type OTPRequestResponse,
  type SellerApplication,
} from '../api'
import { EmailField } from '../components/EmailField'
import { OtpVerificationCard } from '../components/OtpVerificationCard'
import { TrustBenefits } from '../components/TrustBenefits'
import {
  ECUADOR_MOBILE_HINT,
  normalizeEcuadorMobile,
  validateEcuadorMobile,
} from '../../../shared/utils/phone'
import { Spinner } from '../../../shared/components/Spinner'
import { buttonClassName } from '../../../shared/components/buttonClassName'

const UISEK_EMAIL_PATTERN = /^[^\s@]+@uisek\.edu\.ec$/i
const INSTAGRAM_PATTERN = /^@?[A-Za-z0-9._]{1,30}$/

/** Camino para verificar correo universitario antes de registrar el emprendimiento. */
const SELLER_ONBOARDING_STEPS = ['Tu correo', 'Código', 'Tu emprendimiento'] as const

/**
 * Indicador de 2 pasos para dejar claro que aquí se crea el perfil del emprendimiento
 * una sola vez, y las ventas/productos se publican después.
 */
function SellerOnboardingGuide() {
  return (
    <div className="space-y-3 rounded-2xl border border-brand-700/15 bg-brand-50/50 p-3.5 sm:p-4">
      <p className="text-xs font-bold tracking-wide text-brand-700 uppercase">Paso 1 de 2</p>
      <ol aria-label="Pasos para empezar a vender" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <li
          aria-current="step"
          className="flex items-start gap-2.5 rounded-xl bg-surface p-2.5 shadow-soft ring-1 ring-brand-700/20"
        >
          <span
            aria-hidden="true"
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-solid text-xs font-bold text-white"
          >
            1
          </span>
          <div className="min-w-0">
            <p className="text-[13px] leading-snug font-semibold text-ink-900">
              Crea tu perfil de emprendimiento
            </p>
            <p className="text-xs text-brand-700">Solo una vez</p>
          </div>
        </li>
        <li className="flex items-start gap-2.5 rounded-xl bg-canvas/80 p-2.5 ring-1 ring-line">
          <span
            aria-hidden="true"
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface text-xs font-bold text-ink-500 ring-1 ring-line-strong"
          >
            2
          </span>
          <div className="min-w-0">
            <p className="text-[13px] leading-snug font-semibold text-ink-700">
              Publica tus ventas y productos
            </p>
            <p className="text-xs text-ink-500">Siguiente paso</p>
          </div>
        </li>
      </ol>
      <p className="text-[13px] leading-relaxed text-ink-700">
        Primero registra el nombre y datos de tu emprendimiento (el logo podrás subirlo al aprobarse tu
        perfil). Los productos, precios, stock y horarios los configurarás después al crear cada venta.
      </p>
    </div>
  )
}

interface StepUisekVerificationProps {
  defaultEmail: string
}

function StepUisekVerification({ defaultEmail }: StepUisekVerificationProps) {
  const [uisekEmail, setUisekEmail] = useState(
    UISEK_EMAIL_PATTERN.test(defaultEmail) ? defaultEmail : '',
  )
  const [emailClientError, setEmailClientError] = useState<string | null>(null)
  const [emailTouched, setEmailTouched] = useState(false)
  const [sentOtpMeta, setSentOtpMeta] = useState<OTPRequestResponse | null>(null)
  const [rateLimitUntil, setRateLimitUntil] = useState<number | null>(null)
  const [nowMs, setNowMs] = useState(() => Date.now())

  const requestUisekOtpMutation = useRequestUisekOtp()
  const verifyUisekOtpMutation = useVerifyUisekOtp()
  const requestFieldErrors = getFieldErrors(requestUisekOtpMutation.error)

  const normalizedEmail = uisekEmail.trim().toLowerCase()
  const isEmailValid = UISEK_EMAIL_PATTERN.test(normalizedEmail)
  const rateLimitRemaining =
    rateLimitUntil !== null ? Math.max(0, Math.ceil((rateLimitUntil - nowMs) / 1000)) : 0

  // Cuenta regresiva del límite de envíos (el backend devuelve cuántos segundos esperar).
  useEffect(() => {
    if (rateLimitUntil === null || rateLimitUntil <= Date.now()) return
    const timerId = window.setInterval(() => {
      const current = Date.now()
      setNowMs(current)
      if (current >= rateLimitUntil) window.clearInterval(timerId)
    }, 1000)
    return () => window.clearInterval(timerId)
  }, [rateLimitUntil])

  async function handleEmailSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setEmailClientError(null)
    setEmailTouched(true)

    const normalized = uisekEmail.trim().toLowerCase()
    if (!UISEK_EMAIL_PATTERN.test(normalized)) {
      setEmailClientError('Usa tu correo @uisek.edu.ec')
      return
    }

    try {
      const response = await requestUisekOtpMutation.mutateAsync({ uisek_email: normalized })
      setUisekEmail(normalized)
      setSentOtpMeta(response)
    } catch (error) {
      // El error se muestra con requestUisekOtpMutation.error; si es por límite, se arma la cuenta regresiva.
      const waitSeconds = getRateLimitWaitSeconds(error)
      if (waitSeconds !== null) {
        const current = Date.now()
        setNowMs(current)
        setRateLimitUntil(current + waitSeconds * 1000)
      }
    }
  }

  const requestApiError = requestUisekOtpMutation.error instanceof ApiError ? requestUisekOtpMutation.error : null
  const isRateLimited =
    (requestApiError?.code === 'OTP_RATE_LIMITED' || requestApiError?.code === 'THROTTLED') && rateLimitRemaining > 0
  // Nunca marcar error mientras escribe: solo después de salir del campo o de intentar enviar.
  const fieldError =
    (emailTouched && !isEmailValid ? 'Usa tu correo @uisek.edu.ec' : null) ??
    emailClientError ??
    requestFieldErrors.uisek_email ??
    null
  const generalRequestError =
    requestUisekOtpMutation.isError && !isRateLimited && !requestFieldErrors.uisek_email
      ? getErrorMessage(requestUisekOtpMutation.error)
      : null

  const step = sentOtpMeta ? 1 : 0

  return (
    <div className="flex min-h-[calc(100dvh-19rem)] flex-col justify-center gap-5 pb-2">
      <section
        key={step}
        aria-labelledby="uisek-step-title"
        className="step-slide-in space-y-5 rounded-3xl bg-surface p-5 shadow-soft"
      >
        {!sentOtpMeta && <SellerOnboardingGuide />}

        <ProgressSteps
          steps={SELLER_ONBOARDING_STEPS}
          currentIndex={step}
          label="Progreso para vender en U-Trade"
          variant="compact"
        />

        <div>
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-brand-50 text-brand-700">
            <ShieldCheckIcon aria-hidden="true" className="h-7 w-7" />
          </span>
          <h1 id="uisek-step-title" className="mt-4 font-display text-2xl leading-tight font-bold tracking-tight text-ink-900">
            {sentOtpMeta ? 'Ingresa el código' : 'Verifica tu correo universitario'}
          </h1>
          {sentOtpMeta ? (
            <div className="mt-1 flex items-center justify-between gap-2">
              <p className="min-w-0 text-[15px] leading-snug text-ink-500">
                Lo enviamos a
                <span className="block truncate font-semibold text-ink-900">{sentOtpMeta.target_email}</span>
              </p>
              <button
                type="button"
                onClick={() => {
                  setSentOtpMeta(null)
                  requestUisekOtpMutation.reset()
                  verifyUisekOtpMutation.reset()
                }}
                className="inline-flex min-h-11 shrink-0 cursor-pointer items-center rounded-xl px-2 text-[15px] font-semibold text-brand-700 hover:bg-brand-50"
              >
                Cambiar
              </button>
            </div>
          ) : (
            <p className="mt-1 text-[15px] leading-snug text-ink-500">
              Solo estudiantes UISEK pueden vender. Te enviaremos un código de 6 dígitos.
            </p>
          )}
        </div>

        {sentOtpMeta ? (
          <OtpVerificationCard
            purpose="UISEK_SELLER"
            targetEmail={sentOtpMeta.target_email}
            initialOtpMeta={sentOtpMeta}
            hideTarget
            onRequestOtp={() =>
              requestUisekOtpMutation.mutateAsync({ uisek_email: uisekEmail.trim().toLowerCase() })
            }
            onVerifyOtp={(code) => verifyUisekOtpMutation.mutateAsync({ code })}
            isRequesting={requestUisekOtpMutation.isPending}
            isVerifying={verifyUisekOtpMutation.isPending}
            requestError={requestUisekOtpMutation.error}
            verifyError={verifyUisekOtpMutation.error}
            onClearErrors={() => {
              requestUisekOtpMutation.reset()
              verifyUisekOtpMutation.reset()
            }}
            onChangeEmail={() => {
              setSentOtpMeta(null)
              requestUisekOtpMutation.reset()
              verifyUisekOtpMutation.reset()
            }}
          />
        ) : (
          <form onSubmit={(event) => void handleEmailSubmit(event)} className="space-y-5" noValidate>
            <EmailField
              label="Correo institucional"
              domain="uisek.edu.ec"
              value={uisekEmail}
              isValid={isEmailValid}
              error={fieldError}
              hint="Revisa también tu carpeta de spam."
              disabled={requestUisekOtpMutation.isPending}
              onBlur={() => setEmailTouched(true)}
              onChange={(nextEmail) => {
                setUisekEmail(nextEmail)
                if (emailClientError) setEmailClientError(null)
                if (requestUisekOtpMutation.isError && !isRateLimited) requestUisekOtpMutation.reset()
              }}
            />

            {isRateLimited && (
              <p role="status" className="flex items-start gap-2.5 rounded-2xl bg-accent-100/70 px-4 py-3 text-sm text-accent-800">
                <ClockIcon aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                Alcanzaste el límite de envíos. Podrás pedir otro código en {formatWaitDuration(rateLimitRemaining)}.
              </p>
            )}

            {generalRequestError && (
              <p role="alert" className="text-[13px] font-medium text-feedback-error">
                {generalRequestError}
              </p>
            )}

            <button
              type="submit"
              disabled={!isEmailValid || requestUisekOtpMutation.isPending || isRateLimited}
              aria-busy={requestUisekOtpMutation.isPending || undefined}
              className="flex h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-brand-solid text-base font-semibold text-white transition duration-150 hover:bg-brand-solid-hover active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-line disabled:text-ink-500 disabled:active:scale-100"
            >
              {requestUisekOtpMutation.isPending ? (
                <>
                  <Spinner size="sm" label={null} />
                  Enviando...
                </>
              ) : isRateLimited ? (
                `Intenta de nuevo en ${formatWaitDuration(rateLimitRemaining)}`
              ) : (
                <>
                  Enviar código
                  <ArrowRightIcon aria-hidden="true" className="h-5 w-5" />
                </>
              )}
            </button>
          </form>
        )}
      </section>

      {!sentOtpMeta && <TrustBenefits />}
    </div>
  )
}

interface SellerApplicationFormProps {
  uisekEmail: string | null
  rejectedApplication: SellerApplication | null
  defaultPhone: string
}

function SellerApplicationForm({
  uisekEmail,
  rejectedApplication,
  defaultPhone,
}: SellerApplicationFormProps) {
  const [ventureName, setVentureName] = useState(rejectedApplication?.venture_name ?? '')
  const [description, setDescription] = useState(rejectedApplication?.description ?? '')
  const [contactPhone, setContactPhone] = useState(
    normalizeEcuadorMobile(rejectedApplication?.contact_phone ?? defaultPhone),
  )
  const [instagramHandle, setInstagramHandle] = useState(
    rejectedApplication?.instagram_handle ?? '',
  )
  const [clientErrors, setClientErrors] = useState<Record<string, string>>({})

  const createMutation = useCreateSellerApplication()
  const serverFieldErrors = getFieldErrors(createMutation.error)

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const trimmedName = ventureName.trim()
    const trimmedDescription = description.trim()
    const trimmedPhone = contactPhone.trim()
    const trimmedInstagram = instagramHandle.trim()

    const nextErrors: Record<string, string> = {}
    if (!trimmedName) {
      nextErrors.venture_name = 'Ingresa el nombre de tu emprendimiento.'
    }
    if (!trimmedDescription) {
      nextErrors.description = 'Describe brevemente qué vendes en el campus.'
    }
    const phoneError = validateEcuadorMobile(trimmedPhone, { required: true })
    if (phoneError) {
      nextErrors.contact_phone = phoneError
    }
    if (trimmedInstagram && !INSTAGRAM_PATTERN.test(trimmedInstagram)) {
      nextErrors.instagram_handle =
        'Usuario de Instagram inválido (solo letras, números, puntos y guiones bajos, máx. 30 caracteres).'
    }

    if (Object.keys(nextErrors).length > 0) {
      setClientErrors(nextErrors)
      return
    }

    setClientErrors({})
    createMutation.mutate({
      venture_name: trimmedName,
      description: trimmedDescription,
      contact_phone: trimmedPhone,
      instagram_handle: trimmedInstagram,
    })
  }

  return (
    <section className="space-y-4 rounded-3xl bg-surface p-5 shadow-soft">
      <SellerOnboardingGuide />

      {uisekEmail && (
        <div>
          <Badge variant="success">UISEK: {uisekEmail}</Badge>
        </div>
      )}

      <div>
        <h1 className="font-display text-2xl leading-tight font-bold tracking-tight text-ink-900">
          Crea tu perfil de emprendimiento
        </h1>
        <p className="mt-1 text-sm text-ink-700">
          Cuéntanos sobre tu marca estudiantil. Un administrador revisará tu solicitud y te
          avisaremos por correo cuando quede activa para publicar ventas.
        </p>
      </div>

      {rejectedApplication && (
        <Alert variant="warning" title="Tu solicitud anterior fue rechazada">
          <p>{rejectedApplication.rejection_reason || 'No se especificó un motivo.'}</p>
          {rejectedApplication.reviewed_at && (
            <p className="mt-1.5 text-xs">
              Revisada el {formatEcuadorDateTime(rejectedApplication.reviewed_at)} (hora Ecuador).
              Puedes corregir los datos abajo y enviar una nueva solicitud.
            </p>
          )}
        </Alert>
      )}

      {createMutation.isError && (
        <Alert variant="error">{getErrorMessage(createMutation.error)}</Alert>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <Input
          label="Nombre de tu emprendimiento o marca"
          type="text"
          name="venture_name"
          maxLength={100}
          placeholder="Ej. Postres UISEK, DragonFly"
          value={ventureName}
          onChange={(event) => {
            setVentureName(event.target.value)
            if (clientErrors.venture_name) {
              setClientErrors((prev) => ({ ...prev, venture_name: '' }))
            }
          }}
          error={clientErrors.venture_name || serverFieldErrors.venture_name}
          required
        />

        <Textarea
          label="¿Qué tipo de productos vas a vender?"
          name="description"
          maxLength={1000}
          rows={4}
          placeholder="Ej. Postres caseros, bebidas frías o snacks. Los precios, stock y horarios los pondrás después al crear cada venta."
          hint={`${description.trim().length}/1000 caracteres`}
          value={description}
          onChange={(event) => {
            setDescription(event.target.value)
            if (clientErrors.description) {
              setClientErrors((prev) => ({ ...prev, description: '' }))
            }
          }}
          error={clientErrors.description || serverFieldErrors.description}
          required
        />

        <Input
          label="Teléfono de contacto del emprendimiento"
          type="tel"
          name="contact_phone"
          autoComplete="tel-national"
          inputMode="numeric"
          placeholder="0991234567"
          hint={`${ECUADOR_MOBILE_HINT} Solo para coordinación administrativa. Nunca se muestra en tu perfil público (LOPDP).`}
          value={contactPhone}
          onChange={(event) => {
            const nextValue = normalizeEcuadorMobile(event.target.value)
            setContactPhone(nextValue)
            if (clientErrors.contact_phone) {
              setClientErrors((prev) => ({
                ...prev,
                contact_phone: validateEcuadorMobile(nextValue, { required: true }) ?? '',
              }))
            }
          }}
          onBlur={() => {
            if (contactPhone) {
              setClientErrors((prev) => ({
                ...prev,
                contact_phone: validateEcuadorMobile(contactPhone, { required: true }) ?? '',
              }))
            }
          }}
          error={clientErrors.contact_phone || serverFieldErrors.contact_phone}
          required
        />

        <Input
          label="Instagram del emprendimiento (opcional)"
          type="text"
          name="instagram_handle"
          maxLength={31}
          placeholder="@tu_emprendimiento"
          hint="Opcional. Sin espacios ni URL completa."
          value={instagramHandle}
          onChange={(event) => {
            setInstagramHandle(event.target.value)
            if (clientErrors.instagram_handle) {
              setClientErrors((prev) => ({ ...prev, instagram_handle: '' }))
            }
          }}
          error={clientErrors.instagram_handle || serverFieldErrors.instagram_handle}
        />

        <Button type="submit" fullWidth size="lg" loading={createMutation.isPending}>
          {rejectedApplication ? 'Enviar solicitud corregida' : 'Enviar solicitud de vendedor'}
        </Button>
      </form>
    </section>
  )
}

/** Cabecera de marca común a todos los pasos. Cada paso conserva su propio h1. */
export function BecomeSellerPage() {
  return (
    <div className="space-y-5">
      <BackButton to="/profile" label="Mi perfil" ariaLabel="Volver a mi perfil" />
      <PageHero titleAs="p" title="Quiero vender" subtitle="Tu emprendimiento en el campus UISEK" />
      <BecomeSellerContent />
    </div>
  )
}

function BecomeSellerContent() {
  usePageTitle('Quiero vender')
  const userQuery = useCurrentUser()
  const user = userQuery.data

  const applicationsQuery = useMySellerApplications(Boolean(user && !user.is_seller))

  if (userQuery.isPending || (user && !user.is_seller && applicationsQuery.isPending)) {
    return (
      <div className="space-y-4" role="status" aria-live="polite" aria-busy="true">
        <span className="sr-only">Cargando estado de solicitud para vender…</span>
        <Skeleton className="h-24 w-full rounded-2xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    )
  }

  if (userQuery.isError) {
    return (
      <Alert variant="error" title="No se pudo verificar tu cuenta">
        {getErrorMessage(userQuery.error)}
      </Alert>
    )
  }

  if (!user) {
    return null
  }

  // Caso A: ya es vendedor activo
  if (user.is_seller) {
    return (
      <section className="space-y-4 rounded-3xl bg-surface p-5 shadow-soft">
        <Badge variant="success">Vendedor activo</Badge>
        <div>
          <h1 className="font-display text-2xl leading-tight font-bold tracking-tight text-ink-900">
            Tu emprendimiento ya está aprobado
          </h1>
          <p className="mt-1 text-sm text-ink-700">
            Puedes editar la información de tu emprendimiento y revisar tus métricas desde tu
            perfil de vendedor.
          </p>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row">
          <Link
            to="/seller/profile"
            className={buttonClassName({ variant: 'primary', size: 'lg', fullWidth: true })}
          >
            Ir a mi emprendimiento
          </Link>
          {user.seller_profile_id && (
            <Link
              to={`/sellers/${user.seller_profile_id}`}
              className={buttonClassName({ variant: 'secondary', size: 'lg', fullWidth: true })}
            >
              Ver perfil público
            </Link>
          )}
        </div>
      </section>
    )
  }

  if (applicationsQuery.isError) {
    return (
      <Alert variant="error" title="No se pudo consultar tus solicitudes">
        {getErrorMessage(applicationsQuery.error)}
      </Alert>
    )
  }

  const latestApplication = applicationsQuery.data?.[0] ?? null

  // Caso B: todavía no tiene correo UISEK verificado
  if (!user.is_uisek_verified) {
    return <StepUisekVerification defaultEmail={user.uisek_email || user.email} />
  }

  // Caso D: tiene una solicitud PENDING en revisión
  if (latestApplication?.status === 'PENDING') {
    return (
      <section className="space-y-4 rounded-3xl bg-surface p-5 shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Badge variant="warning">Solicitud en revisión</Badge>
          <span className="text-xs text-ink-500">
            Enviada el {formatEcuadorDateTime(latestApplication.created_at)}
          </span>
        </div>

        <div>
          <h1 className="font-display text-2xl leading-tight font-bold tracking-tight text-ink-900">
            Recibimos tu solicitud para vender
          </h1>
          <p className="mt-1 text-sm text-ink-700">
            El equipo administrativo de U-Trade revisará tu emprendimiento pronto. Cuando sea
            aprobado, se habilitará automáticamente tu sección «Mi emprendimiento».
          </p>
        </div>

        <dl className="space-y-3 rounded-xl border border-line bg-canvas p-4 text-sm">
          <div>
            <dt className="text-xs font-medium text-ink-500">Emprendimiento</dt>
            <dd className="mt-0.5 font-semibold text-ink-900">
              {latestApplication.venture_name}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-ink-500">Descripción</dt>
            <dd className="mt-0.5 whitespace-pre-line text-ink-700">
              {latestApplication.description}
            </dd>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <dt className="text-xs font-medium text-ink-500">Teléfono de contacto</dt>
              <dd className="mt-0.5 font-medium text-ink-900">
                {latestApplication.contact_phone}
              </dd>
            </div>
            {latestApplication.instagram_handle && (
              <div>
                <dt className="text-xs font-medium text-ink-500">Instagram</dt>
                <dd className="mt-0.5 font-medium text-ink-900">
                  {latestApplication.instagram_handle}
                </dd>
              </div>
            )}
          </div>
          <div>
            <dt className="text-xs font-medium text-ink-500">Fecha de envío (hora Ecuador)</dt>
            <dd className="mt-0.5 text-ink-700">
              {formatEcuadorDateTime(latestApplication.created_at)}
            </dd>
          </div>
        </dl>

        <div className="flex flex-col gap-2 sm:flex-row">
          <Button
            variant="secondary"
            fullWidth
            loading={applicationsQuery.isFetching || userQuery.isFetching}
            onClick={() => {
              void Promise.all([userQuery.refetch(), applicationsQuery.refetch()])
            }}
          >
            Actualizar estado
          </Button>
          <Link
            to="/profile"
            className={buttonClassName({ variant: 'secondary', fullWidth: true })}
          >
            Volver a mi perfil
          </Link>
        </div>
      </section>
    )
  }

  // Caso C: UISEK verificado y sin solicitud PENDING (nunca postuló o última REJECTED)
  return (
    <SellerApplicationForm
      key={latestApplication?.id ?? 'new'}
      uisekEmail={user.uisek_email}
      rejectedApplication={latestApplication?.status === 'REJECTED' ? latestApplication : null}
      defaultPhone={user.phone_number}
    />
  )
}

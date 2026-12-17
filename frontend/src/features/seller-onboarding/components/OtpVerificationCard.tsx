import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { ApiError } from '../../../api/client'
import { Alert, Badge, Button } from '../../../shared/components'
import { CodeInput } from '../../../shared/components/CodeInput'
import { ClockIcon } from '../../../shared/components/icons'
import { ResendButton } from '../../../shared/components/ResendButton'
import { Spinner } from '../../../shared/components/Spinner'
import {
  formatWaitDuration,
  getErrorMessage,
  getRateLimitWaitSeconds,
} from '../../../shared/utils/errorMessages'
import { formatEcuadorDateTime } from '../../../shared/utils/format'
import type { OTPRequestResponse, PurposeEnum, UserMe } from '../api'

const DEFAULT_RESEND_COOLDOWN_SECONDS = 60
const DEFAULT_RESEND_COOLDOWN_MS = DEFAULT_RESEND_COOLDOWN_SECONDS * 1000
const CODE_LENGTH = 6

interface StoredOtpSend {
  sentAt: number
  expiresAt?: string | null
  targetEmail: string
}

// Respaldo en memoria para entornos sin sessionStorage y protección extra ante React StrictMode.
const memoryOtpSends = new Map<string, StoredOtpSend>()

function otpStorageKey(purpose: PurposeEnum, email: string): string {
  return `utrade:otp-sent:${purpose}:${email.trim().toLowerCase()}`
}

function readRecentOtpSend(purpose: PurposeEnum, email: string, now: number): StoredOtpSend | null {
  const key = otpStorageKey(purpose, email)
  const fromMemory = memoryOtpSends.get(key)
  if (fromMemory && now - fromMemory.sentAt < DEFAULT_RESEND_COOLDOWN_MS) {
    return fromMemory
  }
  try {
    const raw = window.sessionStorage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<StoredOtpSend>
    if (typeof parsed.sentAt === 'number' && now - parsed.sentAt < DEFAULT_RESEND_COOLDOWN_MS) {
      const entry: StoredOtpSend = {
        sentAt: parsed.sentAt,
        expiresAt: typeof parsed.expiresAt === 'string' ? parsed.expiresAt : null,
        targetEmail: typeof parsed.targetEmail === 'string' ? parsed.targetEmail : email,
      }
      memoryOtpSends.set(key, entry)
      return entry
    }
  } catch {
    // Sin sessionStorage o JSON inválido: ignorar.
  }
  return null
}

function writeOtpSend(purpose: PurposeEnum, email: string, entry: StoredOtpSend): void {
  const key = otpStorageKey(purpose, email)
  memoryOtpSends.set(key, entry)
  try {
    window.sessionStorage.setItem(key, JSON.stringify(entry))
  } catch {
    // Modo privado: basta con el mapa en memoria.
  }
}

function clearOtpSend(purpose: PurposeEnum, email: string): void {
  const key = otpStorageKey(purpose, email)
  memoryOtpSends.delete(key)
  try {
    window.sessionStorage.removeItem(key)
  } catch {
    // Ignorar.
  }
}

export interface OtpVerificationCardProps {
  purpose: PurposeEnum
  targetEmail: string
  title?: string
  description?: string
  initialOtpMeta?: OTPRequestResponse | null
  /** Envía el código automáticamente al entrar (protegido contra duplicados durante 60 s). */
  autoSend?: boolean
  onRequestOtp: () => Promise<OTPRequestResponse>
  onVerifyOtp: (code: string) => Promise<UserMe>
  isRequesting: boolean
  isVerifying: boolean
  requestError: unknown
  verifyError: unknown
  onClearErrors?: () => void
  onVerified?: (user: UserMe) => void
  onChangeEmail?: () => void
  /** La pantalla ya muestra "Lo enviamos a …" con su botón "Cambiar": no repetir el correo aquí. */
  hideTarget?: boolean
}

function extractAttemptsRemaining(error: unknown): number | null {
  if (
    error instanceof ApiError &&
    error.code === 'OTP_INVALID' &&
    typeof error.details.attempts_remaining === 'number'
  ) {
    return error.details.attempts_remaining
  }
  return null
}

const PRIMARY_BUTTON_CLASS = 'h-[52px] rounded-2xl'

export function OtpVerificationCard({
  purpose,
  targetEmail,
  title,
  description,
  initialOtpMeta = null,
  autoSend = false,
  onRequestOtp,
  onVerifyOtp,
  isRequesting,
  isVerifying,
  requestError,
  verifyError,
  onClearErrors,
  onVerified,
  onChangeEmail,
  hideTarget = false,
}: OtpVerificationCardProps) {
  const codeLabelId = useId()
  const codeMessageId = useId()
  const [code, setCode] = useState('')
  const [codeClientError, setCodeClientError] = useState<string | null>(null)
  const codeBoxesRef = useRef<HTMLDivElement>(null)
  const [shakeKey, setShakeKey] = useState(0)

  const [initialState] = useState(() => {
    const now = Date.now()
    if (initialOtpMeta) {
      writeOtpSend(purpose, targetEmail, {
        sentAt: now,
        expiresAt: initialOtpMeta.expires_at,
        targetEmail: initialOtpMeta.target_email || targetEmail,
      })
      return {
        otpMeta: initialOtpMeta,
        sentConfirmed: true,
        cooldownUntil: now + DEFAULT_RESEND_COOLDOWN_MS,
      }
    }
    if (autoSend && targetEmail.trim()) {
      const recent = readRecentOtpSend(purpose, targetEmail, now)
      if (recent) {
        return {
          otpMeta: recent.expiresAt
            ? ({
                detail: 'Código enviado',
                purpose,
                target_email: recent.targetEmail,
                expires_at: recent.expiresAt,
              } as OTPRequestResponse)
            : null,
          sentConfirmed: true,
          cooldownUntil: recent.sentAt + DEFAULT_RESEND_COOLDOWN_MS,
        }
      }
    }
    return {
      otpMeta: null as OTPRequestResponse | null,
      sentConfirmed: false,
      cooldownUntil: null as number | null,
    }
  })

  const [otpMeta, setOtpMeta] = useState<OTPRequestResponse | null>(initialState.otpMeta)
  const [sentConfirmed, setSentConfirmed] = useState<boolean>(initialState.sentConfirmed)
  const [cooldownUntil, setCooldownUntil] = useState<number | null>(initialState.cooldownUntil)
  const [nowMs, setNowMs] = useState<number>(() => Date.now())
  const [verifiedUser, setVerifiedUser] = useState<UserMe | null>(null)

  const autoSendAttemptedRef = useRef(false)
  const lastAutoSubmittedCodeRef = useRef<string | null>(null)
  const verifyInFlightRef = useRef(false)
  const onRequestOtpRef = useRef(onRequestOtp)
  const onClearErrorsRef = useRef(onClearErrors)

  useEffect(() => {
    onRequestOtpRef.current = onRequestOtp
    onClearErrorsRef.current = onClearErrors
  }, [onRequestOtp, onClearErrors])

  const remainingCooldown =
    cooldownUntil !== null ? Math.max(0, Math.ceil((cooldownUntil - nowMs) / 1000)) : 0

  useEffect(() => {
    if (cooldownUntil === null) {
      return
    }
    if (cooldownUntil <= Date.now()) {
      return
    }
    const timerId = window.setInterval(() => {
      const current = Date.now()
      setNowMs(current)
      if (current >= cooldownUntil) {
        window.clearInterval(timerId)
      }
    }, 1000)

    return () => window.clearInterval(timerId)
  }, [cooldownUntil])

  // Auto-envío al entrar cuando autoSend=true, protegido contra StrictMode, re-renders y recarga (60 s).
  useEffect(() => {
    if (!autoSend || !targetEmail.trim() || sentConfirmed || autoSendAttemptedRef.current) {
      return
    }
    let cancelled = false
    const now = Date.now()
    const recent = readRecentOtpSend(purpose, targetEmail, now)
    if (recent) {
      autoSendAttemptedRef.current = true
      void Promise.resolve().then(() => {
        if (cancelled) return
        setSentConfirmed(true)
        setNowMs(now)
        setCooldownUntil(recent.sentAt + DEFAULT_RESEND_COOLDOWN_MS)
      })
      return () => {
        cancelled = true
      }
    }

    autoSendAttemptedRef.current = true
    writeOtpSend(purpose, targetEmail, { sentAt: now, targetEmail })
    onClearErrorsRef.current?.()

    void onRequestOtpRef.current()
      .then((response) => {
        const sentAt = Date.now()
        writeOtpSend(purpose, targetEmail, {
          sentAt,
          expiresAt: response.expires_at,
          targetEmail: response.target_email || targetEmail,
        })
        if (cancelled) return
        setOtpMeta(response)
        setSentConfirmed(true)
        setNowMs(sentAt)
        setCooldownUntil(sentAt + DEFAULT_RESEND_COOLDOWN_MS)
      })
      .catch((error) => {
        const retryAfter = getRateLimitWaitSeconds(error)
        if (retryAfter !== null) {
          const nextNow = Date.now()
          if (!cancelled) {
            setNowMs(nextNow)
            setCooldownUntil(nextNow + retryAfter * 1000)
          }
          return
        }
        clearOtpSend(purpose, targetEmail)
      })

    return () => {
      cancelled = true
    }
  }, [autoSend, purpose, targetEmail, sentConfirmed])

  const verifyApiError = verifyError instanceof ApiError ? verifyError : null
  const requestApiError = requestError instanceof ApiError ? requestError : null
  const isOtpLocked = verifyApiError?.code === 'OTP_LOCKED'
  const isOtpExpired = verifyApiError?.code === 'OTP_EXPIRED_OR_INVALID'
  const isOtpInvalid = verifyApiError?.code === 'OTP_INVALID'
  const isRateLimited =
    requestApiError?.code === 'OTP_RATE_LIMITED' || requestApiError?.code === 'THROTTLED'
  const attemptsRemaining = extractAttemptsRemaining(verifyError)
  const isEmailConflictOrInvalid =
    requestApiError?.code === 'INVALID_UISEK_EMAIL' ||
    requestApiError?.code === 'UISEK_EMAIL_ALREADY_IN_USE'

  const effectiveTargetEmail = otpMeta?.target_email || targetEmail
  const hasCodeBeenSent = otpMeta !== null || sentConfirmed
  const hasVerifyError = verifyError !== null && verifyError !== undefined

  async function handleRequestCode() {
    onClearErrors?.()
    lastAutoSubmittedCodeRef.current = null
    const startedAt = Date.now()
    writeOtpSend(purpose, targetEmail, { sentAt: startedAt, targetEmail })
    try {
      const response = await onRequestOtp()
      const nextNow = Date.now()
      writeOtpSend(purpose, targetEmail, {
        sentAt: nextNow,
        expiresAt: response.expires_at,
        targetEmail: response.target_email || targetEmail,
      })
      setOtpMeta(response)
      setSentConfirmed(true)
      setCode('')
      setNowMs(nextNow)
      setCooldownUntil(nextNow + DEFAULT_RESEND_COOLDOWN_MS)
    } catch (error) {
      const retryAfter = getRateLimitWaitSeconds(error)
      if (retryAfter !== null) {
        const nextNow = Date.now()
        setNowMs(nextNow)
        setCooldownUntil(nextNow + retryAfter * 1000)
      } else {
        clearOtpSend(purpose, targetEmail)
      }
    }
  }

  const submitVerificationCode = useCallback(
    async (codeToVerify: string) => {
      if (isOtpLocked || verifyInFlightRef.current) return
      if (codeToVerify.length !== CODE_LENGTH) {
        setCodeClientError('Ingresa los 6 dígitos del código enviado a tu correo.')
        codeBoxesRef.current?.querySelectorAll('input')[codeToVerify.length]?.focus()
        return
      }
      setCodeClientError(null)
      verifyInFlightRef.current = true
      try {
        const updatedUser = await onVerifyOtp(codeToVerify)
        clearOtpSend(purpose, targetEmail)
        setVerifiedUser(updatedUser)
        onVerified?.(updatedUser)
      } catch {
        // El error se refleja mediante verifyError desde TanStack Query; aquí solo se sacuden las casillas.
        setShakeKey((value) => value + 1)
      } finally {
        verifyInFlightRef.current = false
      }
    },
    [isOtpLocked, onVerifyOtp, onVerified, purpose, targetEmail],
  )

  async function handleVerifySubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    await submitVerificationCode(code)
  }

  if (verifiedUser) {
    const autoVerifiedUisek =
      purpose === 'BUYER_EMAIL' &&
      verifiedUser.is_uisek_verified &&
      Boolean(verifiedUser.uisek_email)

    return (
      <div className="space-y-4">
        <Alert variant="success" title="Correo verificado correctamente">
          Tu correo <strong>{effectiveTargetEmail}</strong> quedó confirmado.
        </Alert>

        {autoVerifiedUisek && (
          <div className="rounded-2xl bg-brand-50 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="success">Correo institucional UISEK verificado automáticamente</Badge>
            </div>
            <p className="mt-2 text-sm text-brand-900">
              Detectamos tu correo <strong>{verifiedUser.uisek_email}</strong>: ya no necesitarás
              verificarlo de nuevo si decides vender en U-Trade.
            </p>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-5">
      {(title || description) && (
        <div>
          {title && <h2 className="text-[17px] font-semibold text-ink-900">{title}</h2>}
          {description && <p className="mt-1 text-sm text-ink-700">{description}</p>}
        </div>
      )}

      {!hideTarget && (
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-canvas px-4 py-3">
          <p className="min-w-0 text-sm text-ink-700" role="status" aria-live="polite">
            {hasCodeBeenSent
              ? 'Enviamos un código a '
              : autoSend && isRequesting
                ? 'Enviando un código a '
                : 'Se enviará a '}
            <span className="font-semibold break-all text-ink-900">{effectiveTargetEmail}</span>
          </p>
          {onChangeEmail && (
            <button
              type="button"
              onClick={onChangeEmail}
              className="inline-flex min-h-11 shrink-0 cursor-pointer items-center rounded-xl px-2 text-sm font-semibold text-brand-700 hover:bg-brand-50"
            >
              Cambiar
            </button>
          )}
        </div>
      )}

      {requestError !== null && requestError !== undefined && (
        isRateLimited && remainingCooldown > 0 ? (
          <p role="status" className="flex items-start gap-2.5 rounded-2xl bg-accent-100/70 px-4 py-3 text-sm text-accent-800">
            <ClockIcon aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
            {requestApiError?.code === 'OTP_RATE_LIMITED'
              ? `Alcanzaste el límite de envíos. Podrás pedir otro código en ${formatWaitDuration(remainingCooldown)}.`
              : `Demasiados intentos en poco tiempo. Podrás pedir otro código en ${formatWaitDuration(remainingCooldown)}.`}
          </p>
        ) : (
          <Alert variant="error">{getErrorMessage(requestError)}</Alert>
        )
      )}

      {isEmailConflictOrInvalid && onChangeEmail && (
        <Button variant="secondary" fullWidth className={PRIMARY_BUTTON_CLASS} onClick={onChangeEmail}>
          Ingresar otro correo @uisek.edu.ec
        </Button>
      )}

      {!hasCodeBeenSent ? (
        autoSend && isRequesting ? (
          <div
            role="status"
            aria-live="polite"
            className="flex flex-col items-center gap-3 rounded-2xl bg-canvas px-4 py-6 text-center"
          >
            <Spinner size="md" label="Enviando código de verificación" />
            <p className="text-sm font-medium text-ink-700">Enviando tu código de 6 dígitos…</p>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-[13px] text-ink-500">Te enviaremos un código de 6 dígitos. Vence en 10 minutos.</p>
            <Button
              fullWidth
              size="lg"
              className={PRIMARY_BUTTON_CLASS}
              loading={isRequesting}
              disabled={remainingCooldown > 0}
              onClick={() => void handleRequestCode()}
            >
              {isRequesting
                ? 'Enviando...'
                : remainingCooldown > 0
                  ? `Reenviar código en ${formatWaitDuration(remainingCooldown)}`
                  : autoSend
                    ? 'Reenviar código'
                    : 'Enviar código de 6 dígitos'}
            </Button>
          </div>
        )
      ) : (
        <form onSubmit={(event) => void handleVerifySubmit(event)} className="space-y-5" noValidate>
          {isOtpLocked ? (
            <div className="space-y-3 rounded-2xl bg-canvas p-4 text-sm text-ink-700">
              <p className="font-semibold text-ink-900">Este código quedó bloqueado</p>
              <p>
                Por seguridad, tras 5 intentos fallidos debes solicitar un código nuevo para
                continuar.
              </p>
              <Button
                fullWidth
                size="lg"
                className={PRIMARY_BUTTON_CLASS}
                loading={isRequesting}
                disabled={remainingCooldown > 0}
                onClick={() => void handleRequestCode()}
              >
                {remainingCooldown > 0
                  ? `Solicitar nuevo código en ${formatWaitDuration(remainingCooldown)}`
                  : 'Solicitar nuevo código'}
              </Button>
            </div>
          ) : (
            <>
              <div ref={codeBoxesRef} className="space-y-2">
                <p id={codeLabelId} className="sr-only">
                  Código de verificación de 6 dígitos
                </p>
                <CodeInput
                  value={code}
                  onChange={(nextCode) => {
                    setCode(nextCode)
                    if (codeClientError) setCodeClientError(null)
                    if (hasVerifyError) {
                      onClearErrors?.()
                    }
                    if (nextCode.length < CODE_LENGTH) {
                      lastAutoSubmittedCodeRef.current = null
                    } else if (
                      nextCode.length === CODE_LENGTH &&
                      !isVerifying &&
                      !verifyInFlightRef.current &&
                      !isOtpLocked &&
                      lastAutoSubmittedCodeRef.current !== nextCode
                    ) {
                      lastAutoSubmittedCodeRef.current = nextCode
                      void submitVerificationCode(nextCode)
                    }
                  }}
                  length={CODE_LENGTH}
                  invalid={hasVerifyError || Boolean(codeClientError)}
                  shakeKey={shakeKey}
                  disabled={isVerifying}
                  labelId={codeLabelId}
                  describedBy={codeMessageId}
                />
                <div id={codeMessageId} aria-live="polite">
                  {codeClientError ? (
                    <p className="text-[13px] font-medium text-feedback-error">{codeClientError}</p>
                  ) : hasVerifyError ? (
                    <p className="text-[13px] font-medium text-feedback-error">
                      {isOtpInvalid ? 'Código incorrecto. Inténtalo de nuevo.' : getErrorMessage(verifyError)}
                      {attemptsRemaining !== null &&
                        (attemptsRemaining === 1
                          ? ' Te queda 1 intento.'
                          : ` Te quedan ${attemptsRemaining} intentos.`)}
                    </p>
                  ) : otpMeta?.expires_at ? (
                    <p className="text-[13px] text-ink-500">
                      Vence a las {formatEcuadorDateTime(otpMeta.expires_at, { dateStyle: undefined, timeStyle: 'short' })}. Revisa también tu carpeta de spam.
                    </p>
                  ) : (
                    <p className="text-[13px] text-ink-500">
                      Ingresa o pega los 6 dígitos. Se verificará automáticamente al completarlos.
                    </p>
                  )}
                </div>
              </div>

              <Button
                type="submit"
                fullWidth
                size="lg"
                className={PRIMARY_BUTTON_CLASS}
                loading={isVerifying}
              >
                {isVerifying ? 'Verificando...' : 'Verificar código'}
              </Button>
            </>
          )}

          {!isOtpLocked && (
            <div className="flex flex-col items-center gap-1 text-center">
              {isOtpExpired && <p className="text-[13px] text-ink-700">Tu código anterior venció. Pide uno nuevo.</p>}
              <ResendButton
                onResend={() => void handleRequestCode()}
                remainingSeconds={remainingCooldown}
                loading={isRequesting}
              />
            </div>
          )}
        </form>
      )}
    </div>
  )
}

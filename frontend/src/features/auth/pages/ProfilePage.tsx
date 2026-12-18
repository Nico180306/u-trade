import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuthModal } from '../../../app/authModalContext'
import { Alert, BottomSheet, Button, Sheet, Skeleton } from '../../../shared/components'
import {
  BellIcon,
  EyeIcon,
  HelpCircleIcon,
  LockIcon,
  LogOutIcon,
  MailIcon,
  ShieldAlertIcon,
  StoreIcon,
  TrashIcon,
  UserIcon,
} from '../../../shared/components/icons'
import { usePageTitle } from '../../../shared/hooks/usePageTitle'
import { getErrorMessage, getFieldErrors } from '../../../shared/utils/errorMessages'
import { normalizeEcuadorMobile, validateEcuadorMobile } from '../../../shared/utils/phone'
import { useMyPenalties } from '../../penalties/api'
import { PushNotificationsSheet } from '../../notifications'
import { StrikesPanel } from '../../penalties/components/StrikesPanel'
import { useMyReservations } from '../../reservations/api'
import { BuyerEmailVerificationModal } from '../../seller-onboarding/components/BuyerEmailVerificationModal'
import { useDeviceHasSignedIn } from '../authDeviceHint'
import type { UserMe } from '../api'
import { AppearanceSelector } from '../components/profile/AppearanceSelector'
import { DeleteAccountSheet } from '../components/profile/DeleteAccountSheet'
import { PasswordForm } from '../components/profile/PasswordForm'
import { PersonalDataForm } from '../components/profile/PersonalDataForm'
import { ProfileHero } from '../components/profile/ProfileHero'
import { formatMonthYear } from '../components/profile/profileFormat'
import { SellCtaCard } from '../components/profile/SellCtaCard'
import { SettingsList, SettingsRow } from '../components/profile/SettingsList'
import { StatusSummary } from '../components/profile/StatusSummary'
import { VerificationList } from '../components/profile/VerificationList'
import {
  useCurrentUser,
  useDeleteAccount,
  useLogout,
  usePasswordChange,
  useUpdateProfile,
} from '../hooks'
import { validatePasswordClient } from '../utils/passwordValidation'
import { AvatarUploader } from '../components/avatar/AvatarUploader'
import { notify } from '../../../shared/lib/notify'
import { Spinner } from '../../../shared/components/Spinner'

type ProfileSheet = 'personal' | 'notifications' | 'strikes' | 'security' | 'verification' | null

const PERSONAL_FORM_ID = 'profile-personal-form'
const PASSWORD_FORM_ID = 'profile-password-form'

const SHEET_PRIMARY =
  'flex h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-brand-solid text-base font-semibold text-white transition duration-150 hover:bg-brand-solid-hover active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-line disabled:text-ink-500 disabled:active:scale-100'

interface AuthenticatedProfileProps {
  user: UserMe
}

function AuthenticatedProfile({ user }: AuthenticatedProfileProps) {
  const navigate = useNavigate()

  const updateProfileMutation = useUpdateProfile()
  const passwordChangeMutation = usePasswordChange()
  const logoutMutation = useLogout()
  const deleteAccountMutation = useDeleteAccount()
  const penaltiesQuery = useMyPenalties()
  const reservationsQuery = useMyReservations(true)

  const [openSheet, setOpenSheet] = useState<ProfileSheet>(null)

  const [fullName, setFullName] = useState(user.full_name)
  const [phoneNumber, setPhoneNumber] = useState(normalizeEcuadorMobile(user.phone_number))
  const [phoneError, setPhoneError] = useState<string | undefined>()

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmNewPassword, setConfirmNewPassword] = useState('')
  const [passwordSubmittedAttempt, setPasswordSubmittedAttempt] = useState(false)
  const [passwordClientError, setPasswordClientError] = useState<string | null>(null)

  const [verifyEmailModalOpen, setVerifyEmailModalOpen] = useState(false)
  const [deleteModalOpen, setDeleteModalOpen] = useState(false)
  const [deletePassword, setDeletePassword] = useState('')

  const profileFieldErrors = getFieldErrors(updateProfileMutation.error)
  const passwordFieldErrors = getFieldErrors(passwordChangeMutation.error)
  const deleteFieldErrors = getFieldErrors(deleteAccountMutation.error)
  const passwordValidation = validatePasswordClient(newPassword, {
    email: user.email,
    confirmPassword: confirmNewPassword,
  })


  // "Guardar cambios" se habilita solo con cambios reales y un teléfono válido.
  const personalDirty =
    fullName.trim() !== user.full_name.trim() || phoneNumber !== normalizeEcuadorMobile(user.phone_number)
  const personalValid = !validateEcuadorMobile(phoneNumber)
  const canSavePersonal = personalDirty && personalValid && !updateProfileMutation.isPending
  const canChangePassword = currentPassword.length > 0 && passwordValidation.isValid && !passwordChangeMutation.isPending

  const strikes = penaltiesQuery.data?.valid_strikes_count ?? null
  const strikeThreshold = penaltiesQuery.data?.strike_threshold ?? 2
  const strikeWindowDays = penaltiesQuery.data?.strike_window_days ?? 30
  const activeOrders = reservationsQuery.data
    ? reservationsQuery.data.results.filter((reservation) => reservation.status === 'CONFIRMED').length
    : null

  function handleProfileSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const nextPhoneError = validateEcuadorMobile(phoneNumber)
    setPhoneError(nextPhoneError)
    if (nextPhoneError) return
    updateProfileMutation.mutate(
      {
        full_name: fullName.trim(),
        phone_number: phoneNumber,
      },
      {
        onSuccess: (updatedUser) => {
          setFullName(updatedUser.full_name)
          setPhoneNumber(normalizeEcuadorMobile(updatedUser.phone_number))
          setOpenSheet(null)
          notify.success('Cambios guardados')
        },
      },
    )
  }

  function handlePasswordSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPasswordSubmittedAttempt(true)
    setPasswordClientError(null)

    if (!currentPassword) {
      setPasswordClientError('Ingresa tu contraseña actual.')
      return
    }

    if (!passwordValidation.isValid) {
      setPasswordClientError(
        passwordValidation.passwordError ??
          passwordValidation.confirmError ??
          'Revisa los requisitos de tu nueva contraseña.',
      )
      return
    }

    passwordChangeMutation.mutate(
      {
        current_password: currentPassword,
        new_password: newPassword,
      },
      {
        onSuccess: () => {
          setCurrentPassword('')
          setNewPassword('')
          setConfirmNewPassword('')
          setPasswordSubmittedAttempt(false)
          setOpenSheet(null)
          notify.success('Contraseña actualizada')
        },
      },
    )
  }

  function handleLogout() {
    logoutMutation.mutate(undefined, {
      onSuccess: () => {
        navigate('/', { replace: true })
      },
    })
  }

  function handleDeleteSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    deleteAccountMutation.mutate(
      { current_password: deletePassword },
      {
        onSuccess: () => {
          setDeleteModalOpen(false)
          setDeletePassword('')
          navigate('/', { replace: true })
        },
      },
    )
  }

  const busy = updateProfileMutation.isPending || passwordChangeMutation.isPending
  const memberSince = formatMonthYear(user.created_at)
  // Aparición escalonada: cada bloque entra 60 ms después del anterior (máx. 5 pasos).
  const stagger = (index: number) => ({ animationDelay: `${Math.min(index, 5) * 60}ms` })

  return (
    <div className="space-y-4">
      <div className="card-enter pt-2 pb-1" style={stagger(0)}>
        <ProfileHero
          fullName={user.full_name}
          email={user.email}
          isEmailVerified={user.is_email_verified}
          isSeller={user.is_seller}
          isStaff={Boolean(user.is_staff)}
          avatar={
            <AvatarUploader
              userId={user.id}
              name={user.full_name.trim() || user.email.split('@')[0]}
              avatarUrl={user.avatar_url}
            />
          }
        />
      </div>

      <div className="card-enter" style={stagger(1)}>
        <StatusSummary
          strikes={strikes}
          strikeThreshold={strikeThreshold}
          activeOrders={activeOrders}
          isSeller={user.is_seller}
          onOpenStrikes={() => setOpenSheet('strikes')}
        />
      </div>

      <div className="card-enter" style={stagger(2)}>
        {user.is_seller ? (
          <SettingsList label="Tu emprendimiento">
            <SettingsRow icon={StoreIcon} title="Mis ventas" subtitle="Publica y gestiona tus ventas" to="/seller/sales" />
            <SettingsRow icon={UserIcon} title="Mi emprendimiento" subtitle="Nombre, logo y descripción" to="/seller/profile" />
            {user.seller_profile_id && (
              <SettingsRow
                icon={EyeIcon}
                title="Ver perfil público"
                subtitle="Cómo te ven los compradores"
                to={`/sellers/${user.seller_profile_id}`}
              />
            )}
          </SettingsList>
        ) : (
          <SellCtaCard isUisekVerified={user.is_uisek_verified} />
        )}
      </div>

      <div className="card-enter" style={stagger(3)}>
        <SettingsList label="Ajustes de tu cuenta">
          <SettingsRow
            icon={UserIcon}
            title="Datos personales"
            subtitle="Nombre y teléfono"
            onClick={() => setOpenSheet('personal')}
          />
          <SettingsRow
            icon={BellIcon}
            title="Notificaciones"
            subtitle="Alertas de ventas activas y reservas"
            onClick={() => setOpenSheet('notifications')}
          />
          <SettingsRow
            icon={ShieldAlertIcon}
            title="Strikes y disputas"
            subtitle={
              strikes === null
                ? `Últimos ${strikeWindowDays} días`
                : `${strikes} ${strikes === 1 ? 'strike' : 'strikes'} en los últimos ${strikeWindowDays} días`
            }
            onClick={() => setOpenSheet('strikes')}
            trailing={
              strikes ? (
                <span
                  className={`flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-xs font-bold ${strikes >= strikeThreshold ? 'bg-feedback-error-bg text-feedback-error' : 'bg-accent-100 text-accent-800'}`}
                >
                  {strikes}
                </span>
              ) : undefined
            }
          />
          <SettingsRow icon={LockIcon} title="Seguridad" subtitle="Cambiar contraseña" onClick={() => setOpenSheet('security')} />
          <SettingsRow
            icon={MailIcon}
            title="Verificación"
            subtitle={user.is_email_verified ? 'Correo personal verificado' : 'Verifica tu correo para reservar'}
            onClick={() => setOpenSheet('verification')}
          />
          <SettingsRow
            icon={HelpCircleIcon}
            title="Ayuda y preguntas frecuentes"
            subtitle="Reservas, QR, strikes y cómo vender"
            to="/help"
          />
        </SettingsList>
      </div>

      <div className="card-enter" style={stagger(4)}>
        <AppearanceSelector />
      </div>

      <div className="card-enter space-y-2 pt-2" style={stagger(5)}>
        {logoutMutation.isError && <Alert variant="error">{getErrorMessage(logoutMutation.error)}</Alert>}
        <button
          type="button"
          onClick={handleLogout}
          disabled={logoutMutation.isPending}
          className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl text-[15px] font-semibold text-ink-700 transition duration-150 hover:bg-surface active:scale-[0.98] disabled:text-ink-500"
        >
          {logoutMutation.isPending ? <Spinner size="sm" label={null} /> : <LogOutIcon aria-hidden="true" className="h-5 w-5" />}
          {logoutMutation.isPending ? 'Cerrando sesión...' : 'Cerrar sesión'}
        </button>
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => {
              deleteAccountMutation.reset()
              setDeletePassword('')
              setDeleteModalOpen(true)
            }}
            className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-feedback-error transition duration-150 hover:bg-feedback-error-bg active:scale-[0.98]"
          >
            <TrashIcon aria-hidden="true" className="h-4 w-4" />
            Eliminar mi cuenta
          </button>
        </div>
        {memberSince && <p className="pt-1 text-center text-xs text-ink-500">Miembro desde {memberSince}</p>}
      </div>

      {/* Paneles de cada sección */}
      <BottomSheet
        open={openSheet === 'personal'}
        onClose={() => setOpenSheet(null)}
        dismissible={!busy}
        title="Datos personales"
        footer={
          <button type="submit" form={PERSONAL_FORM_ID} disabled={!canSavePersonal} className={SHEET_PRIMARY}>
            {updateProfileMutation.isPending && <Spinner size="sm" label={null} />}
            {updateProfileMutation.isPending ? 'Guardando...' : 'Guardar cambios'}
          </button>
        }
      >
        <PersonalDataForm
          formId={PERSONAL_FORM_ID}
          fullName={fullName}
          phoneNumber={phoneNumber}
          phoneError={phoneError}
          fieldErrors={profileFieldErrors}
          submitError={updateProfileMutation.isError ? getErrorMessage(updateProfileMutation.error) : null}
          onFullNameChange={setFullName}
          onPhoneChange={(value) => {
            const nextValue = normalizeEcuadorMobile(value)
            setPhoneNumber(nextValue)
            if (phoneError) setPhoneError(validateEcuadorMobile(nextValue))
          }}
          onPhoneBlur={() => setPhoneError(validateEcuadorMobile(phoneNumber))}
          onSubmit={handleProfileSubmit}
        />
      </BottomSheet>

      <PushNotificationsSheet
        open={openSheet === 'notifications'}
        onClose={() => setOpenSheet(null)}
        isSeller={user.is_seller}
      />

      <Sheet open={openSheet === 'strikes'} onClose={() => setOpenSheet(null)} title="Strikes y disputas">
        <StrikesPanel />
      </Sheet>

      <BottomSheet
        open={openSheet === 'security'}
        onClose={() => setOpenSheet(null)}
        dismissible={!busy}
        title="Seguridad"
        description="Cambia tu contraseña."
        footer={
          <button type="submit" form={PASSWORD_FORM_ID} disabled={!canChangePassword} className={SHEET_PRIMARY}>
            {passwordChangeMutation.isPending && <Spinner size="sm" label={null} />}
            {passwordChangeMutation.isPending ? 'Actualizando...' : 'Actualizar contraseña'}
          </button>
        }
      >
        <PasswordForm
          formId={PASSWORD_FORM_ID}
          currentPassword={currentPassword}
          newPassword={newPassword}
          confirmPassword={confirmNewPassword}
          rules={passwordValidation.rules}
          fieldErrors={passwordFieldErrors}
          newPasswordError={passwordSubmittedAttempt ? (passwordValidation.passwordError ?? undefined) : undefined}
          confirmError={passwordSubmittedAttempt ? (passwordValidation.confirmError ?? undefined) : undefined}
          submitError={
            passwordClientError ?? (passwordChangeMutation.isError ? getErrorMessage(passwordChangeMutation.error) : null)
          }
          onCurrentChange={setCurrentPassword}
          onNewChange={(value) => {
            setNewPassword(value)
            if (passwordClientError) setPasswordClientError(null)
          }}
          onConfirmChange={(value) => {
            setConfirmNewPassword(value)
            if (passwordClientError) setPasswordClientError(null)
          }}
          onSubmit={handlePasswordSubmit}
        />
      </BottomSheet>

      <BottomSheet open={openSheet === 'verification'} onClose={() => setOpenSheet(null)} title="Verificación">
        <VerificationList
          email={user.email}
          isEmailVerified={user.is_email_verified}
          emailVerifiedAt={user.email_verified_at}
          uisekEmail={user.uisek_email}
          isUisekVerified={user.is_uisek_verified}
          uisekVerifiedAt={user.uisek_email_verified_at}
          onVerifyEmail={() => {
            setOpenSheet(null)
            setVerifyEmailModalOpen(true)
          }}
        />
      </BottomSheet>

      <DeleteAccountSheet
        open={deleteModalOpen}
        onClose={() => setDeleteModalOpen(false)}
        password={deletePassword}
        onPasswordChange={setDeletePassword}
        passwordError={deleteFieldErrors.current_password}
        submitError={deleteAccountMutation.isError ? getErrorMessage(deleteAccountMutation.error) : null}
        isPending={deleteAccountMutation.isPending}
        onSubmit={handleDeleteSubmit}
      />

      <BuyerEmailVerificationModal
        open={verifyEmailModalOpen}
        onClose={() => setVerifyEmailModalOpen(false)}
        userEmail={user.email}
      />
    </div>
  )
}

function ProfileSkeleton() {
  return (
    <div role="status" aria-live="polite" aria-busy="true" className="space-y-4">
      <span className="sr-only">Cargando tu perfil…</span>
      <div className="flex items-center gap-4 pt-2">
        <Skeleton className="h-[72px] w-[72px] rounded-full" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-6 w-40 rounded-full" />
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Skeleton className="h-24 rounded-2xl" />
        <Skeleton className="h-24 rounded-2xl" />
        <Skeleton className="h-24 rounded-2xl" />
      </div>
      <Skeleton className="h-44 w-full rounded-3xl" />
      <Skeleton className="h-72 w-full rounded-3xl" />
    </div>
  )
}

export function ProfilePage() {
  usePageTitle('Mi perfil')
  const { openAuthModal } = useAuthModal()
  const hasSignedIn = useDeviceHasSignedIn()
  const { data: user, isPending, isError, error } = useCurrentUser()

  if (isPending) {
    return <ProfileSkeleton />
  }

  if (isError) {
    return (
      <Alert variant="error" title="No se pudo cargar tu perfil">
        {getErrorMessage(error)}
      </Alert>
    )
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-md space-y-4">
        <section className="rounded-3xl bg-surface p-6 text-center shadow-soft">
          <h1 className="font-display text-2xl font-bold text-ink-900">Tu cuenta en U-Trade</h1>
          <p className="mt-2 text-sm text-ink-700">
            Inicia sesión o crea tu cuenta para reservar en las ventas del campus, guardar tus códigos QR y gestionar tu emprendimiento.
          </p>
          <div className="mt-5 flex flex-col gap-2.5">
            {hasSignedIn ? (
              <>
                <Button size="lg" fullWidth className="h-[52px] rounded-2xl" onClick={() => openAuthModal('login')}>
                  Iniciar sesión
                </Button>
                <Link
                  to="/register"
                  className="inline-flex h-[52px] w-full items-center justify-center rounded-2xl border border-brand-700/25 bg-brand-50/70 px-4 text-base font-semibold text-brand-700 transition duration-150 hover:bg-brand-50 active:scale-[0.98]"
                >
                  Crear cuenta
                </Link>
              </>
            ) : (
              <>
                <Button size="lg" fullWidth className="h-[52px] rounded-2xl" onClick={() => openAuthModal('register')}>
                  Crear cuenta
                </Button>
                <Link
                  to="/login"
                  className="inline-flex h-[52px] w-full items-center justify-center rounded-2xl border border-brand-700/25 bg-brand-50/70 px-4 text-base font-semibold text-brand-700 transition duration-150 hover:bg-brand-50 active:scale-[0.98]"
                >
                  Iniciar sesión
                </Link>
              </>
            )}
          </div>
        </section>

        <AppearanceSelector />

        <SettingsList label="Soporte">
          <SettingsRow
            icon={HelpCircleIcon}
            title="Ayuda y preguntas frecuentes"
            subtitle="Cómo reservar, pagar al retirar, QR y strikes"
            to="/help"
          />
        </SettingsList>
      </div>
    )
  }

  return <AuthenticatedProfile key={user.id} user={user} />
}

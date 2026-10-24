import type { ReactNode } from 'react'
import { useLoginMutation, useSessionQuery, useSetupMutation } from '../hooks'
import { ApiError } from '../api/client'
import type { FieldErrorMap } from '../api/client'
import { fieldDescribedBy, FormField } from '../components/ui/form-field'
import { Input } from '../components/ui/input'
import { Notice } from '../components/ui/notice'
import { Button } from '../components/ui/button'
import { useAdminNavigate } from '../components/ui/admin-link'
import { Brand } from '../components/shell/sidebar'
import { FullPageError, FullPageLoading } from '../components/shell/page-loading'
import { ThemeToggle } from '../components/shell/theme-toggle'
import { useState, type FormEvent } from 'react'

function AuthFrame({
  title,
  description,
  children,
  footer,
}: {
  title: string
  description: string
  children: ReactNode
  footer: string
}) {
  return (
    <div className="relative min-h-dvh bg-canvas">
      <div className="absolute right-3 top-3">
        <ThemeToggle />
      </div>
      <main className="mx-auto flex min-h-dvh w-full max-w-[404px] flex-col justify-center px-5 py-16">
        <Brand />
        <div className="mt-10">
          <h1 className="text-[24px] font-semibold leading-tight tracking-tight text-ink">{title}</h1>
          <p className="mt-2 text-[13px] leading-relaxed text-muted">{description}</p>
        </div>
        <div className="mt-7">{children}</div>
        <p className="mt-10 border-t border-line pt-4 text-[11px] leading-relaxed text-muted">{footer}</p>
      </main>
    </div>
  )
}

function toInlineErrors(errors: FieldErrorMap): Record<string, string> {
  return Object.fromEntries(
    Object.entries(errors).map(([field, messages]) => [field, messages.join(' ')]),
  )
}

function useAuthError(
  refetchSession: () => void,
  setFormError: (message: string | null) => void,
  setFieldErrors: (errors: Record<string, string>) => void,
) {
  return (error: ApiError) => {
    const inline = toInlineErrors(error.fieldErrors)
    if (error.code === 'SETUP_TOKEN_INVALID' && inline.setupToken === undefined) {
      inline.setupToken = 'That setup token is not valid.'
    }
    setFieldErrors(inline)
    setFormError(error.message)
    if (error.status === 401 || error.code === 'SETUP_COMPLETE') refetchSession()
  }
}

function LoginScreen() {
  const navigate = useAdminNavigate()
  const sessionQuery = useSessionQuery()
  const mutation = useLoginMutation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const handleError = useAuthError(
    () => {
      void sessionQuery.refetch()
    },
    setFormError,
    setFieldErrors,
  )

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setFormError(null)
    const nextErrors: Record<string, string> = {}
    if (email.trim() === '') nextErrors.email = 'Enter your email address.'
    if (password === '') nextErrors.password = 'Enter your password.'
    setFieldErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    mutation.mutate(
      { email: email.trim(), password },
      {
        onSuccess: () => navigate('/'),
        onError: (error) => handleError(error),
      },
    )
  }

  return (
    <AuthFrame
      title="Sign in"
      description="Administer this deployment. Sessions last seven days and are set as an HttpOnly cookie."
      footer="No default accounts exist. The first administrator is created through the setup flow."
    >
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        {formError !== null ? (
          <Notice variant="error" testId="login-error">
            {formError}
          </Notice>
        ) : null}
        <FormField id="login-email" label="Email" required error={fieldErrors.email}>
          <Input
            id="login-email"
            name="email"
            data-testid="login-email"
            type="email"
            autoComplete="username"
            autoFocus
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            aria-invalid={fieldErrors.email !== undefined || undefined}
            aria-describedby={fieldDescribedBy('login-email', undefined, fieldErrors.email)}
            disabled={mutation.isPending}
          />
        </FormField>
        <FormField id="login-password" label="Password" required error={fieldErrors.password}>
          <Input
            id="login-password"
            name="password"
            data-testid="login-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-invalid={fieldErrors.password !== undefined || undefined}
            aria-describedby={fieldDescribedBy('login-password', undefined, fieldErrors.password)}
            disabled={mutation.isPending}
          />
        </FormField>
        <Button
          type="submit"
          className="mt-1 h-9 w-full"
          loading={mutation.isPending}
          data-testid="login-submit"
        >
          Sign in
        </Button>
      </form>
    </AuthFrame>
  )
}

function SetupScreen() {
  const navigate = useAdminNavigate()
  const sessionQuery = useSessionQuery()
  const mutation = useSetupMutation()
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [setupToken, setSetupToken] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const handleError = useAuthError(
    () => {
      void sessionQuery.refetch()
    },
    setFormError,
    setFieldErrors,
  )

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setFormError(null)
    const nextErrors: Record<string, string> = {}
    if (email.trim() === '') nextErrors.email = 'Enter an email address for the first administrator.'
    if (password === '') nextErrors.password = 'Choose a password.'
    if (setupToken.trim() === '') nextErrors.setupToken = 'Enter the setup token.'
    setFieldErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    const trimmedName = name.trim()
    mutation.mutate(
      {
        email: email.trim(),
        password,
        setupToken: setupToken.trim(),
        ...(trimmedName === '' ? {} : { name: trimmedName }),
      },
      {
        onSuccess: () => navigate('/'),
        onError: (error) => {
          if (error.code === 'SETUP_DISABLED') {
            setFormError(
              'Setup is disabled on this server. Set the SETUP_TOKEN secret and reload this page.',
            )
            return
          }
          handleError(error)
        },
      },
    )
  }

  return (
    <AuthFrame
      title="Create the first administrator"
      description="This deployment has no users yet. The account you create is a superuser with full access."
      footer="The setup token is a server secret (SETUP_TOKEN). It is never stored in this app."
    >
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        {formError !== null ? (
          <Notice variant="error" testId="setup-error">
            {formError}
          </Notice>
        ) : null}
        <FormField id="setup-name" label="Name" help="Optional. Shown in the account menu." error={fieldErrors.name}>
          <Input
            id="setup-name"
            name="name"
            data-testid="setup-name"
            autoComplete="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            aria-invalid={fieldErrors.name !== undefined || undefined}
            aria-describedby={fieldDescribedBy('setup-name', 'Optional. Shown in the account menu.', fieldErrors.name)}
            disabled={mutation.isPending}
          />
        </FormField>
        <FormField id="setup-email" label="Email" required error={fieldErrors.email}>
          <Input
            id="setup-email"
            name="email"
            data-testid="setup-email"
            type="email"
            autoComplete="username"
            autoFocus
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            aria-invalid={fieldErrors.email !== undefined || undefined}
            aria-describedby={fieldDescribedBy('setup-email', undefined, fieldErrors.email)}
            disabled={mutation.isPending}
          />
        </FormField>
        <FormField
          id="setup-password"
          label="Password"
          required
          help="Use a long, unique password. The server stores it as a PBKDF2 hash."
          error={fieldErrors.password}
        >
          <Input
            id="setup-password"
            name="password"
            data-testid="setup-password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-invalid={fieldErrors.password !== undefined || undefined}
            aria-describedby={fieldDescribedBy(
              'setup-password',
              'Use a long, unique password. The server stores it as a PBKDF2 hash.',
              fieldErrors.password,
            )}
            disabled={mutation.isPending}
          />
        </FormField>
        <FormField
          id="setup-token"
          label="Setup token"
          required
          help="The value of the server's SETUP_TOKEN secret."
          error={fieldErrors.setupToken}
        >
          <Input
            id="setup-token"
            name="setupToken"
            data-testid="setup-token"
            type="password"
            autoComplete="off"
            value={setupToken}
            onChange={(event) => setSetupToken(event.target.value)}
            aria-invalid={fieldErrors.setupToken !== undefined || undefined}
            aria-describedby={fieldDescribedBy(
              'setup-token',
              "The value of the server's SETUP_TOKEN secret.",
              fieldErrors.setupToken,
            )}
            disabled={mutation.isPending}
          />
        </FormField>
        <Button
          type="submit"
          className="mt-1 h-9 w-full"
          loading={mutation.isPending}
          data-testid="setup-submit"
        >
          Create administrator
        </Button>
      </form>
    </AuthFrame>
  )
}

/**
 * Entry screen. Which form is shown is decided by the API's `setupRequired`
 * flag, so there is one auth path, not a separate hardcoded setup route. A
 * failed login refetches the session, which flips this screen to setup if the
 * server has no users yet.
 */
export default function LoginPage() {
  const sessionQuery = useSessionQuery()

  if (sessionQuery.isPending) return <FullPageLoading label="Checking your session" />
  if (sessionQuery.isError) {
    return (
      <FullPageError
        error={sessionQuery.error}
        onRetry={() => {
          void sessionQuery.refetch()
        }}
        title="Could not reach the admin API"
      />
    )
  }
  if (sessionQuery.data?.setupRequired === true) return <SetupScreen />
  return <LoginScreen />
}

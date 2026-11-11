'use client'

import { useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { PasswordInput } from '@/components/auth/PasswordInput'
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  FieldError,
  Input,
  Label,
  useToast,
} from '@/components/ui'
import { postJson } from '@/lib/api-client'
import { registerSchema } from '@/lib/validation/auth'

export default function RegisterPage() {
  const router = useRouter()
  const { notify } = useToast()

  const [fullName, setFullName] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [acceptTerms, setAcceptTerms] = useState(false)

  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({})

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setFormError(null)
    setFieldErrors({})

    const parsed = registerSchema.safeParse({
      fullName,
      displayName,
      email,
      phone,
      password,
      confirmPassword,
      acceptTerms,
    })

    if (!parsed.success) {
      const nextErrors: Record<string, string[]> = {}
      for (const issue of parsed.error.issues) {
        const key = issue.path.join('.') || '_form'
        nextErrors[key] ??= []
        nextErrors[key].push(issue.message)
      }
      setFieldErrors(nextErrors)
      setFormError('Please correct the highlighted fields.')
      return
    }

    setSubmitting(true)
    const res = await postJson<{ redirectTo: string }>('/api/auth/register', parsed.data)
    setSubmitting(false)

    if (!res.ok) {
      setFormError(res.message ?? 'Registration failed.')
      if (res.fieldErrors) setFieldErrors(res.fieldErrors)
      return
    }

    notify({
      title: 'Account created',
      description: 'Check your email (or /dev/outbox in development) to verify your address.',
      variant: 'success',
    })
    router.push(res.data?.redirectTo ?? '/auth/verify-email')
    router.refresh()
  }

  return (
    <div className="mx-auto max-w-lg px-4 py-10 sm:px-6">
      <Card>
        <CardHeader>
          <CardTitle>Create your SecureMarket account</CardTitle>
          <CardDescription>
            New accounts start in <strong>PENDING</strong> status until email, phone, and identity
            verification are completed.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {formError ? (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
              >
                {formError}
              </div>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="fullName" required>
                  Full name
                </Label>
                <Input
                  id="fullName"
                  name="fullName"
                  autoComplete="name"
                  className="mt-1"
                  value={fullName}
                  hasError={Boolean(fieldErrors.fullName)}
                  onChange={(e) => setFullName(e.target.value)}
                />
                <FieldError message={fieldErrors.fullName?.[0]} />
              </div>

              <div>
                <Label htmlFor="displayName" required>
                  Display name
                </Label>
                <Input
                  id="displayName"
                  name="displayName"
                  className="mt-1"
                  value={displayName}
                  hasError={Boolean(fieldErrors.displayName)}
                  onChange={(e) => setDisplayName(e.target.value)}
                />
                <FieldError message={fieldErrors.displayName?.[0]} />
              </div>
            </div>

            <div>
              <Label htmlFor="email" required>
                Email address
              </Label>
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                className="mt-1"
                value={email}
                hasError={Boolean(fieldErrors.email)}
                onChange={(e) => setEmail(e.target.value)}
              />
              <FieldError message={fieldErrors.email?.[0]} />
            </div>

            <div>
              <Label htmlFor="phone" required>
                Phone number (Pakistan +92 default)
              </Label>
              <Input
                id="phone"
                name="phone"
                type="tel"
                autoComplete="tel"
                placeholder="03001234567 or +923001234567"
                className="mt-1"
                value={phone}
                hasError={Boolean(fieldErrors.phone)}
                onChange={(e) => setPhone(e.target.value)}
              />
              <FieldError message={fieldErrors.phone?.[0]} />
            </div>

            <div>
              <Label htmlFor="password" required>
                Password (minimum 12 characters)
              </Label>
              <PasswordInput
                id="password"
                name="password"
                autoComplete="new-password"
                className="mt-1"
                value={password}
                hasError={Boolean(fieldErrors.password)}
                onChange={(e) => setPassword(e.target.value)}
              />
              <FieldError message={fieldErrors.password?.[0]} />
            </div>

            <div>
              <Label htmlFor="confirmPassword" required>
                Confirm password
              </Label>
              <PasswordInput
                id="confirmPassword"
                name="confirmPassword"
                autoComplete="new-password"
                className="mt-1"
                value={confirmPassword}
                hasError={Boolean(fieldErrors.confirmPassword)}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
              <FieldError message={fieldErrors.confirmPassword?.[0]} />
            </div>

            <div>
              <Checkbox
                id="acceptTerms"
                checked={acceptTerms}
                onChange={(e) => setAcceptTerms(e.target.checked)}
                label="I accept the SecureMarket Terms and Conditions and understand identity verification is required."
              />
              <FieldError message={fieldErrors.acceptTerms?.[0]} />
            </div>

            <Button type="submit" className="w-full" loading={submitting}>
              Create Account
            </Button>

            <p className="text-center text-sm text-slate-600">
              Already registered?{' '}
              <Link href="/auth/login" className="font-medium text-[#0f4c81] hover:underline">
                Sign in
              </Link>
            </p>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}

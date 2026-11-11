'use client'

import { Suspense, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { PasswordInput } from '@/components/auth/PasswordInput'
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  FieldError,
  Label,
  Skeleton,
  useToast,
} from '@/components/ui'
import { postJson } from '@/lib/api-client'
import { resetPasswordSchema } from '@/lib/validation/auth'

function ResetPasswordForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { notify } = useToast()
  const token = searchParams.get('token') ?? ''

  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({})
  const [done, setDone] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setFormError(null)
    setFieldErrors({})

    const parsed = resetPasswordSchema.safeParse({ token, password, confirmPassword })
    if (!parsed.success) {
      const nextErrors: Record<string, string[]> = {}
      for (const issue of parsed.error.issues) {
        const key = issue.path.join('.') || '_form'
        nextErrors[key] ??= []
        nextErrors[key].push(issue.message)
      }
      setFieldErrors(nextErrors)
      if (nextErrors.token) {
        setFormError(nextErrors.token[0] ?? 'Missing or invalid reset token.')
      }
      return
    }

    setSubmitting(true)
    const res = await postJson<{ reset: boolean }>('/api/auth/reset-password', parsed.data)
    setSubmitting(false)

    if (!res.ok) {
      setFormError(res.message ?? 'Unable to reset password.')
      return
    }

    setDone(true)
    notify({
      title: 'Password updated',
      description: 'All existing sessions have been revoked. Please sign in.',
      variant: 'success',
    })
    router.push('/auth/login')
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Set a new password</CardTitle>
        <CardDescription>
          Choose a password of at least 12 characters. Resetting your password revokes all active
          sessions.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {!token ? (
          <div className="space-y-4 text-sm text-red-800">
            <p>Missing reset token. Please open the full link from your email.</p>
            <Link
              href="/auth/forgot-password"
              className="inline-flex font-medium text-[#0f4c81] hover:underline"
            >
              Request a new reset link
            </Link>
          </div>
        ) : done ? (
          <div className="space-y-4 text-sm text-emerald-800">
            <p>Your password has been updated. Redirecting to sign in...</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {formError ? (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
              >
                {formError}
              </div>
            ) : null}

            <div>
              <Label htmlFor="password" required>
                New password (minimum 12 characters)
              </Label>
              <PasswordInput
                id="password"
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
                Confirm new password
              </Label>
              <PasswordInput
                id="confirmPassword"
                autoComplete="new-password"
                className="mt-1"
                value={confirmPassword}
                hasError={Boolean(fieldErrors.confirmPassword)}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
              <FieldError message={fieldErrors.confirmPassword?.[0]} />
            </div>

            <Button type="submit" className="w-full" loading={submitting}>
              Reset password
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  )
}

export default function ResetPasswordPage() {
  return (
    <div className="mx-auto max-w-md px-4 py-12 sm:px-6">
      <Suspense fallback={<Skeleton className="h-72 w-full rounded-xl" />}>
        <ResetPasswordForm />
      </Suspense>
    </div>
  )
}

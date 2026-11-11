'use client'

import { useState, type FormEvent } from 'react'
import Link from 'next/link'
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  FieldError,
  Input,
  Label,
  useToast,
} from '@/components/ui'
import { postJson } from '@/lib/api-client'
import { forgotPasswordSchema } from '@/lib/validation/auth'

export default function ForgotPasswordPage() {
  const { notify } = useToast()
  const [email, setEmail] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setFieldError(null)
    setSubmittedMessage(null)

    const parsed = forgotPasswordSchema.safeParse({ email })
    if (!parsed.success) {
      setFieldError(parsed.error.issues[0]?.message ?? 'Enter a valid email address')
      return
    }

    setSubmitting(true)
    const res = await postJson<{ message: string }>('/api/auth/forgot-password', parsed.data)
    setSubmitting(false)

    if (!res.ok) {
      setFieldError(res.message ?? 'Unable to process request.')
      return
    }

    const msg =
      res.data?.message ??
      'If an account with that email exists, a password reset link has been sent.'
    setSubmittedMessage(msg)
    notify({ title: 'Reset link requested', description: msg, variant: 'info' })
  }

  return (
    <div className="mx-auto max-w-md px-4 py-12 sm:px-6">
      <Card>
        <CardHeader>
          <CardTitle>Forgot password</CardTitle>
          <CardDescription>
            Enter your registered email address to receive a 30-minute reset link.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {submittedMessage ? (
            <div
              role="status"
              className="rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-3 text-sm text-sky-900"
            >
              {submittedMessage}
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div>
              <Label htmlFor="email" required>
                Email address
              </Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                className="mt-1"
                value={email}
                hasError={Boolean(fieldError)}
                onChange={(e) => setEmail(e.target.value)}
              />
              <FieldError message={fieldError} />
            </div>

            <Button type="submit" className="w-full" loading={submitting}>
              Send reset link
            </Button>

            <p className="text-center text-sm text-slate-600">
              <Link href="/auth/login" className="font-medium text-[#0f4c81] hover:underline">
                Back to sign in
              </Link>
            </p>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}

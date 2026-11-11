'use client'

import { Suspense, useEffect, useRef, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { CheckCircle2, Mail } from 'lucide-react'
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
  Skeleton,
  useToast,
} from '@/components/ui'
import { postJson } from '@/lib/api-client'

function VerifyEmailContent() {
  const searchParams = useSearchParams()
  const { notify } = useToast()
  const token = searchParams.get('token')
  const attemptedTokenRef = useRef<string | null>(null)

  const [verifying, setVerifying] = useState(Boolean(token))
  const [verified, setVerified] = useState(false)
  const [verifyError, setVerifyError] = useState<string | null>(null)

  const [resendEmail, setResendEmail] = useState('')
  const [resending, setResending] = useState(false)
  const [resendMessage, setResendMessage] = useState<string | null>(null)
  const [resendError, setResendError] = useState<string | null>(null)

  useEffect(() => {
    if (!token || attemptedTokenRef.current === token) return
    attemptedTokenRef.current = token

    let cancelled = false
    async function run() {
      setVerifying(true)
      setVerifyError(null)
      const res = await postJson<{ verified: boolean }>('/api/auth/verify-email', { token })
      if (cancelled) return
      setVerifying(false)
      if (!res.ok) {
        setVerifyError(res.message ?? 'Email verification failed.')
        return
      }
      setVerified(true)
      notify({
        title: 'Email verified',
        description: 'Continue to phone verification.',
        variant: 'success',
      })
    }
    void run()
    return () => {
      cancelled = true
    }
  }, [token, notify])

  async function handleResend(e: FormEvent) {
    e.preventDefault()
    setResendError(null)
    setResendMessage(null)
    setResending(true)
    const body = resendEmail.trim() ? { email: resendEmail.trim() } : {}
    const res = await postJson<{ message: string }>('/api/auth/verify-email/resend', body)
    setResending(false)

    if (!res.ok) {
      setResendError(res.message ?? 'Could not send verification email.')
      return
    }
    const msg = res.data?.message ?? 'Verification link sent.'
    setResendMessage(msg)
    notify({ title: 'Verification email requested', description: msg, variant: 'info' })
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Verify your email address</CardTitle>
        <CardDescription>
          Verification links expire after 24 hours and can be used once.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {verifying ? (
          <div className="space-y-2">
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-4 w-full" />
          </div>
        ) : verified ? (
          <div className="space-y-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
            <div className="flex items-center gap-2 font-semibold">
              <CheckCircle2 className="h-5 w-5 text-emerald-700" aria-hidden="true" />
              Email address verified
            </div>
            <p>Your email is now verified. Proceed to simulated phone OTP verification.</p>
            <div className="flex flex-wrap gap-2">
              <Link
                href="/auth/verify-phone"
                className="inline-flex h-9 items-center rounded-lg bg-[#0f4c81] px-4 text-sm font-medium text-white hover:bg-[#0c3d68]"
              >
                Continue to Phone Verification
              </Link>
              <Link
                href="/auth/status"
                className="inline-flex h-9 items-center rounded-lg border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-900 hover:bg-slate-50"
              >
                View Account Status
              </Link>
            </div>
          </div>
        ) : (
          <>
            {verifyError ? (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
              >
                {verifyError}
              </div>
            ) : (
              <div className="flex items-start gap-3 rounded-lg border border-sky-200 bg-sky-50 p-3.5 text-sm text-sky-900">
                <Mail className="mt-0.5 h-5 w-5 shrink-0 text-[#0f4c81]" aria-hidden="true" />
                <div>
                  <p className="font-medium">Check your email for a verification link.</p>
                  <p className="mt-1 text-xs text-sky-800">
                    In local development, inspect outgoing links at{' '}
                    <Link href="/dev/outbox" className="font-semibold underline">
                      /dev/outbox
                    </Link>
                    .
                  </p>
                </div>
              </div>
            )}

            <form onSubmit={handleResend} className="space-y-3 border-t border-slate-100 pt-4">
              <h2 className="text-sm font-semibold text-slate-900">Request a new verification link</h2>
              <div>
                <Label htmlFor="resendEmail">Email (optional if already signed in)</Label>
                <Input
                  id="resendEmail"
                  type="email"
                  placeholder="you@example.com"
                  className="mt-1"
                  value={resendEmail}
                  hasError={Boolean(resendError)}
                  onChange={(e) => setResendEmail(e.target.value)}
                />
                <FieldError message={resendError} />
              </div>
              {resendMessage ? (
                <p role="status" className="text-xs font-medium text-emerald-800">
                  {resendMessage}
                </p>
              ) : null}
              <Button type="submit" variant="outline" loading={resending}>
                Resend verification email
              </Button>
            </form>
          </>
        )}
      </CardContent>
    </Card>
  )
}

export default function VerifyEmailPage() {
  return (
    <div className="mx-auto max-w-lg px-4 py-12 sm:px-6">
      <Suspense fallback={<Skeleton className="h-64 w-full rounded-xl" />}>
        <VerifyEmailContent />
      </Suspense>
    </div>
  )
}

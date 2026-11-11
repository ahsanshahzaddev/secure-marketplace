'use client'

import { useState, type FormEvent } from 'react'
import Link from 'next/link'
import { CheckCircle2, Smartphone } from 'lucide-react'
import {
  Badge,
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
import { verifyPhoneOtpSchema } from '@/lib/validation/auth'

export default function VerifyPhonePage() {
  const { notify } = useToast()
  const [otp, setOtp] = useState('')
  const [sending, setSending] = useState(false)
  const [verifying, setVerifying] = useState(false)
  const [sendMessage, setSendMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [verified, setVerified] = useState(false)

  async function handleSendOtp() {
    setError(null)
    setSendMessage(null)
    setSending(true)
    const res = await postJson<{ message: string }>('/api/auth/verify-phone/send', {})
    setSending(false)

    if (!res.ok) {
      setError(res.message ?? 'Sign in first to request a verification code.')
      return
    }
    const msg = res.data?.message ?? 'Verification code generated.'
    setSendMessage(msg)
    notify({ title: 'Simulated OTP generated', description: msg, variant: 'info' })
  }

  async function handleVerify(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const parsed = verifyPhoneOtpSchema.safeParse({ otp })
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Enter a valid 6-digit code')
      return
    }

    setVerifying(true)
    const res = await postJson<{ verified: boolean }>('/api/auth/verify-phone/verify', parsed.data)
    setVerifying(false)

    if (!res.ok) {
      setError(res.message ?? 'Verification failed.')
      return
    }

    setVerified(true)
    notify({ title: 'Phone verified', variant: 'success' })
  }

  return (
    <div className="mx-auto max-w-lg px-4 py-12 sm:px-6">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <CardTitle>Phone Verification</CardTitle>
            <Badge variant="info">Simulated SMS</Badge>
          </div>
          <CardDescription>
            This prototype simulates SMS delivery locally through the development outbox—no real SMS
            is transmitted. Codes expire in 10 minutes (max 5 attempts).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {verified ? (
            <div className="space-y-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
              <div className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="h-5 w-5 text-emerald-700" aria-hidden="true" />
                Phone number verified
              </div>
              <p>
                Your email and phone steps are complete. Check your account status for the upcoming
                identity verification step.
              </p>
              <Link
                href="/auth/status"
                className="inline-flex h-9 items-center rounded-lg bg-[#0f4c81] px-4 text-sm font-medium text-white hover:bg-[#0c3d68]"
              >
                View Account Status
              </Link>
            </div>
          ) : (
            <>
              <div className="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-sm text-slate-700">
                <Smartphone className="mt-0.5 h-5 w-5 shrink-0 text-[#0f4c81]" aria-hidden="true" />
                <div>
                  <p>
                    Click <strong>Send 6-digit OTP</strong> while signed in, then view the generated
                    code in{' '}
                    <Link href="/dev/outbox" className="font-semibold text-[#0f4c81] underline">
                      /dev/outbox
                    </Link>
                    .
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <Button type="button" variant="outline" onClick={handleSendOtp} loading={sending}>
                  Send 6-digit OTP
                </Button>
                {sendMessage ? (
                  <span role="status" className="text-xs font-medium text-emerald-800">
                    {sendMessage}
                  </span>
                ) : null}
              </div>

              <form onSubmit={handleVerify} className="space-y-3 border-t border-slate-100 pt-4" noValidate>
                <div>
                  <Label htmlFor="otp" required>
                    6-digit verification code
                  </Label>
                  <Input
                    id="otp"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="123456"
                    className="mt-1 tracking-widest"
                    value={otp}
                    hasError={Boolean(error)}
                    onChange={(e) => setOtp(e.target.value)}
                  />
                  <FieldError message={error} />
                </div>

                <Button type="submit" className="w-full" loading={verifying}>
                  Verify phone number
                </Button>
              </form>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

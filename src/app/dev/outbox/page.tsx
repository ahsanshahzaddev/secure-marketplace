import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Mail, MessageSquare } from 'lucide-react'
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
} from '@/components/ui'
import { emailProvider } from '@/server/providers/email'
import { smsProvider } from '@/server/providers/sms'
import { ClearOutboxButton } from './ClearOutboxButton'

export const dynamic = 'force-dynamic'

function extractFirstUrl(text: string): string | null {
  const match = text.match(/https?:\/\/[^\s]+/)
  return match ? match[0] : null
}

export default function DevOutboxPage() {
  if (process.env.NODE_ENV !== 'development') {
    notFound()
  }

  const emails = emailProvider.listOutbox()
  const smsList = smsProvider.listOutbox()

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Badge variant="info">Development Only</Badge>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">Simulated Email &amp; SMS Outbox</h1>
          <p className="mt-1 text-sm text-slate-600">
            Emails and SMS OTPs are simulated locally in development and never transmitted externally.
            This route returns 404 in production.
          </p>
        </div>
        <ClearOutboxButton />
      </div>

      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Mail className="h-5 w-5 text-[#0f4c81]" aria-hidden="true" />
          <h2 className="text-lg font-semibold text-slate-900">
            Simulated Emails ({emails.length})
          </h2>
        </div>

        {emails.length === 0 ? (
          <EmptyState
            title="No emails captured yet"
            description="Register an account, resend email verification, or request a password reset to see links here."
          />
        ) : (
          <div className="space-y-3">
            {emails.map((email) => {
              const link = extractFirstUrl(email.text)
              let relativeLink: string | null = null
              if (link) {
                try {
                  const u = new URL(link)
                  relativeLink = `${u.pathname}${u.search}`
                } catch {
                  relativeLink = link
                }
              }
              return (
                <Card key={email.id}>
                  <CardHeader>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <CardTitle>{email.subject}</CardTitle>
                      <span className="text-xs text-slate-500">
                        {new Date(email.sentAt).toLocaleString()}
                      </span>
                    </div>
                    <CardDescription>To: {email.to}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3 text-sm">
                    <pre className="overflow-x-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-xs text-slate-800">
                      {email.text}
                    </pre>
                    {relativeLink ? (
                      <Link
                        href={relativeLink}
                        className="inline-flex h-9 items-center rounded-lg bg-[#0f4c81] px-3.5 text-xs font-medium text-white hover:bg-[#0c3d68]"
                      >
                        Open Link
                      </Link>
                    ) : null}
                  </CardContent>
                </Card>
              )
            })}
          </div>
        )}
      </section>

      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-5 w-5 text-emerald-700" aria-hidden="true" />
          <h2 className="text-lg font-semibold text-slate-900">
            Simulated SMS OTPs ({smsList.length})
          </h2>
        </div>

        {smsList.length === 0 ? (
          <EmptyState
            title="No simulated SMS messages yet"
            description="Send a phone verification OTP from /auth/verify-phone to see the 6-digit code here."
          />
        ) : (
          <div className="space-y-3">
            {smsList.map((sms) => (
              <Card key={sms.id}>
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle>To: {sms.to}</CardTitle>
                    <Badge variant="info">Simulated SMS</Badge>
                  </div>
                  <CardDescription>{new Date(sms.sentAt).toLocaleString()}</CardDescription>
                </CardHeader>
                <CardContent>
                  <p className="rounded-lg bg-slate-50 p-3 font-mono text-sm text-slate-900">
                    {sms.body}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

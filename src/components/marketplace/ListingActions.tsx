'use client'

import { useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Lock, MessageSquare, ShieldAlert } from 'lucide-react'
import { ReportDialogButton } from '@/components/reports/ReportDialogButton'
import { Button, Dialog, Label, Textarea, useToast } from '@/components/ui'
import type { AccountStatus } from '@/server/services/actor'

export function ListingActions({
  listingId,
  listingSlugId,
  sellerId,
  viewer,
}: {
  listingId: number
  listingSlugId: string
  sellerId: number
  viewer: {
    kind: 'anonymous' | 'user' | 'admin'
    userId: number | null
    accountStatus: AccountStatus | null
  }
}) {
  const router = useRouter()
  const { notify } = useToast()
  const [composerOpen, setComposerOpen] = useState(false)
  const [initialMessage, setInitialMessage] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [sending, setSending] = useState(false)

  if (viewer.kind === 'anonymous') {
    const nextUrl = encodeURIComponent(`/listings/${listingSlugId}`)
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
        <div className="flex items-start gap-3">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#0f4c81]" aria-hidden="true" />
          <div className="space-y-2 text-sm">
            <p className="font-medium text-slate-900">Sign in to connect with verified sellers</p>
            <p className="text-xs leading-relaxed text-slate-600">
              SecureMarket requires identity-verified accounts before buyer inquiries are enabled.
            </p>
            <Link
              href={`/auth/login?next=${nextUrl}`}
              className="inline-flex h-9 items-center rounded-lg bg-[#0f4c81] px-3.5 text-xs font-medium text-white hover:bg-[#0c3d68]"
            >
              Sign in to continue
            </Link>
          </div>
        </div>
      </div>
    )
  }

  if (viewer.kind === 'admin') {
    return null
  }

  if (viewer.accountStatus !== 'VERIFIED') {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" aria-hidden="true" />
          <div className="space-y-2 text-sm">
            <p className="font-medium text-amber-950">Identity verification required</p>
            <p className="text-xs leading-relaxed text-amber-900">
              Complete your CNIC & selfie verification to unlock verified buyer messaging and
              listing reports.
            </p>
            <Link
              href="/dashboard/verification"
              className="inline-flex h-9 items-center rounded-lg border border-amber-400 bg-white px-3.5 text-xs font-medium text-amber-950 hover:bg-amber-100"
            >
              Complete verification
            </Link>
          </div>
        </div>
      </div>
    )
  }

  // Sellers viewing their own listing must never see a "Contact Seller" action.
  if (viewer.userId === sellerId) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700">
        <div className="flex items-center justify-between gap-3">
          <span>You are the verified seller for this listing.</span>
          <Link
            href={`/dashboard/listings/${listingId}`}
            className="font-semibold text-[#0f4c81] hover:underline"
          >
            Manage listing
          </Link>
        </div>
      </div>
    )
  }

  async function handleStartConversation(event: FormEvent) {
    event.preventDefault()
    setError(null)

    const trimmed = initialMessage.trim()
    if (!trimmed) {
      setError('Enter an opening message for the seller.')
      return
    }
    if (trimmed.length > 2000) {
      setError('Message cannot exceed 2,000 characters.')
      return
    }

    setSending(true)
    try {
      const res = await fetch('/api/messages/conversations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          listingId,
          body: trimmed,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.conversation?.id) {
        const message =
          (typeof data?.error === 'object' ? data.error?.message : data?.error) ??
          'Unable to start conversation. Please try again.'
        setError(message)
        return
      }

      setComposerOpen(false)
      setInitialMessage('')
      notify({
        title: 'Message sent',
        description: 'Redirecting you to your conversation inbox.',
        variant: 'success',
      })
      router.push(`/dashboard/messages?c=${data.conversation.id}`)
    } catch {
      setError('Network error while sending message. Please try again.')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="flex flex-wrap items-center gap-2.5">
        <Button
          type="button"
          variant="primary"
          size="md"
          className="flex-1"
          onClick={() => {
            setError(null)
            setComposerOpen(true)
          }}
        >
          <MessageSquare className="h-4 w-4" aria-hidden="true" />
          Contact Seller
        </Button>

        <ReportDialogButton
          targetType="LISTING"
          targetId={listingId}
          buttonLabel="Report listing"
          variant="outline"
          size="md"
        />
      </div>

      <p className="text-[11px] leading-relaxed text-slate-500">
        All messages stay inside SecureMarket so you never need to share private codes or emails.
      </p>

      <Dialog
        open={composerOpen}
        onClose={() => {
          if (!sending) setComposerOpen(false)
        }}
        title="Message verified seller"
        description="Start a private conversation about this listing. SecureMarket does not process payments."
      >
        <form onSubmit={handleStartConversation} className="space-y-4">
          {error ? (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-900"
            >
              {error}
            </div>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor={`start-conversation-msg-${listingId}`} required>
              Your message
            </Label>
            <Textarea
              id={`start-conversation-msg-${listingId}`}
              value={initialMessage}
              onChange={(e) => setInitialMessage(e.target.value)}
              rows={4}
              maxLength={2000}
              placeholder="Hi, is this item still available? Could we arrange an inspection?"
              disabled={sending}
            />
            <p className="text-xs text-slate-500">{initialMessage.trim().length}/2000 characters</p>
          </div>

          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setComposerOpen(false)}
              disabled={sending}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" loading={sending}>
              Send inquiry
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  )
}

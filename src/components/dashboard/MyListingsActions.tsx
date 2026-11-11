'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Button, ConfirmDialog, useToast } from '@/components/ui'
import { postJson } from '@/lib/api-client'
import type { ListingAvailability, ListingStatus } from '@/lib/validation/listings'

export function MyListingsActions({
  listingId,
  status,
  availability,
}: {
  listingId: number
  status: ListingStatus
  availability: ListingAvailability
}) {
  const router = useRouter()
  const { notify } = useToast()
  const [loading, setLoading] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  async function handleSubmit() {
    setLoading(true)
    const res = await postJson(`/api/listings/${listingId}/submit`, undefined)
    setLoading(false)
    if (!res.ok) {
      notify({
        title: 'Cannot submit listing',
        description: res.message ?? 'Complete all required fields and evidence in Edit first.',
        variant: 'error',
      })
      return
    }
    notify({ title: 'Listing submitted for review', variant: 'success' })
    router.refresh()
  }

  async function handleWithdraw() {
    setLoading(true)
    const res = await postJson(`/api/listings/${listingId}/withdraw`, {})
    setLoading(false)
    if (!res.ok) {
      notify({ title: 'Withdraw failed', description: res.message, variant: 'error' })
      return
    }
    notify({ title: 'Listing withdrawn to draft', variant: 'info' })
    router.refresh()
  }

  async function handleDelete() {
    setLoading(true)
    const rawRes = await fetch(`/api/listings/${listingId}`, { method: 'DELETE' })
    setLoading(false)
    setConfirmDelete(false)
    if (!rawRes.ok) {
      notify({ title: 'Delete failed', variant: 'error' })
      return
    }
    notify({ title: 'Listing deleted', variant: 'info' })
    router.push('/dashboard/listings')
    router.refresh()
  }

  async function handleToggleAvailability() {
    const nextAvailability = availability === 'ACTIVE' ? 'SOLD' : 'ACTIVE'
    setLoading(true)
    const rawRes = await fetch(`/api/listings/${listingId}/non-material`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ availability: nextAvailability }),
    })
    setLoading(false)
    if (!rawRes.ok) {
      notify({ title: 'Availability update failed', variant: 'error' })
      return
    }
    notify({
      title: nextAvailability === 'SOLD' ? 'Marked as Sold' : 'Marked as Active',
      variant: 'success',
    })
    router.refresh()
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {status === 'DRAFT' || status === 'REJECTED' || status === 'APPROVED' ? (
        <Link
          href={`/dashboard/listings/${listingId}/edit`}
          className="inline-flex h-8 items-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 hover:bg-slate-50"
        >
          {status === 'APPROVED' ? 'Edit / Revise' : 'Edit'}
        </Link>
      ) : null}

      {status === 'DRAFT' || status === 'REJECTED' ? (
        <>
          <Button size="sm" variant="primary" onClick={handleSubmit} loading={loading}>
            Submit
          </Button>
          <Button
            size="sm"
            variant="danger"
            onClick={() => setConfirmDelete(true)}
            disabled={loading}
          >
            Delete
          </Button>
        </>
      ) : null}

      {status === 'PENDING' ? (
        <Button size="sm" variant="outline" onClick={handleWithdraw} loading={loading}>
          Withdraw to Draft
        </Button>
      ) : null}

      {status === 'APPROVED' ? (
        <Button size="sm" variant="outline" onClick={handleToggleAvailability} loading={loading}>
          {availability === 'ACTIVE' ? 'Mark as Sold' : 'Mark as Available'}
        </Button>
      ) : null}

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={handleDelete}
        title="Delete this listing?"
        description="This permanently removes the draft or rejected listing."
        confirmLabel="Delete Listing"
        destructive
        loading={loading}
      />
    </div>
  )
}

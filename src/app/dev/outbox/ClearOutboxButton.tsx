'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button, useToast } from '@/components/ui'
import { postJson } from '@/lib/api-client'

export function ClearOutboxButton() {
  const router = useRouter()
  const { notify } = useToast()
  const [clearing, setClearing] = useState(false)

  async function handleClear() {
    setClearing(true)
    const res = await postJson('/api/dev/outbox/clear', {})
    setClearing(false)
    if (!res.ok) {
      notify({ title: 'Could not clear outbox', variant: 'error' })
      return
    }
    notify({ title: 'Development outbox cleared', variant: 'info' })
    router.refresh()
  }

  return (
    <Button variant="outline" size="sm" onClick={handleClear} loading={clearing}>
      Clear Outbox
    </Button>
  )
}

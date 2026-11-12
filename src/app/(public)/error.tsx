'use client'

import { RouteErrorView } from '@/components/marketplace/RouteErrorView'

export default function PublicHomeError({ reset }: { error: Error; reset: () => void }) {
  return <RouteErrorView onReset={reset} />
}

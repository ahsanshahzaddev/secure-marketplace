'use client'

import { RouteErrorView } from '@/components/marketplace/RouteErrorView'

export default function RootErrorPage({ reset }: { error: Error; reset: () => void }) {
  return <RouteErrorView onReset={reset} />
}

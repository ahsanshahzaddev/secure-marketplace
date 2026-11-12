'use client'

import { RouteErrorView } from '@/components/marketplace/RouteErrorView'

export default function BrowseErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <RouteErrorView
      title="Could not load marketplace catalog"
      description="An unexpected error occurred while filtering verified listings."
      onReset={reset}
    />
  )
}

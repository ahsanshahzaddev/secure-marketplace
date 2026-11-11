import { notFound } from 'next/navigation'
import { UiShowcase } from './UiShowcase'

export const dynamic = 'force-dynamic'

export default function DevUiPage() {
  if (process.env.NODE_ENV !== 'development') {
    notFound()
  }

  return <UiShowcase />
}

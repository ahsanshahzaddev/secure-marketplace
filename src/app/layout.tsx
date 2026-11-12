import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { SiteFooter } from '@/components/layout/SiteFooter'
import { SiteHeader } from '@/components/layout/SiteHeader'
import { ToastProvider } from '@/components/ui'
import { getCurrentActor } from '@/server/services'
import './globals.css'

export const metadata: Metadata = {
  title: 'SLX — Buy, sell, and discover locally',
  description:
    'SLX is a focused marketplace for buying, selling, and discovering useful things nearby.',
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const actor = await getCurrentActor()
  const headerActor =
    actor.kind === 'anonymous'
      ? null
      : {
          displayName: actor.displayName,
          role: actor.role,
          accountStatus: actor.accountStatus,
        }

  return (
    <html lang="en">
      <body className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
        <ToastProvider>
          <SiteHeader actor={headerActor} />
          <main className="flex-1">{children}</main>
          <SiteFooter />
        </ToastProvider>
      </body>
    </html>
  )
}

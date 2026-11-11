import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { SiteFooter } from '@/components/layout/SiteFooter'
import { SiteHeader } from '@/components/layout/SiteHeader'
import { ToastProvider } from '@/components/ui'
import { getCurrentActor } from '@/server/services'
import './globals.css'

export const metadata: Metadata = {
  title: 'SecureMarket — Identity-Verified Classifieds',
  description:
    'A security-first classifieds marketplace with identity verification and admin-reviewed listings.',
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
      <body className="flex min-h-screen flex-col bg-[#f8fafc] text-slate-900">
        <ToastProvider>
          <SiteHeader actor={headerActor} />
          <main className="flex-1">{children}</main>
          <SiteFooter />
        </ToastProvider>
      </body>
    </html>
  )
}

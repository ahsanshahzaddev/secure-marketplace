import Link from 'next/link'
import { Card, CardContent, CardDescription, CardHeader, CardTitle, StatusBadge } from '@/components/ui'

export default function AdminShellPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <CardTitle>Admin Moderation Portal</CardTitle>
            <StatusBadge status="UNDER_REVIEW" />
          </div>
          <CardDescription>
            The custom SecureMarket Admin Portal (verification reviews, listing approvals, category
            management, and report resolution) will be built in Phases 4, 6, and 8.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-sm text-slate-600">
          <p>
            Payload&apos;s built-in admin panel is intentionally not exposed (see ADR 001) so all
            authentication uses Argon2id and DB-backed opaque sessions.
          </p>
          <Link
            href="/"
            className="inline-flex h-9 items-center rounded-lg border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-900 hover:bg-slate-50"
          >
            Back to Marketplace
          </Link>
        </CardContent>
      </Card>
    </div>
  )
}

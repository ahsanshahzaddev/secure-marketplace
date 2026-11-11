import Link from 'next/link'
import { Card, CardContent, CardDescription, CardHeader, CardTitle, StatusBadge } from '@/components/ui'

export default function DashboardShellPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <CardTitle>Verified User Dashboard</CardTitle>
            <StatusBadge status="PENDING" />
          </div>
          <CardDescription>
            Identity verification submission, profile management, listing creation, and messaging
            will be wired across Phases 3, 5, 7, and 8.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-sm text-slate-600">
          <p>
            Protected user routes enforce server-side session authentication and account status
            verification in the service layer.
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

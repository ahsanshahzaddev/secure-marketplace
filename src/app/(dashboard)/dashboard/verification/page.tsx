import { VerificationStatusBanner } from '@/components/dashboard/VerificationStatusBanner'
import { VerificationWizard } from '@/components/dashboard/VerificationWizard'
import { getCurrentActor, getVerificationOverview } from '@/server/services'

export const dynamic = 'force-dynamic'

export default async function DashboardVerificationPage() {
  const actor = await getCurrentActor()
  const overview = await getVerificationOverview(actor)

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Identity Verification</h1>
        <p className="mt-1 text-sm text-slate-600">
          Complete all six steps below to submit your verification application for admin review.
        </p>
      </div>

      <VerificationStatusBanner overview={overview} showAction={false} />
      <VerificationWizard initialOverview={overview} />
    </div>
  )
}

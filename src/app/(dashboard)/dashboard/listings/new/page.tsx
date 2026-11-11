import { redirect } from 'next/navigation'
import { ListingFormClient } from '@/components/dashboard/ListingFormClient'
import { getCurrentActor, listSelectableCategories } from '@/server/services'

export const dynamic = 'force-dynamic'

export default async function NewListingPage() {
  const actor = await getCurrentActor()
  if (actor.kind === 'anonymous') redirect('/auth/login')
  if (actor.kind !== 'admin' && actor.accountStatus !== 'VERIFIED') {
    redirect('/dashboard/verification')
  }

  const categories = await listSelectableCategories(actor)

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Create Product Listing</h1>
        <p className="mt-1 text-sm text-slate-600">
          Save a draft anytime or submit with photos and ownership evidence for admin approval.
        </p>
      </div>

      <ListingFormClient categories={categories} />
    </div>
  )
}

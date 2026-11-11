import { CategoryManagementClient } from '@/components/admin/CategoryManagementClient'
import { listAdminCategories, requireAdmin } from '@/server/services'

export const dynamic = 'force-dynamic'

export default async function AdminCategoriesPage({
  searchParams,
}: {
  searchParams: Promise<{ search?: string }>
}) {
  const admin = await requireAdmin()
  const params = await searchParams
  const categories = await listAdminCategories(admin, { search: params.search })

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Category Management</h1>
        <p className="mt-1 text-sm text-slate-600">
          Create, rename (keeping slugs stable), activate/deactivate, or delete unreferenced
          categories ({categories.length} shown).
        </p>
      </div>

      <CategoryManagementClient categories={categories} initialSearch={params.search ?? ''} />
    </div>
  )
}

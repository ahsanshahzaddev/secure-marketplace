'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Pencil, Plus, Power, Trash2 } from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  Dialog,
  EmptyState,
  Input,
  Label,
  useToast,
} from '@/components/ui'
import { deleteJson, patchJson, postJson } from '@/lib/api-client'
import type { AdminCategoryListItemDto } from '@/server/services/admin-products'

export function CategoryManagementClient({
  categories,
  initialSearch,
}: {
  categories: AdminCategoryListItemDto[]
  initialSearch: string
}) {
  const router = useRouter()
  const { notify } = useToast()

  const [newName, setNewName] = useState('')
  const [confirmCreateOpen, setConfirmCreateOpen] = useState(false)
  const [creating, setCreating] = useState(false)

  const [renameTarget, setRenameTarget] = useState<AdminCategoryListItemDto | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [renaming, setRenaming] = useState(false)

  const [toggleTarget, setToggleTarget] = useState<AdminCategoryListItemDto | null>(null)
  const [toggling, setToggling] = useState(false)

  const [deleteTarget, setDeleteTarget] = useState<AdminCategoryListItemDto | null>(null)
  const [deleting, setDeleting] = useState(false)

  async function handleCreateCategory() {
    setCreating(true)
    const res = await postJson<{ category: { name: string }; created: boolean }>(
      '/api/admin/categories',
      { name: newName },
    )
    setCreating(false)
    setConfirmCreateOpen(false)

    if (!res.ok) {
      notify({
        title: 'Could not create category',
        description: res.message,
        variant: 'error',
      })
      return
    }

    setNewName('')
    notify({
      title: res.data?.created ? 'Category created' : 'Category already exists',
      description: res.data?.category.name,
      variant: res.data?.created ? 'success' : 'info',
    })
    router.refresh()
  }

  async function handleRenameCategory() {
    if (!renameTarget) return
    setRenaming(true)
    const res = await patchJson(`/api/admin/categories/${renameTarget.id}`, {
      name: renameValue,
    })
    setRenaming(false)

    if (!res.ok) {
      notify({
        title: 'Could not rename category',
        description: res.message,
        variant: 'error',
      })
      return
    }

    setRenameTarget(null)
    notify({ title: 'Category renamed (slug preserved)', variant: 'success' })
    router.refresh()
  }

  async function handleToggleActive() {
    if (!toggleTarget) return
    setToggling(true)
    const nextActive = !toggleTarget.isActive
    const res = await patchJson(`/api/admin/categories/${toggleTarget.id}`, {
      isActive: nextActive,
    })
    setToggling(false)
    setToggleTarget(null)

    if (!res.ok) {
      notify({
        title: 'Could not update category status',
        description: res.message,
        variant: 'error',
      })
      return
    }

    notify({
      title: nextActive ? 'Category activated' : 'Category deactivated',
      variant: 'success',
    })
    router.refresh()
  }

  async function handleDeleteCategory() {
    if (!deleteTarget) return
    setDeleting(true)
    const res = await deleteJson(`/api/admin/categories/${deleteTarget.id}`)
    setDeleting(false)
    setDeleteTarget(null)

    if (!res.ok) {
      notify({
        title: 'Cannot delete category',
        description: res.message,
        variant: 'error',
      })
      return
    }

    notify({ title: 'Category deleted', variant: 'success' })
    router.refresh()
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Create Category</CardTitle>
          <CardDescription>
            Normalized case-insensitively with NFKC rules (2–40 characters; existing matching active
            categories are reused).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (newName.trim().length >= 2) setConfirmCreateOpen(true)
            }}
            className="flex flex-wrap items-end gap-3"
          >
            <div className="min-w-[240px] flex-1">
              <Label htmlFor="newCategoryName">Category Name</Label>
              <Input
                id="newCategoryName"
                className="mt-1"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Studio Microphones"
                maxLength={40}
              />
            </div>
            <Button type="submit" variant="primary" disabled={newName.trim().length < 2}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Create Category
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <form method="GET" className="flex flex-wrap items-center gap-3 border-b border-slate-200 p-4">
          <div className="min-w-[240px] flex-1">
            <Input
              name="search"
              defaultValue={initialSearch}
              placeholder="Search categories by name or slug..."
              aria-label="Search categories"
            />
          </div>
          <Button type="submit" variant="primary">
            Search
          </Button>
        </form>

        {categories.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No categories found"
              description="Try clearing the search query or create a new category above."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Slug</th>
                  <th className="px-4 py-3">Approved</th>
                  <th className="px-4 py-3">Total Refs</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Creator & Created</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {categories.map((cat) => (
                  <tr key={cat.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-medium text-slate-900">{cat.name}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">{cat.slug}</td>
                    <td className="px-4 py-3 text-slate-800">{cat.approvedListingsCount}</td>
                    <td className="px-4 py-3 text-slate-800">{cat.totalListingsCount}</td>
                    <td className="px-4 py-3">
                      {cat.isActive ? (
                        <Badge variant="success">Active</Badge>
                      ) : (
                        <Badge variant="neutral">Inactive</Badge>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      <p className="font-medium text-slate-800">
                        {cat.createdByDisplayName ?? 'System'}
                      </p>
                      <p>{new Date(cat.createdAt).toLocaleDateString()}</p>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setRenameTarget(cat)
                            setRenameValue(cat.name)
                          }}
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          Rename
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setToggleTarget(cat)}
                        >
                          <Power className="h-3.5 w-3.5" aria-hidden="true" />
                          {cat.isActive ? 'Deactivate' : 'Activate'}
                        </Button>
                        <Button
                          type="button"
                          variant="danger"
                          size="sm"
                          disabled={cat.totalListingsCount > 0}
                          title={
                            cat.totalListingsCount > 0
                              ? 'Referenced categories cannot be deleted'
                              : 'Delete unused category'
                          }
                          onClick={() => setDeleteTarget(cat)}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Delete
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <ConfirmDialog
        open={confirmCreateOpen}
        onClose={() => setConfirmCreateOpen(false)}
        title="Create category?"
        description={`Create active marketplace category "${newName.trim()}"?`}
        confirmLabel="Confirm Create"
        loading={creating}
        onConfirm={handleCreateCategory}
      />

      <Dialog
        open={Boolean(renameTarget)}
        onClose={() => setRenameTarget(null)}
        title={`Rename Category "${renameTarget?.name ?? ''}"`}
        description={
          renameTarget
            ? `Slug "${renameTarget.slug}" will remain unchanged so existing links continue working.`
            : undefined
        }
        footer={
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={() => setRenameTarget(null)} disabled={renaming}>
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={renaming}
              disabled={renameValue.trim().length < 2}
              onClick={handleRenameCategory}
            >
              Confirm Rename
            </Button>
          </div>
        }
      >
        <div>
          <Label htmlFor="renameCategoryInput" required>
            New Category Name
          </Label>
          <Input
            id="renameCategoryInput"
            className="mt-1"
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            maxLength={40}
          />
        </div>
      </Dialog>

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        onClose={() => setToggleTarget(null)}
        title={
          toggleTarget?.isActive ? 'Deactivate category?' : 'Activate category?'
        }
        description={
          toggleTarget?.isActive
            ? `Deactivating "${toggleTarget.name}" prevents sellers from selecting it for new listings or revisions. Existing listings retain this category.`
            : `Activating "${toggleTarget?.name ?? ''}" makes it selectable again for verified sellers.`
        }
        confirmLabel={toggleTarget?.isActive ? 'Confirm Deactivate' : 'Confirm Activate'}
        loading={toggling}
        onConfirm={handleToggleActive}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete category permanently?"
        description={`Confirm permanent deletion of unused category "${deleteTarget?.name ?? ''}"?`}
        confirmLabel="Confirm Delete"
        destructive
        loading={deleting}
        onConfirm={handleDeleteCategory}
      />
    </div>
  )
}

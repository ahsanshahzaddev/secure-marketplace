'use client'

import { useMemo, useState } from 'react'
import { Check, Plus } from 'lucide-react'
import { Button, FieldError, Input, Label, useToast } from '@/components/ui'
import { postJson } from '@/lib/api-client'
import { cn } from '@/lib/cn'
import { cleanCategoryInput, normalizeCategoryKey } from '@/lib/validation/listings'
import type { CategoryDto } from '@/server/services/dto'

export function CategoryPicker({
  categories: initialCategories,
  selectedCategoryId,
  onSelect,
  error,
}: {
  categories: CategoryDto[]
  selectedCategoryId: number | null
  onSelect: (categoryId: number) => void
  error?: string | null
}) {
  const { notify } = useToast()
  const [categories, setCategories] = useState<CategoryDto[]>(initialCategories)
  const [query, setQuery] = useState('')
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)

  const selected = categories.find((c) => c.id === selectedCategoryId) ?? null
  const normalizedQuery = normalizeCategoryKey(query)
  const cleanedQuery = cleanCategoryInput(query)

  const exactMatch = useMemo(
    () => categories.find((c) => normalizeCategoryKey(c.name) === normalizedQuery) ?? null,
    [categories, normalizedQuery],
  )

  const filtered = useMemo(() => {
    if (!normalizedQuery) return categories
    return categories.filter((c) => normalizeCategoryKey(c.name).includes(normalizedQuery))
  }, [categories, normalizedQuery])

  async function handleCreateCategory() {
    setCreateError(null)
    setCreating(true)
    const res = await postJson<{ category: CategoryDto; created: boolean }>('/api/categories', {
      name: cleanedQuery,
    })
    setCreating(false)

    if (!res.ok || !res.data) {
      setCreateError(res.message ?? 'Could not create category.')
      return
    }

    const cat = res.data.category
    setCategories((prev) => {
      if (prev.some((c) => c.id === cat.id)) return prev
      return [...prev, cat].sort((a, b) => a.name.localeCompare(b.name))
    })
    onSelect(cat.id)
    setQuery('')
    notify({
      title: res.data.created ? 'Category created' : 'Existing category selected',
      description: cat.name,
      variant: 'success',
    })
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor="categorySearch" required>
          Category
        </Label>
        {selected ? (
          <span className="text-xs font-medium text-emerald-800">Selected: {selected.name}</span>
        ) : null}
      </div>

      <Input
        id="categorySearch"
        placeholder="Search categories or type a new category name..."
        value={query}
        hasError={Boolean(error || createError)}
        onChange={(e) => {
          setQuery(e.target.value)
          setCreateError(null)
        }}
      />

      {normalizedQuery && exactMatch && exactMatch.name !== cleanedQuery ? (
        <div className="flex items-center justify-between rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-950">
          <span>
            Did you mean <strong>{exactMatch.name}</strong>?
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              onSelect(exactMatch.id)
              setQuery('')
            }}
          >
            Select {exactMatch.name}
          </Button>
        </div>
      ) : null}

      <div className="max-h-44 overflow-y-auto rounded-lg border border-slate-200 bg-white divide-y divide-slate-100">
        {filtered.map((cat) => {
          const isSelected = cat.id === selectedCategoryId
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => onSelect(cat.id)}
              className={cn(
                'flex w-full items-center justify-between px-3 py-2 text-left text-sm transition-colors cursor-pointer',
                isSelected ? 'bg-sky-50 font-semibold text-[#0f4c81]' : 'hover:bg-slate-50',
              )}
            >
              <span>{cat.name}</span>
              {isSelected ? <Check className="h-4 w-4 text-[#0f4c81]" aria-hidden="true" /> : null}
            </button>
          )
        })}

        {cleanedQuery.length >= 2 && !exactMatch ? (
          <div className="flex items-center justify-between gap-2 bg-slate-50 px-3 py-2">
            <span className="text-xs text-slate-700">
              Create new category: <strong>{cleanedQuery}</strong>
            </span>
            <Button
              type="button"
              size="sm"
              variant="primary"
              loading={creating}
              onClick={handleCreateCategory}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Create
            </Button>
          </div>
        ) : null}

        {filtered.length === 0 && cleanedQuery.length < 2 ? (
          <p className="px-3 py-3 text-xs text-slate-500">No matching categories.</p>
        ) : null}
      </div>

      <FieldError message={createError ?? error} />
    </div>
  )
}

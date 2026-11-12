'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { Filter, Search, SlidersHorizontal, X } from 'lucide-react'
import {
  Button,
  EmptyState,
  Input,
  Pagination,
  Select,
} from '@/components/ui'
import { CONDITION_LABELS, formatConditionLabel, formatPkr } from '@/lib/format'
import { LISTING_CONDITIONS, type ListingCondition } from '@/lib/validation/listings'
import type { PublicListingSort } from '@/lib/validation/public'
import type {
  PublicCategoryRefDto,
  PublicListingSearchResponseDto,
} from '@/server/services/public-listings'
import { ProductCard } from './ProductCard'

export interface ActiveBrowseFilters {
  q?: string
  category?: string
  minPrice?: number
  maxPrice?: number
  condition?: ListingCondition
  sort: PublicListingSort
  page: number
}

function buildSearchUrl(
  basePath: string,
  params: {
    q?: string
    category?: string
    minPrice?: string | number
    maxPrice?: string | number
    condition?: string
    sort?: string
    page?: number
  },
  lockedCategorySlug?: string,
): string {
  const sp = new URLSearchParams()
  if (params.q && params.q.trim()) sp.set('q', params.q.trim())
  if (!lockedCategorySlug && params.category && params.category.trim()) {
    sp.set('category', params.category.trim())
  }
  if (params.minPrice !== undefined && String(params.minPrice).trim() !== '') {
    sp.set('minPrice', String(params.minPrice).trim())
  }
  if (params.maxPrice !== undefined && String(params.maxPrice).trim() !== '') {
    sp.set('maxPrice', String(params.maxPrice).trim())
  }
  if (params.condition && params.condition.trim()) sp.set('condition', params.condition.trim())
  if (params.sort && params.sort !== 'newest') sp.set('sort', params.sort)
  if (params.page && params.page > 1) sp.set('page', String(params.page))

  const qs = sp.toString()
  return qs ? `${basePath}?${qs}` : basePath
}

function FilterControls({
  idPrefix,
  lockedCategory,
  categories,
  q,
  setQ,
  category,
  setCategory,
  minPrice,
  setMinPrice,
  maxPrice,
  setMaxPrice,
  condition,
  setCondition,
  priceError,
  onSubmit,
  onReset,
}: {
  idPrefix: string
  lockedCategory?: PublicCategoryRefDto | null
  categories: PublicListingSearchResponseDto['categories']
  q: string
  setQ: (v: string) => void
  category: string
  setCategory: (v: string) => void
  minPrice: string
  setMinPrice: (v: string) => void
  maxPrice: string
  setMaxPrice: (v: string) => void
  condition: string
  setCondition: (v: string) => void
  priceError: string | null
  onSubmit: (e: FormEvent) => void
  onReset: () => void
}) {
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div>
        <label
          htmlFor={`${idPrefix}-q`}
          className="mb-1.5 block text-xs font-semibold tracking-wide text-slate-700 uppercase"
        >
          Search title
        </label>
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <Input
            id={`${idPrefix}-q`}
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="e.g. ThinkPad, iPhone"
            className="pl-9"
            maxLength={120}
          />
        </div>
      </div>

      {!lockedCategory ? (
        <div>
          <label
            htmlFor={`${idPrefix}-category`}
            className="mb-1.5 block text-xs font-semibold tracking-wide text-slate-700 uppercase"
          >
            Category
          </label>
          <Select
            id={`${idPrefix}-category`}
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">All categories</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.slug}>
                {cat.name} ({cat.listingCount})
              </option>
            ))}
          </Select>
        </div>
      ) : (
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
          <span className="font-medium text-slate-500">Category:</span>{' '}
          <span className="font-semibold text-slate-900">{lockedCategory.name}</span>
        </div>
      )}

      <div>
        <span className="mb-1.5 block text-xs font-semibold tracking-wide text-slate-700 uppercase">
          Price range (PKR)
        </span>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor={`${idPrefix}-min`} className="sr-only">
              Minimum price in PKR
            </label>
            <Input
              id={`${idPrefix}-min`}
              type="number"
              inputMode="numeric"
              min={0}
              placeholder="Min"
              value={minPrice}
              hasError={Boolean(priceError)}
              onChange={(e) => setMinPrice(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor={`${idPrefix}-max`} className="sr-only">
              Maximum price in PKR
            </label>
            <Input
              id={`${idPrefix}-max`}
              type="number"
              inputMode="numeric"
              min={0}
              placeholder="Max"
              value={maxPrice}
              hasError={Boolean(priceError)}
              onChange={(e) => setMaxPrice(e.target.value)}
            />
          </div>
        </div>
        {priceError ? (
          <p role="alert" className="mt-1 text-xs font-medium text-red-700">
            {priceError}
          </p>
        ) : null}
      </div>

      <div>
        <label
          htmlFor={`${idPrefix}-condition`}
          className="mb-1.5 block text-xs font-semibold tracking-wide text-slate-700 uppercase"
        >
          Condition
        </label>
        <Select
          id={`${idPrefix}-condition`}
          value={condition}
          onChange={(e) => setCondition(e.target.value)}
        >
          <option value="">Any condition</option>
          {LISTING_CONDITIONS.map((cond) => (
            <option key={cond} value={cond}>
              {CONDITION_LABELS[cond]}
            </option>
          ))}
        </Select>
      </div>

      <div className="flex flex-col gap-2 pt-1">
        <Button type="submit" variant="primary" size="md" className="w-full">
          Apply filters
        </Button>
        <Button type="button" variant="outline" size="sm" className="w-full" onClick={onReset}>
          Clear all filters
        </Button>
      </div>
    </form>
  )
}

export function BrowseCatalogClient(props: {
  basePath: string
  lockedCategory?: PublicCategoryRefDto | null
  data: PublicListingSearchResponseDto
  activeFilters: ActiveBrowseFilters
}) {
  const filterKey = `${props.basePath}:${props.activeFilters.q ?? ''}:${props.activeFilters.category ?? ''}:${props.activeFilters.minPrice ?? ''}:${props.activeFilters.maxPrice ?? ''}:${props.activeFilters.condition ?? ''}`
  return <BrowseCatalogInner key={filterKey} {...props} />
}

function BrowseCatalogInner({
  basePath,
  lockedCategory,
  data,
  activeFilters,
}: {
  basePath: string
  lockedCategory?: PublicCategoryRefDto | null
  data: PublicListingSearchResponseDto
  activeFilters: ActiveBrowseFilters
}) {
  const router = useRouter()
  const [mobileOpen, setMobileOpen] = useState(false)

  const [q, setQ] = useState(activeFilters.q ?? '')
  const [category, setCategory] = useState(activeFilters.category ?? '')
  const [minPrice, setMinPrice] = useState(
    activeFilters.minPrice !== undefined ? String(activeFilters.minPrice) : '',
  )
  const [maxPrice, setMaxPrice] = useState(
    activeFilters.maxPrice !== undefined ? String(activeFilters.maxPrice) : '',
  )
  const [condition, setCondition] = useState(activeFilters.condition ?? '')
  const [priceError, setPriceError] = useState<string | null>(null)

  const pushFilters = (
    overrides: Partial<{
      q: string
      category: string
      minPrice: string
      maxPrice: string
      condition: string
      sort: string
      page: number
    }> = {},
  ) => {
    const nextMin = overrides.minPrice !== undefined ? overrides.minPrice : minPrice
    const nextMax = overrides.maxPrice !== undefined ? overrides.maxPrice : maxPrice

    if (nextMin.trim() !== '' && nextMax.trim() !== '') {
      const minNum = Number(nextMin)
      const maxNum = Number(nextMax)
      if (!Number.isFinite(minNum) || !Number.isFinite(maxNum) || minNum < 0 || maxNum < 0) {
        setPriceError('Enter valid non-negative whole PKR amounts.')
        return
      }
      if (minNum > maxNum) {
        setPriceError('Minimum price cannot exceed maximum price.')
        return
      }
    }

    setPriceError(null)
    const targetUrl = buildSearchUrl(
      basePath,
      {
        q: overrides.q !== undefined ? overrides.q : q,
        category: overrides.category !== undefined ? overrides.category : category,
        minPrice: nextMin,
        maxPrice: nextMax,
        condition: overrides.condition !== undefined ? overrides.condition : condition,
        sort: overrides.sort !== undefined ? overrides.sort : activeFilters.sort,
        page: overrides.page !== undefined ? overrides.page : 1,
      },
      lockedCategory?.slug,
    )
    setMobileOpen(false)
    router.push(targetUrl)
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    pushFilters({ page: 1 })
  }

  const handleReset = () => {
    setQ('')
    setCategory('')
    setMinPrice('')
    setMaxPrice('')
    setCondition('')
    setPriceError(null)
    setMobileOpen(false)
    router.push(basePath)
  }

  const activeChips: Array<{ key: string; label: string; onRemove: () => void }> = []
  if (activeFilters.q) {
    activeChips.push({
      key: 'q',
      label: `Search: "${activeFilters.q}"`,
      onRemove: () => pushFilters({ q: '', page: 1 }),
    })
  }
  if (!lockedCategory && data.selectedCategory) {
    activeChips.push({
      key: 'category',
      label: `Category: ${data.selectedCategory.name}`,
      onRemove: () => pushFilters({ category: '', page: 1 }),
    })
  }
  if (activeFilters.minPrice !== undefined) {
    activeChips.push({
      key: 'minPrice',
      label: `Min: ${formatPkr(activeFilters.minPrice)}`,
      onRemove: () => pushFilters({ minPrice: '', page: 1 }),
    })
  }
  if (activeFilters.maxPrice !== undefined) {
    activeChips.push({
      key: 'maxPrice',
      label: `Max: ${formatPkr(activeFilters.maxPrice)}`,
      onRemove: () => pushFilters({ maxPrice: '', page: 1 }),
    })
  }
  if (activeFilters.condition) {
    activeChips.push({
      key: 'condition',
      label: `Condition: ${formatConditionLabel(activeFilters.condition)}`,
      onRemove: () => pushFilters({ condition: '', page: 1 }),
    })
  }

  const startIdx = data.total === 0 ? 0 : (data.page - 1) * data.limit + 1
  const endIdx = Math.min(data.page * data.limit, data.total)

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm text-slate-600">
            {data.total === 0
              ? 'No matching verified listings found.'
              : `Showing ${startIdx}–${endIdx} of ${data.total} verified ${data.total === 1 ? 'listing' : 'listings'}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="md:hidden"
            aria-expanded={mobileOpen}
            aria-controls="mobile-filter-drawer"
            onClick={() => setMobileOpen((prev) => !prev)}
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            Filters{activeChips.length > 0 ? ` (${activeChips.length})` : ''}
          </Button>

          <div className="flex items-center gap-2">
            <label htmlFor="catalog-sort" className="text-xs font-medium text-slate-600">
              Sort by
            </label>
            <Select
              id="catalog-sort"
              value={activeFilters.sort}
              onChange={(e) => pushFilters({ sort: e.target.value, page: 1 })}
              className="w-44 py-1.5 text-xs"
            >
              <option value="newest">Newest first</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
            </Select>
          </div>
        </div>
      </div>

      {activeChips.length > 0 ? (
        <div aria-label="Active filters" className="flex flex-wrap items-center gap-2">
          {activeChips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={chip.onRemove}
              aria-label={`Remove ${chip.label}`}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#0f4c81]/25 bg-blue-50 px-3 py-1 text-xs font-medium text-[#0f4c81] hover:bg-blue-100"
            >
              <span>{chip.label}</span>
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          ))}
          <button
            type="button"
            onClick={handleReset}
            className="px-2 py-1 text-xs font-medium text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline"
          >
            Clear all
          </button>
        </div>
      ) : null}

      {mobileOpen ? (
        <aside
          id="mobile-filter-drawer"
          aria-label="Catalog filters"
          className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm md:hidden"
        >
          <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2">
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900">
              <Filter className="h-4 w-4 text-[#0f4c81]" aria-hidden="true" />
              Filter listings
            </span>
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              aria-label="Close filters"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <FilterControls
            idPrefix="mobile-filter"
            lockedCategory={lockedCategory}
            categories={data.categories}
            q={q}
            setQ={setQ}
            category={category}
            setCategory={setCategory}
            minPrice={minPrice}
            setMinPrice={setMinPrice}
            maxPrice={maxPrice}
            setMaxPrice={setMaxPrice}
            condition={condition}
            setCondition={setCondition}
            priceError={priceError}
            onSubmit={handleSubmit}
            onReset={handleReset}
          />
        </aside>
      ) : null}

      <div className="grid gap-8 md:grid-cols-[260px_1fr]">
        <aside
          aria-label="Filter listings"
          className="hidden h-fit rounded-xl border border-slate-200 bg-white p-5 md:block"
        >
          <div className="mb-4 flex items-center gap-2 border-b border-slate-100 pb-3">
            <Filter className="h-4 w-4 text-[#0f4c81]" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-slate-900">Filter listings</h2>
          </div>
          <FilterControls
            idPrefix="desktop-filter"
            lockedCategory={lockedCategory}
            categories={data.categories}
            q={q}
            setQ={setQ}
            category={category}
            setCategory={setCategory}
            minPrice={minPrice}
            setMinPrice={setMinPrice}
            maxPrice={maxPrice}
            setMaxPrice={setMaxPrice}
            condition={condition}
            setCondition={setCondition}
            priceError={priceError}
            onSubmit={handleSubmit}
            onReset={handleReset}
          />
        </aside>

        <div className="min-w-0 space-y-6">
          {data.items.length === 0 ? (
            <EmptyState
              icon={<Search className="h-5 w-5" aria-hidden="true" />}
              title="No listings match your current filters"
              description="Try widening your price range, switching conditions, or clearing search filters."
              action={
                <Button type="button" variant="outline" size="sm" onClick={handleReset}>
                  Reset all filters
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {data.items.map((item) => (
                <ProductCard key={item.id} listing={item} />
              ))}
            </div>
          )}

          <Pagination
            page={data.page}
            totalPages={data.totalPages}
            onPageChange={(nextPage) => pushFilters({ page: nextPage })}
          />
        </div>
      </div>
    </div>
  )
}

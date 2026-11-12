'use client'

import { useState } from 'react'
import { ImageOff } from 'lucide-react'
import { cn } from '@/lib/cn'

export function ListingGallery({
  title,
  photoFileIds,
}: {
  title: string
  photoFileIds: number[]
}) {
  const [selectedIndex, setSelectedIndex] = useState(0)

  if (photoFileIds.length === 0) {
    return (
      <div className="flex aspect-[4/3] w-full flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-100 text-slate-500">
        <ImageOff className="h-10 w-10" aria-hidden="true" />
        <span className="mt-2 text-sm">No photos available</span>
      </div>
    )
  }

  const activeFileId = photoFileIds[selectedIndex] ?? photoFileIds[0]!

  return (
    <div className="space-y-3">
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`/api/files/${activeFileId}?variant=large`}
          alt={`${title} — photo ${selectedIndex + 1} of ${photoFileIds.length}`}
          className="h-full w-full object-contain bg-slate-900/5"
        />
        {photoFileIds.length > 1 ? (
          <div className="absolute right-3 bottom-3 rounded-full bg-slate-900/75 px-2.5 py-1 text-xs font-medium text-white">
            {selectedIndex + 1} / {photoFileIds.length}
          </div>
        ) : null}
      </div>

      {photoFileIds.length > 1 ? (
        <div
          role="group"
          aria-label="Product photo thumbnails"
          className="flex flex-wrap gap-2"
        >
          {photoFileIds.map((fileId, idx) => {
            const isActive = idx === selectedIndex
            return (
              <button
                key={fileId}
                type="button"
                onClick={() => setSelectedIndex(idx)}
                aria-label={`View photo ${idx + 1}`}
                aria-pressed={isActive}
                className={cn(
                  'relative h-16 w-20 overflow-hidden rounded-lg border-2 bg-slate-100 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f4c81]',
                  isActive
                    ? 'border-[#0f4c81] ring-2 ring-[#0f4c81]/20'
                    : 'border-slate-200 hover:border-slate-400',
                )}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`/api/files/${fileId}?variant=thumb`}
                  alt={`${title} thumbnail ${idx + 1}`}
                  className="h-full w-full object-cover"
                />
              </button>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}

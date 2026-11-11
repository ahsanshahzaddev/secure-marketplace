'use client'

import { useState } from 'react'
import { ExternalLink, FileText, Image as ImageIcon, ZoomIn } from 'lucide-react'
import { Badge, Button, Dialog } from '@/components/ui'
import type { StoredFileDto } from '@/server/services/files'

const EVIDENCE_GROUP_LABELS: Record<string, string> = {
  OWNERSHIP_INVOICE: 'Purchase Receipts & Invoices',
  OWNERSHIP_WARRANTY: 'Warranty & Registration Documents',
  OWNERSHIP_PHOTO: 'Verification / Serial Tag Photos',
  OWNERSHIP_OTHER: 'Other Supporting Evidence',
}

const EVIDENCE_GROUP_ORDER = [
  'OWNERSHIP_INVOICE',
  'OWNERSHIP_WARRANTY',
  'OWNERSHIP_PHOTO',
  'OWNERSHIP_OTHER',
] as const

export function ListingPhotosGallery({
  photos,
  emptyLabel = 'No product photographs.',
}: {
  photos: StoredFileDto[]
  emptyLabel?: string
}) {
  const [preview, setPreview] = useState<{ label: string; src: string } | null>(null)

  if (photos.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center text-xs text-slate-500">
        {emptyLabel}
      </div>
    )
  }

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
        {photos.map((photo, index) => {
          const src = `/api/files/${photo.id}`
          const label = `Photo #${index + 1} (${photo.originalName})`
          return (
            <div key={photo.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <button
                type="button"
                onClick={() => setPreview({ label, src })}
                className="group relative block w-full bg-slate-50 cursor-pointer"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt={label} className="h-40 w-full object-cover" />
                <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-md bg-slate-900/75 px-2 py-1 text-[11px] font-medium text-white opacity-90 group-hover:opacity-100">
                  <ZoomIn className="h-3 w-3" aria-hidden="true" />
                  Enlarge
                </span>
              </button>
              <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs text-slate-600">
                <span className="truncate font-medium text-slate-800">{photo.originalName}</span>
                <Badge variant="neutral">#{photo.id}</Badge>
              </div>
            </div>
          )
        })}
      </div>

      <Dialog
        open={Boolean(preview)}
        onClose={() => setPreview(null)}
        title={preview?.label ?? 'Photo Preview'}
        footer={
          <Button variant="outline" onClick={() => setPreview(null)}>
            Close
          </Button>
        }
      >
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={preview.src}
            alt={preview.label}
            className="max-h-[70vh] w-full rounded-lg border border-slate-200 bg-slate-50 object-contain"
          />
        ) : null}
      </Dialog>
    </>
  )
}

export function OwnershipEvidenceGroupedViewer({
  evidenceFiles,
  emptyLabel = 'No private ownership evidence files attached.',
}: {
  evidenceFiles: StoredFileDto[]
  emptyLabel?: string
}) {
  const [preview, setPreview] = useState<{ label: string; src: string; isPdf: boolean } | null>(null)

  if (evidenceFiles.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center text-xs text-slate-500">
        {emptyLabel}
      </div>
    )
  }

  const grouped = new Map<string, StoredFileDto[]>()
  for (const kind of EVIDENCE_GROUP_ORDER) {
    grouped.set(kind, [])
  }
  for (const file of evidenceFiles) {
    const bucket = grouped.get(file.kind) ?? []
    bucket.push(file)
    grouped.set(file.kind, bucket)
  }

  return (
    <>
      <div className="space-y-4">
        {Array.from(grouped.entries()).map(([kind, files]) => {
          if (files.length === 0) return null
          return (
            <div key={kind} className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                  {EVIDENCE_GROUP_LABELS[kind] ?? kind}
                </h3>
                <Badge variant="neutral">{files.length}</Badge>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {files.map((file) => {
                  const src = `/api/files/${file.id}`
                  const isPdf = file.mimeType === 'application/pdf'
                  return (
                    <div
                      key={file.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        {isPdf ? (
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-700">
                            <FileText className="h-5 w-5" aria-hidden="true" />
                          </span>
                        ) : (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={src}
                            alt={file.originalName}
                            className="h-10 w-10 shrink-0 rounded-lg border border-slate-200 object-cover"
                          />
                        )}
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-slate-900">
                            {file.originalName}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {file.mimeType} · {Math.max(1, Math.round(file.sizeBytes / 1024))} KB
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        {isPdf ? (
                          <a
                            href={src}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 hover:bg-slate-50"
                          >
                            Open PDF
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        ) : (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              setPreview({ label: file.originalName, src, isPdf: false })
                            }
                          >
                            <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                            Inspect
                          </Button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>

      <Dialog
        open={Boolean(preview)}
        onClose={() => setPreview(null)}
        title={preview?.label ?? 'Evidence Document'}
        footer={
          preview ? (
            <div className="flex items-center gap-2">
              <a
                href={preview.src}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 hover:bg-slate-50"
              >
                Open in new tab
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
              <Button variant="outline" onClick={() => setPreview(null)}>
                Close
              </Button>
            </div>
          ) : null
        }
      >
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={preview.src}
            alt={preview.label}
            className="max-h-[70vh] w-full rounded-lg border border-slate-200 bg-slate-50 object-contain"
          />
        ) : null}
      </Dialog>
    </>
  )
}

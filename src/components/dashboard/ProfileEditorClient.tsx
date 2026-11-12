'use client'

import { useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ExternalLink, Lock, Trash2, Upload } from 'lucide-react'
import {
  Avatar,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  FieldError,
  Input,
  Label,
  Textarea,
  useToast,
} from '@/components/ui'
import { patchJson } from '@/lib/api-client'
import type { UserSelfDto } from '@/server/services/dto'

export function ProfileEditorClient({ initialProfile }: { initialProfile: UserSelfDto }) {
  const router = useRouter()
  const { notify } = useToast()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [displayName, setDisplayName] = useState(initialProfile.displayName)
  const [avatarFileId, setAvatarFileId] = useState<number | null>(initialProfile.avatarFileId)
  const [bio, setBio] = useState(initialProfile.bio ?? '')
  const [city, setCity] = useState(initialProfile.city ?? '')
  const [showCity, setShowCity] = useState(initialProfile.showCity)

  const [uploadingAvatar, setUploadingAvatar] = useState(false)
  const [saving, setSaving] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({})

  const handleAvatarUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setUploadingAvatar(true)
    setErrorMsg(null)
    try {
      const formData = new FormData()
      formData.set('kind', 'AVATAR')
      formData.set('file', file)

      const res = await fetch('/api/files', { method: 'POST', body: formData })
      const payload = (await res.json().catch(() => ({}))) as {
        file?: { id: number }
        error?: { message?: string }
      }

      if (!res.ok || !payload.file?.id) {
        const msg = payload.error?.message ?? 'Avatar upload failed.'
        setErrorMsg(msg)
        notify({ title: 'Avatar upload failed', description: msg, variant: 'error' })
        return
      }

      setAvatarFileId(payload.file.id)
      notify({
        title: 'Avatar uploaded',
        description: 'Save changes to publish your new profile photo.',
        variant: 'info',
      })
    } finally {
      setUploadingAvatar(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setErrorMsg(null)
    setFieldErrors({})

    const res = await patchJson<{ ok: true; profile: UserSelfDto }>('/api/profile', {
      displayName: displayName.trim(),
      avatarFileId,
      bio: bio.trim() ? bio.trim() : null,
      city: city.trim() ? city.trim() : null,
      showCity,
    })

    setSaving(false)

    if (!res.ok) {
      setErrorMsg(res.message ?? 'Could not save profile changes.')
      setFieldErrors(res.fieldErrors ?? {})
      notify({
        title: 'Update failed',
        description: res.message ?? 'Please review the highlighted fields.',
        variant: 'error',
      })
      return
    }

    notify({
      title: 'Profile updated',
      description: 'Your public seller profile now reflects these changes.',
      variant: 'success',
    })
    router.refresh()
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Public Seller Profile</h1>
          <p className="mt-1 text-sm text-slate-600">
            Customize what verified marketplace visitors see on your public storefront page.
          </p>
        </div>

        <Link
          href={`/u/${initialProfile.id}`}
          className="inline-flex h-9 w-fit items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
        >
          View public profile
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Profile Details</CardTitle>
          <CardDescription>
            Changes are validated with strict field rules and published immediately to{' '}
            <code>/u/{initialProfile.id}</code>.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-5">
            {errorMsg ? (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-900"
              >
                {errorMsg}
              </div>
            ) : null}

            <div className="flex flex-col gap-4 border-b border-slate-100 pb-5 sm:flex-row sm:items-center">
              <Avatar
                name={displayName || initialProfile.displayName}
                src={avatarFileId ? `/api/files/${avatarFileId}?variant=thumb` : null}
                size="lg"
                verified
              />
              <div className="space-y-2">
                <p className="text-sm font-medium text-slate-900">Profile avatar</p>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={fileInputRef}
                    id="avatar-upload-input"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleAvatarUpload}
                    className="sr-only"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    loading={uploadingAvatar}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    {avatarFileId ? 'Change photo' : 'Upload photo'}
                  </Button>
                  {avatarFileId ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setAvatarFileId(null)}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Remove
                    </Button>
                  ) : null}
                </div>
                <p className="text-xs text-slate-500">JPEG, PNG, or WebP image (max 5 MB).</p>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="profile-display-name" required>
                Display Name
              </Label>
              <Input
                id="profile-display-name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={60}
                required
                hasError={Boolean(fieldErrors.displayName)}
              />
              <p className="text-xs text-slate-500">
                Shown on your listings and public seller profile (2–60 characters).
              </p>
              <FieldError message={fieldErrors.displayName?.[0]} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="profile-bio">Public Bio</Label>
              <Textarea
                id="profile-bio"
                rows={4}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                maxLength={500}
                placeholder="Share what kinds of items you typically sell or meetup preferences..."
                hasError={Boolean(fieldErrors.bio)}
              />
              <p className="text-xs text-slate-500">
                {bio.length}/500 characters — plain text only.
              </p>
              <FieldError message={fieldErrors.bio?.[0]} />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="profile-city">City</Label>
                <Input
                  id="profile-city"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  maxLength={80}
                  placeholder="e.g. Lahore, Islamabad, Karachi"
                  hasError={Boolean(fieldErrors.city)}
                />
                <p className="text-xs text-slate-500">Optional city name (max 80 characters).</p>
                <FieldError message={fieldErrors.city?.[0]} />
              </div>

              <div className="flex items-center pt-4 sm:pt-6">
                <Checkbox
                  id="profile-show-city"
                  checked={showCity}
                  onChange={(e) => setShowCity(e.target.checked)}
                  label="Show city on my public seller profile"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
              <Button type="submit" variant="primary" size="md" loading={saving}>
                Save profile changes
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="border-slate-200 bg-slate-50/70">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Lock className="h-4 w-4 text-slate-600" aria-hidden="true" />
            Protected Identity Information
          </CardTitle>
          <CardDescription>
            Legal identity, verified contact methods, role, and account status are locked after
            identity review and cannot be modified via public profile settings.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <p className="text-xs text-slate-500">Verified Full Name</p>
            <p className="font-medium text-slate-900">{initialProfile.fullName}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Email Address</p>
            <p className="font-medium text-slate-900">{initialProfile.email}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Phone Number</p>
            <p className="font-medium text-slate-900">{initialProfile.phone}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Account Status</p>
            <p className="font-medium text-slate-900">{initialProfile.accountStatus}</p>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

'use client'

import { useState } from 'react'
import { ShieldAlert } from 'lucide-react'
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Checkbox,
  ConfirmDialog,
  Dialog,
  EmptyState,
  FieldError,
  Input,
  Label,
  Pagination,
  Select,
  Skeleton,
  StatusBadge,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  useToast,
} from '@/components/ui'

export function UiShowcase() {
  const { notify } = useToast()
  const [page, setPage] = useState(2)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [checked, setChecked] = useState(true)
  const [sampleInput, setSampleInput] = useState('')
  const [inputError, setInputError] = useState<string | null>('Example inline validation message')

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-10 sm:px-6">
      <div>
        <Badge variant="info">Development Only</Badge>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">SecureMarket UI Kit</h1>
        <p className="mt-1 text-sm text-slate-600">
          Accessible shared primitives under <code>src/components/ui</code>.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Buttons &amp; Toast Triggers</CardTitle>
            <CardDescription>Primary, secondary, outline, ghost, danger, and loading.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              onClick={() => notify({ title: 'Saved', description: 'Primary action succeeded.', variant: 'success' })}
            >
              Primary + Toast
            </Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="outline">Outline</Button>
            <Button variant="ghost">Ghost</Button>
            <Button
              variant="danger"
              onClick={() => notify({ title: 'Warning', description: 'Destructive preview.', variant: 'error' })}
            >
              Danger
            </Button>
            <Button loading>Loading</Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Badges &amp; Avatars</CardTitle>
            <CardDescription>Semantic variants, status badges, and verified avatars.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Badge variant="neutral">Neutral</Badge>
              <Badge variant="info">Info</Badge>
              <Badge variant="success">Success</Badge>
              <Badge variant="warning">Warning</Badge>
              <Badge variant="danger">Danger</Badge>
            </div>
            <div className="flex flex-wrap gap-2">
              <StatusBadge status="PENDING" />
              <StatusBadge status="UNDER_REVIEW" />
              <StatusBadge status="MORE_INFO_REQUIRED" />
              <StatusBadge status="VERIFIED" />
              <StatusBadge status="APPROVED" />
              <StatusBadge status="REJECTED" />
              <StatusBadge status="SUSPENDED" />
            </div>
            <div className="flex items-center gap-4">
              <Avatar name="Ahsan Khan" size="sm" />
              <Avatar name="Ahsan Khan" size="md" verified />
              <Avatar name="Secure Admin" size="lg" verified />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Form Controls &amp; Inline Errors</CardTitle>
            <CardDescription>Labels, inputs, textareas, selects, checkboxes, and errors.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label htmlFor="demo-title" required>
                Listing Title
              </Label>
              <Input
                id="demo-title"
                className="mt-1"
                placeholder="e.g. MacBook Pro 14 M3"
                value={sampleInput}
                hasError={Boolean(inputError)}
                onChange={(e) => {
                  setSampleInput(e.target.value)
                  setInputError(e.target.value.trim().length < 3 ? 'Enter at least 3 characters' : null)
                }}
              />
              <FieldError message={inputError} />
            </div>
            <div>
              <Label htmlFor="demo-select">Condition</Label>
              <Select id="demo-select" className="mt-1" defaultValue="LIKE_NEW">
                <option value="NEW">New</option>
                <option value="LIKE_NEW">Like New</option>
                <option value="GOOD">Good</option>
                <option value="FAIR">Fair</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="demo-notes">Ownership Notes</Label>
              <Textarea id="demo-notes" className="mt-1" placeholder="Invoice & serial summary..." rows={2} />
            </div>
            <Checkbox
              id="demo-checkbox"
              label="I confirm this item is physically in my possession"
              checked={checked}
              onChange={(e) => setChecked(e.target.checked)}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Tabs, Dialogs &amp; Pagination</CardTitle>
            <CardDescription>Keyboard-navigable tabs, modals, and page controls.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <Tabs defaultValue="overview">
              <TabsList>
                <TabsTrigger value="overview">Overview</TabsTrigger>
                <TabsTrigger value="skeleton">Skeleton</TabsTrigger>
                <TabsTrigger value="empty">Empty State</TabsTrigger>
              </TabsList>
              <TabsContent value="overview">
                <p className="text-sm text-slate-600">
                  Use Left/Right arrow keys on focused tabs to switch panels.
                </p>
              </TabsContent>
              <TabsContent value="skeleton">
                <div className="space-y-2">
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-1/2" />
                </div>
              </TabsContent>
              <TabsContent value="empty">
                <EmptyState
                  icon={<ShieldAlert className="h-5 w-5" aria-hidden="true" />}
                  title="No pending items"
                  description="All verification applications have been reviewed."
                />
              </TabsContent>
            </Tabs>

            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setDialogOpen(true)}>
                Open Dialog
              </Button>
              <Button variant="danger" onClick={() => setConfirmOpen(true)}>
                Open Confirm Dialog
              </Button>
            </div>

            <Pagination page={page} totalPages={5} onPageChange={setPage} />
          </CardContent>
          <CardFooter>
            <span className="text-xs text-slate-500">Current demo page: {page}</span>
          </CardFooter>
        </Card>
      </div>

      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title="Example Dialog"
        description="Supports Escape key and backdrop dismissal."
        footer={
          <Button variant="primary" onClick={() => setDialogOpen(false)}>
            Close
          </Button>
        }
      >
        <p>Dialog body content using shared UI primitives.</p>
      </Dialog>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => {
          setConfirmOpen(false)
          notify({ title: 'Confirmed', description: 'Action confirmed in dialog.', variant: 'info' })
        }}
        title="Confirm Action"
        description="Destructive and moderation actions require explicit confirmation."
        confirmLabel="Yes, continue"
        destructive
      />
    </div>
  )
}

import Link from 'next/link'
import { Lock, MessageSquare, ShieldCheck, UserCheck } from 'lucide-react'
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, EmptyState } from '@/components/ui'
import { listActiveCategories } from '@/server/services/categories'

export const dynamic = 'force-dynamic'

export default async function HomePage() {
  const categories = await listActiveCategories()

  return (
    <div className="mx-auto max-w-6xl space-y-10 px-4 py-10 sm:px-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-10">
        <div className="max-w-3xl space-y-4">
          <Badge variant="info">Identity-Verified Marketplace</Badge>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            Buy and sell with verified people and reviewed listings.
          </h1>
          <p className="text-base leading-relaxed text-slate-600">
            SecureMarket gates trust at two checkpoints: identity verification before account
            actions, and ownership-backed listing review before any item appears on the public
            storefront. Deals start through direct in-platform messaging with no online payments.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Link
              href="/auth/register"
              className="inline-flex h-10 items-center rounded-lg bg-[#0f4c81] px-4 text-sm font-medium text-white hover:bg-[#0c3d68]"
            >
              Create Account
            </Link>
            <Link
              href="/auth/login"
              className="inline-flex h-10 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-900 hover:bg-slate-50"
            >
              Sign in
            </Link>
          </div>
        </div>
      </section>

      <section aria-labelledby="trust-model-heading" className="space-y-4">
        <h2 id="trust-model-heading" className="text-xl font-semibold text-slate-900">
          How SecureMarket Protects Users
        </h2>
        <div className="grid gap-4 md:grid-cols-3">
          <Card>
            <CardHeader>
              <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                <UserCheck className="h-5 w-5" aria-hidden="true" />
              </div>
              <CardTitle>Gate 1: Identity Verification</CardTitle>
              <CardDescription>
                CNIC front/back, selfie capture, email and phone OTP, plus device-local WebAuthn
                user verification reviewed by an admin.
              </CardDescription>
            </CardHeader>
          </Card>

          <Card>
            <CardHeader>
              <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-lg bg-sky-50 text-[#0f4c81]">
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              </div>
              <CardTitle>Gate 2: Ownership Review</CardTitle>
              <CardDescription>
                Every listing requires ownership evidence before approval. Material edits to live
                listings go through a separate revision review.
              </CardDescription>
            </CardHeader>
          </Card>

          <Card>
            <CardHeader>
              <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-800">
                <Lock className="h-5 w-5" aria-hidden="true" />
              </div>
              <CardTitle>Default-Deny Architecture</CardTitle>
              <CardDescription>
                Private documents stay outside public directories, passwords use Argon2id, and every
                operation authorizes explicitly in the service layer.
              </CardDescription>
            </CardHeader>
          </Card>
        </div>
      </section>

      <section aria-labelledby="categories-heading" className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 id="categories-heading" className="text-xl font-semibold text-slate-900">
              Marketplace Categories
            </h2>
            <p className="text-sm text-slate-600">
              Active categories stored in SQLite and served through the service layer.
            </p>
          </div>
        </div>

        {categories.length === 0 ? (
          <EmptyState
            icon={<MessageSquare className="h-5 w-5" aria-hidden="true" />}
            title="No categories seeded yet"
            description="Run the database migrations and seed script to populate starter marketplace categories."
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {categories.map((category) => (
              <Card key={category.id}>
                <CardContent className="flex items-center justify-between py-4">
                  <div>
                    <p className="font-medium text-slate-900">{category.name}</p>
                    <p className="text-xs text-slate-500">/{category.slug}</p>
                  </div>
                  <Badge variant="success">Active</Badge>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

'use client'

import { useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowRight, CheckCircle2, ShieldCheck } from 'lucide-react'
import { PasswordInput } from '@/components/auth/PasswordInput'
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  FieldError,
  Input,
  Label,
  useToast,
} from '@/components/ui'
import { postJson } from '@/lib/api-client'
import { loginSchema } from '@/lib/validation/auth'

export default function LoginPage() {
  const router = useRouter()
  const { notify } = useToast()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({})

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setFormError(null)
    setFieldErrors({})

    const parsed = loginSchema.safeParse({ email, password })
    if (!parsed.success) {
      const nextErrors: Record<string, string[]> = {}
      for (const issue of parsed.error.issues) {
        const key = issue.path.join('.') || '_form'
        nextErrors[key] ??= []
        nextErrors[key].push(issue.message)
      }
      setFieldErrors(nextErrors)
      return
    }

    setSubmitting(true)
    const res = await postJson<{ redirectTo: string }>('/api/auth/login', parsed.data)
    setSubmitting(false)

    if (!res.ok) {
      setFormError(res.message ?? 'Invalid email or password.')
      return
    }

    notify({ title: 'Signed in', variant: 'success' })
    router.push(res.data?.redirectTo ?? '/auth/status')
    router.refresh()
  }

  return (
    <div className="mx-auto grid max-w-5xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[1fr_420px] lg:items-center lg:py-20">
      <div className="hidden lg:block">
        <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-700">
          <ShieldCheck className="h-4 w-4" aria-hidden="true" /> A more trustworthy way to resell
        </div>
        <h1 className="max-w-xl text-5xl font-black tracking-[-0.04em] text-slate-950">
          Welcome back to a marketplace with standards.
        </h1>
        <p className="mt-5 max-w-lg text-base leading-7 text-slate-600">
          Sign in to manage your listings, continue verification, or respond to conversations with
          verified members.
        </p>
        <div className="mt-8 space-y-3 text-sm font-medium text-slate-700">
          {[
            'Identity-checked member accounts',
            'Ownership evidence on every approved listing',
            'Private buyer–seller conversations',
          ].map((item) => (
            <p key={item} className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
              {item}
            </p>
          ))}
        </div>
      </div>
      <Card className="overflow-hidden border-slate-200/80 shadow-xl shadow-slate-900/5">
        <CardHeader>
          <CardTitle className="text-xl">Sign in</CardTitle>
          <CardDescription>Access your SLX workspace.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {formError ? (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
              >
                {formError}
              </div>
            ) : null}

            <div>
              <Label htmlFor="email" required>
                Email address
              </Label>
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                className="mt-1"
                value={email}
                hasError={Boolean(fieldErrors.email)}
                onChange={(e) => setEmail(e.target.value)}
              />
              <FieldError message={fieldErrors.email?.[0]} />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <Label htmlFor="password" required>
                  Password
                </Label>
                <Link
                  href="/auth/forgot-password"
                  className="text-xs font-medium text-[#0f4c81] hover:underline"
                >
                  Forgot password?
                </Link>
              </div>
              <PasswordInput
                id="password"
                name="password"
                autoComplete="current-password"
                className="mt-1"
                value={password}
                hasError={Boolean(fieldErrors.password)}
                onChange={(e) => setPassword(e.target.value)}
              />
              <FieldError message={fieldErrors.password?.[0]} />
            </div>

            <Button type="submit" className="w-full" loading={submitting}>
              Sign in
            </Button>

            <p className="text-center text-sm text-slate-600">
              Need an account?{' '}
              <Link
                href="/auth/register"
                className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline"
              >
                Register
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </p>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}

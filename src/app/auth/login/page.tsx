'use client'

import { useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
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
    <div className="mx-auto max-w-md px-4 py-12 sm:px-6">
      <Card>
        <CardHeader>
          <CardTitle>Sign in to SecureMarket</CardTitle>
          <CardDescription>Enter your email and password to continue.</CardDescription>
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
              <Link href="/auth/register" className="font-medium text-[#0f4c81] hover:underline">
                Register
              </Link>
            </p>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}

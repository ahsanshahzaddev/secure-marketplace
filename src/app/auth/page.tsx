import { redirect } from 'next/navigation'
import { getCurrentUserSelf, getPostLoginRedirect } from '@/server/services'

export const dynamic = 'force-dynamic'

export default async function AuthIndexPage() {
  const user = await getCurrentUserSelf()
  if (user) {
    redirect(getPostLoginRedirect(user))
  }
  redirect('/auth/login')
}

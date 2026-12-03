import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'

import { capAuthCookie } from '@/lib/supabase/cookie-policy'

/**
 * If using Fluid compute: Don't put this client in a global variable. Always create a new client within each
 * function when using it.
 */
export async function createClient() {
  const cookieStore = await cookies()

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookieOptions: {
        // All environments are HTTPS (localhost:3001, dev preview, prod) —
        // never send the session token over plain HTTP.
        secure: true,
      },
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              // PKCE verifiers live only as long as an email login link.
              cookieStore.set(name, value, capAuthCookie(name, options))
            )
          } catch {
            // The `setAll` method was called from a Server Component.
            // This can be ignored if you have middleware refreshing
            // user sessions.
          }
        },
      },
    }
  )
}

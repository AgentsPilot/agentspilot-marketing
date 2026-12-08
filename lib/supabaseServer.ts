// lib/supabaseServer.ts
// Service role client for server-side operations.
// NOTE: Do NOT add next/headers imports here - this file is imported by client components via repositories.
// For authenticated server client with cookies, use supabaseServerAuth.ts instead.

import { createClient } from '@supabase/supabase-js'

/**
 * True only when both the Supabase URL and the service-role key are set.
 *
 * A deployment may deliberately hold no service-role key (the production
 * marketing project never does). Routes that need the key check this first and
 * answer 503 instead of building a client, because supabase-js throws
 * "supabaseKey is required." for an empty key.
 */
export function isServiceRoleConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
  )
}

// Service role client - bypasses RLS, use for admin operations.
// Build it per request, never at module load: `next build` loads every route
// module while collecting page data, so an eager client fails the build when
// the key is absent.
export function createServerSupabaseClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY! // use a key that allows secure server-side writes
  )
}

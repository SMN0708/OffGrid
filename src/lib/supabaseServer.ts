import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

export function isServerSupabaseConfigured(): boolean {
  const url = process.env.SUPABASE_URL?.trim();
  const anonKey = process.env.SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey) return false;
  if (
    url.includes("your_") ||
    url.includes("placeholder") ||
    anonKey.includes("your_") ||
    anonKey.includes("placeholder")
  ) {
    return false;
  }
  return url.startsWith("http");
}

/**
 * Creates a strictly server-side Supabase client backed by HTTP-only cookies.
 * Uses server-only `SUPABASE_URL` and `SUPABASE_ANON_KEY` — never exposed to browser JS.
 */
export async function createSupabaseServerClient(): Promise<SupabaseClient | null> {
  if (!isServerSupabaseConfigured()) return null;

  const cookieStore = await cookies();
  return createServerClient(
    process.env.SUPABASE_URL!.trim(),
    process.env.SUPABASE_ANON_KEY!.trim(),
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => {
              cookieStore.set(name, value, {
                ...options,
                httpOnly: true,
                sameSite: options?.sameSite ?? "lax",
                secure:
                  options?.secure ?? process.env.NODE_ENV === "production",
                path: options?.path ?? "/",
              });
            });
          } catch {
            // Ignored when called from a read-only Server Component render context
          }
        },
      },
    }
  );
}

import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

function isEdgeSupabaseConfigured(): boolean {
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

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });

  if (!isEdgeSupabaseConfigured()) {
    return response;
  }

  const supabase = createServerClient(
    process.env.SUPABASE_URL!.trim(),
    process.env.SUPABASE_ANON_KEY!.trim(),
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => {
            request.cookies.set(name, value);
          });
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => {
            response.cookies.set(name, value, {
              ...options,
              httpOnly: true,
              sameSite: options?.sameSite ?? "lax",
              secure: options?.secure ?? process.env.NODE_ENV === "production",
              path: options?.path ?? "/",
            });
          });
        },
      },
    }
  );

  // Refresh the HTTP-only auth session cookie when needed
  await supabase.auth.getUser();

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};

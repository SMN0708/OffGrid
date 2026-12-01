"use server";

import { revalidatePath } from "next/cache";
import {
  createSupabaseServerClient,
  isServerSupabaseConfigured,
} from "@/lib/supabaseServer";
import {
  toAuthUserSummary,
  type AuthUserSummary,
} from "@/lib/incidentRunTypes";

export async function getCurrentUserAction(): Promise<{
  user: AuthUserSummary | null;
  configured: boolean;
}> {
  const configured = isServerSupabaseConfigured();
  if (!configured) {
    return { user: null, configured: false };
  }

  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return { user: null, configured: false };
    const {
      data: { user },
    } = await supabase.auth.getUser();
    return { user: toAuthUserSummary(user), configured: true };
  } catch (err) {
    console.error("[auth] getCurrentUserAction failed:", err);
    return { user: null, configured };
  }
}

export async function signInAction(input: {
  email: string;
  password: string;
}): Promise<{ user: AuthUserSummary | null; error?: string }> {
  const email = (input.email || "").trim();
  const password = input.password || "";
  if (!email || !password) {
    return { user: null, error: "Enter both email and password." };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return {
      user: null,
      error: "Authentication service is not configured on the server.",
    };
  }

  try {
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (error) {
      return { user: null, error: error.message };
    }
    revalidatePath("/", "layout");
    return { user: toAuthUserSummary(data.user) };
  } catch (err) {
    console.error("[auth] signInAction exception:", err);
    return {
      user: null,
      error: err instanceof Error ? err.message : "Sign in failed.",
    };
  }
}

export async function signUpAction(input: {
  email: string;
  password: string;
  displayName?: string;
}): Promise<{
  user: AuthUserSummary | null;
  needsConfirmation?: boolean;
  error?: string;
}> {
  const email = (input.email || "").trim();
  const password = input.password || "";
  const displayName = (input.displayName || "").trim();
  if (!email || !password) {
    return { user: null, error: "Enter both email and password." };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return {
      user: null,
      error: "Authentication service is not configured on the server.",
    };
  }

  try {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: displayName
        ? { data: { full_name: displayName } }
        : undefined,
    });
    if (error) {
      return { user: null, error: error.message };
    }
    revalidatePath("/", "layout");
    return {
      user: data.session ? toAuthUserSummary(data.user) : null,
      needsConfirmation: !data.session,
    };
  } catch (err) {
    console.error("[auth] signUpAction exception:", err);
    return {
      user: null,
      error: err instanceof Error ? err.message : "Account creation failed.",
    };
  }
}

export async function signOutAction(): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: true };

  try {
    const { error } = await supabase.auth.signOut();
    if (error) {
      return { ok: false, error: error.message };
    }
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (err) {
    console.error("[auth] signOutAction exception:", err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Sign out failed.",
    };
  }
}

"use client";

import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Mail,
  Sparkles,
  User as UserIcon,
  UserPlus,
  X,
} from "lucide-react";
import type { User } from "@supabase/supabase-js";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess?: (user: User) => void;
}

export function AuthModal({ open, onClose, onSuccess }: AuthModalProps) {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const configured = isSupabaseConfigured();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase) {
      setErrorMsg(
        "Supabase is not configured. Check NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local."
      );
      return;
    }
    if (!email.trim() || !password.trim()) {
      setErrorMsg("Enter both email and password.");
      return;
    }

    setBusy(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: displayName.trim()
            ? { data: { full_name: displayName.trim() } }
            : undefined,
        });
        if (error) {
          setErrorMsg(error.message);
          return;
        }
        if (data.user && data.session) {
          setSuccessMsg("Account created & signed in!");
          onSuccess?.(data.user);
          setTimeout(() => onClose(), 650);
        } else {
          setSuccessMsg(
            "Account created! Check your inbox if email confirmation is enabled, or sign in."
          );
        }
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) {
          setErrorMsg(error.message);
          return;
        }
        if (data.user) {
          setSuccessMsg("Signed in! Your lab reports will save automatically.");
          onSuccess?.(data.user);
          setTimeout(() => onClose(), 550);
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Sign in to OffGrid"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-3xl border border-white/15 bg-[#18181B] text-zinc-100 shadow-2xl overflow-hidden"
      >
        {/* Top dark header */}
        <div className="flex items-center justify-between px-6 pt-5 pb-4 border-b border-white/10">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
              <Sparkles className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-extrabold tracking-tight text-white">
                {mode === "signin" ? "Sign in to OffGrid" : "Create your SRE account"}
              </h2>
              <p className="text-[11px] text-zinc-400">
                Save every lab report &amp; track your calibration score
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="rounded-full p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Segmented mode switcher */}
        <div className="px-6 pt-4">
          <div className="grid grid-cols-2 gap-1 rounded-full bg-white/5 p-1 border border-white/10">
            <button
              type="button"
              onClick={() => {
                setMode("signin");
                setErrorMsg(null);
                setSuccessMsg(null);
              }}
              className={`rounded-full py-1.5 text-xs font-bold transition ${
                mode === "signin"
                  ? "bg-white text-[#18181B] shadow-sm"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("signup");
                setErrorMsg(null);
                setSuccessMsg(null);
              }}
              className={`rounded-full py-1.5 text-xs font-bold transition ${
                mode === "signup"
                  ? "bg-white text-[#18181B] shadow-sm"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              Create Account
            </button>
          </div>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {!configured && (
            <div className="rounded-2xl border border-amber-400/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
              Add <code>NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
              <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> in <code>.env.local</code>.
            </div>
          )}

          {mode === "signup" && (
            <div>
              <label
                htmlFor="auth-handle"
                className="block text-xs font-semibold text-zinc-300 mb-1.5"
              >
                Display Name (optional)
              </label>
              <div className="relative">
                <UserIcon className="h-4 w-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="auth-handle"
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. Navneeth S"
                  className="w-full rounded-xl border border-white/15 bg-[#101014] pl-10 pr-4 py-2.5 text-xs text-white placeholder:text-zinc-500 focus:border-emerald-400 focus:outline-none"
                />
              </div>
            </div>
          )}

          <div>
            <label
              htmlFor="auth-email"
              className="block text-xs font-semibold text-zinc-300 mb-1.5"
            >
              Email
            </label>
            <div className="relative">
              <Mail className="h-4 w-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="auth-email"
                type="email"
                required
                autoFocus
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@domain.com"
                className="w-full rounded-xl border border-white/15 bg-[#101014] pl-10 pr-4 py-2.5 text-xs text-white placeholder:text-zinc-500 focus:border-emerald-400 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="auth-password"
              className="block text-xs font-semibold text-zinc-300 mb-1.5"
            >
              Password
            </label>
            <div className="relative">
              <Lock className="h-4 w-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="auth-password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                className="w-full rounded-xl border border-white/15 bg-[#101014] pl-10 pr-4 py-2.5 text-xs text-white placeholder:text-zinc-500 focus:border-emerald-400 focus:outline-none"
              />
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-rose-500/35 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}

          {successMsg && (
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-3 py-2 text-xs text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>{successMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={busy || !email.trim() || !password.trim()}
            className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-emerald-500 px-5 py-2.5 text-xs font-extrabold text-black hover:bg-emerald-400 disabled:opacity-40 transition"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : mode === "signin" ? (
              <LogIn className="h-4 w-4" />
            ) : (
              <UserPlus className="h-4 w-4" />
            )}
            <span>
              {busy
                ? mode === "signin"
                  ? "Signing in..."
                  : "Creating account..."
                : mode === "signin"
                ? "Sign In"
                : "Create Account"}
            </span>
          </button>
        </form>
      </div>
    </div>
  );
}

interface AuthButtonProps {
  user?: User | null;
  onOpenModal?: () => void;
  onAuthChange?: (user: User | null) => void;
}

export default function AuthButton({
  user: controlledUser,
  onOpenModal,
  onAuthChange,
}: AuthButtonProps) {
  const [internalUser, setInternalUser] = useState<User | null>(null);
  const [internalModalOpen, setInternalModalOpen] = useState(false);

  const isControlled = controlledUser !== undefined;
  const activeUser = isControlled ? controlledUser : internalUser;

  useEffect(() => {
    if (isControlled) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    let mounted = true;
    void supabase.auth.getUser().then(({ data }) => {
      if (!mounted) return;
      const u = data.user ?? null;
      setInternalUser(u);
      onAuthChange?.(u);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      const nextUser = session?.user ?? null;
      setInternalUser(nextUser);
      onAuthChange?.(nextUser);
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [isControlled, onAuthChange]);

  const handleSignOut = async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    await supabase.auth.signOut();
    if (!isControlled) setInternalUser(null);
    onAuthChange?.(null);
  };

  if (activeUser) {
    const label =
      (typeof activeUser.user_metadata?.full_name === "string" &&
        activeUser.user_metadata.full_name.trim()) ||
      activeUser.email?.split("@")[0] ||
      "Signed in";

    return (
      <div className="inline-flex items-center gap-2">
        <span
          title={`Signed in as ${activeUser.email ?? label}`}
          className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-2 text-xs font-bold text-[#1F6E58] shadow-sm border border-[#1F6E58]/20"
        >
          <span className="h-2 w-2 rounded-full bg-[#1F6E58]" />
          <span className="max-w-[130px] truncate">{label}</span>
        </span>
        <button
          type="button"
          onClick={() => void handleSignOut()}
          className="inline-flex items-center gap-1 rounded-full bg-white/80 px-3 py-2 text-xs font-semibold text-[#24112B]/75 shadow-sm hover:bg-white hover:text-[#24112B] transition"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Sign Out</span>
        </button>
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          if (onOpenModal) {
            onOpenModal();
          } else {
            setInternalModalOpen(true);
          }
        }}
        className="inline-flex items-center gap-1.5 rounded-full bg-[#24112B] px-4 py-2 text-xs sm:text-sm font-bold text-white shadow-sm hover:bg-[#3a1c45] transition"
      >
        <LogIn className="h-3.5 w-3.5" />
        <span>Sign In / Save Progress</span>
      </button>

      {!onOpenModal && (
        <AuthModal
          open={internalModalOpen}
          onClose={() => setInternalModalOpen(false)}
          onSuccess={(u) => {
            setInternalUser(u);
            onAuthChange?.(u);
          }}
        />
      )}
    </>
  );
}

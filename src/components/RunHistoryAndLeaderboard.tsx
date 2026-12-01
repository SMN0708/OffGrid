"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Clock,
  ExternalLink,
  History,
  Loader2,
  LogIn,
  LogOut,
  RefreshCw,
  Trophy,
  User as UserIcon,
} from "lucide-react";
import type { User } from "@supabase/supabase-js";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import {
  claimGuestIncidentRun,
  fetchGlobalLeaderboard,
  fetchMyLabReports,
  type IncidentRunRow,
} from "@/lib/incidentRuns";

interface RunHistoryAndLeaderboardProps {
  currentReportId?: string;
  onRunClaimed?: (claimedHandle: string) => void;
}

export default function RunHistoryAndLeaderboard({
  currentReportId,
  onRunClaimed,
}: RunHistoryAndLeaderboardProps) {
  const [activeTab, setActiveTab] = useState<"leaderboard" | "my-reports">(
    "leaderboard"
  );
  const [user, setUser] = useState<User | null>(null);
  const [leaderboard, setLeaderboard] = useState<IncidentRunRow[]>([]);
  const [myReports, setMyReports] = useState<IncidentRunRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [claimedToast, setClaimedToast] = useState<string | null>(null);

  // Compact auth state for testing / signing in to view My Lab Reports
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const configured = isSupabaseConfigured();

  const loadData = async (activeUser: User | null) => {
    setLoading(true);
    setErrorMsg(null);

    // Bonus fallback: if signed in while viewing an unclaimed guest report, bind it to this account
    if (activeUser && currentReportId) {
      const claimRes = await claimGuestIncidentRun(currentReportId);
      if (claimRes.claimed) {
        setClaimedToast(
          `Guest run claimed and saved to ${activeUser.email ?? "your account"}!`
        );
        if (claimRes.handle) {
          onRunClaimed?.(claimRes.handle);
        }
      }
    }

    const [lbRes, myRes] = await Promise.all([
      fetchGlobalLeaderboard(5),
      activeUser ? fetchMyLabReports(activeUser.id, 25) : Promise.resolve({ rows: [] }),
    ]);
    setLeaderboard(lbRes.rows);
    setMyReports(myRes.rows);
    if (lbRes.error) setErrorMsg(lbRes.error);
    setLoading(false);
  };

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setLoading(false);
      return;
    }

    let mounted = true;
    void supabase.auth.getUser().then(({ data }) => {
      if (!mounted) return;
      const u = data.user ?? null;
      setUser(u);
      void loadData(u);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      const nextUser = session?.user ?? null;
      setUser(nextUser);
      void loadData(nextUser);
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const handleAuthSubmit = async (mode: "signin" | "signup") => {
    const supabase = getSupabaseClient();
    if (!supabase || !authEmail.trim() || !authPassword.trim()) return;
    setAuthBusy(true);
    setAuthNotice(null);
    try {
      const res =
        mode === "signup"
          ? await supabase.auth.signUp({
              email: authEmail.trim(),
              password: authPassword,
            })
          : await supabase.auth.signInWithPassword({
              email: authEmail.trim(),
              password: authPassword,
            });
      if (res.error) {
        setAuthNotice(res.error.message);
      } else {
        setAuthNotice(
          mode === "signup"
            ? "Account created! Check your email if confirmation is enabled."
            : "Signed in! Loading your lab reports..."
        );
        setAuthPassword("");
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    await supabase.auth.signOut();
    setMyReports([]);
    setAuthNotice(null);
  };

  const rows = activeTab === "leaderboard" ? leaderboard : myReports;

  return (
    <section className="print:hidden rounded-3xl bg-white shadow-[0_6px_24px_-12px_rgba(36,17,43,0.18)] p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#24112B]/10 pb-4">
        <div className="flex items-center gap-2 flex-wrap">
          <div
            role="tablist"
            aria-label="Report history and leaderboard"
            className="inline-flex rounded-full bg-[#F3EEFF] p-1 border border-[#24112B]/10"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "leaderboard"}
              onClick={() => setActiveTab("leaderboard")}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                activeTab === "leaderboard"
                  ? "bg-[#24112B] text-white shadow-sm"
                  : "text-[#24112B]/70 hover:text-[#24112B]"
              }`}
            >
              <Trophy className="h-3.5 w-3.5" />
              <span>Top 5 Global Leaderboard</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "my-reports"}
              onClick={() => setActiveTab("my-reports")}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                activeTab === "my-reports"
                  ? "bg-[#24112B] text-white shadow-sm"
                  : "text-[#24112B]/70 hover:text-[#24112B]"
              }`}
            >
              <History className="h-3.5 w-3.5" />
              <span>My Lab Reports</span>
              {user && (
                <span
                  className={`rounded-full px-1.5 py-0.2 font-mono text-[10px] ${
                    activeTab === "my-reports"
                      ? "bg-white/20 text-white"
                      : "bg-[#24112B]/10 text-[#24112B]"
                  }`}
                >
                  {myReports.length}
                </span>
              )}
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs">
          {user ? (
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#1F6E58]/10 px-3 py-1 font-mono text-[11px] font-semibold text-[#1F6E58]">
                <UserIcon className="h-3 w-3" />
                {user.email}
              </span>
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1 rounded-full bg-[#F3EEFF] px-2.5 py-1 text-[11px] font-semibold text-[#24112B]/75 hover:bg-[#E8DFFF] transition"
              >
                <LogOut className="h-3 w-3" />
                <span>Sign out</span>
              </button>
            </div>
          ) : (
            <span className="font-mono text-[11px] text-[#24112B]/55">
              {configured ? "Not signed in (runs save as Anonymous SRE)" : "Supabase env vars not configured"}
            </span>
          )}
          {configured && (
            <button
              type="button"
              onClick={() => void loadData(user)}
              disabled={loading}
              className="inline-flex items-center gap-1 rounded-full border border-[#24112B]/15 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#24112B]/75 hover:text-[#24112B] transition disabled:opacity-50"
            >
              {loading ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <RefreshCw className="h-3 w-3" />
              )}
              <span>Refresh</span>
            </button>
          )}
        </div>
      </div>

      {claimedToast && (
        <div className="rounded-2xl border border-[#1F6E58]/25 bg-[#1F6E58]/10 px-4 py-2.5 text-xs font-semibold text-[#1F6E58]">
          ✓ {claimedToast}
        </div>
      )}

      {!configured ? (
        <div className="rounded-2xl border border-amber-300/60 bg-amber-50 p-4 text-xs text-amber-900">
          Add <code>NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
          <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> to <code>.env.local</code> to
          enable persistent <code>incident_runs</code> reports, personal history, and
          the global leaderboard.
        </div>
      ) : activeTab === "my-reports" && !user ? (
        <div className="rounded-2xl border border-[#24112B]/10 bg-[#F6F5F9] p-5 space-y-3">
          <div>
            <h3 className="text-sm font-extrabold text-[#24112B]">
              Sign in to view your personal lab reports
            </h3>
            <p className="text-xs text-[#24112B]/65 mt-0.5">
              Runs completed while signed in are bound to your Supabase Auth user ID and listed here in reverse chronological order.
            </p>
          </div>
          <div className="grid sm:grid-cols-3 gap-2">
            <input
              type="email"
              value={authEmail}
              onChange={(e) => setAuthEmail(e.target.value)}
              placeholder="Email address"
              className="rounded-full border border-[#24112B]/15 bg-white px-4 py-2 text-xs focus:border-[#24112B] focus:outline-none"
            />
            <input
              type="password"
              value={authPassword}
              onChange={(e) => setAuthPassword(e.target.value)}
              placeholder="Password"
              className="rounded-full border border-[#24112B]/15 bg-white px-4 py-2 text-xs focus:border-[#24112B] focus:outline-none"
            />
            <div className="flex gap-2">
              <button
                type="button"
                disabled={authBusy || !authEmail || !authPassword}
                onClick={() => void handleAuthSubmit("signin")}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full bg-[#24112B] px-4 py-2 text-xs font-bold text-white hover:bg-[#3a1c45] disabled:opacity-40 transition"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Sign in</span>
              </button>
              <button
                type="button"
                disabled={authBusy || !authEmail || !authPassword}
                onClick={() => void handleAuthSubmit("signup")}
                className="rounded-full bg-[#F3EEFF] border border-[#24112B]/15 px-3.5 py-2 text-xs font-bold text-[#24112B] hover:bg-[#E8DFFF] disabled:opacity-40 transition"
              >
                Sign up
              </button>
            </div>
          </div>
          {authNotice && (
            <p className="text-xs font-medium text-[#1E6DB3]">{authNotice}</p>
          )}
        </div>
      ) : loading ? (
        <div className="py-8 flex items-center justify-center gap-2 text-xs text-[#24112B]/60">
          <Loader2 className="h-4 w-4 animate-spin text-[#1E6DB3]" />
          <span>Querying Supabase incident_runs...</span>
        </div>
      ) : errorMsg && rows.length === 0 ? (
        <div className="rounded-2xl border border-[#FF5A36]/25 bg-[#FF5A36]/8 p-4 text-xs text-[#C2381B]">
          Could not query <code>incident_runs</code>: {errorMsg}
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-2xl border border-[#24112B]/10 bg-[#F6F5F9] p-6 text-center text-xs text-[#24112B]/60">
          {activeTab === "my-reports"
            ? "No saved lab reports for your account yet. Complete an incident to save your first permanent report!"
            : "No runs on the global leaderboard yet. Complete an incident to claim #1!"}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[#24112B]/10">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F6F5F9] border-b border-[#24112B]/10 font-mono text-[10px] uppercase text-[#24112B]/65">
                <th className="py-2.5 px-3">
                  {activeTab === "leaderboard" ? "Rank" : "Date"}
                </th>
                <th className="py-2.5 px-3">Responder</th>
                <th className="py-2.5 px-3">Scenario</th>
                <th className="py-2.5 px-3 text-right">Score</th>
                <th className="py-2.5 px-3 text-right">Final p95</th>
                <th className="py-2.5 px-3 text-right">Err %</th>
                <th className="py-2.5 px-3 text-right">Steps</th>
                <th className="py-2.5 px-3 text-right">Report</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#24112B]/8">
              {rows.map((row, idx) => {
                const isCurrent = currentReportId === row.id;
                return (
                  <tr
                    key={row.id}
                    className={`transition-colors ${
                      isCurrent
                        ? "bg-[#F3EEFF]/75"
                        : "hover:bg-[#F6F5F9]"
                    }`}
                  >
                    <td className="py-2.5 px-3 font-mono font-bold text-[#24112B]/75 whitespace-nowrap">
                      {activeTab === "leaderboard" ? (
                        <span
                          className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-extrabold ${
                            idx === 0
                              ? "bg-amber-400/25 text-amber-900"
                              : idx === 1
                              ? "bg-slate-200 text-slate-800"
                              : idx === 2
                              ? "bg-orange-200/70 text-orange-900"
                              : "text-[#24112B]/60"
                          }`}
                        >
                          #{idx + 1}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] font-normal">
                          <Clock className="h-3 w-3 text-[#24112B]/40" />
                          {(row.created_at || "").slice(0, 10)}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-bold text-[#24112B]">
                      {row.handle || "Anonymous SRE"}
                      {isCurrent && (
                        <span className="ml-1.5 rounded-full bg-[#24112B] px-2 py-0.2 font-mono text-[9px] text-white">
                          Viewing
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-[#24112B]/80">
                      <span className="font-mono text-[10px] font-bold text-[#1E6DB3] mr-1.5">
                        {row.scenario_id}
                      </span>
                      {row.scenario_title}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-extrabold text-[#1F6E58]">
                      {row.calibration_score}/100
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-[#24112B]/80">
                      {row.final_p95_ms}ms
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-[#24112B]/80">
                      {Number(row.final_error_pct).toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-[#24112B]/65">
                      {row.steps_taken}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <Link
                        href={`/report/${row.id}`}
                        className="inline-flex items-center gap-1 rounded-full bg-[#F3EEFF] px-2.5 py-1 font-mono text-[10px] font-bold text-[#24112B] hover:bg-[#24112B] hover:text-white transition"
                      >
                        <span>Open</span>
                        <ExternalLink className="h-2.5 w-2.5" />
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

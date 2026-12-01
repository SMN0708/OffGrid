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
import type { AuthUserSummary, IncidentRunRow } from "@/lib/incidentRunTypes";
import {
  signInAction,
  signOutAction,
  signUpAction,
} from "@/app/actions/auth";
import { getLeaderboardAndHistoryAction } from "@/app/actions/reports";

export interface InitialHistoryData {
  configured: boolean;
  user: AuthUserSummary | null;
  leaderboard: IncidentRunRow[];
  myReports: IncidentRunRow[];
  claimedHandle?: string;
  error?: string;
}

interface RunHistoryAndLeaderboardProps {
  currentReportId?: string;
  initialData?: InitialHistoryData;
  onRunClaimed?: (claimedHandle: string) => void;
}

export default function RunHistoryAndLeaderboard({
  currentReportId,
  initialData,
  onRunClaimed,
}: RunHistoryAndLeaderboardProps) {
  const [activeTab, setActiveTab] = useState<"leaderboard" | "my-reports">(
    "leaderboard"
  );
  const [configured, setConfigured] = useState<boolean>(
    initialData?.configured ?? true
  );
  const [user, setUser] = useState<AuthUserSummary | null>(
    initialData?.user ?? null
  );
  const [leaderboard, setLeaderboard] = useState<IncidentRunRow[]>(
    initialData?.leaderboard ?? []
  );
  const [myReports, setMyReports] = useState<IncidentRunRow[]>(
    initialData?.myReports ?? []
  );
  const [loading, setLoading] = useState(!initialData);
  const [errorMsg, setErrorMsg] = useState<string | null>(
    initialData?.error ?? null
  );
  const [claimedToast, setClaimedToast] = useState<string | null>(
    initialData?.claimedHandle
      ? `Guest run claimed and saved to ${initialData.user?.email ?? "your account"}!`
      : null
  );

  // Compact inline auth form inside My Lab Reports tab when logged out
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setErrorMsg(null);
    const res = await getLeaderboardAndHistoryAction(currentReportId);
    setConfigured(res.configured);
    setUser(res.user);
    setLeaderboard(res.leaderboard);
    setMyReports(res.myReports);
    if (res.claimedHandle) {
      setClaimedToast(
        `Guest run claimed and saved to ${res.user?.email ?? "your account"}!`
      );
      onRunClaimed?.(res.claimedHandle);
    }
    if (res.error) setErrorMsg(res.error);
    setLoading(false);
  };

  useEffect(() => {
    if (initialData) {
      if (initialData.claimedHandle) {
        onRunClaimed?.(initialData.claimedHandle);
      }
      return;
    }
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentReportId]);

  const handleAuthSubmit = async (mode: "signin" | "signup") => {
    if (!authEmail.trim() || !authPassword.trim()) return;
    setAuthBusy(true);
    setAuthNotice(null);
    try {
      const res =
        mode === "signup"
          ? await signUpAction({ email: authEmail.trim(), password: authPassword })
          : await signInAction({ email: authEmail.trim(), password: authPassword });
      if (res.error) {
        setAuthNotice(res.error);
      } else {
        setAuthNotice(
          mode === "signup" && !res.user
            ? "Account created! Check your inbox if confirmation is enabled."
            : "Signed in! Loading your lab reports..."
        );
        setAuthPassword("");
        await loadData();
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    await signOutAction();
    setUser(null);
    setMyReports([]);
    setAuthNotice(null);
    await loadData();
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
                {user.email ?? user.handle}
              </span>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex items-center gap-1 rounded-full bg-[#F3EEFF] px-2.5 py-1 text-[11px] font-semibold text-[#24112B]/75 hover:bg-[#E8DFFF] transition"
              >
                <LogOut className="h-3 w-3" />
                <span>Sign out</span>
              </button>
            </div>
          ) : (
            <span className="font-mono text-[11px] text-[#24112B]/55">
              {configured
                ? "Not signed in (runs save as Anonymous SRE)"
                : "Cloud persistence unavailable"}
            </span>
          )}
          {configured && (
            <button
              type="button"
              onClick={() => void loadData()}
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
        <div className="rounded-2xl border border-[#24112B]/10 bg-[#F6F5F9] p-4 text-xs text-[#24112B]/70">
          Cloud leaderboard and account history are currently unavailable on this server instance.
        </div>
      ) : activeTab === "my-reports" && !user ? (
        <div className="rounded-2xl border border-[#24112B]/10 bg-[#F6F5F9] p-5 space-y-3">
          <div>
            <h3 className="text-sm font-extrabold text-[#24112B]">
              Sign in to view your personal lab reports
            </h3>
            <p className="text-xs text-[#24112B]/65 mt-0.5">
              Signing in here will also claim this guest report and bind it to your account.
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
          <span>Loading incident reports...</span>
        </div>
      ) : errorMsg && rows.length === 0 ? (
        <div className="rounded-2xl border border-[#FF5A36]/25 bg-[#FF5A36]/8 p-4 text-xs text-[#C2381B]">
          Could not load reports: {errorMsg}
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
                      isCurrent ? "bg-[#F3EEFF]/75" : "hover:bg-[#F6F5F9]"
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

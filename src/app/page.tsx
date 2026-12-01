"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Compass, Flame, ShieldCheck, Sparkles, Trophy } from "lucide-react";
import type { User } from "@supabase/supabase-js";
import {
  getScenariosForMode,
  GUIDED_SCENARIOS,
  LANGUAGE_META,
  type LanguageCode,
  type SimulationMode,
} from "@/data/scenarios";
import { CASE_STUDIES } from "@/data/realWorld";
import { getSupabaseClient } from "@/lib/supabase";
import AuthButton, { AuthModal } from "@/components/AuthButton";

const MODES: {
  id: SimulationMode;
  title: string;
  tag: string;
  blurb: string;
  points: string[];
  cta: string;
  icon: typeof Compass;
}[] = [
  {
    id: "guided",
    title: "Guided",
    tag: "Beginner friendly",
    blurb: "A calm walkthrough with hints and one-click commands.",
    points: [
      "Hints explain what to check next",
      "Click a command or type it yourself",
      "No countdown, take your time",
    ],
    cta: "Start guided",
    icon: Compass,
  },
  {
    id: "crisis",
    title: "Live crisis",
    tag: "Under pressure",
    blurb: "A real on-call feel with a timer and money on the line.",
    points: [
      "Countdown for every stage",
      "No hints, only logs and your instincts",
      "Small score bonus for staying calm",
    ],
    cta: "Start crisis",
    icon: Flame,
  },
];

export default function LandingPage() {
  const router = useRouter();
  const [selectedMode, setSelectedMode] = useState<SimulationMode>("guided");
  const [selectedScenarioId, setSelectedScenarioId] = useState<string>(
    GUIDED_SCENARIOS[0].id
  );
  const [language, setLanguage] = useState<LanguageCode>("en");
  const [candidateName, setCandidateName] = useState<string>("");
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    let mounted = true;
    const syncUser = (u: User | null) => {
      if (!mounted) return;
      setAuthUser(u);
      if (u) {
        const defaultName =
          (typeof u.user_metadata?.full_name === "string" &&
            u.user_metadata.full_name.trim()) ||
          u.email?.split("@")[0] ||
          "";
        if (defaultName) {
          setCandidateName((prev) => (prev.trim() ? prev : defaultName));
        }
      }
    };

    void supabase.auth.getUser().then(({ data }) => syncUser(data.user ?? null));
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      syncUser(session?.user ?? null);
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const activeScenarios = getScenariosForMode(selectedMode);

  const handleModeChange = (nextMode: SimulationMode) => {
    setSelectedMode(nextMode);
    const nextList = getScenariosForMode(nextMode);
    if (!nextList.some((sc) => sc.id === selectedScenarioId)) {
      setSelectedScenarioId(nextList[0].id);
    }
  };

  const handleLaunch = (overrideMode?: SimulationMode) => {
    const modeToUse = overrideMode ?? selectedMode;
    const modeScenarios = getScenariosForMode(modeToUse);
    const scenarioToUse = modeScenarios.some(
      (sc) => sc.id === selectedScenarioId
    )
      ? selectedScenarioId
      : modeScenarios[0].id;
    const params = new URLSearchParams({
      scenario: scenarioToUse,
      mode: modeToUse,
      lang: language,
    });
    if (candidateName.trim()) {
      params.set("handle", candidateName.trim());
    }
    router.push(`/sim?${params.toString()}`);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F3EEFF] text-[#24112B]">
      <header className="mx-auto w-full max-w-6xl px-4 sm:px-6 h-20 flex items-center justify-between gap-3">
        <Link href="/" className="text-xl font-extrabold tracking-tight">
          offgrid
        </Link>
        <div className="flex items-center gap-2.5">
          <Link
            href="/replay"
            className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs sm:text-sm font-semibold shadow-sm hover:shadow transition"
          >
            <Trophy className="h-4 w-4" />
            <span className="hidden sm:inline">See a sample result</span>
            <span className="sm:hidden">Leaderboard</span>
          </Link>
          <AuthButton
            user={authUser}
            onOpenModal={() => setAuthModalOpen(true)}
            onAuthChange={(u) => setAuthUser(u)}
          />
        </div>
      </header>

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={(u) => setAuthUser(u)}
      />

      <main className="flex-1 mx-auto max-w-6xl w-full px-4 sm:px-6 pb-16 space-y-16">
        <section className="grid lg:grid-cols-[1.15fr_1fr] gap-10 items-center pt-6">
          <div className="relative">
            <h1 className="text-5xl sm:text-6xl font-extrabold tracking-tight leading-[1.05]">
              Practice real tech fixes before your first job
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-[#24112B]/70">
              Step into a made-up outage, read the logs, type real commands and
              choose how to fix it. A voice mentor explains each step in English,
              Hindi or Kannada.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <span className="rounded-full bg-[#FF5A36] px-5 py-2.5 text-sm font-bold text-white -rotate-2 shadow-sm">
                Payment Drops
              </span>
              <span className="rounded-full bg-[#3898EC] px-5 py-2.5 text-sm font-bold text-white rotate-1 shadow-sm">
                Login Outages
              </span>
              <span className="rounded-full bg-[#1F6E58] px-5 py-2.5 text-sm font-bold text-white -rotate-1 shadow-sm">
                Voice Mentor
              </span>
            </div>
          </div>

          <div className="rounded-3xl bg-white p-6 sm:p-7 shadow-[0_10px_40px_-12px_rgba(36,17,43,0.18)] space-y-6">
            <div>
              <h2 className="text-xl font-extrabold">Set up your practice</h2>
              <p className="text-sm text-[#24112B]/60 mt-1">
                Pick a scenario and language, then jump in.
              </p>
            </div>

            <div>
              <label
                htmlFor="candidate-handle"
                className="block text-sm font-semibold mb-2"
              >
                Your name
              </label>
              <input
                id="candidate-handle"
                type="text"
                value={candidateName}
                onChange={(e) => setCandidateName(e.target.value)}
                placeholder="Shown on your result page"
                className="w-full rounded-full border border-[#24112B]/15 bg-[#F3EEFF]/50 px-5 py-3 text-sm placeholder:text-[#24112B]/40 focus:border-[#24112B] focus:outline-none"
              />
            </div>

            <div>
              {!authUser ? (
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="mb-4 w-full text-left rounded-2xl border border-[#24112B]/12 bg-[#F3EEFF]/80 hover:bg-[#E8DFFF] px-3.5 py-2.5 flex items-center justify-between gap-3 transition group"
                >
                  <span className="flex items-center gap-2 text-xs font-medium text-[#24112B]/85">
                    <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#1E6DB3]" />
                    <span>
                      Sign in to automatically save lab reports &amp; track your calibration score
                    </span>
                  </span>
                  <span className="shrink-0 font-mono text-[11px] font-bold text-[#24112B] group-hover:translate-x-0.5 transition-transform">
                    Sign in →
                  </span>
                </button>
              ) : (
                <div className="mb-4 rounded-2xl border border-[#1F6E58]/20 bg-[#1F6E58]/8 px-3.5 py-2 flex items-center gap-2 text-xs text-[#1F6E58] font-medium">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">
                    Signed in as <strong>{authUser.email}</strong> — reports save automatically
                  </span>
                </div>
              )}

              <div
                role="tablist"
                aria-label="Practice mode"
                className="mb-4 grid grid-cols-2 gap-1 rounded-full bg-[#F3EEFF] p-1 border border-[#24112B]/10"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedMode === "guided"}
                  onClick={() => handleModeChange("guided")}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-2 text-xs font-bold transition ${
                    selectedMode === "guided"
                      ? "bg-[#24112B] text-white shadow-sm"
                      : "text-[#24112B]/70 hover:text-[#24112B]"
                  }`}
                >
                  <Compass className="h-3.5 w-3.5" />
                  Guided Practice
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedMode === "crisis"}
                  onClick={() => handleModeChange("crisis")}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-2 text-xs font-bold transition ${
                    selectedMode === "crisis"
                      ? "bg-[#FF5A36] text-white shadow-sm"
                      : "text-[#24112B]/70 hover:text-[#24112B]"
                  }`}
                >
                  <Flame className="h-3.5 w-3.5" />
                  Live Crisis
                </button>
              </div>

              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-semibold">Scenario</span>
                <span className="text-xs font-medium text-[#24112B]/55">
                  {selectedMode === "crisis"
                    ? "5 production crisis labs"
                    : "5 guided beginner labs"}
                </span>
              </div>
              <div className="space-y-2">
                {activeScenarios.map((sc) => {
                  const active = sc.id === selectedScenarioId;
                  const hard = sc.difficulty === "P0 Catastrophic";
                  return (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={() => setSelectedScenarioId(sc.id)}
                      className={`w-full text-left rounded-2xl border-2 px-4 py-3 transition ${
                        active
                          ? "border-[#24112B] bg-[#F3EEFF]"
                          : "border-transparent bg-[#F3EEFF]/50 hover:bg-[#F3EEFF]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold">{sc.title}</span>
                        <span
                          className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                            hard
                              ? "bg-[#FF5A36]/15 text-[#C2381B]"
                              : "bg-[#3898EC]/15 text-[#1E6DB3]"
                          }`}
                        >
                          {hard ? "Hard" : "Medium"}
                        </span>
                      </div>
                      <p className="text-xs text-[#24112B]/60 mt-1">
                        {sc.companyContext} · about {sc.estimatedMinutes} min
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <span className="block text-sm font-semibold mb-2">
                Mentor language
              </span>
              <div className="flex gap-2">
                {(Object.keys(LANGUAGE_META) as LanguageCode[]).map((code) => {
                  const active = language === code;
                  return (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setLanguage(code)}
                      className={`flex-1 rounded-full px-3 py-2 text-sm font-semibold transition ${
                        active
                          ? "bg-[#24112B] text-white"
                          : "bg-[#F3EEFF] text-[#24112B] hover:bg-[#E8DFFF]"
                      }`}
                    >
                      {LANGUAGE_META[code].nativeLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onClick={() => handleLaunch()}
              className={`w-full inline-flex items-center justify-center gap-2 rounded-full px-6 py-3.5 text-sm font-bold text-white transition ${
                selectedMode === "crisis"
                  ? "bg-[#FF5A36] hover:bg-[#e54b28]"
                  : "bg-[#24112B] hover:bg-[#3a1c45]"
              }`}
            >
              {selectedMode === "crisis"
                ? "Launch live crisis"
                : "Start guided practice"}
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </section>

        <section className="space-y-5">
          <div>
            <h2 className="text-2xl font-extrabold">How do you want to practise?</h2>
            <p className="text-sm text-[#24112B]/60 mt-1">
              Tap a card to choose, or start straight from it.
            </p>
          </div>
          <div className="grid md:grid-cols-2 gap-5">
            {MODES.map((m) => {
              const active = selectedMode === m.id;
              const Icon = m.icon;
              return (
                <div
                  key={m.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleModeChange(m.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      handleModeChange(m.id);
                    }
                  }}
                  className={`cursor-pointer rounded-3xl bg-white p-6 transition shadow-[0_6px_24px_-10px_rgba(36,17,43,0.15)] border-2 ${
                    active ? "border-[#24112B]" : "border-transparent"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`h-11 w-11 rounded-full flex items-center justify-center text-white ${
                        m.id === "guided" ? "bg-[#1F6E58]" : "bg-[#FF5A36]"
                      }`}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="text-lg font-extrabold">{m.title}</h3>
                      <span className="inline-block rounded-full bg-[#F3EEFF] px-2.5 py-0.5 text-xs font-semibold">
                        {m.tag}
                      </span>
                    </div>
                  </div>
                  <p className="mt-4 text-sm text-[#24112B]/70">{m.blurb}</p>
                  <ul className="mt-3 space-y-1.5 text-sm text-[#24112B]/80">
                    {m.points.map((pt) => (
                      <li key={pt}>• {pt}</li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleLaunch(m.id);
                    }}
                    className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-[#24112B] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#3a1c45] transition"
                  >
                    {m.cta}
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        <section className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <h2 className="text-2xl font-extrabold">Why this matters in real life</h2>
              <p className="text-sm text-[#24112B]/60 mt-1">
                Outages like these happen in payments, login systems and trading platforms.
              </p>
            </div>
            <Link
              href="/replay"
              className="inline-flex items-center gap-1.5 text-sm font-bold underline underline-offset-4"
            >
              See a sample result <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="grid md:grid-cols-3 gap-4">
            {CASE_STUDIES.map((cs) => (
              <div
                key={cs.id}
                className="rounded-3xl bg-white p-5 shadow-[0_6px_24px_-10px_rgba(36,17,43,0.15)]"
              >
                <span className="rounded-full bg-[#F3EEFF] px-3 py-1 text-xs font-bold">
                  {cs.field}
                </span>
                <h3 className="mt-3 text-base font-extrabold">{cs.title}</h3>
                <p className="mt-1 text-sm leading-6 text-[#24112B]/70">{cs.pattern}</p>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}

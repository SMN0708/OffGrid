"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  Loader2,
  Lock,
  Play,
  Square,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  LANGUAGE_META,
  SCENARIOS,
  applyDecision,
  createInitialSession,
  executeTerminalCommand,
  matchesSubStepCommand,
  type BranchChoice,
  type LanguageCode,
  type Severity,
  type SimulationMode,
  type SimulationSession,
  type SubStepBeginnerOption,
} from "@/data/scenarios";
import {
  encodeReplayPayload,
  saveReplayLocally,
  type EvaluationResult,
  type IncidentTimelineEvent,
  type PostmortemCoaching,
  type ReplayPayload,
} from "@/lib/replay";
import { saveIncidentRunAction } from "@/app/actions/reports";
import {
  classifyStateDeltaType,
  type TerminalExecuteResponse,
  type TrajectoryNode,
} from "@/lib/trajectory";
import TrajectoryNodeGraph from "@/components/TrajectoryNodeGraph";
import TerminalCodeBlockView from "@/components/TerminalCodeBlockView";
import { computeRunScore, type RunTelemetry } from "@/lib/scoring";
import { voiceController, type VoiceProviderState } from "@/lib/voiceClient";
import {
  computePredictedP95,
  createInitialPredictionState,
  evaluateAction,
  formatDynamicCliOutput,
  GENERAL_SHELL_CHOICE_ID,
  getPredictionChoices,
  isGeneralUtilityCommand,
  validateCliCommand,
  validateCommandTargetAndFlags,
  type PredictionChoice,
  type PredictionEngineState,
  type TopologyNodeKey,
} from "@/lib/predictionEngine";
import {
  getNodeSourceCommand,
  mapLogToTopologyNode,
  predictCommandBlastRadius,
} from "@/lib/blastRadius";
import ConfigPatchEditor, {
  type PatchSubmission,
} from "@/components/ConfigPatchEditor";
import TelemetryCurve from "@/components/TelemetryCurve";

type PendingAction =
  | { kind: "command"; rawInput: string; label: string; usedMcq?: boolean }
  | { kind: "patch"; submission: PatchSubmission }
  | { kind: "choice"; choiceId: string; rawInput: string; label: string; usedMcq: boolean };

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function shuffleItems<T>(items: T[], seedStr: string): T[] {
  if (items.length <= 1) return items;
  const copy = [...items];
  let s = hashSeed(seedStr) || 1;
  for (let i = copy.length - 1; i > 0; i--) {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    const rand = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    const j = Math.floor(rand * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export default function SimWorkspace() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const scenarioId = searchParams.get("scenario") || "pay-409";
  const initialMode: SimulationMode =
    searchParams.get("mode") === "crisis" ? "crisis" : "guided";
  const initialLang = (searchParams.get("lang") as LanguageCode) || "en";
  const validLang: LanguageCode = initialLang in LANGUAGE_META ? initialLang : "en";
  const candidateName = searchParams.get("handle") || "Guest SRE";

  const [session, setSession] = useState<SimulationSession>(() =>
    createInitialSession(scenarioId, initialMode, validLang, candidateName)
  );
  const [language, setLanguage] = useState<LanguageCode>(validLang);
  const [cliInput, setCliInput] = useState("");
  const [historyIdx, setHistoryIdx] = useState<number>(-1);
  const [logFilter, setLogFilter] = useState<Severity | "ALL">("ALL");
  const [logSearch, setLogSearch] = useState("");
  const [elapsedSec, setElapsedSec] = useState(0);
  const [stageRemainingSec, setStageRemainingSec] = useState<number>(() => {
    const sc = SCENARIOS[scenarioId] ?? SCENARIOS["pay-409"];
    return sc.nodes[sc.startNodeId].timeBudgetSec;
  });

  // Voice state
  const [voiceState, setVoiceState] = useState<VoiceProviderState>("idle");
  const [voiceProviderNote, setVoiceProviderNote] = useState<string>("Ready");
  const [voiceMuted, setVoiceMuted] = useState(false);

  // Evaluation state
  const [evaluating, setEvaluating] = useState(false);
  const [evalError, setEvalError] = useState<string | null>(null);
  const [showHint, setShowHint] = useState(false);

  const [selectedLogId, setSelectedLogId] = useState<string | null>(null);
  const [hoveredLogNode, setHoveredLogNode] = useState<TopologyNodeKey | null>(null);
  const [plainOn, setPlainOn] = useState(initialMode === "guided");
  const [conceptsOpen, setConceptsOpen] = useState(initialMode === "guided");
  const [labStarted, setLabStarted] = useState(initialMode !== "guided");
  const [showCommandHints, setShowCommandHints] = useState(false);
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const [resolutionMode, setResolutionMode] = useState<"engineer" | "mcq">("engineer");
  const [completedSubStepIds, setCompletedSubStepIds] = useState<string[]>([]);
  const [justUnlockedSubStepId, setJustUnlockedSubStepId] = useState<string | null>(null);

  // Real mistake & SLA telemetry for accurate grading
  const [wrongPredictionsCount, setWrongPredictionsCount] = useState(0);
  const [diagnosticWrongPredictions, setDiagnosticWrongPredictions] = useState(0);
  const [mitigationWrongPredictions, setMitigationWrongPredictions] = useState(0);
  const [destructiveActionsCount, setDestructiveActionsCount] = useState(0);
  const [invalidCommandsCount, setInvalidCommandsCount] = useState(0);
  const [usedHintsCount, setUsedHintsCount] = useState(0);
  const [mentalModelAttempts, setMentalModelAttempts] = useState(0);
  const [peakErrorRate, setPeakErrorRate] = useState<number>(() => {
    const sc = SCENARIOS[scenarioId] ?? SCENARIOS["pay-409"];
    return sc.nodes[sc.startNodeId].metrics.errorRate;
  });
  const [peakLatencyMs, setPeakLatencyMs] = useState<number>(() => {
    const sc = SCENARIOS[scenarioId] ?? SCENARIOS["pay-409"];
    return Math.round(sc.nodes[sc.startNodeId].metrics.p99LatencyMs * 0.82);
  });
  const [estimatedRevenueImpactUsd, setEstimatedRevenueImpactUsd] = useState<number>(0);
  const [timelineEvents, setTimelineEvents] = useState<IncidentTimelineEvent[]>([]);
  const [trajectoryHistory, setTrajectoryHistory] = useState<TrajectoryNode[]>([]);
  const [executingStep, setExecutingStep] = useState(false);
  const [sandboxSessionId, setSandboxSessionId] = useState<string>(
    () => `og-${Math.random().toString(36).slice(2, 10)}`
  );
  const [sandboxCwd, setSandboxCwd] = useState<string>("/workspace");
  const [submittedRootCause, setSubmittedRootCause] = useState<string>("");
  const [predState, setPredState] = useState<PredictionEngineState>(() => {
    const sc = SCENARIOS[scenarioId] ?? SCENARIOS["pay-409"];
    return createInitialPredictionState(sc, sc.nodes[sc.startNodeId]);
  });
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [selectedPrediction, setSelectedPrediction] =
    useState<PredictionChoice | null>(null);
  const [lastEvalSummary, setLastEvalSummary] = useState<string | null>(null);
  const [lastEvalPlainSummary, setLastEvalPlainSummary] = useState<string | null>(null);
  const [explainAnswer, setExplainAnswer] = useState("");
  const [explainChecking, setExplainChecking] = useState(false);
  const [explainResult, setExplainResult] = useState<{
    passed: boolean;
    feedback: string;
  } | null>(null);

  const terminalEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const autoSavedTerminalRef = useRef<boolean>(false);

  const scenario = SCENARIOS[session.scenarioId] ?? SCENARIOS["pay-409"];
  const currentNode = scenario.nodes[session.currentNodeId];
  const isTerminal = Boolean(currentNode.terminalNode);
  const totalSteps = scenario.totalSteps ?? 5;
  const stepConcepts = currentNode.concepts ?? scenario.concepts;
  const needsExplainBack = Boolean(
    !isTerminal && currentNode.explainBack && !explainResult?.passed
  );

  const shuffledChoices = useMemo(
    () =>
      shuffleItems(
        currentNode.choices,
        `${scenario.id}:${currentNode.id}:${currentNode.stageIndex}`
      ),
    [scenario.id, currentNode.id, currentNode.stageIndex, currentNode.choices]
  );

  const subSteps = currentNode.subSteps ?? [];
  const activeSubStepIndex = subSteps.findIndex(
    (st) => !completedSubStepIds.includes(st.id)
  );
  const activeSubStep =
    activeSubStepIndex >= 0 ? subSteps[activeSubStepIndex] : undefined;

  const activeBeginnerOptions = useMemo<SubStepBeginnerOption[]>(() => {
    if (
      activeSubStep &&
      !activeSubStep.isFinalAction &&
      activeSubStep.beginnerOptions.length > 0
    ) {
      return shuffleItems(
        activeSubStep.beginnerOptions,
        `${scenario.id}:${currentNode.id}:${activeSubStep.id}`
      );
    }
    return shuffledChoices.map((choice) => ({
      id: choice.id,
      label: choice.label,
      summary: choice.impactSummary,
      command: choice.commandEquivalent,
      choiceId: choice.id,
    }));
  }, [activeSubStep, scenario.id, currentNode.id, shuffledChoices]);

  const activePredictionSet = useMemo(() => {
    if (!pendingAction) return null;
    const rawCmd =
      pendingAction.kind === "patch"
        ? pendingAction.submission.code
        : pendingAction.rawInput;
    return getPredictionChoices(rawCmd, {
      scenarioId: scenario.id,
      errorRate: predState.errorRate,
      p95Latency: predState.p95Latency,
      bottleneckNode: predState.bottleneckNode,
      isConfigPatch: pendingAction.kind === "patch",
      isValidConfigPatch:
        pendingAction.kind === "patch" ? pendingAction.submission.passed : undefined,
      isInvalidConfigPatch:
        pendingAction.kind === "patch" ? !pendingAction.submission.passed : undefined,
    });
  }, [
    pendingAction,
    scenario.id,
    predState.errorRate,
    predState.p95Latency,
    predState.bottleneckNode,
  ]);

  // Auto-scroll terminal on new lines
  useEffect(() => {
    terminalEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [session.terminalLines]);

  // Continuously track highest error rate & p95 latency reached during the run
  useEffect(() => {
    setPeakErrorRate((prev) =>
      Math.max(prev, predState.errorRate, session.metrics.errorRate)
    );
    setPeakLatencyMs((prev) =>
      Math.max(prev, predState.p95Latency, Math.round(session.metrics.p99LatencyMs * 0.85))
    );
  }, [predState.errorRate, predState.p95Latency, session.metrics.errorRate, session.metrics.p99LatencyMs]);

  const latestRevenueRateRef = useRef(session.metrics.revenueAtRiskUsd);
  latestRevenueRateRef.current = session.metrics.revenueAtRiskUsd;

  // Reset stage countdown on node change
  useEffect(() => {
    setStageRemainingSec(currentNode.timeBudgetSec);
  }, [currentNode.id, currentNode.timeBudgetSec]);

  // Live incident clock + revenue burn accumulation + crisis metric bleed
  useEffect(() => {
    if (isTerminal || !labStarted) return;
    const timer = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
      setStageRemainingSec((prev) => (prev > 0 ? prev - 1 : 0));
      setEstimatedRevenueImpactUsd(
        (prev) => prev + latestRevenueRateRef.current / 60
      );

      // In Live Crisis mode, revenue at risk creeps up slightly every second
      if (session.mode === "crisis") {
        setSession((prev) => {
          if (prev.status !== "ACTIVE") return prev;
          return {
            ...prev,
            metrics: {
              ...prev.metrics,
              revenueAtRiskUsd: Math.min(
                99000,
                prev.metrics.revenueAtRiskUsd + 35
              ),
            },
          };
        });
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [isTerminal, session.mode, labStarted]);

  // Ref keeps latest locked-prediction executor accessible to global keyboard shortcuts
  const executeLockedRef = useRef<() => void>(() => {});

  // Global keyboard-first navigation
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      const isTyping =
        tag === "INPUT" || tag === "TEXTAREA" || Boolean(target?.isContentEditable);

      // Ctrl+K / Cmd+K always focuses terminal CLI input
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setShowShortcutsModal(false);
        inputRef.current?.focus();
        return;
      }

      // Escape always closes modal or cancels Prediction Gate and returns focus to terminal
      if (e.key === "Escape") {
        if (showShortcutsModal) {
          e.preventDefault();
          setShowShortcutsModal(false);
          return;
        }
        if (pendingAction) {
          e.preventDefault();
          setPendingAction(null);
          setSelectedPrediction(null);
          setTimeout(() => inputRef.current?.focus(), 0);
          return;
        }
        return;
      }

      // Ignore all other shortcuts while typing in an input or textarea
      if (isTyping) return;

      // '?' toggles Keyboard Shortcuts cheat-sheet modal
      if (e.key === "?" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setShowShortcutsModal((v) => !v);
        return;
      }

      if (showShortcutsModal) return;

      // '/' focuses terminal CLI input
      if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        inputRef.current?.focus();
        return;
      }

      // Prediction Gate shortcuts: 1/2/3/4 select dynamic hypothesis, Enter locks & executes
      if (pendingAction && activePredictionSet && !isTerminal) {
        if (!e.ctrlKey && !e.metaKey && !e.altKey) {
          if (e.key === "1" || e.key === "2" || e.key === "3" || e.key === "4") {
            const pick = activePredictionSet.choices[Number(e.key) - 1];
            if (pick) {
              e.preventDefault();
              setSelectedPrediction(pick.id);
              return;
            }
          }
          if (e.key === "Enter" && selectedPrediction) {
            e.preventDefault();
            executeLockedRef.current();
            return;
          }
        }
        return;
      }

      // 'h' toggles terminal Command Hints bar
      if (
        (e.key === "h" || e.key === "H") &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !isTerminal
      ) {
        e.preventDefault();
        setShowCommandHints((v) => {
          if (!v) setUsedHintsCount((c) => c + 1);
          return !v;
        });
        return;
      }

      // 'm' toggles Engineer vs Beginner MCQ resolution panel mode
      if (
        (e.key === "m" || e.key === "M") &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !isTerminal
      ) {
        e.preventDefault();
        setResolutionMode((mode) => (mode === "engineer" ? "mcq" : "engineer"));
        return;
      }

      // Alt+1 through Alt+4 selects the active sub-step's Beginner MCQ option
      if (
        e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        !isTerminal &&
        resolutionMode === "mcq"
      ) {
        const digitMatch = e.code.match(/^Digit([1-4])$/);
        const rawDigit = digitMatch ? digitMatch[1] : e.key;
        if (["1", "2", "3", "4"].includes(rawDigit)) {
          const idx = Number(rawDigit) - 1;
          const opt = activeBeginnerOptions[idx];
          const blockedByExplain = Boolean(opt?.choiceId && needsExplainBack);
          if (opt && !blockedByExplain) {
            e.preventDefault();
            setLabStarted(true);
            setSelectedPrediction(null);
            if (opt.choiceId) {
              setPendingAction({
                kind: "choice",
                choiceId: opt.choiceId,
                rawInput: opt.command,
                label: opt.label,
                usedMcq: true,
              });
            } else {
              setPendingAction({
                kind: "command",
                rawInput: opt.command,
                label: opt.label,
                usedMcq: true,
              });
            }
          }
        }
      }
    };

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    isTerminal,
    needsExplainBack,
    resolutionMode,
    pendingAction,
    selectedPrediction,
    showShortcutsModal,
    activeBeginnerOptions,
    activePredictionSet,
  ]);

  // Stop audio on unmount
  useEffect(() => {
    return () => {
      voiceController.stop();
    };
  }, []);

  const playBriefing = (langOverride?: LanguageCode) => {
    if (voiceMuted) return;
    const langToUse = langOverride ?? language;
    const briefingText = currentNode.briefing[langToUse];
    voiceController.speak(briefingText, langToUse, {
      onStateChange: (st, note) => {
        setVoiceState(st);
        if (note) setVoiceProviderNote(note);
      },
      onEnd: () => {
        setVoiceState("idle");
      },
    });
  };

  // Auto-announce new stage briefing if unmuted & reset step-scoped UI state on step change
  const prevNodeRef = useRef<string>(currentNode.id);
  useEffect(() => {
    if (prevNodeRef.current !== currentNode.id) {
      prevNodeRef.current = currentNode.id;
      setShowHint(false);
      setShowCommandHints(false);
      setCompletedSubStepIds([]);
      setJustUnlockedSubStepId(null);
      setPendingAction(null);
      setSelectedPrediction(null);
      setExplainAnswer("");
      setExplainResult(null);
      if (session.mode === "guided" && !isTerminal && currentNode.concepts?.length) {
        setConceptsOpen(true);
      }
      if (!voiceMuted) {
        playBriefing();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentNode.id]);

  const handleLanguageSwitch = (nextLang: LanguageCode) => {
    setLanguage(nextLang);
    setSession((prev) => ({ ...prev, language: nextLang }));
    if (voiceState !== "idle") {
      playBriefing(nextLang);
    }
  };

  const handleRunCommand = (cmdText: string) => {
    const trimmed = cmdText.trim();
    if (!trimmed || isTerminal) return;
    setLabStarted(true);
    const lower = trimmed.toLowerCase();

    // Validate command syntax/family BEFORE opening the Prediction Gate
    const nodeCommands = [
      ...currentNode.availableCommands.flatMap((c) => [
        c.command,
        ...(c.aliases ?? []),
      ]),
      ...currentNode.choices.map((ch) => ch.commandEquivalent),
    ];
    const validation = validateCliCommand(trimmed, nodeCommands);
    if (!validation.valid) {
      setInvalidCommandsCount((c) => c + 1);
      const ts = new Date().toTimeString().slice(0, 8);
      setSession((prev) => ({
        ...prev,
        commandsRun: [...prev.commandsRun, trimmed],
        terminalLines: [
          ...prev.terminalLines,
          {
            id: `in-inv-${Date.now()}`,
            type: "input",
            text: `$ ${trimmed}`,
            timestamp: ts,
          },
          {
            id: `err-inv-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            type: "error",
            text:
              validation.error ||
              `bash: ${trimmed.split(/\s+/)[0]}: command not found`,
            timestamp: ts,
          },
        ],
      }));
      setCliInput("");
      setHistoryIdx(-1);
      inputRef.current?.focus();
      return;
    }

    // Instant screen clear only; all other commands (including mkdir/cd/ls/pwd/ipconfig/touch/cat/echo/help)
    // open the Prediction Gate with the 4th neutral option auto-selected for general workspace utilities
    if (lower === "clear") {
      const { session: nextSession } = executeTerminalCommand(session, trimmed);
      setSession(nextSession);
      setCliInput("");
      setHistoryIdx(-1);
      inputRef.current?.focus();
      return;
    }

    const shouldAutoSelectNeutral = isGeneralUtilityCommand(trimmed);
    setSelectedPrediction(shouldAutoSelectNeutral ? GENERAL_SHELL_CHOICE_ID : null);
    setPendingAction({
      kind: "command",
      rawInput: trimmed,
      label: `$ ${trimmed}`,
    });
    setCliInput("");
    setHistoryIdx(-1);
    inputRef.current?.blur();
  };

  const runDirectSandboxCommand = async (cmdText: string) => {
    const ts = new Date().toTimeString().slice(0, 8);
    try {
      const res = await fetch("/api/terminal/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: sandboxSessionId,
          scenarioId: scenario.id,
          scenarioCode: scenario.code,
          scenarioTitle: scenario.title,
          incidentContext: `${currentNode.title}: ${currentNode.subtitle}`,
          bottleneckNode: predState.bottleneckNode,
          trajectoryHistory,
          p95_ms: predState.p95Latency,
          error_rate_pct: predState.errorRate,
          active_connections: predState.activeConnections,
          cli_command: cmdText,
          user_hypothesis: "",
        }),
      });
      const data = (await res.json()) as TerminalExecuteResponse;
      if (data.cwd) setSandboxCwd(data.cwd);

      setSession((prev) => ({
        ...prev,
        commandsRun: [...prev.commandsRun, cmdText],
        terminalLines: [
          ...prev.terminalLines,
          {
            id: `in-sb-${Date.now()}`,
            type: "input",
            text: `${sandboxCwd} $ ${cmdText}`,
            timestamp: ts,
          },
          ...(data.stdout || data.codeBlock
            ? [
                {
                  id: `out-sb-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                  type: data.invalid_target ? ("error" as const) : ("output" as const),
                  text: data.codeBlock && !data.invalid_target ? "" : data.stdout || "",
                  codeBlock: data.codeBlock,
                  timestamp: ts,
                },
              ]
            : []),
        ],
      }));
    } catch {
      setSession((prev) => ({
        ...prev,
        terminalLines: [
          ...prev.terminalLines,
          {
            id: `err-sb-${Date.now()}`,
            type: "error",
            text: `bash: failed to execute '${cmdText}' in sandbox`,
            timestamp: ts,
          },
        ],
      }));
    } finally {
      inputRef.current?.focus();
    }
  };

  const handleSaveInlineCode = async (
    filePath: string,
    newContent: string,
    runBenchmarkAfter: boolean
  ) => {
    const ts = new Date().toTimeString().slice(0, 8);
    const saveRes = await fetch("/api/terminal/execute", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId: sandboxSessionId,
        scenarioId: scenario.id,
        scenarioCode: scenario.code,
        scenarioTitle: scenario.title,
        incidentContext: `${currentNode.title}: ${currentNode.subtitle}`,
        bottleneckNode: predState.bottleneckNode,
        trajectoryHistory,
        p95_ms: predState.p95Latency,
        error_rate_pct: predState.errorRate,
        active_connections: predState.activeConnections,
        cli_command: `save ${filePath}`,
        user_hypothesis: "",
        writeFile: { filePath, content: newContent },
      }),
    });
    const savedData = (await saveRes.json()) as TerminalExecuteResponse;
    if (savedData.cwd) setSandboxCwd(savedData.cwd);

    setSession((prev) => ({
      ...prev,
      terminalLines: [
        ...prev.terminalLines,
        {
          id: `save-${Date.now()}`,
          type: savedData.invalid_target ? "error" : "success",
          text: savedData.stdout,
          timestamp: ts,
        },
      ],
    }));

    if (runBenchmarkAfter && !savedData.invalid_target) {
      const bmRes = await fetch("/api/terminal/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: sandboxSessionId,
          scenarioId: scenario.id,
          scenarioCode: scenario.code,
          scenarioTitle: scenario.title,
          incidentContext: `${currentNode.title}: ${currentNode.subtitle}`,
          bottleneckNode: predState.bottleneckNode,
          trajectoryHistory,
          p95_ms: predState.p95Latency,
          error_rate_pct: predState.errorRate,
          active_connections: predState.activeConnections,
          cli_command: "npm test",
          user_hypothesis: "Immediate queue drain & latency drop",
          expected_hypothesis: "Immediate queue drain & latency drop",
        }),
      });
      const bmData = (await bmRes.json()) as TerminalExecuteResponse;
      const bm = bmData.benchmark;
      const passed = Boolean(bm?.passed);
      const nextP95 = bmData.next_p95_ms;
      const nextErr = bmData.next_error_rate_pct;
      const predP95 = computePredictedP95({
        prevActualP95: predState.p95Latency,
        actualP95: nextP95,
        accuracyPct: bmData.accuracy_pct,
        hypothesisId: "mut_drain_drop",
        hypothesisLabel: "Immediate queue drain & latency drop",
        curveEffect: "drop",
        isDiagnosticMode: false,
        stepIndex: predState.telemetryHistory.length,
      });

      setPredState((prev) => ({
        ...prev,
        p95Latency: nextP95,
        errorRate: nextErr,
        calibrationAttempts: prev.calibrationAttempts + 1,
        calibrationHits: prev.calibrationHits + (passed ? 1 : 0),
        calibrationPoints: prev.calibrationPoints + (passed ? 15 : 0),
        nodeHealth: passed
          ? { users: "healthy", edge: "healthy", pods: "healthy", cache: "healthy", db: "healthy" }
          : prev.nodeHealth,
        telemetryHistory: [
          ...prev.telemetryHistory.slice(-29),
          {
            step: prev.telemetryHistory.length,
            label: "npm test",
            actualLatencyMs: nextP95,
            predictedLatencyMs: predP95,
            actualErrorRate: nextErr,
            predictedErrorRate: passed ? 0.2 : prev.errorRate,
            predictedLabel: "Immediate queue drain & latency drop",
            predictedPlainLabel: "Traffic clears & wait times drop",
            actualOutcomeLabel: bm?.summary ?? bmData.evaluation_reason,
            actualOutcomePlainLabel: bm?.summary ?? bmData.evaluation_reason,
            matched: passed,
          },
        ],
      }));
      setLastEvalSummary(bm?.summary ?? bmData.evaluation_reason);
      setLastEvalPlainSummary(bm?.summary ?? bmData.evaluation_reason);
      setTrajectoryHistory((prev) => [
        ...prev,
        {
          stepNumber: prev.length + 1,
          command: "npm test",
          hypothesis: "Immediate queue drain & latency drop",
          accuracyPct: bmData.accuracy_pct,
          p95Ms: nextP95,
          prevP95Ms: predState.p95Latency,
          errorRatePct: nextErr,
          prevErrorRatePct: predState.errorRate,
          stateDeltaType: bmData.state_delta_type,
          modelConfidence: bmData.model_confidence,
          evaluationReason: bm?.summary ?? bmData.evaluation_reason,
          inferenceSource: bmData.source,
          engineSource: bmData.engineSource,
          modelId: bmData.model_id,
          elapsedSec,
        },
      ]);
      setSession((prev) => ({
        ...prev,
        commandsRun: [...prev.commandsRun, "npm test"],
        metrics: {
          ...prev.metrics,
          errorRate: nextErr,
          p99LatencyMs: Math.round(nextP95 * 1.12),
          uptimeScore: passed ? 99.8 : prev.metrics.uptimeScore,
          revenueAtRiskUsd: passed ? 0 : prev.metrics.revenueAtRiskUsd,
        },
        terminalLines: [
          ...prev.terminalLines,
          {
            id: `in-bm-${Date.now()}`,
            type: "input",
            text: `${sandboxCwd} $ npm test`,
            timestamp: ts,
          },
          {
            id: `out-bm-${Date.now()}`,
            type: passed ? "success" : "error",
            text: bmData.stdout,
            timestamp: ts,
          },
        ],
      }));
    }
  };

  const handleRequestBeginnerOption = (opt: SubStepBeginnerOption) => {
    if (isTerminal) return;
    if (opt.choiceId && needsExplainBack) return;
    setLabStarted(true);
    setSelectedPrediction(null);
    if (opt.choiceId) {
      setPendingAction({
        kind: "choice",
        choiceId: opt.choiceId,
        rawInput: opt.command,
        label: opt.label,
        usedMcq: true,
      });
    } else {
      setPendingAction({
        kind: "command",
        rawInput: opt.command,
        label: opt.label,
        usedMcq: true,
      });
    }
  };

  const handleRequestChoice = (choice: BranchChoice, usedMcq = true) => {
    if (isTerminal) return;
    setLabStarted(true);
    setSelectedPrediction(null);
    setPendingAction({
      kind: "choice",
      choiceId: choice.id,
      rawInput: choice.commandEquivalent,
      label: choice.label,
      usedMcq,
    });
  };

  const handleRequestPatch = (submission: PatchSubmission) => {
    if (isTerminal) return;
    setLabStarted(true);
    setSelectedPrediction(null);
    setPendingAction({
      kind: "patch",
      submission,
    });
  };

  const handleExecuteLockedPrediction = async () => {
    if (!pendingAction || !selectedPrediction || isTerminal || executingStep) return;
    setExecutingStep(true);

    const rawInput =
      pendingAction.kind === "patch"
        ? pendingAction.submission.code
        : pendingAction.rawInput;
    const recordedCmd =
      pendingAction.kind === "patch"
        ? `apply-patch ${pendingAction.submission.filename}`
        : pendingAction.rawInput.trim();
    const actionLabel =
      pendingAction.kind === "patch"
        ? `Patch ${pendingAction.submission.filename}`
        : pendingAction.label;

    const chosenChoiceObj = activePredictionSet?.choices.find(
      (c) => c.id === selectedPrediction
    );
    const expectedChoiceObj = activePredictionSet?.choices.find(
      (c) => c.id === activePredictionSet.expectedChoiceId
    );
    const chosenLabel = chosenChoiceObj?.label ?? selectedPrediction;
    const chosenPlainLabel = chosenChoiceObj?.plainLabel ?? chosenLabel;

    // 1. LIVE LLM FIRST: Call /api/terminal/execute with full prior trajectoryHistory (Step 1 -> Step N-1)
    let modelResult: TerminalExecuteResponse | null = null;
    try {
      const apiRes = await fetch("/api/terminal/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: sandboxSessionId,
          scenarioId: scenario.id,
          scenarioCode: scenario.code,
          scenarioTitle: scenario.title,
          incidentContext: `${currentNode.title}: ${currentNode.subtitle}`,
          bottleneckNode: predState.bottleneckNode,
          trajectoryHistory,
          p95_ms: predState.p95Latency,
          error_rate_pct: predState.errorRate,
          active_connections: predState.activeConnections,
          cli_command: recordedCmd,
          user_hypothesis: chosenLabel,
          expected_hypothesis: expectedChoiceObj?.label,
          is_config_patch: pendingAction.kind === "patch",
          is_valid_config_patch:
            pendingAction.kind === "patch" ? pendingAction.submission.passed : undefined,
          is_invalid_config_patch:
            pendingAction.kind === "patch" ? !pendingAction.submission.passed : undefined,
        }),
      });
      if (apiRes.ok) {
        modelResult = (await apiRes.json()) as TerminalExecuteResponse;
      }
    } catch {
      // Fallback gracefully to local validation + deterministic engine
    }

    const ts = new Date().toTimeString().slice(0, 8);
    if (modelResult?.cwd) {
      setSandboxCwd(modelResult.cwd);
    }
    const engineSource = modelResult?.engineSource ?? "fallback";
    const strictCheck =
      pendingAction.kind === "command"
        ? validateCommandTargetAndFlags(recordedCmd)
        : { valid: true };
    const isInvalidTarget =
      Boolean(modelResult?.invalid_target) ||
      (engineSource === "fallback" && !strictCheck.valid);

    // Reject non-existent hosts (e.g. fake-mongo-node-99) or unknown flags/subcommands without capturing clues
    if (isInvalidTarget) {
      const errOut =
        modelResult?.stdout ||
        strictCheck.error ||
        `bash: invalid target or flag in '${recordedCmd}'`;
      const errReason =
        modelResult?.evaluation_reason ||
        `Command failed validation (${strictCheck.errorType ?? "target"} error) — no clues captured.`;

      const errPredictedP95 = computePredictedP95({
        prevActualP95: predState.p95Latency,
        actualP95: predState.p95Latency,
        accuracyPct: 0,
        hypothesisId: chosenChoiceObj?.id,
        hypothesisLabel: chosenLabel,
        hypothesisPlainLabel: chosenPlainLabel,
        curveEffect: chosenChoiceObj?.curveEffect,
        isDiagnosticMode: activePredictionSet?.mode === "diagnostic",
        stepIndex: predState.telemetryHistory.length,
      });

      setInvalidCommandsCount((c) => c + 1);
      setWrongPredictionsCount((c) => c + 1);
      setDiagnosticWrongPredictions((c) => c + 1);
      setPredState((prev) => ({
        ...prev,
        calibrationAttempts: prev.calibrationAttempts + 1,
        telemetryHistory: [
          ...prev.telemetryHistory.slice(-29),
          {
            step: prev.telemetryHistory.length,
            label: recordedCmd.split(/\s+/).slice(0, 2).join(" ").slice(0, 14),
            actualLatencyMs: prev.p95Latency,
            predictedLatencyMs: errPredictedP95,
            actualErrorRate: prev.errorRate,
            predictedErrorRate: prev.errorRate,
            prediction: selectedPrediction,
            actualOutcome: "invalid_target",
            predictedLabel: chosenLabel,
            predictedPlainLabel: chosenPlainLabel,
            actualOutcomeLabel: `Command error (${strictCheck.errorType ?? "host/flag"} not found)`,
            actualOutcomePlainLabel: "Command failed — that host or flag does not exist",
            matched: false,
          },
        ],
      }));
      setLastEvalSummary(errReason);
      setLastEvalPlainSummary(
        "That command targeted a host or flag that doesn't exist in this cluster, so no clues were collected."
      );
      setTrajectoryHistory((prev) => [
        ...prev,
        {
          stepNumber: prev.length + 1,
          command: recordedCmd,
          hypothesis: chosenLabel,
          accuracyPct: 0,
          p95Ms: predState.p95Latency,
          prevP95Ms: predState.p95Latency,
          errorRatePct: predState.errorRate,
          prevErrorRatePct: predState.errorRate,
          stateDeltaType: "diagnostic",
          modelConfidence: modelResult?.model_confidence ?? 0.99,
          evaluationReason: errReason,
          inferenceSource: modelResult?.source ?? "deterministic-fallback",
          engineSource,
          modelId: modelResult?.model_id,
          elapsedSec,
        },
      ]);
      setTimelineEvents((prev) => [
        ...prev,
        {
          step: prev.length + 1,
          elapsedSec,
          timestamp: ts,
          command: recordedCmd,
          actionKind: "neutral",
          hypothesis: chosenLabel,
          actualOutcome: "Command target / flag error",
          predictionMatched: false,
          errorRateAfter: predState.errorRate,
          p95LatencyAfter: predState.p95Latency,
          summary: errReason,
        },
      ]);
      setSession((prev) => ({
        ...prev,
        commandsRun: [...prev.commandsRun, recordedCmd],
        terminalLines: [
          ...prev.terminalLines,
          {
            id: `in-bad-${Date.now()}`,
            type: "input",
            text: `$ ${recordedCmd}`,
            timestamp: ts,
          },
          {
            id: `err-bad-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            type: "error",
            text: errOut,
            timestamp: ts,
          },
        ],
      }));
      setPendingAction(null);
      setSelectedPrediction(null);
      setExecutingStep(false);
      inputRef.current?.focus();
      return;
    }

    // 2. Run local telemetry alignment for UI curves, plain-English copy, and node health
    const evalResult = evaluateAction(predState, rawInput, selectedPrediction, {
      isConfigPatch: pendingAction.kind === "patch",
      isValidConfigPatch:
        pendingAction.kind === "patch" ? pendingAction.submission.passed : undefined,
      isInvalidConfigPatch:
        pendingAction.kind === "patch" ? !pendingAction.submission.passed : undefined,
      label: actionLabel.replace(/^\$\s*/, "").slice(0, 14),
    });

    const nextP95Ms = modelResult?.next_p95_ms ?? evalResult.nextState.p95Latency;
    const nextErrorRatePct =
      modelResult?.next_error_rate_pct ?? evalResult.nextState.errorRate;
    const stateDeltaType =
      modelResult?.state_delta_type ??
      classifyStateDeltaType(
        predState.p95Latency,
        nextP95Ms,
        predState.errorRate,
        nextErrorRatePct,
        evalResult.actionKind
      );
    const accuracyPct =
      typeof modelResult?.accuracy_pct === "number"
        ? modelResult.accuracy_pct
        : evalResult.predictionMatched
        ? 95
        : 28;
    const isHit = modelResult ? accuracyPct >= 75 : evalResult.predictionMatched;
    const modelConfidence = modelResult?.model_confidence ?? 0.9;
    const evalReason = modelResult?.evaluation_reason ?? evalResult.summary;

    const predictedP95Ms = computePredictedP95({
      prevActualP95: predState.p95Latency,
      actualP95: nextP95Ms,
      accuracyPct,
      hypothesisId: chosenChoiceObj?.id,
      hypothesisLabel: chosenLabel,
      hypothesisPlainLabel: chosenPlainLabel,
      curveEffect: chosenChoiceObj?.curveEffect,
      isDiagnosticMode: activePredictionSet?.mode === "diagnostic",
      stepIndex: predState.telemetryHistory.length,
    });

    // Sync model-computed actual p95, hypothesis-driven predicted p95, and calibration hit/miss
    const syncedHistory = evalResult.nextState.telemetryHistory.map((pt, idx, arr) =>
      idx === arr.length - 1
        ? {
            ...pt,
            actualLatencyMs: nextP95Ms,
            predictedLatencyMs: predictedP95Ms,
            actualErrorRate: nextErrorRatePct,
            predictedLabel: chosenLabel,
            predictedPlainLabel: chosenPlainLabel,
            actualOutcomeLabel: evalResult.actualOutcomeLabel,
            actualOutcomePlainLabel: evalResult.actualOutcomePlainLabel,
            matched: isHit,
          }
        : pt
    );
    const syncedNextState: PredictionEngineState = {
      ...evalResult.nextState,
      p95Latency: nextP95Ms,
      errorRate: nextErrorRatePct,
      nodeHealth: modelResult?.benchmark?.ran
        ? modelResult.benchmark.passed
          ? {
              users: "healthy",
              edge: "healthy",
              pods: "healthy",
              cache: "healthy",
              db: "healthy",
            }
          : {
              ...predState.nodeHealth,
              [predState.bottleneckNode]: "critical",
            }
        : evalResult.nextState.nodeHealth,
      calibrationPoints: predState.calibrationPoints + (isHit ? 15 : 0),
      calibrationHits: predState.calibrationHits + (isHit ? 1 : 0),
      telemetryHistory: syncedHistory,
    };

    setPredState(syncedNextState);
    setLastEvalSummary(evalReason);
    setLastEvalPlainSummary(evalResult.plainSummary);

    // Record real mistake telemetry (wrong predictions & destructive/wrong-target actions)
    if (!isHit) {
      setWrongPredictionsCount((c) => c + 1);
      const isMitigation =
        pendingAction.kind === "patch" ||
        activePredictionSet?.mode === "mutation" ||
        evalResult.actionKind === "remediation" ||
        evalResult.actionKind === "destructive";
      if (isMitigation) {
        setMitigationWrongPredictions((c) => c + 1);
      } else {
        setDiagnosticWrongPredictions((c) => c + 1);
      }
    }

    const chosenChoice =
      pendingAction.kind === "choice"
        ? currentNode.choices.find((c) => c.id === pendingAction.choiceId)
        : undefined;
    if (
      evalResult.actionKind === "destructive" ||
      stateDeltaType === "cascade" ||
      (chosenChoice && !chosenChoice.isOptimal)
    ) {
      setDestructiveActionsCount((c) => c + 1);
    }

    const calibrationTag = isHit
      ? `[CALIBRATION +15 pts · ${accuracyPct}% acc] ${evalReason}`
      : `[CALIBRATION +0 pts · ${accuracyPct}% acc] Missed prediction: expected "${chosenLabel}", actual was "${evalResult.actualOutcomeLabel}" — ${evalReason}`;
    const plainCalibrationTag = isHit
      ? `[CALIBRATION +15 pts] Spot on: "${chosenPlainLabel}". ${evalResult.plainSummary}`
      : `[CALIBRATION +0 pts] Missed prediction: you expected "${chosenPlainLabel}", actual was "${evalResult.actualOutcomePlainLabel}". ${evalResult.plainSummary}`;

    // Append structured causal lineage node to trajectoryHistory
    const newTrajectoryNode: TrajectoryNode = {
      stepNumber: trajectoryHistory.length + 1,
      command: recordedCmd,
      hypothesis: chosenLabel,
      accuracyPct,
      p95Ms: nextP95Ms,
      prevP95Ms: predState.p95Latency,
      errorRatePct: nextErrorRatePct,
      prevErrorRatePct: predState.errorRate,
      stateDeltaType,
      modelConfidence,
      evaluationReason: evalReason,
      inferenceSource: modelResult?.source ?? "deterministic-fallback",
      engineSource,
      modelId: modelResult?.model_id,
      elapsedSec,
    };
    setTrajectoryHistory((prev) => [...prev, newTrajectoryNode]);

    // Record chronological timeline event for the dynamic SRE postmortem
    setTimelineEvents((prev) => [
      ...prev,
      {
        step: prev.length + 1,
        elapsedSec,
        timestamp: ts,
        command: recordedCmd,
        actionKind: evalResult.actionKind,
        hypothesis: chosenLabel,
        actualOutcome: evalResult.actualOutcomeLabel,
        predictionMatched: isHit,
        errorRateAfter: nextErrorRatePct,
        p95LatencyAfter: nextP95Ms,
        summary: evalReason,
      },
    ]);

    if (pendingAction.kind === "command") {
      if (evalResult.actionKind === "destructive") {
        // Destructive CLI command (e.g. delete pod --all, FLUSHALL, kill -9) triggers live spike & panic logs
        const { session: cmdSession, triggeredChoiceId } = executeTerminalCommand(
          session,
          pendingAction.rawInput
        );
        const base = triggeredChoiceId
          ? applyDecision(cmdSession, triggeredChoiceId)
          : {
              ...session,
              commandsRun: [...session.commandsRun, pendingAction.rawInput],
              terminalLines: [
                ...session.terminalLines,
                {
                  id: `in-d-${Date.now()}`,
                  type: "input" as const,
                  text: `$ ${pendingAction.rawInput}`,
                  timestamp: ts,
                },
              ],
            };

        setSession({
          ...base,
          metrics: {
            ...base.metrics,
            errorRate: nextErrorRatePct,
            p99LatencyMs: Math.round(nextP95Ms * 1.15),
            activeConnections: syncedNextState.activeConnections,
          },
          logs: [...evalResult.injectedLogs, ...base.logs],
          terminalLines: [
            ...base.terminalLines,
            {
              id: `pred-p-${Date.now()}`,
              type: "error",
              text: `${evalResult.terminalFeedback}\n${calibrationTag}`,
              plainText: plainCalibrationTag,
              timestamp: ts,
            },
          ],
          scoreAccumulator: {
            ...base.scoreAccumulator,
            diagnostics:
              base.scoreAccumulator.diagnostics + (evalResult.predictionMatched ? 3 : 0),
          },
        });
      } else {
        const { session: nextSession, triggeredChoiceId } = executeTerminalCommand(
          session,
          pendingAction.rawInput
        );
        let finalSession = triggeredChoiceId
          ? applyDecision(nextSession, triggeredChoiceId, {
              usedMcq: Boolean(pendingAction.usedMcq),
            })
          : nextSession;

        // Prefer live LLM stdout when fine-tuned-llm responded, or fall back to state-aware CLI parser
        const lastLine = finalSession.terminalLines[finalSession.terminalLines.length - 1];
        const unrecognizedByTable =
          lastLine?.type === "error" &&
          lastLine.text.includes("command not recognized");
        if (
          !triggeredChoiceId &&
          (unrecognizedByTable ||
            Boolean(modelResult?.codeBlock) ||
            Boolean(modelResult?.benchmark?.ran) ||
            (engineSource === "fine-tuned-llm" && modelResult?.stdout?.trim()))
        ) {
          const dynamic = formatDynamicCliOutput(syncedNextState, pendingAction.rawInput);
          const resolvedStdout =
            modelResult?.stdout && modelResult.stdout.trim()
              ? modelResult.stdout
              : dynamic.output;
          finalSession = {
            ...finalSession,
            terminalLines: [
              ...(unrecognizedByTable
                ? finalSession.terminalLines.slice(0, -1)
                : finalSession.terminalLines),
              {
                id: `dyn-${Date.now()}`,
                type: modelResult?.benchmark?.ran
                  ? modelResult.benchmark.passed
                    ? "success"
                    : "error"
                  : dynamic.recognized || Boolean(modelResult?.stdout)
                  ? "output"
                  : "error",
                text: modelResult?.codeBlock && !modelResult?.benchmark?.ran ? "" : resolvedStdout,
                codeBlock: modelResult?.codeBlock,
                timestamp: ts,
              },
            ],
          };
        }

        // Progressive Sub-Step matching & auto-advance
        let subStepNote = "";
        let autoAdvanced = Boolean(triggeredChoiceId);
        if (
          !triggeredChoiceId &&
          activeSubStep &&
          matchesSubStepCommand(pendingAction.rawInput, activeSubStep)
        ) {
          if (activeSubStep.isFinalAction) {
            if (!needsExplainBack) {
              const optimal =
                currentNode.choices.find((c) => c.isOptimal) ??
                currentNode.choices[0];
              if (optimal) {
                finalSession = applyDecision(finalSession, optimal.id, {
                  usedMcq: Boolean(pendingAction.usedMcq),
                });
                autoAdvanced = true;
                subStepNote = `\n[SUB-STEP COMPLETE] ✓ ${activeSubStep.label} — Advancing to next step!`;
              }
            }
          } else {
            const nextSub = subSteps[activeSubStepIndex + 1];
            setCompletedSubStepIds((prev) =>
              prev.includes(activeSubStep.id) ? prev : [...prev, activeSubStep.id]
            );
            if (nextSub) {
              setJustUnlockedSubStepId(nextSub.id);
              setTimeout(() => {
                setJustUnlockedSubStepId((cur) => (cur === nextSub.id ? null : cur));
              }, 1600);
              subStepNote = `\n[SUB-STEP COMPLETE] ✓ ${activeSubStep.label} → Unlocked: ${nextSub.label}`;
            } else {
              subStepNote = `\n[SUB-STEP COMPLETE] ✓ ${activeSubStep.label}`;
            }
          }
        }

        setSession({
          ...finalSession,
          usedMcqAssist: finalSession.usedMcqAssist || Boolean(pendingAction.usedMcq),
          mcqStepsCount:
            finalSession.mcqStepsCount + (pendingAction.usedMcq && !autoAdvanced ? 1 : 0),
          metrics: autoAdvanced
            ? finalSession.metrics
            : {
                ...finalSession.metrics,
                errorRate: nextErrorRatePct,
                p99LatencyMs: Math.round(nextP95Ms * 1.12),
                activeConnections: syncedNextState.activeConnections,
              },
          logs: [...evalResult.injectedLogs, ...finalSession.logs],
          terminalLines: [
            ...finalSession.terminalLines,
            {
              id: `pred-c-${Date.now()}`,
              type: evalResult.predictionMatched ? "success" : "system",
              text: `${evalResult.terminalFeedback}\n${calibrationTag}${subStepNote}`,
              plainText: `${plainCalibrationTag}${subStepNote}`,
              timestamp: ts,
            },
          ],
          scoreAccumulator: {
            ...finalSession.scoreAccumulator,
            diagnostics:
              finalSession.scoreAccumulator.diagnostics +
              (evalResult.predictionMatched ? 3 : 0),
          },
        });
      }
    } else if (pendingAction.kind === "patch") {
      if (pendingAction.submission.passed) {
        const next = applyDecision(session, pendingAction.submission.choiceId);
        setSession({
          ...next,
          logs: [...evalResult.injectedLogs, ...next.logs],
          terminalLines: [
            ...next.terminalLines,
            {
              id: `pred-patch-ok-${Date.now()}`,
              type: "success",
              text: `[PATCH APPLIED: ${pendingAction.submission.filename}] ${evalResult.terminalFeedback}\n${calibrationTag}`,
              plainText: `[PATCH APPLIED: ${pendingAction.submission.filename}] ${plainCalibrationTag}`,
              timestamp: ts,
            },
          ],
          scoreAccumulator: {
            ...next.scoreAccumulator,
            diagnostics:
              next.scoreAccumulator.diagnostics + (evalResult.predictionMatched ? 4 : 0),
          },
        });
      } else {
        // Unsafe config patch spikes latency/errors and asks student to fix & stabilize
        setSession({
          ...session,
          metrics: {
            ...session.metrics,
            errorRate: nextErrorRatePct,
            p99LatencyMs: Math.round(nextP95Ms * 1.15),
            activeConnections: syncedNextState.activeConnections,
          },
          logs: [...evalResult.injectedLogs, ...session.logs],
          terminalLines: [
            ...session.terminalLines,
            {
              id: `pred-patch-bad-${Date.now()}`,
              type: "error",
              text: `[PATCH FAILED: ${pendingAction.submission.filename}] ${pendingAction.submission.summary}\n${evalResult.terminalFeedback}\n${calibrationTag}`,
              plainText: `[PATCH FAILED: ${pendingAction.submission.filename}] ${pendingAction.submission.summary}\n${plainCalibrationTag}`,
              timestamp: ts,
            },
          ],
        });
      }
    } else {
      const next = applyDecision(session, pendingAction.choiceId, {
        usedMcq: pendingAction.usedMcq,
      });
      setSession({
        ...next,
        logs: [...evalResult.injectedLogs, ...next.logs],
        terminalLines: [
          ...next.terminalLines,
          {
            id: `pred-ch-${Date.now()}`,
            type: evalResult.predictionMatched ? "success" : "system",
            text: `${evalResult.terminalFeedback}\n${calibrationTag}`,
            plainText: plainCalibrationTag,
            timestamp: ts,
          },
        ],
        scoreAccumulator: {
          ...next.scoreAccumulator,
          diagnostics:
            next.scoreAccumulator.diagnostics + (evalResult.predictionMatched ? 3 : 0),
        },
      });
    }

    setPendingAction(null);
    setSelectedPrediction(null);
    setExecutingStep(false);
    inputRef.current?.focus();
  };
  executeLockedRef.current = () => {
    void handleExecuteLockedPrediction();
  };

  const handleCheckMentalModel = async () => {
    if (!currentNode.explainBack || explainChecking) return;
    setExplainChecking(true);
    setLabStarted(true);
    setMentalModelAttempts((c) => c + 1);
    if (explainAnswer.trim()) {
      setSubmittedRootCause(explainAnswer.trim());
    }
    try {
      const res = await fetch("/api/check-model", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scenarioCode: scenario.code,
          question: currentNode.explainBack.question,
          answer: explainAnswer,
          expectedConcepts: currentNode.explainBack.expectedConcepts,
          idealExplanation: currentNode.explainBack.idealExplanation,
        }),
      });
      const data = (await res.json()) as { passed?: boolean; feedback?: string };
      setExplainResult({
        passed: Boolean(data.passed),
        feedback: data.feedback || "Try explaining the root cause in one clear sentence.",
      });
    } catch {
      setExplainResult({
        passed: explainAnswer.trim().split(/\s+/).length >= 4,
        feedback:
          explainAnswer.trim().split(/\s+/).length >= 4
            ? "Good reasoning—you're unlocked to apply the fix."
            : "Write a short sentence explaining what caused this failure.",
      });
    } finally {
      setExplainChecking(false);
    }
  };

  const handleReset = () => {
    voiceController.stop();
    setVoiceState("idle");
    setElapsedSec(0);
    setEvalError(null);
    setShowHint(false);
    setShowCommandHints(false);
    setResolutionMode("engineer");
    setCompletedSubStepIds([]);
    setJustUnlockedSubStepId(null);
    setWrongPredictionsCount(0);
    setDiagnosticWrongPredictions(0);
    setMitigationWrongPredictions(0);
    setDestructiveActionsCount(0);
    setInvalidCommandsCount(0);
    setUsedHintsCount(0);
    setMentalModelAttempts(0);
    setPeakErrorRate(scenario.nodes[scenario.startNodeId].metrics.errorRate);
    setPeakLatencyMs(
      Math.round(scenario.nodes[scenario.startNodeId].metrics.p99LatencyMs * 0.82)
    );
    setEstimatedRevenueImpactUsd(0);
    setTimelineEvents([]);
    setTrajectoryHistory([]);
    setExecutingStep(false);
    setSandboxSessionId(`og-${Math.random().toString(36).slice(2, 10)}`);
    setSandboxCwd("/workspace");
    setSubmittedRootCause("");
    autoSavedTerminalRef.current = false;
    setPendingAction(null);
    setSelectedPrediction(null);
    setLastEvalSummary(null);
    setLastEvalPlainSummary(null);
    setExplainAnswer("");
    setExplainResult(null);
    setPredState(
      createInitialPredictionState(scenario, scenario.nodes[scenario.startNodeId])
    );
    if (session.mode === "guided") {
      setLabStarted(false);
      setConceptsOpen(true);
    }
    setSession(
      createInitialSession(
        scenario.id,
        session.mode,
        language,
        session.candidateName
      )
    );
  };

  const handleGenerateScorecard = async () => {
    if (evaluating) return;
    setEvaluating(true);
    setEvalError(null);

    const finalStatus =
      session.status === "ACTIVE" ? "RESOLVED" : session.status;

    const runTelemetry: RunTelemetry = {
      elapsedSeconds: Math.max(1, elapsedSec),
      targetSlaSeconds: 180,
      wrongPredictionsCount,
      diagnosticWrongPredictions,
      mitigationWrongPredictions,
      destructiveActionsCount,
      invalidCommandsCount,
      usedBeginnerMcq: session.usedMcqAssist,
      usedHintsCount,
      mentalModelAttempts,
      peakErrorRate: Math.max(peakErrorRate, predState.errorRate, session.metrics.errorRate),
      peakLatencyMs: Math.max(
        peakLatencyMs,
        predState.p95Latency,
        Math.round(session.metrics.p99LatencyMs * 0.85)
      ),
      estimatedRevenueImpactUsd: Math.round(estimatedRevenueImpactUsd),
      finalStatus,
    };

    const computed = computeRunScore(
      runTelemetry,
      session.decisions.flatMap((d) => d.tags)
    );

    const deterministicScores = {
      overall: computed.overall,
      diagnostics: computed.diagnostics,
      mitigation: computed.mitigation,
      composure: computed.composure,
      communication: computed.communication,
      grade: computed.grade,
      archetype: computed.archetype,
      tags: computed.tags,
    };

    const rootCauseAnswer =
      submittedRootCause.trim() || explainAnswer.trim() || undefined;

    try {
      const [evalRes, postmortemRes] = await Promise.all([
        fetch("/api/evaluate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            scenarioId: session.scenarioId,
            mode: session.mode,
            candidateName: session.candidateName,
            finalStatus,
            elapsedSec: runTelemetry.elapsedSeconds,
            commandsRun: session.commandsRun,
            cluesDiscovered: session.cluesDiscovered.map((c) => c.label),
            finalMetrics: session.metrics,
            decisions: session.decisions,
            deterministicScores,
            runTelemetry,
          }),
        }),
        fetch("/api/postmortem", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            scenarioId: scenario.id,
            scenarioCode: scenario.code,
            scenarioTitle: scenario.title,
            mode: session.mode,
            candidateName: session.candidateName,
            finalStatus,
            telemetry: runTelemetry,
            timeline: timelineEvents,
            rootCauseAnswer,
            commandsRun: session.commandsRun,
            breakdowns: computed.breakdowns,
            scores: deterministicScores,
          }),
        }).catch(() => null),
      ]);

      if (!evalRes.ok) {
        throw new Error(`Evaluation failed (${evalRes.status})`);
      }

      const evaluation = (await evalRes.json()) as EvaluationResult;
      const postmortemCoaching: PostmortemCoaching | undefined =
        postmortemRes && postmortemRes.ok
          ? ((await postmortemRes.json()) as PostmortemCoaching)
          : undefined;

      const replayId = `og-${Date.now().toString(36)}`;
      const payload: ReplayPayload = {
        id: replayId,
        createdAt: new Date().toISOString(),
        scenarioId: scenario.id,
        scenarioCode: scenario.code,
        scenarioTitle: scenario.title,
        mode: session.mode,
        language,
        candidateName: session.candidateName,
        finalStatus,
        elapsedSec: runTelemetry.elapsedSeconds,
        commandsCount: Math.max(session.commandsRun.length, timelineEvents.length),
        cluesDiscovered: session.cluesDiscovered.map((c) => c.label),
        finalMetrics: session.metrics,
        decisions: session.decisions,
        scores: {
          ...deterministicScores,
          overall: computed.overall,
          grade: computed.grade,
          archetype: evaluation.archetype || computed.archetype,
        },
        telemetry: runTelemetry,
        breakdowns: computed.breakdowns,
        timeline: timelineEvents,
        trajectoryHistory,
        rootCauseAnswer,
        postmortemCoaching,
        evaluation: {
          ...evaluation,
          overallScore: computed.overall,
          grade: computed.grade,
        },
      };

      const saveRes = await saveIncidentRunAction({
        payload,
        finalP95Ms: predState.p95Latency,
        calibrationPoints: predState.calibrationPoints,
      });

      const syncedPayload: ReplayPayload = {
        ...payload,
        id: saveRes.id,
        candidateName: saveRes.handleUsed,
      };
      saveReplayLocally(syncedPayload);

      if (saveRes.savedToSupabase) {
        router.push(`/report/${saveRes.id}`);
      } else {
        const urlPayload: ReplayPayload =
          timelineEvents.length > 14 || trajectoryHistory.length > 14
            ? {
                ...syncedPayload,
                timeline: timelineEvents.slice(-14),
                trajectoryHistory: trajectoryHistory.slice(-14),
              }
            : syncedPayload;
        const encoded = encodeReplayPayload(urlPayload);
        router.push(`/report/${saveRes.id}?data=${encoded}`);
      }
    } catch (err) {
      setEvalError(
        err instanceof Error ? err.message : "Could not generate replay scorecard"
      );
      setEvaluating(false);
    }
  };

  // Automatically persist the user-bound incident_runs row & open /report/[id] upon reaching a terminal node
  useEffect(() => {
    if (isTerminal && !autoSavedTerminalRef.current && !evaluating) {
      autoSavedTerminalRef.current = true;
      void handleGenerateScorecard();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isTerminal]);

  const filteredLogs = useMemo(() => {
    return session.logs.filter((log) => {
      if (logFilter !== "ALL" && log.level !== logFilter) return false;
      if (logSearch.trim()) {
        const q = logSearch.toLowerCase();
        return (
          log.message.toLowerCase().includes(q) ||
          log.service.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [session.logs, logFilter, logSearch]);

  const handleArchitectureNodeClick = (node: TopologyNodeKey) => {
    if (isTerminal) return;
    setLabStarted(true);
    const { command } = getNodeSourceCommand(node, scenario.id);
    void runDirectSandboxCommand(command);
  };

  const selectedLogNode = useMemo<TopologyNodeKey | null>(() => {
    if (!selectedLogId) return null;
    const found = session.logs.find((l) => l.id === selectedLogId);
    return found ? mapLogToTopologyNode(found.service, found.message) : null;
  }, [selectedLogId, session.logs]);

  const highlightedArchitectureNode = hoveredLogNode ?? selectedLogNode;

  const liveBlastPreview = useMemo(() => {
    const activeCmd =
      cliInput.trim() ||
      (pendingAction && pendingAction.kind !== "patch" ? pendingAction.rawInput : "");
    return predictCommandBlastRadius(
      activeCmd,
      scenario.id,
      predState.bottleneckNode
    );
  }, [cliInput, pendingAction, scenario.id, predState.bottleneckNode]);

  const formatClock = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleRunCommand(cliInput);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (session.commandsRun.length === 0) return;
      const nextIdx =
        historyIdx === -1
          ? session.commandsRun.length - 1
          : Math.max(0, historyIdx - 1);
      setHistoryIdx(nextIdx);
      setCliInput(session.commandsRun[nextIdx]);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (historyIdx === -1) return;
      const nextIdx = historyIdx + 1;
      if (nextIdx >= session.commandsRun.length) {
        setHistoryIdx(-1);
        setCliInput("");
      } else {
        setHistoryIdx(nextIdx);
        setCliInput(session.commandsRun[nextIdx]);
      }
    } else if (e.key === "Tab") {
      e.preventDefault();
      const match = currentNode.availableCommands.find((c) =>
        c.command.toLowerCase().startsWith(cliInput.trim().toLowerCase())
      );
      if (match) setCliInput(match.command);
    }
  };

  const sevTag: Record<Severity, { tag: string; cls: string }> = {
    CRITICAL: { tag: "CRIT", cls: "bg-[#FF5A36]/15 text-[#C2381B]" },
    ERROR: { tag: "ERR", cls: "bg-[#FF5A36]/10 text-[#C2381B]" },
    WARN: { tag: "WARN", cls: "bg-amber-100 text-amber-800" },
    INFO: { tag: "INFO", cls: "bg-[#24112B]/5 text-[#24112B]/60" },
  };

  const m = session.metrics;
  const pill = {
    red: "bg-[#FF5A36]/15 text-[#C2381B]",
    amber: "bg-amber-100 text-amber-800",
    green: "bg-[#1F6E58]/12 text-[#1F6E58]",
  };
  const kpis: { label: string; value: string; tone: keyof typeof pill }[] = [
    {
      label: "Errors",
      value: `${predState.errorRate.toFixed(1)}%`,
      tone: predState.errorRate > 15 ? "red" : predState.errorRate > 3 ? "amber" : "green",
    },
    {
      label: "p95 Latency",
      value: `${predState.p95Latency}ms`,
      tone: predState.p95Latency > 1200 ? "red" : predState.p95Latency > 450 ? "amber" : "green",
    },
    {
      label: "Uptime",
      value: `${m.uptimeScore.toFixed(1)}%`,
      tone: m.uptimeScore < 85 ? "red" : m.uptimeScore < 97 ? "amber" : "green",
    },
    {
      label: "Revenue at risk",
      value: `$${m.revenueAtRiskUsd.toLocaleString()}/min`,
      tone:
        m.revenueAtRiskUsd > 5000 ? "red" : m.revenueAtRiskUsd > 500 ? "amber" : "green",
    },
  ];

  const commandRows = currentNode.availableCommands.map((c) => ({
    command: c.command,
    description: c.description,
  }));
  const crisisRows = [
    { command: "help", description: "Lists the commands you can run right now." },
    { command: "status", description: "Shows the current numbers for this incident." },
  ];
  const rowsToShow = session.mode === "guided" ? commandRows : crisisRows;

  const card = "rounded-3xl bg-white shadow-[0_6px_24px_-12px_rgba(36,17,43,0.18)]";

  return (
    <div className="min-h-screen lg:h-screen flex flex-col bg-[#F6F5F9] text-[#24112B] font-sans lg:overflow-hidden">
      {/* Header */}
      <header className="shrink-0 flex flex-wrap items-center justify-between gap-3 px-5 py-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link href="/" className="text-lg font-extrabold tracking-tight">
            offgrid
          </Link>
          <span className="text-[#24112B]/25">/</span>
          <span className="text-sm font-bold truncate">{scenario.title}</span>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
              session.mode === "crisis"
                ? "bg-[#FF5A36]/15 text-[#C2381B]"
                : "bg-[#1F6E58]/12 text-[#1F6E58]"
            }`}
          >
            {session.mode === "crisis" ? "Live crisis" : "Guided"}
          </span>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center rounded-full bg-white p-1 text-xs font-semibold shadow-sm">
            {(Object.keys(LANGUAGE_META) as LanguageCode[]).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => handleLanguageSwitch(code)}
                className={`rounded-full px-3 py-1 transition ${
                  language === code
                    ? "bg-[#24112B] text-white"
                    : "text-[#24112B]/60 hover:text-[#24112B]"
                }`}
              >
                {LANGUAGE_META[code].nativeLabel}
              </button>
            ))}
          </div>
          <span className="rounded-full bg-white px-3 py-1.5 font-mono tabular-nums text-xs font-semibold shadow-sm">
            {formatClock(elapsedSec)}
            {session.mode === "guided" && !labStarted && !isTerminal && (
              <span className="ml-2 text-[#24112B]/50">paused</span>
            )}
            {session.mode === "crisis" && !isTerminal && (
              <span
                className={`ml-2 ${
                  stageRemainingSec <= 20 ? "text-[#C2381B]" : "text-[#24112B]/50"
                }`}
              >
                stage {formatClock(stageRemainingSec)}
              </span>
            )}
          </span>
          <button
            type="button"
            onClick={handleReset}
            className="rounded-full bg-white px-4 py-1.5 text-xs font-semibold shadow-sm hover:bg-[#F3EEFF]"
          >
            Restart
          </button>
        </div>
      </header>

      {/* Status pills */}
      <div className="shrink-0 flex flex-wrap items-center gap-2 px-5 pb-3">
        {kpis.map((k) => (
          <span
            key={k.label}
            className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold ${pill[k.tone]}`}
          >
            {k.label}
            <span className="font-mono tabular-nums font-bold">{k.value}</span>
          </span>
        ))}
        <span className="inline-flex items-center gap-2 rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold shadow-sm">
          Clues found
          <span className="font-mono tabular-nums font-bold">
            {session.cluesDiscovered.length}
          </span>
        </span>
      </div>

      {/* Workspace */}
      <main className="flex-1 min-h-0 grid gap-4 px-5 pb-5 lg:grid-cols-[minmax(300px,28%)_minmax(0,1fr)_minmax(320px,28%)]">
        {/* Left Column: 2 stacked cards — Logs (~55%) on top, Live Topology & Telemetry Curve (~45%) below */}
        <div className="min-h-[520px] lg:min-h-0 flex flex-col gap-4">
          <section className={`${card} flex-[55] min-h-[260px] lg:min-h-0 flex flex-col overflow-hidden`}>
            <div className="px-4 pt-4 pb-2 flex items-center justify-between">
              <h2 className="text-sm font-extrabold">What the system is saying</h2>
              <span className="font-mono tabular-nums text-xs text-[#24112B]/50">
                {filteredLogs.length}
              </span>
            </div>
            <div className="px-4 pb-2 flex items-center gap-1.5 flex-wrap">
              {(["ALL", "CRITICAL", "ERROR", "WARN", "INFO"] as const).map((sev) => (
                <button
                  key={sev}
                  type="button"
                  onClick={() => setLogFilter(sev)}
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition ${
                    logFilter === sev
                      ? "bg-[#24112B] text-white"
                      : "bg-[#F3EEFF] text-[#24112B]/70 hover:bg-[#E8DFFF]"
                  }`}
                >
                  {sev === "ALL" ? "All" : sevTag[sev].tag}
                </button>
              ))}
              <input
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder="Search"
                className="w-20 rounded-full bg-[#F3EEFF] px-3 py-0.5 text-[11px] placeholder:text-[#24112B]/40 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setPlainOn((v) => !v)}
                className={`ml-auto rounded-full px-2.5 py-0.5 text-[11px] font-bold transition ${
                  plainOn
                    ? "bg-[#1F6E58] text-white"
                    : "bg-[#F3EEFF] text-[#24112B]/70 hover:bg-[#E8DFFF]"
                }`}
              >
                Plain English: {plainOn ? "ON" : "OFF"}
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto px-2 pb-2 font-mono text-xs leading-5">
              {filteredLogs.map((log) => (
                <button
                  key={log.id}
                  type="button"
                  onMouseEnter={() =>
                    setHoveredLogNode(mapLogToTopologyNode(log.service, log.message))
                  }
                  onMouseLeave={() => setHoveredLogNode(null)}
                  onClick={() => setSelectedLogId(log.id === selectedLogId ? null : log.id)}
                  className={`w-full text-left rounded-xl px-2 py-1.5 flex gap-2 hover:bg-[#F3EEFF]/60 transition-colors ${
                    selectedLogId === log.id ? "bg-[#F3EEFF] ring-1 ring-[#3898EC]/35" : ""
                  }`}
                >
                  <span className="text-[#24112B]/40 tabular-nums shrink-0">
                    {log.timestamp.split(".")[0]}
                  </span>
                  <span
                    className={`h-4 leading-4 px-1.5 rounded-full text-[10px] font-bold shrink-0 ${
                      sevTag[log.level].cls
                    }`}
                  >
                    {sevTag[log.level].tag}
                  </span>
                  <span className="min-w-0 break-words">
                    <span className="text-[#24112B]/50">{log.service}</span>{" "}
                    <span className="text-[#24112B]">{log.message}</span>
                    {plainOn && log.plain && (
                      <span className="mt-0.5 block font-sans text-xs leading-5 text-[#1F6E58]">
                        {log.plain}
                      </span>
                    )}
                  </span>
                </button>
              ))}
            </div>
          </section>

          <TelemetryCurve
            state={predState}
            lastSummary={lastEvalSummary}
            lastPlainSummary={lastEvalPlainSummary}
            plainEnglish={plainOn}
            highlightedNode={highlightedArchitectureNode}
            blastPreview={liveBlastPreview}
            onNodeClick={handleArchitectureNodeClick}
            className="flex-[50] min-h-[250px] lg:min-h-0"
          />
        </div>

        {/* Center Column: Full-Height Dark CLI Terminal */}
        <section className="min-h-[520px] lg:min-h-0 flex flex-col overflow-hidden rounded-3xl bg-[#18181B] text-zinc-300 shadow-[0_6px_24px_-12px_rgba(36,17,43,0.4)]">
          <div className="shrink-0 h-10 flex items-center justify-between gap-2 px-4 border-b border-white/10 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-mono text-zinc-400">terminal</span>
              {!isTerminal && (
                <button
                  type="button"
                  onClick={() =>
                    setShowCommandHints((v) => {
                      if (!v) setUsedHintsCount((c) => c + 1);
                      return !v;
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold text-zinc-200 hover:bg-white/20 transition"
                >
                  <span>{showCommandHints ? "Hide Command Hints" : "Show Command Hints"}</span>
                  <kbd className="rounded bg-black/40 px-1 py-0.2 font-mono text-[10px] text-zinc-400">
                    h
                  </kbd>
                </button>
              )}
            </div>
            <div className="flex items-center gap-2.5 text-zinc-500">
              <span className="hidden xl:inline">
                Tab to autocomplete | Up/Down history
              </span>
              <button
                type="button"
                onClick={() => setShowShortcutsModal(true)}
                className="inline-flex items-center gap-1 rounded-full bg-white/5 px-2 py-0.5 text-[11px] text-zinc-300 hover:bg-white/15 transition"
                title="Keyboard shortcuts"
              >
                <span>Keys</span>
                <kbd className="rounded bg-black/40 px-1 font-mono text-[10px] text-zinc-300">
                  ?
                </kbd>
              </button>
            </div>
          </div>

          {/* Multi-Step Causal Trajectory Node Graph */}
          <TrajectoryNodeGraph
            nodes={trajectoryHistory}
            variant="terminal"
            className="shrink-0"
          />

          <div
            onClick={() => inputRef.current?.focus()}
            className="terminal-scroll flex-1 min-h-0 overflow-y-auto px-4 py-3 font-mono text-xs leading-5 cursor-text"
          >
            {session.terminalLines.map((line) => (
              <div key={line.id}>
                {(line.text || line.plainText) && (
                  <pre
                    className={`whitespace-pre-wrap break-words mb-1 ${
                      line.type === "input"
                        ? "text-zinc-100"
                        : line.type === "system"
                        ? "text-zinc-500"
                        : line.type === "error"
                        ? "text-red-400"
                        : line.type === "success"
                        ? "text-emerald-300 border-l border-emerald-400/50 pl-2"
                        : "text-zinc-400"
                    }`}
                  >
                    {plainOn && line.plainText ? line.plainText : line.text}
                  </pre>
                )}
                {line.codeBlock && (
                  <TerminalCodeBlockView
                    block={line.codeBlock}
                    disabled={isTerminal}
                    onSaveCode={handleSaveInlineCode}
                  />
                )}
              </div>
            ))}
            <div ref={terminalEndRef} />
          </div>

          {/* Prediction Gate (dynamic, command-aware hypothesis choices) */}
          {pendingAction && activePredictionSet && !isTerminal && (
            <div className="shrink-0 border-t border-amber-400/30 bg-[#22222A] px-4 py-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wide text-amber-300">
                  {plainOn ? activePredictionSet.plainPrompt : activePredictionSet.prompt}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setPendingAction(null);
                    setSelectedPrediction(null);
                    setTimeout(() => inputRef.current?.focus(), 0);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-zinc-100"
                >
                  <span>Cancel</span>
                  <kbd className="rounded bg-black/40 border border-white/10 px-1 font-mono text-[10px]">
                    Esc
                  </kbd>
                </button>
              </div>
              <p className="font-mono text-xs text-zinc-100 truncate">
                {pendingAction.kind === "patch"
                  ? `Apply patch: ${pendingAction.submission.filename}`
                  : pendingAction.label}
              </p>
              <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-1.5">
                {activePredictionSet.choices.map((opt, idx) => {
                  const active = selectedPrediction === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSelectedPrediction(opt.id)}
                      className={`rounded-xl px-2.5 py-2 text-left transition border flex flex-col justify-between ${
                        active
                          ? "border-emerald-400 bg-emerald-500/15 text-white"
                          : "border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10"
                      }`}
                    >
                      <span className="flex items-start justify-between gap-1.5 text-[11px] font-bold leading-4">
                        <span>{plainOn ? opt.plainLabel : opt.label}</span>
                        <kbd className="shrink-0 rounded bg-black/40 border border-white/15 px-1 font-mono text-[10px] text-zinc-300">
                          {idx + 1}
                        </kbd>
                      </span>
                      <span className="block text-[10px] leading-3.5 text-zinc-400 mt-1">
                        {plainOn ? opt.plainSubtext : opt.subtext}
                      </span>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                disabled={!selectedPrediction || executingStep}
                onClick={handleExecuteLockedPrediction}
                className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-emerald-500 px-4 py-2 text-xs font-bold text-black hover:bg-emerald-400 disabled:opacity-40 transition"
              >
                <span>
                  {executingStep
                    ? "Evaluating causal trajectory..."
                    : "Lock Prediction & Execute"}
                </span>
                {!executingStep && (
                  <kbd className="rounded bg-black/15 px-1.5 py-0.5 font-mono text-[10px] font-bold">
                    Enter
                  </kbd>
                )}
              </button>
            </div>
          )}

          {/* Toggleable Command Chips (hidden by default so terminal stays blank & authentic) */}
          {!isTerminal && showCommandHints && !pendingAction && (
            <div className="shrink-0 max-h-[34%] overflow-y-auto border-t border-white/10 px-2 py-2">
              <div className="px-2 pb-1 text-[11px] font-semibold text-zinc-500">
                Command hints (click to queue)
              </div>
              {rowsToShow.map((c) => (
                <button
                  key={c.command}
                  type="button"
                  onClick={() => handleRunCommand(c.command)}
                  className="w-full text-left rounded-xl px-2 py-1.5 hover:bg-white/5"
                >
                  <span className="block font-mono text-xs text-zinc-100">
                    $ {c.command}
                  </span>
                  <span className="block text-[11px] leading-4 text-zinc-500">
                    {c.description}
                  </span>
                </button>
              ))}
            </div>
          )}

          <div className="shrink-0 h-11 flex items-center gap-2 px-4 border-t border-white/10 font-mono text-xs">
            <span className="text-sky-400/80 shrink-0 hidden sm:inline">
              {sandboxCwd.replace(/^\/workspace/, "~")}
            </span>
            <span className="text-emerald-400">$</span>
            <input
              ref={inputRef}
              type="text"
              onFocus={() => setLabStarted(true)}
              disabled={isTerminal || Boolean(pendingAction)}
              value={cliInput}
              onChange={(e) => setCliInput(e.target.value)}
              onKeyDown={handleKeyDown}
              spellCheck={false}
              autoComplete="off"
              placeholder={
                isTerminal
                  ? "incident closed"
                  : pendingAction
                  ? "lock your prediction above (1/2/3/4 + Enter)..."
                  : "type a command (e.g. kubectl get pods, redis-cli info, top, ss -s)"
              }
              className="flex-1 bg-transparent text-zinc-100 caret-emerald-400 placeholder:text-zinc-600 focus:outline-none disabled:opacity-50"
            />
            {!isTerminal && !pendingAction && (
              <span className="hidden sm:inline-flex items-center gap-1 text-[10px] text-zinc-500 shrink-0">
                Press
                <kbd className="rounded bg-white/10 border border-white/10 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">
                  /
                </kbd>
                to focus
              </span>
            )}
          </div>
        </section>

        {/* Action rail */}
        <section className="min-h-0 flex flex-col gap-4 lg:overflow-y-auto">
          {session.mode === "guided" && !isTerminal && stepConcepts && stepConcepts.length > 0 && (
            <div className={`${card} p-4`}>
              <button
                type="button"
                onClick={() => setConceptsOpen((o) => !o)}
                className="w-full flex items-center justify-between text-left"
              >
                <span className="text-sm font-extrabold">
                  Quick Concepts{" "}
                  <span className="font-medium text-[#24112B]/50">
                    (Step {currentNode.stageIndex} · 1 min read)
                  </span>
                </span>
                <span className="rounded-full bg-[#F3EEFF] px-2.5 py-0.5 text-[11px] font-bold">
                  {conceptsOpen ? "Hide" : "Show"}
                </span>
              </button>
              {conceptsOpen && (
                <div className="mt-3 space-y-2">
                  {stepConcepts.map((c) => (
                    <div key={c.term} className="rounded-2xl bg-[#F3EEFF]/70 px-3 py-2">
                      <div className="text-xs font-bold">{c.term}</div>
                      <div className="text-xs leading-5 text-[#24112B]/75">{c.analogy}</div>
                    </div>
                  ))}
                  {!labStarted && (
                    <button
                      type="button"
                      onClick={() => {
                        setLabStarted(true);
                        setConceptsOpen(false);
                      }}
                      className="w-full rounded-full bg-[#24112B] px-4 py-2 text-xs font-bold text-white hover:bg-[#3a1c45]"
                    >
                      Got it, start lab
                    </button>
                  )}
                </div>
              )}
              {!labStarted && (
                <p className="mt-2 text-[11px] text-[#24112B]/50">
                  Timer is paused until you start the lab or use the terminal.
                </p>
              )}
            </div>
          )}
          <div className={`${card} p-5 space-y-3`}>
            <div className="flex items-center justify-between">
              <span className="rounded-full bg-[#F3EEFF] px-3 py-1 text-xs font-bold text-[#24112B]">
                {isTerminal
                  ? "Lab Complete"
                  : `Step ${currentNode.stageIndex} of ${totalSteps}`}
              </span>
              <button
                type="button"
                onClick={() => {
                  const next = !voiceMuted;
                  setVoiceMuted(next);
                  if (next) {
                    voiceController.stop();
                    setVoiceState("idle");
                  }
                }}
                title={voiceMuted ? "Unmute voice" : "Mute voice"}
                className="rounded-full bg-[#F3EEFF] p-1.5 hover:bg-[#E8DFFF]"
              >
                {voiceMuted ? (
                  <VolumeX className="h-3.5 w-3.5" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
            <h2 className="text-lg font-extrabold leading-snug">{currentNode.title}</h2>
            <p className="text-xs text-[#24112B]/60">{currentNode.subtitle}</p>
            {language === "en" && currentNode.plainBrief ? (
              <dl className="space-y-2 text-sm leading-6">
                {(
                  [
                    ["The situation", currentNode.plainBrief.situation],
                    ["The stakes", currentNode.plainBrief.stakes],
                    ...(session.mode === "guided"
                      ? ([["Your first step", currentNode.plainBrief.firstStep]] as const)
                      : []),
                  ] as const
                ).map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-xs font-bold uppercase tracking-wide text-[#24112B]/50">
                      {k}
                    </dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="text-sm leading-6">{currentNode.briefing[language]}</p>
            )}
            <div className="flex items-center gap-2 flex-wrap pt-1">
              {voiceState === "idle" ? (
                <button
                  type="button"
                  disabled={voiceMuted}
                  onClick={() => playBriefing()}
                  title={voiceProviderNote}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#24112B] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#3a1c45] disabled:opacity-40"
                >
                  <Play className="h-3 w-3" /> Listen
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    voiceController.stop();
                    setVoiceState("idle");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#FF5A36] px-4 py-1.5 text-xs font-bold text-white"
                >
                  <Square className="h-3 w-3" />
                  {voiceState === "loading" ? "Loading..." : "Stop"}
                </button>
              )}
              {session.mode === "guided" && !isTerminal && (
                <button
                  type="button"
                  onClick={() =>
                    setShowHint((h) => {
                      if (!h) setUsedHintsCount((c) => c + 1);
                      return !h;
                    })
                  }
                  className="rounded-full bg-[#F3EEFF] px-4 py-1.5 text-xs font-bold hover:bg-[#E8DFFF]"
                >
                  {showHint ? "Hide hint" : "Show Hint"}
                </button>
              )}
            </div>
            {session.mode === "guided" && !isTerminal && showHint && (
              <p className="rounded-2xl bg-[#3898EC]/10 px-3 py-2 text-xs leading-5">
                {currentNode.guidedHint}
              </p>
            )}
          </div>

          {!isTerminal && currentNode.explainBack && (
            <div className={`${card} p-5 space-y-2.5`}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold uppercase tracking-wide text-[#24112B]/60">
                  Check Your Mental Model
                </span>
                {explainResult?.passed && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#1F6E58]/12 px-2.5 py-0.5 text-[11px] font-bold text-[#1F6E58]">
                    <CheckCircle2 className="h-3 w-3" /> Verified
                  </span>
                )}
              </div>
              <p className="text-sm font-bold leading-5">
                Why does this happen?{" "}
                <span className="font-normal text-[#24112B]/80">
                  {currentNode.explainBack.question}
                </span>
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={explainAnswer}
                  disabled={Boolean(explainResult?.passed)}
                  onChange={(e) => setExplainAnswer(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleCheckMentalModel();
                    }
                  }}
                  placeholder={currentNode.explainBack.placeholder}
                  className="flex-1 rounded-full border border-[#24112B]/15 bg-[#F6F5F9] px-3.5 py-2 text-xs placeholder:text-[#24112B]/40 focus:border-[#24112B] focus:outline-none disabled:opacity-60"
                />
                {!explainResult?.passed && (
                  <button
                    type="button"
                    disabled={explainChecking || !explainAnswer.trim()}
                    onClick={handleCheckMentalModel}
                    className="shrink-0 rounded-full bg-[#24112B] px-4 py-2 text-xs font-bold text-white hover:bg-[#3a1c45] disabled:opacity-40 transition"
                  >
                    {explainChecking ? "Checking..." : "Check"}
                  </button>
                )}
              </div>
              {explainResult && (
                <p
                  className={`rounded-2xl px-3 py-2 text-xs leading-5 font-medium ${
                    explainResult.passed
                      ? "bg-[#1F6E58]/10 text-[#1F6E58]"
                      : "bg-[#FF5A36]/10 text-[#C2381B]"
                  }`}
                >
                  {explainResult.feedback}
                </p>
              )}
            </div>
          )}

          {!isTerminal ? (
            <div
              className={`${card} p-5 space-y-3 transition ${
                needsExplainBack ? "opacity-60" : ""
              }`}
            >
              {/* Dual-Mode Resolution Panel Header */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-extrabold">
                    {resolutionMode === "engineer" ? "Engineer Runbook" : "Pick a fix"}
                  </h3>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      session.usedMcqAssist
                        ? "bg-amber-100 text-amber-800"
                        : "bg-[#1F6E58]/12 text-[#1F6E58]"
                    }`}
                  >
                    {session.usedMcqAssist ? "MCQ Assist" : "Independent"}
                  </span>
                </div>

                <div className="inline-flex items-center rounded-full bg-[#F3EEFF] p-0.5 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setResolutionMode("engineer")}
                    className={`rounded-full px-2.5 py-1 transition ${
                      resolutionMode === "engineer"
                        ? "bg-[#24112B] text-white"
                        : "text-[#24112B]/65 hover:text-[#24112B]"
                    }`}
                  >
                    Engineer
                  </button>
                  <button
                    type="button"
                    onClick={() => setResolutionMode("mcq")}
                    className={`rounded-full px-2.5 py-1 transition ${
                      resolutionMode === "mcq"
                        ? "bg-[#24112B] text-white"
                        : "text-[#24112B]/65 hover:text-[#24112B]"
                    }`}
                  >
                    Beginner MCQ
                  </button>
                  <kbd className="mx-1.5 rounded bg-white/80 px-1 py-0.5 font-mono text-[10px] text-[#24112B]/60">
                    m
                  </kbd>
                </div>
              </div>

              {needsExplainBack && (
                <p className="rounded-xl bg-[#F3EEFF] px-3 py-1.5 text-[11px] font-semibold text-[#24112B]/75">
                  Complete the 1-sentence check above to unlock this fix.
                </p>
              )}

              {resolutionMode === "engineer" ? (
                <div className="space-y-3">
                  {/* Progressive Command-Driven Sub-Steps */}
                  {subSteps.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold uppercase tracking-wide text-[#24112B]/50">
                          Progressive Runbook
                        </span>
                        <span className="font-mono text-[#24112B]/55">
                          {completedSubStepIds.length}/{subSteps.length} done
                        </span>
                      </div>

                      <ol className="space-y-2">
                        {subSteps.map((st, idx) => {
                          const isDone = completedSubStepIds.includes(st.id);
                          const isActive = idx === activeSubStepIndex;
                          const isLocked = !isDone && !isActive;
                          const isFreshlyUnlocked = justUnlockedSubStepId === st.id;

                          if (isDone) {
                            return (
                              <li
                                key={st.id}
                                className="rounded-2xl border border-[#1F6E58]/20 bg-[#1F6E58]/8 px-3 py-2.5 transition-all"
                              >
                                <div className="flex items-center gap-2">
                                  <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#1F6E58] text-[11px] font-bold text-white">
                                    ✓
                                  </span>
                                  <span className="text-xs font-bold text-[#1F6E58] line-through opacity-80">
                                    {st.label}
                                  </span>
                                </div>
                                <p className="mt-1 pl-7 text-[11px] leading-4 text-[#24112B]/75">
                                  {st.findingSummary}
                                </p>
                              </li>
                            );
                          }

                          if (isActive) {
                            return (
                              <li
                                key={st.id}
                                className={`rounded-2xl border-2 border-[#24112B] bg-[#F3EEFF]/60 px-3 py-2.5 transition-all ${
                                  isFreshlyUnlocked ? "ring-4 ring-[#1F6E58]/25" : ""
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-2">
                                    <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#24112B] text-[10px] font-bold text-white">
                                      ●
                                    </span>
                                    <span className="text-xs font-extrabold text-[#24112B]">
                                      {st.label}
                                    </span>
                                  </div>
                                  <span className="shrink-0 rounded-full bg-[#24112B] px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white">
                                    Active
                                  </span>
                                </div>
                                <p className="mt-1 pl-7 text-[11px] leading-4 text-[#24112B]/70">
                                  {st.unlockedHint}
                                </p>
                              </li>
                            );
                          }

                          return (
                            <li
                              key={st.id}
                              aria-disabled="true"
                              className="rounded-2xl border border-[#24112B]/8 bg-[#F6F5F9]/70 px-3 py-2.5 opacity-60 transition-all"
                            >
                              <div className="flex items-center gap-2">
                                <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#24112B]/10 text-[#24112B]/50">
                                  <Lock className="h-3 w-3" />
                                </span>
                                <span className="text-xs font-semibold text-[#24112B]/50 blur-[3px] select-none">
                                  {st.label}
                                </span>
                              </div>
                              <p className="mt-1 pl-7 text-[10px] font-medium text-[#24112B]/50">
                                Complete previous sub-step to unlock
                              </p>
                            </li>
                          );
                        })}
                      </ol>
                    </div>
                  )}

                  {/* Show live ConfigPatchEditor once final patch sub-step is unlocked (or if no diagnostic sub-steps remain) */}
                  {currentNode.configPatch &&
                    (!activeSubStep || activeSubStep.isFinalAction) && (
                      <ConfigPatchEditor
                        key={currentNode.id}
                        patch={currentNode.configPatch}
                        disabled={needsExplainBack || Boolean(pendingAction)}
                        onRequestApply={handleRequestPatch}
                      />
                    )}

                  {/* On non-patch steps, once final action sub-step is unlocked, allow CLI command OR explicit commit */}
                  {!currentNode.configPatch &&
                    activeSubStep?.isFinalAction &&
                    (() => {
                      const optimalChoice =
                        currentNode.choices.find((c) => c.isOptimal) ??
                        currentNode.choices[0];
                      return (
                        <div className="rounded-2xl border border-[#24112B]/10 bg-[#F3EEFF]/50 px-3.5 py-3 space-y-2">
                          <p className="text-[11px] leading-4 text-[#24112B]/70">
                            Diagnostics complete. Run your next CLI action in the terminal to auto-advance, or commit your findings below.
                          </p>
                          {optimalChoice && (
                            <button
                              type="button"
                              disabled={needsExplainBack || Boolean(pendingAction)}
                              onClick={() => handleRequestChoice(optimalChoice, false)}
                              className="w-full inline-flex items-center justify-center gap-1.5 rounded-full bg-[#24112B] px-4 py-2 text-xs font-bold text-white hover:bg-[#3a1c45] disabled:opacity-40 transition"
                            >
                              <span>Commit Findings &amp; Advance</span>
                              <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })()}
                </div>
              ) : (
                <div className="space-y-2">
                  {activeSubStep && (
                    <div className="rounded-xl bg-[#F3EEFF] px-3 py-1.5 text-[11px] font-bold text-[#24112B] flex items-center justify-between gap-2">
                      <span>
                        Sub-Step {activeSubStepIndex + 1}/{subSteps.length}: {activeSubStep.label}
                      </span>
                    </div>
                  )}
                  <p className="text-[11px] text-[#24112B]/55">
                    Select an action for the active sub-step to queue into the Prediction Gate.
                  </p>
                  {activeBeginnerOptions.map((opt, i) => {
                    const blocked = Boolean(opt.choiceId && needsExplainBack);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={blocked || Boolean(pendingAction)}
                        onClick={() => handleRequestBeginnerOption(opt)}
                        className="w-full text-left rounded-2xl bg-[#F6F5F9] px-4 py-3 hover:bg-[#F3EEFF] disabled:cursor-not-allowed disabled:opacity-50 transition flex items-start gap-3"
                      >
                        <kbd className="mt-0.5 shrink-0 rounded-lg border border-[#24112B]/15 bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#24112B] shadow-sm">
                          Alt+{i + 1}
                        </kbd>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-bold leading-5">
                            {opt.label}
                          </span>
                          <span className="block text-xs leading-5 text-[#24112B]/65 mt-0.5">
                            {opt.summary}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className={`${card} p-5 space-y-3`}>
              <span
                className={`inline-block rounded-full px-3 py-1 text-xs font-bold ${
                  currentNode.terminalNode?.status === "RESOLVED"
                    ? "bg-[#1F6E58]/12 text-[#1F6E58]"
                    : currentNode.terminalNode?.status === "DEGRADED"
                    ? "bg-amber-100 text-amber-800"
                    : "bg-[#FF5A36]/15 text-[#C2381B]"
                }`}
              >
                {currentNode.terminalNode?.status === "RESOLVED"
                  ? "Fixed"
                  : currentNode.terminalNode?.status === "DEGRADED"
                  ? "Partly fixed"
                  : "Went badly"}
              </span>
              <h3 className="text-lg font-extrabold leading-snug">
                {currentNode.terminalNode?.headline}
              </h3>
              <p className="text-sm leading-6 text-[#24112B]/75">
                {currentNode.terminalNode?.summary}
              </p>
              <p className="rounded-2xl bg-[#F3EEFF] px-4 py-3 text-sm leading-6">
                <span className="font-bold">Takeaway: </span>
                {currentNode.terminalNode?.postmortemKeyTakeaway}
              </p>
              {evalError && (
                <p className="rounded-2xl bg-[#FF5A36]/10 px-3 py-2 text-xs text-[#C2381B]">
                  {evalError}
                </p>
              )}
              <button
                type="button"
                disabled={evaluating}
                onClick={handleGenerateScorecard}
                className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#24112B] px-5 py-3 text-sm font-bold text-white hover:bg-[#3a1c45] disabled:opacity-60"
              >
                {evaluating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Building your result...
                  </>
                ) : (
                  <>
                    See my result <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </div>
          )}
        </section>
      </main>

      {/* Keyboard Shortcuts Cheat-Sheet Modal */}
      {showShortcutsModal && (
        <div
          className="fixed inset-0 z-50 bg-[#24112B]/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowShortcutsModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-[#24112B]">
                Keyboard Shortcuts
              </h3>
              <button
                type="button"
                onClick={() => setShowShortcutsModal(false)}
                className="rounded-full bg-[#F3EEFF] px-2.5 py-1 text-xs font-bold text-[#24112B] hover:bg-[#E8DFFF]"
              >
                Esc
              </button>
            </div>
            <dl className="space-y-2 text-xs">
              {(
                [
                  ["/ or Ctrl+K", "Focus terminal CLI input"],
                  ["1 / 2 / 3", "Select prediction when Prediction Gate is open"],
                  ["Enter", "Lock Prediction & Execute"],
                  ["Esc", "Cancel Prediction Gate & return to terminal"],
                  ["Alt+1 .. Alt+4", "Select mitigation option 1–4 (Beginner MCQ mode)"],
                  ["m", "Toggle Engineer / Beginner MCQ mode"],
                  ["h", "Toggle terminal Command Hints bar"],
                  ["?", "Toggle this shortcuts cheat-sheet"],
                ] as const
              ).map(([keys, desc]) => (
                <div
                  key={keys}
                  className="flex items-center justify-between gap-3 rounded-2xl bg-[#F6F5F9] px-3 py-2"
                >
                  <dt className="text-[#24112B]/80">{desc}</dt>
                  <dd className="shrink-0">
                    <kbd className="rounded-lg border border-[#24112B]/15 bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-[#24112B]">
                      {keys}
                    </kbd>
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      )}
    </div>
  );
}


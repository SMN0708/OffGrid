export type GradeLetter = "S" | "A" | "B" | "C" | "D";

export interface RunTelemetry {
  elapsedSeconds: number;
  targetSlaSeconds: number;
  wrongPredictionsCount: number;
  diagnosticWrongPredictions: number;
  mitigationWrongPredictions: number;
  destructiveActionsCount: number;
  invalidCommandsCount: number;
  usedBeginnerMcq: boolean;
  usedHintsCount: number;
  mentalModelAttempts: number;
  peakErrorRate: number;
  peakLatencyMs?: number;
  estimatedRevenueImpactUsd?: number;
  finalStatus?: "RESOLVED" | "DEGRADED" | "CATASTROPHIC";
}

export interface PillarBreakdowns {
  diagnostics: string;
  mitigation: string;
  composure: string;
  communication: string;
  mttr: string;
}

export interface ComputedRunScore {
  overall: number;
  diagnostics: number;
  mitigation: number;
  composure: number;
  communication: number;
  grade: GradeLetter;
  archetype: string;
  overtimeSeconds: number;
  breakdowns: PillarBreakdowns;
  tags: string[];
}

function clampScore(val: number): number {
  return Math.max(0, Math.min(100, Math.round(val)));
}

export function scoreToGrade(score: number): GradeLetter {
  if (score >= 95) return "S";
  if (score >= 85) return "A";
  if (score >= 70) return "B";
  if (score >= 55) return "C";
  return "D";
}

export function computeRunScore(
  telemetry: RunTelemetry,
  extraTags: string[] = []
): ComputedRunScore {
  const diagWrong = Math.max(0, telemetry.diagnosticWrongPredictions);
  const mitWrong = Math.max(0, telemetry.mitigationWrongPredictions);
  const invalidCmds = Math.max(0, telemetry.invalidCommandsCount);
  const hintsUsed = Math.max(0, telemetry.usedHintsCount);
  const destructive = Math.max(0, telemetry.destructiveActionsCount);
  const mentalTries = Math.max(0, telemetry.mentalModelAttempts);
  const elapsed = Math.max(0, Math.round(telemetry.elapsedSeconds));
  const targetSla = Math.max(30, Math.round(telemetry.targetSlaSeconds || 180));
  const peakErr = Math.max(0, Math.round(telemetry.peakErrorRate * 10) / 10);

  // 1. Diagnostics (25%): 100 - (diagnosticWrongPredictions * 15) - (invalidCommandsCount * 8) - (usedHintsCount * 10)
  const diagnostics = clampScore(
    100 - diagWrong * 15 - invalidCmds * 8 - hintsUsed * 10
  );

  // 2. Mitigation (30%): 100 - (destructiveActionsCount * 25) - (mitigationWrongPredictions * 15) - (usedBeginnerMcq ? 12 : 0)
  const mitigation = clampScore(
    100 - destructive * 25 - mitWrong * 15 - (telemetry.usedBeginnerMcq ? 12 : 0)
  );

  // 3. Composure & MTTR (25%): 100 - 1 pt per 10s over targetSlaSeconds, plus -15 if peakErrorRate > 50%
  const overtimeSeconds = Math.max(0, elapsed - targetSla);
  const overtimePenalty = Math.floor(overtimeSeconds / 10);
  const peakPenalty = peakErr > 50 ? 15 : 0;
  const composure = clampScore(100 - overtimePenalty - peakPenalty);

  // 4. Communication (20%): 100 - Math.max(0, mentalModelAttempts - 1) * 20
  const extraMentalTries = Math.max(0, mentalTries - 1);
  const communication = clampScore(100 - extraMentalTries * 20);

  // Weighted overall score (0–100)
  let overall = clampScore(
    diagnostics * 0.25 +
      mitigation * 0.3 +
      composure * 0.25 +
      communication * 0.2
  );

  if (telemetry.finalStatus === "CATASTROPHIC") {
    overall = Math.min(overall, 44);
  } else if (telemetry.finalStatus === "DEGRADED") {
    overall = Math.min(overall, 74);
  }

  const grade = scoreToGrade(overall);

  // Build concise 1-line deduction breakdowns
  const diagParts: string[] = [];
  if (diagWrong > 0)
    diagParts.push(
      `${diagWrong} wrong prediction${diagWrong === 1 ? "" : "s"} (-${diagWrong * 15})`
    );
  if (invalidCmds > 0)
    diagParts.push(
      `${invalidCmds} invalid cmd${invalidCmds === 1 ? "" : "s"} (-${invalidCmds * 8})`
    );
  if (hintsUsed > 0)
    diagParts.push(
      `${hintsUsed} hint${hintsUsed === 1 ? "" : "s"} (-${hintsUsed * 10})`
    );

  const mitParts: string[] = [];
  if (destructive > 0)
    mitParts.push(
      `${destructive} destructive/wrong-target action${destructive === 1 ? "" : "s"} (-${destructive * 25})`
    );
  if (mitWrong > 0)
    mitParts.push(
      `${mitWrong} wrong prediction${mitWrong === 1 ? "" : "s"} (-${mitWrong * 15})`
    );
  if (telemetry.usedBeginnerMcq) mitParts.push("Beginner MCQ used (-12)");

  const compParts: string[] = [];
  if (overtimeSeconds > 0)
    compParts.push(`+${overtimeSeconds}s overtime (-${overtimePenalty})`);
  if (peakPenalty > 0) compParts.push(`Peak error ${peakErr}% (-15)`);

  const commParts: string[] = [];
  if (extraMentalTries > 0) {
    commParts.push(
      `${mentalTries} mental-model tries (-${extraMentalTries * 20})`
    );
  }

  const mttr =
    overtimeSeconds > 0
      ? `Target SLA: ${targetSla}s (+${overtimeSeconds}s overtime)`
      : `Target SLA: ${targetSla}s (within SLA)`;

  const breakdowns: PillarBreakdowns = {
    diagnostics:
      diagParts.length > 0 ? diagParts.join(" · ") : "Clean CLI diagnostics · 0 deductions",
    mitigation:
      mitParts.length > 0
        ? mitParts.join(" · ")
        : "Zero cascades · Engineer Mode independent",
    composure:
      compParts.length > 0
        ? compParts.join(" · ")
        : `Within ${targetSla}s SLA · Peak error ${peakErr}%`,
    communication:
      commParts.length > 0
        ? commParts.join(" · ")
        : mentalTries > 0
        ? "Passed mental-model check on 1st try"
        : "Clear post-incident reasoning",
    mttr,
  };

  let archetype = "Steady On-Call Responder";
  if (overall >= 95 && !telemetry.usedBeginnerMcq) {
    archetype = "Principal Incident Commander";
  } else if (overall >= 85) {
    archetype = "Data-First Systems Debugger";
  } else if (overall >= 70) {
    archetype = "Resilient Recovery Engineer";
  } else if (destructive > 0 || telemetry.finalStatus === "CATASTROPHIC") {
    archetype = "High-Risk Firefighter (Needs Guardrails)";
  } else {
    archetype = "Developing Incident Responder";
  }

  const tags = Array.from(
    new Set([
      ...extraTags,
      telemetry.usedBeginnerMcq ? "mcq-assisted" : "engineer-independent",
      ...(overtimeSeconds === 0 ? ["within-sla"] : ["sla-overtime"]),
      ...(destructive > 0 ? ["cascade-triggered"] : []),
    ])
  );

  return {
    overall,
    diagnostics,
    mitigation,
    composure,
    communication,
    grade,
    archetype,
    overtimeSeconds,
    breakdowns,
    tags,
  };
}

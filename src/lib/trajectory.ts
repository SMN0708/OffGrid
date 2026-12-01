export type StateDeltaType = "diagnostic" | "recovery" | "cascade";

export type InferenceSource = "hf-lora" | "hf-router" | "deterministic-fallback";

export type EngineSource = "fine-tuned-llm" | "fallback";

export interface TrajectoryNode {
  stepNumber: number;
  command: string;
  hypothesis: string;
  accuracyPct: number;
  p95Ms: number;
  prevP95Ms: number;
  errorRatePct: number;
  prevErrorRatePct: number;
  stateDeltaType: StateDeltaType;
  modelConfidence?: number;
  evaluationReason?: string;
  inferenceSource?: InferenceSource;
  engineSource?: EngineSource;
  modelId?: string;
  elapsedSec?: number;
}

export interface TerminalExecuteRequest {
  scenarioId: string;
  scenarioCode: string;
  scenarioTitle: string;
  incidentContext: string;
  bottleneckNode: "users" | "edge" | "pods" | "cache" | "db";
  trajectoryHistory: TrajectoryNode[];
  p95_ms: number;
  error_rate_pct: number;
  active_connections?: number;
  cli_command: string;
  user_hypothesis: string;
  expected_hypothesis?: string;
  is_config_patch?: boolean;
  is_valid_config_patch?: boolean;
  is_invalid_config_patch?: boolean;
}

export interface TerminalExecuteResponse {
  stdout: string;
  next_p95_ms: number;
  next_error_rate_pct: number;
  accuracy_pct: number;
  model_confidence: number;
  evaluation_reason: string;
  state_delta_type: StateDeltaType;
  engineSource: EngineSource;
  source: InferenceSource;
  model_id: string;
  invalid_target?: boolean;
}

export function classifyStateDeltaType(
  prevP95Ms: number,
  nextP95Ms: number,
  prevErrorRate: number,
  nextErrorRate: number,
  actionKind?: "diagnostic" | "remediation" | "destructive" | "neutral"
): StateDeltaType {
  if (actionKind === "destructive") return "cascade";
  if (actionKind === "remediation") {
    if (nextErrorRate > prevErrorRate + 5 || nextP95Ms > prevP95Ms * 1.25) {
      return "cascade";
    }
    return "recovery";
  }
  if (nextErrorRate > prevErrorRate + 5 || nextP95Ms > prevP95Ms * 1.25) {
    return "cascade";
  }
  if (nextErrorRate < prevErrorRate - 4 || nextP95Ms < prevP95Ms * 0.75) {
    return "recovery";
  }
  return "diagnostic";
}

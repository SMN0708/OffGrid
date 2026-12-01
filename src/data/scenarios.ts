export type LanguageCode = "en" | "hi" | "kn";
export type SimulationMode = "guided" | "crisis";
export type Severity = "INFO" | "WARN" | "ERROR" | "CRITICAL";

export interface MetricSnapshot {
  errorRate: number; // percentage 0 - 100
  p99LatencyMs: number;
  uptimeScore: number; // percentage 0 - 100
  revenueAtRiskUsd: number; // $/min
  activeConnections: number;
}

export interface LogEntry {
  id: string;
  timestamp: string;
  service: string;
  level: Severity;
  message: string;
  highlight?: boolean;
  plain?: string; // one-sentence plain-English translation
}

export interface TerminalCommandDef {
  command: string;
  aliases?: string[];
  description: string;
  output: string[];
  unlocksClue?: {
    id: string;
    label: string;
    detail: string;
  };
  logInjection?: LogEntry[];
}

export interface BranchChoice {
  id: string;
  label: string;
  commandEquivalent: string;
  impactSummary: string;
  riskLevel: "low" | "medium" | "high";
  nextNodeId: string;
  metricDelta: Partial<MetricSnapshot>;
  scoreDelta: {
    diagnostics: number;
    mitigation: number;
    composure: number;
    communication: number;
  };
  tags: string[];
  isOptimal?: boolean;
  outcomeNote: string;
}

export interface TerminalResolution {
  status: "RESOLVED" | "DEGRADED" | "CATASTROPHIC";
  headline: string;
  summary: string;
  postmortemKeyTakeaway: string;
}

export interface ConceptItem {
  term: string;
  analogy: string;
}

export interface ScenarioNode {
  id: string;
  stageIndex: number;
  title: string;
  subtitle: string;
  timeBudgetSec: number;
  briefing: Record<LanguageCode, string>;
  guidedHint: string;
  concepts?: ConceptItem[];
  logs: LogEntry[];
  metrics: MetricSnapshot;
  availableCommands: TerminalCommandDef[];
  choices: BranchChoice[];
  terminalNode?: TerminalResolution;
  plainBrief?: { situation: string; stakes: string; firstStep: string };
}

export type ScenarioStep = ScenarioNode;

export interface ScenarioDefinition {
  id: string;
  code: string;
  title: string;
  companyContext: string;
  difficulty: "P1 Critical" | "P0 Catastrophic";
  estimatedMinutes: number;
  totalSteps: number;
  stack: string[];
  concepts?: ConceptItem[];
  startNodeId: string;
  nodes: Record<string, ScenarioNode>;
}

export interface TerminalLine {
  id: string;
  type: "input" | "output" | "system" | "error" | "success";
  text: string;
  timestamp: string;
}

export interface DecisionRecord {
  nodeId: string;
  nodeTitle: string;
  choiceId: string;
  choiceLabel: string;
  commandEquivalent: string;
  riskLevel: "low" | "medium" | "high";
  isOptimal: boolean;
  elapsedAtDecisionSec: number;
  cluesBeforeDecision: string[];
  outcomeNote: string;
  tags: string[];
  metricsAfter: MetricSnapshot;
}

export interface SimulationSession {
  scenarioId: string;
  mode: SimulationMode;
  language: LanguageCode;
  candidateName: string;
  currentNodeId: string;
  metrics: MetricSnapshot;
  logs: LogEntry[];
  terminalLines: TerminalLine[];
  commandsRun: string[];
  cluesDiscovered: { id: string; label: string; detail: string }[];
  decisions: DecisionRecord[];
  scoreAccumulator: {
    diagnostics: number;
    mitigation: number;
    composure: number;
    communication: number;
  };
  startedAt: number;
  completedAt?: number;
  status: "ACTIVE" | "RESOLVED" | "DEGRADED" | "CATASTROPHIC";
}

export interface DeterministicScoreSummary {
  overall: number;
  diagnostics: number;
  mitigation: number;
  composure: number;
  communication: number;
  grade: "S" | "A+" | "A" | "B+" | "B" | "C";
  archetype: string;
  tags: string[];
}

export const LANGUAGE_META: Record<
  LanguageCode,
  { label: string; nativeLabel: string; bcp47: string; voiceHint: string }
> = {
  en: {
    label: "English",
    nativeLabel: "English",
    bcp47: "en-IN",
    voiceHint: "Incident Commander (EN)",
  },
  hi: {
    label: "Hindi",
    nativeLabel: "हिन्दी",
    bcp47: "hi-IN",
    voiceHint: "Incident Commander (HI)",
  },
  kn: {
    label: "Kannada",
    nativeLabel: "ಕನ್ನಡ",
    bcp47: "kn-IN",
    voiceHint: "Incident Commander (KN)",
  },
};

export const SCENARIOS: Record<string, ScenarioDefinition> = {
  "pay-409": {
    id: "pay-409",
    code: "INC-PAY-409",
    title: "Peak-Hour UPI Payment Slowdown",
    companyContext: "FinPulse Payments — Bengaluru servers",
    difficulty: "P0 Catastrophic",
    estimatedMinutes: 6,
    totalSteps: 5,
    stack: ["Kubernetes", "Redis Cache", "PostgreSQL", "Go Checkout API", "Envoy"],
    concepts: [
      {
        term: "Pod",
        analogy:
          "An individual copy of our payment server. Running multiple pods shares the load.",
      },
      {
        term: "Redis Cache",
        analogy:
          "A fast temporary notepad that checks if a payment was already processed.",
      },
      {
        term: "Connection Pool",
        analogy:
          "500 checkout lanes—when all 500 are full, new payments wait until they time out.",
      },
    ],
    startNodeId: "stage-1-triage",
    nodes: {
      "stage-1-triage": {
        id: "stage-1-triage",
        stageIndex: 1,
        title: "Triage & Blast Radius",
        subtitle:
          "9:14 PM · Festival sale traffic is 4x higher than normal. 38% of UPI payments are failing.",
        timeBudgetSec: 90,
        concepts: [
          {
            term: "Pod",
            analogy:
              "An individual copy of our payment server. If pods show Running with 0 restarts, the servers haven't crashed.",
          },
          {
            term: "Latency p95",
            analogy:
              "The response time for the slowest 5% of queries. A low p95 (like 18ms) means the database is answering quickly.",
          },
          {
            term: "Postgres Primary",
            analogy:
              "Our main database where final payment records are stored. Checking it early rules out a database outage.",
          },
        ],
        plainBrief: {
          situation:
            "Shoppers are seeing slow UPI checkouts and 503 errors—38% of payments are failing.",
          stakes:
            "Restarting servers or scaling the database blindly wastes time and can make the traffic jam worse.",
          firstStep:
            "Run `kubectl get pods` and `pg_stat_activity --summary` to check whether the payment servers or Postgres database are failing.",
        },
        briefing: {
          en: "Step 1: Triage and blast radius. Shoppers are seeing 503 checkout errors and 38 percent of UPI payments are failing. Before restarting anything, run kubectl get pods and pg_stat_activity --summary to see if the payment pods or Postgres primary database are healthy.",
          hi: "चरण 1: ट्राइएज। बेंगलुरु चेकआउट क्लस्टर में 38 प्रतिशत UPI पेमेंट फेल हो रहे हैं। पॉड्स को रीस्टार्ट करने से पहले `kubectl get pods` और `pg_stat_activity --summary` चलाकर पॉड्स और Postgres डेटाबेस की सेहत जांचें।",
          kn: "ಹಂತ 1: ಟ್ರಯಾಜ್. ಬೆಂಗಳೂರು ಚೆಕ್‌ಔಟ್ ಕ್ಲಸ್ಟರ್‌ನಲ್ಲಿ ಶೇಕಡಾ 38 UPI ಪಾವತಿಗಳು ವಿಫಲವಾಗುತ್ತಿವೆ. ಪಾಡ್‌ಗಳನ್ನು ರೀಸ್ಟಾರ್ಟ್ ಮಾಡುವ ಮೊದಲು `kubectl get pods` ಮತ್ತು `pg_stat_activity --summary` ರನ್ ಮಾಡಿ ಪರಿಶೀಲಿಸಿ.",
        },
        guidedHint:
          "Run `kubectl get pods` and `pg_stat_activity --summary` first. You'll see Postgres is healthy and the real heat is on `redis-idempotency-0`.",
        metrics: {
          errorRate: 38.4,
          p99LatencyMs: 4420,
          uptimeScore: 61.6,
          revenueAtRiskUsd: 14200,
          activeConnections: 9980,
        },
        logs: [
          {
            id: "l1",
            timestamp: "21:14:02.114",
            service: "envoy-edge",
            level: "ERROR",
            message:
              "upstream connect error or disconnect/reset before headers. reset reason: overflow (checkout-api:8080)",
            plain:
              "The front-door proxy gave up because too many payment requests were backed up waiting for checkout.",
            highlight: true,
          },
          {
            id: "l2",
            timestamp: "21:14:03.402",
            service: "checkout-api-7f9b",
            level: "CRITICAL",
            message:
              "redis.PoolTimeout: connection pool exhausted (active=500/500, waiters=1842) key=idemp:upi:*",
            plain:
              "All 500 Redis connection lanes are full and 1,842 payments are stuck waiting until they time out.",
            highlight: true,
          },
          {
            id: "l3",
            timestamp: "21:14:04.019",
            service: "checkout-api-3c2a",
            level: "WARN",
            message:
              "retry-middleware: retrying UPI ledger lock attempt=4/5 backoff=50ms (jitter=disabled)",
            plain:
              "Failed payments keep retrying immediately with no pause, piling even more traffic onto the system.",
          },
          {
            id: "l4",
            timestamp: "21:14:05.880",
            service: "pg-primary-01",
            level: "INFO",
            message: "connection utilization 44% (220/500), query p95=18ms — healthy",
            plain:
              "The main Postgres database is healthy: under half full and answering queries in 18ms.",
          },
        ],
        availableCommands: [
          {
            command: "kubectl get pods",
            aliases: ["k get pods", "kubectl get po"],
            description: "Check whether checkout servers and Redis pods are running or crashing.",
            output: [
              "NAME                            READY   STATUS    RESTARTS   CPU    MEM",
              "checkout-api-7f9b8d4c6-2x8kl    1/1     Running   0          94%    612Mi",
              "checkout-api-7f9b8d4c6-3c2am    1/1     Running   0          96%    640Mi",
              "checkout-api-7f9b8d4c6-9q1pz    1/1     Running   0          92%    598Mi",
              "redis-idempotency-0             1/1     Running   0          99%    1.9Gi",
              "NOTE: All pods are Running (0 crashes). CPU saturation is concentrated on redis-idempotency-0.",
            ],
            unlocksClue: {
              id: "clue-pods-healthy",
              label: "Pods Alive — Redis at 99% CPU",
              detail:
                "Checkout pods haven't crashed; the bottleneck is concentrated on redis-idempotency-0.",
            },
          },
          {
            command: "pg_stat_activity --summary",
            aliases: ["pg_stat_activity", "psql"],
            description: "Check whether the Postgres primary database is slow or locked up.",
            output: [
              "db_role=primary  active_conns=220/500 (44%)  blocked_locks=0",
              "query_latency_p95=18ms  replication_lag=12ms",
              "STATUS: Postgres primary is healthy and NOT the bottleneck.",
            ],
            unlocksClue: {
              id: "clue-pg-healthy",
              label: "Postgres Primary Healthy (p95 18ms)",
              detail:
                "Database has zero blocked locks and 18ms p95 latency—no need to touch Postgres.",
            },
          },
        ],
        choices: [
          {
            id: "c1-inspect-redis",
            label: "Rule out Postgres & investigate the Redis cache pool next",
            commandEquivalent: "redis-cli ping && echo 'switching focus to redis-idempotency-0'",
            impactSummary:
              "Moves to Step 2 to inspect why Redis is pegged at 99% CPU and exhausting the 500-lane pool.",
            riskLevel: "low",
            nextNodeId: "stage-2-redis-pool",
            metricDelta: { errorRate: 0, p99LatencyMs: 0, uptimeScore: 0 },
            scoreDelta: { diagnostics: 20, mitigation: 18, composure: 18, communication: 18 },
            tags: ["triage-first", "ruled-out-db"],
            isOptimal: true,
            outcomeNote:
              "Good triage: pods are alive and Postgres is healthy, so you focused directly on Redis.",
          },
          {
            id: "c1-restart-pods",
            label: "Force a rolling restart of all checkout-api pods right now",
            commandEquivalent: "kubectl rollout restart deployment/checkout-api",
            impactSummary:
              "Fresh pods still run the same code and reconnect all at once, making Redis saturation worse.",
            riskLevel: "high",
            nextNodeId: "stage-2-thundering-herd",
            metricDelta: {
              errorRate: 14.5,
              p99LatencyMs: 1950,
              uptimeScore: -14.5,
              revenueAtRiskUsd: 9200,
              activeConnections: 1900,
            },
            scoreDelta: { diagnostics: 4, mitigation: 2, composure: 6, communication: 8 },
            tags: ["blind-restart", "thundering-herd"],
            isOptimal: false,
            outcomeNote:
              "Restarting pods before checking Redis caused a reconnect stampede and pushed errors past 52%.",
          },
          {
            id: "c1-failover-pg",
            label: "Fail over Postgres primary to a bigger database instance",
            commandEquivalent: "rds-ctl failover --cluster=pg-primary-01 --class=r6g.8xlarge",
            impactSummary:
              "Causes a 60-second write blackout even though Postgres was already healthy at 18ms p95.",
            riskLevel: "high",
            nextNodeId: "stage-2-redis-pool",
            metricDelta: {
              errorRate: 8.0,
              p99LatencyMs: 900,
              uptimeScore: -8.0,
              revenueAtRiskUsd: 4500,
            },
            scoreDelta: { diagnostics: 4, mitigation: 4, composure: 6, communication: 8 },
            tags: ["unnecessary-db-failover"],
            isOptimal: false,
            outcomeNote:
              "Postgres failover paused writes for 60 seconds without fixing the Redis bottleneck.",
          },
        ],
      },

      "stage-2-redis-pool": {
        id: "stage-2-redis-pool",
        stageIndex: 2,
        title: "Cache Pool Bottleneck",
        subtitle:
          "9:15 PM · Redis is at 99% CPU and checkout logs show `redis.PoolTimeout (500/500)`.",
        timeBudgetSec: 90,
        concepts: [
          {
            term: "Redis Cache",
            analogy:
              "A fast temporary notepad that checks if a payment was already processed so nobody is charged twice.",
          },
          {
            term: "Connection Pool (500/500)",
            analogy:
              "500 checkout lanes connecting our app to Redis—when all 500 are full, new payments have to wait in line.",
          },
          {
            term: "Pool Timeout",
            analogy:
              "When a waiting payment runs out of patience before a lane opens up, failing with a 503 error.",
          },
        ],
        plainBrief: {
          situation:
            "Every checkout server is waiting on Redis, and all 500 connection pool lanes are jammed.",
          stakes:
            "Turning off the Redis check speeds things up, but shoppers who retry will get double-charged.",
          firstStep:
            "Run `redis-cli info clients` to inspect connected clients and see what slow command is freezing Redis.",
        },
        briefing: {
          en: "Step 2: Cache pool bottleneck. All 500 Redis connection lanes are full and payments are timing out. Run redis-cli info clients to see how many clients are blocked and which command is freezing Redis.",
          hi: "चरण 2: कैश पूल बॉटलनेक। Redis के सभी 500 कनेक्शन लेन भरे हैं। `redis-cli info clients` चलाकर देखें कि कौन सा कमांड Redis को धीमा कर रहा है।",
          kn: "ಹಂತ 2: ಕ್ಯಾಶ್ ಪೂಲ್ ಅಡಚಣೆ. ಎಲ್ಲಾ 500 Redis ಕನೆಕ್ಷನ್ ಲೇನ್‌ಗಳು ತುಂಬಿವೆ. `redis-cli info clients` ರನ್ ಮಾಡಿ ಯಾವ ಕಮಾಂಡ್ Redis ಅನ್ನು ನಿಧಾನಗೊಳಿಸುತ್ತಿದೆ ಎಂದು ನೋಡಿ.",
        },
        guidedHint:
          "Run `redis-cli info clients` in the terminal—look at the `# Slowlog Top Entry` line at the bottom of its output.",
        metrics: {
          errorRate: 38.4,
          p99LatencyMs: 4420,
          uptimeScore: 61.6,
          revenueAtRiskUsd: 14200,
          activeConnections: 9980,
        },
        logs: [
          {
            id: "l2-pool",
            timestamp: "21:15:01.210",
            service: "checkout-api-7f9b",
            level: "CRITICAL",
            message:
              "redis.PoolTimeout: 500/500 connections in use; avg wait=3890ms on redis-idempotency-0",
            plain:
              "Every single Redis lane is busy, so new payments sit waiting nearly 4 seconds before failing.",
            highlight: true,
          },
        ],
        availableCommands: [
          {
            command: "redis-cli info clients",
            aliases: ["redis info", "redis-cli"],
            description: "Inspect active Redis clients, blocked waiters, and the slowest command.",
            output: [
              "# Clients",
              "connected_clients:9980",
              "maxclients:10000",
              "blocked_clients:1842",
              "# Slowlog Top Entry",
              "1) (integer) 48219  duration_us=184200  cmd='KEYS idemp:upi:*'",
              "WARNING: Slow wildcard `KEYS idemp:upi:*` running 310 req/sec is blocking Redis's single thread!",
            ],
            unlocksClue: {
              id: "clue-redis-keys",
              label: "Wildcard KEYS Command Freezing Redis",
              detail:
                "checkout-api is running `KEYS idemp:upi:*` 310 times/sec, taking 184ms each and blocking all other requests.",
            },
            logInjection: [
              {
                id: "l-inj-1",
                timestamp: "21:15:19.004",
                service: "redis-idempotency-0",
                level: "CRITICAL",
                message:
                  "SLOWLOG: command `KEYS idemp:upi:*` took 184ms scanning 412,900 keys",
                plain:
                  "One Redis search took 184ms because it scanned all 412,900 payment keys, freezing everyone else.",
                highlight: true,
              },
            ],
          },
        ],
        choices: [
          {
            id: "c2-check-diff",
            label: "Check the latest code deploy to see where `KEYS idemp:upi:*` came from",
            commandEquivalent: "git log -1 --oneline",
            impactSummary:
              "Moves to Step 3 to inspect the recent release diff before touching production.",
            riskLevel: "low",
            nextNodeId: "stage-3-code-diff",
            metricDelta: { errorRate: 0, p99LatencyMs: 0 },
            scoreDelta: { diagnostics: 20, mitigation: 18, composure: 18, communication: 18 },
            tags: ["redis-slowlog", "root-cause-first"],
            isOptimal: true,
            outcomeNote:
              "You spotted the `KEYS idemp:upi:*` slowlog entry and went straight to the recent code diff.",
          },
          {
            id: "c2-bypass-idempotency",
            label: "Turn off the duplicate-payment Redis check to relieve load",
            commandEquivalent: "curl -X POST http://flags.internal/v1/upi_idempotency=off",
            impactSummary:
              "Drops Redis load right away, but retrying shoppers immediately get charged twice.",
            riskLevel: "high",
            nextNodeId: "stage-3-duplicate-debits",
            metricDelta: {
              errorRate: -18.0,
              p99LatencyMs: -2200,
              uptimeScore: 10.0,
              revenueAtRiskUsd: 18000,
            },
            scoreDelta: { diagnostics: 6, mitigation: 0, composure: 4, communication: 6 },
            tags: ["disabled-safety-guard", "duplicate-debits"],
            isOptimal: false,
            outcomeNote:
              "Latency dropped, but turning off duplicate-payment checks triggered 184 double charges in 40 seconds!",
          },
        ],
      },

      "stage-2-thundering-herd": {
        id: "stage-2-thundering-herd",
        stageIndex: 2,
        title: "Recovering from Restart Stampede",
        subtitle:
          "9:15 PM · Restarting pods made saturation worse. Error rate climbed to 52.9%.",
        timeBudgetSec: 75,
        concepts: [
          {
            term: "Redis Cache",
            analogy:
              "A fast temporary notepad that checks if a payment was already processed.",
          },
          {
            term: "Connection Pool (500/500)",
            analogy:
              "500 checkout lanes—restarting all pods caused every pod to open new lanes at the exact same instant.",
          },
          {
            term: "Pool Timeout",
            analogy:
              "Payments timing out because Redis hit its 10,000 max client limit.",
          },
        ],
        plainBrief: {
          situation:
            "Restarting pods caused 12 new servers to slam Redis at once, pushing errors to 52.9%.",
          stakes:
            "Wiping Redis (`FLUSHALL`) would delete live payment records and cause mass double charges.",
          firstStep:
            "Run `redis-cli info clients` to confirm the slow `KEYS` command is still choking Redis, then check the recent code diff.",
        },
        briefing: {
          en: "Step 2: Restarting pods made things worse and errors are past 52 percent. Run redis-cli info clients to see what is blocking Redis, then inspect the recent code change.",
          hi: "चरण 2: पॉड्स रीस्टार्ट करने से एरर 52 प्रतिशत पार हो गए हैं। `redis-cli info clients` चलाकर असली कारण देखें और फिर हाल का कोड डिफ़ जांचें।",
          kn: "ಹಂತ 2: ಪಾಡ್ ರೀಸ್ಟಾರ್ಟ್ ಮಾಡಿದ ನಂತರ ದೋಷಗಳು ಶೇಕಡಾ 52 ದಾಟಿವೆ. `redis-cli info clients` ರನ್ ಮಾಡಿ ನಿಜವಾದ ಕಾರಣ ನೋಡಿ.",
        },
        guidedHint:
          "Run `redis-cli info clients`, then move to Step 3 to inspect the recent commit with `git diff HEAD~1`.",
        metrics: {
          errorRate: 52.9,
          p99LatencyMs: 6370,
          uptimeScore: 47.1,
          revenueAtRiskUsd: 23400,
          activeConnections: 10000,
        },
        logs: [
          {
            id: "l-herd-1",
            timestamp: "21:15:12.400",
            service: "checkout-api-9q1p",
            level: "CRITICAL",
            message:
              "pod-restart-storm: 12 fresh pods opened 6,000 connections simultaneously; maxclients=10000 reached",
            plain:
              "Restarting made 12 new servers connect to Redis all at once, using up every connection slot.",
            highlight: true,
          },
        ],
        availableCommands: [
          {
            command: "redis-cli info clients",
            aliases: ["redis info", "redis-cli"],
            description: "Inspect Redis active clients and see why it's still blocked.",
            output: [
              "connected_clients:10000 / maxclients:10000 (SATURATED)",
              "blocked_clients:2640",
              "SLOWLOG: cmd='KEYS idemp:upi:*' duration_us=212000",
            ],
            unlocksClue: {
              id: "clue-redis-keys",
              label: "Wildcard KEYS Command Freezing Redis",
              detail:
                "Even after restarting pods, `KEYS idemp:upi:*` is still flooding Redis.",
            },
          },
        ],
        choices: [
          {
            id: "c2h-check-diff",
            label: "Stop restarting and inspect the recent code deploy (`git diff`)",
            commandEquivalent: "git log -1 --oneline",
            impactSummary: "Moves to Step 3 so you can verify the buggy commit and roll back cleanly.",
            riskLevel: "low",
            nextNodeId: "stage-3-code-diff",
            metricDelta: { errorRate: -4.0, p99LatencyMs: -600, uptimeScore: 4.0 },
            scoreDelta: { diagnostics: 16, mitigation: 14, composure: 16, communication: 14 },
            tags: ["course-correction"],
            isOptimal: true,
            outcomeNote: "Good recovery—you stopped restarting and moved to inspect the code diff.",
          },
          {
            id: "c2h-flushall",
            label: "Run `redis-cli FLUSHALL` to wipe Redis memory and free connections",
            commandEquivalent: "redis-cli FLUSHALL",
            impactSummary:
              "Erases every live payment receipt during peak traffic, causing mass double charges.",
            riskLevel: "high",
            nextNodeId: "terminal-catastrophic",
            metricDelta: { errorRate: 25, revenueAtRiskUsd: 55000 },
            scoreDelta: { diagnostics: 0, mitigation: -15, composure: 0, communication: 0 },
            tags: ["destructive-command", "data-loss"],
            isOptimal: false,
            outcomeNote:
              "FLUSHALL erased 412k active payment keys mid-outage, triggering mass double charges.",
          },
        ],
      },

      "stage-3-code-diff": {
        id: "stage-3-code-diff",
        stageIndex: 3,
        title: "Code Regression Diff",
        subtitle:
          "9:16 PM · Release v2.18.4 shipped 12 minutes ago—right before checkout slowed down.",
        timeBudgetSec: 90,
        concepts: [
          {
            term: "Idempotency Key",
            analogy:
              "A unique receipt ID for each payment attempt. Checking it guarantees a shopper is never charged twice if they tap Pay again.",
          },
          {
            term: "Wildcard KEYS Scan",
            analogy:
              "Asking Redis to search every single payment key (`idemp:upi:*`) one by one instead of looking up one exact receipt—freezing Redis for everyone else.",
          },
        ],
        plainBrief: {
          situation:
            "You confirmed `KEYS idemp:upi:*` is blocking Redis, and a new release (v2.18.4) went live 12 minutes ago.",
          stakes:
            "Confirming the exact buggy line proves a rollback will fix the outage safely.",
          firstStep:
            "Run `git diff HEAD~1` in the terminal to inspect what v2.18.4 changed.",
        },
        briefing: {
          en: "Step 3: Code regression diff. Release 2.18.4 was deployed 12 minutes ago, right before the slowdown started. Run git diff HEAD~1 to see the exact line that introduced the slow wildcard KEYS scan.",
          hi: "चरण 3: कोड डिफ़ जांच। 12 मिनट पहले रिलीज़ v2.18.4 डिप्लॉय हुई थी। `git diff HEAD~1` चलाकर देखें कि धीमा `KEYS` स्कैन किस बदलाव से आया।",
          kn: "ಹಂತ 3: ಕೋಡ್ ಬದಲಾವಣೆ ಪರಿಶೀಲನೆ. 12 ನಿಮಿಷಗಳ ಹಿಂದೆ v2.18.4 ಬಿಡುಗಡೆಯಾಗಿದೆ. `git diff HEAD~1` ರನ್ ಮಾಡಿ ನಿಧಾನವಾದ `KEYS` ಸ್ಕ್ಯಾನ್ ಎಲ್ಲಿಂದ ಬಂತು ಎಂದು ನೋಡಿ.",
        },
        guidedHint:
          "Run `git diff HEAD~1` to confirm v2.18.4 replaced fast `Exists` with slow `Keys(\"idemp:upi:*\")`.",
        metrics: {
          errorRate: 38.4,
          p99LatencyMs: 4420,
          uptimeScore: 61.6,
          revenueAtRiskUsd: 14200,
          activeConnections: 9980,
        },
        logs: [
          {
            id: "l3-deploy",
            timestamp: "21:02:11.000",
            service: "deploy-bot",
            level: "INFO",
            message:
              "deployed checkout-api v2.18.4 (commit 8a4f21c) — feat(upi): duplicate-charge guard",
            plain:
              "A new version of checkout (v2.18.4) was shipped 12 minutes ago, right before errors began.",
          },
        ],
        availableCommands: [
          {
            command: "git diff HEAD~1",
            aliases: ["cat deploy.diff", "git log -1 -p"],
            description: "View the exact code lines changed in release v2.18.4.",
            output: [
              "commit 8a4f21c (12m ago) — feat(upi): duplicate-charge guard v2.18.4",
              "--- a/internal/upi/idempotency.go",
              "+++ b/internal/upi/idempotency.go",
              "- exists, err := rdb.Exists(ctx, \"idemp:upi:\" + txnID).Result()",
              "+ // scan matching prefix for partial retries",
              "+ keys, err := rdb.Keys(ctx, \"idemp:upi:*\").Result()",
              "+ retryCfg.MaxRetries = 5 // jitter accidentally removed",
            ],
            unlocksClue: {
              id: "clue-bad-deploy",
              label: "Buggy Commit 8a4f21c Found",
              detail:
                "v2.18.4 swapped fast O(1) EXISTS for a full-table O(N) KEYS scan and removed retry jitter.",
            },
          },
        ],
        choices: [
          {
            id: "c3-prep-rollback",
            label: "Confirm v2.18.4 is the root cause & move to rollback mitigation",
            commandEquivalent: "kubectl rollout history deployment/checkout-api",
            impactSummary:
              "Moves to Step 4 to safely roll back to v2.18.3 without losing payment protection.",
            riskLevel: "low",
            nextNodeId: "stage-4-mitigation",
            metricDelta: { errorRate: 0, p99LatencyMs: 0 },
            scoreDelta: { diagnostics: 20, mitigation: 18, composure: 18, communication: 18 },
            tags: ["git-diff-verified", "root-cause-confirmed"],
            isOptimal: true,
            outcomeNote:
              "Root cause confirmed in commit 8a4f21c: revision 41 (v2.18.3) is ready for rollback.",
          },
          {
            id: "c3-flushall",
            label: "Wipe Redis with `redis-cli FLUSHALL` to make `KEYS` scan faster",
            commandEquivalent: "redis-cli FLUSHALL",
            impactSummary:
              "Deletes every active payment key in Redis, causing widespread duplicate charges.",
            riskLevel: "high",
            nextNodeId: "terminal-catastrophic",
            metricDelta: { errorRate: 30, revenueAtRiskUsd: 60000 },
            scoreDelta: { diagnostics: 0, mitigation: -20, composure: 0, communication: 0 },
            tags: ["destructive-command", "data-loss"],
            isOptimal: false,
            outcomeNote:
              "FLUSHALL erased 412,900 live payment keys and triggered an emergency payment gateway halt.",
          },
        ],
      },

      "stage-3-duplicate-debits": {
        id: "stage-3-duplicate-debits",
        stageIndex: 3,
        title: "Containing Duplicate Charges",
        subtitle:
          "9:16 PM · Turning off idempotency caused 184 double UPI charges in 40 seconds.",
        timeBudgetSec: 75,
        concepts: [
          {
            term: "Idempotency Key",
            analogy:
              "The receipt check you just disabled—without it, every retried tap charges the customer again.",
          },
          {
            term: "Wildcard KEYS Scan",
            analogy:
              "The slow search in v2.18.4 that caused the outage in the first place.",
          },
        ],
        plainBrief: {
          situation:
            "Disabling the duplicate-payment check caused 184 shoppers to be charged twice.",
          stakes:
            "Leaving the check off will trigger an automatic gateway shutdown and regulator penalties.",
          firstStep:
            "Run `git diff HEAD~1` to verify the v2.18.4 bug, then re-enable the check and move to rollback.",
        },
        briefing: {
          en: "Step 3: Duplicate charges detected! 184 shoppers were charged twice after turning off idempotency. Run git diff HEAD~1, re-enable the check, and prepare to roll back v2.18.4 immediately.",
          hi: "चरण 3: डुप्लिकेट चार्ज अलर्ट! इडेम्पोटेंसी बंद करने से 184 ग्राहकों से दो बार पैसे कट गए। `git diff HEAD~1` चलाएं और तुरंत चेक वापस चालू करें।",
          kn: "ಹಂತ 3: ಡಬಲ್ ಚಾರ್ಜ್ ಎಚ್ಚರಿಕೆ! 184 ಗ್ರಾಹಕರಿಗೆ ಎರಡು ಬಾರಿ ಹಣ ಕಡಿತವಾಗಿದೆ. ತಕ್ಷಣ ಚೆಕ್ ಅನ್ನು ಮರಳಿ ಆನ್ ಮಾಡಿ ರೋಲ್‌ಬ್ಯಾಕ್ ಮಾಡಿ.",
        },
        guidedHint:
          "Run `git diff HEAD~1`, then pick the option that re-enables idempotency and starts refunds.",
        metrics: {
          errorRate: 20.4,
          p99LatencyMs: 2220,
          uptimeScore: 71.6,
          revenueAtRiskUsd: 32200,
          activeConnections: 6200,
        },
        logs: [
          {
            id: "l-dup-1",
            timestamp: "21:16:08.510",
            service: "ledger-reconciler",
            level: "CRITICAL",
            message:
              "DUPLICATE_DEBIT_DETECTED: 184 orders settled twice after upi_idempotency flag disabled",
            plain:
              "184 customers were charged twice because the duplicate-payment check was turned off.",
            highlight: true,
          },
        ],
        availableCommands: [
          {
            command: "git diff HEAD~1",
            aliases: ["cat deploy.diff"],
            description: "Inspect the buggy v2.18.4 change so you know what to roll back.",
            output: [
              "commit 8a4f21c — v2.18.4 replaced rdb.Exists() with rdb.Keys(\"idemp:upi:*\")",
            ],
            unlocksClue: {
              id: "clue-bad-deploy",
              label: "Buggy Commit 8a4f21c Found",
              detail: "v2.18.4 introduced the slow KEYS scan; rolling back fixes it safely.",
            },
          },
        ],
        choices: [
          {
            id: "c3d-reenable",
            label: "Re-enable idempotency, queue auto-refunds & move to rollback",
            commandEquivalent: "flags set upi_idempotency=on && ledger refund --window=2m",
            impactSummary:
              "Stops new double charges right away and moves to Step 4 to roll back v2.18.4.",
            riskLevel: "low",
            nextNodeId: "stage-4-mitigation",
            metricDelta: { revenueAtRiskUsd: -16000 },
            scoreDelta: { diagnostics: 12, mitigation: 14, composure: 12, communication: 14 },
            tags: ["course-correction", "refunds-initiated"],
            isOptimal: true,
            outcomeNote: "Stopped double charges and queued automatic refunds for 184 shoppers.",
          },
          {
            id: "c3d-leave-off",
            label: "Leave idempotency off until the sale ends and reconcile overnight",
            commandEquivalent: "echo 'defer reconciliation to overnight batch'",
            impactSummary:
              "Allows thousands more double charges—triggers an emergency gateway shutoff.",
            riskLevel: "high",
            nextNodeId: "terminal-catastrophic",
            metricDelta: { revenueAtRiskUsd: 65000 },
            scoreDelta: { diagnostics: 0, mitigation: -20, composure: 0, communication: 0 },
            tags: ["financial-integrity-breach"],
            isOptimal: false,
            outcomeNote:
              "Leaving duplicate-payment checks off triggered an emergency gateway circuit trip.",
          },
        ],
      },

      "stage-4-mitigation": {
        id: "stage-4-mitigation",
        stageIndex: 4,
        title: "Immediate Mitigation",
        subtitle:
          "9:17 PM · Root cause is confirmed in v2.18.4. Time to restore checkout safely.",
        timeBudgetSec: 90,
        concepts: [
          {
            term: "Rollback (rollout undo)",
            analogy:
              "Switching servers back to the last known good version (v2.18.3) in seconds—much safer than writing new code during an outage.",
          },
          {
            term: "Thundering Herd",
            analogy:
              "When thousands of retrying apps or freshly restarted pods slam Redis at the exact same second, knocking it right back down.",
          },
        ],
        plainBrief: {
          situation:
            "You know v2.18.4 caused the Redis freeze, and 14,000 queued payment retries are waiting.",
          stakes:
            "A clean rollback to v2.18.3 restores fast O(1) lookups without triggering a thundering herd.",
          firstStep:
            "Optionally check `curl -s envoy:9901/stats` to see the retry wave, then execute the safe rollback to v2.18.3.",
        },
        briefing: {
          en: "Step 4: Immediate mitigation. You have confirmed release 2.18.4 caused the slow KEYS scan. Choose the safe rollback to version 2.18.3 to stop the Redis freeze without causing a thundering herd.",
          hi: "चरण 4: तुरंत समाधान। अब पक्का है कि v2.18.4 में गड़बड़ है। थंडरिंग हर्ड से बचते हुए सुरक्षित रूप से v2.18.3 पर रोलबैक करें।",
          kn: "ಹಂತ 4: ತಕ್ಷಣದ ಪರಿಹಾರ. v2.18.4 ದೋಷಕ್ಕೆ ಕಾರಣವೆಂದು ಖಚಿತವಾಗಿದೆ. ಸುರಕ್ಷಿತವಾಗಿ v2.18.3 ಗೆ ರೋಲ್‌ಬ್ಯಾಕ್ ಮಾಡಿ.",
        },
        guidedHint:
          "Pick the rollback to v2.18.3 (`kubectl rollout undo deployment/checkout-api --to-revision=41`).",
        metrics: {
          errorRate: 36.2,
          p99LatencyMs: 4180,
          uptimeScore: 63.8,
          revenueAtRiskUsd: 13800,
          activeConnections: 9400,
        },
        logs: [
          {
            id: "l4-retry",
            timestamp: "21:17:04.220",
            service: "envoy-edge",
            level: "WARN",
            message:
              "retry_budget_exceeded: 64% of inbound requests are client retries (threshold=20%)",
            plain:
              "Most incoming traffic is now phones retrying failed payments, creating a retry wave.",
            highlight: true,
          },
        ],
        availableCommands: [
          {
            command: "curl -s envoy:9901/stats",
            aliases: ["envoy stats", "curl envoy"],
            description: "Inspect how many queued retries are hitting the front-door proxy.",
            output: [
              "cluster.checkout_api.upstream_rq_retry: 14210",
              "cluster.checkout_api.retry_ratio: 0.64 (64% retries)",
              "NOTE: Rolling back to v2.18.3 restores O(1) EXISTS + retry jitter automatically.",
            ],
            unlocksClue: {
              id: "clue-retry-wave",
              label: "64% Traffic Is Client Retries",
              detail:
                "Rolling back to v2.18.3 restores both fast EXISTS lookups and retry jitter to smooth the wave.",
            },
          },
        ],
        choices: [
          {
            id: "c4-rollback",
            label: "Roll back checkout-api to v2.18.3 (revision 41)",
            commandEquivalent:
              "kubectl rollout undo deployment/checkout-api --to-revision=41",
            impactSummary:
              "Reverts the slow KEYS scan and restores retry jitter while keeping duplicate-payment protection intact.",
            riskLevel: "low",
            nextNodeId: "stage-5-verify",
            metricDelta: {
              errorRate: -35.8,
              p99LatencyMs: -3960,
              uptimeScore: 35.8,
              revenueAtRiskUsd: -13500,
              activeConnections: -7200,
            },
            scoreDelta: { diagnostics: 18, mitigation: 22, composure: 20, communication: 18 },
            tags: ["safe-rollback", "zero-data-loss"],
            isOptimal: true,
            outcomeNote:
              "Rollback to v2.18.3 eliminated the `KEYS *` storm in 18 seconds—Redis CPU dropped from 99% to 32%.",
          },
          {
            id: "c4-restart-again",
            label: "Force rolling restart of all pods while staying on v2.18.4",
            commandEquivalent: "kubectl rollout restart deployment/checkout-api",
            impactSummary:
              "Keeps the buggy code running and slams Redis with a thundering herd of reconnects.",
            riskLevel: "high",
            nextNodeId: "terminal-degraded",
            metricDelta: { errorRate: 10, p99LatencyMs: 1200, uptimeScore: -10 },
            scoreDelta: { diagnostics: 2, mitigation: 2, composure: 4, communication: 6 },
            tags: ["missed-rollback", "thundering-herd"],
            isOptimal: false,
            outcomeNote:
              "Restarting without rolling back left v2.18.4 live; a senior engineer had to step in to roll back.",
          },
        ],
      },

      "stage-5-verify": {
        id: "stage-5-verify",
        stageIndex: 5,
        title: "Verification & Guardrail",
        subtitle:
          "9:19 PM · Rollback finished! Error rate is down to 0.4% and latency is 220ms.",
        timeBudgetSec: 90,
        concepts: [
          {
            term: "Health Endpoint",
            analogy:
              "A special URL (`/health`) that reports whether the payment server and its Redis pool are actually healthy after a fix.",
          },
          {
            term: "Post-Mortem RCA",
            analogy:
              "A short, blame-free write-up explaining what broke, the root cause, and the permanent guardrail added so it never happens again.",
          },
        ],
        plainBrief: {
          situation:
            "Checkout is back on v2.18.3 and error rates have dropped below 1%.",
          stakes:
            "Never mark an incident fixed without verifying `/health` and blocking `KEYS` in Redis so future code can't break checkout again.",
          firstStep:
            "Run `curl -s http://checkout-api:8080/health`, then lock down `KEYS` in Redis and submit the Post-Mortem RCA.",
        },
        briefing: {
          en: "Step 5: Verification and guardrail. The rollback to 2.18.3 worked and errors are below 1 percent. Run curl -s http://checkout-api:8080/health to verify the service, then block the KEYS command in Redis and close with a post-mortem summary.",
          hi: "चरण 5: सत्यापन और सुरक्षा नियम। रोलबैक सफल रहा और एरर 1 प्रतिशत से कम हैं। `curl -s http://checkout-api:8080/health` चलाकर जांचें, Redis में `KEYS` ब्लॉक करें और पोस्ट-मॉर्टम पूरा करें।",
          kn: "ಹಂತ 5: ಪರಿಶೀಲನೆ ಮತ್ತು ಸುರಕ್ಷತೆ. ರೋಲ್‌ಬ್ಯಾಕ್ ಯಶಸ್ವಿಯಾಗಿದೆ. `curl -s http://checkout-api:8080/health` ರನ್ ಮಾಡಿ, Redis ನಲ್ಲಿ `KEYS` ಬ್ಲಾಕ್ ಮಾಡಿ ಮತ್ತು ಪೋಸ್ಟ್-ಮಾರ್ಟಮ್ ಸಲ್ಲಿಸಿ.",
        },
        guidedHint:
          "Run `curl -s http://checkout-api:8080/health`, then choose the option that locks down Redis `KEYS` and submits the RCA.",
        metrics: {
          errorRate: 0.4,
          p99LatencyMs: 220,
          uptimeScore: 99.6,
          revenueAtRiskUsd: 300,
          activeConnections: 2200,
        },
        logs: [
          {
            id: "l5-ok",
            timestamp: "21:19:03.110",
            service: "checkout-api-7f9b",
            level: "INFO",
            message:
              "rollout complete: v2.18.3 active; redis_pool=42/500; p99_latency=220ms",
            plain:
              "The rollback succeeded: checkout is using only 42 of 500 Redis lanes and responding in 220ms.",
            highlight: true,
          },
        ],
        availableCommands: [
          {
            command: "curl -s http://checkout-api:8080/health",
            aliases: ["curl health", "curl -I https://api.finpulse.in/v1/health/upi"],
            description: "Call the health endpoint to confirm checkout and Redis are healthy.",
            output: [
              '{"status":"ok","version":"v2.18.3","redis_pool":"42/500","waiters":0,"p99_ms":218}',
              "HTTP/1.1 200 OK — End-to-end UPI checkout verified healthy.",
            ],
            unlocksClue: {
              id: "clue-health-verified",
              label: "Health Endpoint Verified (200 OK)",
              detail:
                "v2.18.3 is live with 0 Redis waiters, 42/500 pool usage, and 218ms p99 latency.",
            },
          },
        ],
        choices: [
          {
            id: "c5-lock-acl-rca",
            label: "Block `KEYS` in Redis ACL & submit Post-Mortem RCA",
            commandEquivalent:
              "redis-cli ACL SETUSER app -keys +exists && statuspage resolve --rca",
            impactSummary:
              "Permanently prevents slow `KEYS` scans in production and documents the fix for the team.",
            riskLevel: "low",
            nextNodeId: "terminal-resolved",
            metricDelta: {
              errorRate: -0.2,
              p99LatencyMs: -2,
              uptimeScore: 0.2,
              revenueAtRiskUsd: -300,
            },
            scoreDelta: { diagnostics: 18, mitigation: 20, composure: 18, communication: 24 },
            tags: ["health-verified", "systemic-guardrail", "blameless-rca"],
            isOptimal: true,
            outcomeNote:
              "Locked down Redis `KEYS` via ACL and closed the incident with a clear post-mortem RCA.",
          },
          {
            id: "c5-close-no-guardrail",
            label: "Close the incident right away without blocking `KEYS` in Redis",
            commandEquivalent: "statuspage resolve --skip-guardrail",
            impactSummary:
              "Closes the ticket faster, but another developer could accidentally ship `KEYS *` next week.",
            riskLevel: "medium",
            nextNodeId: "terminal-degraded",
            metricDelta: { errorRate: -0.1, revenueAtRiskUsd: -300 },
            scoreDelta: { diagnostics: 10, mitigation: 10, composure: 12, communication: 8 },
            tags: ["skipped-guardrail"],
            isOptimal: false,
            outcomeNote:
              "Incident closed, but skipping the Redis ACL guardrail left the same regression risk open.",
          },
        ],
      },

      "terminal-resolved": {
        id: "terminal-resolved",
        stageIndex: 5,
        title: "Fixed — payments are back to normal",
        subtitle: "Incident closed cleanly. Error rate 0.2% and zero duplicate UPI charges.",
        timeBudgetSec: 0,
        briefing: {
          en: "Outstanding work! You completed all 5 steps cleanly: triaged pods and Postgres, isolated the Redis KEYS bottleneck, verified the git diff, rolled back to 2.18.3, and locked down the guardrail. Open your scorecard to review your report.",
          hi: "शानदार काम! आपने सभी 5 चरण सफलतापूर्वक पूरे किए और पेमेंट सेवा को बिना किसी डेटा नुकसान के ठीक कर दिया।",
          kn: "ಅದ್ಭುತ ಕೆಲಸ! ನೀವು ಎಲ್ಲಾ 5 ಹಂತಗಳನ್ನು ಯಶಸ್ವಿಯಾಗಿ ಪೂರ್ಣಗೊಳಿಸಿ UPI ಪಾವತಿಗಳನ್ನು ಸರಿಪಡಿಸಿದ್ದೀರಿ.",
        },
        guidedHint: "Open your scorecard to read the review and copy your lab report.",
        metrics: {
          errorRate: 0.2,
          p99LatencyMs: 218,
          uptimeScore: 99.8,
          revenueAtRiskUsd: 0,
          activeConnections: 1950,
        },
        logs: [
          {
            id: "l-end-ok",
            timestamp: "21:20:00.000",
            service: "incident-commander",
            level: "INFO",
            message:
              "INC-PAY-409 RESOLVED — SLA 99.8%, zero duplicate settlements, Redis ACL hardened.",
            plain:
              "The incident is closed: payments are healthy and nobody was charged twice.",
            highlight: true,
          },
        ],
        availableCommands: [],
        choices: [],
        terminalNode: {
          status: "RESOLVED",
          headline: "Fixed with no one charged twice",
          summary:
            "You ruled out Postgres, found the slow `KEYS` scan in v2.18.4, rolled back cleanly to v2.18.3, verified `/health`, and blocked `KEYS` in Redis.",
          postmortemKeyTakeaway:
            "Always inspect slowlogs and recent diffs before restarting pods, and enforce command guardrails at the Redis ACL boundary.",
        },
      },

      "terminal-degraded": {
        id: "terminal-degraded",
        stageIndex: 5,
        title: "Fixed, with some side effects",
        subtitle: "Payments are restored, but an earlier misstep or skipped guardrail left gaps.",
        timeBudgetSec: 0,
        briefing: {
          en: "Checkout is back online, though an earlier misstep or skipped guardrail increased recovery impact. Open your scorecard to review each step.",
          hi: "चेकआउट वापस चालू है, लेकिन कुछ कदमों में सुधार की गुंजाइश है। अपना स्कोरकार्ड देखें।",
          kn: "ಚೆಕ್‌ಔಟ್ ಮತ್ತೆ ಕಾರ್ಯನಿರ್ವಹಿಸುತ್ತಿದೆ, ಆದರೆ ಕೆಲವು ಹಂತಗಳನ್ನು ಇನ್ನಷ್ಟು ಸುರಕ್ಷಿತವಾಗಿ ಮಾಡಬಹುದಿತ್ತು.",
        },
        guidedHint: "Open your scorecard to see which clues and guardrails would have helped.",
        metrics: {
          errorRate: 2.1,
          p99LatencyMs: 640,
          uptimeScore: 94.0,
          revenueAtRiskUsd: 1200,
          activeConnections: 3900,
        },
        logs: [
          {
            id: "l-end-deg",
            timestamp: "21:21:00.000",
            service: "incident-commander",
            level: "WARN",
            message:
              "INC-PAY-409 CONTAINED (DEGRADED) — follow-up guardrail & postmortem required.",
            plain:
              "Payments work again, but follow-up cleanup and permanent guardrails are still needed.",
            highlight: true,
          },
        ],
        availableCommands: [],
        choices: [],
        terminalNode: {
          status: "DEGRADED",
          headline: "Payments restored, with side effects",
          summary:
            "Checkout recovered, but a risky action or skipped Redis guardrail extended the incident or left a repeat risk.",
          postmortemKeyTakeaway:
            "Roll back verified regressions quickly and always lock in the Redis ACL guardrail before closing.",
        },
      },

      "terminal-catastrophic": {
        id: "terminal-catastrophic",
        stageIndex: 5,
        title: "Payments halted to protect customers",
        subtitle: "Emergency shutoff engaged after live payment records were wiped or bypassed.",
        timeBudgetSec: 0,
        briefing: {
          en: "Emergency halt triggered. Running FLUSHALL or leaving duplicate-payment checks disabled during peak traffic risks charging thousands of shoppers twice. Open the replay to review the safe path.",
          hi: "आपातकालीन रोक लगाई गई। `FLUSHALL` चलाने या सुरक्षा जांच बंद छोड़ने से ग्राहकों से दो बार पैसे कटने का खतरा बढ़ गया।",
          kn: "ತುರ್ತು ತಡೆ ಹೇರಲಾಗಿದೆ. `FLUSHALL` ಅಥವಾ ಸುರಕ್ಷತಾ ಪರಿಶೀಲನೆ ನಿಲ್ಲಿಸುವುದರಿಂದ ಡಬಲ್ ಚಾರ್ಜ್ ಅಪಾಯ ಹೆಚ್ಚಾಯಿತು.",
        },
        guidedHint:
          "Open the replay to see why a destructive command caused escalation.",
        metrics: {
          errorRate: 100,
          p99LatencyMs: 0,
          uptimeScore: 0,
          revenueAtRiskUsd: 88000,
          activeConnections: 200,
        },
        logs: [
          {
            id: "l-end-cat",
            timestamp: "21:18:30.000",
            service: "payment-circuit",
            level: "CRITICAL",
            message:
              "EMERGENCY CIRCUIT OPEN: checkout gateway halted due to duplicate settlement breach",
            plain:
              "The payment gateway was shut off as an emergency to stop more double charges.",
            highlight: true,
          },
        ],
        availableCommands: [],
        choices: [],
        terminalNode: {
          status: "CATASTROPHIC",
          headline: "Emergency gateway halt triggered",
          summary:
            "Wiping Redis or leaving idempotency disabled during a retry wave broke payment safety.",
          postmortemKeyTakeaway:
            "Never run `FLUSHALL` on live financial state—always roll back the buggy release instead.",
        },
      },
    },
  },

  "auth-502": {
    id: "auth-502",
    code: "INC-AUTH-502",
    title: "Login Failures After Security Key Update",
    companyContext: "CloudMesh Identity — Mumbai edge & global login servers",
    difficulty: "P1 Critical",
    estimatedMinutes: 5,
    totalSteps: 5,
    stack: ["API Gateway", "JWKS CDN", "Node.js Auth", "Vault KMS"],
    concepts: [
      {
        term: "JWT",
        analogy:
          "A digital login pass your browser shows after signing in.",
      },
      {
        term: "JWKS",
        analogy:
          "The public list of valid security keys servers check.",
      },
      {
        term: "CDN Edge Cache",
        analogy:
          "Local copies of that key list stored near users in Mumbai.",
      },
    ],
    startNodeId: "auth-stage-1",
    nodes: {
      "auth-stage-1": {
        id: "auth-stage-1",
        stageIndex: 1,
        title: "Triage Edge Errors",
        subtitle:
          "2:02 PM · A scheduled security key update finished 3 minutes ago. 41% of Mumbai users are suddenly logged out.",
        timeBudgetSec: 90,
        concepts: [
          {
            term: "HTTP 401 Unauthorized",
            analogy:
              "The server's way of saying 'I don't recognize your login pass.' Apps immediately kick users back to the login screen.",
          },
          {
            term: "Edge Gateway (BOM)",
            analogy:
              "The front-door server closest to users in Mumbai (`bom`) that checks every login pass before letting requests through.",
          },
        ],
        plainBrief: {
          situation:
            "41% of users in Mumbai are getting kicked out with HTTP 401 errors right after a security key update.",
          stakes:
            "Rotating keys a third time before checking the error will log out even more users.",
          firstStep:
            "Run `curl -I https://api.cloudmesh.io/v1/profile` to see the exact 401 error message returned by the Mumbai edge gateway.",
        },
        briefing: {
          en: "Step 1: Triage edge errors. Right after a security key update, 41 percent of users in Mumbai started getting 401 unauthorized errors. Run curl -I https://api.cloudmesh.io/v1/profile to inspect the exact rejection reason from the Mumbai edge gateway.",
          hi: "चरण 1: एज एरर ट्राइएज। सिक्योरिटी की अपडेट के बाद मुंबई में 41 प्रतिशत यूज़र्स को 401 एरर आ रहा है। `curl -I https://api.cloudmesh.io/v1/profile` चलाकर सटीक कारण देखें।",
          kn: "ಹಂತ 1: ಎಡ್ಜ್ ದೋಷ ಪರಿಶೀಲನೆ. ಸೆಕ್ಯುರಿಟಿ ಕೀ ಬದಲಾವಣೆಯ ನಂತರ ಮುಂಬೈನಲ್ಲಿ ಶೇಕಡಾ 41 ಬಳಕೆದಾರರಿಗೆ 401 ದೋಷ ಬರುತ್ತಿದೆ. `curl -I https://api.cloudmesh.io/v1/profile` ರನ್ ಮಾಡಿ ನೋಡಿ.",
        },
        guidedHint:
          "Run `curl -I https://api.cloudmesh.io/v1/profile` in the terminal—notice it complains about `unknown kid 'key-2026-11-v2'`.",
        metrics: {
          errorRate: 41.2,
          p99LatencyMs: 680,
          uptimeScore: 58.8,
          revenueAtRiskUsd: 8900,
          activeConnections: 6420,
        },
        logs: [
          {
            id: "a1-1",
            timestamp: "14:02:11.040",
            service: "edge-gateway-bom",
            level: "ERROR",
            message:
              "jwt.Verify failed: unknown kid='key-2026-11-v2' (cached JWKS only contains ['key-2026-10-v1'])",
            plain:
              "A login pass was signed with the new key (v2), but the Mumbai gateway only knows the old key (v1), so it rejects the user with 401.",
            highlight: true,
          },
          {
            id: "a1-2",
            timestamp: "14:02:12.889",
            service: "auth-signer-02",
            level: "INFO",
            message: "signed 18,400 tokens with active_kid='key-2026-11-v2'",
            plain:
              "The login server is already signing all new login passes with the new key (v2).",
          },
        ],
        availableCommands: [
          {
            command: "curl -I https://api.cloudmesh.io/v1/profile",
            aliases: ["curl profile", "curl -I https://api.cloudmesh.io"],
            description: "Send a test request to the Mumbai edge gateway to see the 401 error headers.",
            output: [
              "HTTP/2 401 Unauthorized",
              "x-edge-pop: bom-01 (Mumbai)",
              'www-authenticate: Bearer error="invalid_token", error_description="unknown kid key-2026-11-v2"',
              "NOTE: The Mumbai gateway does not recognize the new v2 key ID.",
            ],
            unlocksClue: {
              id: "clue-bom-401",
              label: "Mumbai Gateway Rejecting New Key (v2)",
              detail:
                "bom-01 returns 401 because it doesn't recognize key ID `key-2026-11-v2`.",
            },
          },
        ],
        choices: [
          {
            id: "a1-compare-keys",
            label: "Compare the active signing key in Vault against the public key list",
            commandEquivalent: "echo 'comparing vault signing keys vs public jwks'",
            impactSummary:
              "Moves to Step 2 to check whether Vault or the public key list is missing v2.",
            riskLevel: "low",
            nextNodeId: "auth-stage-2",
            metricDelta: { errorRate: 0 },
            scoreDelta: { diagnostics: 20, mitigation: 18, composure: 18, communication: 18 },
            tags: ["triage-first", "401-isolated"],
            isOptimal: true,
            outcomeNote:
              "Confirmed the 401 is an unknown key ID (`v2`) at the Mumbai edge—moving to compare Vault and JWKS.",
          },
          {
            id: "a1-rotate-v3",
            label: "Force an emergency third key rotation (v3) in Vault right now",
            commandEquivalent: "vault write -f transit/keys/jwt-prod/rotate",
            impactSummary:
              "Makes the mismatch worse because edge servers still haven't received v2 yet.",
            riskLevel: "high",
            nextNodeId: "auth-terminal-degraded",
            metricDelta: { errorRate: 28.0, uptimeScore: -28.0, revenueAtRiskUsd: 11000 },
            scoreDelta: { diagnostics: 2, mitigation: 0, composure: 4, communication: 6 },
            tags: ["premature-key-rotation"],
            isOptimal: false,
            outcomeNote:
              "Rotating to v3 before checking why v2 wasn't recognized broke even more active sessions.",
          },
        ],
      },

      "auth-stage-2": {
        id: "auth-stage-2",
        stageIndex: 2,
        title: "Compare Signing Key vs. Public List",
        subtitle:
          "2:03 PM · Check which keys Vault is using and which keys the public JWKS file is actually serving.",
        timeBudgetSec: 90,
        concepts: [
          {
            term: "JWT",
            analogy:
              "A digital login pass your browser shows on every request after signing in, so you don't have to re-enter your password.",
          },
          {
            term: "JWKS",
            analogy:
              "The public list of valid security keys (`jwks.json`) that servers check to confirm a login pass is real.",
          },
          {
            term: "Key ID (kid)",
            analogy:
              "A short label (like `v1` or `v2`) stamped on each login pass telling the server which public key verifies it.",
          },
        ],
        plainBrief: {
          situation:
            "The login server is stamping new passes with `v2`, but the Mumbai gateway says `v2` is unknown.",
          stakes:
            "We need to see whether the main auth server forgot to publish `v2`, or if something in between is hiding it.",
          firstStep:
            "Run both `vault read transit/keys/jwt-prod` and `curl -s https://auth.cloudmesh.io/.well-known/jwks.json`.",
        },
        briefing: {
          en: "Step 2: Compare the signing key against the public key list. Run vault read transit/keys/jwt-prod and curl -s https://auth.cloudmesh.io/.well-known/jwks.json to see which key IDs each side has.",
          hi: "चरण 2: साइनिंग की और पब्लिक लिस्ट की तुलना। `vault read transit/keys/jwt-prod` और `curl -s https://auth.cloudmesh.io/.well-known/jwks.json` चलाकर देखें कि कौन सी की गायब है।",
          kn: "ಹಂತ 2: ಸೈನಿಂಗ್ ಕೀ ಮತ್ತು ಪಬ್ಲಿಕ್ ಲಿಸ್ಟ್ ಹೋಲಿಸಿ. `vault read transit/keys/jwt-prod` ಮತ್ತು `curl -s https://auth.cloudmesh.io/.well-known/jwks.json` ರನ್ ಮಾಡಿ ನೋಡಿ.",
        },
        guidedHint:
          "Run both commands in the terminal: Vault has `v1` and `v2`, but the public JWKS response only shows `v1`!",
        metrics: {
          errorRate: 41.2,
          p99LatencyMs: 680,
          uptimeScore: 58.8,
          revenueAtRiskUsd: 8900,
          activeConnections: 6420,
        },
        logs: [
          {
            id: "a2-1",
            timestamp: "14:03:04.100",
            service: "auth-origin-01",
            level: "INFO",
            message:
              "origin /.well-known/jwks.json publishing kids=['key-2026-10-v1','key-2026-11-v2']",
            plain:
              "The main auth server actually has both v1 and v2 ready—so why are edge servers only seeing v1?",
          },
        ],
        availableCommands: [
          {
            command: "vault read transit/keys/jwt-prod",
            aliases: ["vault read"],
            description: "Check which signing keys are active inside Vault.",
            output: [
              "latest_version: 2",
              "active_signing_kid: key-2026-11-v2",
              "min_decryption_version: 1 (v1 tokens still valid)",
              "origin_jwks_status: publishing BOTH v1 and v2",
            ],
            unlocksClue: {
              id: "clue-vault-dual",
              label: "Vault & Origin Have Both v1 and v2",
              detail:
                "The main auth server is already publishing both v1 and v2—the origin is NOT broken.",
            },
          },
          {
            command: "curl -s https://auth.cloudmesh.io/.well-known/jwks.json",
            aliases: ["curl jwks"],
            description: "Fetch the public JWKS key list that edge servers receive.",
            output: [
              '{ "keys": [ { "kid": "key-2026-10-v1", "kty": "RSA", "use": "sig" } ] }',
              "WARNING: Only `key-2026-10-v1` is returned! `key-2026-11-v2` is missing from this response.",
            ],
            unlocksClue: {
              id: "clue-jwks-stale",
              label: "Public JWKS Missing v2 Key",
              detail:
                "Requests to `/.well-known/jwks.json` only return v1 even though origin publishes v1 + v2.",
            },
          },
        ],
        choices: [
          {
            id: "a2-check-headers",
            label: "Inspect the HTTP cache headers on `jwks.json` to see what's holding the old copy",
            commandEquivalent: "echo 'inspecting CDN cache headers on jwks.json'",
            impactSummary:
              "Moves to Step 3 to check if a CDN edge cache is serving an outdated copy of the key list.",
            riskLevel: "low",
            nextNodeId: "auth-stage-3",
            metricDelta: { errorRate: 0 },
            scoreDelta: { diagnostics: 20, mitigation: 18, composure: 18, communication: 18 },
            tags: ["jwks-mismatch-found"],
            isOptimal: true,
            outcomeNote:
              "Great deduction: origin has both keys, but the public URL only returns v1—time to inspect cache headers.",
          },
          {
            id: "a2-restart-auth",
            label: "Restart the auth-origin servers to force them to re-publish JWKS",
            commandEquivalent: "kubectl rollout restart deployment/auth-origin",
            impactSummary:
              "Origin already publishes both keys, so restarting it won't change what the CDN serves.",
            riskLevel: "medium",
            nextNodeId: "auth-stage-3",
            metricDelta: { errorRate: 4.0, p99LatencyMs: 220, uptimeScore: -4.0 },
            scoreDelta: { diagnostics: 6, mitigation: 6, composure: 8, communication: 8 },
            tags: ["unnecessary-restart"],
            isOptimal: false,
            outcomeNote:
              "Origin restarted fine, but edge gateways still only see v1—the stale copy is in the cache layer.",
          },
        ],
      },

      "auth-stage-3": {
        id: "auth-stage-3",
        stageIndex: 3,
        title: "Inspect Cache Headers",
        subtitle:
          "2:04 PM · Origin has both keys, yet users only get `v1`. Check the CDN response headers.",
        timeBudgetSec: 90,
        concepts: [
          {
            term: "CDN",
            analogy:
              "A network of local servers near users (like in Mumbai) that save copies of files so they load quickly without calling the main server.",
          },
          {
            term: "X-Cache: HIT",
            analogy:
              "A header proving the CDN handed back a saved old copy instead of asking the main auth server for the fresh list.",
          },
          {
            term: "TTL (max-age)",
            analogy:
              "How many seconds the CDN is allowed to keep a saved copy before checking for updates. `max-age=86400` means 24 full hours!",
          },
        ],
        plainBrief: {
          situation:
            "Something between the origin server and the Mumbai gateway is serving an outdated copy of `jwks.json`.",
          stakes:
            "If the cache TTL is 24 hours, 41% of users would stay locked out all day unless we intervene.",
          firstStep:
            "Run `curl -sI https://auth.cloudmesh.io/.well-known/jwks.json` to inspect `X-Cache` and `Cache-Control`.",
        },
        briefing: {
          en: "Step 3: Inspect cache headers. Run curl -sI https://auth.cloudmesh.io/.well-known/jwks.json to check X-Cache and Cache-Control so you can see why the CDN is holding onto the old key list.",
          hi: "चरण 3: कैश हेडर जांच। `curl -sI https://auth.cloudmesh.io/.well-known/jwks.json` चलाकर `X-Cache` और `Cache-Control` देखें।",
          kn: "ಹಂತ 3: ಕ್ಯಾಶ್ ಹೆಡರ್ ಪರಿಶೀಲನೆ. `curl -sI https://auth.cloudmesh.io/.well-known/jwks.json` ರನ್ ಮಾಡಿ `X-Cache` ಮತ್ತು `Cache-Control` ನೋಡಿ.",
        },
        guidedHint:
          "Run `curl -sI https://auth.cloudmesh.io/.well-known/jwks.json`—look for `X-Cache: HIT` and `max-age=86400` (24 hours).",
        metrics: {
          errorRate: 41.2,
          p99LatencyMs: 680,
          uptimeScore: 58.8,
          revenueAtRiskUsd: 8900,
          activeConnections: 6420,
        },
        logs: [
          {
            id: "a3-1",
            timestamp: "14:04:01.120",
            service: "cdn-edge-bom",
            level: "WARN",
            message:
              "HIT /.well-known/jwks.json age=3120s cache-control='public, max-age=86400'",
            plain:
              "The Mumbai CDN server handed out a saved copy that is 52 minutes old and configured to stay cached for 24 hours.",
            highlight: true,
          },
        ],
        availableCommands: [
          {
            command: "curl -sI https://auth.cloudmesh.io/.well-known/jwks.json",
            aliases: ["curl -I https://auth.cloudmesh.io/.well-known/jwks.json", "curl headers"],
            description: "Inspect CDN cache headers (`X-Cache`, `Age`, and `Cache-Control`).",
            output: [
              "HTTP/2 200 OK",
              "x-cache: HIT from cdn-edge-bom",
              "age: 3120",
              "cache-control: public, max-age=86400",
              "WARNING: CDN cached the old v1-only key list for 86,400 seconds (24 hours)!",
            ],
            unlocksClue: {
              id: "clue-cdn-ttl",
              label: "24h CDN Cache (`X-Cache: HIT`, `max-age=86400`)",
              detail:
                "The CDN is serving a stale 24-hour cached copy of `jwks.json`, hiding the new v2 key.",
            },
          },
        ],
        choices: [
          {
            id: "a3-plan-purge",
            label: "Root cause confirmed — prepare global CDN purge & lower TTL",
            commandEquivalent: "cdnctl status /.well-known/jwks.json",
            impactSummary:
              "Moves to Step 4 to clear the stale copy across all edge locations and shorten the cache time.",
            riskLevel: "low",
            nextNodeId: "auth-stage-4",
            metricDelta: { errorRate: 0 },
            scoreDelta: { diagnostics: 20, mitigation: 18, composure: 18, communication: 18 },
            tags: ["cache-header-verified"],
            isOptimal: true,
            outcomeNote:
              "Root cause pinned down: `X-Cache: HIT` with a 24-hour `max-age=86400` is hiding key v2.",
          },
          {
            id: "a3-wait-ttl",
            label: "Wait for the 24-hour CDN cache to expire on its own",
            commandEquivalent: "echo 'waiting 23 hours for TTL expiry'",
            impactSummary:
              "Leaves 41% of users locked out for almost a full day—unacceptable outage.",
            riskLevel: "high",
            nextNodeId: "auth-terminal-degraded",
            metricDelta: { errorRate: 15, revenueAtRiskUsd: 25000 },
            scoreDelta: { diagnostics: 4, mitigation: 0, composure: 4, communication: 4 },
            tags: ["missed-purge"],
            isOptimal: false,
            outcomeNote:
              "Waiting on a 24-hour TTL wasn't viable; an on-call lead had to step in and purge the CDN.",
          },
        ],
      },

      "auth-stage-4": {
        id: "auth-stage-4",
        stageIndex: 4,
        title: "Purge CDN & Lower TTL",
        subtitle:
          "2:05 PM · All 12 global edge regions are caching stale `jwks.json`. Time to apply the fix.",
        timeBudgetSec: 90,
        concepts: [
          {
            term: "Cache Purge",
            analogy:
              "Telling every CDN server to throw away its old saved copy right now and fetch the fresh key list from the main server.",
          },
          {
            term: "Zero-Downtime Key Rotation",
            analogy:
              "Publishing both old and new public keys *before* switching, so nobody's login pass ever gets rejected during an update.",
          },
        ],
        plainBrief: {
          situation:
            "Every edge POP is holding the old v1-only key list for 24 hours.",
          stakes:
            "Purging the CDN path and setting `max-age=60` restores both v1 and v2 in seconds with zero forced logouts.",
          firstStep:
            "Execute the CDN purge + TTL reduction fix below (or check `cdnctl status --pops=all` first).",
        },
        briefing: {
          en: "Step 4: Purge CDN and lower TTL. Select the fix that purges the JWKS path globally and lowers Cache-Control max-age to 60 seconds so every region gets both v1 and v2 immediately.",
          hi: "चरण 4: CDN पर्ज और TTL कम करें। ग्लोबल CDN पर्ज चुनें और `max-age=60` सेट करें ताकि सभी रीजन में दोनों की तुरंत पहुंचें।",
          kn: "ಹಂತ 4: CDN ಪರ್ಜ್ ಮತ್ತು TTL ಕಡಿಮೆ ಮಾಡಿ. ಜಾಗತಿಕವಾಗಿ CDN ಪರ್ಜ್ ಮಾಡಿ `max-age=60` ಸೆಟ್ ಮಾಡಿ.",
        },
        guidedHint:
          "Pick the CDN purge + `max-age=60` fix—it propagates v1 and v2 globally in under 15 seconds.",
        metrics: {
          errorRate: 41.2,
          p99LatencyMs: 680,
          uptimeScore: 58.8,
          revenueAtRiskUsd: 8900,
          activeConnections: 6420,
        },
        logs: [
          {
            id: "a4-1",
            timestamp: "14:05:02.000",
            service: "cdn-control",
            level: "WARN",
            message:
              "12/12 edge POPs currently serving stale /.well-known/jwks.json (v1 only)",
            plain:
              "All 12 regional CDN servers are still handing out the old v1-only key list.",
          },
        ],
        availableCommands: [
          {
            command: "cdnctl status --pops=all",
            aliases: ["cdnctl status"],
            description: "Check which global edge regions still have the stale key list.",
            output: [
              "POPs stale (v1 only): 12/12 (bom, sin, fra, iad, syd, ...)",
              "Ready to purge `/.well-known/jwks.json` and update Cache-Control to `max-age=60`.",
            ],
            unlocksClue: {
              id: "clue-pops-stale",
              label: "All 12 Edge POPs Need Purge",
              detail: "A global purge updates all 12 regions in under 15 seconds.",
            },
          },
        ],
        choices: [
          {
            id: "a4-purge-cdn",
            label: "Purge CDN `jwks.json` globally & lower TTL to `max-age=60`",
            commandEquivalent:
              "cdnctl purge /.well-known/jwks.json && cdnctl header set max-age=60",
            impactSummary:
              "Pushes both v1 and v2 keys to all 12 edge regions in seconds with zero forced logouts.",
            riskLevel: "low",
            nextNodeId: "auth-stage-5",
            metricDelta: {
              errorRate: -41.1,
              p99LatencyMs: -470,
              uptimeScore: 41.1,
              revenueAtRiskUsd: -8900,
            },
            scoreDelta: { diagnostics: 18, mitigation: 22, composure: 20, communication: 18 },
            tags: ["cdn-purge", "zero-logout-fix"],
            isOptimal: true,
            outcomeNote:
              "Global CDN purge completed in 11 seconds—401 errors dropped from 41.2% to 0.0% without logging anyone out!",
          },
          {
            id: "a4-rotate-v3",
            label: "Rotate Vault to a third key (v3) instead of purging the CDN",
            commandEquivalent: "vault write -f transit/keys/jwt-prod/rotate",
            impactSummary:
              "Breaks even more sessions because the CDN is still pinned to stale v1.",
            riskLevel: "high",
            nextNodeId: "auth-terminal-degraded",
            metricDelta: { errorRate: 25, uptimeScore: -25 },
            scoreDelta: { diagnostics: 2, mitigation: 0, composure: 4, communication: 4 },
            tags: ["premature-key-rotation"],
            isOptimal: false,
            outcomeNote:
              "Rotating to v3 without purging the CDN prolonged the outage and forced mass re-logins.",
          },
        ],
      },

      "auth-stage-5": {
        id: "auth-stage-5",
        stageIndex: 5,
        title: "Verify Edge Sync & RCA",
        subtitle:
          "2:06 PM · 401 errors collapsed to 0.0%! Confirm both keys are live and lock in a permanent guardrail.",
        timeBudgetSec: 90,
        concepts: [
          {
            term: "Cache Refresh",
            analogy:
              "Double-checking that edge servers actually fetched the fresh file (`v1` + `v2`) and now use the shorter 60-second TTL.",
          },
          {
            term: "Root-Cause Analysis",
            analogy:
              "Writing down why the outage happened (24h cache > rotation window) and setting a rule to publish new keys 15 minutes early next time.",
          },
        ],
        plainBrief: {
          situation:
            "The CDN purge worked and login errors have dropped to 0%.",
          stakes:
            "Always verify the live `jwks.json` response after a purge, and enforce 2-phase key rotation so the next update is seamless.",
          firstStep:
            "Run `curl -s https://auth.cloudmesh.io/.well-known/jwks.json` to confirm both `v1` and `v2` are served, then submit the RCA.",
        },
        briefing: {
          en: "Step 5: Verify edge sync and submit your RCA. Login errors are now at zero percent. Re-verify jwks.json to confirm both v1 and v2 are served with a 60-second TTL, then enable two-phase key rotation and submit the RCA summary.",
          hi: "चरण 5: एज सिंक सत्यापन और RCA। लॉगिन एरर अब 0 प्रतिशत हैं। `jwks.json` दोबारा जांचकर पुष्टि करें कि v1 और v2 दोनों लाइव हैं, फिर 2-फेज़ रोटेशन चालू करें।",
          kn: "ಹಂತ 5: ಎಡ್ಜ್ ಸಿಂಕ್ ಪರಿಶೀಲನೆ ಮತ್ತು RCA. ಲಾಗಿನ್ ದೋಷಗಳು ಈಗ 0% ಆಗಿವೆ. `jwks.json` ನಲ್ಲಿ v1 ಮತ್ತು v2 ಎರಡೂ ಇವೆಯೇ ಎಂದು ಖಚಿತಪಡಿಸಿ RCA ಸಲ್ಲಿಸಿ.",
        },
        guidedHint:
          "Run `curl -s https://auth.cloudmesh.io/.well-known/jwks.json`, then pick the 2-phase key rotation + RCA option.",
        metrics: {
          errorRate: 0.1,
          p99LatencyMs: 210,
          uptimeScore: 99.9,
          revenueAtRiskUsd: 0,
          activeConnections: 5800,
        },
        logs: [
          {
            id: "a5-1",
            timestamp: "14:06:04.220",
            service: "edge-gateway-bom",
            level: "INFO",
            message:
              "JWKS refreshed: loaded kids=['key-2026-10-v1','key-2026-11-v2'] TTL=60s; 401_rate=0.0%",
            plain:
              "The Mumbai gateway refreshed its key list, now recognizes both v1 and v2, and 401 errors are down to 0%.",
            highlight: true,
          },
        ],
        availableCommands: [
          {
            command: "curl -s https://auth.cloudmesh.io/.well-known/jwks.json",
            aliases: [
              "curl -I https://auth.cloudmesh.io/.well-known/jwks.json",
              "curl -sI https://auth.cloudmesh.io/.well-known/jwks.json",
              "curl jwks",
            ],
            description: "Confirm `jwks.json` now serves both v1 and v2 with `max-age=60`.",
            output: [
              "HTTP/2 200 OK | x-cache: MISS (fresh) | cache-control: public, max-age=60",
              '{ "keys": [ { "kid": "key-2026-10-v1" }, { "kid": "key-2026-11-v2" } ] }',
              "12/12 edge POPs synced — 0.0% 401 error rate confirmed.",
            ],
            unlocksClue: {
              id: "clue-edge-synced",
              label: "12/12 Edge POPs Serving v1 + v2 (0% Errors)",
              detail:
                "Fresh JWKS response verified with both keys active and 60s cache TTL.",
            },
          },
        ],
        choices: [
          {
            id: "a5-enable-2phase-rca",
            label: "Enable 2-phase key rotation (publish 15m early) & submit RCA",
            commandEquivalent:
              "kms-policy set --prepublish-window=15m && statuspage resolve --rca",
            impactSummary:
              "Guarantees future key rotations never cause login outages and records the blameless RCA.",
            riskLevel: "low",
            nextNodeId: "auth-terminal-resolved",
            metricDelta: { errorRate: -0.1, uptimeScore: 0.09 },
            scoreDelta: { diagnostics: 18, mitigation: 20, composure: 18, communication: 24 },
            tags: ["two-phase-rotation", "edge-verified", "blameless-rca"],
            isOptimal: true,
            outcomeNote:
              "Enabled 2-phase publish-before-sign policy and closed the incident with 0% login errors.",
          },
          {
            id: "a5-close-no-policy",
            label: "Close the incident without adding 2-phase key rotation",
            commandEquivalent: "statuspage resolve --skip-policy",
            impactSummary:
              "Finishes faster, but the next scheduled key rotation could trigger the same outage.",
            riskLevel: "medium",
            nextNodeId: "auth-terminal-degraded",
            metricDelta: { errorRate: 0 },
            scoreDelta: { diagnostics: 10, mitigation: 10, composure: 12, communication: 8 },
            tags: ["skipped-guardrail"],
            isOptimal: false,
            outcomeNote:
              "Logins recovered, but skipping the 2-phase policy leaves future key rotations exposed.",
          },
        ],
      },

      "auth-terminal-resolved": {
        id: "auth-terminal-resolved",
        stageIndex: 5,
        title: "Fixed — nobody was logged out",
        subtitle: "Global login SLA at 99.9%. Both keys synced and 2-phase rotation active.",
        timeBudgetSec: 0,
        briefing: {
          en: "Clean recovery! You completed all 5 steps: triaged the Mumbai 401s, compared Vault against JWKS, caught the 24-hour CDN cache header, purged globally, verified edge sync, and locked in 2-phase key rotation.",
          hi: "शानदार समाधान! आपने सभी 5 चरण पूरे किए और बिना किसी यूज़र को लॉगआउट किए सेवा बहाल कर दी।",
          kn: "ಅದ್ಭುತ ಪರಿಹಾರ! ನೀವು ಎಲ್ಲಾ 5 ಹಂತಗಳನ್ನು ಯಶಸ್ವಿಯಾಗಿ ಪೂರ್ಣಗೊಳಿಸಿ ಲಾಗಿನ್ ಸೇವೆಯನ್ನು ಸರಿಪಡಿಸಿದ್ದೀರಿ.",
        },
        guidedHint: "Open your scorecard to read the review and copy your lab report.",
        metrics: {
          errorRate: 0.0,
          p99LatencyMs: 205,
          uptimeScore: 99.99,
          revenueAtRiskUsd: 0,
          activeConnections: 5800,
        },
        logs: [
          {
            id: "a-end-ok",
            timestamp: "14:07:00.000",
            service: "incident-commander",
            level: "INFO",
            message:
              "INC-AUTH-502 RESOLVED — 12/12 edge POPs synced, 0% 401 errors, 2-phase rotation enforced.",
            plain:
              "The incident is closed: every region has both keys, errors are at 0%, and safe key rotation is live.",
            highlight: true,
          },
        ],
        availableCommands: [],
        choices: [],
        terminalNode: {
          status: "RESOLVED",
          headline: "Fixed with zero forced logouts",
          summary:
            "You traced the Mumbai 401s to a 24-hour CDN cache on `jwks.json`, purged edge POPs cleanly, verified dual keys, and enabled 2-phase key rotation.",
          postmortemKeyTakeaway:
            "Always publish new public verification keys ahead of signing activation by at least 2x your CDN cache TTL.",
        },
      },

      "auth-terminal-degraded": {
        id: "auth-terminal-degraded",
        stageIndex: 5,
        title: "Fixed, but users had to log in again",
        subtitle: "Avoidable key rotation or skipped guardrail prolonged login errors.",
        timeBudgetSec: 0,
        briefing: {
          en: "Logins were restored after an on-call lead intervened, but an earlier misstep or skipped guardrail extended the impact. Open your scorecard to review each step.",
          hi: "लॉगिन सेवा बहाल हो गई है, लेकिन कुछ कदमों की वजह से यूज़र्स को दोबारा लॉगिन करना पड़ा।",
          kn: "ಲಾಗಿನ್ ಸೇವೆ ಮರಳಿದೆ, ಆದರೆ ಕೆಲವು ಹಂತಗಳಿಂದ ಬಳಕೆದಾರರು ಮತ್ತೆ ಲಾಗಿನ್ ಆಗಬೇಕಾಯಿತು.",
        },
        guidedHint: "Open your scorecard to review the cache header clue and safe path.",
        metrics: {
          errorRate: 4.2,
          p99LatencyMs: 490,
          uptimeScore: 92.5,
          revenueAtRiskUsd: 2400,
          activeConnections: 5200,
        },
        logs: [
          {
            id: "a-end-deg",
            timestamp: "14:08:20.000",
            service: "incident-commander",
            level: "WARN",
            message:
              "INC-AUTH-502 CONTAINED (DEGRADED) — forced re-login event or missing rotation policy logged.",
            plain:
              "Fixed, but users had to sign in again or permanent guardrails still need follow-up.",
            highlight: true,
          },
        ],
        availableCommands: [],
        choices: [],
        terminalNode: {
          status: "DEGRADED",
          headline: "Fixed, with avoidable session impact",
          summary:
            "Rotating keys prematurely or skipping the CDN cache check / 2-phase policy extended authentication failures.",
          postmortemKeyTakeaway:
            "Inspect CDN cache headers (`X-Cache`, `Cache-Control`) before mutating cryptographic signing keys.",
        },
      },
    },
  },
};

export const SCENARIO_LIST: ScenarioDefinition[] = Object.values(SCENARIOS);

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(val * 10) / 10));
}

function nowTimeStr(): string {
  const d = new Date();
  return d.toTimeString().slice(0, 8);
}

export function createInitialSession(
  scenarioId: string,
  mode: SimulationMode,
  language: LanguageCode,
  candidateName: string
): SimulationSession {
  const scenario = SCENARIOS[scenarioId] ?? SCENARIOS["pay-409"];
  const startNode = scenario.nodes[scenario.startNodeId];
  return {
    scenarioId: scenario.id,
    mode,
    language,
    candidateName: candidateName.trim() || "Guest SRE",
    currentNodeId: startNode.id,
    metrics: { ...startNode.metrics },
    logs: [...startNode.logs],
    terminalLines: [
      {
        id: "init-1",
        type: "system",
        text: `OFFGRID LAB TERMINAL — Connected to ${scenario.companyContext}`,
        timestamp: nowTimeStr(),
      },
      {
        id: "init-2",
        type: "system",
        text: `Incident: [${scenario.code}] ${scenario.title} | Mode: ${mode.toUpperCase()}`,
        timestamp: nowTimeStr(),
      },
      {
        id: "init-3",
        type: "output",
        text: `Type 'help' to list diagnostic commands, 'status' for metrics, or click a command below.`,
        timestamp: nowTimeStr(),
      },
    ],
    commandsRun: [],
    cluesDiscovered: [],
    decisions: [],
    scoreAccumulator: {
      diagnostics: 0,
      mitigation: 0,
      composure: 0,
      communication: 0,
    },
    startedAt: Date.now(),
    status: "ACTIVE",
  };
}

export function executeTerminalCommand(
  session: SimulationSession,
  rawInput: string
): { session: SimulationSession; triggeredChoiceId?: string } {
  const trimmed = rawInput.trim();
  if (!trimmed) return { session };

  const scenario = SCENARIOS[session.scenarioId];
  const node = scenario.nodes[session.currentNodeId];
  const ts = nowTimeStr();
  const normalized = trimmed.toLowerCase();

  const nextLines: TerminalLine[] = [
    ...session.terminalLines,
    {
      id: `in-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: "input",
      text: `$ ${trimmed}`,
      timestamp: ts,
    },
  ];

  const commandsRun = [...session.commandsRun, trimmed];

  if (normalized === "clear") {
    return {
      session: {
        ...session,
        commandsRun,
        terminalLines: [
          {
            id: `clr-${Date.now()}`,
            type: "system",
            text: "Terminal cleared. Type 'help' for available commands.",
            timestamp: ts,
          },
        ],
      },
    };
  }

  if (normalized === "help" || normalized === "?") {
    const cmdHelp = node.availableCommands.map(
      (c) => `  ${c.command.padEnd(44, " ")} — ${c.description}`
    );
    nextLines.push({
      id: `out-help-${Date.now()}`,
      type: "output",
      text: [
        `Available diagnostic commands for Step ${node.stageIndex}:`,
        ...(cmdHelp.length ? cmdHelp : ["  (No diagnostic commands remaining at terminal state)"]),
        "",
        "Built-in utilities:",
        "  status                                       — Show current incident metrics & clues",
        "  ls                                           — List incident files & logs",
        "  clear                                        — Clear terminal buffer",
      ].join("\n"),
      timestamp: ts,
    });
    return { session: { ...session, commandsRun, terminalLines: nextLines } };
  }

  if (normalized === "status") {
    nextLines.push({
      id: `out-stat-${Date.now()}`,
      type: "output",
      text: [
        `STEP ${node.stageIndex} OF ${scenario.totalSteps}: ${node.title}`,
        `Error Rate: ${session.metrics.errorRate}% | P99 Latency: ${session.metrics.p99LatencyMs}ms | Uptime: ${session.metrics.uptimeScore}%`,
        `Revenue at Risk: $${session.metrics.revenueAtRiskUsd}/min | Active Connections: ${session.metrics.activeConnections}`,
        `Clues Discovered (${session.cluesDiscovered.length}): ${
          session.cluesDiscovered.map((c) => c.label).join(", ") || "None yet"
        }`,
      ].join("\n"),
      timestamp: ts,
    });
    return { session: { ...session, commandsRun, terminalLines: nextLines } };
  }

  if (normalized === "ls" || normalized === "ls -la") {
    nextLines.push({
      id: `out-ls-${Date.now()}`,
      type: "output",
      text: "deploy.diff   envoy.yaml   idempotency.go   runbook.md   slowlog.txt",
      timestamp: ts,
    });
    return { session: { ...session, commandsRun, terminalLines: nextLines } };
  }

  // Match scenario node diagnostic commands
  const matchedCmd = node.availableCommands.find((cmd) => {
    const base = cmd.command.toLowerCase();
    if (normalized === base || normalized.startsWith(base)) return true;
    return cmd.aliases?.some(
      (alias) => normalized === alias.toLowerCase() || normalized.includes(alias.toLowerCase())
    );
  });

  if (matchedCmd) {
    let cluesDiscovered = [...session.cluesDiscovered];
    let logs = [...session.logs];
    let bonusDiagnostics = 0;

    if (
      matchedCmd.unlocksClue &&
      !cluesDiscovered.some((c) => c.id === matchedCmd.unlocksClue!.id)
    ) {
      cluesDiscovered.push(matchedCmd.unlocksClue);
      bonusDiagnostics = 4;
    }

    if (matchedCmd.logInjection) {
      for (const entry of matchedCmd.logInjection) {
        if (!logs.some((l) => l.id === entry.id)) {
          logs = [entry, ...logs];
        }
      }
    }

    nextLines.push({
      id: `out-cmd-${Date.now()}`,
      type: "output",
      text: matchedCmd.output.join("\n"),
      timestamp: ts,
    });

    if (matchedCmd.unlocksClue && bonusDiagnostics > 0) {
      nextLines.push({
        id: `clue-${Date.now()}`,
        type: "success",
        text: `[CLUE CAPTURED] ${matchedCmd.unlocksClue.label}: ${matchedCmd.unlocksClue.detail}`,
        timestamp: ts,
      });
    }

    return {
      session: {
        ...session,
        commandsRun,
        cluesDiscovered,
        logs,
        terminalLines: nextLines,
        scoreAccumulator: {
          ...session.scoreAccumulator,
          diagnostics: session.scoreAccumulator.diagnostics + bonusDiagnostics,
        },
      },
    };
  }

  // Allow executing a branch choice directly via its CLI equivalent
  const matchedChoice = node.choices.find(
    (ch) =>
      normalized === ch.commandEquivalent.toLowerCase() ||
      normalized.includes(ch.commandEquivalent.toLowerCase().slice(0, 22))
  );
  if (matchedChoice) {
    return {
      session: {
        ...session,
        commandsRun,
        terminalLines: nextLines,
      },
      triggeredChoiceId: matchedChoice.id,
    };
  }

  nextLines.push({
    id: `err-${Date.now()}`,
    type: "error",
    text: `bash: ${trimmed}: command not recognized for this step. Type 'help' to see available commands.`,
    timestamp: ts,
  });

  return { session: { ...session, commandsRun, terminalLines: nextLines } };
}

export function applyDecision(
  session: SimulationSession,
  choiceId: string
): SimulationSession {
  const scenario = SCENARIOS[session.scenarioId];
  const node = scenario.nodes[session.currentNodeId];
  const choice = node.choices.find((c) => c.id === choiceId);
  if (!choice) return session;

  const nextNode = scenario.nodes[choice.nextNodeId];
  if (!nextNode) return session;

  const ts = nowTimeStr();
  const elapsedAtDecisionSec = Math.max(
    1,
    Math.round((Date.now() - session.startedAt) / 1000)
  );

  const updatedMetrics: MetricSnapshot = {
    errorRate: clamp(
      session.metrics.errorRate + (choice.metricDelta.errorRate ?? 0),
      0.0,
      100
    ),
    p99LatencyMs: Math.round(
      clamp(
        session.metrics.p99LatencyMs + (choice.metricDelta.p99LatencyMs ?? 0),
        120,
        12000
      )
    ),
    uptimeScore: clamp(
      session.metrics.uptimeScore + (choice.metricDelta.uptimeScore ?? 0),
      0,
      99.99
    ),
    revenueAtRiskUsd: Math.round(
      clamp(
        session.metrics.revenueAtRiskUsd +
          (choice.metricDelta.revenueAtRiskUsd ?? 0),
        0,
        100000
      )
    ),
    activeConnections: Math.round(
      clamp(
        session.metrics.activeConnections +
          (choice.metricDelta.activeConnections ?? 0),
        200,
        12000
      )
    ),
  };

  // Reward inspecting at least 1 clue before acting in stage
  const stageClueBonus =
    session.cluesDiscovered.length > session.decisions.length ? 3 : 0;

  const decisionRecord: DecisionRecord = {
    nodeId: node.id,
    nodeTitle: `Step ${node.stageIndex}: ${node.title}`,
    choiceId: choice.id,
    choiceLabel: choice.label,
    commandEquivalent: choice.commandEquivalent,
    riskLevel: choice.riskLevel,
    isOptimal: Boolean(choice.isOptimal),
    elapsedAtDecisionSec,
    cluesBeforeDecision: session.cluesDiscovered.map((c) => c.label),
    outcomeNote: choice.outcomeNote,
    tags: choice.tags,
    metricsAfter: updatedMetrics,
  };

  const nextStatus = nextNode.terminalNode ? nextNode.terminalNode.status : "ACTIVE";

  const nextLogs = [
    ...nextNode.logs.filter((nl) => !session.logs.some((sl) => sl.id === nl.id)),
    ...session.logs,
  ];

  const nextTerminalLines: TerminalLine[] = [
    ...session.terminalLines,
    {
      id: `act-in-${Date.now()}`,
      type: "input",
      text: `$ ${choice.commandEquivalent}`,
      timestamp: ts,
    },
    {
      id: `act-out-${Date.now()}`,
      type: choice.isOptimal ? "success" : "error",
      text: `[ACTION EXECUTED] ${choice.outcomeNote}`,
      timestamp: ts,
    },
    {
      id: `act-stage-${Date.now()}`,
      type: "system",
      text: nextNode.terminalNode
        ? `>>> ${nextNode.title}`
        : `>>> Moved to Step ${nextNode.stageIndex} of ${scenario.totalSteps}: ${nextNode.title}`,
      timestamp: ts,
    },
  ];

  return {
    ...session,
    currentNodeId: nextNode.id,
    metrics: nextNode.terminalNode ? nextNode.metrics : updatedMetrics,
    logs: nextLogs,
    terminalLines: nextTerminalLines,
    decisions: [...session.decisions, decisionRecord],
    scoreAccumulator: {
      diagnostics:
        session.scoreAccumulator.diagnostics +
        choice.scoreDelta.diagnostics +
        stageClueBonus,
      mitigation:
        session.scoreAccumulator.mitigation + choice.scoreDelta.mitigation,
      composure:
        session.scoreAccumulator.composure + choice.scoreDelta.composure,
      communication:
        session.scoreAccumulator.communication + choice.scoreDelta.communication,
    },
    completedAt: nextNode.terminalNode ? Date.now() : undefined,
    status: nextStatus,
  };
}

export function computeDeterministicScores(
  session: SimulationSession
): DeterministicScoreSummary {
  const modeMultiplier = session.mode === "crisis" ? 1.08 : 1.0;
  const clueBonus = Math.min(12, session.cluesDiscovered.length * 2.5);

  const normalize = (raw: number) =>
    Math.min(100, Math.max(18, Math.round((raw + clueBonus * 0.5) * modeMultiplier)));

  const diagnostics = normalize(session.scoreAccumulator.diagnostics);
  const mitigation = normalize(session.scoreAccumulator.mitigation);
  const composure = normalize(session.scoreAccumulator.composure);
  const communication = normalize(session.scoreAccumulator.communication);

  let overall = Math.round(
    diagnostics * 0.3 + mitigation * 0.3 + composure * 0.2 + communication * 0.2
  );

  if (session.status === "CATASTROPHIC") {
    overall = Math.min(overall, 44);
  } else if (session.status === "DEGRADED") {
    overall = Math.min(overall, 74);
  }

  const grade: DeterministicScoreSummary["grade"] =
    overall >= 94
      ? "S"
      : overall >= 86
      ? "A+"
      : overall >= 78
      ? "A"
      : overall >= 68
      ? "B+"
      : overall >= 56
      ? "B"
      : "C";

  const tags = Array.from(new Set(session.decisions.flatMap((d) => d.tags)));

  let archetype = "Steady On-Call Responder";
  if (overall >= 90 && session.cluesDiscovered.length >= 3) {
    archetype = "Principal Incident Commander";
  } else if (overall >= 80) {
    archetype = "Data-First Systems Debugger";
  } else if (tags.includes("course-correction")) {
    archetype = "Resilient Recovery Engineer";
  } else if (session.status === "CATASTROPHIC") {
    archetype = "High-Risk Firefighter (Needs Guardrails)";
  }

  return {
    overall,
    diagnostics,
    mitigation,
    composure,
    communication,
    grade,
    archetype,
    tags,
  };
}

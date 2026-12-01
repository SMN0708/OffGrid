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

export interface ConfigPatchDef {
  validatorId:
    | "pay-redis-json"
    | "auth-cdn-json"
    | "db-index-sql"
    | "k8s-deploy-yaml"
    | "dns-queue-yaml"
    | "db-lock-sql"
    | "net-mtls-yaml"
    | "k8s-oom-yaml"
    | "auth-jwks-json";
  title: string;
  filename: string;
  language: "json" | "sql" | "yaml";
  instructions: string;
  initialContent: string;
  optimalChoiceId: string;
  riskyChoiceId?: string;
}

export interface ExplainBackPrompt {
  question: string;
  placeholder: string;
  expectedConcepts: string[];
  idealExplanation: string;
}

export interface SubStepBeginnerOption {
  id: string;
  label: string;
  summary: string;
  command: string;
  choiceId?: string;
}

export interface SubStepDef {
  id: string;
  label: string;
  requiredCommandFamily: string[];
  unlockedHint: string;
  findingSummary: string;
  beginnerOptions: SubStepBeginnerOption[];
  isFinalAction?: boolean;
}

export interface ScenarioNode {
  id: string;
  stageIndex: number;
  title: string;
  subtitle: string;
  timeBudgetSec: number;
  briefing: Record<LanguageCode, string>;
  guidedHint: string;
  runbookSuggestions?: string[];
  subSteps?: SubStepDef[];
  concepts?: ConceptItem[];
  configPatch?: ConfigPatchDef;
  explainBack?: ExplainBackPrompt;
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

export interface TerminalLineCodeBlock {
  filePath: string;
  mode: "diff" | "file";
  content: string;
  diffLines?: string[];
  buggyLineNumbers?: number[];
  isPatched: boolean;
}

export interface TerminalLine {
  id: string;
  type: "input" | "output" | "system" | "error" | "success";
  text: string;
  plainText?: string;
  codeBlock?: TerminalLineCodeBlock;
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
  usedMcqAssist: boolean;
  mcqStepsCount: number;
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
  grade: "S" | "A+" | "A" | "B+" | "B" | "C" | "D";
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
        subSteps: [{"id":"pay-1-pods","label":"Inspect checkout-api pod health & restarts","requiredCommandFamily":["kubectl get","k get","kubectl top","kubectl describe","top"],"unlockedHint":"Verify whether checkout pods are crashing or saturating CPU.","findingSummary":"Checkout pods are Running (0 crashes); CPU saturation sits on redis-idempotency-0.","beginnerOptions":[{"id":"p1a","label":"Inspect cluster pod status & restarts","summary":"Query Kubernetes pod readiness, restart counts, and CPU load.","command":"kubectl get pods"},{"id":"p1b","label":"Check live TCP socket connections","summary":"Inspect open and time-wait TCP socket counts on the host.","command":"ss -s"},{"id":"p1c","label":"Check overall host process load","summary":"View top CPU and memory consumers across running processes.","command":"top"}]},{"id":"pay-1-db","label":"Check primary Postgres latency & lock status","requiredCommandFamily":["pg_stat_activity","psql"],"unlockedHint":"Rule out the payments database before pivoting to cache.","findingSummary":"Postgres primary is healthy (44% connections, 18ms p95, 0 blocked locks).","beginnerOptions":[{"id":"p1d","label":"Inspect PostgreSQL active queries & locks","summary":"Query pg_stat_activity for connection utilization and p95 latency.","command":"pg_stat_activity --summary"},{"id":"p1e","label":"Check pod CPU/memory top metrics","summary":"Inspect per-container resource usage across the cluster.","command":"kubectl top pods"},{"id":"p1f","label":"Probe edge HTTP response headers","summary":"Send a HEAD request to inspect upstream HTTP status codes.","command":"curl -I https://api.finpulse.in/v1/health/upi"}]},{"id":"pay-1-act","label":"Target the bottleneck layer or take initial action","requiredCommandFamily":["redis-cli","redis info","kubectl rollout","rds-ctl"],"unlockedHint":"Pivot investigation to Redis or execute your chosen stage-1 action.","findingSummary":"Focused diagnostics directly on the Redis cache pool.","beginnerOptions":[],"isFinalAction":true}],
        runbookSuggestions: ["Verify pod health and restart counts before assuming a service crash.","Check primary database query latency and lock counts to rule out Postgres.","Target the saturated layer without causing a cold-start connection storm."],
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
            label: "Shift diagnostics to the Redis cache layer",
            commandEquivalent: "redis-cli ping && echo 'switching focus to redis-idempotency-0'",
            impactSummary:
              "Focus inspection on redis-idempotency-0 client connections and slowlog metrics.",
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
            label: "Trigger rolling restart of checkout-api pods",
            commandEquivalent: "kubectl rollout restart deployment/checkout-api",
            impactSummary:
              "Recycle all checkout-api deployment pods to flush in-memory pools and sockets.",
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
            label: "Trigger primary database failover to standby instance",
            commandEquivalent: "rds-ctl failover --cluster=pg-primary-01 --class=r6g.8xlarge",
            impactSummary:
              "Promote an r6g.8xlarge PostgreSQL standby to primary and re-route database writes.",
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
        subSteps: [{"id":"pay-2-redis","label":"Inspect Redis client pool & slowlog","requiredCommandFamily":["redis-cli","redis info","redis slowlog"],"unlockedHint":"Check connected clients, blocked waiters, and slowlog entries.","findingSummary":"9,980/10,000 clients connected; O(N) `KEYS idemp:upi:*` blocking Redis at 184ms.","beginnerOptions":[{"id":"p2a","label":"Inspect Redis active clients & slowlog","summary":"Read connected_clients, blocked waiters, and top slowlog commands.","command":"redis-cli info clients"},{"id":"p2b","label":"Check live TCP socket queues","summary":"Inspect established and queued TCP sockets.","command":"ss -s"},{"id":"p2c","label":"Check pod restart counts","summary":"Verify whether checkout pods restarted during the spike.","command":"kubectl get pods"}]},{"id":"pay-2-act","label":"Trace the blocking Redis command to its source","requiredCommandFamily":["git log","git diff","curl -x post","flags"],"unlockedHint":"Check recent deploys for the KEYS regression before mutating flags.","findingSummary":"Moved to inspect recent checkout-api deployment commits.","beginnerOptions":[],"isFinalAction":true}],
        runbookSuggestions: ["Verify active client counts, blocked waiters, and slowlog metrics before mutating state.","Identify whether single-threaded cache saturation comes from traffic volume or an O(N) command.","Avoid disabling financial idempotency guards under active retry load."],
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
            label: "Inspect recent checkout-api deployment commits",
            commandEquivalent: "git log -1 --oneline",
            impactSummary:
              "Review commit history and recent diffs for changes touching Redis key lookups.",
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
            label: "Disable upi_idempotency feature flag",
            commandEquivalent: "curl -X POST http://flags.internal/v1/upi_idempotency=off",
            impactSummary:
              "Bypass Redis idempotency checks on checkout-api to reduce cache request volume.",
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
        subSteps: [{"id":"pay-2h-redis","label":"Verify active Redis saturation after restarts","requiredCommandFamily":["redis-cli","redis info"],"unlockedHint":"Check whether Redis client slots are still saturated.","findingSummary":"10,000/10,000 Redis client slots maxed out; KEYS scan still active.","beginnerOptions":[{"id":"p2ha","label":"Inspect Redis active client saturation","summary":"Check connected_clients and slowlog after pod restarts.","command":"redis-cli info clients"},{"id":"p2hb","label":"Check host CPU load","summary":"Inspect CPU saturation across processes.","command":"top"}]},{"id":"pay-2h-act","label":"Isolate the root regression instead of cycling pods","requiredCommandFamily":["git log","git diff","flushall"],"unlockedHint":"Inspect the latest release commit before taking destructive cache actions.","findingSummary":"Shifted from restarts to inspecting the release commit.","beginnerOptions":[],"isFinalAction":true}],
        runbookSuggestions: ["Stop cycling pods so fresh instances do not multiply reconnect pressure.","Inspect cache slowlogs and recent deployment changes to find the root regression.","Preserve live idempotency keys rather than clearing cache memory."],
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
            label: "Inspect recent checkout-api deployment diff",
            commandEquivalent: "git log -1 --oneline",
            impactSummary: "Examine commit history for v2.18.4 changes to isolate active Redis query patterns.",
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
            label: "Execute redis-cli FLUSHALL on cache cluster",
            commandEquivalent: "redis-cli FLUSHALL",
            impactSummary:
              "Clear all keys and memory from redis-idempotency-0 to reclaim connection slots.",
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
        subSteps: [{"id":"pay-3-diff","label":"Inspect recent checkout-api code diff","requiredCommandFamily":["git diff","git log","cat deploy.diff"],"unlockedHint":"Review the commit deployed 12 minutes ago (release v2.18.4).","findingSummary":"Commit 8a4f21c swapped O(1) EXISTS for O(N) KEYS and removed retry jitter.","beginnerOptions":[{"id":"p3a","label":"Inspect latest release diff","summary":"View line-by-line code changes shipped in v2.18.4.","command":"git diff HEAD~1"},{"id":"p3b","label":"Check Redis slowlog again","summary":"Confirm KEYS scan frequency on redis-idempotency-0.","command":"redis-cli slowlog get"},{"id":"p3c","label":"Inspect pod resource usage","summary":"Check CPU/RAM pressure across checkout pods.","command":"kubectl top pods"}]},{"id":"pay-3-act","label":"Prepare safe mitigation for release v2.18.4","requiredCommandFamily":["kubectl rollout","flushall"],"unlockedHint":"Verify rollout revision history before applying the mitigation patch.","findingSummary":"Confirmed revision 41 (v2.18.3) is ready for mitigation.","beginnerOptions":[],"isFinalAction":true}],
        runbookSuggestions: ["Inspect the latest release diff to pinpoint what changed in the idempotency lookup path.","Confirm whether both lookup complexity and retry backoff behavior regressed.","Verify a clean previous revision exists before initiating mitigation."],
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
            label: "Review rollout history for checkout-api v2.18.3",
            commandEquivalent: "kubectl rollout history deployment/checkout-api",
            impactSummary:
              "Inspect Kubernetes deployment revision history to prepare a targeted rollback.",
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
            label: "Run redis-cli FLUSHALL to clear keyspace",
            commandEquivalent: "redis-cli FLUSHALL",
            impactSummary:
              "Drop all cached keys in redis-idempotency-0 to reduce keyspace scan size.",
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
        subSteps: [{"id":"pay-3d-diff","label":"Verify the v2.18.4 regression commit","requiredCommandFamily":["git diff","git log","cat deploy.diff"],"unlockedHint":"Confirm the code change so rollback restores safe idempotency.","findingSummary":"Confirmed commit 8a4f21c introduced the slow KEYS lookup.","beginnerOptions":[{"id":"p3da","label":"Inspect latest release diff","summary":"Confirm the exact lookup change in v2.18.4.","command":"git diff HEAD~1"},{"id":"p3db","label":"Check database queries","summary":"Inspect settlement ledger activity in Postgres.","command":"pg_stat_activity"}]},{"id":"pay-3d-act","label":"Contain duplicate charges and prepare rollback","requiredCommandFamily":["flags set","ledger","echo"],"unlockedHint":"Restore idempotency protection and reconcile duplicate debits.","findingSummary":"Idempotency restored and automated refunds queued.","beginnerOptions":[],"isFinalAction":true}],
        runbookSuggestions: ["Confirm the exact deployment commit responsible for the Redis regression.","Restore duplicate-payment protection and start ledger reconciliation immediately.","Prepare to roll back the checkout deployment once idempotency is back on."],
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
            label: "Re-enable upi_idempotency flag & launch reconciliation job",
            commandEquivalent: "flags set upi_idempotency=on && ledger refund --window=2m",
            impactSummary:
              "Restore Redis duplicate-check guard and initiate ledger refund reconciliation.",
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
            label: "Keep upi_idempotency disabled until off-peak window",
            commandEquivalent: "echo 'defer reconciliation to overnight batch'",
            impactSummary:
              "Defer duplicate ledger reconciliation to the overnight settlement batch job.",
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
        subSteps: [{"id":"pay-4-envoy","label":"Check Envoy retry amplification stats","requiredCommandFamily":["curl","envoy","ss"],"unlockedHint":"Inspect how much of incoming load is queued client retries.","findingSummary":"64% of inbound traffic is client retries; rollback + jitter required.","beginnerOptions":[{"id":"p4a","label":"Inspect Envoy edge retry metrics","summary":"Check upstream retry volume and retry ratio at the edge proxy.","command":"curl -s envoy:9901/stats"},{"id":"p4b","label":"Check live socket queue state","summary":"Inspect active and time-wait TCP sockets.","command":"ss -s"}]},{"id":"pay-4-patch","label":"Patch checkout config & deploy mitigation","requiredCommandFamily":["kubectl rollout undo","redis_lookup_mode","v2.18.3"],"unlockedHint":"Complete the explain-back check, patch checkout-config.json (or run rollout undo), and apply.","findingSummary":"Fast EXISTS lookup and retry jitter restored; Redis CPU dropped to 32%.","beginnerOptions":[],"isFinalAction":true}],
        runbookSuggestions: ["Eliminate the O(N) cache scan while keeping payment idempotency enabled.","Restore retry jitter so queued clients drain smoothly instead of slamming Redis.","Validate your patched configuration under simulated load before deploying."],
        explainBack: {
          question: "In 1 sentence, why did v2.18.4 make all 500 Redis pool lanes time out?",
          placeholder: "e.g. Because KEYS scanned all keys on Redis's single thread, blocking every waiting payment...",
          expectedConcepts: ["keys", "scan", "redis", "block", "single", "pool", "wait", "exists", "slow"],
          idealExplanation: "Release v2.18.4 replaced fast O(1) EXISTS with a slow wildcard KEYS scan that blocked Redis's single thread and exhausted the 500-connection pool.",
        },
        configPatch: {
          validatorId: "pay-redis-json",
          title: "Patch Checkout Config & Test Under Load",
          filename: "checkout-config.json",
          language: "json",
          instructions:
            'Switch "redis_lookup_mode" from "KEYS" to "EXISTS" (or roll back to "v2.18.3"), keep idempotency enabled, and add retry jitter (>= 100ms).',
          initialContent: `{
  "checkout_version": "v2.18.4",
  "redis_lookup_mode": "KEYS",
  "pool_max": 500,
  "retry_jitter_ms": 0,
  "idempotency_enabled": true
}`,
          optimalChoiceId: "c4-rollback",
          riskyChoiceId: "c4-restart-again",
        },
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
            label: "Roll back checkout-api deployment to revision 41 (v2.18.3)",
            commandEquivalent:
              "kubectl rollout undo deployment/checkout-api --to-revision=41",
            impactSummary:
              "Revert checkout-api pods to release v2.18.3 and restore previous lookup behavior.",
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
            label: "Run rolling restart on checkout-api deployment",
            commandEquivalent: "kubectl rollout restart deployment/checkout-api",
            impactSummary:
              "Restart all running checkout-api pods to reset active client connections.",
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
        subSteps: [{"id":"pay-5-health","label":"Verify live checkout health endpoint","requiredCommandFamily":["curl"],"unlockedHint":"Probe the checkout health endpoint to verify latency and pool usage.","findingSummary":"Health endpoint returned 200 OK (v2.18.3, 42/500 pool, 218ms p99).","beginnerOptions":[{"id":"p5a","label":"Probe checkout health endpoint","summary":"Verify active version, Redis pool usage, and p99 latency.","command":"curl -s http://checkout-api:8080/health"},{"id":"p5b","label":"Check pod statuses","summary":"Confirm all checkout pods are Running cleanly.","command":"kubectl get pods"}]},{"id":"pay-5-rca","label":"Lock down Redis ACL guardrail & close incident","requiredCommandFamily":["redis-cli acl","statuspage resolve"],"unlockedHint":"Prevent future KEYS regressions via Redis ACL and submit the RCA.","findingSummary":"Redis ACL hardened and incident closed with RCA.","beginnerOptions":[],"isFinalAction":true}],
        runbookSuggestions: ["Probe the live checkout health endpoint to verify pool utilization and latency.","Lock down dangerous O(N) cache commands via ACL guardrails before closing.","Record a concise post-mortem summary once end-to-end health is confirmed."],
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
            label: "Restrict KEYS via Redis ACL & publish incident RCA",
            commandEquivalent:
              "redis-cli ACL SETUSER app -keys +exists && statuspage resolve --rca",
            impactSummary:
              "Update Redis user ACL permissions and close the status page with an RCA summary.",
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
            label: "Resolve incident ticket immediately",
            commandEquivalent: "statuspage resolve --skip-guardrail",
            impactSummary:
              "Mark INC-PAY-409 resolved on the status page without modifying Redis ACL rules.",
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

"db-712": {
    id: "db-712",
    code: "INC-DB-712",
    title: "Checkout DB Lock Cascade",
    companyContext: "CartFlow Commerce — pg-orders-primary & checkout API",
    difficulty: "P0 Catastrophic",
    estimatedMinutes: 6,
    totalSteps: 5,
    stack: ["PostgreSQL", "pg_locks", "Checkout API", "Read Replica"],
    concepts: [
      {
        term: "Table Lock (pg_locks)",
        analogy:
          "Putting a 'Do Not Enter' rope across the orders table so 1,200 new purchases wait in line behind one slow query.",
      },
      {
        term: "Blocking Backend PID",
        analogy:
          "The specific process ID inside Postgres holding the lock. Canceling that one PID frees all waiting checkouts instantly.",
      },
      {
        term: "Read Replica",
        analogy:
          "A separate copy of the database meant for heavy analytics reports so they never compete with live shoppers.",
      },
    ],
    startNodeId: "db712-stage-1",
    nodes: {
      "db712-stage-1": {
        id: "db712-stage-1",
        stageIndex: 1,
        title: "Triage Queued Checkouts & Subsystem Health",
        subtitle:
          "7:20 PM · 1,200 checkout writes are queued and timing out. Pods and Redis appear healthy.",
        timeBudgetSec: 90,
        runbookSuggestions: [
          "Verify checkout pod health and Redis pool utilization before restarting services.",
          "Inspect active database sessions to separate application latency from database lock waits.",
          "Identify which subsystem is actually queuing the 1,200 checkout writes.",
        ],
        subSteps: [
          {
            id: "db712-1-pods",
            label: "Verify checkout pods & Redis cache health",
            requiredCommandFamily: ["kubectl get", "k get", "redis-cli", "top"],
            unlockedHint: "Rule out app pod crashes and Redis pool exhaustion first.",
            findingSummary:
              "Checkout pods are Running (18% CPU, 0 restarts) and Redis cache is healthy (22% pool).",
            beginnerOptions: [
              {
                id: "db712-1a",
                label: "Inspect cluster pod status & CPU",
                summary: "Check checkout-api pods and Redis container readiness.",
                command: "kubectl get pods",
              },
              {
                id: "db712-1b",
                label: "Check active TCP socket summary",
                summary: "Inspect established and waiting TCP connections.",
                command: "ss -s",
              },
              {
                id: "db712-1c",
                label: "Check Redis cache client pressure",
                summary: "Inspect connected clients and blocked waiters on Redis.",
                command: "redis-cli info clients",
              },
            ],
          },
          {
            id: "db712-1-stat",
            label: "Inspect active queries on pg-orders-primary",
            requiredCommandFamily: ["pg_stat_activity", "psql"],
            unlockedHint: "Query pg_stat_activity to see why checkout INSERTs are stalling.",
            findingSummary:
              "1,200 checkout INSERTs are stuck in Lock wait_event behind analytics PID 58412.",
            beginnerOptions: [
              {
                id: "db712-1d",
                label: "Query pg_stat_activity on pg-orders-primary",
                summary: "Inspect active queries, wait events, and durations.",
                command: "pg_stat_activity",
              },
              {
                id: "db712-1e",
                label: "Probe checkout HTTP status headers",
                summary: "Send a HEAD request to inspect 504 timeout headers.",
                command: "curl -I https://api.cartflow.io/v1/checkout",
              },
            ],
          },
          {
            id: "db712-1-act",
            label: "Inspect lock tree or take initial action",
            requiredCommandFamily: ["pg_locks", "psql", "kubectl rollout", "echo"],
            unlockedHint: "Inspect Postgres lock contention before touching healthy app pods.",
            findingSummary: "Isolated pg-orders-primary lock contention and moved to inspect pg_locks.",
            beginnerOptions: [],
            isFinalAction: true,
          },
        ],
        concepts: [
          {
            term: "wait_event: Lock",
            analogy:
              "Postgres telling you a query isn't slow because of CPU—it's frozen waiting for another query to let go of a lock.",
          },
          {
            term: "pg-orders-primary",
            analogy:
              "The primary database handling live customer orders. Keeping pods & Redis ruled out points directly here.",
          },
        ],
        plainBrief: {
          situation:
            "1,200 customer checkouts are queued and timing out while checkout pods and Redis look completely fine.",
          stakes:
            "Restarting healthy checkout pods only drops open carts while the database lock stays held.",
          firstStep:
            "Inspect pod health and active Postgres queries to find what is holding up checkout writes.",
        },
        briefing: {
          en: "Step 1: Checkout writes are queuing up—1,200 orders are waiting while pods and Redis look healthy. Inspect pod health and active queries on pg-orders-primary to locate the bottleneck.",
          hi: "चरण 1: 1,200 चेकआउट राइट्स कतार में फंसे हैं जबकि पॉड्स और Redis ठीक हैं। `pg-orders-primary` पर सक्रिय क्वेरी जांचें।",
          kn: "ಹಂತ 1: 1,200 ಚೆಕ್‌ಔಟ್ ರೈಟ್‌ಗಳು ಕಾಯುತ್ತಿವೆ, ಆದರೆ ಪಾಡ್‌ಗಳು ಮತ್ತು Redis ಆರೋಗ್ಯವಾಗಿವೆ. `pg-orders-primary` ಕ್ವೆರಿಗಳನ್ನು ಪರಿಶೀಲಿಸಿ.",
        },
        guidedHint:
          "Run `kubectl get pods` to confirm pods & Redis are healthy, then run `pg_stat_activity` to spot the blocked checkout writes.",
        metrics: {
          errorRate: 46.5,
          p99LatencyMs: 9200,
          uptimeScore: 53.5,
          revenueAtRiskUsd: 18400,
          activeConnections: 498,
        },
        logs: [
          {
            id: "d712-l1",
            timestamp: "19:20:01.104",
            service: "checkout-api-4c8f",
            level: "CRITICAL",
            message:
              "pg.LockTimeout: 1,204 checkout INSERTs queued waiting on relation 'orders' (pg-orders-primary)",
            plain:
              "Over 1,200 new purchases are stuck in line because something has locked the orders table.",
            highlight: true,
          },
          {
            id: "d712-l2",
            timestamp: "19:20:02.210",
            service: "redis-cart-0",
            level: "INFO",
            message: "pool_usage=22% (110/500), latency_p95=1.2ms — healthy",
            plain:
              "The Redis cache is running smoothly at 22% usage—it is not causing the slowdown.",
          },
          {
            id: "d712-l3",
            timestamp: "19:20:03.005",
            service: "pg-orders-primary",
            level: "ERROR",
            message:
              "wait_event_type=Lock waiting_sessions=1204 blocking_pid=58412 duration=248s",
            plain:
              "A single database process (PID 58412) has been holding a lock for over 4 minutes, freezing 1,204 checkouts.",
            highlight: true,
          },
        ],
        availableCommands: [
          {
            command: "kubectl get pods",
            aliases: ["k get pods", "kubectl get po"],
            description: "Check checkout-api pod health, CPU, and Redis status.",
            output: [
              "NAME                          READY   STATUS    RESTARTS   CPU   MEM",
              "checkout-api-4c8f9-2x1kp      1/1     Running   0          18%   210Mi",
              "checkout-api-4c8f9-8m4ql      1/1     Running   0          16%   205Mi",
              "redis-cart-0                  1/1     Running   0          11%   390Mi",
              "NOTE: All application pods and Redis are healthy with low CPU.",
            ],
            unlocksClue: {
              id: "clue-712-pods-ok",
              label: "Pods & Redis Healthy",
              detail: "Checkout pods (18% CPU) and Redis (11% CPU) are unaffected; bottleneck is in Postgres.",
            },
          },
          {
            command: "pg_stat_activity",
            aliases: ["pg_stat_activity --summary", "psql"],
            description: "Inspect active and waiting queries on pg-orders-primary.",
            output: [
              "pid   | duration | wait_event | user          | query",
              "58412 | 248.4s   | IO/Data    | bi_analytics  | LOCK TABLE orders IN SHARE MODE; SELECT region, SUM(total) FROM orders GROUP BY 1",
              "58490 | 184.2s   | Lock       | checkout_app  | INSERT INTO orders (id, user_id, amount) VALUES (...) -- BLOCKED by 58412",
              "58501 | 179.9s   | Lock       | checkout_app  | INSERT INTO orders (id, user_id, amount) VALUES (...) -- BLOCKED by 58412",
              "SUMMARY: 1,204 checkout writes queued behind unindexed bi_analytics PID 58412.",
            ],
            unlocksClue: {
              id: "clue-712-blocker",
              label: "PID 58412 Blocking 1,204 Checkouts",
              detail: "Unindexed bi_analytics query (PID 58412) is holding a table lock on orders.",
            },
          },
        ],
        choices: [
          {
            id: "db712-c1-locks",
            label: "Inspect pg_locks dependency tree on pg-orders-primary",
            commandEquivalent: "psql -c 'SELECT * FROM pg_locks WHERE NOT granted;'",
            impactSummary:
              "Query Postgres lock tables to confirm lock mode and exact blocking backend PID.",
            riskLevel: "low",
            nextNodeId: "db712-stage-2",
            metricDelta: { errorRate: 0 },
            scoreDelta: { diagnostics: 20, mitigation: 18, composure: 18, communication: 18 },
            tags: ["triage-first", "ruled-out-pods"],
            isOptimal: true,
            outcomeNote: "Confirmed pods & Redis are clean and focused directly on pg_locks.",
          },
          {
            id: "db712-c1-restart-pods",
            label: "Trigger rolling restart of checkout-api pods",
            commandEquivalent: "kubectl rollout restart deployment/checkout-api",
            impactSummary:
              "Recycle all checkout-api pods to clear hung HTTP workers and database pools.",
            riskLevel: "high",
            nextNodeId: "db712-stage-2",
            metricDelta: { errorRate: 18, p99LatencyMs: 1800, uptimeScore: -18, revenueAtRiskUsd: 9500 },
            scoreDelta: { diagnostics: 4, mitigation: 2, composure: 4, communication: 6 },
            tags: ["unnecessary-pod-restart"],
            isOptimal: false,
            outcomeNote:
              "Restarting healthy checkout pods dropped open carts while PID 58412 kept holding the orders lock.",
          },
        ],
      },

      "db712-stage-2": {
        id: "db712-stage-2",
        stageIndex: 2,
        title: "Confirm Lock Holder in pg_locks",
        subtitle:
          "7:22 PM · Verify the exact lock mode and blocking PID on pg-orders-primary.",
        timeBudgetSec: 90,
        runbookSuggestions: [
          "Inspect granted vs. waiting locks on the orders relation.",
          "Confirm whether terminating the blocking PID affects live customer transactions.",
          "Avoid rebooting the entire primary database if a single analytics session holds the lock.",
        ],
        subSteps: [
          {
            id: "db712-2-locks",
            label: "Inspect lock modes & blockers in pg_locks",
            requiredCommandFamily: ["pg_locks", "psql"],
            unlockedHint: "Query pg_locks to verify which PID owns the ShareLock on orders.",
            findingSummary:
              "PID 58412 (bi_analytics) holds ShareLock on orders; 1,204 RowExclusiveLock INSERTs are waiting.",
            beginnerOptions: [
              {
                id: "db712-2a",
                label: "Inspect pg_locks blocking tree",
                summary: "List granted locks vs. waiting checkout write locks on orders.",
                command: "psql -c 'SELECT pid, mode, granted FROM pg_locks'",
              },
              {
                id: "db712-2b",
                label: "Check Redis cache slowlog",
                summary: "Verify no blocking commands are running on Redis.",
                command: "redis-cli slowlog get",
              },
            ],
          },
          {
            id: "db712-2-act",
            label: "Inspect query plan or prepare backend termination",
            requiredCommandFamily: ["explain", "pg_terminate_backend", "rds-ctl", "echo"],
            unlockedHint: "Verify why PID 58412 has been running for 4+ minutes before acting.",
            findingSummary: "Verified PID 58412 is a read-only analytics job blocking writes.",
            beginnerOptions: [],
            isFinalAction: true,
          },
        ],
        concepts: [
          {
            term: "ShareLock vs RowExclusiveLock",
            analogy:
              "A ShareLock lets other readers peek, but blocks anyone trying to write a new order (`RowExclusiveLock`).",
          },
          {
            term: "pg_locks",
            analogy:
              "Postgres's live ledger showing who holds each lock (`granted=true`) and who is waiting in line (`granted=false`).",
          },
        ],
        plainBrief: {
          situation:
            "PID 58412 from `bi_analytics` is holding a table lock on `orders`.",
          stakes:
            "Confirming the lock mode in `pg_locks` guarantees canceling PID 58412 is safe and won't lose any customer order.",
          firstStep:
            "Inspect `pg_locks` to verify the lock holder and waiting queue.",
        },
        briefing: {
          en: "Step 2: Confirm the lock holder in pg_locks. Verify which PID owns the lock on orders and confirm all waiting sessions are checkout writes.",
          hi: "चरण 2: `pg_locks` में लॉक होल्डर की पुष्टि करें और देखें कि कौन सा PID चेकआउट को रोक रहा है।",
          kn: "ಹಂತ 2: `pg_locks` ನಲ್ಲಿ ಲಾಕ್ ಹಿಡಿದಿರುವ PID ಅನ್ನು ಖಚಿತಪಡಿಸಿ.",
        },
        guidedHint:
          "Run `psql -c 'SELECT pid, mode, granted FROM pg_locks'` to confirm PID 58412 holds the ShareLock.",
        metrics: {
          errorRate: 46.5,
          p99LatencyMs: 9200,
          uptimeScore: 53.5,
          revenueAtRiskUsd: 18400,
          activeConnections: 498,
        },
        logs: [
          {
            id: "d712-l2a",
            timestamp: "19:22:01.002",
            service: "pg-orders-primary",
            level: "WARN",
            message:
              "lock_tree: pid=58412 (ShareLock, granted=t) -> blocking 1,204 pids (RowExclusiveLock, granted=f)",
            plain:
              "PID 58412 owns the lock and 1,204 checkout write requests are stuck waiting for it.",
            highlight: true,
          },
        ],
        availableCommands: [
          {
            command: "psql -c 'SELECT pid, mode, granted FROM pg_locks'",
            aliases: ["pg_locks", "psql pg_locks"],
            description: "Inspect granted and waiting locks on pg-orders-primary.",
            output: [
              "pid   | relation | mode             | granted | app_name",
              "58412 | orders   | ShareLock        | true    | bi_analytics_cron",
              "58490 | orders   | RowExclusiveLock | false   | checkout-api",
              "58501 | orders   | RowExclusiveLock | false   | checkout-api",
              "NOTE: Terminating PID 58412 safely aborts only the analytics report and frees all 1,204 checkouts.",
            ],
            unlocksClue: {
              id: "clue-712-pglocks",
              label: "bi_analytics Cron Holds ShareLock",
              detail: "PID 58412 is an analytics report holding ShareLock on orders; safe to terminate.",
            },
          },
        ],
        choices: [
          {
            id: "db712-c2-plan",
            label: "Inspect why bi_analytics query ran 4+ minutes via EXPLAIN",
            commandEquivalent: "EXPLAIN ANALYZE SELECT region, SUM(total) FROM orders GROUP BY 1",
            impactSummary:
              "Check the query execution plan on orders before terminating the blocking PID.",
            riskLevel: "low",
            nextNodeId: "db712-stage-3",
            metricDelta: { errorRate: 0 },
            scoreDelta: { diagnostics: 20, mitigation: 18, composure: 18, communication: 18 },
            tags: ["lock-tree-verified"],
            isOptimal: true,
            outcomeNote: "Confirmed PID 58412 is an analytics read job blocking 1,204 writes.",
          },
          {
            id: "db712-c2-reboot",
            label: "Reboot pg-orders-primary instance",
            commandEquivalent: "rds-ctl reboot --instance=pg-orders-primary",
            impactSummary:
              "Restart the primary database server to force-clear all active connections and locks.",
            riskLevel: "high",
            nextNodeId: "db712-terminal-degraded",
            metricDelta: { errorRate: 50, uptimeScore: -50, revenueAtRiskUsd: 32000 },
            scoreDelta: { diagnostics: 2, mitigation: 0, composure: 4, communication: 4 },
            tags: ["blind-db-reboot"],
            isOptimal: false,
            outcomeNote: "Rebooting Postgres severed all active checkouts for 95 seconds.",
          },
        ],
      },

      "db712-stage-3": {
        id: "db712-stage-3",
        stageIndex: 3,
        title: "Verify Unindexed Scan & Analytics Routing",
        subtitle:
          "7:23 PM · Confirm why the analytics job stalled and whether a read replica is available.",
        timeBudgetSec: 90,
        runbookSuggestions: [
          "Profile the analytics query plan to confirm why it held the lock for 248 seconds.",
          "Verify read-replica availability so analytics can be moved off pg-orders-primary.",
          "Prepare to terminate PID 58412 cleanly without disrupting checkout connections.",
        ],
        subSteps: [
          {
            id: "db712-3-explain",
            label: "Inspect execution plan of the blocking analytics query",
            requiredCommandFamily: ["explain", "psql"],
            unlockedHint: "Run EXPLAIN ANALYZE to confirm the unindexed scan on orders.",
            findingSummary:
              "Parallel Seq Scan over 12.4M order rows with no index on region/created_at.",
            beginnerOptions: [
              {
                id: "db712-3a",
                label: "Run EXPLAIN ANALYZE on analytics query",
                summary: "Inspect row scan counts and execution cost on orders.",
                command: "EXPLAIN ANALYZE",
              },
              {
                id: "db712-3b",
                label: "Check active TCP sockets",
                summary: "Verify network socket health between app and DB.",
                command: "ss -s",
              },
            ],
          },
          {
            id: "db712-3-act",
            label: "Move to terminate PID 58412 & isolate analytics",
            requiredCommandFamily: ["pg_terminate_backend", "psql", "echo"],
            unlockedHint: "Prepare the safe SQL termination and replica routing patch.",
            findingSummary: "Root cause confirmed; ready to terminate PID 58412.",
            beginnerOptions: [],
            isFinalAction: true,
          },
        ],
        concepts: [
          {
            term: "Unindexed Seq Scan",
            analogy:
              "Scanning all 12.4 million order rows from start to finish while holding a table lock—freezing everyone else.",
          },
          {
            term: "pg_terminate_backend(pid)",
            analogy:
              "Cleanly disconnecting one specific Postgres session (PID 58412) so its lock releases immediately.",
          },
        ],
        plainBrief: {
          situation:
            "The analytics report is doing a massive full-table scan while holding a lock on `pg-orders-primary`.",
          stakes:
            "Confirming the unindexed scan shows why killing PID 58412 and routing analytics to the replica fixes it cleanly.",
          firstStep: "Run `EXPLAIN ANALYZE` to confirm the unindexed scan.",
        },
        briefing: {
          en: "Step 3: Verify why the analytics query stalled for over four minutes. Run EXPLAIN ANALYZE to confirm the unindexed scan before terminating PID 58412.",
          hi: "चरण 3: `EXPLAIN ANALYZE` चलाकर पुष्टि करें कि एनालिटिक्स क्वेरी बिना इंडेक्स के पूरा टेबल स्कैन कर रही है।",
          kn: "ಹಂತ 3: `EXPLAIN ANALYZE` ರನ್ ಮಾಡಿ ಅನಾಲಿಟಿಕ್ಸ್ ಕ್ವೆರಿ ಇಂಡೆಕ್ಸ್ ಇಲ್ಲದೆ ಪೂರ್ಣ ಟೇಬಲ್ ಸ್ಕ್ಯಾನ್ ಮಾಡುತ್ತಿದೆ ಎಂದು ಖಚಿತಪಡಿಸಿ.",
        },
        guidedHint:
          "Run `EXPLAIN ANALYZE` in the terminal to confirm the 12.4M-row Seq Scan.",
        metrics: {
          errorRate: 46.5,
          p99LatencyMs: 9200,
          uptimeScore: 53.5,
          revenueAtRiskUsd: 18400,
          activeConnections: 498,
        },
        logs: [
          {
            id: "d712-l3",
            timestamp: "19:23:04.100",
            service: "pg-orders-replica-01",
            level: "INFO",
            message: "replica healthy: cpu=6%, replication_lag=14ms — idle capacity available",
            plain:
              "A dedicated read replica is sitting nearly idle at 6% CPU and can run analytics safely.",
          },
        ],
        availableCommands: [
          {
            command: "EXPLAIN ANALYZE",
            aliases: ["explain analyze", "explain"],
            description: "Inspect the query plan of the blocking bi_analytics query.",
            output: [
              "HashAggregate (actual time=248120ms)",
              "  -> Parallel Seq Scan on orders (rows=12,410,000)",
              "NOTE: Running unindexed analytics on pg-orders-primary caused the ShareLock cascade.",
            ],
            unlocksClue: {
              id: "clue-712-seqscan",
              label: "12.4M-Row Unindexed Analytics Scan",
              detail: "bi_analytics ran an unindexed Seq Scan with ShareLock on primary instead of replica.",
            },
          },
        ],
        choices: [
          {
            id: "db712-c3-prep",
            label: "Proceed to terminate PID 58412 & isolate bi_analytics",
            commandEquivalent: "echo 'preparing pg_terminate_backend(58412) mitigation'",
            impactSummary:
              "Prepare targeted backend termination and analytics role timeout configuration.",
            riskLevel: "low",
            nextNodeId: "db712-stage-4",
            metricDelta: { errorRate: 0 },
            scoreDelta: { diagnostics: 20, mitigation: 18, composure: 18, communication: 18 },
            tags: ["root-cause-confirmed"],
            isOptimal: true,
            outcomeNote: "Ready to execute targeted PID termination and lock timeout patch.",
          },
          {
            id: "db712-c3-vacuum",
            label: "Execute VACUUM FULL on orders table",
            commandEquivalent: "psql -c 'VACUUM FULL orders;'",
            impactSummary:
              "Compact the orders table storage to reclaim bloat and rewrite indexes.",
            riskLevel: "high",
            nextNodeId: "db712-terminal-catastrophic",
            metricDelta: { errorRate: 53, uptimeScore: -53, revenueAtRiskUsd: 52000 },
            scoreDelta: { diagnostics: 0, mitigation: -20, composure: 0, communication: 0 },
            tags: ["exclusive-lock-outage"],
            isOptimal: false,
            outcomeNote: "VACUUM FULL queued an AccessExclusiveLock and halted 100% of checkouts.",
          },
        ],
      },

      "db712-stage-4": {
        id: "db712-stage-4",
        stageIndex: 4,
        title: "Terminate Blocking PID & Guard Primary",
        subtitle:
          "7:24 PM · Release the orders lock by terminating PID 58412 and setting a statement timeout for bi_analytics.",
        timeBudgetSec: 90,
        runbookSuggestions: [
          "Terminate only the blocking analytics backend PID (58412) without disturbing checkout sessions.",
          "Set a strict statement_timeout on the bi_analytics role so reports cannot hold locks again.",
          "Avoid restarting checkout pods or running blocking table maintenance.",
        ],
        explainBack: {
          question:
            "In 1 sentence, why did 1,200 checkouts stall even though checkout pods and Redis were healthy?",
          placeholder:
            "e.g. Because analytics PID 58412 held a table lock on pg-orders-primary, blocking all checkout writes...",
          expectedConcepts: [
            "lock",
            "58412",
            "pid",
            "analytics",
            "orders",
            "postgres",
            "primary",
            "write",
            "block",
            "table",
          ],
          idealExplanation:
            "An unindexed analytics query (PID 58412) held a ShareLock on the orders table in pg-orders-primary, blocking 1,200 checkout INSERT writes while app pods and Redis stayed healthy.",
        },
        configPatch: {
          validatorId: "db-lock-sql",
          title: "Patch Lock Mitigation SQL & Apply",
          filename: "pg-lock-mitigation.sql",
          language: "sql",
          instructions:
            "Replace the placeholder with SELECT pg_terminate_backend(58412); and set a statement_timeout <= 5000ms (e.g. '5s') for role bi_analytics.",
          initialContent: `-- Terminate blocking analytics PID & guard bi_analytics role
SELECT pg_sleep(1);
ALTER ROLE bi_analytics SET statement_timeout = '0';`,
          optimalChoiceId: "db712-c4-terminate",
          riskyChoiceId: "db712-c4-restart",
        },
        subSteps: [
          {
            id: "db712-4-check",
            label: "Confirm blocking PID 58412 is still active",
            requiredCommandFamily: ["pg_stat_activity", "pg_locks", "psql"],
            unlockedHint: "Double-check PID 58412 before executing pg_terminate_backend.",
            findingSummary: "PID 58412 confirmed active and holding ShareLock on orders.",
            beginnerOptions: [
              {
                id: "db712-4a",
                label: "Verify PID 58412 in pg_stat_activity",
                summary: "Confirm the blocking backend PID before signaling termination.",
                command: "pg_stat_activity",
              },
              {
                id: "db712-4b",
                label: "Check checkout pod health",
                summary: "Verify checkout-api pods are ready to drain writes.",
                command: "kubectl get pods",
              },
            ],
          },
          {
            id: "db712-4-patch",
            label: "Terminate PID 58412 & set bi_analytics timeout",
            requiredCommandFamily: ["pg_terminate_backend", "statement_timeout"],
            unlockedHint:
              "Complete the explain-back check, patch pg-lock-mitigation.sql (or run pg_terminate_backend(58412)), and apply.",
            findingSummary:
              "PID 58412 terminated; all 1,204 queued checkout writes drained in 3 seconds!",
            beginnerOptions: [],
            isFinalAction: true,
          },
        ],
        concepts: [
          {
            term: "pg_terminate_backend(58412)",
            analogy:
              "Politely kicking out only the one runaway report query so the 1,200 waiting shoppers check out immediately.",
          },
          {
            term: "statement_timeout",
            analogy:
              "A strict egg timer on analytics queries (e.g. 5 seconds) so no future report can ever lock the table for minutes.",
          },
        ],
        plainBrief: {
          situation:
            "PID 58412 is still holding the `orders` lock while 1,204 shoppers wait.",
          stakes:
            "Terminating PID 58412 releases the lock in milliseconds with zero lost checkouts.",
          firstStep:
            "Complete the 1-sentence check, then patch `pg-lock-mitigation.sql` to terminate PID 58412 and cap `statement_timeout`.",
        },
        briefing: {
          en: "Step 4: Terminate blocking PID 58412 and set a statement timeout for bi_analytics so the 1,200 queued checkout writes drain immediately.",
          hi: "चरण 4: PID 58412 को टर्मिनेट करें और `bi_analytics` पर `statement_timeout` सेट करें।",
          kn: "ಹಂತ 4: PID 58412 ಅನ್ನು ನಿಲ್ಲಿಸಿ ಮತ್ತು `bi_analytics` ಗೆ `statement_timeout` ಸೆಟ್ ಮಾಡಿ.",
        },
        guidedHint:
          "Use `SELECT pg_terminate_backend(58412);` and `ALTER ROLE bi_analytics SET statement_timeout = '5s';`.",
        metrics: {
          errorRate: 46.5,
          p99LatencyMs: 9200,
          uptimeScore: 53.5,
          revenueAtRiskUsd: 18400,
          activeConnections: 498,
        },
        logs: [
          {
            id: "d712-l4",
            timestamp: "19:24:01.000",
            service: "pg-orders-primary",
            level: "CRITICAL",
            message: "1,204 checkout writers still blocked by PID 58412 (ShareLock)",
            plain: "Checkouts are still frozen waiting for PID 58412 to release the lock.",
          },
        ],
        availableCommands: [
          {
            command: "pg_stat_activity",
            aliases: ["pg_locks"],
            description: "Confirm PID 58412 is still the sole lock holder.",
            output: [
              "BLOCKER: pid=58412 user=bi_analytics mode=ShareLock waiting_writers=1204",
            ],
            unlocksClue: {
              id: "clue-712-confirm-pid",
              label: "PID 58412 Confirmed Ready for Termination",
              detail: "Canceling PID 58412 unblocks all 1,204 waiting checkout writes.",
            },
          },
        ],
        choices: [
          {
            id: "db712-c4-terminate",
            label: "Terminate PID 58412 & set 5s statement_timeout on bi_analytics",
            commandEquivalent:
              "psql -c \"SELECT pg_terminate_backend(58412); ALTER ROLE bi_analytics SET statement_timeout = '5s';\"",
            impactSummary:
              "Signal backend termination on PID 58412 and apply a 5-second timeout to analytics sessions.",
            riskLevel: "low",
            nextNodeId: "db712-stage-5",
            metricDelta: {
              errorRate: -46.1,
              p99LatencyMs: -8980,
              uptimeScore: 46.1,
              revenueAtRiskUsd: -18400,
              activeConnections: -340,
            },
            scoreDelta: { diagnostics: 18, mitigation: 22, composure: 20, communication: 18 },
            tags: ["targeted-pid-kill", "lock-released"],
            isOptimal: true,
            outcomeNote:
              "PID 58412 terminated—all 1,204 queued checkout writes drained in 3 seconds and latency dropped to 220ms!",
          },
          {
            id: "db712-c4-restart",
            label: "Trigger rolling restart of checkout-api pods",
            commandEquivalent: "kubectl rollout restart deployment/checkout-api",
            impactSummary:
              "Restart all checkout-api deployment pods to reset database client pools.",
            riskLevel: "high",
            nextNodeId: "db712-terminal-degraded",
            metricDelta: { errorRate: 20, p99LatencyMs: 2000, uptimeScore: -20 },
            scoreDelta: { diagnostics: 2, mitigation: 0, composure: 4, communication: 4 },
            tags: ["unnecessary-pod-restart"],
            isOptimal: false,
            outcomeNote:
              "Restarting checkout pods did not release PID 58412's lock; DBA intervention was required.",
          },
        ],
      },

      "db712-stage-5": {
        id: "db712-stage-5",
        stageIndex: 5,
        title: "Verify Write Queue Drain & Route Analytics to Replica",
        subtitle:
          "7:26 PM · Lock released! Confirm 0 blocked writes and route analytics jobs to pg-orders-replica-01.",
        timeBudgetSec: 90,
        runbookSuggestions: [
          "Verify checkout health and confirm zero waiting lock sessions on pg-orders-primary.",
          "Route bi_analytics traffic to the dedicated read replica to prevent future lock cascades.",
          "Close the incident with a concise RCA.",
        ],
        subSteps: [
          {
            id: "db712-5-verify",
            label: "Verify checkout write latency & zero locks",
            requiredCommandFamily: ["curl", "pg_stat_activity", "pg_locks"],
            unlockedHint: "Probe checkout health or pg_stat_activity to confirm 0 waiting locks.",
            findingSummary:
              "Checkout health 200 OK (p99 185ms, 0 blocked locks, DB CPU 22%).",
            beginnerOptions: [
              {
                id: "db712-5a",
                label: "Probe checkout health endpoint",
                summary: "Verify write latency, error rate, and active lock counts.",
                command: "curl -s https://api.cartflow.io/v1/health/checkout",
              },
              {
                id: "db712-5b",
                label: "Verify zero locks in pg_stat_activity",
                summary: "Confirm no remaining blocked checkout writers.",
                command: "pg_stat_activity",
              },
            ],
          },
          {
            id: "db712-5-rca",
            label: "Route analytics to read replica & close RCA",
            requiredCommandFamily: ["statuspage resolve", "pgbouncer", "alter role"],
            unlockedHint: "Isolate bi_analytics onto pg-orders-replica-01 and submit the RCA.",
            findingSummary: "Analytics isolated to read replica and incident closed.",
            beginnerOptions: [],
            isFinalAction: true,
          },
        ],
        concepts: [
          {
            term: "Read-Replica Isolation",
            analogy:
              "Sending heavy BI reports to a separate read-only copy of the database so shoppers never wait behind reports again.",
          },
        ],
        plainBrief: {
          situation:
            "Checkouts are flowing cleanly with 0 blocked locks.",
          stakes:
            "Routing `bi_analytics` to the read replica guarantees tomorrow's cron job cannot lock checkout again.",
          firstStep:
            "Verify checkout health, then route analytics to the replica and close the RCA.",
        },
        briefing: {
          en: "Step 5: Verify the checkout write queue drained with zero locks, route analytics to the read replica, and submit your RCA.",
          hi: "चरण 5: चेकआउट हेल्थ सत्यापित करें, एनालिटिक्स को रीड रेप्लिका पर भेजें और RCA सबमिट करें।",
          kn: "ಹಂತ 5: ಚೆಕ್‌ಔಟ್ ಆರೋಗ್ಯ ಪರಿಶೀಲಿಸಿ, ಅನಾಲಿಟಿಕ್ಸ್ ಅನ್ನು ರೀಡ್ ರೆಪ್ಲಿಕಾಗೆ ಕಳುಹಿಸಿ RCA ಸಲ್ಲಿಸಿ.",
        },
        guidedHint:
          "Run `curl -s https://api.cartflow.io/v1/health/checkout`, then route analytics to the read replica and close the incident.",
        metrics: {
          errorRate: 0.3,
          p99LatencyMs: 185,
          uptimeScore: 99.7,
          revenueAtRiskUsd: 0,
          activeConnections: 158,
        },
        logs: [
          {
            id: "d712-l5",
            timestamp: "19:26:01.000",
            service: "pg-orders-primary",
            level: "INFO",
            message: "blocked_locks=0 checkout_write_p99=185ms cpu=22% — healthy",
            plain: "Zero locks remaining and checkouts are saving in 185ms.",
            highlight: true,
          },
        ],
        availableCommands: [
          {
            command: "curl -s https://api.cartflow.io/v1/health/checkout",
            aliases: ["curl health", "pg_stat_activity"],
            description: "Confirm checkout latency and zero blocked locks.",
            output: [
              '{"status":"ok","queued_writes":0,"checkout_p99_ms":185,"blocked_locks":0}',
            ],
            unlocksClue: {
              id: "clue-712-verified",
              label: "Zero Blocked Locks Verified",
              detail: "All 1,204 queued writes cleared and p99 latency is 185ms.",
            },
          },
        ],
        choices: [
          {
            id: "db712-c5-replica",
            label: "Route bi_analytics to pg-orders-replica-01 & submit RCA",
            commandEquivalent:
              "pgbouncer route --role=bi_analytics --target=pg-orders-replica-01 && statuspage resolve --rca",
            impactSummary:
              "Redirect analytics sessions to the read replica and close INC-DB-712 with an RCA.",
            riskLevel: "low",
            nextNodeId: "db712-terminal-resolved",
            metricDelta: { errorRate: -0.2, uptimeScore: 0.25 },
            scoreDelta: { diagnostics: 18, mitigation: 20, composure: 18, communication: 24 },
            tags: ["replica-isolation", "blameless-rca"],
            isOptimal: true,
            outcomeNote: "Isolated bi_analytics to the read replica and closed INC-DB-712 cleanly.",
          },
          {
            id: "db712-c5-skip",
            label: "Close incident without isolating analytics traffic",
            commandEquivalent: "statuspage resolve --skip-guardrail",
            impactSummary:
              "Resolve the incident immediately while leaving bi_analytics pointed at primary.",
            riskLevel: "medium",
            nextNodeId: "db712-terminal-degraded",
            metricDelta: { errorRate: 0 },
            scoreDelta: { diagnostics: 10, mitigation: 10, composure: 12, communication: 8 },
            tags: ["skipped-guardrail"],
            isOptimal: false,
            outcomeNote: "Resolved ticket, though analytics remained pointed at pg-orders-primary.",
          },
        ],
      },

      "db712-terminal-resolved": {
        id: "db712-terminal-resolved",
        stageIndex: 5,
        title: "Fixed — checkout write queue drained cleanly",
        subtitle: "0 blocked locks, 185ms p99 latency, and analytics isolated to read replica.",
        timeBudgetSec: 0,
        briefing: {
          en: "Clean resolution! You ruled out healthy pods and Redis, traced the lock cascade in pg_locks to PID 58412, terminated only the blocking analytics backend, and routed future analytics to the read replica.",
          hi: "बढ़िया समाधान! आपने PID 58412 को टर्मिनेट किया और भविष्य के एनालिटिक्स को रीड रेप्लिका पर अलग कर दिया।",
          kn: "ಅದ್ಭುತ ಪರಿಹಾರ! ನೀವು PID 58412 ಅನ್ನು ನಿಲ್ಲಿಸಿ ಅನಾಲಿಟಿಕ್ಸ್ ಅನ್ನು ರೀಡ್ ರೆಪ್ಲಿಕಾಗೆ ವರ್ಗಾಯಿಸಿದ್ದೀರಿ.",
        },
        guidedHint: "Open your scorecard to review your pillar breakdown and copy your lab report.",
        metrics: {
          errorRate: 0.1,
          p99LatencyMs: 185,
          uptimeScore: 99.95,
          revenueAtRiskUsd: 0,
          activeConnections: 158,
        },
        logs: [
          {
            id: "d712-ok",
            timestamp: "19:27:00.000",
            service: "incident-commander",
            level: "INFO",
            message: "INC-DB-712 RESOLVED — Lock cleared, 0 lost checkouts, replica routing live.",
            plain: "Incident closed: checkouts are fast and analytics runs safely on the read replica.",
            highlight: true,
          },
        ],
        availableCommands: [],
        choices: [],
        terminalNode: {
          status: "RESOLVED",
          headline: "DB lock cascade resolved with zero lost orders",
          summary:
            "You isolated PID 58412 in pg_stat_activity & pg_locks, terminated the blocking analytics query without touching healthy pods, and routed BI traffic to the read replica.",
          postmortemKeyTakeaway:
            "Inspect pg_locks before restarting healthy application pods, and isolate BI/analytics queries onto read replicas with strict statement_timeout limits.",
        },
      },

      "db712-terminal-degraded": {
        id: "db712-terminal-degraded",
        stageIndex: 5,
        title: "Fixed, with avoidable checkout interruption",
        subtitle: "Rebooting Postgres, restarting healthy pods, or skipping replica isolation extended impact.",
        timeBudgetSec: 0,
        briefing: {
          en: "Checkouts recovered after intervention, though avoidable restarts or skipped guardrails extended impact. Review your scorecard for the deduction breakdown.",
          hi: "चेकआउट बहाल हो गया है, लेकिन अतिरिक्त रीस्टार्ट के कारण प्रभाव बढ़ा। स्कोरकार्ड देखें।",
          kn: "ಚೆಕ್‌ಔಟ್ ಮರಳಿದೆ, ಆದರೆ ಅನಗತ್ಯ ರೀಸ್ಟಾರ್ಟ್‌ನಿಂದ ಹೆಚ್ಚುವರಿ ತೊಂದರೆಯಾಯಿತು.",
        },
        guidedHint: "Review your scorecard breakdown.",
        metrics: {
          errorRate: 3.2,
          p99LatencyMs: 740,
          uptimeScore: 91.5,
          revenueAtRiskUsd: 2200,
          activeConnections: 240,
        },
        logs: [
          {
            id: "d712-deg",
            timestamp: "19:28:00.000",
            service: "incident-commander",
            level: "WARN",
            message: "INC-DB-712 CONTAINED (DEGRADED) — avoidable DB reboot or pod restart occurred.",
            plain: "Recovered, but unnecessary restarts interrupted shoppers.",
            highlight: true,
          },
        ],
        availableCommands: [],
        choices: [],
        terminalNode: {
          status: "DEGRADED",
          headline: "Restored after avoidable restarts",
          summary: "Restarting pods or rebooting Postgres disrupted sessions instead of canceling PID 58412.",
          postmortemKeyTakeaway: "Use pg_terminate_backend on the exact blocking PID rather than restarting services.",
        },
      },

      "db712-terminal-catastrophic": {
        id: "db712-terminal-catastrophic",
        stageIndex: 5,
        title: "Checkout halted by exclusive table lock",
        subtitle: "VACUUM FULL acquired an AccessExclusiveLock on orders during peak traffic.",
        timeBudgetSec: 0,
        briefing: {
          en: "Exclusive lock halt! Running VACUUM FULL blocked 100 percent of checkouts. Open your scorecard to review the safe path.",
          hi: "लाइव टेबल पर VACUUM FULL चलाने से सभी चेकआउट रुक गए।",
          kn: "VACUUM FULL ನಿಂದ ಎಲ್ಲಾ ಚೆಕ್‌ಔಟ್‌ಗಳು ನಿಂತಿವೆ.",
        },
        guidedHint: "Review your scorecard to inspect the lock cascade.",
        metrics: {
          errorRate: 100,
          p99LatencyMs: 12000,
          uptimeScore: 0,
          revenueAtRiskUsd: 62000,
          activeConnections: 500,
        },
        logs: [
          {
            id: "d712-cat",
            timestamp: "19:25:00.000",
            service: "pg-orders-primary",
            level: "CRITICAL",
            message: "ACCESS EXCLUSIVE LOCK held by VACUUM FULL on orders — 100% checkouts stalled",
            plain: "The orders table was completely locked so no customer could place an order.",
            highlight: true,
          },
        ],
        availableCommands: [],
        choices: [],
        terminalNode: {
          status: "CATASTROPHIC",
          headline: "All checkouts blocked by exclusive lock",
          summary: "Running VACUUM FULL on orders locked every checkout write.",
          postmortemKeyTakeaway: "Never run VACUUM FULL on a live production table under load.",
        },
      },
    },
  },

  "net-305": {
    id: "net-305",
    code: "INC-NET-305",
    title: "Service Mesh mTLS & CoreDNS Outage",
    companyContext: "NovaMesh Retail — inventory-grpc & cluster CoreDNS",
    difficulty: "P0 Catastrophic",
    estimatedMinutes: 6,
    totalSteps: 5,
    stack: ["Envoy mTLS", "CoreDNS", "gRPC", "Kubernetes"],
    concepts: [
      {
        term: "mTLS Leaf Certificate",
        analogy:
          "A short-lived digital ID badge that internal microservices show each other before talking. Once it expires, calls fail in 2ms with 503.",
      },
      {
        term: "CoreDNS Negative Caching",
        analogy:
          "When the cluster phonebook remembers a temporary 'number not found' (`NXDOMAIN`) answer and keeps giving it out even after the service is back.",
      },
      {
        term: "Instant 503 Handshake Failure",
        analogy:
          "When errors happen in 3ms with low CPU and idle databases, the request is failing at the network/TLS handshake—not inside slow code.",
      },
    ],
    startNodeId: "net305-stage-1",
    nodes: {
      "net305-stage-1": {
        id: "net305-stage-1",
        stageIndex: 1,
        title: "Triage Instant 503 Handshake Failures",
        subtitle:
          "10:12 AM · Product pages return instant 503s from inventory-grpc, yet pod CPU and Postgres load are unusually low.",
        timeBudgetSec: 90,
        runbookSuggestions: [
          "Inspect verbose TLS/HTTP handshake output to see why calls fail in milliseconds.",
          "Check cluster CPU and DB utilization—low load with high 503s points to network, DNS, or TLS.",
          "Avoid scaling pods when requests fail before reaching application code.",
        ],
        subSteps: [
          {
            id: "net305-1-curl",
            label: "Inspect verbose TLS handshake with curl -Iv",
            requiredCommandFamily: ["curl"],
            unlockedHint: "Run a verbose probe against inventory-grpc to inspect TLS errors.",
            findingSummary:
              "TLS handshake failed: x509 certificate for inventory-grpc.mesh.local expired 12 minutes ago.",
            beginnerOptions: [
              {
                id: "n1a",
                label: "Run verbose TLS probe against inventory-grpc",
                summary: "Inspect TLS handshake negotiation and certificate validity.",
                command: "curl -Iv https://inventory-grpc.mesh.local/health",
              },
              {
                id: "n1b",
                label: "Check pod CPU and restart counts",
                summary: "Verify whether inventory pods are healthy or crashing.",
                command: "kubectl get pods",
              },
              {
                id: "n1c",
                label: "Inspect host process load",
                summary: "Check CPU load averages across cluster nodes.",
                command: "top",
              },
            ],
          },
          {
            id: "net305-1-act",
            label: "Inspect certificate expiry & cluster DNS resolution",
            requiredCommandFamily: ["openssl", "dig", "kubectl scale", "echo"],
            unlockedHint: "Inspect both the leaf cert chain and CoreDNS resolution before scaling.",
            findingSummary: "Isolated TLS handshake failure and moved to inspect cert & DNS state.",
            beginnerOptions: [],
            isFinalAction: true,
          },
        ],
        concepts: [
          {
            term: "curl -Iv (Verbose Handshake)",
            analogy:
              "Shows every secret handshake step—DNS lookup, TCP connect, and TLS certificate check—so you see the exact step that failed.",
          },
          {
            term: "x509 Certificate Expired",
            analogy:
              "The service's security badge passed its `NotAfter` expiry timestamp, so Envoy refuses to trust it.",
          },
        ],
        plainBrief: {
          situation:
            "Calls to `inventory-grpc` fail immediately with 503 errors while CPU and DB load are near zero.",
          stakes:
            "Scaling or restarting pods won't fix an expired TLS certificate or stale DNS record.",
          firstStep:
            "Run a verbose `curl -Iv` probe to inspect the TLS handshake failure.",
        },
        briefing: {
          en: "Step 1: Instant 503 failures on inventory-grpc with unusually low CPU and DB load. Run curl -Iv https://inventory-grpc.mesh.local/health to inspect the handshake failure.",
          hi: "चरण 1: कम CPU लोड के बावजूद `inventory-grpc` पर तुरंत 503 एरर आ रहे हैं। `curl -Iv` चलाकर TLS हैंडशेक जांचें।",
          kn: "ಹಂತ 1: ಕಡಿಮೆ CPU ಲೋಡ್ ಇದ್ದರೂ `inventory-grpc` ತಕ್ಷಣ 503 ದೋಷ ನೀಡುತ್ತಿದೆ. `curl -Iv` ರನ್ ಮಾಡಿ TLS ಹ್ಯಾಂಡ್‌ಶೇಕ್ ಪರಿಶೀಲಿಸಿ.",
        },
        guidedHint:
          "Run `curl -Iv https://inventory-grpc.mesh.local/health` to see the expired x509 mTLS certificate.",
        metrics: {
          errorRate: 74.0,
          p99LatencyMs: 145,
          uptimeScore: 26.0,
          revenueAtRiskUsd: 19200,
          activeConnections: 1400,
        },
        logs: [
          {
            id: "n305-l1",
            timestamp: "10:12:01.040",
            service: "envoy-sidecar-web",
            level: "CRITICAL",
            message:
              "503 UC upstream_reset_before_response_started: TLS error: CERTIFICATE_VERIFY_FAILED (inventory-grpc:8443)",
            plain:
              "The service mesh proxy rejected the connection in 3ms because inventory-grpc's security certificate failed verification.",
            highlight: true,
          },
          {
            id: "n305-l2",
            timestamp: "10:12:02.180",
            service: "coredns-5d78c",
            level: "WARN",
            message:
              "NXDOMAIN cached for inventory-grpc.mesh.local (negative_ttl=300s, hits=4120)",
            plain:
              "Cluster DNS cached a 'service not found' answer for 5 minutes and is handing it to thousands of requests.",
            highlight: true,
          },
          {
            id: "n305-l3",
            timestamp: "10:12:03.001",
            service: "inventory-grpc-01",
            level: "INFO",
            message: "cpu=4% mem=180Mi db_p95=9ms — idle (receiving no valid handshakes)",
            plain:
              "Inventory servers and the database are almost idle because calls fail before even reaching them.",
          },
        ],
        availableCommands: [
          {
            command: "curl -Iv https://inventory-grpc.mesh.local/health",
            aliases: ["curl -iv", "curl inventory"],
            description: "Inspect verbose TLS handshake and certificate verification errors.",
            output: [
              "* Trying 10.96.42.18:8443...",
              "* Server certificate: CN=inventory-grpc.mesh.local",
              "*   expire date: 10:00:00 UTC (EXPIRED 12m ago!)",
              "* SSL certificate problem: certificate has expired",
              "< HTTP/2 503 Service Unavailable (x-envoy-upstream-error: TLS_HANDSHAKE_FAILED)",
            ],
            unlocksClue: {
              id: "clue-305-cert",
              label: "Expired mTLS Leaf Certificate",
              detail: "inventory-grpc.mesh.local leaf certificate expired 12 minutes ago.",
            },
          },
        ],
        choices: [
          {
            id: "net305-c1-dns",
            label: "Inspect CoreDNS resolution & certificate issuer chain",
            commandEquivalent: "echo 'inspecting CoreDNS cache and mTLS cert chain'",
            impactSummary:
              "Check cluster DNS lookup records and internal mesh certificate issuer status.",
            riskLevel: "low",
            nextNodeId: "net305-stage-2",
            metricDelta: { errorRate: 0 },
            scoreDelta: { diagnostics: 20, mitigation: 18, composure: 18, communication: 18 },
            tags: ["tls-handshake-isolated"],
            isOptimal: true,
            outcomeNote: "Spotted the expired leaf cert in curl -Iv; checking CoreDNS next.",
          },
          {
            id: "net305-c1-scale",
            label: "Scale inventory-grpc deployment from 4 to 20 replicas",
            commandEquivalent: "kubectl scale deployment/inventory-grpc --replicas=20",
            impactSummary:
              "Add 16 extra inventory-grpc pods to absorb 503 upstream errors.",
            riskLevel: "high",
            nextNodeId: "net305-stage-2",
            metricDelta: { errorRate: 8, uptimeScore: -8 },
            scoreDelta: { diagnostics: 4, mitigation: 2, composure: 4, communication: 6 },
            tags: ["blind-scale"],
            isOptimal: false,
            outcomeNote: "New pods mounted the same expired cert and stayed at 4% CPU.",
          },
        ],
      },

      "net305-stage-2": {
        id: "net305-stage-2",
        stageIndex: 2,
        title: "Diagnose Stale CoreDNS Negative Cache",
        subtitle:
          "10:14 AM · Even after pods check in, some callers still get NXDOMAIN from CoreDNS.",
        timeBudgetSec: 90,
        runbookSuggestions: [
          "Query CoreDNS directly with dig to inspect NXDOMAIN responses and remaining negative TTL.",
          "Check why DNS lookups are failing alongside the expired mTLS leaf certificate.",
          "Confirm both failure modes before applying a single-sided fix.",
        ],
        subSteps: [
          {
            id: "net305-2-dig",
            label: "Query CoreDNS for inventory-grpc.mesh.local with dig",
            requiredCommandFamily: ["dig", "nslookup"],
            unlockedHint: "Check whether CoreDNS is serving a cached NXDOMAIN negative answer.",
            findingSummary:
              "CoreDNS returning cached NXDOMAIN (negative TTL 264s remaining) due to stale cache.",
            beginnerOptions: [
              {
                id: "n2a",
                label: "Query cluster DNS with dig",
                summary: "Inspect DNS status (NXDOMAIN vs NOERROR) and TTL for inventory-grpc.",
                command: "dig inventory-grpc.mesh.local",
              },
              {
                id: "n2b",
                label: "Inspect host TCP sockets",
                summary: "Check open connections across mesh sidecars.",
                command: "ss -s",
              },
            ],
          },
          {
            id: "net305-2-act",
            label: "Inspect mesh certificate rotation daemon status",
            requiredCommandFamily: ["openssl", "kubectl describe", "echo"],
            unlockedHint: "Check why the mTLS leaf cert did not auto-rotate before expiring.",
            findingSummary: "Confirmed dual fault: expired mTLS cert + stale CoreDNS NXDOMAIN cache.",
            beginnerOptions: [],
            isFinalAction: true,
          },
        ],
        concepts: [
          {
            term: "dig & NXDOMAIN",
            analogy:
              "`dig` asks the DNS phonebook for a service's IP address. `NXDOMAIN` means 'no such name exists.'",
          },
          {
            term: "Negative Cache TTL (300s)",
            analogy:
              "CoreDNS remembers a 'not found' answer for 5 minutes unless flushed, starving services even after recovery.",
          },
        ],
        plainBrief: {
          situation:
            "Alongside the expired certificate, CoreDNS is returning `NXDOMAIN` for `inventory-grpc.mesh.local`.",
          stakes:
            "Reloading the certificate alone won't restore traffic if CoreDNS keeps serving cached `NXDOMAIN` answers.",
          firstStep:
            "Run `dig inventory-grpc.mesh.local` to inspect the DNS response and TTL.",
        },
        briefing: {
          en: "Step 2: Diagnose CoreDNS negative caching. Run dig inventory-grpc.mesh.local to inspect the cached NXDOMAIN status and TTL.",
          hi: "चरण 2: `dig inventory-grpc.mesh.local` चलाकर CoreDNS नेगेटिव कैश और TTL की जांच करें।",
          kn: "ಹಂತ 2: `dig inventory-grpc.mesh.local` ರನ್ ಮಾಡಿ CoreDNS ಕ್ಯಾಶ್ ಮತ್ತು TTL ಪರಿಶೀಲಿಸಿ.",
        },
        guidedHint:
          "Run `dig inventory-grpc.mesh.local` to confirm the 300s cached NXDOMAIN.",
        metrics: {
          errorRate: 74.0,
          p99LatencyMs: 145,
          uptimeScore: 26.0,
          revenueAtRiskUsd: 19200,
          activeConnections: 1400,
        },
        logs: [
          {
            id: "n305-l2a",
            timestamp: "10:14:02.001",
            service: "coredns-5d78c",
            level: "ERROR",
            message: "cache_denial_hit qname=inventory-grpc.mesh.local rcode=NXDOMAIN ttl_left=264s",
            plain: "CoreDNS is still serving a cached 'not found' answer with 264 seconds left.",
            highlight: true,
          },
        ],
        availableCommands: [
          {
            command: "dig inventory-grpc.mesh.local",
            aliases: ["dig", "nslookup inventory-grpc.mesh.local"],
            description: "Inspect CoreDNS lookup response and negative cache TTL.",
            output: [
              ";; ->>HEADER<<- opcode: QUERY, status: NXDOMAIN, id: 41209",
              ";; AUTHORITY SECTION:",
              "mesh.local.   264   IN   SOA   ns.dns.cluster.local. (negative cache TTL=300s)",
              "DIAGNOSIS: CoreDNS cached a transient NXDOMAIN for 300s during rollout.",
            ],
            unlocksClue: {
              id: "clue-305-dns",
              label: "Stale CoreDNS Negative Cache (300s)",
              detail: "CoreDNS is serving cached NXDOMAIN for inventory-grpc.mesh.local.",
            },
          },
        ],
        choices: [
          {
            id: "net305-c2-cert",
            label: "Inspect mTLS certificate issuer & rotation logs",
            commandEquivalent: "openssl x509 -in /etc/mesh/leaf.crt -noout -dates",
            impactSummary:
              "Verify leaf certificate validity timestamps and CA rotation status.",
            riskLevel: "low",
            nextNodeId: "net305-stage-3",
            metricDelta: { errorRate: 0 },
            scoreDelta: { diagnostics: 20, mitigation: 18, composure: 18, communication: 18 },
            tags: ["coredns-negative-cache-found"],
            isOptimal: true,
            outcomeNote: "Confirmed stale CoreDNS negative cache; inspecting cert rotation next.",
          },
          {
            id: "net305-c2-delete-pods",
            label: "Delete all CoreDNS pods simultaneously",
            commandEquivalent: "kubectl delete pod -l k8s-app=kube-dns --all",
            impactSummary:
              "Force-delete all cluster DNS pods simultaneously to reset in-memory caches.",
            riskLevel: "high",
            nextNodeId: "net305-terminal-catastrophic",
            metricDelta: { errorRate: 25, uptimeScore: -25, revenueAtRiskUsd: 45000 },
            scoreDelta: { diagnostics: 0, mitigation: -20, composure: 0, communication: 0 },
            tags: ["cluster-dns-blackout"],
            isOptimal: false,
            outcomeNote: "Deleting all CoreDNS pods at once blacked out DNS for the entire cluster.",
          },
        ],
      },

      "net305-stage-3": {
        id: "net305-stage-3",
        stageIndex: 3,
        title: "Inspect Expired Leaf Cert & Sidecar Reload Hook",
        subtitle:
          "10:16 AM · Confirm why Envoy kept serving the expired leaf certificate.",
        timeBudgetSec: 90,
        runbookSuggestions: [
          "Inspect leaf certificate timestamps with openssl to verify a fresh cert exists on disk.",
          "Check why Envoy sidecars failed to hot-reload the renewed certificate.",
          "Prepare to trigger both cert hot-reload and CoreDNS cache flush together.",
        ],
        subSteps: [
          {
            id: "net305-3-ssl",
            label: "Check leaf cert expiry & rotated bundle via openssl",
            requiredCommandFamily: ["openssl", "cat"],
            unlockedHint: "Inspect /etc/mesh/leaf.crt dates and issuer status.",
            findingSummary:
              "Fresh CA-signed cert is ready on disk, but Envoy SDS hot-reload hook was disabled.",
            beginnerOptions: [
              {
                id: "n3a",
                label: "Inspect mTLS leaf certificate dates",
                summary: "Run openssl to verify expiry and check renewed cert availability.",
                command: "openssl x509 -in /etc/mesh/leaf.crt -noout -dates",
              },
              {
                id: "n3b",
                label: "Re-check CoreDNS dig response",
                summary: "Confirm negative cache TTL remaining on CoreDNS.",
                command: "dig inventory-grpc.mesh.local",
              },
            ],
          },
          {
            id: "net305-3-act",
            label: "Proceed to reload cert & flush CoreDNS cache",
            requiredCommandFamily: ["istioctl", "coredns", "echo"],
            unlockedHint: "Move to patch the mesh cert reload and CoreDNS negative TTL.",
            findingSummary: "Verified both fixes needed: cert hot-reload + CoreDNS flush.",
            beginnerOptions: [],
            isFinalAction: true,
          },
        ],
        concepts: [
          {
            term: "Hot Cert Reload (SDS)",
            analogy:
              "Swapping an expired ID badge in memory without dropping active connections or restarting pods.",
          },
        ],
        plainBrief: {
          situation:
            "A new certificate was issued, but Envoy sidecars never loaded it and CoreDNS still caches NXDOMAIN.",
          stakes:
            "Both the expired cert AND the stale DNS cache must be cleared for 503s to drop to 0%.",
          firstStep:
            "Run `openssl x509 -in /etc/mesh/leaf.crt -noout -dates` to verify cert status.",
        },
        briefing: {
          en: "Step 3: Inspect the expired leaf certificate with openssl to confirm the renewed cert is ready for hot-reload.",
          hi: "चरण 3: `openssl` से सर्टिफिकेट की तारीख जांचें कि नया सर्टिफिकेट हॉट-रीलोड के लिए तैयार है।",
          kn: "ಹಂತ 3: `openssl` ಮೂಲಕ ಹೊಸ ಸರ್ಟಿಫಿಕೇಟ್ ಹಾಟ್-ರೀಲೋಡ್‌ಗೆ ಸಿದ್ಧವಾಗಿದೆಯೇ ಎಂದು ಪರಿಶೀಲಿಸಿ.",
        },
        guidedHint:
          "Run `openssl x509 -in /etc/mesh/leaf.crt -noout -dates` in the terminal.",
        metrics: {
          errorRate: 74.0,
          p99LatencyMs: 145,
          uptimeScore: 26.0,
          revenueAtRiskUsd: 19200,
          activeConnections: 1400,
        },
        logs: [
          {
            id: "n305-l3",
            timestamp: "10:16:01.200",
            service: "cert-manager",
            level: "INFO",
            message: "renewed_cert_staged=/etc/mesh/leaf-new.crt valid_for=24h (awaiting sidecar reload)",
            plain: "A fresh 24-hour certificate is ready on disk, waiting for Envoy to reload it.",
          },
        ],
        availableCommands: [
          {
            command: "openssl x509 -in /etc/mesh/leaf.crt -noout -dates",
            aliases: ["openssl"],
            description: "Check active vs. staged mTLS certificate expiration timestamps.",
            output: [
              "ACTIVE /etc/mesh/leaf.crt     notAfter=10:00:00 UTC (EXPIRED)",
              "STAGED /etc/mesh/leaf-new.crt notAfter=+24h UTC (VALID)",
              "NOTE: Hot-reloading certs + flushing CoreDNS negative cache restores mesh traffic cleanly.",
            ],
            unlocksClue: {
              id: "clue-305-staged",
              label: "Valid Cert Staged — Awaiting Hot Reload",
              detail: "Fresh leaf cert is staged on disk; hot-reload + CoreDNS flush fixes both faults.",
            },
          },
        ],
        choices: [
          {
            id: "net305-c3-prep",
            label: "Prepare mTLS hot-reload & CoreDNS cache flush patch",
            commandEquivalent: "echo 'preparing mesh cert reload and CoreDNS flush'",
            impactSummary:
              "Configure hot certificate reload and CoreDNS negative TTL reduction.",
            riskLevel: "low",
            nextNodeId: "net305-stage-4",
            metricDelta: { errorRate: 0 },
            scoreDelta: { diagnostics: 20, mitigation: 18, composure: 18, communication: 18 },
            tags: ["dual-fault-confirmed"],
            isOptimal: true,
            outcomeNote: "Ready to apply combined cert reload + CoreDNS flush patch.",
          },
          {
            id: "net305-c3-disable-mtls",
            label: "Disable mTLS encryption cluster-wide",
            commandEquivalent: "istioctl authn policy set --mtls=PERMISSIVE --global",
            impactSummary:
              "Switch internal service mesh transport to plaintext HTTP across all namespaces.",
            riskLevel: "high",
            nextNodeId: "net305-terminal-degraded",
            metricDelta: { errorRate: -20, uptimeScore: 20 },
            scoreDelta: { diagnostics: 4, mitigation: 2, composure: 4, communication: 4 },
            tags: ["disabled-mtls-security"],
            isOptimal: false,
            outcomeNote:
              "Disabling mTLS violated zero-trust policy and still left CoreDNS NXDOMAIN errors active.",
          },
        ],
      },

      "net305-stage-4": {
        id: "net305-stage-4",
        stageIndex: 4,
        title: "Reload mTLS Cert & Flush CoreDNS Cache",
        subtitle:
          "10:18 AM · Apply both the certificate hot-reload and CoreDNS cache flush without dropping mTLS.",
        timeBudgetSec: 90,
        runbookSuggestions: [
          "Keep mTLS mode strict while triggering sidecar certificate hot-reload.",
          "Flush CoreDNS cache and cap negative_ttl_sec to <= 15s.",
          "Dry-run your mesh config patch before applying.",
        ],
        explainBack: {
          question:
            "In 1 sentence, why did inventory-grpc fail with instant 503s while CPU and DB load stayed near zero?",
          placeholder:
            "e.g. Because the expired mTLS cert and stale CoreDNS negative cache failed requests at the handshake before reaching app code...",
          expectedConcepts: [
            "cert",
            "mtls",
            "expired",
            "tls",
            "handshake",
            "coredns",
            "dns",
            "nxdomain",
            "cache",
          ],
          idealExplanation:
            "An expired mTLS leaf certificate and stale CoreDNS negative caching rejected requests during DNS/TLS handshake in milliseconds before they ever reached inventory-grpc code or the database.",
        },
        configPatch: {
          validatorId: "net-mtls-yaml",
          title: "Patch Mesh mTLS & CoreDNS Config",
          filename: "mesh-mtls-dns.yaml",
          language: "yaml",
          instructions:
            "Set cert_hot_reload: true, mtls_mode: strict, flush_coredns_cache: true, and lower coredns_negative_ttl_sec to <= 15 (e.g. 5).",
          initialContent: `service: inventory-grpc.mesh.local
mtls_mode: strict
cert_hot_reload: false
flush_coredns_cache: false
coredns_negative_ttl_sec: 300`,
          optimalChoiceId: "net305-c4-fix",
          riskyChoiceId: "net305-c4-plaintext",
        },
        subSteps: [
          {
            id: "net305-4-status",
            label: "Confirm CoreDNS & sidecar reload readiness",
            requiredCommandFamily: ["dig", "curl", "kubectl get"],
            unlockedHint: "Verify target service state before patching mesh-mtls-dns.yaml.",
            findingSummary: "Sidecars and CoreDNS pods healthy and ready for hot-reload.",
            beginnerOptions: [
              {
                id: "n4a",
                label: "Check CoreDNS & inventory pod status",
                summary: "Verify all CoreDNS and inventory pods are Running.",
                command: "kubectl get pods",
              },
              {
                id: "n4b",
                label: "Verify current dig NXDOMAIN response",
                summary: "Confirm stale negative cache is still present.",
                command: "dig inventory-grpc.mesh.local",
              },
            ],
          },
          {
            id: "net305-4-patch",
            label: "Hot-reload mTLS cert & flush CoreDNS negative cache",
            requiredCommandFamily: ["coredns flush", "cert_hot_reload", "istioctl"],
            unlockedHint:
              "Complete the explain-back check, patch mesh-mtls-dns.yaml, and apply.",
            findingSummary:
              "Fresh mTLS cert loaded and CoreDNS flushed—503 errors dropped from 74% to 0.1%!",
            beginnerOptions: [],
            isFinalAction: true,
          },
        ],
        concepts: [
          {
            term: "coredns_negative_ttl_sec",
            analogy:
              "Lowering negative cache TTL from 300s to 5s ensures a brief blip never turns into a 5-minute DNS blackout.",
          },
        ],
        plainBrief: {
          situation:
            "Both the renewed certificate and CoreDNS flush are ready to apply.",
          stakes:
            "Fixing both together keeps mTLS security strict and brings 503s to 0% immediately.",
          firstStep:
            "Complete the 1-sentence check, then patch `mesh-mtls-dns.yaml` and apply.",
        },
        briefing: {
          en: "Step 4: Reload the renewed mTLS certificate and flush the stale CoreDNS cache while keeping mTLS strict.",
          hi: "चरण 4: mTLS सर्टिफिकेट हॉट-रीलोड करें और CoreDNS कैश फ्लश करें।",
          kn: "ಹಂತ 4: mTLS ಸರ್ಟಿಫಿಕೇಟ್ ಹಾಟ್-ರೀಲೋಡ್ ಮಾಡಿ ಮತ್ತು CoreDNS ಕ್ಯಾಶ್ ಫ್ಲಶ್ ಮಾಡಿ.",
        },
        guidedHint:
          "Enable `cert_hot_reload: true`, `flush_coredns_cache: true`, keep `mtls_mode: strict`, and set `coredns_negative_ttl_sec: 5`.",
        metrics: {
          errorRate: 74.0,
          p99LatencyMs: 145,
          uptimeScore: 26.0,
          revenueAtRiskUsd: 19200,
          activeConnections: 1400,
        },
        logs: [
          {
            id: "n305-l4",
            timestamp: "10:18:00.000",
            service: "envoy-sidecar-web",
            level: "CRITICAL",
            message: "74% upstream 503 rate persisting on inventory-grpc.mesh.local",
            plain: "Three-quarters of inventory requests are still failing at TLS/DNS.",
          },
        ],
        availableCommands: [
          {
            command: "kubectl get pods",
            aliases: ["dig inventory-grpc.mesh.local"],
            description: "Confirm CoreDNS and inventory pods are ready for hot-reload.",
            output: [
              "coredns-5d78c-1a2b   1/1 Running | inventory-grpc-01   2/2 Running",
            ],
            unlocksClue: {
              id: "clue-305-ready",
              label: "Mesh Sidecars & CoreDNS Ready",
              detail: "Both layers ready for zero-downtime cert reload and DNS cache flush.",
            },
          },
        ],
        choices: [
          {
            id: "net305-c4-fix",
            label: "Hot-reload mTLS cert, flush CoreDNS & cap negative TTL to 5s",
            commandEquivalent:
              "istioctl cert-reload inventory-grpc && coredns flush --negative-ttl=5s",
            impactSummary:
              "Reload staged mTLS certificate across sidecars and flush stale CoreDNS NXDOMAIN entries.",
            riskLevel: "low",
            nextNodeId: "net305-stage-5",
            metricDelta: {
              errorRate: -73.8,
              p99LatencyMs: -60,
              uptimeScore: 73.8,
              revenueAtRiskUsd: -19200,
            },
            scoreDelta: { diagnostics: 18, mitigation: 22, composure: 20, communication: 18 },
            tags: ["mtls-reloaded", "coredns-flushed"],
            isOptimal: true,
            outcomeNote:
              "Sidecars loaded the valid 24h cert and CoreDNS flushed NXDOMAIN—503s dropped from 74% to 0.2%!",
          },
          {
            id: "net305-c4-plaintext",
            label: "Bypass mTLS verification without flushing CoreDNS",
            commandEquivalent: "istioctl authn policy set --mtls=PERMISSIVE",
            impactSummary:
              "Downgrade mesh transport to plaintext while leaving existing CoreDNS cache intact.",
            riskLevel: "high",
            nextNodeId: "net305-terminal-degraded",
            metricDelta: { errorRate: -30, uptimeScore: 30 },
            scoreDelta: { diagnostics: 2, mitigation: 0, composure: 4, communication: 4 },
            tags: ["disabled-mtls-security"],
            isOptimal: false,
            outcomeNote: "Plaintext bypass broke security policy and left DNS failures active.",
          },
        ],
      },

      "net305-stage-5": {
        id: "net305-stage-5",
        stageIndex: 5,
        title: "Verify TLS Handshake, DNS NOERROR & Submit RCA",
        subtitle:
          "10:20 AM · 503 errors dropped to 0.1%! Verify both curl -Iv and dig, then enable automated cert-expiry alerts.",
        timeBudgetSec: 90,
        runbookSuggestions: [
          "Verify valid mTLS handshake (200 OK) and DNS NOERROR resolution.",
          "Enable automated cert-expiry monitoring and SDS reload guardrails.",
          "Close the incident with a concise RCA.",
        ],
        subSteps: [
          {
            id: "net305-5-verify",
            label: "Verify 200 OK handshake & NOERROR DNS lookup",
            requiredCommandFamily: ["curl", "dig"],
            unlockedHint: "Run curl -Iv or dig to confirm both mTLS and CoreDNS are healthy.",
            findingSummary:
              "HTTP/2 200 OK with valid 24h mTLS cert and NOERROR DNS resolution.",
            beginnerOptions: [
              {
                id: "n5a",
                label: "Verify live mTLS handshake with curl -Iv",
                summary: "Confirm valid leaf certificate and 200 OK response.",
                command: "curl -Iv https://inventory-grpc.mesh.local/health",
              },
              {
                id: "n5b",
                label: "Verify DNS NOERROR with dig",
                summary: "Confirm CoreDNS resolves inventory-grpc.mesh.local cleanly.",
                command: "dig inventory-grpc.mesh.local",
              },
            ],
          },
          {
            id: "net305-5-rca",
            label: "Enable cert-expiry alert guardrail & close RCA",
            requiredCommandFamily: ["statuspage resolve", "cert-manager"],
            unlockedHint: "Add 6-hour pre-expiry alerting and submit the incident RCA.",
            findingSummary: "Automated cert rotation alerts live and incident closed.",
            beginnerOptions: [],
            isFinalAction: true,
          },
        ],
        concepts: [
          {
            term: "Cert-Expiry Guardrail",
            analogy:
              "Alerting engineers 6 hours before any mesh badge expires so no leaf cert ever silently hits `NotAfter` again.",
          },
        ],
        plainBrief: {
          situation:
            "Inventory calls are back to 99.9% success with valid mTLS encryption.",
          stakes:
            "Verify the handshake and add an automated cert-expiry alert before closing.",
          firstStep:
            "Run `curl -Iv https://inventory-grpc.mesh.local/health`, then submit the RCA.",
        },
        briefing: {
          en: "Step 5: Verify valid mTLS and DNS resolution, enable automated cert-expiry alerting, and submit your RCA.",
          hi: "चरण 5: `curl -Iv` से mTLS और DNS सत्यापित करें और सर्टिफिकेट अलर्ट के साथ RCA सबमिट करें।",
          kn: "ಹಂತ 5: `curl -Iv` ಮೂಲಕ mTLS ಮತ್ತು DNS ಪರಿಶೀಲಿಸಿ RCA ಸಲ್ಲಿಸಿ.",
        },
        guidedHint:
          "Run `curl -Iv https://inventory-grpc.mesh.local/health` and submit the RCA with cert-expiry alerting.",
        metrics: {
          errorRate: 0.1,
          p99LatencyMs: 85,
          uptimeScore: 99.9,
          revenueAtRiskUsd: 0,
          activeConnections: 1950,
        },
        logs: [
          {
            id: "n305-l5",
            timestamp: "10:20:01.000",
            service: "envoy-sidecar-web",
            level: "INFO",
            message: "mTLS handshake OK (valid 24h); CoreDNS NOERROR; 503_rate=0.0%",
            plain: "Encrypted mesh calls and DNS lookups are both healthy with 0% errors.",
            highlight: true,
          },
        ],
        availableCommands: [
          {
            command: "curl -Iv https://inventory-grpc.mesh.local/health",
            aliases: ["dig inventory-grpc.mesh.local", "curl health"],
            description: "Confirm 200 OK mTLS handshake and NOERROR DNS lookup.",
            output: [
              "* DNS: NOERROR -> 10.96.42.18 (negative_ttl=5s)",
              "* Server certificate: valid for 24h (mTLS STRICT)",
              "< HTTP/2 200 OK (latency=14ms)",
            ],
            unlocksClue: {
              id: "clue-305-verified",
              label: "mTLS Strict & CoreDNS Verified",
              detail: "Valid 24h cert active and DNS resolving with NOERROR in 14ms.",
            },
          },
        ],
        choices: [
          {
            id: "net305-c5-rca",
            label: "Enable 6h cert-expiry alert, SDS healthcheck & submit RCA",
            commandEquivalent:
              "cert-manager alert set --lead-time=6h && statuspage resolve --rca",
            impactSummary:
              "Add automated certificate expiry alerting and close INC-NET-305 with an RCA.",
            riskLevel: "low",
            nextNodeId: "net305-terminal-resolved",
            metricDelta: { errorRate: -0.1, uptimeScore: 0.09 },
            scoreDelta: { diagnostics: 18, mitigation: 20, composure: 18, communication: 24 },
            tags: ["mtls-strict-preserved", "cert-expiry-guardrail", "blameless-rca"],
            isOptimal: true,
            outcomeNote: "Cert-expiry alerting enabled and INC-NET-305 closed cleanly.",
          },
          {
            id: "net305-c5-skip",
            label: "Close incident without cert-expiry monitoring",
            commandEquivalent: "statuspage resolve --skip-guardrail",
            impactSummary:
              "Resolve INC-NET-305 immediately without adding certificate rotation alerts.",
            riskLevel: "medium",
            nextNodeId: "net305-terminal-degraded",
            metricDelta: { errorRate: 0 },
            scoreDelta: { diagnostics: 10, mitigation: 10, composure: 12, communication: 8 },
            tags: ["skipped-guardrail"],
            isOptimal: false,
            outcomeNote: "Closed ticket without adding automated cert-expiry alerting.",
          },
        ],
      },

      "net305-terminal-resolved": {
        id: "net305-terminal-resolved",
        stageIndex: 5,
        title: "Fixed — mTLS strict & CoreDNS healthy",
        subtitle: "0% 503 handshake errors, valid 24h cert loaded, and 5s negative DNS TTL.",
        timeBudgetSec: 0,
        briefing: {
          en: "Outstanding debugging! You recognized instant 503s with low CPU as a network/TLS fault, caught both the expired mTLS cert and stale CoreDNS negative cache, and fixed both cleanly without disabling encryption.",
          hi: "शानदार काम! आपने एक्सपायर्ड mTLS सर्टिफिकेट और CoreDNS कैश दोनों को बिना सुरक्षा बंद किए ठीक किया।",
          kn: "ಅದ್ಭುತ ಕೆಲಸ! ನೀವು mTLS ಸರ್ಟಿಫಿಕೇಟ್ ಮತ್ತು CoreDNS ಕ್ಯಾಶ್ ಎರಡನ್ನೂ ಸುರಕ್ಷಿತವಾಗಿ ಸರಿಪಡಿಸಿದ್ದೀರಿ.",
        },
        guidedHint: "Open your scorecard to view your weighted pillar breakdown.",
        metrics: {
          errorRate: 0.0,
          p99LatencyMs: 85,
          uptimeScore: 99.99,
          revenueAtRiskUsd: 0,
          activeConnections: 1950,
        },
        logs: [
          {
            id: "n305-ok",
            timestamp: "10:21:00.000",
            service: "incident-commander",
            level: "INFO",
            message: "INC-NET-305 RESOLVED — Strict mTLS restored, CoreDNS flushed, alerts live.",
            plain: "Incident closed: mesh handshakes and DNS are healthy.",
            highlight: true,
          },
        ],
        availableCommands: [],
        choices: [],
        terminalNode: {
          status: "RESOLVED",
          headline: "mTLS & CoreDNS outage resolved cleanly",
          summary:
            "You diagnosed the expired leaf cert via curl -Iv and stale NXDOMAIN via dig, then hot-reloaded certs and flushed CoreDNS without dropping strict mTLS.",
          postmortemKeyTakeaway:
            "Instant 503s with idle CPU/DB point to DNS or TLS handshakes; keep CoreDNS negative TTL short and alert on cert rotation failures early.",
        },
      },

      "net305-terminal-degraded": {
        id: "net305-terminal-degraded",
        stageIndex: 5,
        title: "Fixed, with security or guardrail gaps",
        subtitle: "Disabling mTLS or skipping cert-expiry alerting weakened reliability.",
        timeBudgetSec: 0,
        briefing: {
          en: "Traffic recovered after intervention, though downgrading mTLS or skipping guardrails created avoidable risk.",
          hi: "ट्रैफ़िक बहाल हो गया है, लेकिन mTLS बंद करने से सुरक्षा जोखिम बढ़ा।",
          kn: "ಟ್ರಾಫಿಕ್ ಮರಳಿದೆ, ಆದರೆ mTLS ನಿಲ್ಲಿಸಿದ್ದರಿಂದ ಸುರಕ್ಷತಾ ಅಪಾಯ ಹೆಚ್ಚಾಯಿತು.",
        },
        guidedHint: "Open your scorecard to inspect the deduction breakdown.",
        metrics: {
          errorRate: 2.8,
          p99LatencyMs: 310,
          uptimeScore: 93.0,
          revenueAtRiskUsd: 1600,
          activeConnections: 1700,
        },
        logs: [
          {
            id: "n305-deg",
            timestamp: "10:22:00.000",
            service: "incident-commander",
            level: "WARN",
            message: "INC-NET-305 CONTAINED (DEGRADED) — mTLS bypass or missing alert guardrail.",
            plain: "Recovered, but security policy or monitoring still needs remediation.",
            highlight: true,
          },
        ],
        availableCommands: [],
        choices: [],
        terminalNode: {
          status: "DEGRADED",
          headline: "Restored with weakened mTLS or missing alerts",
          summary: "Downgrading mTLS or skipping cert-expiry alerts left systemic risk.",
          postmortemKeyTakeaway: "Hot-reload renewed certificates rather than disabling mTLS encryption.",
        },
      },

      "net305-terminal-catastrophic": {
        id: "net305-terminal-catastrophic",
        stageIndex: 5,
        title: "Cluster-wide DNS blackout triggered",
        subtitle: "Deleting all CoreDNS pods simultaneously broke service discovery across every namespace.",
        timeBudgetSec: 0,
        briefing: {
          en: "Cluster DNS blackout! Deleting all CoreDNS pods at once disrupted every service in the cluster.",
          hi: "सभी CoreDNS पॉड्स एक साथ डिलीट करने से पूरे क्लस्टर में DNS बंद हो गया।",
          kn: "ಎಲ್ಲಾ CoreDNS ಪಾಡ್‌ಗಳನ್ನು ಒಟ್ಟಿಗೆ ಅಳಿಸಿದ್ದರಿಂದ ಪೂರ್ಣ ಕ್ಲಸ್ಟರ್ DNS ಸ್ಥಗಿತಗೊಂಡಿತು.",
        },
        guidedHint: "Review your scorecard to inspect the blast radius.",
        metrics: {
          errorRate: 99.5,
          p99LatencyMs: 9500,
          uptimeScore: 0.5,
          revenueAtRiskUsd: 78000,
          activeConnections: 300,
        },
        logs: [
          {
            id: "n305-cat",
            timestamp: "10:15:30.000",
            service: "kube-dns",
            level: "CRITICAL",
            message: "0/3 CoreDNS replicas available — cluster-wide DNS resolution failed",
            plain: "Every service in the cluster lost DNS resolution at the same time.",
            highlight: true,
          },
        ],
        availableCommands: [],
        choices: [],
        terminalNode: {
          status: "CATASTROPHIC",
          headline: "Cluster DNS blackout after deleting CoreDNS pods",
          summary: "Deleting all kube-dns pods simultaneously broke every microservice in production.",
          postmortemKeyTakeaway: "Flush CoreDNS cache cleanly or perform a staggered rollout—never delete all DNS pods at once.",
        },
      },
    },
  },

  "k8s-819": {
    id: "k8s-819",
    code: "INC-K8S-819",
    title: "Unbounded Heap Memory Leak & OOM Storm",
    companyContext: "FindFast Search — search-worker Kubernetes deployment",
    difficulty: "P1 Critical",
    estimatedMinutes: 5,
    totalSteps: 5,
    stack: ["Kubernetes", "cgroups (2Gi)", "Go/Node Search Worker", "Git Rollout"],
    concepts: [
      {
        term: "OOMKilled (Exit Code 137)",
        analogy:
          "Linux's emergency kill switch (`SIGKILL`) when a container hits its 2Gi cgroup memory ceiling.",
      },
      {
        term: "Unbounded In-Memory Cache",
        analogy:
          "A map that keeps storing every search query forever without evicting old entries—causing RAM to climb like a staircase until crash.",
      },
      {
        term: "Rollback vs. Horizontal Scale",
        analogy:
          "Adding more pods only buys a few minutes before every new pod leaks to 2Gi too; rolling back fixes the leak permanently.",
      },
    ],
    startNodeId: "k8s819-stage-1",
    nodes: {
      "k8s819-stage-1": {
        id: "k8s819-stage-1",
        stageIndex: 1,
        title: "Inspect Pod Memory & Restart Storm",
        subtitle:
          "3:40 PM · Search timeouts are spiking right after search-worker v4.7.0 deployed. Pods are restarting every 4 minutes.",
        timeBudgetSec: 90,
        runbookSuggestions: [
          "Inspect live container memory utilization via kubectl top pods.",
          "Check pod restart counts and CrashLoopBackOff state across search-worker.",
          "Avoid scaling leaking pods before diagnosing why they hit their memory ceiling.",
        ],
        subSteps: [
          {
            id: "k8s819-1-top",
            label: "Inspect search-worker RAM usage via kubectl top pods",
            requiredCommandFamily: ["kubectl top", "k top", "kubectl get", "k get", "top"],
            unlockedHint: "Check whether search-worker pods are climbing toward their 2Gi RAM limit.",
            findingSummary:
              "search-worker pods sit at 1980Mi–2040Mi / 2Gi with rising restart counts (11–14).",
            beginnerOptions: [
              {
                id: "k819-1a",
                label: "Check container memory via kubectl top pods",
                summary: "Inspect live CPU and RAM consumption across search-worker pods.",
                command: "kubectl top pods",
              },
              {
                id: "k819-1b",
                label: "Check Postgres active queries",
                summary: "Verify whether the search database is locked.",
                command: "pg_stat_activity",
              },
              {
                id: "k819-1c",
                label: "Check live TCP socket counts",
                summary: "Inspect open socket counts across worker nodes.",
                command: "ss -s",
              },
            ],
          },
          {
            id: "k8s819-1-act",
            label: "Check container termination reason or adjust replicas",
            requiredCommandFamily: ["kubectl describe", "kubectl scale", "echo"],
            unlockedHint: "Confirm the exact container exit code before scaling replicas.",
            findingSummary: "Spotted 2Gi memory pressure on search-worker; checking describe next.",
            beginnerOptions: [],
            isFinalAction: true,
          },
        ],
        concepts: [
          {
            term: "kubectl top pods",
            analogy:
              "A live dashboard showing exact CPU and RAM (`1998Mi`) each container is burning right now.",
          },
          {
            term: "cgroup Memory Limit (2Gi)",
            analogy:
              "A hard 2-gigabyte fence around each container. The instant heap hits 2,048Mi, the kernel kills it.",
          },
        ],
        plainBrief: {
          situation:
            "Search queries are failing as `search-worker` pods restart every few minutes after v4.7.0 deployed.",
          stakes:
            "Adding more replicas only buys a few minutes because every new pod leaks RAM at the same rate.",
          firstStep:
            "Run `kubectl top pods` to check memory consumption across `search-worker`.",
        },
        briefing: {
          en: "Step 1: Search workers are restarting in a storm right after v4.7.0 deployed. Run kubectl top pods to inspect live container memory and CPU usage.",
          hi: "चरण 1: v4.7.0 डिप्लॉय होने के बाद `search-worker` पॉड्स बार-बार रीस्टार्ट हो रहे हैं। `kubectl top pods` चलाकर मेमोरी उपयोग देखें।",
          kn: "ಹಂತ 1: v4.7.0 ಬಿಡುಗಡೆಯ ನಂತರ `search-worker` ಪಾಡ್‌ಗಳು ಪದೇ ಪದೇ ರೀಸ್ಟಾರ್ಟ್ ಆಗುತ್ತಿವೆ. `kubectl top pods` ರನ್ ಮಾಡಿ RAM ಬಳಕೆ ನೋಡಿ.",
        },
        guidedHint:
          "Run `kubectl top pods` to see `search-worker` containers pegged near `2040Mi` (2Gi).",
        metrics: {
          errorRate: 54.0,
          p99LatencyMs: 4200,
          uptimeScore: 46.0,
          revenueAtRiskUsd: 11200,
          activeConnections: 3200,
        },
        logs: [
          {
            id: "k819-l1",
            timestamp: "15:40:01.020",
            service: "kubelet-node-09",
            level: "CRITICAL",
            message:
              "OOM event on search-worker-7c4d-2x9k: memory.current=2147483648 (2Gi cgroup limit)",
            plain:
              "A search-worker container hit its 2GB memory ceiling and was forcefully killed by Linux.",
            highlight: true,
          },
          {
            id: "k819-l2",
            timestamp: "15:40:02.410",
            service: "search-gateway",
            level: "ERROR",
            message:
              "503 upstream_unavailable: search-worker pool down to 1/4 ready endpoints",
            plain:
              "Three of four search servers are restarting, leaving one overwhelmed server to drop traffic.",
            highlight: true,
          },
        ],
        availableCommands: [
          {
            command: "kubectl top pods",
            aliases: ["k top pods", "kubectl get pods", "k get pods"],
            description: "Inspect live CPU and RAM usage across search-worker containers.",
            output: [
              "NAME                          CPU(cores)   MEMORY(bytes)   RESTARTS   STATUS",
              "search-worker-7c4d-2x9k       310m         2038Mi / 2Gi    12         CrashLoopBackOff",
              "search-worker-7c4d-8m1q       290m         1992Mi / 2Gi    11         Running",
              "search-worker-7c4d-4p7z       305m         2041Mi / 2Gi    14         CrashLoopBackOff",
              "search-api-gateway-1a2b       120m         210Mi / 1Gi     0          Running",
            ],
            unlocksClue: {
              id: "clue-819-top",
              label: "search-worker Pegged at 2Gi RAM",
              detail: "search-worker pods climb straight to 2,048Mi and restart 11–14 times.",
            },
          },
        ],
        choices: [
          {
            id: "k8s819-c1-describe",
            label: "Inspect pod events & exit code via kubectl describe pod",
            commandEquivalent: "echo 'inspecting search-worker termination state'",
            impactSummary:
              "Verify container Last State, exit code, and cgroup OOM events for search-worker.",
            riskLevel: "low",
            nextNodeId: "k8s819-stage-2",
            metricDelta: { errorRate: 0 },
            scoreDelta: { diagnostics: 20, mitigation: 18, composure: 18, communication: 18 },
            tags: ["triage-first", "memory-pressure-spotted"],
            isOptimal: true,
            outcomeNote: "Confirmed 2Gi RAM saturation; inspecting exit code in kubectl describe.",
          },
          {
            id: "k8s819-c1-scale",
            label: "Scale search-worker deployment from 4 to 20 replicas",
            commandEquivalent: "kubectl scale deployment/search-worker --replicas=20",
            impactSummary:
              "Launch 16 additional search-worker pods to spread incoming search requests.",
            riskLevel: "high",
            nextNodeId: "k8s819-stage-2",
            metricDelta: { errorRate: 10, uptimeScore: -10, revenueAtRiskUsd: 5500 },
            scoreDelta: { diagnostics: 4, mitigation: 2, composure: 4, communication: 6 },
            tags: ["horizontal-scale-leak"],
            isOptimal: false,
            outcomeNote:
              "Extra replicas bought 3 minutes before all 20 pods leaked to 2Gi and entered OOM storm.",
          },
        ],
      },

      "k8s819-stage-2": {
        id: "k8s819-stage-2",
        stageIndex: 2,
        title: "Confirm OOMKilled (Exit Code 137)",
        subtitle:
          "3:42 PM · Verify container Last State and cgroup limits via kubectl describe pod.",
        timeBudgetSec: 90,
        runbookSuggestions: [
          "Inspect Last State, Reason, and Exit Code on a crashing search-worker pod.",
          "Confirm whether memory grows monotonically after each restart (classic heap leak).",
          "Trace the leak in recent code commits rather than raising RAM ceilings blindly.",
        ],
        subSteps: [
          {
            id: "k8s819-2-desc",
            label: "Inspect termination state with kubectl describe pod",
            requiredCommandFamily: ["kubectl describe", "k describe"],
            unlockedHint: "Check Last State, Reason (OOMKilled), and Exit Code (137).",
            findingSummary:
              "Last State: Terminated, Reason: OOMKilled, Exit Code: 137 at 2Gi cgroup limit.",
            beginnerOptions: [
              {
                id: "k819-2a",
                label: "Run kubectl describe pod on search-worker",
                summary: "Inspect termination reason, exit code, and configured memory limit.",
                command: "kubectl describe pod search-worker-7c4d-2x9k",
              },
              {
                id: "k819-2b",
                label: "Check Redis client pool",
                summary: "Verify cache connections are unaffected.",
                command: "redis-cli info clients",
              },
            ],
          },
          {
            id: "k8s819-2-act",
            label: "Inspect recent search-worker deployment diff",
            requiredCommandFamily: ["git diff", "git log", "kubectl set", "echo"],
            unlockedHint: "Check what v4.7.0 changed in heap allocation before resizing limits.",
            findingSummary: "Confirmed Exit Code 137 (OOMKilled); checking v4.7.0 git diff.",
            beginnerOptions: [],
            isFinalAction: true,
          },
        ],
        concepts: [
          {
            term: "Exit Code 137 (128 + 9)",
            analogy:
              "Linux code `137` means signal 9 (`SIGKILL`)—the kernel OOM killer terminated the container immediately.",
          },
        ],
        plainBrief: {
          situation:
            "`search-worker` pods restart every 4 minutes as RAM hits 2Gi.",
          stakes:
            "Confirming `OOMKilled (Exit Code 137)` proves this is a heap leak, not a network crash.",
          firstStep:
            "Run `kubectl describe pod search-worker-7c4d-2x9k` to inspect the exit code.",
        },
        briefing: {
          en: "Step 2: Run kubectl describe pod search-worker-7c4d-2x9k to confirm OOMKilled Exit Code 137 and inspect memory limits.",
          hi: "चरण 2: `kubectl describe pod` चलाकर OOMKilled और Exit Code 137 की पुष्टि करें।",
          kn: "ಹಂತ 2: `kubectl describe pod` ರನ್ ಮಾಡಿ OOMKilled (Exit Code 137) ಖಚಿತಪಡಿಸಿ.",
        },
        guidedHint:
          "Run `kubectl describe pod search-worker-7c4d-2x9k` to confirm Exit Code 137.",
        metrics: {
          errorRate: 54.0,
          p99LatencyMs: 4200,
          uptimeScore: 46.0,
          revenueAtRiskUsd: 11200,
          activeConnections: 3200,
        },
        logs: [
          {
            id: "k819-l2",
            timestamp: "15:42:01.000",
            service: "search-worker-7c4d-8m1q",
            level: "WARN",
            message: "heap_alloc_mb=1890 (+115MB/min monotonic growth; GC unable to reclaim)",
            plain: "Worker memory grows by 115MB every minute and garbage collection cannot free it.",
            highlight: true,
          },
        ],
        availableCommands: [
          {
            command: "kubectl describe pod search-worker-7c4d-2x9k",
            aliases: ["kubectl describe pod", "kubectl describe"],
            description: "Inspect termination state, OOMKilled reason, and 2Gi memory limit.",
            output: [
              "Container: search-worker (image: findfast/search-worker:v4.7.0)",
              "  Limits:     memory: 2Gi | cpu: 1000m",
              "  Last State: Terminated",
              "    Reason:     OOMKilled",
              "    Exit Code:  137",
              "Events: Warning BackOff — Heap reached 2Gi cgroup limit within 4m of startup.",
            ],
            unlocksClue: {
              id: "clue-819-oom",
              label: "OOMKilled Exit Code 137 (v4.7.0)",
              detail: "search-worker v4.7.0 leaks heap to 2Gi in 4 minutes and gets OOMKilled.",
            },
          },
        ],
        choices: [
          {
            id: "k8s819-c2-diff",
            label: "Inspect v4.7.0 commit diff for heap allocations",
            commandEquivalent: "echo 'inspecting search-worker v4.7.0 git diff'",
            impactSummary:
              "Review code changes introduced in v4.7.0 for unbounded caches or leaked references.",
            riskLevel: "low",
            nextNodeId: "k8s819-stage-3",
            metricDelta: { errorRate: 0 },
            scoreDelta: { diagnostics: 20, mitigation: 18, composure: 18, communication: 18 },
            tags: ["oom-exit-137-verified"],
            isOptimal: true,
            outcomeNote: "Confirmed Exit Code 137 on v4.7.0; inspecting git diff next.",
          },
          {
            id: "k8s819-c2-bump",
            label: "Increase container memory limit to 8Gi",
            commandEquivalent: "kubectl set resources deploy/search-worker --limits=memory=8Gi",
            impactSummary:
              "Raise pod memory ceilings from 2Gi to 8Gi across the search-worker deployment.",
            riskLevel: "medium",
            nextNodeId: "k8s819-terminal-degraded",
            metricDelta: { errorRate: -15, uptimeScore: 15 },
            scoreDelta: { diagnostics: 4, mitigation: 4, composure: 6, communication: 6 },
            tags: ["masked-heap-leak"],
            isOptimal: false,
            outcomeNote: "Raising RAM to 8Gi only delayed the same leak by 18 minutes.",
          },
        ],
      },

      "k8s819-stage-3": {
        id: "k8s819-stage-3",
        stageIndex: 3,
        title: "Locate Unbounded Heap Leak in git diff",
        subtitle:
          "3:44 PM · Inspect the commit deployed in v4.7.0 right before the OOM storm began.",
        timeBudgetSec: 90,
        runbookSuggestions: [
          "Inspect git diff HEAD~1 to find the unbounded in-memory structure in v4.7.0.",
          "Verify that revision v4.6.9 used a bounded LRU cache without leaking.",
          "Prepare a clean rollout undo rather than removing cgroup limits.",
        ],
        subSteps: [
          {
            id: "k8s819-3-diff",
            label: "Inspect v4.7.0 code change with git diff HEAD~1",
            requiredCommandFamily: ["git diff", "git log"],
            unlockedHint: "Review the search cache change introduced in v4.7.0.",
            findingSummary:
              "Commit 9c22f10 replaced bounded LRU(5000) with an unbounded global queryCache Map.",
            beginnerOptions: [
              {
                id: "k819-3a",
                label: "Inspect latest commit diff",
                summary: "View code changes introduced in search-worker v4.7.0.",
                command: "git diff HEAD~1",
              },
              {
                id: "k819-3b",
                label: "Check rollout revision history",
                summary: "List previous Kubernetes deployment revisions.",
                command: "kubectl rollout history deployment/search-worker",
              },
            ],
          },
          {
            id: "k8s819-3-act",
            label: "Confirm revision history & move to rollback",
            requiredCommandFamily: ["kubectl rollout", "kubectl patch"],
            unlockedHint: "Verify revision 27 (v4.6.9) is clean before applying the rollback.",
            findingSummary: "Verified v4.6.9 (revision 27) uses bounded LRU caching.",
            beginnerOptions: [],
            isFinalAction: true,
          },
        ],
        concepts: [
          {
            term: "Bounded LRU Cache",
            analogy:
              "A notepad with a fixed 5,000-line cap that erases the oldest entry whenever a new one arrives—so memory stays flat.",
          },
        ],
        plainBrief: {
          situation:
            "`search-worker` v4.7.0 is leaking ~115MB/min until hitting 2Gi.",
          stakes:
            "Finding the unbounded Map in `git diff` proves a rollback to `v4.6.9` solves the leak cleanly.",
          firstStep:
            "Run `git diff HEAD~1` to inspect what v4.7.0 changed.",
        },
        briefing: {
          en: "Step 3: Run git diff HEAD~1 to inspect the unbounded heap allocation introduced in search-worker v4.7.0.",
          hi: "चरण 3: `git diff HEAD~1` चलाकर v4.7.0 में हुई मेमोरी लीक खोजें।",
          kn: "ಹಂತ 3: `git diff HEAD~1` ರನ್ ಮಾಡಿ v4.7.0 ನಲ್ಲಿನ ಮೆಮೊರಿ ಲೀಕ್ ಕಂಡುಹಿಡಿಯಿರಿ.",
        },
        guidedHint:
          "Run `git diff HEAD~1`—v4.7.0 replaced `new LRUCache({ max: 5000 })` with an unbounded `new Map()`.",
        metrics: {
          errorRate: 54.0,
          p99LatencyMs: 4200,
          uptimeScore: 46.0,
          revenueAtRiskUsd: 11200,
          activeConnections: 3200,
        },
        logs: [
          {
            id: "k819-l3",
            timestamp: "15:25:00.000",
            service: "deploy-bot",
            level: "INFO",
            message: "deployed search-worker v4.7.0 (commit 9c22f10) — perf: in-memory query cache",
            plain: "Release v4.7.0 deployed 15 minutes ago, right before the OOM storm started.",
          },
        ],
        availableCommands: [
          {
            command: "git diff HEAD~1",
            aliases: ["git diff", "git log -1 -p"],
            description: "Inspect code lines changed in search-worker v4.7.0.",
            output: [
              "commit 9c22f10 — perf: cache parsed search embeddings (v4.7.0)",
              "--- a/src/cache/queryCache.ts",
              "+++ b/src/cache/queryCache.ts",
              "- export const queryCache = new LRUCache({ max: 5000 });",
              "+ // unbounded map never evicts entries -> leaks ~115MB/min!",
              "+ export const queryCache = new Map<string, Float32Array>();",
            ],
            unlocksClue: {
              id: "clue-819-leak",
              label: "Unbounded Map Replaced Bounded LRU",
              detail: "Commit 9c22f10 replaced LRUCache(5000) with an unbounded Map that never evicts.",
            },
          },
        ],
        choices: [
          {
            id: "k8s819-c3-prep",
            label: "Inspect rollout history for clean revision v4.6.9",
            commandEquivalent: "kubectl rollout history deployment/search-worker",
            impactSummary:
              "Check saved deployment revisions for search-worker before initiating rollback.",
            riskLevel: "low",
            nextNodeId: "k8s819-stage-4",
            metricDelta: { errorRate: 0 },
            scoreDelta: { diagnostics: 20, mitigation: 18, composure: 18, communication: 18 },
            tags: ["heap-leak-located"],
            isOptimal: true,
            outcomeNote: "Confirmed unbounded Map leak in commit 9c22f10; revision 27 ready.",
          },
          {
            id: "k8s819-c3-nolimit",
            label: "Remove 2Gi cgroup memory limits from deployment spec",
            commandEquivalent: "kubectl patch deploy/search-worker --type=json -p='[{\"op\":\"remove\",\"path\":\"/spec/template/spec/containers/0/resources/limits/memory\"}]'",
            impactSummary:
              "Remove container memory limits so pods can allocate host memory beyond 2Gi.",
            riskLevel: "high",
            nextNodeId: "k8s819-terminal-degraded",
            metricDelta: { errorRate: 14, uptimeScore: -14 },
            scoreDelta: { diagnostics: 2, mitigation: 0, composure: 4, communication: 4 },
            tags: ["removed-cgroup-limits"],
            isOptimal: false,
            outcomeNote: "Unbounded workers consumed node RAM and starved neighboring workloads.",
          },
        ],
      },

      "k8s819-stage-4": {
        id: "k8s819-stage-4",
        stageIndex: 4,
        title: "Roll Back search-worker to v4.6.9",
        subtitle:
          "3:46 PM · Roll back to bounded-LRU build v4.6.9 (revision 27) to stop the OOM storm immediately.",
        timeBudgetSec: 90,
        runbookSuggestions: [
          "Revert search-worker to image v4.6.9 with bounded LRU eviction enabled.",
          "Keep the 2Gi cgroup memory limit intact as a safety boundary.",
          "Avoid masking the leak with horizontal scaling or oversized RAM limits.",
        ],
        explainBack: {
          question:
            "In 1 sentence, why did horizontal scaling fail to stop the OOM storm on search-worker?",
          placeholder:
            "e.g. Because v4.7.0 uses an unbounded Map that never evicts entries, so every new pod also leaks until hitting 2Gi...",
          expectedConcepts: [
            "leak",
            "map",
            "unbounded",
            "evict",
            "lru",
            "2gi",
            "memory",
            "ram",
            "oom",
            "heap",
          ],
          idealExplanation:
            "Release v4.7.0 replaced a bounded LRU cache with an unbounded Map that never evicts entries, so every new replica also leaks memory until hitting the 2Gi cgroup limit and getting OOMKilled.",
        },
        configPatch: {
          validatorId: "k8s-oom-yaml",
          title: "Patch search-worker Manifest & Roll Back",
          filename: "search-worker-deploy.yaml",
          language: "yaml",
          instructions:
            "Roll back image_tag to v4.6.9, set cache_eviction: lru_bounded, and keep memory_limit: 2Gi.",
          initialContent: `service: search-worker
image_tag: v4.7.0
cache_eviction: unbounded_map
memory_limit: 2Gi`,
          optimalChoiceId: "k8s819-c4-undo",
          riskyChoiceId: "k8s819-c4-scale",
        },
        subSteps: [
          {
            id: "k8s819-4-hist",
            label: "Confirm revision 27 corresponds to v4.6.9",
            requiredCommandFamily: ["kubectl rollout history", "rollout history", "kubectl get"],
            unlockedHint: "Verify revision 27 before rolling back search-worker.",
            findingSummary: "Revision 27 (v4.6.9) verified with flat ~420Mi bounded LRU usage.",
            beginnerOptions: [
              {
                id: "k819-4a",
                label: "Check deployment rollout history",
                summary: "Inspect saved Kubernetes revision numbers for search-worker.",
                command: "kubectl rollout history deployment/search-worker",
              },
              {
                id: "k819-4b",
                label: "Check live pod memory usage",
                summary: "Confirm current pods are still hitting 2Gi.",
                command: "kubectl top pods",
              },
            ],
          },
          {
            id: "k8s819-4-patch",
            label: "Roll back to v4.6.9 (kubectl rollout undo / patch)",
            requiredCommandFamily: ["kubectl rollout undo", "v4.6.9", "lru_bounded"],
            unlockedHint:
              "Complete the explain-back check, patch search-worker-deploy.yaml (or run kubectl rollout undo), and apply.",
            findingSummary:
              "Rolled back to v4.6.9; all 4 pods stabilized at ~420Mi / 2Gi with 0 OOMs!",
            beginnerOptions: [],
            isFinalAction: true,
          },
        ],
        concepts: [
          {
            term: "kubectl rollout undo",
            analogy:
              "Instantly swapping back to the last stable container image (v4.6.9) to stop the leak in seconds.",
          },
        ],
        plainBrief: {
          situation:
            "v4.7.0's unbounded Map is still crashing pods at 2Gi.",
          stakes:
            "Rolling back to v4.6.9 restores flat ~420Mi RAM usage across all 4 pods.",
          firstStep:
            "Complete the 1-sentence check, then patch `search-worker-deploy.yaml` to roll back to `v4.6.9`.",
        },
        briefing: {
          en: "Step 4: Roll back search-worker to v4.6.9 to restore bounded LRU caching and stop the OOM storm.",
          hi: "चरण 4: मेमोरी लीक रोकने के लिए `search-worker` को v4.6.9 पर रोलबैक करें।",
          kn: "ಹಂತ 4: ಮೆಮೊರಿ ಲೀಕ್ ನಿಲ್ಲಿಸಲು `search-worker` ಅನ್ನು v4.6.9 ಗೆ ರೋಲ್‌ಬ್ಯಾಕ್ ಮಾಡಿ.",
        },
        guidedHint:
          "Set `image_tag: v4.6.9` and `cache_eviction: lru_bounded` (or run `kubectl rollout undo deployment/search-worker --to-revision=27`).",
        metrics: {
          errorRate: 54.0,
          p99LatencyMs: 4200,
          uptimeScore: 46.0,
          revenueAtRiskUsd: 11200,
          activeConnections: 3200,
        },
        logs: [
          {
            id: "k819-l4",
            timestamp: "15:46:00.000",
            service: "kubelet-node-09",
            level: "CRITICAL",
            message: "search-worker-7c4d-8m1q OOMKilled (Exit 137) — revision 27 (v4.6.9) available",
            plain: "Another search worker just crashed at 2GB; stable v4.6.9 is ready for rollback.",
          },
        ],
        availableCommands: [
          {
            command: "kubectl rollout history deployment/search-worker",
            aliases: ["rollout history"],
            description: "Inspect revision history for search-worker.",
            output: [
              "REVISION  CHANGE-CAUSE",
              "27        v4.6.9 — bounded LRU(5000) cache (avg RAM 420Mi)",
              "28        v4.7.0 — unbounded queryCache Map (OOMKilled at 2Gi)",
            ],
            unlocksClue: {
              id: "clue-819-rev27",
              label: "Revision 27 (v4.6.9) Uses 420Mi RAM",
              detail: "Rolling back to revision 27 eliminates the heap leak immediately.",
            },
          },
        ],
        choices: [
          {
            id: "k8s819-c4-undo",
            label: "Roll back search-worker deployment to revision 27 (v4.6.9)",
            commandEquivalent: "kubectl rollout undo deployment/search-worker --to-revision=27",
            impactSummary:
              "Revert search-worker pods to v4.6.9 with bounded LRU cache eviction.",
            riskLevel: "low",
            nextNodeId: "k8s819-stage-5",
            metricDelta: {
              errorRate: -53.6,
              p99LatencyMs: -3970,
              uptimeScore: 53.6,
              revenueAtRiskUsd: -11200,
            },
            scoreDelta: { diagnostics: 18, mitigation: 22, composure: 20, communication: 18 },
            tags: ["safe-rollback", "oom-resolved"],
            isOptimal: true,
            outcomeNote:
              "Rolled back to v4.6.9—all 4 search-worker pods Running steadily at ~420Mi / 2Gi!",
          },
          {
            id: "k8s819-c4-scale",
            label: "Keep v4.7.0 and scale replicas to 24",
            commandEquivalent: "kubectl scale deployment/search-worker --replicas=24",
            impactSummary:
              "Maintain v4.7.0 and add 20 extra replicas to absorb ongoing pod restarts.",
            riskLevel: "high",
            nextNodeId: "k8s819-terminal-degraded",
            metricDelta: { errorRate: -15, uptimeScore: 15 },
            scoreDelta: { diagnostics: 2, mitigation: 0, composure: 4, communication: 4 },
            tags: ["horizontal-scale-leak"],
            isOptimal: false,
            outcomeNote: "All 24 pods leaked to 2Gi within minutes until rollback was executed.",
          },
        ],
      },

      "k8s819-stage-5": {
        id: "k8s819-stage-5",
        stageIndex: 5,
        title: "Verify Flat Heap Curve & Submit RCA",
        subtitle:
          "3:48 PM · All 4 search-worker pods are Running on v4.6.9. Confirm flat memory and add a soak test guardrail.",
        timeBudgetSec: 90,
        runbookSuggestions: [
          "Verify container RAM stays flat (~420Mi / 2Gi) with zero restarts via kubectl top pods.",
          "Add an automated memory-soak CI check so unbounded caches cannot ship again.",
          "Publish the incident RCA.",
        ],
        subSteps: [
          {
            id: "k8s819-5-verify",
            label: "Verify flat RAM & 0 restarts via kubectl top pods",
            requiredCommandFamily: ["kubectl top", "kubectl get", "k top", "k get"],
            unlockedHint: "Confirm memory stabilized around ~420Mi with 0 OOMKills.",
            findingSummary:
              "4/4 search-worker pods Running steadily at 418–426Mi / 2Gi with 0 restarts.",
            beginnerOptions: [
              {
                id: "k819-5a",
                label: "Verify flat pod RAM via kubectl top pods",
                summary: "Confirm stable memory usage and zero restarts on v4.6.9.",
                command: "kubectl top pods",
              },
              {
                id: "k819-5b",
                label: "Probe search gateway health",
                summary: "Confirm 200 OK search responses and low latency.",
                command: "curl -s https://api.findfast.io/v1/health/search",
              },
            ],
          },
          {
            id: "k8s819-5-rca",
            label: "Add CI heap-soak guardrail & submit RCA",
            requiredCommandFamily: ["statuspage resolve", "ci policy"],
            unlockedHint: "Add memory-soak regression testing in CI and close the incident.",
            findingSummary: "Heap-soak CI check added and INC-K8S-819 closed.",
            beginnerOptions: [],
            isFinalAction: true,
          },
        ],
        concepts: [
          {
            term: "Memory Soak Test",
            analogy:
              "Running sustained traffic against a build in staging to prove RAM flattens out instead of climbing forever.",
          },
        ],
        plainBrief: {
          situation:
            "Search latency is back to 230ms and all 4 worker pods hold steady at ~420Mi.",
          stakes:
            "Verify flat RAM in `kubectl top pods`, then add a CI soak test and close the RCA.",
          firstStep:
            "Run `kubectl top pods`, then submit the RCA.",
        },
        briefing: {
          en: "Step 5: Verify flat memory usage via kubectl top pods, add a CI soak-test guardrail, and submit your RCA.",
          hi: "चरण 5: `kubectl top pods` से स्थिर मेमोरी सत्यापित करें और RCA सबमिट करें।",
          kn: "ಹಂತ 5: `kubectl top pods` ಮೂಲಕ ಸ್ಥಿರ ಮೆಮೊರಿ ಪರಿಶೀಲಿಸಿ RCA ಸಲ್ಲಿಸಿ.",
        },
        guidedHint:
          "Run `kubectl top pods`, then submit the RCA with CI memory-soak testing.",
        metrics: {
          errorRate: 0.3,
          p99LatencyMs: 230,
          uptimeScore: 99.7,
          revenueAtRiskUsd: 0,
          activeConnections: 3100,
        },
        logs: [
          {
            id: "k819-l5",
            timestamp: "15:48:02.000",
            service: "search-worker-v469",
            level: "INFO",
            message: "4/4 pods Running | mem=420Mi/2Gi (flat) | search_p99=230ms",
            plain: "All 4 search workers are stable at 420MB RAM with fast 230ms responses.",
            highlight: true,
          },
        ],
        availableCommands: [
          {
            command: "kubectl top pods",
            aliases: ["kubectl get pods", "curl -s https://api.findfast.io/v1/health/search"],
            description: "Confirm search-worker RAM stays flat around ~420Mi with 0 restarts.",
            output: [
              "NAME                          CPU(cores)   MEMORY(bytes)   RESTARTS   STATUS",
              "search-worker-9a1b-1x2k       190m         422Mi / 2Gi     0          Running",
              "search-worker-9a1b-3c4m       185m         418Mi / 2Gi     0          Running",
              "search-worker-9a1b-5p6q       192m         426Mi / 2Gi     0          Running",
              "search-worker-9a1b-7r8s       188m         420Mi / 2Gi     0          Running",
            ],
            unlocksClue: {
              id: "clue-819-flat",
              label: "4/4 Pods Flat at ~420Mi / 2Gi",
              detail: "Zero restarts and flat heap utilization confirmed on v4.6.9.",
            },
          },
        ],
        choices: [
          {
            id: "k8s819-c5-rca",
            label: "Enable CI heap-soak test guardrail & submit RCA",
            commandEquivalent: "ci policy add heap-soak-check && statuspage resolve --rca",
            impactSummary:
              "Add automated memory-leak soak checks to CI and close INC-K8S-819 with an RCA.",
            riskLevel: "low",
            nextNodeId: "k8s819-terminal-resolved",
            metricDelta: { errorRate: -0.2, uptimeScore: 0.25 },
            scoreDelta: { diagnostics: 18, mitigation: 20, composure: 18, communication: 24 },
            tags: ["heap-verified", "soak-test-guardrail", "blameless-rca"],
            isOptimal: true,
            outcomeNote: "CI memory-soak guardrail added and INC-K8S-819 closed cleanly.",
          },
          {
            id: "k8s819-c5-skip",
            label: "Close incident without CI memory-soak check",
            commandEquivalent: "statuspage resolve --skip-guardrail",
            impactSummary:
              "Resolve INC-K8S-819 immediately without adding automated heap checks.",
            riskLevel: "medium",
            nextNodeId: "k8s819-terminal-degraded",
            metricDelta: { errorRate: 0 },
            scoreDelta: { diagnostics: 10, mitigation: 10, composure: 12, communication: 8 },
            tags: ["skipped-guardrail"],
            isOptimal: false,
            outcomeNote: "Closed incident without CI memory-soak guardrails.",
          },
        ],
      },

      "k8s819-terminal-resolved": {
        id: "k8s819-terminal-resolved",
        stageIndex: 5,
        title: "Fixed — search workers stable at 420Mi",
        subtitle: "0 OOMKills, 4/4 pods Running on v4.6.9, and CI soak test active.",
        timeBudgetSec: 0,
        briefing: {
          en: "Solid work! You spotted the 2Gi cgroup ceiling in kubectl top pods, confirmed Exit Code 137 OOMKilled, found the unbounded Map in git diff, rolled back to v4.6.9, and verified flat memory.",
          hi: "शानदार काम! आपने 2Gi OOMKilled लीक पकड़ा और v4.6.9 पर रोलबैक करके मेमोरी स्थिर की।",
          kn: "ಅದ್ಭುತ ಕೆಲಸ! ನೀವು 2Gi OOMKilled ಲೀಕ್ ಕಂಡುಹಿಡಿದು v4.6.9 ಗೆ ರೋಲ್‌ಬ್ಯಾಕ್ ಮಾಡಿದ್ದೀರಿ.",
        },
        guidedHint: "Open your scorecard to view your weighted breakdown.",
        metrics: {
          errorRate: 0.1,
          p99LatencyMs: 225,
          uptimeScore: 99.95,
          revenueAtRiskUsd: 0,
          activeConnections: 3100,
        },
        logs: [
          {
            id: "k819-ok",
            timestamp: "15:49:00.000",
            service: "incident-commander",
            level: "INFO",
            message: "INC-K8S-819 RESOLVED — v4.6.9 stable at 420Mi/2Gi, 0 OOMKills.",
            plain: "Incident closed: search workers are healthy with flat RAM usage.",
            highlight: true,
          },
        ],
        availableCommands: [],
        choices: [],
        terminalNode: {
          status: "RESOLVED",
          headline: "OOM storm resolved via clean rollback",
          summary:
            "You diagnosed Exit Code 137 (OOMKilled), located the unbounded Map in v4.7.0, rolled back to bounded-LRU v4.6.9, and added a CI soak test.",
          postmortemKeyTakeaway:
            "Horizontal scaling cannot fix an unbounded heap leak—confirm OOMKilled (Exit 137) and roll back to a bounded cache build.",
        },
      },

      "k8s819-terminal-degraded": {
        id: "k8s819-terminal-degraded",
        stageIndex: 5,
        title: "Fixed, after avoidable OOM instability",
        subtitle: "Scaling leaking pods or raising limits delayed permanent recovery.",
        timeBudgetSec: 0,
        briefing: {
          en: "Search recovered after intervention, though scaling leaking replicas or masking RAM limits extended impact.",
          hi: "सेवा बहाल हो गई है, लेकिन लीक हो रहे पॉड्स बढ़ाने से रिकवरी में देरी हुई।",
          kn: "ಸೇವೆ ಮರಳಿದೆ, ಆದರೆ ಲೀಕ್ ಆಗುತ್ತಿದ್ದ ಪಾಡ್‌ಗಳನ್ನು ಹೆಚ್ಚಿಸಿದ್ದರಿಂದ ವಿಳಂಬವಾಯಿತು.",
        },
        guidedHint: "Open your scorecard to review your deductions.",
        metrics: {
          errorRate: 3.4,
          p99LatencyMs: 690,
          uptimeScore: 92.0,
          revenueAtRiskUsd: 1900,
          activeConnections: 2900,
        },
        logs: [
          {
            id: "k819-deg",
            timestamp: "15:50:00.000",
            service: "incident-commander",
            level: "WARN",
            message: "INC-K8S-819 CONTAINED (DEGRADED) — leak masked or guardrail skipped.",
            plain: "Recovered, though scaling or raising limits didn't fix the root leak immediately.",
            highlight: true,
          },
        ],
        availableCommands: [],
        choices: [],
        terminalNode: {
          status: "DEGRADED",
          headline: "Restored after avoidable OOM instability",
          summary: "Scaling or increasing memory limits only delayed OOMKills until v4.6.9 was restored.",
          postmortemKeyTakeaway: "Always roll back unbounded heap regressions instead of scaling leaking pods.",
        },
      },
    },
  },

  "auth-501": {
    id: "auth-501",
    code: "INC-AUTH-501",
    title: "JWKS Key Rotation 401 Spike",
    companyContext: "CloudMesh Identity — Edge API Gateway & JWKS CDN",
    difficulty: "P1 Critical",
    estimatedMinutes: 5,
    totalSteps: 5,
    stack: ["API Gateway", "JWKS CDN", "Vault KMS", "JWT Auth"],
    concepts: [
      {
        term: "JWT & Key ID (kid)",
        analogy:
          "A digital login pass stamped with a key label (`kid=v2`) telling edge servers which public key verifies its signature.",
      },
      {
        term: "JWKS Public Key List",
        analogy:
          "The public file (`/.well-known/jwks.json`) edge gateways check to confirm whether a user's login pass is genuine.",
      },
      {
        term: "Stale Cache-Control TTL",
        analogy:
          "A 24-hour CDN cache rule that keeps handing edge gateways the expired v1 key list even after the identity provider rotated to v2.",
      },
    ],
    startNodeId: "auth501-stage-1",
    nodes: {
      "auth501-stage-1": {
        id: "auth501-stage-1",
        stageIndex: 1,
        title: "Triage Edge 401 Unauthorized Surge",
        subtitle:
          "2:02 PM · Identity provider rotated its signing kid 3 minutes ago. 41% of users are suddenly logged out with 401s.",
        timeBudgetSec: 90,
        runbookSuggestions: [
          "Inspect raw HTTP 401 response headers at the edge gateway to isolate the token rejection reason.",
          "Check which signing key ID (kid) is being rejected before touching auth pods or Vault.",
          "Avoid restarting healthy auth pods before verifying whether signing or verification failed.",
        ],
        subSteps: [
          {
            id: "auth501-1-curl",
            label: "Inspect 401 rejection headers at the edge gateway",
            requiredCommandFamily: ["curl"],
            unlockedHint: "Send a HEAD request to /v1/profile to read the WWW-Authenticate error.",
            findingSummary:
              "Edge gateway returned 401 Unauthorized: unknown kid 'key-2026-11-v2'.",
            beginnerOptions: [
              {
                id: "a501-1a",
                label: "Probe edge /v1/profile response headers",
                summary: "Inspect HTTP 401 status and WWW-Authenticate error details.",
                command: "curl -I https://api.cloudmesh.io/v1/profile",
              },
              {
                id: "a501-1b",
                label: "Check auth pod readiness & CPU",
                summary: "Verify whether identity service containers are running.",
                command: "kubectl get pods",
              },
              {
                id: "a501-1c",
                label: "Check active TCP socket summary",
                summary: "Inspect open socket connections across edge gateways.",
                command: "ss -s",
              },
            ],
          },
          {
            id: "auth501-1-act",
            label: "Compare Vault signing keys vs. public JWKS list",
            requiredCommandFamily: ["vault", "curl", "kubectl rollout", "echo"],
            unlockedHint: "Compare active Vault signing keys against public JWKS before restarting auth pods.",
            findingSummary: "Isolated unknown kid v2 and moved to compare Vault vs. public JWKS.",
            beginnerOptions: [],
            isFinalAction: true,
          },
        ],
        concepts: [
          {
            term: "HTTP 401 Unauthorized",
            analogy:
              "The gateway saying 'I cannot verify your login pass.' Apps immediately sign the user out.",
          },
          {
            term: "Edge API Gateway",
            analogy:
              "The front-door server validating JWT signatures using cached public keys before forwarding requests.",
          },
        ],
        plainBrief: {
          situation:
            "41% of signed-in users are hitting 401 logouts right after a scheduled signing key rotation.",
          stakes:
            "Restarting auth pods or rotating keys again won't help if edge gateways are validating against an expired key list.",
          firstStep:
            "Run `curl -I https://api.cloudmesh.io/v1/profile` to inspect the 401 error header.",
        },
        briefing: {
          en: "Step 1: Right after signing key rotation, 41 percent of users hit 401 Unauthorized errors. Run curl -I https://api.cloudmesh.io/v1/profile to inspect the exact rejection reason.",
          hi: "चरण 1: की रोटेशन के बाद 41% यूज़र्स को 401 एरर आ रहा है। `curl -I` चलाकर सटीक कारण जांचें।",
          kn: "ಹಂತ 1: ಕೀ ಬದಲಾವಣೆಯ ನಂತರ 41% ಬಳಕೆದಾರರಿಗೆ 401 ದೋಷ ಬರುತ್ತಿದೆ. `curl -I` ರನ್ ಮಾಡಿ ಕಾರಣ ನೋಡಿ.",
        },
        guidedHint:
          "Run `curl -I https://api.cloudmesh.io/v1/profile`—notice `unknown kid key-2026-11-v2`.",
        metrics: {
          errorRate: 41.2,
          p99LatencyMs: 680,
          uptimeScore: 58.8,
          revenueAtRiskUsd: 8900,
          activeConnections: 6420,
        },
        logs: [
          {
            id: "a501-l1",
            timestamp: "14:02:11.040",
            service: "edge-gateway-bom",
            level: "ERROR",
            message:
              "jwt.Verify failed: unknown kid='key-2026-11-v2' (cached JWKS only contains ['key-2026-10-v1'])",
            plain:
              "A login pass signed with the new key (v2) was rejected with 401 because the gateway only knows the expired v1 list.",
            highlight: true,
          },
          {
            id: "a501-l2",
            timestamp: "14:02:12.889",
            service: "auth-signer-02",
            level: "INFO",
            message: "signed 18,400 tokens with active_kid='key-2026-11-v2' (pods healthy)",
            plain: "The identity provider is healthy and signing new login passes with key v2.",
          },
        ],
        availableCommands: [
          {
            command: "curl -I https://api.cloudmesh.io/v1/profile",
            aliases: ["curl profile", "curl -I https://api.cloudmesh.io"],
            description: "Inspect HTTP 401 headers returned by the edge gateway.",
            output: [
              "HTTP/2 401 Unauthorized",
              "x-edge-pop: bom-01",
              'www-authenticate: Bearer error="invalid_token", error_description="unknown kid key-2026-11-v2"',
            ],
            unlocksClue: {
              id: "clue-501-401",
              label: "Edge Gateway Rejecting New kid (v2)",
              detail: "Edge gateway returns 401 because it doesn't recognize key-2026-11-v2.",
            },
          },
        ],
        choices: [
          {
            id: "auth501-c1-compare",
            label: "Compare Vault signing keys against public JWKS",
            commandEquivalent: "echo 'comparing vault signing keys vs public jwks'",
            impactSummary:
              "Inspect active signing keys in Vault KMS and the public /.well-known/jwks.json response.",
            riskLevel: "low",
            nextNodeId: "auth501-stage-2",
            metricDelta: { errorRate: 0 },
            scoreDelta: { diagnostics: 20, mitigation: 18, composure: 18, communication: 18 },
            tags: ["401-isolated"],
            isOptimal: true,
            outcomeNote: "Isolated unknown kid v2; comparing Vault against public JWKS next.",
          },
          {
            id: "auth501-c1-restart-auth",
            label: "Trigger rolling restart of auth-signer pods",
            commandEquivalent: "kubectl rollout restart deployment/auth-signer",
            impactSummary:
              "Restart all identity provider pods to reload signing keys and JWKS endpoints.",
            riskLevel: "high",
            nextNodeId: "auth501-stage-2",
            metricDelta: { errorRate: 12, uptimeScore: -12, revenueAtRiskUsd: 5200 },
            scoreDelta: { diagnostics: 4, mitigation: 2, composure: 4, communication: 6 },
            tags: ["unnecessary-pod-restart"],
            isOptimal: false,
            outcomeNote:
              "Auth pods restarted cleanly, yet edge gateways continued returning 401s for v2 tokens.",
          },
        ],
      },

      "auth501-stage-2": {
        id: "auth501-stage-2",
        stageIndex: 2,
        title: "Compare Vault Keys vs. Public JWKS",
        subtitle:
          "2:03 PM · Verify whether Vault/origin omitted v2 or if the public JWKS endpoint is out of sync.",
        timeBudgetSec: 90,
        runbookSuggestions: [
          "Inspect active key versions in Vault KMS.",
          "Fetch /.well-known/jwks.json to compare which kids edge gateways receive.",
          "Determine whether origin or the edge cache layer is hiding key v2.",
        ],
        subSteps: [
          {
            id: "auth501-2-vault",
            label: "Read active signing keys from Vault KMS",
            requiredCommandFamily: ["vault"],
            unlockedHint: "Check latest_version and origin JWKS status in Vault.",
            findingSummary: "Vault active_signing_kid is v2; origin publishes BOTH v1 and v2.",
            beginnerOptions: [
              {
                id: "a501-2a",
                label: "Read Vault transit signing keys",
                summary: "Inspect latest_version and active signing key IDs in Vault.",
                command: "vault read transit/keys/jwt-prod",
              },
              {
                id: "a501-2b",
                label: "Check pod CPU/RAM metrics",
                summary: "Inspect identity container resource utilization.",
                command: "kubectl top pods",
              },
            ],
          },
          {
            id: "auth501-2-jwks",
            label: "Fetch public /.well-known/jwks.json payload",
            requiredCommandFamily: ["curl"],
            unlockedHint: "Check which key IDs are actually returned on the public JWKS URL.",
            findingSummary: "Public JWKS only returns v1; key v2 is missing from edge responses!",
            beginnerOptions: [
              {
                id: "a501-2c",
                label: "Fetch public JWKS key list",
                summary: "Inspect the JSON keys returned by /.well-known/jwks.json.",
                command: "curl -s https://auth.cloudmesh.io/.well-known/jwks.json",
              },
              {
                id: "a501-2d",
                label: "Check TCP socket counts",
                summary: "Inspect active socket queues.",
                command: "ss -s",
              },
            ],
          },
          {
            id: "auth501-2-act",
            label: "Inspect edge cache headers on jwks.json",
            requiredCommandFamily: ["curl", "kubectl rollout", "echo"],
            unlockedHint: "Inspect Cache-Control and X-Cache headers to see why v2 is hidden.",
            findingSummary: "Origin has both keys while edge only sees v1; checking cache headers.",
            beginnerOptions: [],
            isFinalAction: true,
          },
        ],
        concepts: [
          {
            term: "Origin vs. Edge Response",
            analogy:
              "When the main kitchen (origin) has the new menu (v1+v2), but customers only see the old menu (v1), look at the cache in between.",
          },
        ],
        plainBrief: {
          situation:
            "Auth pods are healthy and signing with `v2`, yet gateways say `v2` is unknown.",
          stakes:
            "Comparing Vault against the public JWKS payload isolates origin vs. edge caching.",
          firstStep:
            "Run `vault read transit/keys/jwt-prod` and `curl -s https://auth.cloudmesh.io/.well-known/jwks.json`.",
        },
        briefing: {
          en: "Step 2: Run vault read transit/keys/jwt-prod and curl -s https://auth.cloudmesh.io/.well-known/jwks.json to compare origin keys against the public JWKS payload.",
          hi: "चरण 2: Vault और पब्लिक `jwks.json` की तुलना करें कि कौन सी की गायब है।",
          kn: "ಹಂತ 2: Vault ಮತ್ತು ಪಬ್ಲಿಕ್ `jwks.json` ಹೋಲಿಸಿ ಯಾವ ಕೀ ಕಾಣೆಯಾಗಿದೆ ಎಂದು ನೋಡಿ.",
        },
        guidedHint:
          "Run both Vault and JWKS commands—origin publishes v1 + v2, but the public URL only returns v1.",
        metrics: {
          errorRate: 41.2,
          p99LatencyMs: 680,
          uptimeScore: 58.8,
          revenueAtRiskUsd: 8900,
          activeConnections: 6420,
        },
        logs: [
          {
            id: "a501-l2a",
            timestamp: "14:03:04.100",
            service: "auth-origin-01",
            level: "INFO",
            message: "origin /.well-known/jwks.json publishing kids=['key-2026-10-v1','key-2026-11-v2']",
            plain: "The main auth server already publishes both v1 and v2 keys.",
          },
        ],
        availableCommands: [
          {
            command: "vault read transit/keys/jwt-prod",
            aliases: ["vault read"],
            description: "Inspect active signing key versions in Vault KMS.",
            output: [
              "latest_version: 2 | active_signing_kid: key-2026-11-v2",
              "origin_jwks_status: publishing BOTH v1 and v2",
            ],
            unlocksClue: {
              id: "clue-501-vault",
              label: "Vault & Origin Publish Both v1 & v2",
              detail: "Identity origin is healthy and publishing both keys.",
            },
          },
          {
            command: "curl -s https://auth.cloudmesh.io/.well-known/jwks.json",
            aliases: ["curl jwks"],
            description: "Fetch the public JWKS payload served to edge gateways.",
            output: [
              '{ "keys": [ { "kid": "key-2026-10-v1", "kty": "RSA", "use": "sig" } ] }',
              "WARNING: key-2026-11-v2 is missing from the public JWKS response!",
            ],
            unlocksClue: {
              id: "clue-501-stale-jwks",
              label: "Public JWKS Missing Key v2",
              detail: "Edge requests to /.well-known/jwks.json only receive v1.",
            },
          },
        ],
        choices: [
          {
            id: "auth501-c2-headers",
            label: "Inspect HTTP Cache-Control & X-Cache headers on jwks.json",
            commandEquivalent: "echo 'inspecting CDN cache headers on jwks.json'",
            impactSummary:
              "Query edge response headers for Cache-Control, Age, and X-Cache directives.",
            riskLevel: "low",
            nextNodeId: "auth501-stage-3",
            metricDelta: { errorRate: 0 },
            scoreDelta: { diagnostics: 20, mitigation: 18, composure: 18, communication: 18 },
            tags: ["jwks-mismatch-found"],
            isOptimal: true,
            outcomeNote: "Confirmed origin has v1+v2 while public URL serves v1; inspecting headers.",
          },
          {
            id: "auth501-c2-rotate",
            label: "Trigger emergency key rotation to v3 in Vault",
            commandEquivalent: "vault write -f transit/keys/jwt-prod/rotate",
            impactSummary:
              "Generate and activate signing key v3 in Vault KMS.",
            riskLevel: "high",
            nextNodeId: "auth501-terminal-degraded",
            metricDelta: { errorRate: 28, uptimeScore: -28, revenueAtRiskUsd: 12000 },
            scoreDelta: { diagnostics: 2, mitigation: 0, composure: 4, communication: 4 },
            tags: ["premature-key-rotation"],
            isOptimal: false,
            outcomeNote: "Rotating to v3 broke even more sessions while the CDN remained pinned to v1.",
          },
        ],
      },

      "auth501-stage-3": {
        id: "auth501-stage-3",
        stageIndex: 3,
        title: "Inspect Stale Cache-Control Headers",
        subtitle:
          "2:04 PM · Check X-Cache and Cache-Control on /.well-known/jwks.json.",
        timeBudgetSec: 90,
        runbookSuggestions: [
          "Inspect X-Cache, Age, and Cache-Control headers on the JWKS endpoint.",
          "Check whether the configured max-age exceeds the key rotation window.",
          "Prepare a global edge cache purge without mutating Vault keys.",
        ],
        subSteps: [
          {
            id: "auth501-3-hdr",
            label: "Inspect X-Cache & Cache-Control via curl -sI",
            requiredCommandFamily: ["curl"],
            unlockedHint: "Check the Cache-Control max-age and X-Cache status on jwks.json.",
            findingSummary:
              "X-Cache: HIT (age=3120s) with Cache-Control: public, max-age=86400 (24 hours).",
            beginnerOptions: [
              {
                id: "a501-3a",
                label: "Inspect JWKS HTTP cache headers",
                summary: "Read X-Cache, Age, and Cache-Control headers on jwks.json.",
                command: "curl -sI https://auth.cloudmesh.io/.well-known/jwks.json",
              },
              {
                id: "a501-3b",
                label: "Check Vault key state",
                summary: "Re-verify signing keys in Vault.",
                command: "vault read transit/keys/jwt-prod",
              },
            ],
          },
          {
            id: "auth501-3-act",
            label: "Inspect global POP sync & prepare CDN purge",
            requiredCommandFamily: ["cdnctl", "echo"],
            unlockedHint: "Confirm edge POP status before applying the purge and TTL change.",
            findingSummary: "Confirmed 24-hour Cache-Control TTL is hiding key v2.",
            beginnerOptions: [],
            isFinalAction: true,
          },
        ],
        concepts: [
          {
            term: "X-Cache: HIT & max-age=86400",
            analogy:
              "`HIT` means the CDN served an old saved copy, and `86400` seconds means it plans to keep that stale copy for 24 hours.",
          },
        ],
        plainBrief: {
          situation:
            "Something between origin and gateways is hiding key `v2`.",
          stakes:
            "Proving a 24-hour CDN `Cache-Control` header shows that purging the CDN fixes 401s in seconds.",
          firstStep:
            "Run `curl -sI https://auth.cloudmesh.io/.well-known/jwks.json`.",
        },
        briefing: {
          en: "Step 3: Run curl -sI https://auth.cloudmesh.io/.well-known/jwks.json to inspect X-Cache and Cache-Control headers.",
          hi: "चरण 3: `curl -sI` चलाकर `X-Cache` और `Cache-Control` हेडर जांचें।",
          kn: "ಹಂತ 3: `curl -sI` ರನ್ ಮಾಡಿ `X-Cache` ಮತ್ತು `Cache-Control` ಹೆಡರ್ ನೋಡಿ.",
        },
        guidedHint:
          "Run `curl -sI https://auth.cloudmesh.io/.well-known/jwks.json`—look for `X-Cache: HIT` and `max-age=86400`.",
        metrics: {
          errorRate: 41.2,
          p99LatencyMs: 680,
          uptimeScore: 58.8,
          revenueAtRiskUsd: 8900,
          activeConnections: 6420,
        },
        logs: [
          {
            id: "a501-l3",
            timestamp: "14:04:01.120",
            service: "cdn-edge-bom",
            level: "WARN",
            message: "HIT /.well-known/jwks.json age=3120s cache-control='public, max-age=86400'",
            plain: "The edge CDN is serving a 52-minute-old key list cached for 24 hours.",
            highlight: true,
          },
        ],
        availableCommands: [
          {
            command: "curl -sI https://auth.cloudmesh.io/.well-known/jwks.json",
            aliases: ["curl -I https://auth.cloudmesh.io/.well-known/jwks.json", "curl headers"],
            description: "Inspect CDN Cache-Control and X-Cache headers on jwks.json.",
            output: [
              "HTTP/2 200 OK",
              "x-cache: HIT from cdn-edge-bom",
              "age: 3120",
              "cache-control: public, max-age=86400 (24 HOURS!)",
            ],
            unlocksClue: {
              id: "clue-501-ttl",
              label: "24h CDN Cache (`max-age=86400`)",
              detail: "Stale 24-hour Cache-Control header pinned v1-only JWKS at edge POPs.",
            },
          },
        ],
        choices: [
          {
            id: "auth501-c3-plan",
            label: "Inspect global CDN POP cache state for jwks.json",
            commandEquivalent: "cdnctl status /.well-known/jwks.json",
            impactSummary:
              "Check edge node cache consistency across all POPs before purging.",
            riskLevel: "low",
            nextNodeId: "auth501-stage-4",
            metricDelta: { errorRate: 0 },
            scoreDelta: { diagnostics: 20, mitigation: 18, composure: 18, communication: 18 },
            tags: ["cache-header-verified"],
            isOptimal: true,
            outcomeNote: "Confirmed 24h CDN Cache-Control root cause; ready to purge globally.",
          },
          {
            id: "auth501-c3-wait",
            label: "Hold changes and wait for the 24h TTL to expire",
            commandEquivalent: "echo 'waiting 23 hours for TTL expiry'",
            impactSummary:
              "Allow existing edge caches to refresh automatically when max-age ends.",
            riskLevel: "high",
            nextNodeId: "auth501-terminal-degraded",
            metricDelta: { errorRate: 15, revenueAtRiskUsd: 24000 },
            scoreDelta: { diagnostics: 4, mitigation: 0, composure: 4, communication: 4 },
            tags: ["missed-purge"],
            isOptimal: false,
            outcomeNote: "Leaving 41% of users locked out for 23 hours was unacceptable.",
          },
        ],
      },

      "auth501-stage-4": {
        id: "auth501-stage-4",
        stageIndex: 4,
        title: "Purge Stale JWKS Cache & Lower TTL",
        subtitle:
          "2:05 PM · All 12 global edge POPs are caching stale v1 JWKS. Purge the CDN and lower max-age.",
        timeBudgetSec: 90,
        runbookSuggestions: [
          "Invalidate /.well-known/jwks.json across all edge POPs without rotating keys again.",
          "Lower Cache-Control max-age from 86400s to <= 120s (e.g. 60s).",
          "Keep active v1 and v2 sessions intact with zero forced logouts.",
        ],
        explainBack: {
          question:
            "In 1 sentence, why did valid v2 login tokens fail with 401s even though auth pods were healthy?",
          placeholder:
            "e.g. Because a stale 24-hour CDN Cache-Control header made edge gateways validate against the expired v1 key list...",
          expectedConcepts: [
            "cdn",
            "cache",
            "stale",
            "24",
            "86400",
            "ttl",
            "jwks",
            "v1",
            "expired",
            "key",
          ],
          idealExplanation:
            "Stale 24-hour Cache-Control headers caused the CDN to serve the expired v1-only JWKS list, so edge gateways rejected valid v2 tokens with 401 Unauthorized.",
        },
        configPatch: {
          validatorId: "auth-jwks-json",
          title: "Patch CDN JWKS Cache Policy & Apply",
          filename: "cdn-jwks-policy.json",
          language: "json",
          instructions:
            'Set "purge_edge_cache": true and lower "cache_control_max_age_sec" from 86400 to <= 120 (e.g. 60), keeping "force_vault_rotate_v3": false.',
          initialContent: `{
  "path": "/.well-known/jwks.json",
  "purge_edge_cache": false,
  "cache_control_max_age_sec": 86400,
  "force_vault_rotate_v3": false
}`,
          optimalChoiceId: "auth501-c4-purge",
          riskyChoiceId: "auth501-c4-restart",
        },
        subSteps: [
          {
            id: "auth501-4-pops",
            label: "Confirm stale POP count with cdnctl status",
            requiredCommandFamily: ["cdnctl", "curl"],
            unlockedHint: "Verify how many edge regions need the global JWKS purge.",
            findingSummary: "12/12 edge POPs currently serving stale v1-only jwks.json.",
            beginnerOptions: [
              {
                id: "a501-4a",
                label: "Check global edge POP cache state",
                summary: "Inspect which CDN regions hold stale JWKS copies.",
                command: "cdnctl status --pops=all",
              },
              {
                id: "a501-4b",
                label: "Re-check JWKS cache headers",
                summary: "Confirm max-age=86400 on edge.",
                command: "curl -sI https://auth.cloudmesh.io/.well-known/jwks.json",
              },
            ],
          },
          {
            id: "auth501-4-patch",
            label: "Purge CDN jwks.json & lower Cache-Control TTL",
            requiredCommandFamily: ["cdnctl purge", "max-age=60", "purge_edge_cache"],
            unlockedHint:
              "Complete the explain-back check, patch cdn-jwks-policy.json (or purge via CLI), and apply.",
            findingSummary:
              "Global JWKS purge completed in 11s; 401 errors dropped from 41.2% to 0.0%!",
            beginnerOptions: [],
            isFinalAction: true,
          },
        ],
        concepts: [
          {
            term: "Global Cache Purge",
            analogy:
              "Telling all 12 regional CDN servers to throw away the old v1 list immediately and pull v1 + v2 from origin.",
          },
        ],
        plainBrief: {
          situation:
            "All 12 edge POPs are pinning the stale v1-only JWKS copy.",
          stakes:
            "Purging the CDN and lowering `max-age` to `60s` restores logins globally in seconds.",
          firstStep:
            "Complete the 1-sentence check, then patch `cdn-jwks-policy.json` and apply.",
        },
        briefing: {
          en: "Step 4: Purge the stale JWKS cache globally and lower Cache-Control max-age to 60 seconds so all 12 edge regions recognize both v1 and v2.",
          hi: "चरण 4: ग्लोबल CDN पर्ज करें और `max-age=60` सेट करें ताकि सभी रीजन में v1 और v2 दोनों लाइव हों।",
          kn: "ಹಂತ 4: ಜಾಗತಿಕವಾಗಿ CDN ಪರ್ಜ್ ಮಾಡಿ `max-age=60` ಸೆಟ್ ಮಾಡಿ.",
        },
        guidedHint:
          'Set `"purge_edge_cache": true` and `"cache_control_max_age_sec": 60` in `cdn-jwks-policy.json`.',
        metrics: {
          errorRate: 41.2,
          p99LatencyMs: 680,
          uptimeScore: 58.8,
          revenueAtRiskUsd: 8900,
          activeConnections: 6420,
        },
        logs: [
          {
            id: "a501-l4",
            timestamp: "14:05:01.000",
            service: "cdn-control",
            level: "WARN",
            message: "12/12 edge POPs serving stale /.well-known/jwks.json (v1 only)",
            plain: "All 12 CDN regions are still handing out the expired v1-only key list.",
          },
        ],
        availableCommands: [
          {
            command: "cdnctl status --pops=all",
            aliases: ["cdnctl status"],
            description: "List global CDN POPs serving stale JWKS.",
            output: [
              "POPs stale: 12/12 (bom, sin, fra, iad, syd, ...)",
              "Ready to purge /.well-known/jwks.json and set max-age=60.",
            ],
            unlocksClue: {
              id: "clue-501-pops",
              label: "12/12 Edge POPs Ready for Purge",
              detail: "Global purge propagates both v1 & v2 in under 15 seconds.",
            },
          },
        ],
        choices: [
          {
            id: "auth501-c4-purge",
            label: "Purge CDN /.well-known/jwks.json & set max-age=60",
            commandEquivalent:
              "cdnctl purge /.well-known/jwks.json && cdnctl header set max-age=60",
            impactSummary:
              "Invalidate stale edge JWKS responses globally and shorten Cache-Control TTL to 60s.",
            riskLevel: "low",
            nextNodeId: "auth501-stage-5",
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
              "Global JWKS purge completed in 11s—401 errors collapsed from 41.2% to 0.0% with zero logouts!",
          },
          {
            id: "auth501-c4-restart",
            label: "Trigger rolling restart of auth-signer pods",
            commandEquivalent: "kubectl rollout restart deployment/auth-signer",
            impactSummary:
              "Restart all identity provider pods without modifying CDN cache rules.",
            riskLevel: "high",
            nextNodeId: "auth501-terminal-degraded",
            metricDelta: { errorRate: 15, uptimeScore: -15 },
            scoreDelta: { diagnostics: 2, mitigation: 0, composure: 4, communication: 4 },
            tags: ["unnecessary-pod-restart"],
            isOptimal: false,
            outcomeNote: "Restarting auth pods left the 24h CDN cache untouched.",
          },
        ],
      },

      "auth501-stage-5": {
        id: "auth501-stage-5",
        stageIndex: 5,
        title: "Verify Dual Keys Live & Enable 2-Phase Rotation",
        subtitle:
          "2:06 PM · 401 errors dropped to 0.0%! Confirm both v1 & v2 are served and lock in 2-phase key rotation.",
        timeBudgetSec: 90,
        runbookSuggestions: [
          "Re-verify /.well-known/jwks.json serves both v1 and v2 with max-age=60.",
          "Configure 2-phase key rotation (publish public key 15m before signing) as a guardrail.",
          "Close the incident with a concise RCA.",
        ],
        subSteps: [
          {
            id: "auth501-5-verify",
            label: "Confirm jwks.json serves both v1 & v2 with 60s TTL",
            requiredCommandFamily: ["curl"],
            unlockedHint: "Fetch jwks.json to verify X-Cache: MISS, max-age=60, and both keys.",
            findingSummary: "12/12 edge POPs synced with v1 + v2, TTL=60s, 0.0% 401 errors.",
            beginnerOptions: [
              {
                id: "a501-5a",
                label: "Verify refreshed JWKS payload",
                summary: "Confirm both v1 and v2 keys are live with max-age=60.",
                command: "curl -s https://auth.cloudmesh.io/.well-known/jwks.json",
              },
              {
                id: "a501-5b",
                label: "Probe edge /v1/profile",
                summary: "Confirm 200 OK authenticated responses.",
                command: "curl -I https://api.cloudmesh.io/v1/profile",
              },
            ],
          },
          {
            id: "auth501-5-rca",
            label: "Enable 2-phase key rotation policy & submit RCA",
            requiredCommandFamily: ["kms-policy", "statuspage resolve"],
            unlockedHint: "Set 15m pre-publish rotation window and close INC-AUTH-501.",
            findingSummary: "Two-phase rotation policy live and incident closed.",
            beginnerOptions: [],
            isFinalAction: true,
          },
        ],
        concepts: [
          {
            term: "Two-Phase Key Rotation",
            analogy:
              "Publishing the new public key 15 minutes BEFORE signing login passes with it so every cache already knows it.",
          },
        ],
        plainBrief: {
          situation: "401 errors are down to 0% across all 12 edge regions.",
          stakes:
            "Confirming dual keys and enabling 2-phase rotation prevents future key-rotation lockouts.",
          firstStep:
            "Run `curl -s https://auth.cloudmesh.io/.well-known/jwks.json`, then submit the RCA.",
        },
        briefing: {
          en: "Step 5: Verify jwks.json serves both v1 and v2 with a 60-second TTL, enable two-phase key rotation, and submit your RCA.",
          hi: "चरण 5: `jwks.json` में v1 और v2 दोनों की पुष्टि करें और 2-फेज़ रोटेशन नीति के साथ RCA सबमिट करें।",
          kn: "ಹಂತ 5: `jwks.json` ನಲ್ಲಿ v1 ಮತ್ತು v2 ಎರಡೂ ಇವೆಯೇ ಎಂದು ಪರಿಶೀಲಿಸಿ RCA ಸಲ್ಲಿಸಿ.",
        },
        guidedHint:
          "Run `curl -s https://auth.cloudmesh.io/.well-known/jwks.json` and enable the 2-phase rotation policy.",
        metrics: {
          errorRate: 0.1,
          p99LatencyMs: 205,
          uptimeScore: 99.9,
          revenueAtRiskUsd: 0,
          activeConnections: 5800,
        },
        logs: [
          {
            id: "a501-l5",
            timestamp: "14:06:04.220",
            service: "edge-gateway-bom",
            level: "INFO",
            message: "JWKS refreshed: kids=['key-2026-10-v1','key-2026-11-v2'] TTL=60s; 401_rate=0.0%",
            plain: "Edge gateways now have both keys and 401 login errors are down to 0%.",
            highlight: true,
          },
        ],
        availableCommands: [
          {
            command: "curl -s https://auth.cloudmesh.io/.well-known/jwks.json",
            aliases: ["curl -I https://api.cloudmesh.io/v1/profile", "curl jwks"],
            description: "Confirm jwks.json serves both v1 and v2 with max-age=60.",
            output: [
              "HTTP/2 200 OK | x-cache: MISS (fresh) | cache-control: public, max-age=60",
              '{ "keys": [ { "kid": "key-2026-10-v1" }, { "kid": "key-2026-11-v2" } ] }',
              "12/12 edge POPs synced — 0.0% 401 error rate confirmed.",
            ],
            unlocksClue: {
              id: "clue-501-synced",
              label: "12/12 POPs Synced with v1 + v2",
              detail: "Fresh 60s TTL and dual keys verified globally.",
            },
          },
        ],
        choices: [
          {
            id: "auth501-c5-rca",
            label: "Enable 15m 2-phase key rotation policy & submit RCA",
            commandEquivalent:
              "kms-policy set --prepublish-window=15m && statuspage resolve --rca",
            impactSummary:
              "Configure pre-publish key rotation window and close INC-AUTH-501 with an RCA.",
            riskLevel: "low",
            nextNodeId: "auth501-terminal-resolved",
            metricDelta: { errorRate: -0.1, uptimeScore: 0.09 },
            scoreDelta: { diagnostics: 18, mitigation: 20, composure: 18, communication: 24 },
            tags: ["two-phase-rotation", "blameless-rca"],
            isOptimal: true,
            outcomeNote: "Two-phase rotation policy live and INC-AUTH-501 closed with 0% errors.",
          },
          {
            id: "auth501-c5-skip",
            label: "Close incident without 2-phase rotation policy",
            commandEquivalent: "statuspage resolve --skip-policy",
            impactSummary:
              "Resolve INC-AUTH-501 immediately without updating KMS rotation policy.",
            riskLevel: "medium",
            nextNodeId: "auth501-terminal-degraded",
            metricDelta: { errorRate: 0 },
            scoreDelta: { diagnostics: 10, mitigation: 10, composure: 12, communication: 8 },
            tags: ["skipped-guardrail"],
            isOptimal: false,
            outcomeNote: "Resolved ticket without adding 2-phase rotation guardrails.",
          },
        ],
      },

      "auth501-terminal-resolved": {
        id: "auth501-terminal-resolved",
        stageIndex: 5,
        title: "Fixed — zero forced logouts",
        subtitle: "12/12 edge POPs synced with v1 + v2, 60s TTL, and 2-phase rotation active.",
        timeBudgetSec: 0,
        briefing: {
          en: "Clean recovery! You traced the 401 surge to stale 24-hour Cache-Control headers on JWKS, purged the CDN instead of restarting auth pods, verified both keys, and locked in 2-phase rotation.",
          hi: "शानदार समाधान! आपने CDN कैश पर्ज करके बिना किसी यूज़र को लॉगआउट किए सेवा बहाल कर दी।",
          kn: "ಅದ್ಭುತ ಪರಿಹಾರ! ನೀವು CDN ಕ್ಯಾಶ್ ಪರ್ಜ್ ಮಾಡಿ ಯಾವುದೇ ಲಾಗ್‌ಔಟ್ ಇಲ್ಲದೆ ಸೇವೆ ಸರಿಪಡಿಸಿದ್ದೀರಿ.",
        },
        guidedHint: "Open your scorecard to view your weighted pillar breakdown.",
        metrics: {
          errorRate: 0.0,
          p99LatencyMs: 200,
          uptimeScore: 99.99,
          revenueAtRiskUsd: 0,
          activeConnections: 5800,
        },
        logs: [
          {
            id: "a501-ok",
            timestamp: "14:07:00.000",
            service: "incident-commander",
            level: "INFO",
            message: "INC-AUTH-501 RESOLVED — 12/12 POPs synced, 0% 401s, 2-phase rotation live.",
            plain: "Incident closed: logins are healthy globally with safe rotation active.",
            highlight: true,
          },
        ],
        availableCommands: [],
        choices: [],
        terminalNode: {
          status: "RESOLVED",
          headline: "JWKS 401 spike resolved with zero forced logouts",
          summary:
            "You traced the 401 surge to a 24-hour Cache-Control header on jwks.json, purged edge caches globally, verified dual keys, and enabled 2-phase rotation.",
          postmortemKeyTakeaway:
            "Purge stale edge JWKS caches instead of restarting healthy auth pods, and publish new public keys ahead of signing activation.",
        },
      },

      "auth501-terminal-degraded": {
        id: "auth501-terminal-degraded",
        stageIndex: 5,
        title: "Fixed, with avoidable session disruption",
        subtitle: "Restarting auth pods, rotating keys prematurely, or skipping 2-phase policy extended impact.",
        timeBudgetSec: 0,
        briefing: {
          en: "Logins recovered after intervention, though avoidable restarts or extra rotations impacted active user sessions.",
          hi: "लॉगिन बहाल हो गया है, लेकिन अतिरिक्त रोटेशन या रीस्टार्ट से यूज़र्स को दोबारा लॉगिन करना पड़ा।",
          kn: "ಲಾಗಿನ್ ಮರಳಿದೆ, ಆದರೆ ಅನಗತ್ಯ ರೀಸ್ಟಾರ್ಟ್‌ನಿಂದ ಬಳಕೆದಾರರಿಗೆ ತೊಂದರೆಯಾಯಿತು.",
        },
        guidedHint: "Open your scorecard to review your deductions.",
        metrics: {
          errorRate: 3.8,
          p99LatencyMs: 490,
          uptimeScore: 92.5,
          revenueAtRiskUsd: 2100,
          activeConnections: 5200,
        },
        logs: [
          {
            id: "a501-deg",
            timestamp: "14:08:00.000",
            service: "incident-commander",
            level: "WARN",
            message: "INC-AUTH-501 CONTAINED (DEGRADED) — avoidable session impact logged.",
            plain: "Recovered, though avoidable actions forced users to sign in again.",
            highlight: true,
          },
        ],
        availableCommands: [],
        choices: [],
        terminalNode: {
          status: "DEGRADED",
          headline: "Restored with avoidable session impact",
          summary: "Restarting auth pods or rotating to v3 didn't clear the stale CDN cache.",
          postmortemKeyTakeaway: "Always inspect CDN Cache-Control and X-Cache headers before rotating keys or restarting pods.",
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
        subSteps: [{"id":"auth-1-curl","label":"Inspect 401 response headers on Mumbai gateway","requiredCommandFamily":["curl"],"unlockedHint":"Send a HEAD request to see the exact auth rejection header.","findingSummary":"bom-01 returned 401 Unauthorized: unknown kid 'key-2026-11-v2'.","beginnerOptions":[{"id":"a1a","label":"Probe Mumbai edge profile endpoint","summary":"Inspect HTTP status and WWW-Authenticate headers.","command":"curl -I https://api.cloudmesh.io/v1/profile"},{"id":"a1b","label":"Check pod health across cluster","summary":"Verify whether identity service pods are running.","command":"kubectl get pods"},{"id":"a1c","label":"Inspect host CPU load","summary":"Check process load across edge services.","command":"top"}]},{"id":"auth-1-act","label":"Decide next diagnostic or key action","requiredCommandFamily":["vault","curl","echo"],"unlockedHint":"Compare Vault signing keys against public JWKS before rotating keys again.","findingSummary":"Isolated unknown kid v2 and pivoted to comparing Vault vs JWKS.","beginnerOptions":[],"isFinalAction":true}],
        runbookSuggestions: ["Inspect raw HTTP response headers from the Mumbai edge gateway to isolate the 401 reason.","Check which signing key ID (kid) is being rejected before mutating Vault keys.","Avoid extra key rotations until edge verification state is understood."],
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
            label: "Compare Vault signing keys against public JWKS",
            commandEquivalent: "echo 'comparing vault signing keys vs public jwks'",
            impactSummary:
              "Query Vault transit keys and /.well-known/jwks.json to check key ID alignment.",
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
            label: "Trigger immediate key rotation to v3 in Vault",
            commandEquivalent: "vault write -f transit/keys/jwt-prod/rotate",
            impactSummary:
              "Generate and activate a new signing key version (v3) in Vault KMS.",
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
        subSteps: [{"id":"auth-2-vault","label":"Inspect active signing key versions in Vault","requiredCommandFamily":["vault read","vault"],"unlockedHint":"Check which key IDs Vault is signing with and publishing at origin.","findingSummary":"Vault active_signing_kid is v2, and origin publishes both v1 and v2.","beginnerOptions":[{"id":"a2a","label":"Read Vault transit signing keys","summary":"Check latest_version and active signing key IDs in Vault KMS.","command":"vault read transit/keys/jwt-prod"},{"id":"a2b","label":"Check identity pod metrics","summary":"Inspect CPU and memory load on auth containers.","command":"kubectl top pods"}]},{"id":"auth-2-jwks","label":"Fetch public /.well-known/jwks.json payload","requiredCommandFamily":["curl"],"unlockedHint":"Compare the public JWKS list served at the edge against Vault.","findingSummary":"Public JWKS response only contains v1; key v2 is missing!","beginnerOptions":[{"id":"a2c","label":"Fetch public JWKS key list","summary":"Download /.well-known/jwks.json as seen by edge gateways.","command":"curl -s https://auth.cloudmesh.io/.well-known/jwks.json"},{"id":"a2d","label":"Check live TCP socket counts","summary":"Inspect active network connections.","command":"ss -s"}]},{"id":"auth-2-act","label":"Investigate why public JWKS omits v2","requiredCommandFamily":["curl -si","curl -i","kubectl rollout","echo"],"unlockedHint":"Check edge caching headers before restarting healthy origin servers.","findingSummary":"Pivoted to inspect CDN cache headers on jwks.json.","beginnerOptions":[],"isFinalAction":true}],
        runbookSuggestions: ["Compare active signing keys in Vault against the public key list served to gateways.","Determine whether the origin auth service is missing the new key or an intermediary is hiding it.","Avoid restarting origin servers if they already publish both key versions."],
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
            label: "Inspect HTTP cache headers on /.well-known/jwks.json",
            commandEquivalent: "echo 'inspecting CDN cache headers on jwks.json'",
            impactSummary:
              "Query edge response headers for Cache-Control, Age, and X-Cache directives.",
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
            label: "Trigger rolling restart on auth-origin deployment",
            commandEquivalent: "kubectl rollout restart deployment/auth-origin",
            impactSummary:
              "Restart origin identity servers to reload signing key configuration.",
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
        subSteps: [{"id":"auth-3-headers","label":"Inspect CDN Cache-Control & X-Cache headers","requiredCommandFamily":["curl"],"unlockedHint":"Fetch response headers for /.well-known/jwks.json to check cache TTL.","findingSummary":"X-Cache: HIT (age=3120s) with Cache-Control: public, max-age=86400 (24h).","beginnerOptions":[{"id":"a3a","label":"Inspect JWKS HTTP cache headers","summary":"Check X-Cache, Age, and Cache-Control headers on jwks.json.","command":"curl -sI https://auth.cloudmesh.io/.well-known/jwks.json"},{"id":"a3b","label":"Re-read Vault transit key state","summary":"Verify signing key configuration in Vault.","command":"vault read transit/keys/jwt-prod"}]},{"id":"auth-3-act","label":"Check edge POP consistency & prepare cache fix","requiredCommandFamily":["cdnctl","echo"],"unlockedHint":"Verify edge POP cache status before choosing a purge or waiting.","findingSummary":"Confirmed 24h CDN TTL root cause across edge POPs.","beginnerOptions":[],"isFinalAction":true}],
        runbookSuggestions: ["Inspect edge HTTP caching headers (hit status, age, and cache duration) on the key list endpoint.","Check whether the configured cache lifetime outlasts the key rotation window.","Verify global POP consistency before applying an edge cache policy change."],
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
            label: "Inspect global CDN POP cache state for jwks.json",
            commandEquivalent: "cdnctl status /.well-known/jwks.json",
            impactSummary:
              "Check edge node cache consistency across all regions before updating CDN rules.",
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
            label: "Hold changes and let existing CDN TTL expire",
            commandEquivalent: "echo 'waiting 23 hours for TTL expiry'",
            impactSummary:
              "Allow edge caches to refresh naturally when the current max-age window ends.",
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
        subSteps: [{"id":"auth-4-pops","label":"Verify global CDN POP sync state","requiredCommandFamily":["cdnctl"],"unlockedHint":"Check how many edge POPs are serving the stale v1-only key list.","findingSummary":"12/12 edge POPs are currently serving stale v1-only jwks.json.","beginnerOptions":[{"id":"a4a","label":"Check global edge POP cache status","summary":"List which CDN regions hold stale JWKS copies.","command":"cdnctl status --pops=all"},{"id":"a4b","label":"Inspect Mumbai edge headers again","summary":"Verify current Cache-Control age on bom-01.","command":"curl -sI https://auth.cloudmesh.io/.well-known/jwks.json"}]},{"id":"auth-4-patch","label":"Patch CDN cache policy & apply purge","requiredCommandFamily":["cdnctl purge","max-age=60","purge_edge_cache"],"unlockedHint":"Complete the explain-back check, patch cdn-jwks-policy.json (or purge via CLI), and apply.","findingSummary":"Purged jwks.json globally and lowered TTL to 60s; 401 errors dropped to 0%.","beginnerOptions":[],"isFinalAction":true}],
        runbookSuggestions: ["Invalidate the stale public key list across edge POPs without rotating keys again.","Lower the edge cache lifetime so future rotations propagate within a minute.","Confirm active sessions remain valid with zero forced logouts."],
        explainBack: {
          question: "In 1 sentence, why did valid v2 login passes fail with 401 at the Mumbai gateway?",
          placeholder: "e.g. Because the CDN cached the old v1-only JWKS list for 24 hours...",
          expectedConcepts: ["cdn", "cache", "stale", "24", "86400", "ttl", "jwks", "v1", "old", "key"],
          idealExplanation: "The CDN edge cached the old v1-only jwks.json for 24 hours (max-age=86400), so Mumbai gateways didn't know the new v2 public key and rejected valid tokens with 401.",
        },
        configPatch: {
          validatorId: "auth-cdn-json",
          title: "Patch CDN Cache Policy & Apply",
          filename: "cdn-jwks-policy.json",
          language: "json",
          instructions:
            'Set "purge_edge_cache": true and lower "cache_control_max_age_sec" from 86400 to <= 120 (e.g. 60), without triggering an emergency v3 key rotation.',
          initialContent: `{
  "path": "/.well-known/jwks.json",
  "purge_edge_cache": false,
  "cache_control_max_age_sec": 86400,
  "force_vault_rotate_v3": false
}`,
          optimalChoiceId: "a4-purge-cdn",
          riskyChoiceId: "a4-rotate-v3",
        },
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
            label: "Purge CDN /.well-known/jwks.json & set max-age=60",
            commandEquivalent:
              "cdnctl purge /.well-known/jwks.json && cdnctl header set max-age=60",
            impactSummary:
              "Invalidate cached JWKS responses across all POPs and shorten Cache-Control TTL.",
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
            label: "Rotate Vault signing key to v3",
            commandEquivalent: "vault write -f transit/keys/jwt-prod/rotate",
            impactSummary:
              "Force a new Vault transit key rotation to replace v2 signing tokens.",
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
        subSteps: [{"id":"auth-5-verify","label":"Re-verify jwks.json serves both v1 & v2","requiredCommandFamily":["curl"],"unlockedHint":"Confirm fresh Cache-Control max-age=60 and both key IDs live.","findingSummary":"12/12 edge POPs synced with v1 + v2, TTL=60s, and 0.0% 401 errors.","beginnerOptions":[{"id":"a5a","label":"Verify refreshed JWKS payload","summary":"Confirm both v1 and v2 keys are returned with max-age=60.","command":"curl -s https://auth.cloudmesh.io/.well-known/jwks.json"},{"id":"a5b","label":"Probe Mumbai profile endpoint","summary":"Confirm 200 OK responses on /v1/profile.","command":"curl -I https://api.cloudmesh.io/v1/profile"}]},{"id":"auth-5-rca","label":"Lock in 2-phase rotation policy & submit RCA","requiredCommandFamily":["kms-policy","statuspage resolve"],"unlockedHint":"Configure publish-before-sign policy and close the incident with RCA.","findingSummary":"Two-phase rotation policy enforced and incident closed.","beginnerOptions":[],"isFinalAction":true}],
        runbookSuggestions: ["Re-fetch the public key list to confirm both old and new keys are live across edge POPs.","Enforce two-phase key rotation (publish public key before signing) as a permanent guardrail.","Submit the incident RCA once 401 error rates return to baseline."],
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
            label: "Configure 15m key pre-publish policy & submit RCA",
            commandEquivalent:
              "kms-policy set --prepublish-window=15m && statuspage resolve --rca",
            impactSummary:
              "Update KMS rotation policy to pre-publish public keys and publish the incident RCA.",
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
            label: "Resolve status page without policy changes",
            commandEquivalent: "statuspage resolve --skip-policy",
            impactSummary:
              "Close INC-AUTH-502 immediately and keep the current KMS rotation schedule.",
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

  "db-504": {
    id: "db-504",
    code: "INC-DB-504",
    title: "Checkout Cart Freeze",
    companyContext: "ShopKart Retail — Orders database & cart checkout",
    difficulty: "P0 Catastrophic",
    estimatedMinutes: 6,
    totalSteps: 5,
    stack: ["PostgreSQL", "Node.js Cart API", "Feature Flags", "PgBouncer"],
    concepts: [
      {
        term: "DB CPU",
        analogy:
          "How hard the database processor is working. At 99%, every new checkout waits in a huge traffic jam.",
      },
      {
        term: "Sequential Scan",
        analogy:
          "Reading every single page of a 5-million-page book to find one name instead of using the index at the back.",
      },
      {
        term: "Table Lock",
        analogy:
          "Putting a 'Closed for Cleaning' sign on the orders table so no new purchases can be saved until it finishes.",
      },
    ],
    startNodeId: "db-stage-1",
    nodes: {
      "db-stage-1": {
        id: "db-stage-1",
        stageIndex: 1,
        subSteps: [{"id":"db-1-stat","label":"Inspect active PostgreSQL queries & CPU load","requiredCommandFamily":["pg_stat_activity","psql","top"],"unlockedHint":"Find which SQL queries are burning 99% CPU and blocking checkouts.","findingSummary":"37 slow Order History Filter SELECT queries (14s+) are stalling INSERTs.","beginnerOptions":[{"id":"d1a","label":"Inspect active Postgres queries","summary":"Query pg_stat_activity for long-running SQL statements and locks.","command":"pg_stat_activity"},{"id":"d1b","label":"Check cluster pod health","summary":"Inspect cart-checkout-api pod readiness and restarts.","command":"kubectl get pods"},{"id":"d1c","label":"Check host CPU load","summary":"View top CPU consumers across the host.","command":"top"}]},{"id":"db-1-act","label":"Profile the slow query or intervene on Postgres","requiredCommandFamily":["explain","rds-ctl","echo"],"unlockedHint":"Inspect the query execution plan before rebooting the database.","findingSummary":"Moved to capture EXPLAIN ANALYZE on the slow orders query.","beginnerOptions":[],"isFinalAction":true}],
        runbookSuggestions: ["Inspect active database queries and durations before touching database instances.","Separate long-running read queries from blocked checkout write transactions.","Correlate the CPU spike timing with recently enabled feature flags."],
        title: "Triage DB CPU & Active Queries",
        subtitle:
          "6:40 PM · An 'Order History Filter' feature launched 10 minutes ago. Checkout carts are frozen and DB CPU hit 99%.",
        timeBudgetSec: 90,
        concepts: [
          {
            term: "DB CPU",
            analogy:
              "How busy the database computer is. When CPU hits 99%, even quick cart checkouts stall.",
          },
          {
            term: "Active Queries (pg_stat_activity)",
            analogy:
              "A live list of every question currently running inside Postgres, plus how many seconds each one has been stuck.",
          },
          {
            term: "Table Lock",
            analogy:
              "When slow queries or heavy operations block new `INSERT` purchases from saving to the `orders` table.",
          },
        ],
        plainBrief: {
          situation:
            "Shoppers click 'Place Order' and the spinning wheel freezes—DB CPU is at 99% right after an 'Order History Filter' launch.",
          stakes:
            "Rebooting the database knocks every active shopper offline, and the slow filter queries will immediately spike CPU to 99% again.",
          firstStep:
            "Run `pg_stat_activity` in the terminal to see which queries are burning CPU and blocking new checkouts.",
        },
        briefing: {
          en: "Step 1: Triage DB CPU and active queries. Right after shipping the Order History Filter, database CPU spiked to 99 percent and checkouts froze. Run pg_stat_activity in the terminal to see which queries are running and what is blocking new orders.",
          hi: "चरण 1: डेटाबेस CPU और सक्रिय क्वेरी की जांच। ऑर्डर हिस्ट्री फ़िल्टर लॉन्च के बाद DB CPU 99% हो गया है। `pg_stat_activity` चलाकर देखें कि कौन सी क्वेरी चेकआउट को रोक रही है।",
          kn: "ಹಂತ 1: DB CPU ಮತ್ತು ಸಕ್ರಿಯ ಕ್ವೆರಿಗಳ ಪರಿಶೀಲನೆ. ಆರ್ಡರ್ ಹಿಸ್ಟರಿ ಫಿಲ್ಟರ್ ಬಿಡುಗಡೆಯಾದ ನಂತರ DB CPU 99% ತಲುಪಿದೆ. `pg_stat_activity` ರನ್ ಮಾಡಿ ಯಾವ ಕ್ವೆರಿ ಚೆಕ್‌ಔಟ್ ತಡೆಯುತ್ತಿದೆ ಎಂದು ನೋಡಿ.",
        },
        guidedHint:
          "Run `pg_stat_activity` to see dozens of slow `SELECT ... FROM orders` queries running for 14+ seconds and blocking `INSERT INTO orders`.",
        metrics: {
          errorRate: 44.0,
          p99LatencyMs: 8900,
          uptimeScore: 56.0,
          revenueAtRiskUsd: 16500,
          activeConnections: 495,
        },
        logs: [
          {
            id: "db1-1",
            timestamp: "18:40:02.110",
            service: "cart-checkout-api",
            level: "CRITICAL",
            message:
              "pg.QueryTimeout: canceling statement due to statement timeout (15000ms) on INSERT INTO orders",
            plain:
              "New customer purchases timed out after waiting 15 seconds to save into the orders table.",
            highlight: true,
          },
          {
            id: "db1-2",
            timestamp: "18:40:03.400",
            service: "pg-primary-01",
            level: "ERROR",
            message:
              "cpu_utilization=99.2% active_queries=48 slow_queries=37 table=orders",
            plain:
              "The main Postgres database is maxed out at 99.2% CPU because 37 slow queries are hammering the orders table.",
            highlight: true,
          },
          {
            id: "db1-3",
            timestamp: "18:40:04.050",
            service: "deploy-bot",
            level: "INFO",
            message:
              "feature_flag enabled: order_history_filter=true (10 mins ago)",
            plain:
              "A new 'Order History Filter' feature was turned on 10 minutes ago, right before the freeze began.",
          },
        ],
        availableCommands: [
          {
            command: "pg_stat_activity",
            aliases: ["pg_stat_activity --summary", "psql"],
            description: "List all active SQL queries in Postgres and how long each has been running.",
            output: [
              "pid   | duration | state  | query",
              "41022 | 14.8s    | active | SELECT * FROM orders WHERE customer_id=$1 AND status=$2 ORDER BY created_at DESC",
              "41029 | 14.5s    | active | SELECT * FROM orders WHERE customer_id=$1 AND status=$2 ORDER BY created_at DESC",
              "41044 | 13.9s    | active | SELECT * FROM orders WHERE customer_id=$1 AND status=$2 ORDER BY created_at DESC",
              "41081 | 11.2s    | locked | INSERT INTO orders (id, customer_id, total) VALUES (...) -- waiting on I/O & lock",
              "NOTE: 37 concurrent Order History Filter SELECT queries are saturating CPU and stalling checkouts.",
            ],
            unlocksClue: {
              id: "clue-db-queries",
              label: "37 Slow Filter Queries Saturating Postgres",
              detail:
                "New `SELECT * FROM orders WHERE customer_id=$1 AND status=$2` queries run for 14+ seconds each.",
            },
          },
        ],
        choices: [
          {
            id: "db1-inspect-plan",
            label: "Profile slow SELECT query with EXPLAIN ANALYZE",
            commandEquivalent: "echo 'moving to inspect execution plan for orders filter query'",
            impactSummary:
              "Capture the PostgreSQL query execution plan and scan statistics on orders.",
            riskLevel: "low",
            nextNodeId: "db-stage-2",
            metricDelta: { errorRate: 0 },
            scoreDelta: { diagnostics: 20, mitigation: 18, composure: 18, communication: 18 },
            tags: ["triage-first", "isolated-slow-query"],
            isOptimal: true,
            outcomeNote:
              "Identified the 14-second Order History Filter `SELECT` query in `pg_stat_activity`.",
          },
          {
            id: "db1-restart-pg",
            label: "Reboot PostgreSQL primary instance",
            commandEquivalent: "rds-ctl reboot --instance=pg-primary-01",
            impactSummary:
              "Restart pg-primary-01 to clear active sessions and reset database CPU load.",
            riskLevel: "high",
            nextNodeId: "db-terminal-degraded",
            metricDelta: { errorRate: 40, p99LatencyMs: 3000, uptimeScore: -40, revenueAtRiskUsd: 20000 },
            scoreDelta: { diagnostics: 2, mitigation: 0, composure: 4, communication: 6 },
            tags: ["blind-db-reboot"],
            isOptimal: false,
            outcomeNote:
              "Rebooting Postgres dropped all active carts and CPU climbed right back to 99% within seconds.",
          },
        ],
      },

      "db-stage-2": {
        id: "db-stage-2",
        stageIndex: 2,
        subSteps: [{"id":"db-2-explain","label":"Run EXPLAIN ANALYZE on the slow orders query","requiredCommandFamily":["explain","psql"],"unlockedHint":"Check whether Postgres is using an Index Scan or a Sequential Scan.","findingSummary":"Parallel Seq Scan on orders removing 4.8M rows due to missing composite index.","beginnerOptions":[{"id":"d2a","label":"Capture SQL execution plan","summary":"Run EXPLAIN ANALYZE on the customer_id + status filter query.","command":"EXPLAIN ANALYZE"},{"id":"d2b","label":"Re-check active database sessions","summary":"Inspect current query wait states in Postgres.","command":"pg_stat_activity"}]},{"id":"db-2-act","label":"Choose how to stop the Sequential Scan flood","requiredCommandFamily":["curl","flags","vacuum","echo"],"unlockedHint":"Stop the incoming unindexed queries before running table maintenance.","findingSummary":"Prepared to disable the filter flag and clear stuck query PIDs.","beginnerOptions":[],"isFinalAction":true}],
        runbookSuggestions: ["Inspect the query planner execution plan to see how Postgres scans the orders table.","Compare rows returned against rows scanned to identify missing index coverage.","Avoid table-locking maintenance operations during live peak checkout traffic."],
        title: "Inspect Slow Query Execution Plan",
        subtitle:
          "6:42 PM · Why is a simple `SELECT` on `orders` taking 14.8 seconds?",
        timeBudgetSec: 90,
        concepts: [
          {
            term: "Sequential Scan",
            analogy:
              "Reading every single row in a 4.8-million-row table from top to bottom—super slow when only a few rows match.",
          },
          {
            term: "EXPLAIN ANALYZE",
            analogy:
              "Asking Postgres to show its step-by-step recipe and stopwatch timings for running a SQL query.",
          },
          {
            term: "Query Planner",
            analogy:
              "The brain inside Postgres that picks the fastest route to find rows—if no index exists, it is forced to scan everything.",
          },
        ],
        plainBrief: {
          situation:
            "The new Order History Filter query is taking 14+ seconds per request.",
          stakes:
            "Proving whether Postgres is doing a full Sequential Scan tells us both how to stop the bleeding and what index is missing.",
          firstStep:
            "Run `EXPLAIN ANALYZE` in the terminal to inspect the execution plan on the `orders` table.",
        },
        briefing: {
          en: "Step 2: Inspect the slow query execution plan. Run EXPLAIN ANALYZE in the terminal to see how Postgres is searching the orders table and why each query takes over 14 seconds.",
          hi: "चरण 2: क्वेरी प्लान की जांच। `EXPLAIN ANALYZE` चलाकर देखें कि Postgres `orders` टेबल को कैसे खोज रहा है और इतना समय क्यों लग रहा है।",
          kn: "ಹಂತ 2: ಕ್ವೆರಿ ಪ್ಲಾನ್ ಪರಿಶೀಲನೆ. `EXPLAIN ANALYZE` ರನ್ ಮಾಡಿ Postgres `orders` ಟೇಬಲ್ ಅನ್ನು ಹೇಗೆ ಹುಡುಕುತ್ತಿದೆ ಎಂದು ನೋಡಿ.",
        },
        guidedHint:
          "Run `EXPLAIN ANALYZE`—look for `Seq Scan on orders` scanning 4,820,000 rows!",
        metrics: {
          errorRate: 44.0,
          p99LatencyMs: 8900,
          uptimeScore: 56.0,
          revenueAtRiskUsd: 16500,
          activeConnections: 495,
        },
        logs: [
          {
            id: "db2-1",
            timestamp: "18:42:01.080",
            service: "pg-primary-01",
            level: "WARN",
            message:
              "auto_explain: duration=14812ms plan='Seq Scan on orders (rows removed by filter: 4819988)'",
            plain:
              "Postgres scanned 4.8 million rows and threw almost all of them away just to return 12 matching orders.",
            highlight: true,
          },
        ],
        availableCommands: [
          {
            command: "EXPLAIN ANALYZE",
            aliases: ["explain analyze", "explain", "explain analyze select"],
            description: "Run Postgres's query planner on the filter query to see how it searches `orders`.",
            output: [
              "Sort  (cost=421050.12..421050.15 rows=12 width=128) (actual time=14210.4ms)",
              "  Sort Key: created_at DESC",
              "  ->  Parallel Seq Scan on orders  (actual time=14209.8ms rows=12)",
              "        Filter: ((customer_id = 8841) AND (status = 'PAID'))",
              "        Rows Removed by Filter: 4,819,988",
              "DIAGNOSIS: Missing index on (customer_id, status, created_at). Every request scans 4.8M rows!",
            ],
            unlocksClue: {
              id: "clue-db-seqscan",
              label: "Full Sequential Scan on 4.8M Rows",
              detail:
                "`EXPLAIN ANALYZE` shows a Parallel Seq Scan removing 4.8M rows because no composite index exists.",
            },
          },
        ],
        choices: [
          {
            id: "db2-stop-queries",
            label: "Inspect order_history_filter flag & active PIDs",
            commandEquivalent: "echo 'preparing to terminate stuck PIDs and disable flag'",
            impactSummary:
              "Review feature flag state and long-running backend process IDs on pg-primary-01.",
            riskLevel: "low",
            nextNodeId: "db-stage-3",
            metricDelta: { errorRate: 0 },
            scoreDelta: { diagnostics: 20, mitigation: 18, composure: 18, communication: 18 },
            tags: ["explain-analyze-verified", "seq-scan-found"],
            isOptimal: true,
            outcomeNote:
              "Confirmed a 4.8M-row Sequential Scan in `EXPLAIN ANALYZE`—ready to stop the query flood.",
          },
          {
            id: "db2-vacuum",
            label: "Execute VACUUM FULL on orders table",
            commandEquivalent: "psql -c 'VACUUM FULL orders;'",
            impactSummary:
              "Rewrite and compact the orders table storage to reclaim dead tuples.",
            riskLevel: "high",
            nextNodeId: "db-terminal-catastrophic",
            metricDelta: { errorRate: 55, uptimeScore: -55, revenueAtRiskUsd: 40000 },
            scoreDelta: { diagnostics: 2, mitigation: -15, composure: 0, communication: 2 },
            tags: ["exclusive-table-lock", "destructive-command"],
            isOptimal: false,
            outcomeNote:
              "`VACUUM FULL` locked the entire `orders` table during peak traffic and halted 100% of checkouts.",
          },
        ],
      },

      "db-stage-3": {
        id: "db-stage-3",
        stageIndex: 3,
        subSteps: [{"id":"db-3-flag","label":"Inspect order_history_filter feature flag state","requiredCommandFamily":["curl","flags"],"unlockedHint":"Check the rollout percentage of the newly shipped filter flag.","findingSummary":"order_history_filter is enabled at 100% rollout (shipped 10m ago).","beginnerOptions":[{"id":"d3a","label":"Query feature flag service","summary":"Check rollout status of order_history_filter.","command":"curl -s http://flags.internal/v1/order_history_filter"},{"id":"d3b","label":"Check checkout API pods","summary":"Inspect active replica count for cart-checkout-api.","command":"kubectl get pods"}]},{"id":"db-3-act","label":"Clear DB CPU saturation to restore checkouts","requiredCommandFamily":["flags set","pg_terminate_backend","kubectl scale"],"unlockedHint":"Disable the unindexed query source and terminate stuck filter PIDs.","findingSummary":"Disabled flag and terminated stuck PIDs; DB CPU dropped to 21%.","beginnerOptions":[],"isFinalAction":true}],
        runbookSuggestions: ["Verify the rollout state of the recently enabled filter feature flag.","Stop new unindexed queries and terminate stuck read backends to free DB CPU.","Avoid scaling API pods while the database remains the primary bottleneck."],
        title: "Terminate Blocking Query & Roll Back Flag",
        subtitle:
          "6:44 PM · Stop the active 14-second queries and turn off the `order_history_filter` feature flag so checkouts work again.",
        timeBudgetSec: 90,
        concepts: [
          {
            term: "Blocking Query (PID)",
            analogy:
              "Each running SQL query has a process ID (`PID`). Canceling stuck PIDs frees up CPU and connection slots right away.",
          },
          {
            term: "Feature Flag Rollback",
            analogy:
              "Flipping a switch to turn off the new filter immediately without waiting for a full code redeploy.",
          },
          {
            term: "Graceful Termination",
            analogy:
              "Using `pg_terminate_backend` to cleanly stop only the runaway filter queries while leaving healthy checkouts untouched.",
          },
        ],
        plainBrief: {
          situation:
            "37 runaway filter queries are still hogging Postgres CPU, and new traffic keeps sending more.",
          stakes:
            "If you build an index before stopping the query flood, Postgres won't even have spare CPU to build it cleanly.",
          firstStep:
            "Check `pg_blocking_pids` or `curl -s http://flags.internal/v1/order_history_filter`, then terminate the slow queries and roll back the flag.",
        },
        briefing: {
          en: "Step 3: Terminate blocking queries and roll back the filter flag. Inspect the flag status in the terminal, then cancel the stuck queries and turn off order_history_filter so checkouts recover immediately.",
          hi: "चरण 3: ब्लॉकिंग क्वेरी रोकें और फ़िल्टर फ्लैग बंद करें। अटी हुई क्वेरी बंद करें और `order_history_filter` को ऑफ़ करें ताकि चेकआउट तुरंत शुरू हो।",
          kn: "ಹಂತ 3: ತಡೆಯುತ್ತಿರುವ ಕ್ವೆರಿ ನಿಲ್ಲಿಸಿ ಮತ್ತು ಫಿಲ್ಟರ್ ಫ್ಲಾಗ್ ಆಫ್ ಮಾಡಿ. `order_history_filter` ಅನ್ನು ಆಫ್ ಮಾಡಿ ಚೆಕ್‌ಔಟ್ ತಕ್ಷಣ ಸರಿಪಡಿಸಿ.",
        },
        guidedHint:
          "Run `curl -s http://flags.internal/v1/order_history_filter`, then select the option to roll back the flag and terminate slow queries.",
        metrics: {
          errorRate: 44.0,
          p99LatencyMs: 8900,
          uptimeScore: 56.0,
          revenueAtRiskUsd: 16500,
          activeConnections: 495,
        },
        logs: [
          {
            id: "db3-1",
            timestamp: "18:44:02.300",
            service: "pg-primary-01",
            level: "CRITICAL",
            message:
              "waiting_checkouts=142 blocked behind CPU starvation from filter PIDs 41022..41080",
            plain:
              "142 shoppers trying to pay are stuck waiting behind the slow filter queries.",
            highlight: true,
          },
        ],
        availableCommands: [
          {
            command: "curl -s http://flags.internal/v1/order_history_filter",
            aliases: ["flags status", "curl flags"],
            description: "Check the status of the newly shipped `order_history_filter` feature flag.",
            output: [
              '{"flag":"order_history_filter","enabled":true,"rollout_pct":100,"updated":"10m ago"}',
              "NOTE: Turning off this flag stops all new Sequential Scan queries in <2 seconds.",
            ],
            unlocksClue: {
              id: "clue-db-flag",
              label: "Filter Flag at 100% Rollout",
              detail:
                "`order_history_filter` is live at 100%—disabling it + terminating active PIDs clears DB CPU immediately.",
            },
          },
        ],
        choices: [
          {
            id: "db3-terminate-and-flag-off",
            label: "Disable order_history_filter flag & terminate active filter PIDs",
            commandEquivalent:
              "flags set order_history_filter=off && psql -c \"SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE query LIKE '%status=$2%'\"",
            impactSummary:
              "Switch off the feature flag and signal pg_terminate_backend on active filter queries.",
            riskLevel: "low",
            nextNodeId: "db-stage-4",
            metricDelta: {
              errorRate: -41.5,
              p99LatencyMs: -8400,
              uptimeScore: 41.5,
              revenueAtRiskUsd: -15800,
              activeConnections: -340,
            },
            scoreDelta: { diagnostics: 18, mitigation: 20, composure: 20, communication: 18 },
            tags: ["safe-flag-rollback", "pid-terminated"],
            isOptimal: true,
            outcomeNote:
              "Flag disabled and stuck filter PIDs terminated—DB CPU dropped from 99% to 21% and checkouts resumed!",
          },
          {
            id: "db3-leave-on-scale",
            label: "Scale cart-checkout-api deployment to 24 replicas",
            commandEquivalent: "kubectl scale deployment/cart-checkout-api --replicas=24",
            impactSummary:
              "Increase checkout API pod count to handle concurrent incoming cart requests.",
            riskLevel: "high",
            nextNodeId: "db-terminal-degraded",
            metricDelta: { errorRate: 20, revenueAtRiskUsd: 14000 },
            scoreDelta: { diagnostics: 4, mitigation: 0, composure: 4, communication: 6 },
            tags: ["amplified-db-load"],
            isOptimal: false,
            outcomeNote:
              "Scaling API pods sent even more unindexed queries into Postgres, keeping checkout frozen.",
          },
        ],
      },

      "db-stage-4": {
        id: "db-stage-4",
        stageIndex: 4,
        subSteps: [{"id":"db-4-schema","label":"Inspect existing indexes on the orders table","requiredCommandFamily":["psql","\\d orders"],"unlockedHint":"Check which columns are currently indexed on public.orders.","findingSummary":"Only orders_pkey (id) exists; no composite index on (customer_id, status).","beginnerOptions":[{"id":"d4a","label":"Describe orders table indexes","summary":"Inspect table schema and existing btree indexes on orders.","command":"psql -c \"\\d orders\""},{"id":"d4b","label":"Check live Postgres CPU","summary":"Verify active query count before running DDL.","command":"pg_stat_activity"}]},{"id":"db-4-patch","label":"Author lock-free composite index migration & apply","requiredCommandFamily":["create index concurrently","create index"],"unlockedHint":"Complete the explain-back check, patch add_orders_index.sql with CONCURRENTLY, and apply.","findingSummary":"Composite index built lock-free; filter query dropped from 14.8s to 4ms.","beginnerOptions":[],"isFinalAction":true}],
        runbookSuggestions: ["Inspect existing indexes on the orders table before authoring the migration.","Cover the filter columns with a composite index built without acquiring a write lock.","Validate lock duration and query plan improvement before applying."],
        explainBack: {
          question: "In 1 sentence, why must we use CONCURRENTLY when adding an index to the live orders table?",
          placeholder: "e.g. Because a regular CREATE INDEX locks writes on the orders table and blocks live checkouts...",
          expectedConcepts: ["lock", "write", "block", "checkout", "concurrently", "table", "downtime", "live", "insert"],
          idealExplanation: "Standard CREATE INDEX acquires a write lock on the orders table for minutes, blocking live customer checkouts, whereas CREATE INDEX CONCURRENTLY builds the index without blocking writes.",
        },
        configPatch: {
          validatorId: "db-index-sql",
          title: "Write Safe Migration SQL & Test Under Load",
          filename: "add_orders_index.sql",
          language: "sql",
          instructions:
            "Update the SQL below to use CONCURRENTLY (so live checkouts aren't locked) and index both customer_id and status on orders.",
          initialContent: `CREATE INDEX idx_orders_cust_status
ON orders (customer_id);`,
          optimalChoiceId: "db4-concurrent-index",
          riskyChoiceId: "db4-blocking-index",
        },
        title: "Create Composite Index Safely",
        subtitle:
          "6:46 PM · Checkouts are healthy again! Now add the missing index so the filter can run fast without locking writes.",
        timeBudgetSec: 90,
        concepts: [
          {
            term: "Composite Index",
            analogy:
              "A sorted lookup table covering multiple columns together (`customer_id, status, created_at`) so Postgres finds matching orders in milliseconds.",
          },
          {
            term: "CREATE INDEX CONCURRENTLY",
            analogy:
              "Building the book's index in the background while shoppers keep checking out—takes slightly longer, zero table lock.",
          },
          {
            term: "Write Lock",
            analogy:
              "Standard `CREATE INDEX` (without `CONCURRENTLY`) blocks all new purchases until the whole 4.8M-row index finishes building!",
          },
        ],
        plainBrief: {
          situation:
            "Checkouts are flowing again, but the Order History Filter is still turned off because `orders` has no matching index.",
          stakes:
            "Running a plain `CREATE INDEX` locks the `orders` table for minutes and breaks checkout all over again.",
          firstStep:
            "Run `psql -c \"\\d orders\"` to inspect existing indexes, then build the composite index using `CONCURRENTLY`.",
        },
        briefing: {
          en: "Step 4: Create the composite index safely. Check existing indexes on orders, then run CREATE INDEX CONCURRENTLY so Postgres builds the index without locking out live shoppers.",
          hi: "चरण 4: सुरक्षित रूप से इंडेक्स बनाएं। `CREATE INDEX CONCURRENTLY` का उपयोग करें ताकि इंडेक्स बनते समय नए ऑर्डर ब्लॉक न हों।",
          kn: "ಹಂತ 4: ಸುರಕ್ಷಿತವಾಗಿ ಇಂಡೆಕ್ಸ್ ರಚಿಸಿ. ಲೈವ್ ಖರೀದಿಗಳಿಗೆ ತೊಂದರೆಯಾಗದಂತೆ `CREATE INDEX CONCURRENTLY` ಬಳಸಿ.",
        },
        guidedHint:
          "Pick `CREATE INDEX CONCURRENTLY`—never run standard `CREATE INDEX` on a busy production table!",
        metrics: {
          errorRate: 2.5,
          p99LatencyMs: 500,
          uptimeScore: 97.5,
          revenueAtRiskUsd: 700,
          activeConnections: 155,
        },
        logs: [
          {
            id: "db4-1",
            timestamp: "18:46:01.400",
            service: "pg-primary-01",
            level: "INFO",
            message:
              "cpu_utilization=21.4% active_queries=14 — checkout writes flowing normally",
            plain:
              "Database CPU is back down to 21% and customer checkouts are going through normally.",
          },
        ],
        availableCommands: [
          {
            command: 'psql -c "\\d orders"',
            aliases: ["psql orders", "\\d orders"],
            description: "Inspect the columns and existing indexes on the `orders` table.",
            output: [
              "Table 'public.orders' (4,820,000 rows)",
              "Indexes:",
              '    "orders_pkey" PRIMARY KEY, btree (id)',
              "MISSING: No composite index on (customer_id, status, created_at DESC).",
            ],
            unlocksClue: {
              id: "clue-db-missing-idx",
              label: "Only Primary Key Index Exists on orders",
              detail:
                "Creating a composite index concurrently on `(customer_id, status, created_at DESC)` fixes the slow query.",
            },
          },
        ],
        choices: [
          {
            id: "db4-concurrent-index",
            label: "Create composite index with CREATE INDEX CONCURRENTLY",
            commandEquivalent:
              "psql -c 'CREATE INDEX CONCURRENTLY idx_orders_cust_status ON orders (customer_id, status, created_at DESC);'",
            impactSummary:
              "Build a btree index on (customer_id, status, created_at DESC) using CONCURRENTLY.",
            riskLevel: "low",
            nextNodeId: "db-stage-5",
            metricDelta: {
              errorRate: -2.1,
              p99LatencyMs: -320,
              uptimeScore: 2.1,
              revenueAtRiskUsd: -700,
            },
            scoreDelta: { diagnostics: 18, mitigation: 22, composure: 20, communication: 18 },
            tags: ["concurrent-index", "zero-lock-migration"],
            isOptimal: true,
            outcomeNote:
              "`CREATE INDEX CONCURRENTLY` completed with zero checkout locks; filter query dropped from 14.8s to 4ms!",
          },
          {
            id: "db4-blocking-index",
            label: "Create composite index with standard CREATE INDEX",
            commandEquivalent:
              "psql -c 'CREATE INDEX idx_orders_cust_status ON orders (customer_id, status);'",
            impactSummary:
              "Run standard CREATE INDEX on (customer_id, status) for faster index build time.",
            riskLevel: "high",
            nextNodeId: "db-terminal-degraded",
            metricDelta: { errorRate: 45, p99LatencyMs: 6500, uptimeScore: -45, revenueAtRiskUsd: 24000 },
            scoreDelta: { diagnostics: 6, mitigation: 2, composure: 4, communication: 6 },
            tags: ["blocking-index-lock"],
            isOptimal: false,
            outcomeNote:
              "Standard `CREATE INDEX` locked all writes on `orders` for 185 seconds during peak checkout.",
          },
        ],
      },

      "db-stage-5": {
        id: "db-stage-5",
        stageIndex: 5,
        subSteps: [{"id":"db-5-health","label":"Verify cart checkout latency & DB CPU","requiredCommandFamily":["curl"],"unlockedHint":"Probe the cart health endpoint to confirm fast Index Scans.","findingSummary":"Cart health returned 200 OK (checkout p99 172ms, filter query 4ms, DB CPU 19%).","beginnerOptions":[{"id":"d5a","label":"Probe cart checkout health","summary":"Verify checkout p99 latency and filter query timing.","command":"curl -s http://checkout-api:8080/health/cart"},{"id":"d5b","label":"Check active Postgres queries","summary":"Confirm zero blocked locks in pg_stat_activity.","command":"pg_stat_activity"}]},{"id":"db-5-rca","label":"Re-enable filter, add CI EXPLAIN check & submit RCA","requiredCommandFamily":["flags set","ci policy","statuspage resolve"],"unlockedHint":"Re-enable the indexed feature safely and add CI SQL plan checks.","findingSummary":"Feature re-enabled safely and RCA submitted.","beginnerOptions":[],"isFinalAction":true}],
        runbookSuggestions: ["Probe the cart checkout health endpoint to verify latency and DB CPU recovery.","Re-enable the feature safely and add automated SQL plan checks to CI.","Close the incident with a clear post-mortem summary."],
        title: "Verify Checkout Latency & Submit RCA",
        subtitle:
          "6:49 PM · Composite index is live! Confirm checkout latency is healthy and lock in a migration guardrail.",
        timeBudgetSec: 90,
        concepts: [
          {
            term: "Index Scan",
            analogy:
              "Instead of scanning 4.8 million rows, Postgres jumps straight to the 12 matching rows in 4ms.",
          },
          {
            term: "Post-Mortem RCA",
            analogy:
              "Documenting the missing index and adding a rule that every new SQL query must pass an `EXPLAIN` check before launch.",
          },
        ],
        plainBrief: {
          situation:
            "The composite index is built and checkout latency is back below 200ms.",
          stakes:
            "Verify the live checkout health endpoint and add a CI SQL-index check so unindexed queries can't ship again.",
          firstStep:
            "Run `curl -s http://checkout-api:8080/health/cart`, then re-enable the flag safely and submit the RCA.",
        },
        briefing: {
          en: "Step 5: Verify checkout latency and submit your RCA. Run curl -s http://checkout-api:8080/health/cart to confirm checkout latency and index scans look great, then enable the filter and submit the post-mortem summary.",
          hi: "चरण 5: लेटेंसी जांच और RCA। `curl -s http://checkout-api:8080/health/cart` चलाकर पुष्टि करें और पोस्ट-मॉर्टम सबमिट करें।",
          kn: "ಹಂತ 5: ಚೆಕ್‌ಔಟ್ ವೇಗ ಪರಿಶೀಲನೆ ಮತ್ತು RCA. `curl -s http://checkout-api:8080/health/cart` ರನ್ ಮಾಡಿ RCA ಸಲ್ಲಿಸಿ.",
        },
        guidedHint:
          "Run `curl -s http://checkout-api:8080/health/cart`, then submit the RCA with a CI index-check guardrail.",
        metrics: {
          errorRate: 0.4,
          p99LatencyMs: 180,
          uptimeScore: 99.6,
          revenueAtRiskUsd: 0,
          activeConnections: 130,
        },
        logs: [
          {
            id: "db5-1",
            timestamp: "18:49:02.010",
            service: "pg-primary-01",
            level: "INFO",
            message:
              "index_ready idx_orders_cust_status: filter_query_p95=4ms (Index Scan); cpu=19%",
            plain:
              "The new index works: the filter query now finishes in 4ms instead of 14.8 seconds.",
            highlight: true,
          },
        ],
        availableCommands: [
          {
            command: "curl -s http://checkout-api:8080/health/cart",
            aliases: ["curl cart", "curl health"],
            description: "Verify checkout cart endpoint latency and database query speed.",
            output: [
              '{"status":"ok","checkout_p99_ms":172,"filter_query_ms":4,"db_cpu_pct":19}',
              "HTTP/1.1 200 OK — Cart checkout verified fast and lock-free.",
            ],
            unlocksClue: {
              id: "clue-db-verified",
              label: "Checkout Latency Verified (172ms p99)",
              detail:
                "Filter query now uses Index Scan in 4ms and checkout p99 is 172ms.",
            },
          },
        ],
        choices: [
          {
            id: "db5-enable-rca",
            label: "Re-enable filter flag, add CI EXPLAIN policy & submit RCA",
            commandEquivalent:
              "flags set order_history_filter=on && ci policy add require-explain && statuspage resolve --rca",
            impactSummary:
              "Restore order_history_filter, add SQL plan checks to CI, and publish the RCA.",
            riskLevel: "low",
            nextNodeId: "db-terminal-resolved",
            metricDelta: { errorRate: -0.3, uptimeScore: 0.35 },
            scoreDelta: { diagnostics: 18, mitigation: 20, composure: 18, communication: 24 },
            tags: ["index-verified", "ci-migration-guardrail", "blameless-rca"],
            isOptimal: true,
            outcomeNote:
              "Order History Filter re-enabled at 4ms query speed and CI `EXPLAIN` guardrail added.",
          },
          {
            id: "db5-skip-rca",
            label: "Resolve incident without CI migration policy",
            commandEquivalent: "statuspage resolve --skip-guardrail",
            impactSummary:
              "Mark INC-DB-504 resolved immediately without updating CI query checks.",
            riskLevel: "medium",
            nextNodeId: "db-terminal-degraded",
            metricDelta: { errorRate: 0 },
            scoreDelta: { diagnostics: 10, mitigation: 10, composure: 12, communication: 8 },
            tags: ["skipped-guardrail"],
            isOptimal: false,
            outcomeNote:
              "Checkout recovered, though skipping the CI `EXPLAIN` check leaves the same bug possible later.",
          },
        ],
      },

      "db-terminal-resolved": {
        id: "db-terminal-resolved",
        stageIndex: 5,
        title: "Fixed — checkout is fast again",
        subtitle: "DB CPU at 19%, checkout p99 at 172ms, and zero table locks.",
        timeBudgetSec: 0,
        briefing: {
          en: "Nice work! You spotted the slow query in pg_stat_activity, proved the Sequential Scan with EXPLAIN ANALYZE, safely turned off the feature flag, built a composite index with CONCURRENTLY, and verified checkout health.",
          hi: "बढ़िया काम! आपने `pg_stat_activity` और `EXPLAIN ANALYZE` से कारण पकड़ा और `CONCURRENTLY` इंडेक्स के साथ बिना किसी डाउनटाइम के समाधान किया।",
          kn: "ಉತ್ತಮ ಕೆಲಸ! ನೀವು `EXPLAIN ANALYZE` ಮೂಲಕ ಕಾರಣ ಕಂಡುಹಿಡಿದು `CONCURRENTLY` ಇಂಡೆಕ್ಸ್‌ನೊಂದಿಗೆ ಸಮಸ್ಯೆಯನ್ನು ಸುರಕ್ಷಿತವಾಗಿ ಬಗೆಹರಿಸಿದ್ದೀರಿ.",
        },
        guidedHint: "Open your scorecard to read the review and copy your lab report.",
        metrics: {
          errorRate: 0.1,
          p99LatencyMs: 172,
          uptimeScore: 99.95,
          revenueAtRiskUsd: 0,
          activeConnections: 130,
        },
        logs: [
          {
            id: "db-end-ok",
            timestamp: "18:50:00.000",
            service: "incident-commander",
            level: "INFO",
            message:
              "INC-DB-504 RESOLVED — Composite index active (4ms Index Scan), checkout p99=172ms.",
            plain:
              "The incident is closed: checkout is fast and the missing database index is in place.",
            highlight: true,
          },
        ],
        availableCommands: [],
        choices: [],
        terminalNode: {
          status: "RESOLVED",
          headline: "Checkout restored with zero lock downtime",
          summary:
            "You isolated the unindexed 4.8M-row Sequential Scan, disabled the flag, and built a composite index using `CREATE INDEX CONCURRENTLY`.",
          postmortemKeyTakeaway:
            "Always run `EXPLAIN ANALYZE` on new queries against large tables and build production indexes with `CONCURRENTLY`.",
        },
      },

      "db-terminal-degraded": {
        id: "db-terminal-degraded",
        stageIndex: 5,
        title: "Fixed, with avoidable checkout downtime",
        subtitle: "A blocking lock, reboot, or skipped guardrail extended customer impact.",
        timeBudgetSec: 0,
        briefing: {
          en: "Checkout recovered after intervention, though a table lock, database reboot, or skipped guardrail caused avoidable downtime. Review your scorecard to see the lock-free path.",
          hi: "चेकआउट वापस चालू है, लेकिन लॉक या रीबूट के कारण अतिरिक्त डाउनटाइम हुआ। स्कोरकार्ड में सुधार देखें।",
          kn: "ಚೆಕ್‌ಔಟ್ ಮರಳಿದೆ, ಆದರೆ ಟೇಬಲ್ ಲಾಕ್ ಅಥವಾ ರೀಬೂಟ್‌ನಿಂದ ಹೆಚ್ಚುವರಿ ತೊಂದರೆಯಾಯಿತು.",
        },
        guidedHint: "Open your scorecard to review the `CONCURRENTLY` and `EXPLAIN` steps.",
        metrics: {
          errorRate: 3.5,
          p99LatencyMs: 820,
          uptimeScore: 91.0,
          revenueAtRiskUsd: 2100,
          activeConnections: 240,
        },
        logs: [
          {
            id: "db-end-deg",
            timestamp: "18:51:00.000",
            service: "incident-commander",
            level: "WARN",
            message:
              "INC-DB-504 CONTAINED (DEGRADED) — avoidable DB lock or reboot impacted SLA.",
            plain:
              "Fixed, but an avoidable database lock or reboot interrupted shoppers.",
            highlight: true,
          },
        ],
        availableCommands: [],
        choices: [],
        terminalNode: {
          status: "DEGRADED",
          headline: "Restored, after avoidable table lock or downtime",
          summary:
            "Rebooting Postgres, scaling API pods, or omitting `CONCURRENTLY` during index creation prolonged checkout errors.",
          postmortemKeyTakeaway:
            "Stop unindexed queries with feature flags first, then always add indexes with `CREATE INDEX CONCURRENTLY`.",
        },
      },

      "db-terminal-catastrophic": {
        id: "db-terminal-catastrophic",
        stageIndex: 5,
        title: "Checkout halted by exclusive table lock",
        subtitle: "`VACUUM FULL` locked the entire `orders` table during live traffic.",
        timeBudgetSec: 0,
        briefing: {
          en: "Exclusive lock alert! Running VACUUM FULL on the live orders table halted 100 percent of checkouts. Open the replay to see why EXPLAIN ANALYZE and flag rollback are safer.",
          hi: "लाइव `orders` टेबल पर `VACUUM FULL` चलाने से सभी चेकआउट रुक गए। सुरक्षित तरीका देखने के लिए स्कोरकार्ड खोलें।",
          kn: "ಲೈವ್ `orders` ಟೇಬಲ್ ಮೇಲೆ `VACUUM FULL` ರನ್ ಮಾಡಿದ್ದರಿಂದ ಎಲ್ಲಾ ಚೆಕ್‌ಔಟ್ ನಿಂತಿವೆ.",
        },
        guidedHint: "Open the replay to learn why exclusive locks must be avoided in production.",
        metrics: {
          errorRate: 100,
          p99LatencyMs: 12000,
          uptimeScore: 0,
          revenueAtRiskUsd: 55000,
          activeConnections: 500,
        },
        logs: [
          {
            id: "db-end-cat",
            timestamp: "18:45:00.000",
            service: "pg-primary-01",
            level: "CRITICAL",
            message:
              "ACCESS EXCLUSIVE LOCK on orders held by VACUUM FULL — 100% checkouts blocked",
            plain:
              "The `orders` table was completely locked so no customer could place an order.",
            highlight: true,
          },
        ],
        availableCommands: [],
        choices: [],
        terminalNode: {
          status: "CATASTROPHIC",
          headline: "All checkouts blocked by exclusive lock",
          summary:
            "Running `VACUUM FULL` during peak traffic froze every insert and select on `orders`.",
          postmortemKeyTakeaway:
            "Never run `VACUUM FULL` or blocking DDL on hot production tables—disable the query source first.",
        },
      },
    },
  },

  "k8s-503": {
    id: "k8s-503",
    code: "INC-K8S-503",
    title: "Profile Photo Uploader CrashLoopBackOff",
    companyContext: "SnapGram Social — Media upload service",
    difficulty: "P1 Critical",
    estimatedMinutes: 5,
    totalSteps: 5,
    stack: ["Kubernetes", "Node.js Media API", "S3 Object Store", "Image Stream"],
    concepts: [
      {
        term: "CrashLoopBackOff",
        analogy:
          "A container that keeps crashing and restarting over and over, waiting longer between each retry.",
      },
      {
        term: "OOMKilled (Exit 137)",
        analogy:
          "The server ran out of RAM, so Kubernetes forced it to quit immediately (Exit Code 137) to protect the rest of the machine.",
      },
      {
        term: "Streaming Upload",
        analogy:
          "Passing a file forward bucket-by-bucket like a fire brigade instead of trying to hold an entire 25MB swimming pool in RAM at once.",
      },
    ],
    startNodeId: "k8s-stage-1",
    nodes: {
      "k8s-stage-1": {
        id: "k8s-stage-1",
        stageIndex: 1,
        subSteps: [{"id":"k8s-1-pods","label":"Inspect pod statuses & restart counts","requiredCommandFamily":["kubectl get","k get","kubectl top"],"unlockedHint":"Check which deployment is failing and how many times it restarted.","findingSummary":"photo-uploader pods are in CrashLoopBackOff with 11–14 restarts in 18m.","beginnerOptions":[{"id":"k1a","label":"List cluster pods & restart counts","summary":"Inspect READY status, CrashLoopBackOff state, and restarts.","command":"kubectl get pods"},{"id":"k1b","label":"Check host process load","summary":"Inspect CPU and memory load on the node.","command":"top"},{"id":"k1c","label":"Probe ingress HTTP status","summary":"Check 503 response headers from ingress.","command":"curl -I http://photo-uploader:8080/health"}]},{"id":"k8s-1-act","label":"Investigate container exit reason or adjust replicas","requiredCommandFamily":["kubectl describe","kubectl scale","echo"],"unlockedHint":"Inspect why containers terminate before scaling crashing replicas.","findingSummary":"Isolated CrashLoopBackOff and moved to inspect exit codes.","beginnerOptions":[],"isFinalAction":true}],
        runbookSuggestions: ["Inspect pod statuses and restart counts to isolate which deployment is failing.","Avoid scaling crash-looping replicas before identifying why containers exit.","Confirm neighboring services are unaffected to bound the blast radius."],
        title: "Inspect Pod Restarts",
        subtitle:
          "8:10 PM · Festival photo uploads spiked and users see 503 errors whenever they try to change their profile picture.",
        timeBudgetSec: 90,
        concepts: [
          {
            term: "Pod",
            analogy:
              "One running copy of our photo upload app inside Kubernetes.",
          },
          {
            term: "CrashLoopBackOff",
            analogy:
              "Kubernetes saying: 'This container keeps dying seconds after starting, so I'm pausing before trying again.'",
          },
          {
            term: "Restart Count",
            analogy:
              "How many times a pod has crashed and restarted. A rising number (like 14) means something inside is killing the process.",
          },
        ],
        plainBrief: {
          situation:
            "Users trying to upload festival profile photos are hitting 503 errors because the upload pods keep crashing.",
          stakes:
            "Restarting the pods manually won't help—Kubernetes is already restarting them, and they keep dying.",
          firstStep:
            "Run `kubectl get pods` to see the pod status and restart counts.",
        },
        briefing: {
          en: "Step 1: Inspect pod restarts. Users cannot upload profile photos and are getting 503 errors. Run kubectl get pods in the terminal to check the status and restart counts of our upload containers.",
          hi: "चरण 1: पॉड रीस्टार्ट की जांच। यूज़र्स प्रोफ़ाइल फ़ोटो अपलोड नहीं कर पा रहे हैं। `kubectl get pods` चलाकर देखें कि कौन से पॉड क्रैश हो रहे हैं।",
          kn: "ಹಂತ 1: ಪಾಡ್ ರೀಸ್ಟಾರ್ಟ್ ಪರಿಶೀಲನೆ. ಬಳಕೆದಾರರಿಗೆ ಪ್ರೊಫೈಲ್ ಫೋಟೋ ಅಪ್‌ಲೋಡ್ ಮಾಡಲು ಆಗುತ್ತಿಲ್ಲ. `kubectl get pods` ರನ್ ಮಾಡಿ ನೋಡಿ.",
        },
        guidedHint:
          "Run `kubectl get pods`—notice `photo-uploader` is in `CrashLoopBackOff` with 14 restarts!",
        metrics: {
          errorRate: 62.5,
          p99LatencyMs: 3900,
          uptimeScore: 37.5,
          revenueAtRiskUsd: 7400,
          activeConnections: 1200,
        },
        logs: [
          {
            id: "k1-1",
            timestamp: "20:10:02.100",
            service: "ingress-nginx",
            level: "ERROR",
            message:
              "503 Service Temporarily Unavailable: no live upstreams for photo-uploader:8080",
            plain:
              "The front door returned 503 because no healthy photo-uploader pods were alive to handle the upload.",
            highlight: true,
          },
          {
            id: "k1-2",
            timestamp: "20:10:04.220",
            service: "kubelet-node-04",
            level: "CRITICAL",
            message:
              "Back-off restarting failed container photo-uploader in pod photo-uploader-6b9f",
            plain:
              "The photo-uploader container crashed again, so Kubernetes put it into CrashLoopBackOff.",
            highlight: true,
          },
        ],
        availableCommands: [
          {
            command: "kubectl get pods",
            aliases: ["k get pods", "kubectl get po"],
            description: "Check the health status and restart count of all photo-uploader pods.",
            output: [
              "NAME                            READY   STATUS             RESTARTS   AGE",
              "photo-uploader-6b9f4d8c2-4x9kp  0/1     CrashLoopBackOff   14         18m",
              "photo-uploader-6b9f4d8c2-8m2ql  0/1     CrashLoopBackOff   13         18m",
              "photo-uploader-6b9f4d8c2-9z1rv  1/1     Running            11         18m",
              "user-profile-api-7a1c-2k8mp     1/1     Running            0          4d",
              "NOTE: Only `photo-uploader` pods are crash-looping (11–14 restarts in 18 minutes).",
            ],
            unlocksClue: {
              id: "clue-k8s-crashloop",
              label: "photo-uploader in CrashLoopBackOff",
              detail:
                "All `photo-uploader` pods have 11–14 restarts in 18 minutes; other services are healthy.",
            },
          },
        ],
        choices: [
          {
            id: "k1-describe",
            label: "Inspect container state via kubectl describe pod",
            commandEquivalent: "echo 'moving to inspect pod termination reason'",
            impactSummary:
              "Check pod termination status, exit codes, and kubelet events for photo-uploader.",
            riskLevel: "low",
            nextNodeId: "k8s-stage-2",
            metricDelta: { errorRate: 0 },
            scoreDelta: { diagnostics: 20, mitigation: 18, composure: 18, communication: 18 },
            tags: ["triage-first", "isolated-crashloop"],
            isOptimal: true,
            outcomeNote:
              "Confirmed `photo-uploader` pods are crash-looping—ready to check the container exit reason.",
          },
          {
            id: "k1-scale-pods",
            label: "Scale photo-uploader deployment to 15 replicas",
            commandEquivalent: "kubectl scale deployment/photo-uploader --replicas=15",
            impactSummary:
              "Increase replica count from 3 to 15 to distribute incoming festival upload traffic.",
            riskLevel: "high",
            nextNodeId: "k8s-terminal-degraded",
            metricDelta: { errorRate: 15, uptimeScore: -15 },
            scoreDelta: { diagnostics: 2, mitigation: 2, composure: 4, communication: 6 },
            tags: ["blind-scale"],
            isOptimal: false,
            outcomeNote:
              "All 15 replicas immediately entered CrashLoopBackOff because the root crash wasn't fixed.",
          },
        ],
      },

      "k8s-stage-2": {
        id: "k8s-stage-2",
        stageIndex: 2,
        subSteps: [{"id":"k8s-2-describe","label":"Check container Last State & exit code","requiredCommandFamily":["kubectl describe","k describe"],"unlockedHint":"Inspect termination reason and configured memory limits.","findingSummary":"Last State: Terminated, Reason: OOMKilled, Exit Code: 137 at 512Mi limit.","beginnerOptions":[{"id":"k2a","label":"Describe crashing photo-uploader pod","summary":"Inspect memory limits, OOMKilled reason, and Exit Code 137.","command":"kubectl describe pod photo-uploader-6b9f"},{"id":"k2b","label":"Check container CPU/memory usage","summary":"View live pod memory utilization.","command":"kubectl top pods"}]},{"id":"k8s-2-act","label":"Trace the memory spike before changing limits","requiredCommandFamily":["git diff","git log","kubectl set","echo"],"unlockedHint":"Inspect recent commits to see why uploads suddenly exceeded 512Mi.","findingSummary":"Confirmed OOMKilled (Exit 137) and pivoted to recent code diff.","beginnerOptions":[],"isFinalAction":true}],
        runbookSuggestions: ["Inspect container termination state, exit code, and configured memory limits.","Distinguish an application exception from an out-of-memory kill by the kernel.","Investigate the underlying allocation spike rather than masking it with larger limits."],
        title: "Check Container Exit Reason",
        subtitle:
          "8:12 PM · Pods keep dying right after a user uploads a photo. Find out what killed them.",
        timeBudgetSec: 90,
        concepts: [
          {
            term: "OOMKilled",
            analogy:
              "'Out Of Memory Killed'—the container tried to use more RAM than its limit, so Linux terminated it on the spot.",
          },
          {
            term: "Exit Code 137",
            analogy:
              "The standard number Linux prints when a container was forcefully killed (`SIGKILL`) for running out of memory.",
          },
          {
            term: "Memory Limit (512Mi)",
            analogy:
              "The maximum RAM (512 megabytes) each pod is allowed to hold before Kubernetes steps in.",
          },
        ],
        plainBrief: {
          situation:
            "Every `photo-uploader` pod restarts cleanly, serves a few requests, and suddenly dies.",
          stakes:
            "Knowing whether it's a code crash, missing env var, or `OOMKilled` tells us what to look for in the code.",
          firstStep:
            "Run `kubectl describe pod photo-uploader-6b9f` to see the container's `Last State` and `Exit Code`.",
        },
        briefing: {
          en: "Step 2: Check the container exit reason. Run kubectl describe pod photo-uploader-6b9f to inspect the last termination reason and exit code.",
          hi: "चरण 2: कंटेनर बंद होने का कारण जांचें। `kubectl describe pod photo-uploader-6b9f` चलाकर एग्जिट कोड देखें।",
          kn: "ಹಂತ 2: ಕಂಟೇನರ್ ನಿಂತ ಕಾರಣ ಪರಿಶೀಲಿಸಿ. `kubectl describe pod photo-uploader-6b9f` ರನ್ ಮಾಡಿ ಎಕ್ಸಿಟ್ ಕೋಡ್ ನೋಡಿ.",
        },
        guidedHint:
          "Run `kubectl describe pod photo-uploader-6b9f`—look at `Reason: OOMKilled` and `Exit Code: 137`.",
        metrics: {
          errorRate: 62.5,
          p99LatencyMs: 3900,
          uptimeScore: 37.5,
          revenueAtRiskUsd: 7400,
          activeConnections: 1200,
        },
        logs: [
          {
            id: "k2-1",
            timestamp: "20:12:01.040",
            service: "photo-uploader-6b9f",
            level: "CRITICAL",
            message:
              "allocation failed: heap reached 511.8Mi / limit 512Mi while decoding 25MB festival upload",
            plain:
              "Memory jumped right to the 512MB ceiling while decoding a 25MB photo, causing an out-of-memory crash.",
            highlight: true,
          },
        ],
        availableCommands: [
          {
            command: "kubectl describe pod photo-uploader-6b9f",
            aliases: ["kubectl describe pod", "kubectl describe"],
            description: "View container memory limits, termination reason, and exit code.",
            output: [
              "Container: photo-uploader",
              "  Limits:   memory: 512Mi | cpu: 500m",
              "  State:    Waiting (CrashLoopBackOff)",
              "  Last State: Terminated",
              "    Reason:     OOMKilled",
              "    Exit Code:  137",
              "Events: Warning BackOff — Container exceeded 512Mi memory limit during photo uploads.",
            ],
            unlocksClue: {
              id: "clue-k8s-oom",
              label: "OOMKilled (Exit Code 137 at 512Mi)",
              detail:
                "Pods are killed with Exit Code 137 (`OOMKilled`) because uploads exceed 512Mi RAM.",
            },
          },
        ],
        choices: [
          {
            id: "k2-check-diff",
            label: "Inspect recent photo-uploader deployment diff",
            commandEquivalent: "echo 'checking recent photo-uploader code commit'",
            impactSummary:
              "Review recent commits in photo-uploader for changes to upload memory handling.",
            riskLevel: "low",
            nextNodeId: "k8s-stage-3",
            metricDelta: { errorRate: 0 },
            scoreDelta: { diagnostics: 20, mitigation: 18, composure: 18, communication: 18 },
            tags: ["oom-confirmed", "root-cause-first"],
            isOptimal: true,
            outcomeNote:
              "Confirmed Exit Code 137 (`OOMKilled`)—moving to inspect the recent code commit.",
          },
          {
            id: "k2-bump-ram",
            label: "Increase photo-uploader memory limit to 2Gi",
            commandEquivalent: "kubectl set resources deploy/photo-uploader --limits=memory=2Gi",
            impactSummary:
              "Patch Kubernetes resource limits from 512Mi to 2Gi across upload containers.",
            riskLevel: "medium",
            nextNodeId: "k8s-terminal-degraded",
            metricDelta: { errorRate: -20, uptimeScore: 20 },
            scoreDelta: { diagnostics: 6, mitigation: 6, composure: 8, communication: 6 },
            tags: ["masked-memory-leak"],
            isOptimal: false,
            outcomeNote:
              "Raising RAM temporarily reduced crashes, but concurrent uncompressed uploads still caused OOMs later.",
          },
        ],
      },

      "k8s-stage-3": {
        id: "k8s-stage-3",
        stageIndex: 3,
        subSteps: [{"id":"k8s-3-diff","label":"Inspect recent upload handler commit diff","requiredCommandFamily":["git diff","git log"],"unlockedHint":"Review commit 4e91a0b deployed 25 minutes ago (v1.9.3).","findingSummary":"v1.9.3 replaced streaming pipeline with full 25MB in-RAM arrayBuffer loading.","beginnerOptions":[{"id":"k3a","label":"Inspect latest code commit diff","summary":"Compare v1.9.2 vs v1.9.3 upload memory handling.","command":"git diff HEAD~1"},{"id":"k3b","label":"Re-check pod description","summary":"Verify configured 512Mi memory limit.","command":"kubectl describe pod photo-uploader-6b9f"}]},{"id":"k8s-3-act","label":"Check rollout history & prepare streaming rollback","requiredCommandFamily":["kubectl rollout","kubectl patch"],"unlockedHint":"Confirm the previous streaming revision before modifying pod specs.","findingSummary":"Verified revision 18 (v1.9.2) streaming build is available.","beginnerOptions":[],"isFinalAction":true}],
        runbookSuggestions: ["Inspect the latest deployment diff to see how incoming upload payloads are handled in RAM.","Compare full-buffer loading against chunked streaming under concurrent uploads.","Preserve container memory limits so one service cannot starve the host node."],
        title: "Inspect Commit Loading Full File Buffers",
        subtitle:
          "8:14 PM · `photo-uploader v1.9.3` shipped 25 minutes ago. Check what changed in the upload handler.",
        timeBudgetSec: 90,
        concepts: [
          {
            term: "File Buffer (RAM)",
            analogy:
              "Holding the entire uncompressed 25MB photo file inside memory before forwarding it—plus ~120MB of decoded pixel data!",
          },
          {
            term: "Memory Spike",
            analogy:
              "If 4 users upload large photos at the exact same second, `4 × 150MB = 600MB`, blowing past the 512MB limit.",
          },
          {
            term: "Code Diff",
            analogy:
              "A side-by-side comparison showing lines removed (`-`) and lines added (`+`) in the latest code update.",
          },
        ],
        plainBrief: {
          situation:
            "Pods were healthy for weeks until v1.9.3 shipped 25 minutes ago.",
          stakes:
            "Checking `git diff HEAD~1` confirms whether v1.9.3 started buffering whole 25MB uploads into RAM.",
          firstStep:
            "Run `git diff HEAD~1` in the terminal to inspect the exact lines changed in v1.9.3.",
        },
        briefing: {
          en: "Step 3: Inspect the commit loading full file buffers. Run git diff HEAD~1 in the terminal to see how version 1.9.3 changed the photo upload code.",
          hi: "चरण 3: कोड डिफ़ जांच। `git diff HEAD~1` चलाकर देखें कि v1.9.3 में फ़ोटो को पूरा RAM में लोड करने वाला बदलाव कहाँ है।",
          kn: "ಹಂತ 3: ಕೋಡ್ ಬದಲಾವಣೆ ಪರಿಶೀಲನೆ. `git diff HEAD~1` ರನ್ ಮಾಡಿ ಫೋಟೋಗಳನ್ನು ಪೂರ್ತಿಯಾಗಿ RAM ಗೆ ಲೋಡ್ ಮಾಡಿದ ಬದಲಾವಣೆ ನೋಡಿ.",
        },
        guidedHint:
          "Run `git diff HEAD~1`—v1.9.3 replaced streaming `req.pipe(s3Stream)` with `await req.arrayBuffer()`!",
        metrics: {
          errorRate: 62.5,
          p99LatencyMs: 3900,
          uptimeScore: 37.5,
          revenueAtRiskUsd: 7400,
          activeConnections: 1200,
        },
        logs: [
          {
            id: "k3-1",
            timestamp: "19:45:00.000",
            service: "deploy-bot",
            level: "INFO",
            message:
              "deployed photo-uploader v1.9.3 (commit 4e91a0b) — feat: filter preview buffer",
            plain:
              "Version 1.9.3 was released 25 minutes ago, shortly before the OOMKilled crashes started.",
          },
        ],
        availableCommands: [
          {
            command: "git diff HEAD~1",
            aliases: ["git log -1 -p", "git diff"],
            description: "Inspect the code lines changed in `photo-uploader` v1.9.3.",
            output: [
              "commit 4e91a0b (25m ago) — feat: add uncompressed preview buffer (v1.9.3)",
              "--- a/src/uploadHandler.ts",
              "+++ b/src/uploadHandler.ts",
              "- await pipeline(req, sharpStream().resize(512), s3UploadStream());",
              "+ // load full uncompressed file into RAM before upload",
              "+ const fullBuffer = Buffer.from(await req.arrayBuffer()); // ~25MB raw + 120MB bitmap",
              "+ const processed = await sharp(fullBuffer).toBuffer();",
            ],
            unlocksClue: {
              id: "clue-k8s-buffer",
              label: "v1.9.3 Buffers Full 25MB Photos in RAM",
              detail:
                "Commit 4e91a0b replaced streaming `pipeline(...)` with `Buffer.from(await req.arrayBuffer())`.",
            },
          },
        ],
        choices: [
          {
            id: "k3-prep-rollback",
            label: "Check deployment rollout history for v1.9.2",
            commandEquivalent: "kubectl rollout history deployment/photo-uploader",
            impactSummary:
              "Inspect saved Kubernetes rollout revisions for photo-uploader before patching.",
            riskLevel: "low",
            nextNodeId: "k8s-stage-4",
            metricDelta: { errorRate: 0 },
            scoreDelta: { diagnostics: 20, mitigation: 18, composure: 18, communication: 18 },
            tags: ["git-diff-verified", "buffer-oom-found"],
            isOptimal: true,
            outcomeNote:
              "Confirmed commit 4e91a0b replaced streaming with full in-memory buffers—revision 18 (v1.9.2) is clean.",
          },
          {
            id: "k3-disable-limits",
            label: "Remove container memory limits from deployment spec",
            commandEquivalent: "kubectl patch deploy/photo-uploader --type=json -p='[{\"op\":\"remove\",\"path\":\"/spec/template/spec/containers/0/resources/limits/memory\"}]'",
            impactSummary:
              "Patch deployment manifest to allow unbounded host memory usage per pod.",
            riskLevel: "high",
            nextNodeId: "k8s-terminal-degraded",
            metricDelta: { errorRate: 10, uptimeScore: -10 },
            scoreDelta: { diagnostics: 4, mitigation: 0, composure: 4, communication: 6 },
            tags: ["removed-memory-limit"],
            isOptimal: false,
            outcomeNote:
              "Removing memory limits caused pods to starve other services on the Kubernetes node.",
          },
        ],
      },

      "k8s-stage-4": {
        id: "k8s-stage-4",
        stageIndex: 4,
        subSteps: [{"id":"k8s-4-hist","label":"Confirm saved revision numbers for photo-uploader","requiredCommandFamily":["kubectl rollout history","rollout history","kubectl get"],"unlockedHint":"Verify revision 18 corresponds to streaming build v1.9.2.","findingSummary":"Revision 18 (v1.9.2) runs streaming uploads at ~96Mi RAM.","beginnerOptions":[{"id":"k4a","label":"Inspect deployment rollout history","summary":"List saved Kubernetes revisions for photo-uploader.","command":"kubectl rollout history deployment/photo-uploader"},{"id":"k4b","label":"Check current pod memory","summary":"Inspect live memory usage of crashing pods.","command":"kubectl top pods"}]},{"id":"k8s-4-patch","label":"Patch deployment manifest to streaming v1.9.2 & apply","requiredCommandFamily":["kubectl rollout undo","v1.9.2","streaming"],"unlockedHint":"Complete the explain-back check, patch photo-uploader-deploy.yaml, and apply.","findingSummary":"Rolled back to streaming v1.9.2; 3/3 pods Running at ~96Mi RAM.","beginnerOptions":[],"isFinalAction":true}],
        runbookSuggestions: ["Revert the uploader manifest to the streaming release while preserving safe RAM limits.","Confirm concurrent large uploads keep container memory well below 512Mi.","Validate the manifest before applying the rollout."],
        explainBack: {
          question: "In 1 sentence, why did v1.9.3 trigger OOMKilled (Exit Code 137) during festival photo uploads?",
          placeholder: "e.g. Because it loaded entire 25MB images into RAM buffers instead of streaming them, exceeding the 512Mi limit...",
          expectedConcepts: ["ram", "memory", "buffer", "stream", "512", "25mb", "oom", "limit", "chunk"],
          idealExplanation: "Version 1.9.3 loaded entire uncompressed 25MB photos into RAM buffers instead of streaming them in chunks, exceeding the pod's 512Mi memory limit and triggering OOMKilled (Exit Code 137).",
        },
        configPatch: {
          validatorId: "k8s-deploy-yaml",
          title: "Patch Deployment Manifest & Apply",
          filename: "photo-uploader-deploy.yaml",
          language: "yaml",
          instructions:
            'Roll back "image_tag" to "v1.9.2" and set "upload_mode: streaming" while keeping "memory_limit: 512Mi".',
          initialContent: `service: photo-uploader
image_tag: v1.9.3
upload_mode: full_ram_buffer
memory_limit: 512Mi`,
          optimalChoiceId: "k4-rollback",
          riskyChoiceId: "k4-bump-instead",
        },
        title: "Roll Back to Streaming Upload Build",
        subtitle:
          "8:16 PM · Revision 18 (`v1.9.2`) streams uploads in tiny chunks using under 100Mi RAM.",
        timeBudgetSec: 90,
        concepts: [
          {
            term: "Streaming Upload",
            analogy:
              "Reading and resizing a photo in tiny 64KB chunks as it arrives, so RAM stays flat at ~95MB even for big files.",
          },
          {
            term: "Rollback (rollout undo)",
            analogy:
              "Restoring the previous healthy container image (`v1.9.2`) in seconds.",
          },
          {
            term: "Backpressure",
            analogy:
              "Slowing down how fast bytes are read from the network when S3 or CPU is busy, instead of piling everything in RAM.",
          },
        ],
        plainBrief: {
          situation:
            "You proved v1.9.3 buffers whole 25MB images in memory, while v1.9.2 streamed them safely.",
          stakes:
            "Rolling back to v1.9.2 brings all 3 pods back to `Running` with under 100Mi RAM each.",
          firstStep:
            "Execute `kubectl rollout undo deployment/photo-uploader --to-revision=18` below.",
        },
        briefing: {
          en: "Step 4: Roll back to the streaming upload build. Run the rollback command to restore version 1.9.2 so photo uploads stream in small chunks without hitting the 512 megabyte memory limit.",
          hi: "चरण 4: स्ट्रीमिंग बिल्ड पर रोलबैक। सुरक्षित v1.9.2 पर वापस जाएं ताकि फ़ोटो छोटे चंक्स में स्ट्रीम हों और मेमोरी न भरे।",
          kn: "ಹಂತ 4: ಸ್ಟ್ರೀಮಿಂಗ್ ಬಿಲ್ಡ್‌ಗೆ ರೋಲ್‌ಬ್ಯಾಕ್. RAM ತುಂಬದಂತೆ ಸುರಕ್ಷಿತ v1.9.2 ಗೆ ಹಿಂತಿರುಗಿ.",
        },
        guidedHint:
          "Pick `kubectl rollout undo deployment/photo-uploader --to-revision=18` to restore streaming uploads.",
        metrics: {
          errorRate: 62.5,
          p99LatencyMs: 3900,
          uptimeScore: 37.5,
          revenueAtRiskUsd: 7400,
          activeConnections: 1200,
        },
        logs: [
          {
            id: "k4-1",
            timestamp: "20:16:01.000",
            service: "kubelet-node-04",
            level: "WARN",
            message:
              "photo-uploader-6b9f still CrashLooping; revision 18 (v1.9.2) available for undo",
            plain:
              "Pods are still crashing on v1.9.3, and the healthy v1.9.2 build is ready for rollback.",
          },
        ],
        availableCommands: [
          {
            command: "kubectl rollout history deployment/photo-uploader",
            aliases: ["rollout history"],
            description: "Check the saved revision numbers for `photo-uploader`.",
            output: [
              "REVISION  CHANGE-CAUSE",
              "18        v1.9.2 — streaming pipeline (avg memory 96Mi)",
              "19        v1.9.3 — full buffer preview (OOMKilled at 512Mi)",
            ],
            unlocksClue: {
              id: "clue-k8s-rev18",
              label: "Revision 18 (v1.9.2) Uses Only 96Mi RAM",
              detail: "Rolling back to revision 18 restores streaming uploads cleanly.",
            },
          },
        ],
        choices: [
          {
            id: "k4-rollback",
            label: "Roll back photo-uploader deployment to revision 18 (v1.9.2)",
            commandEquivalent:
              "kubectl rollout undo deployment/photo-uploader --to-revision=18",
            impactSummary:
              "Revert deployment to release v1.9.2 using streaming upload pipelines.",
            riskLevel: "low",
            nextNodeId: "k8s-stage-5",
            metricDelta: {
              errorRate: -62.1,
              p99LatencyMs: -3620,
              uptimeScore: 62.1,
              revenueAtRiskUsd: -7400,
            },
            scoreDelta: { diagnostics: 18, mitigation: 22, composure: 20, communication: 18 },
            tags: ["safe-rollback", "streaming-restored"],
            isOptimal: true,
            outcomeNote:
              "Rollback to v1.9.2 succeeded—all 3 pods came up `Running` at 96Mi RAM with zero OOMs!",
          },
          {
            id: "k4-bump-instead",
            label: "Keep v1.9.3 and increase memory limit to 1Gi",
            commandEquivalent: "kubectl set resources deploy/photo-uploader --limits=memory=1Gi",
            impactSummary:
              "Maintain current release and double container RAM limits to 1Gi.",
            riskLevel: "medium",
            nextNodeId: "k8s-terminal-degraded",
            metricDelta: { errorRate: -40, uptimeScore: 40 },
            scoreDelta: { diagnostics: 4, mitigation: 6, composure: 8, communication: 6 },
            tags: ["masked-memory-leak"],
            isOptimal: false,
            outcomeNote:
              "Increasing RAM didn't fix the buffering bug; concurrent festival uploads still triggered OOMs.",
          },
        ],
      },

      "k8s-stage-5": {
        id: "k8s-stage-5",
        stageIndex: 5,
        subSteps: [{"id":"k8s-5-pods","label":"Verify pod stability & zero restarts under load","requiredCommandFamily":["kubectl get","k get","curl"],"unlockedHint":"Confirm 3/3 pods stay 1/1 Running with 0 restarts and low RAM.","findingSummary":"3/3 pods Running with 0 restarts and 94–98Mi / 512Mi RAM usage.","beginnerOptions":[{"id":"k5a","label":"Verify pod readiness & RAM usage","summary":"Confirm 3/3 pods Running with 0 restarts.","command":"kubectl get pods"},{"id":"k5b","label":"Check live container metrics","summary":"Inspect CPU and memory utilization across pods.","command":"kubectl top pods"}]},{"id":"k8s-5-rca","label":"Add upload size guardrail & submit RCA","requiredCommandFamily":["ingress config","statuspage resolve"],"unlockedHint":"Enforce 10MB max upload limit at ingress and close with RCA.","findingSummary":"Upload size guardrail active and incident closed.","beginnerOptions":[],"isFinalAction":true}],
        runbookSuggestions: ["Re-check pod readiness, restart counts, and live RAM utilization under upload traffic.","Enforce an upload payload size guardrail at the ingress layer.","Publish the incident RCA once all replicas remain stable."],
        title: "Verify Pod Stability & Submit RCA",
        subtitle:
          "8:18 PM · Pods rolled back to v1.9.2. Confirm all pods stay `Running` with 0 restarts and add an upload guardrail.",
        timeBudgetSec: 90,
        concepts: [
          {
            term: "Pod Stability",
            analogy:
              "Checking that `READY` is `1/1`, `STATUS` is `Running`, and `RESTARTS` stays at `0` even while users upload photos.",
          },
          {
            term: "Upload Size Guardrail",
            analogy:
              "Rejecting oversized files (>10MB) at the edge and keeping a load test in CI so full-file buffering can't sneak back in.",
          },
        ],
        plainBrief: {
          situation:
            "Profile photo uploads are working again on v1.9.2.",
          stakes:
            "Verify pod stability (`kubectl get pods`), then add a max upload size + memory CI guardrail and close with an RCA.",
          firstStep:
            "Run `kubectl get pods` to confirm all 3 pods are `Running` with `0` restarts, then submit the RCA.",
        },
        briefing: {
          en: "Step 5: Verify pod stability and submit your RCA. Run kubectl get pods to confirm all photo-uploader containers are running stably with zero restarts, then add an upload size guardrail and submit your post-mortem.",
          hi: "चरण 5: पॉड स्थिरता जांच और RCA। `kubectl get pods` चलाकर पुष्टि करें कि सभी पॉड्स बिना रीस्टार्ट के चल रहे हैं और RCA सबमिट करें।",
          kn: "ಹಂತ 5: ಪಾಡ್ ಸ್ಥಿರತೆ ಪರಿಶೀಲನೆ ಮತ್ತು RCA. `kubectl get pods` ರನ್ ಮಾಡಿ ಎಲ್ಲಾ ಪಾಡ್‌ಗಳು `Running` ಇವೆಯೇ ಎಂದು ನೋಡಿ RCA ಸಲ್ಲಿಸಿ.",
        },
        guidedHint:
          "Run `kubectl get pods`, then select the option that adds an upload size guardrail and submits the RCA.",
        metrics: {
          errorRate: 0.4,
          p99LatencyMs: 280,
          uptimeScore: 99.6,
          revenueAtRiskUsd: 0,
          activeConnections: 1150,
        },
        logs: [
          {
            id: "k5-1",
            timestamp: "20:18:04.100",
            service: "photo-uploader-v192",
            level: "INFO",
            message:
              "3/3 pods Running | memory=96Mi/512Mi | upload_success_rate=99.8%",
            plain:
              "All 3 upload pods are healthy, using under 20% of their RAM limit, and 99.8% of uploads succeed.",
            highlight: true,
          },
        ],
        availableCommands: [
          {
            command: "kubectl get pods",
            aliases: ["k get pods", "curl -s http://photo-uploader:8080/health"],
            description: "Verify all `photo-uploader` pods are `1/1 Running` with `0` restarts.",
            output: [
              "NAME                            READY   STATUS    RESTARTS   MEM",
              "photo-uploader-5c2d9a1b4-1a2bc  1/1     Running   0          96Mi/512Mi",
              "photo-uploader-5c2d9a1b4-4d5ef  1/1     Running   0          94Mi/512Mi",
              "photo-uploader-5c2d9a1b4-7g8hi  1/1     Running   0          98Mi/512Mi",
              "STATUS: All 3 pods stable, streaming uploads active, 0 OOMKills.",
            ],
            unlocksClue: {
              id: "clue-k8s-stable",
              label: "3/3 Pods Running at 96Mi RAM",
              detail:
                "Verified zero restarts and flat ~96Mi memory usage under live festival upload traffic.",
            },
          },
        ],
        choices: [
          {
            id: "k5-guardrail-rca",
            label: "Set 10MB ingress body limit & publish incident RCA",
            commandEquivalent:
              "ingress config set max-body-size=10m && statuspage resolve --rca",
            impactSummary:
              "Configure edge upload size guardrails and close INC-K8S-503 with an RCA.",
            riskLevel: "low",
            nextNodeId: "k8s-terminal-resolved",
            metricDelta: { errorRate: -0.3, uptimeScore: 0.35 },
            scoreDelta: { diagnostics: 18, mitigation: 20, composure: 18, communication: 24 },
            tags: ["pod-stability-verified", "streaming-guardrail", "blameless-rca"],
            isOptimal: true,
            outcomeNote:
              "Upload size guardrail active and incident closed with 3/3 stable pods.",
          },
          {
            id: "k5-close-no-guardrail",
            label: "Resolve incident without upload size guardrail",
            commandEquivalent: "statuspage resolve --skip-guardrail",
            impactSummary:
              "Close INC-K8S-503 immediately without modifying ingress body limits.",
            riskLevel: "medium",
            nextNodeId: "k8s-terminal-degraded",
            metricDelta: { errorRate: 0 },
            scoreDelta: { diagnostics: 10, mitigation: 10, composure: 12, communication: 8 },
            tags: ["skipped-guardrail"],
            isOptimal: false,
            outcomeNote:
              "Pods recovered, though skipping the upload guardrail left the service open to future OOM regressions.",
          },
        ],
      },

      "k8s-terminal-resolved": {
        id: "k8s-terminal-resolved",
        stageIndex: 5,
        title: "Fixed — photo uploads are stable",
        subtitle: "3/3 pods Running at 96Mi RAM with zero OOMKills.",
        timeBudgetSec: 0,
        briefing: {
          en: "Great job! You spotted CrashLoopBackOff in kubectl get pods, found OOMKilled Exit Code 137 in kubectl describe, caught the full-buffer commit in git diff, rolled back to the streaming build, and verified pod stability.",
          hi: "बहुत बढ़िया! आपने OOMKilled (Exit Code 137) और मेमोरी बफ़र बग पकड़कर स्ट्रीमिंग बिल्ड पर रोलबैक किया और सभी पॉड्स को स्थिर किया।",
          kn: "ಅದ್ಭುತ ಕೆಲಸ! ನೀವು OOMKilled (Exit Code 137) ಕಾರಣವನ್ನು ಕಂಡುಹಿಡಿದು ಸ್ಟ್ರೀಮಿಂಗ್ ಬಿಲ್ಡ್‌ಗೆ ರೋಲ್‌ಬ್ಯಾಕ್ ಮಾಡಿದ್ದೀರಿ.",
        },
        guidedHint: "Open your scorecard to read the review and copy your lab report.",
        metrics: {
          errorRate: 0.1,
          p99LatencyMs: 260,
          uptimeScore: 99.95,
          revenueAtRiskUsd: 0,
          activeConnections: 1150,
        },
        logs: [
          {
            id: "k-end-ok",
            timestamp: "20:19:00.000",
            service: "incident-commander",
            level: "INFO",
            message:
              "INC-K8S-503 RESOLVED — v1.9.2 streaming active, 3/3 pods Running at 96Mi RAM.",
            plain:
              "The incident is closed: photo uploads work smoothly and pods are stable.",
            highlight: true,
          },
        ],
        availableCommands: [],
        choices: [],
        terminalNode: {
          status: "RESOLVED",
          headline: "CrashLoopBackOff resolved with streaming uploads",
          summary:
            "You diagnosed Exit Code 137 (`OOMKilled`), traced the 25MB RAM buffering commit, rolled back to streaming v1.9.2, and verified pod stability.",
          postmortemKeyTakeaway:
            "Stream large user uploads in chunks instead of loading whole files into RAM, and always check `kubectl describe pod` for `OOMKilled` before scaling.",
        },
      },

      "k8s-terminal-degraded": {
        id: "k8s-terminal-degraded",
        stageIndex: 5,
        title: "Fixed, with avoidable pod instability",
        subtitle: "Scaling crashing pods, raising RAM blindly, or skipping guardrails delayed recovery.",
        timeBudgetSec: 0,
        briefing: {
          en: "Uploads recovered after intervention, though scaling crashing pods or masking the memory bug left avoidable impact. Open your scorecard to review the streaming rollback path.",
          hi: "अपलोड सेवा बहाल हो गई है, लेकिन क्रैश हो रहे पॉड्स बढ़ाने या रैम बढ़ाने से समस्या पूरी तरह नहीं सुलझी थी। स्कोरकार्ड देखें।",
          kn: "ಅಪ್‌ಲೋಡ್ ಸೇವೆ ಮರಳಿದೆ, ಆದರೆ ಕ್ರ್ಯಾಶ್ ಆಗುತ್ತಿದ್ದ ಪಾಡ್‌ಗಳನ್ನು ಹೆಚ್ಚಿಸಿದ್ದರಿಂದ ಹೆಚ್ಚುವರಿ ತೊಂದರೆಯಾಯಿತು.",
        },
        guidedHint: "Open your scorecard to review why rolling back the buffer commit was cleaner.",
        metrics: {
          errorRate: 4.5,
          p99LatencyMs: 780,
          uptimeScore: 91.5,
          revenueAtRiskUsd: 1800,
          activeConnections: 1100,
        },
        logs: [
          {
            id: "k-end-deg",
            timestamp: "20:20:00.000",
            service: "incident-commander",
            level: "WARN",
            message:
              "INC-K8S-503 CONTAINED (DEGRADED) — memory leak masked or guardrail skipped.",
            plain:
              "Fixed, but scaling crashing pods or skipping guardrails reduced reliability.",
            highlight: true,
          },
        ],
        availableCommands: [],
        choices: [],
        terminalNode: {
          status: "DEGRADED",
          headline: "Restored, after avoidable OOM instability",
          summary:
            "Blindly scaling pods or bumping RAM limits masked the full-file buffer regression instead of rolling back to streaming.",
          postmortemKeyTakeaway:
            "When `kubectl describe pod` shows `OOMKilled (Exit 137)`, inspect recent diffs for memory allocations rather than scaling crashing replicas.",
        },
      },
    },
  },

  "dns-522": {
    id: "dns-522",
    code: "INC-DNS-522",
    title: "Push Notification Webhook Storm",
    companyContext: "AlertWave Messaging — OTP & push delivery workers",
    difficulty: "P1 Critical",
    estimatedMinutes: 5,
    totalSteps: 5,
    stack: ["Message Queue", "Worker Pods", "YAML Config", "SMS Partner Gateway"],
    concepts: [
      {
        term: "Message Queue",
        analogy:
          "A waiting line for background tasks (like sending OTPs and push alerts) so workers can process them one by one.",
      },
      {
        term: "Retry Thundering Herd",
        analogy:
          "When thousands of workers fail and immediately try again at the exact same millisecond, hammering the partner gateway harder and harder.",
      },
      {
        term: "Exponential Backoff + Jitter",
        analogy:
          "Waiting longer after each failure (1s, 2s, 4s) plus a tiny random delay (`jitter`) so workers don't all hit the gateway in lockstep.",
      },
    ],
    startNodeId: "dns-stage-1",
    nodes: {
      "dns-stage-1": {
        id: "dns-stage-1",
        stageIndex: 1,
        subSteps: [{"id":"dns-1-queue","label":"Measure queue depth & retry amplification rate","requiredCommandFamily":["queue-cli stats","queue stats"],"unlockedHint":"Check backlog depth, outbound req/s, and partner error codes.","findingSummary":"482k messages queued; 94% of 18,400 req/s outbound traffic is instant retries.","beginnerOptions":[{"id":"w1a","label":"Inspect notification queue stats","summary":"Read queue depth, outbound rate, and delivery success rate.","command":"queue-cli stats"},{"id":"w1b","label":"Check TCP socket summary","summary":"Inspect active outbound connections on the host.","command":"ss -s"}]},{"id":"dns-1-pods","label":"Check notification worker CPU utilization","requiredCommandFamily":["kubectl get","k get","kubectl top","top"],"unlockedHint":"Verify whether worker pods are crashing or spinning at 99% CPU.","findingSummary":"All 3 notify-worker pods are Running at 98–99% CPU in tight retry loops.","beginnerOptions":[{"id":"w1c","label":"Inspect notify-worker pod CPU","summary":"Check pod readiness, restarts, and CPU utilization.","command":"kubectl get pods"},{"id":"w1d","label":"Check host load averages","summary":"View CPU load across running processes.","command":"top"}]},{"id":"dns-1-act","label":"Inspect worker retry config or adjust scale","requiredCommandFamily":["cat","kubectl scale","echo"],"unlockedHint":"Inspect queue retry configuration before scaling busy workers.","findingSummary":"Moved to inspect config/queue.yaml retry settings.","beginnerOptions":[],"isFinalAction":true}],
        runbookSuggestions: ["Measure queue depth, outbound retry ratio, and worker CPU utilization first.","Check whether downstream partner throttling (429) is amplified by our own workers.","Avoid scaling workers while retries are already saturating the partner gateway."],
        title: "Triage Queue Depth & Worker CPU",
        subtitle:
          "11:05 AM · Our external SMS/notification partner slowed down, and now 482,000 OTPs and alerts are backed up.",
        timeBudgetSec: 90,
        concepts: [
          {
            term: "Queue Depth",
            analogy:
              "How many messages are currently sitting in line waiting to be delivered. Normal is under 500; ours is 482,000!",
          },
          {
            term: "Worker CPU",
            analogy:
              "How busy our background sender containers are. At 99% CPU, they are spinning nonstop instead of waiting nicely.",
          },
        ],
        plainBrief: {
          situation:
            "OTPs and push alerts are severely delayed because 482,000 jobs are stuck in the queue and worker CPU is at 99%.",
          stakes:
            "Adding more worker pods right now will blast the slow SMS partner with even more traffic and get our account rate-limited.",
          firstStep:
            "Run `queue-cli stats` and `kubectl get pods` to measure the backlog and see why worker CPU is maxed out.",
        },
        briefing: {
          en: "Step 1: Triage queue depth and worker CPU. Our external SMS gateway slowed down, and now nearly half a million alerts are stuck while worker CPU is at 99 percent. Run queue-cli stats and kubectl get pods to see what the workers are doing.",
          hi: "चरण 1: क्यू डेप्थ और वर्कर CPU की जांच। बाहरी SMS गेटवे धीमा होने से 4.8 लाख अलर्ट फंस गए हैं। `queue-cli stats` और `kubectl get pods` चलाकर स्थिति देखें।",
          kn: "ಹಂತ 1: ಕ್ಯೂ ಡೆಪ್ತ್ ಮತ್ತು ವರ್ಕರ್ CPU ಪರಿಶೀಲನೆ. ಬಾಹ್ಯ SMS ಗೇಟ್‌ವೇ ನಿಧಾನವಾದ ಕಾರಣ 4.8 ಲಕ್ಷ ಸಂದೇಶಗಳು ಬಾಕಿ ಇವೆ. `queue-cli stats` ಮತ್ತು `kubectl get pods` ರನ್ ಮಾಡಿ ನೋಡಿ.",
        },
        guidedHint:
          "Run `queue-cli stats` and `kubectl get pods`—notice retries are firing at 18,400 req/sec with zero pause!",
        metrics: {
          errorRate: 58.0,
          p99LatencyMs: 6400,
          uptimeScore: 42.0,
          revenueAtRiskUsd: 9600,
          activeConnections: 18400,
        },
        logs: [
          {
            id: "w1-1",
            timestamp: "11:05:01.050",
            service: "notify-worker-8c1a",
            level: "ERROR",
            message:
              "webhook_failed status=504 partner=sms-gw latency=4800ms; retrying immediately (attempt 31/50)",
            plain:
              "The SMS partner timed out, and our worker immediately retried for the 31st time with no waiting.",
            highlight: true,
          },
          {
            id: "w1-2",
            timestamp: "11:05:02.410",
            service: "notify-worker-3f9b",
            level: "CRITICAL",
            message:
              "partner_429: Too Many Requests from AlertWave (18,400 req/s) — throttling active",
            plain:
              "The SMS partner is blocking us with 429 errors because our workers are hitting them 18,400 times a second.",
            highlight: true,
          },
        ],
        availableCommands: [
          {
            command: "queue-cli stats",
            aliases: ["queue stats"],
            description: "Inspect how many notifications are waiting and how fast workers are retrying.",
            output: [
              "queue_depth: 482,190 messages (normal < 500)",
              "outbound_rate: 18,400 req/sec (94% are immediate retries!)",
              "delivery_success_rate: 12.4%",
              "partner_sms_gw_status: 504 slow / 429 rate-limiting",
            ],
            unlocksClue: {
              id: "clue-dns-queue",
              label: "94% of Traffic Is Immediate Retries",
              detail:
                "Workers are firing 18,400 req/sec—mostly instant retries—pushing the SMS partner into 429 throttling.",
            },
          },
          {
            command: "kubectl get pods",
            aliases: ["k get pods", "kubectl get po"],
            description: "Check CPU and memory usage of the notification worker pods.",
            output: [
              "NAME                            READY   STATUS    RESTARTS   CPU",
              "notify-worker-8c1a4b-2x1kp      1/1     Running   0          99%",
              "notify-worker-8c1a4b-7m9ql      1/1     Running   0          98%",
              "notify-worker-8c1a4b-9p4rv      1/1     Running   0          99%",
              "NOTE: Workers are running at 99% CPU spinning in tight retry loops.",
            ],
            unlocksClue: {
              id: "clue-dns-cpu",
              label: "Workers Spinning at 99% CPU",
              detail: "All worker pods are healthy (0 restarts) but pegged at 99% CPU retrying.",
            },
          },
        ],
        choices: [
          {
            id: "w1-inspect-config",
            label: "Inspect worker configuration in config/queue.yaml",
            commandEquivalent: "echo 'inspecting retry worker configuration'",
            impactSummary:
              "Read queue consumer retry, delay, and dead-letter settings from config.",
            riskLevel: "low",
            nextNodeId: "dns-stage-2",
            metricDelta: { errorRate: 0 },
            scoreDelta: { diagnostics: 20, mitigation: 18, composure: 18, communication: 18 },
            tags: ["triage-first", "queue-inspected"],
            isOptimal: true,
            outcomeNote:
              "Spotted 94% retry traffic at 18,400 req/sec—moving to inspect `config/queue.yaml`.",
          },
          {
            id: "w1-scale-workers",
            label: "Scale notify-worker deployment to 30 replicas",
            commandEquivalent: "kubectl scale deployment/notify-worker --replicas=30",
            impactSummary:
              "Increase worker pod count from 3 to 30 to process the 482k queued messages.",
            riskLevel: "high",
            nextNodeId: "dns-terminal-degraded",
            metricDelta: { errorRate: 35, uptimeScore: -35, revenueAtRiskUsd: 15000 },
            scoreDelta: { diagnostics: 2, mitigation: 0, composure: 4, communication: 6 },
            tags: ["amplified-thundering-herd"],
            isOptimal: false,
            outcomeNote:
              "Scaling to 30 workers flooded the partner with 100k+ req/sec and triggered a temporary IP block.",
          },
        ],
      },

      "dns-stage-2": {
        id: "dns-stage-2",
        stageIndex: 2,
        subSteps: [{"id":"dns-2-cfg","label":"Read retry settings in config/queue.yaml","requiredCommandFamily":["cat","grep"],"unlockedHint":"Inspect retry delay, backoff strategy, jitter, and DLQ config.","findingSummary":"config/queue.yaml sets retry_delay_ms: 0, backoff: none, max_retries: 50, dlq: false.","beginnerOptions":[{"id":"w2a","label":"Read config/queue.yaml","summary":"Inspect retry delay, backoff, jitter, and DLQ settings.","command":"cat config/queue.yaml"},{"id":"w2b","label":"Re-check queue depth stats","summary":"Verify current outbound retry volume.","command":"queue-cli stats"}]},{"id":"dns-2-act","label":"Prepare to halt the aggressive retry loop","requiredCommandFamily":["curl","queue-cli purge","echo"],"unlockedHint":"Check partner gateway pressure and pause retries without dropping OTPs.","findingSummary":"Confirmed zero-delay config bug and moved to pause retry-fast.","beginnerOptions":[],"isFinalAction":true}],
        runbookSuggestions: ["Inspect the worker queue configuration for retry delay, backoff, and dead-letter settings.","Identify why failed deliveries are immediately re-entering the outbound loop.","Preserve queued customer OTPs rather than purging live queue data."],
        title: "Inspect Retry Worker Config",
        subtitle:
          "11:07 AM · Why are workers retrying 50 times with zero pause between attempts?",
        timeBudgetSec: 90,
        concepts: [
          {
            term: "Retry Loop",
            analogy:
              "When an app automatically tries a failed request again. Great for tiny network hiccups, dangerous if there's no pause!",
          },
          {
            term: "Zero-Delay Config",
            analogy:
              "Setting `retry_delay_ms: 0` tells every worker to try again instantaneously—turning one outage into a self-inflicted DDoS attack.",
          },
          {
            term: "Downstream Gateway",
            analogy:
              "The external SMS/notification service we depend on—if it slows down, we must slow down too instead of hammering it.",
          },
        ],
        plainBrief: {
          situation:
            "Our worker pods are sending 18,400 requests per second to a partner gateway that is already struggling.",
          stakes:
            "We need to inspect `config/queue.yaml` to see the exact retry settings before touching the consumers.",
          firstStep:
            "Run `cat config/queue.yaml` in the terminal.",
        },
        briefing: {
          en: "Step 2: Inspect the retry worker configuration. Run cat config/queue.yaml in the terminal to check the delay, backoff, and dead-letter queue settings.",
          hi: "चरण 2: रीट्राई कॉन्फ़िग की जांच। `cat config/queue.yaml` चलाकर देखें कि रीट्राई डिले और बैकऑफ़ सेटिंग क्या है।",
          kn: "ಹಂತ 2: ರೀಟ್ರೈ ಕಾನ್ಫಿಗ್ ಪರಿಶೀಲನೆ. `cat config/queue.yaml` ರನ್ ಮಾಡಿ ಬ್ಯಾಕ್‌ಆಫ್ ಸೆಟ್ಟಿಂಗ್ ನೋಡಿ.",
        },
        guidedHint:
          "Run `cat config/queue.yaml`—notice `retry_delay_ms: 0`, `backoff: none`, and `max_retries: 50`!",
        metrics: {
          errorRate: 58.0,
          p99LatencyMs: 6400,
          uptimeScore: 42.0,
          revenueAtRiskUsd: 9600,
          activeConnections: 18400,
        },
        logs: [
          {
            id: "w2-1",
            timestamp: "11:07:02.000",
            service: "notify-worker-8c1a",
            level: "WARN",
            message:
              "loaded config/queue.yaml: retry_delay_ms=0 backoff=none max_retries=50 jitter=false",
            plain:
              "The queue config tells workers to retry 50 times with zero delay and no backoff.",
            highlight: true,
          },
        ],
        availableCommands: [
          {
            command: "cat config/queue.yaml",
            aliases: ["cat queue.yaml", "cat config"],
            description: "Read the notification queue and retry configuration file.",
            output: [
              "queue:",
              "  name: notifications_outbound",
              "  retry_delay_ms: 0        # BUG: retries immediately with 0ms wait!",
              "  backoff: none",
              "  jitter: false",
              "  max_retries: 50",
              "  dlq_enabled: false       # BUG: stuck retries block fresh OTPs!",
            ],
            unlocksClue: {
              id: "clue-dns-config",
              label: "Zero-Delay Infinite Retry Config Found",
              detail:
                "`config/queue.yaml` has `retry_delay_ms: 0`, `backoff: none`, `max_retries: 50`, and `dlq_enabled: false`.",
            },
          },
        ],
        choices: [
          {
            id: "w2-move-pause",
            label: "Inspect partner gateway & retry consumer group",
            commandEquivalent: "echo 'preparing to pause aggressive retry consumer'",
            impactSummary:
              "Check downstream SMS gateway status and active consumer group throughput.",
            riskLevel: "low",
            nextNodeId: "dns-stage-3",
            metricDelta: { errorRate: 0 },
            scoreDelta: { diagnostics: 20, mitigation: 18, composure: 18, communication: 18 },
            tags: ["config-bug-found"],
            isOptimal: true,
            outcomeNote:
              "Found `retry_delay_ms: 0` and `backoff: none` in `config/queue.yaml`—moving to stop the storm.",
          },
          {
            id: "w2-purge-all",
            label: "Run queue-cli purge on notifications_outbound",
            commandEquivalent: "queue-cli purge --queue=notifications_outbound --force",
            impactSummary:
              "Clear all 482,000 pending messages from the outbound notification queue.",
            riskLevel: "high",
            nextNodeId: "dns-terminal-degraded",
            metricDelta: { errorRate: 20, uptimeScore: -20, revenueAtRiskUsd: 22000 },
            scoreDelta: { diagnostics: 4, mitigation: -10, composure: 2, communication: 4 },
            tags: ["data-loss", "purged-live-queue"],
            isOptimal: false,
            outcomeNote:
              "Purging the live queue dropped 482k real customer OTPs and notifications.",
          },
        ],
      },

      "dns-stage-3": {
        id: "dns-stage-3",
        stageIndex: 3,
        subSteps: [{"id":"dns-3-gw","label":"Check downstream SMS partner gateway status","requiredCommandFamily":["curl"],"unlockedHint":"Inspect Retry-After and rate-limit headers from the partner.","findingSummary":"Partner returns 429 Too Many Requests with Retry-After: 10s.","beginnerOptions":[{"id":"w3a","label":"Probe SMS partner health headers","summary":"Check HTTP 429 and Retry-After headers from partner gateway.","command":"curl -I https://sms-gw.partner.io/health"},{"id":"w3b","label":"Check worker pod CPU","summary":"Verify worker pods are still pegged at 99% CPU.","command":"kubectl get pods"}]},{"id":"dns-3-act","label":"Pause aggressive retry consumer while preserving OTPs","requiredCommandFamily":["queue-cli consumer pause","echo"],"unlockedHint":"Suspend retry-fast consumption so fresh OTPs stop getting 429-blocked.","findingSummary":"Paused retry-fast; outbound rate dropped 94% and fresh OTPs recovered.","beginnerOptions":[],"isFinalAction":true}],
        runbookSuggestions: ["Confirm downstream gateway rate-limit headers before adjusting consumer groups.","Pause aggressive retry consumption so fresh OTP traffic can recover immediately.","Keep failed backlog messages parked safely until backoff settings are fixed."],
        title: "Pause Aggressive Retry Consumer",
        subtitle:
          "11:09 AM · Before fixing the backoff config, stop the 18,400 req/sec storm hitting the SMS partner.",
        timeBudgetSec: 90,
        concepts: [
          {
            term: "Consumer Pause",
            analogy:
              "Temporarily pausing the workers reading old failed retries so messages stay safely in the queue while the partner recovers.",
          },
          {
            term: "Traffic Amplification",
            analogy:
              "When 1 failed OTP turns into 50 instant retry requests, multiplying normal traffic by 50x.",
          },
          {
            term: "Rate Limit (429)",
            analogy:
              "The partner server saying 'You're sending too fast—slow down!' (`HTTP 429 Too Many Requests`).",
          },
        ],
        plainBrief: {
          situation:
            "Every second we keep retrying at 18,400 req/sec, the SMS partner rejects even our brand-new OTPs.",
          stakes:
            "Pausing the aggressive retry consumer lets the partner recover in seconds without losing a single message.",
          firstStep:
            "Check `curl -I https://sms-gw.partner.io/health` if you want to confirm partner pressure, then pause the aggressive retry consumer.",
        },
        briefing: {
          en: "Step 3: Pause the aggressive retry consumer. Stop the workers from hammering the partner gateway at 18,000 requests per second so messages stay safely queued while we fix the backoff settings.",
          hi: "चरण 3: आक्रामक रीट्राई कंज्यूमर को रोकें। पार्टनर गेटवे पर ट्रैफ़िक दबाव कम करने के लिए रीट्राई कंज्यूमर को पॉज़ करें।",
          kn: "ಹಂತ 3: ಆಕ್ರಮಣಕಾರಿ ರೀಟ್ರೈ ಕನ್ಸ್ಯೂಮರ್ ನಿಲ್ಲಿಸಿ. ಪಾರ್ಟ್ನರ್ ಗೇಟ್‌ವೇ ಮೇಲಿನ ಒತ್ತಡ ಕಡಿಮೆ ಮಾಡಲು ರೀಟ್ರೈ ಕನ್ಸ್ಯೂಮರ್ ಅನ್ನು ಪಾಸ್ ಮಾಡಿ.",
        },
        guidedHint:
          "Pick `queue-cli consumer pause --group=retry-fast` so the SMS gateway can breathe.",
        metrics: {
          errorRate: 58.0,
          p99LatencyMs: 6400,
          uptimeScore: 42.0,
          revenueAtRiskUsd: 9600,
          activeConnections: 18400,
        },
        logs: [
          {
            id: "w3-1",
            timestamp: "11:09:01.200",
            service: "sms-gw-partner",
            level: "ERROR",
            message:
              "HTTP 429 Too Many Requests: AlertWave retry burst exceeding 15,000 req/s cap",
            plain:
              "The SMS partner is blocking us because our retry storm is way over their 15,000 req/s limit.",
            highlight: true,
          },
        ],
        availableCommands: [
          {
            command: "curl -I https://sms-gw.partner.io/health",
            aliases: ["curl partner", "curl sms"],
            description: "Check whether the SMS partner is recovering or still overwhelmed by retries.",
            output: [
              "HTTP/2 429 Too Many Requests | retry-after: 10s",
              "x-rate-limit-remaining: 0",
              "NOTE: Pausing our retry consumer will drop outbound traffic by 94% within 3 seconds.",
            ],
            unlocksClue: {
              id: "clue-dns-429",
              label: "Partner Gateway Requesting Pause (429)",
              detail:
                "Partner returns `429 Retry-After: 10s`—pausing our retry loop immediately lifts the throttle.",
            },
          },
        ],
        choices: [
          {
            id: "w3-pause-consumer",
            label: "Pause retry-fast consumer group",
            commandEquivalent: "queue-cli consumer pause --group=retry-fast",
            impactSummary:
              "Suspend retry-fast queue consumption while keeping primary OTP dispatch active.",
            riskLevel: "low",
            nextNodeId: "dns-stage-4",
            metricDelta: {
              errorRate: -38.0,
              p99LatencyMs: -4200,
              uptimeScore: 38.0,
              revenueAtRiskUsd: -6200,
              activeConnections: -15800,
            },
            scoreDelta: { diagnostics: 18, mitigation: 20, composure: 20, communication: 18 },
            tags: ["shed-retry-storm", "preserved-fresh-otps"],
            isOptimal: true,
            outcomeNote:
              "Paused `retry-fast` consumer—outbound rate dropped from 18.4k to 1.1k req/s and fresh OTPs began succeeding!",
          },
          {
            id: "w3-keep-running",
            label: "Keep retry-fast consumer group active",
            commandEquivalent: "echo 'leaving retry-fast active at 18.4k req/s'",
            impactSummary:
              "Maintain continuous retry-fast processing to keep attempting queued deliveries.",
            riskLevel: "high",
            nextNodeId: "dns-terminal-degraded",
            metricDelta: { errorRate: 18, uptimeScore: -18 },
            scoreDelta: { diagnostics: 4, mitigation: 0, composure: 4, communication: 6 },
            tags: ["prolonged-429-storm"],
            isOptimal: false,
            outcomeNote:
              "Leaving the retry storm running kept the SMS partner throttled and blocked new OTPs.",
          },
        ],
      },

      "dns-stage-4": {
        id: "dns-stage-4",
        stageIndex: 4,
        subSteps: [{"id":"dns-4-dlq","label":"Inspect paused backlog & DLQ readiness","requiredCommandFamily":["queue-cli dlq","dlq inspect","queue-cli stats"],"unlockedHint":"Check how many valid messages are paused and whether DLQ is ready.","findingSummary":"420k messages safely parked; ready for exponential backoff + jitter + DLQ.","beginnerOptions":[{"id":"w4a","label":"Inspect paused backlog & DLQ state","summary":"Check queued message TTL and DLQ readiness.","command":"queue-cli dlq inspect"},{"id":"w4b","label":"Re-read config/queue.yaml","summary":"Review current retry parameters before editing.","command":"cat config/queue.yaml"}]},{"id":"dns-4-patch","label":"Patch config/queue.yaml with backoff, jitter & DLQ","requiredCommandFamily":["queue-cli config set","retry_backoff_ms","exponential"],"unlockedHint":"Complete the explain-back check, patch config/queue.yaml, and apply.","findingSummary":"Enabled exponential backoff + jitter + DLQ; backlog drained with 0% 429s.","beginnerOptions":[],"isFinalAction":true}],
        runbookSuggestions: ["Configure exponential retry backoff with random jitter and cap maximum retry attempts.","Enable dead-letter queue isolation so permanently failing jobs cannot block fresh alerts.","Dry-run the updated queue config to verify 0% partner 429s before applying."],
        explainBack: {
          question: "In 1 sentence, why did our workers trigger HTTP 429 rate-limit blocks from the SMS partner?",
          placeholder: "e.g. Because retry_delay_ms was 0 with no backoff or jitter, so workers fired 18,400 retries/sec at once...",
          expectedConcepts: ["retry", "0ms", "zero", "backoff", "jitter", "storm", "flood", "429", "delay", "thundering"],
          idealExplanation: "With retry_delay_ms set to 0 and no exponential backoff or jitter, workers hammered the slow SMS gateway with 18,400 immediate retries per second, triggering 429 rate-limit blocks.",
        },
        configPatch: {
          validatorId: "dns-queue-yaml",
          title: "Patch config/queue.yaml & Test Under Load",
          filename: "config/queue.yaml",
          language: "yaml",
          instructions:
            "Set retry_backoff_ms >= 500, backoff_strategy: exponential, jitter: true, max_retries <= 10, and dlq_enabled: true.",
          initialContent: `queue: notifications_outbound
retry_backoff_ms: 0
backoff_strategy: none
jitter: false
max_retries: 50
dlq_enabled: false`,
          optimalChoiceId: "w4-enable-backoff-dlq",
          riskyChoiceId: "w4-resume-unthrottled",
        },
        title: "Enable Backoff with Jitter & Drain DLQ",
        subtitle:
          "11:11 AM · Fresh OTPs are flowing again! Now fix `queue.yaml` and safely drain the paused backlog.",
        timeBudgetSec: 90,
        concepts: [
          {
            term: "Exponential Backoff",
            analogy:
              "Waiting 1s, then 2s, then 4s, then 8s after failures—giving a struggling server room to recover.",
          },
          {
            term: "Jitter",
            analogy:
              "Adding a small random offset to each worker's timer so 1,000 workers don't wake up at the exact same second.",
          },
          {
            term: "Dead-Letter Queue (DLQ)",
            analogy:
              "A side parking lot for messages that still fail after 5 retries, so they never clog fresh OTPs.",
          },
        ],
        plainBrief: {
          situation:
            "The retry storm stopped and fresh OTPs are succeeding, while ~420k backlog messages wait safely.",
          stakes:
            "If we resume without exponential backoff + jitter and a Dead-Letter Queue, the storm will start right back up.",
          firstStep:
            "Inspect the backlog with `queue-cli dlq inspect`, then apply exponential backoff + jitter + DLQ and drain smoothly.",
        },
        briefing: {
          en: "Step 4: Enable exponential backoff with jitter and drain the dead-letter queue. Inspect the backlog, then update queue.yaml to enable backoff, jitter, and DLQ routing before resuming delivery.",
          hi: "चरण 4: एक्सपोनेंशियल बैकऑफ़ और जिटर चालू करें। `queue-cli dlq inspect` देखें, फिर बैकऑफ़, जिटर और DLQ सक्षम करके बैकलॉग ड्रेन करें।",
          kn: "ಹಂತ 4: ಎಕ್ಸ್‌ಪೋನೆನ್ಶಿಯಲ್ ಬ್ಯಾಕ್‌ಆಫ್ ಮತ್ತು ಜಿಟರ್ ಆನ್ ಮಾಡಿ. ಬ್ಯಾಕ್‌ಆಫ್, ಜಿಟರ್ ಮತ್ತು DLQ ಸಕ್ರಿಯಗೊಳಿಸಿ ಕ್ಯೂ ಡ್ರೈನ್ ಮಾಡಿ.",
        },
        guidedHint:
          "Run `queue-cli dlq inspect`, then choose the option that enables exponential backoff with jitter + DLQ.",
        metrics: {
          errorRate: 20.0,
          p99LatencyMs: 2200,
          uptimeScore: 80.0,
          revenueAtRiskUsd: 3400,
          activeConnections: 2600,
        },
        logs: [
          {
            id: "w4-1",
            timestamp: "11:11:02.000",
            service: "sms-gw-partner",
            level: "INFO",
            message:
              "fresh_otp_delivery=96.2% latency=240ms; paused_retry_backlog=420,100",
            plain:
              "New OTP deliveries are already back to 96.2% success; 420k paused retries are waiting safely.",
          },
        ],
        availableCommands: [
          {
            command: "queue-cli dlq inspect",
            aliases: ["dlq inspect", "queue-cli inspect"],
            description: "Inspect the paused retry backlog and Dead-Letter Queue capacity.",
            output: [
              "paused_backlog: 420,100 messages (valid TTL remaining)",
              "dlq_status: disabled (ready to enable notifications_dlq)",
              "recommended_policy: backoff=exponential(1s..32s) jitter=full max_retries=5",
            ],
            unlocksClue: {
              id: "clue-dns-dlq",
              label: "420k Backlog Ready for Backoff + DLQ Drain",
              detail:
                "With exponential backoff (1s–32s), jitter, and max 5 retries, the backlog drains safely.",
            },
          },
        ],
        choices: [
          {
            id: "w4-enable-backoff-dlq",
            label: "Configure exponential backoff, jitter & DLQ, then resume",
            commandEquivalent:
              "queue-cli config set --backoff=exp --jitter=true --max-retries=5 --dlq=on && queue-cli consumer resume --rate=800",
            impactSummary:
              "Apply backoff and DLQ settings to queue config and resume throttled delivery.",
            riskLevel: "low",
            nextNodeId: "dns-stage-5",
            metricDelta: {
              errorRate: -19.5,
              p99LatencyMs: -1990,
              uptimeScore: 19.5,
              revenueAtRiskUsd: -3400,
              activeConnections: -1400,
            },
            scoreDelta: { diagnostics: 18, mitigation: 22, composure: 20, communication: 18 },
            tags: ["exponential-backoff", "jitter-enabled", "dlq-drain"],
            isOptimal: true,
            outcomeNote:
              "Exponential backoff + jitter and DLQ enabled—backlog drained smoothly at 800 msg/s with zero 429 errors!",
          },
          {
            id: "w4-resume-unthrottled",
            label: "Resume consumer group with existing config",
            commandEquivalent: "queue-cli consumer resume --unthrottled",
            impactSummary:
              "Unpause retry-fast immediately at full throughput using current settings.",
            riskLevel: "high",
            nextNodeId: "dns-terminal-degraded",
            metricDelta: { errorRate: 35, uptimeScore: -35, revenueAtRiskUsd: 9000 },
            scoreDelta: { diagnostics: 2, mitigation: 0, composure: 4, communication: 4 },
            tags: ["repeated-storm"],
            isOptimal: false,
            outcomeNote:
              "Resuming without fixing `retry_delay_ms: 0` restarted the exact same thundering herd.",
          },
        ],
      },

      "dns-stage-5": {
        id: "dns-stage-5",
        stageIndex: 5,
        subSteps: [{"id":"dns-5-verify","label":"Verify delivery rate & queue drain metrics","requiredCommandFamily":["queue-cli stats","queue stats"],"unlockedHint":"Confirm queue depth returned to normal and delivery rate exceeds 99%.","findingSummary":"Queue depth 180, 99.4% delivery rate, partner latency 190ms (0% 429s).","beginnerOptions":[{"id":"w5a","label":"Verify queue delivery metrics","summary":"Confirm delivery success rate, queue depth, and partner latency.","command":"queue-cli stats --verify"},{"id":"w5b","label":"Probe SMS partner gateway","summary":"Confirm partner returns 200 OK.","command":"curl -I https://sms-gw.partner.io/health"}]},{"id":"dns-5-rca","label":"Enable partner circuit breaker & submit RCA","requiredCommandFamily":["queue-cli policy","statuspage resolve"],"unlockedHint":"Add an automated 429 circuit breaker guardrail and publish the RCA.","findingSummary":"Circuit breaker active and incident closed.","beginnerOptions":[],"isFinalAction":true}],
        runbookSuggestions: ["Verify queue depth is draining cleanly and delivery success rate exceeds 99%.","Enable automated partner circuit breaking so zero-delay retry storms cannot recur.","Submit the post-mortem RCA once partner latency returns to normal."],
        title: "Verify Delivery Rate & Submit RCA",
        subtitle:
          "11:14 AM · Backlog drained cleanly and delivery rate is 99.4%. Verify metrics and add a circuit-breaker guardrail.",
        timeBudgetSec: 90,
        concepts: [
          {
            term: "Delivery Rate",
            analogy:
              "The percentage of OTPs and alerts successfully reaching users' phones—should be above 99%.",
          },
          {
            term: "Circuit Breaker",
            analogy:
              "An automatic safety switch that slows or pauses retries when an external partner returns too many `429` or `504` errors.",
          },
        ],
        plainBrief: {
          situation:
            "The notification queue is draining cleanly and delivery rate is back to 99.4%.",
          stakes:
            "Verify the live queue stats and lock in a circuit breaker + CI lint rule so `retry_delay_ms: 0` can never ship again.",
          firstStep:
            "Run `queue-cli stats --verify` in the terminal, then lock in the circuit breaker and submit the RCA.",
        },
        briefing: {
          en: "Step 5: Verify delivery rate and submit your RCA. Run queue-cli stats --verify to confirm queue depth is normal and delivery rate is above 99 percent, then enable the circuit breaker guardrail and submit the RCA.",
          hi: "चरण 5: डिलीवरी रेट सत्यापन और RCA। `queue-cli stats --verify` चलाकर पुष्टि करें कि डिलीवरी 99% से ऊपर है और RCA सबमिट करें।",
          kn: "ಹಂತ 5: ಡೆಲಿವರಿ ದರ ಪರಿಶೀಲನೆ ಮತ್ತು RCA. `queue-cli stats --verify` ರನ್ ಮಾಡಿ 99% ಯಶಸ್ವಿ ಡೆಲಿವರಿ ಖಚಿತಪಡಿಸಿ RCA ಸಲ್ಲಿಸಿ.",
        },
        guidedHint:
          "Run `queue-cli stats --verify`, then pick the option that adds a circuit-breaker guardrail and submits the RCA.",
        metrics: {
          errorRate: 0.5,
          p99LatencyMs: 210,
          uptimeScore: 99.5,
          revenueAtRiskUsd: 0,
          activeConnections: 1200,
        },
        logs: [
          {
            id: "w5-1",
            timestamp: "11:14:02.000",
            service: "notify-worker-8c1a",
            level: "INFO",
            message:
              "queue_depth=180 delivery_success_rate=99.4% partner_429_rate=0.0% dlq_count=412",
            plain:
              "Queue depth is back to normal (180), 99.4% of alerts are delivering, and only 412 permanently bad numbers went to the DLQ.",
            highlight: true,
          },
        ],
        availableCommands: [
          {
            command: "queue-cli stats --verify",
            aliases: ["queue-cli stats", "queue stats"],
            description: "Confirm queue depth, delivery rate, and partner gateway latency.",
            output: [
              "queue_depth: 180 messages (healthy)",
              "delivery_success_rate: 99.4%",
              "partner_sms_gw_latency_p95: 190ms (0% 429s)",
              "dlq_isolated: 412 invalid phone numbers (isolated safely)",
            ],
            unlocksClue: {
              id: "clue-dns-verified",
              label: "Delivery Rate Verified at 99.4%",
              detail:
                "Queue depth is down to 180 and SMS partner latency is healthy at 190ms.",
            },
          },
        ],
        choices: [
          {
            id: "w5-circuit-rca",
            label: "Enable partner 429 circuit breaker & publish RCA",
            commandEquivalent:
              "queue-cli policy set --circuit-breaker=429:50% && statuspage resolve --rca",
            impactSummary:
              "Configure automatic gateway circuit breaking and close INC-DNS-522 with an RCA.",
            riskLevel: "low",
            nextNodeId: "dns-terminal-resolved",
            metricDelta: { errorRate: -0.4, uptimeScore: 0.45 },
            scoreDelta: { diagnostics: 18, mitigation: 20, composure: 18, communication: 24 },
            tags: ["delivery-verified", "circuit-breaker-added", "blameless-rca"],
            isOptimal: true,
            outcomeNote:
              "Circuit breaker policy enabled and incident closed at 99.4% delivery rate.",
          },
          {
            id: "w5-skip-rca",
            label: "Resolve incident without circuit breaker policy",
            commandEquivalent: "statuspage resolve --skip-guardrail",
            impactSummary:
              "Close INC-DNS-522 immediately without adding automated partner throttling rules.",
            riskLevel: "medium",
            nextNodeId: "dns-terminal-degraded",
            metricDelta: { errorRate: 0 },
            scoreDelta: { diagnostics: 10, mitigation: 10, composure: 12, communication: 8 },
            tags: ["skipped-guardrail"],
            isOptimal: false,
            outcomeNote:
              "Delivery recovered, though skipping the circuit breaker left future retry storms unguarded.",
          },
        ],
      },

      "dns-terminal-resolved": {
        id: "dns-terminal-resolved",
        stageIndex: 5,
        title: "Fixed — notifications are delivering smoothly",
        subtitle: "Queue depth normal (180), 99.4% delivery rate, and backoff + DLQ active.",
        timeBudgetSec: 0,
        briefing: {
          en: "Awesome job! You diagnosed the 94% retry storm, caught retry_delay_ms: 0 in queue.yaml, paused the aggressive consumer, enabled exponential backoff with jitter and a dead-letter queue, and verified 99.4% delivery.",
          hi: "शानदार काम! आपने जीरो-डिले रीट्राई स्टॉर्म पकड़ा, एक्सपोनेंशियल बैकऑफ़ व जिटर लागू किया और 99.4% डिलीवरी बहाल की।",
          kn: "ಅದ್ಭುತ ಕೆಲಸ! ನೀವು ಜೀರೋ-ಡಿಲೇ ರೀಟ್ರೈ ಚಂಡಮಾರುತವನ್ನು ಕಂಡುಹಿಡಿದು ಬ್ಯಾಕ್‌ಆಫ್ ಮತ್ತು DLQ ಮೂಲಕ 99.4% ಡೆಲಿವರಿ ಮರಳಿಸಿದ್ದೀರಿ.",
        },
        guidedHint: "Open your scorecard to read the review and copy your lab report.",
        metrics: {
          errorRate: 0.1,
          p99LatencyMs: 190,
          uptimeScore: 99.95,
          revenueAtRiskUsd: 0,
          activeConnections: 1200,
        },
        logs: [
          {
            id: "w-end-ok",
            timestamp: "11:15:00.000",
            service: "incident-commander",
            level: "INFO",
            message:
              "INC-DNS-522 RESOLVED — Backoff + jitter active, DLQ enabled, 99.4% delivery rate.",
            plain:
              "The incident is closed: OTPs and push alerts are delivering normally with safe retry limits.",
            highlight: true,
          },
        ],
        availableCommands: [],
        choices: [],
        terminalNode: {
          status: "RESOLVED",
          headline: "Retry storm stopped with zero lost OTPs",
          summary:
            "You traced the 18.4k req/sec storm to `retry_delay_ms: 0`, paused the retry consumer, added exponential backoff + jitter + DLQ, and verified delivery.",
          postmortemKeyTakeaway:
            "Never retry external webhooks with zero delay—always use exponential backoff, random jitter, a Dead-Letter Queue, and circuit breakers.",
        },
      },

      "dns-terminal-degraded": {
        id: "dns-terminal-degraded",
        stageIndex: 5,
        title: "Fixed, with avoidable message delays or drops",
        subtitle: "Scaling workers, purging the queue, or skipping backoff prolonged user impact.",
        timeBudgetSec: 0,
        briefing: {
          en: "Notifications recovered after intervention, though scaling workers, purging the queue, or resuming without backoff caused avoidable disruption. Open your scorecard to review each step.",
          hi: "नोटिफ़िकेशन सेवा बहाल हो गई है, लेकिन गलत कदम के कारण कुछ संदेशों में देरी या नुकसान हुआ। स्कोरकार्ड देखें।",
          kn: "ನೋಟಿಫಿಕೇಶನ್ ಸೇವೆ ಮರಳಿದೆ, ಆದರೆ ತಪ್ಪು ಹಂತದಿಂದ ಕೆಲವು ಸಂದೇಶಗಳಿಗೆ ತೊಂದರೆಯಾಯಿತು.",
        },
        guidedHint: "Open your scorecard to see why pausing + backoff with jitter works cleanly.",
        metrics: {
          errorRate: 4.8,
          p99LatencyMs: 920,
          uptimeScore: 90.0,
          revenueAtRiskUsd: 2600,
          activeConnections: 2400,
        },
        logs: [
          {
            id: "w-end-deg",
            timestamp: "11:16:00.000",
            service: "incident-commander",
            level: "WARN",
            message:
              "INC-DNS-522 CONTAINED (DEGRADED) — avoidable 429 throttling or queue drop logged.",
            plain:
              "Fixed, though an earlier step caused extra partner throttling or dropped alerts.",
            highlight: true,
          },
        ],
        availableCommands: [],
        choices: [],
        terminalNode: {
          status: "DEGRADED",
          headline: "Restored, after avoidable retry amplification",
          summary:
            "Scaling retrying workers or resuming without exponential backoff and jitter prolonged the partner gateway overload.",
          postmortemKeyTakeaway:
            "Pause runaway retry consumers before fixing backoff config, and never purge a live OTP queue.",
        },
      },
    },
  },
};

export const SCENARIO_LIST: ScenarioDefinition[] = Object.values(SCENARIOS);

export const GUIDED_SCENARIO_IDS = [
  "pay-409",
  "auth-502",
  "db-504",
  "k8s-503",
  "dns-522",
] as const;

export const CRISIS_SCENARIO_IDS = [
  "pay-409",
  "db-712",
  "net-305",
  "k8s-819",
  "auth-501",
] as const;

export const GUIDED_SCENARIOS: ScenarioDefinition[] = GUIDED_SCENARIO_IDS.map(
  (id) => SCENARIOS[id]
).filter(Boolean);

export const CRISIS_SCENARIOS: ScenarioDefinition[] = CRISIS_SCENARIO_IDS.map(
  (id) => SCENARIOS[id]
).filter(Boolean);

export function getScenariosForMode(mode: SimulationMode): ScenarioDefinition[] {
  return mode === "crisis" ? CRISIS_SCENARIOS : GUIDED_SCENARIOS;
}

export function matchesSubStepCommand(
  rawInput: string,
  subStep: SubStepDef
): boolean {
  const lower = rawInput.trim().toLowerCase();
  if (!lower) return false;
  return subStep.requiredCommandFamily.some((token) => {
    const t = token.trim().toLowerCase();
    return Boolean(t) && (lower === t || lower.startsWith(t) || lower.includes(t));
  });
}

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
    usedMcqAssist: false,
    mcqStepsCount: 0,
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
  choiceId: string,
  options?: { usedMcq?: boolean }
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
    usedMcqAssist: session.usedMcqAssist || Boolean(options?.usedMcq),
    mcqStepsCount: session.mcqStepsCount + (options?.usedMcq ? 1 : 0),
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
  // Independence reward for solving steps in Engineer Mode without MCQ assist
  const independenceDelta = !session.usedMcqAssist
    ? 6
    : -Math.min(10, session.mcqStepsCount * 2);

  const normalize = (raw: number) =>
    Math.min(100, Math.max(18, Math.round((raw + clueBonus * 0.5) * modeMultiplier)));

  const diagnostics = normalize(
    session.scoreAccumulator.diagnostics + Math.max(0, independenceDelta)
  );
  const mitigation = normalize(session.scoreAccumulator.mitigation);
  const composure = normalize(
    session.scoreAccumulator.composure + independenceDelta
  );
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

  const tags = Array.from(
    new Set([
      ...session.decisions.flatMap((d) => d.tags),
      session.usedMcqAssist ? "mcq-assisted" : "engineer-independent",
    ])
  );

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

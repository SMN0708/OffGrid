import type {
  PredictionEngineState,
  TopologyNodeKey,
} from "@/lib/predictionEngine";

export type BlastTone = "positive" | "danger" | "info" | "warn" | "neutral";

export interface BlastImpact {
  label: string;
  tone: BlastTone;
}

export interface NodeTelemetryInfo {
  title: string;
  metric: string;
  subMetric: string;
  loadPct: number;
  fileHint: string;
}

/**
 * Maps a live system log entry's service & message to its corresponding
 * architecture node (Users, Edge, Pods, Cache, or DB).
 */
export function mapLogToTopologyNode(
  service: string,
  message: string
): TopologyNodeKey {
  const text = `${service} ${message}`.toLowerCase();

  if (/(redis|cache|slowlog|idemp:upi|keys scan|memcached)/i.test(text)) {
    return "cache";
  }
  if (/(postgres|pg-|pg_stat|pg_locks|sql|sharelock|seq scan|orders table|database|db_cpu|ledger)/i.test(text)) {
    return "db";
  }
  if (/(envoy|nginx|cdn|edge|jwks|coredns|dns|mtls|tls|x509|ingress|gateway|bom-01|401|429|partner)/i.test(text)) {
    return "edge";
  }
  if (/(pod|worker|checkout-api|cart-checkout|search-worker|photo-uploader|inventory-grpc|oom|crashloop|exit code 137|heap|pool_max|500\/500|container|deploy)/i.test(text)) {
    return "pods";
  }
  return "users";
}

/**
 * Returns the sandbox file inspection command triggered when clicking a node
 * on the interactive Architecture Canvas.
 */
export function getNodeSourceCommand(
  node: TopologyNodeKey,
  scenarioId: string
): { command: string; filePath: string; label: string } {
  switch (node) {
    case "cache":
      return {
        command: "cat -n src/services/idempotency.ts",
        filePath: "src/services/idempotency.ts",
        label: "idempotency.ts",
      };
    case "pods":
      if (scenarioId === "k8s-819") {
        return {
          command: "cat -n src/cache/queryCache.ts",
          filePath: "src/cache/queryCache.ts",
          label: "queryCache.ts",
        };
      }
      return {
        command: "cat -n deployment.yaml",
        filePath: "deployment.yaml",
        label: "deployment.yaml",
      };
    case "edge":
      if (scenarioId === "auth-501" || scenarioId === "auth-502") {
        return {
          command: "cat -n edge/cdn-jwks-policy.json",
          filePath: "edge/cdn-jwks-policy.json",
          label: "cdn-jwks-policy.json",
        };
      }
      if (scenarioId === "net-305") {
        return {
          command: "cat -n deploy/mesh/inventory-mtls.yaml",
          filePath: "deploy/mesh/inventory-mtls.yaml",
          label: "inventory-mtls.yaml",
        };
      }
      return {
        command: "cat -n nginx.conf",
        filePath: "nginx.conf",
        label: "nginx.conf",
      };
    case "db":
      if (scenarioId === "db-712") {
        return {
          command: "cat -n sql/analytics_export.sql",
          filePath: "sql/analytics_export.sql",
          label: "analytics_export.sql",
        };
      }
      return {
        command: "cat -n config/redis.conf",
        filePath: "config/redis.conf",
        label: "redis.conf",
      };
    case "users":
    default:
      return {
        command: "cat deploy-hotfix.diff",
        filePath: "deploy-hotfix.diff",
        label: "deploy-hotfix.diff",
      };
  }
}

/**
 * Computes real-time telemetry metrics and mini load/pool bar fill (0-100%)
 * for each of the 5 live service cards.
 */
export function getNodeTelemetryCard(
  node: TopologyNodeKey,
  state: PredictionEngineState
): NodeTelemetryInfo {
  const status = state.nodeHealth[node];
  const healthy = state.errorRate < 3 && state.p95Latency < 450;
  const sc = state.scenarioId;

  if (node === "users") {
    const loadPct = Math.min(100, Math.max(12, Math.round(state.errorRate * 1.8 + 14)));
    return {
      title: "Users",
      metric: `${state.p95Latency}ms`,
      subMetric: `${state.errorRate.toFixed(1)}% err`,
      loadPct: healthy ? 18 : loadPct,
      fileHint: "deploy-hotfix.diff",
    };
  }

  if (node === "edge") {
    if (status === "critical") {
      if (sc === "auth-501" || sc === "auth-502") {
        return {
          title: "Edge",
          metric: "401 JWKS",
          subMetric: "Stale v1 TTL",
          loadPct: 94,
          fileHint: "cdn-jwks-policy.json",
        };
      }
      if (sc === "net-305") {
        return {
          title: "Edge",
          metric: "503 mTLS",
          subMetric: "Cert + DNS",
          loadPct: 97,
          fileHint: "inventory-mtls.yaml",
        };
      }
      if (sc === "dns-522") {
        return {
          title: "Edge",
          metric: "429 Storm",
          subMetric: "18.4k ret/s",
          loadPct: 98,
          fileHint: "nginx.conf",
        };
      }
    }
    return {
      title: "Edge",
      metric: healthy ? "200 OK" : "503 Queue",
      subMetric: healthy ? "22% load" : `${Math.min(99, Math.round(45 + state.errorRate))}% queue`,
      loadPct: healthy ? 22 : Math.min(96, Math.round(52 + state.errorRate)),
      fileHint: "nginx.conf",
    };
  }

  if (node === "pods") {
    if (sc === "k8s-819" && !healthy) {
      return {
        title: "Pods",
        metric: "2.0/2Gi",
        subMetric: "OOMKill 137",
        loadPct: 99,
        fileHint: "queryCache.ts",
      };
    }
    if (sc === "k8s-503" && !healthy) {
      return {
        title: "Pods",
        metric: "511/512Mi",
        subMetric: "CrashLoop",
        loadPct: 99,
        fileHint: "deployment.yaml",
      };
    }
    if (sc === "pay-409" && !healthy) {
      return {
        title: "Pods",
        metric: "500/500",
        subMetric: "pool lanes",
        loadPct: 98,
        fileHint: "deployment.yaml",
      };
    }
    if (sc === "net-305" && !healthy) {
      return {
        title: "Pods",
        metric: "11% CPU",
        subMetric: "idle (6/6)",
        loadPct: 11,
        fileHint: "deployment.yaml",
      };
    }
    const lanes = healthy
      ? Math.min(180, Math.max(48, Math.round(state.activeConnections / 10)))
      : Math.min(500, Math.max(380, Math.round(state.activeConnections / 4)));
    return {
      title: "Pods",
      metric: healthy ? `${lanes}/500` : `${lanes}/500`,
      subMetric: healthy ? "6/6 healthy" : "pool wait",
      loadPct: healthy ? Math.round((lanes / 500) * 100) : Math.min(96, Math.round((lanes / 500) * 100)),
      fileHint: "deployment.yaml",
    };
  }

  if (node === "cache") {
    if (status === "critical" || (sc === "pay-409" && !healthy)) {
      return {
        title: "Cache",
        metric: "99% CPU",
        subMetric: "KEYS lock",
        loadPct: 99,
        fileHint: "idempotency.ts",
      };
    }
    return {
      title: "Cache",
      metric: healthy ? "18% CPU" : "24% CPU",
      subMetric: "O(1) OK",
      loadPct: healthy ? 18 : 24,
      fileHint: "idempotency.ts",
    };
  }

  // DB
  if (status === "critical" || ((sc === "db-712" || sc === "db-504") && !healthy)) {
    return {
      title: "DB",
      metric: sc === "db-712" ? "1.2k Lock" : "99% CPU",
      subMetric: sc === "db-712" ? "ShareLock" : "Seq Scan",
      loadPct: 99,
      fileHint: sc === "db-712" ? "analytics_export.sql" : "redis.conf",
    };
  }
  return {
    title: "DB",
    metric: "14% idle",
    subMetric: "0 locks",
    loadPct: 14,
    fileHint: "redis.conf",
  };
}

/**
 * Real-time command blast-radius predictor.
 * Parses the user's live terminal input (as they type!) and returns floating
 * impact badges for every architecture node that will be affected.
 */
export function predictCommandBlastRadius(
  rawInput: string,
  scenarioId: string,
  bottleneckNode: TopologyNodeKey
): Partial<Record<TopologyNodeKey, BlastImpact>> {
  const cmd = rawInput.trim().toLowerCase();
  if (cmd.length < 3) return {};

  // 1. Scaling pods (e.g. `kubectl scale ...`)
  if (/kubectl\s+scale\b/.test(cmd)) {
    if (scenarioId === "pay-409") {
      return {
        pods: { label: "+Replicas", tone: "info" },
        cache: { label: "5x KEYS Flood!", tone: "danger" },
        users: { label: "Latency Spikes", tone: "warn" },
      };
    }
    if (scenarioId === "db-712" || scenarioId === "db-504") {
      return {
        pods: { label: "+Replicas", tone: "info" },
        db: { label: "3x Lock Queue!", tone: "danger" },
      };
    }
    if (scenarioId === "k8s-819" || scenarioId === "k8s-503") {
      return {
        pods: { label: "Still OOMs!", tone: "warn" },
      };
    }
    return {
      pods: { label: "+Replicas", tone: "info" },
      [bottleneckNode]: { label: "Amplifies Load!", tone: "danger" },
    };
  }

  // 2. Patching idempotency.ts, running npm test / verify-fix, rollout undo, or sed on idempotency
  if (
    /sed\s+.*idempotency|verify-fix|npm\s+test|rollout\s+undo|redis_lookup_mode.*exists|v2\.18\.3|v4\.6\.9|v1\.9\.2/.test(
      cmd
    )
  ) {
    if (scenarioId === "k8s-819" || scenarioId === "k8s-503") {
      return {
        pods: { label: "Fixes Heap Leak", tone: "positive" },
        edge: { label: "503s Clear", tone: "positive" },
        users: { label: "p95 Drops", tone: "positive" },
      };
    }
    return {
      cache: { label: "Clears Bottleneck", tone: "positive" },
      pods: { label: "Drains Pool", tone: "positive" },
      users: { label: "p95 Drops", tone: "positive" },
    };
  }

  // 3. Destructive / cascading commands
  if (/flushall|flushdb/.test(cmd)) {
    return {
      cache: { label: "Wipes All Keys!", tone: "danger" },
      db: { label: "Stampede!", tone: "danger" },
      users: { label: "503 Spike!", tone: "danger" },
    };
  }
  if (/delete\s+pod|rollout\s+restart|kill\s+-9/.test(cmd)) {
    return {
      pods: { label: "Cold-Start Drop!", tone: "danger" },
      [bottleneckNode]: { label: "Reconnect Flood!", tone: "danger" },
      users: { label: "Error Surge!", tone: "danger" },
    };
  }
  if (/upi_idempotency=off/.test(cmd)) {
    return {
      pods: { label: "No Dup Guard!", tone: "danger" },
      users: { label: "Double Charges!", tone: "danger" },
    };
  }
  if (/vacuum\s+full|rds-ctl\s+(reboot|failover)|drop\s+table/.test(cmd)) {
    return {
      db: { label: "Full Table Lock!", tone: "danger" },
      users: { label: "Checkout Halt!", tone: "danger" },
    };
  }
  if (/mtls[=:\s]+permissive/.test(cmd)) {
    return {
      edge: { label: "Breaks Zero-Trust!", tone: "danger" },
    };
  }

  // 4. Targeted remediations
  if (/acl\s+setuser/.test(cmd)) {
    return {
      cache: { label: "Blocks KEYS", tone: "positive" },
      users: { label: "SLA Locked", tone: "positive" },
    };
  }
  if (/pg_terminate_backend|statement_timeout|create\s+index\s+concurrently/.test(cmd)) {
    return {
      db: { label: "Releases Lock", tone: "positive" },
      pods: { label: "Unblocks Writes", tone: "positive" },
      users: { label: "p95 Drops", tone: "positive" },
    };
  }
  if (/cdnctl\s+purge|max-age=60|kms-policy/.test(cmd)) {
    return {
      edge: { label: "Syncs JWKS v2", tone: "positive" },
      users: { label: "401s Drop to 0%", tone: "positive" },
    };
  }
  if (/cert-reload|coredns\s+flush|cert_hot_reload/.test(cmd)) {
    return {
      edge: { label: "Restores mTLS+DNS", tone: "positive" },
      pods: { label: "Traffic Flows", tone: "positive" },
      users: { label: "503s Cleared", tone: "positive" },
    };
  }
  if (/envoyctl|backoff=exp|retry-budget/.test(cmd)) {
    return {
      edge: { label: "Damps Retries", tone: "positive" },
      pods: { label: "Queue Drains", tone: "positive" },
    };
  }

  // 5. Read-only inspection probes (highlight inspected tier softly in blue)
  if (/^redis-cli\b|idempotency\.ts|redis\.conf/.test(cmd)) {
    return { cache: { label: "Inspecting", tone: "info" } };
  }
  if (/^(psql|pg_stat_activity|pg_locks)|analytics_export/.test(cmd)) {
    return { db: { label: "Inspecting", tone: "info" } };
  }
  if (/^(curl|dig|nslookup|openssl|cdnctl|coredns|istioctl)|nginx\.conf|jwks|mtls/.test(cmd)) {
    return { edge: { label: "Inspecting", tone: "info" } };
  }
  if (/^(kubectl|k)\s+(get|describe|top|logs|events|rollout\s+history)|deployment\.yaml|querycache/.test(cmd)) {
    return { pods: { label: "Inspecting", tone: "info" } };
  }
  if (/^(git\s+diff|diff\s+-u|cat\s+deploy-hotfix)/.test(cmd)) {
    return { [bottleneckNode]: { label: "Diffing Bug", tone: "info" } };
  }

  // 6. Local workspace / OS shell utilities (zero production traffic blast radius)
  if (/^(mkdir|cd|ls|pwd|ipconfig|ifconfig|ip\b|touch|echo|cp|mv|rm|nl|clear|help|node|cat|head|tail|grep)\b/.test(cmd)) {
    return {
      pods: { label: "Local Shell Only", tone: "neutral" },
    };
  }

  return {};
}

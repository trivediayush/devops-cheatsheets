# eBPF Zero-Code Observability, Continuous Profiling & Tetragon Cheatsheet

In 2026–2027, elite SRE and Security teams stopped waiting months for application teams to add manual tracing SDKs or profiling agents. By running **eBPF programs inside the Linux kernel**, **OpenTelemetry eBPF Instrumentation / Grafana Beyla** auto-traces HTTP/gRPC/SQL/Kafka with zero code changes, **Pyroscope / Parca** captures sub-1% overhead continuous CPU/memory flamegraphs across every pod, and **Cilium Tetragon** blocks kernel-level container escapes in real time (`SIGKILL` before the syscall completes).

---

## 1. Unified Kernel-Level eBPF Stack

```text
Application Pods (Go / Rust / Java / Python / Node / C++ — ZERO SDK changes required!)
═══════════════════════════════ Linux Kernel Space ═══════════════════════════════
  ├─ Grafana Beyla / OTel eBPF (OBI)  ──► RED Metrics + Distributed Traces (W3C traceparent)
  ├─ Pyroscope / Parca eBPF Profiler  ──► Continuous CPU & GPU Flamegraphs (linked to TraceID!)
  └─ Cilium Tetragon                  ──► Real-Time Syscall Enforcement (execve, open, connect -> SIGKILL)
══════════════════════════════════════════════════════════════════════════════════
      │                       │                            │
      ▼                       ▼                            ▼
  OTLP Collector         Grafana Pyroscope            SIEM / Alertmanager
```

---

## 2. Zero-Code Auto-Instrumentation: Grafana Beyla / OTel eBPF (OBI)

**Beyla** (donated to OpenTelemetry as **OTel eBPF Instrumentation**) hooks Linux `uprobes`/`kprobes`/`sock_ops` to generate OpenTelemetry RED metrics and distributed spans for Go, Rust, Python, Java, Node.js, and .NET without touching Dockerfiles.

```yaml
# DaemonSet ConfigMap for Beyla / OTel eBPF Instrumentation
apiVersion: v1
kind: ConfigMap
metadata:
  name: beyla-config
  namespace: observability
data:
  beyla-config.yml: |
    discovery:
      services:
        - k8s_namespace: "prod-.*"
          k8s_pod_labels:
            observability: "ebpf"
    otel_traces_export:
      endpoint: http://otel-collector.observability.svc:4318
    otel_metrics_export:
      endpoint: http://otel-collector.observability.svc:4318
      features: ["application", "network"]
    ebpf:
      context_propagation: all      # Injects/extracts W3C traceparent at TCP/HTTP layer!
    attributes:
      kubernetes:
        enable: true
        informers_sync_timeout: 30s
```

---

## 3. Continuous Profiling: Grafana Pyroscope / Parca (eBPF)

Continuous profiling answers *"which exact line of code burned 40% of our cluster CPU during yesterday's 2 PM spike?"* at **<1% CPU overhead** across the entire fleet.

```hcl
// Grafana Alloy (formerly Agent) eBPF Continuous Profiler config for Kubernetes
discovery.kubernetes "pods" {
  role = "pod"
}

discovery.relabel "profile_pods" {
  targets = discovery.kubernetes.pods.targets
  rule {
    source_labels = ["__meta_kubernetes_namespace"]
    regex         = "(prod|payments|ai-inference)"
    action        = "keep"
  }
  rule {
    source_labels = ["__meta_kubernetes_pod_label_app"]
    target_label  = "service_name"
  }
}

pyroscope.ebpf "k8s_ebpf" {
  targets            = discovery.relabel.profile_pods.output
  collect_interval   = "15s"
  sample_rate        = 19          # Prime frequency (19 Hz) avoids lockstep sampling bias
  demangle           = "simplified"
  python_enabled     = true        # Unwinds CPython frames automatically!
  forward_to         = [pyroscope.write.endpoint.receiver]
}

pyroscope.write "endpoint" {
  endpoint {
    url = "http://pyroscope.observability.svc:4040"
  }
}
```

### Span-to-Profile Linking (The 2026 SRE Superpower)

When you attach `pyroscope.span_id` to traces, clicking a slow `1.4s` span in Grafana Tempo / Jaeger opens the **exact CPU flamegraph for that individual request** — turning 4-hour performance investigations into 90-second fixes.

---

## 4. Cilium Tetragon: Synchronous Kernel Runtime Security (`TracingPolicy`)

Unlike async log-based IDS tools (which alert 3 seconds *after* an attacker already dumped `/etc/shadow` or opened a reverse shell), **Tetragon** evaluates eBPF filters **synchronously inside the kernel** and terminates violating processes immediately via `Sigkill`.

### Block Unexpected Shell Spawns & Sensitive File Reads in Production Pods

```yaml
apiVersion: cilium.io/v1alpha1
kind: TracingPolicyNamespaced
metadata:
  name: block-prod-shell-and-secrets-read
  namespace: payments
spec:
  kprobes:
    # 1. Immediately SIGKILL any process trying to open /etc/shadow or K8s SA token unexpectedly
    - call: "security_file_open"
      syscall: false
      args:
        - index: 0
          type: "file"
      selectors:
        - matchArgs:
            - index: 0
              operator: "Prefix"
              values:
                - "/etc/shadow"
                - "/var/run/secrets/kubernetes.io/serviceaccount"
          matchBinaries:
            - operator: "NotIn"
              values:
                - "/app/payments-server"     # Only allow the signed app binary!
          matchActions:
            - action: Sigkill                # Terminated BEFORE bytes are read!

    # 2. Alert & kill interactive shells or curl/wget dropped into distroless/minimal prod containers
    - call: "sys_execve"
      syscall: true
      args:
        - index: 0
          type: "string"
      selectors:
        - matchArgs:
            - index: 0
              operator: "Postfix"
              values: ["/sh", "/bash", "/nc", "/nmap", "/curl"]
          matchActions:
            - action: Sigkill
```

### Essential `tetra` CLI Forensics Commands

```bash
# Stream live kernel process execution & enforcement events across namespace
kubectl exec -n kube-system ds/tetragon -c tetragon -- \
  tetra getevents --namespace payments --output compact

# Filter strictly for SIGKILL enforcements or privilege escalations
kubectl exec -n kube-system ds/tetragon -c tetragon -- \
  tetra getevents --output json | jq 'select(.process_kprobe.action == "KPROBE_ACTION_SIGKILL")'

# Inspect loaded eBPF programs & kernel verifier memory usage on a node
bpftool prog list
bpftool map list
```

---

## 5. Production Gotchas

1. **Always roll out Tetragon policies in `Post` (Audit) mode first**: Deploying `action: Sigkill` without 7 days of audit logging will inevitably kill a legitimate initContainer, liveness probe script, or sidecar. Verify zero false positives in `tetra getevents`, then switch to `Sigkill`.
2. **Frame pointers & DWARF symbols for Profiling**: Rust/C++ binaries compiled with `-fomit-frame-pointer` produce broken `[unknown]` stack traces unless your profiler uses eBPF DWARF unwinding (supported in Parca/Pyroscope 2025+) or you compile with `-fno-omit-frame-pointer` (Go 1.7+ includes frame pointers by default).
3. **Kernel BTF requirement**: Modern CO-RE eBPF tools require Linux kernel **>= 5.8** with `CONFIG_DEBUG_INFO_BTF=y` (`/sys/kernel/btf/vmlinux` must exist). Check with `ls -la /sys/kernel/btf/vmlinux`.


## **6. Hidden, Rare & Tetragon / eBPF CLI Commands**

```bash
# live stream concise kernel exec, file & network events
tetra getevents -o compact
# filter JSON events triggered by custom TracingPolicies
tetra getevents -o json --process kprobe
# list active synchronous kernel security TracingPolicies
tetra tracingpolicy list
tetra status  # confirm eBPF probe attach state & kernel BTF compatibility
# verify CO-RE BTF support (required for zero-header portable eBPF!)
ls -l /sys/kernel/btf/vmlinux
```

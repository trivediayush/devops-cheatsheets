export const TRACKS = [
  { id: 'all', label: 'All Topics', accent: 'spectrum' },
  { id: 'core', label: 'Core & CI/CD', accent: 'coral' },
  { id: 'cloud-k8s', label: 'Cloud & K8s', accent: 'azure' },
  { id: 'ops-sec', label: 'Ops & Security', accent: 'emerald' },
  { id: 'ai-career', label: 'AI & Career', accent: 'amber' },
]

export const CATEGORY_CATALOG = [
  { title: 'Fundamentals', track: 'core', keywords: 'linux vim nano shell bash networking distro kernel stack systemd systemctl journalctl systemd-run systemd-cgtop openssl tls pki mtls csr x509 san pkcs12 s_client drop_caches sudoedit tee oom_score_adj smaps_rollup sysrq rp_filter somaxconn tcp_tw_reuse dev/tcp nsenter unshare fuser lsof lsattr chattr fallocate truncate taskset numactl ionice chrt prlimit flock setpriv strace ltrace perf bpftrace bpftool ausearch slabtop psi conntrack ethtool tc socat mtr systemd-analyze run-parts' },
  { title: 'Programming', track: 'core', keywords: 'bash python fastapi uvicorn pydantic starlette openapi sse websocket boto3 botocore aws s3 ec2 iam sts ecs eks lambda dynamodb sqs sns ssm secretsmanager cloudwatch rds route53 kms jmespath paginator waiter stubber psutil paramiko fabric httpx requests typer click rich ruamel jinja2 docker tenacity prometheus_client structlog cryptography dnspython watchdog pydantic-settings go golang yaml yml yq yamllint scripting automation cli mapfile compgen comm paste flock disown histcontrol ignorespace uv cprofile faulthandler govulncheck pprof gctrace fuzz explode' },
  { title: 'Version Control & GitOps', track: 'core', keywords: 'git version control rebase merge cherry-pick bisect worktree reflog switch restore stash commit signing range-diff rerere fsck bundle skip-worktree filter-repo gh sops age argocd flux github gitlab bitbucket gerrit gitops' },
  { title: 'CI/CD Automation', track: 'core', keywords: 'jenkins github actions gitlab ci circleci harness jfrog dagger devbox nix flakes attic nix2container hermetic buildkit pipelines canary blue green actionlint zizmor pinact act glab crane skopeo why-depends' },
  { title: 'Containers & Images', track: 'cloud-k8s', keywords: 'docker podman cri-o harbor distroless oci containerd dockerfile compose spinkube wasmcloud wasi webassembly wasm dive netshoot ctr runc crictl conmon buildah unshare quadlet cgroup' },
  { title: 'Kubernetes', track: 'cloud-k8s', keywords: 'k8s kubectl helm kustomize k3s openshift gateway api karpenter keda autoscaling kyverno opa gatekeeper cel falco pods deployments talos linux immutable cloudnativepg cnpg postgres etcdctl kubeadm finalizers whoami pdb kubeconform' },
  { title: 'Platform Engineering', track: 'cloud-k8s', keywords: 'idp internal developer platform golden paths score backstage scaffolder crossplane xrd argocd argo rollouts flux eso external secrets cert-manager cmctl dora devex kro rgd kratix promises vcluster ephemeral techdocs' },
  { title: 'Infrastructure as Code', track: 'cloud-k8s', keywords: 'iac terraform opentofu tofu terragrunt pulumi terramate spacelift digger packer ami golden image hcl2 amazon-ebs drift ephemeral state encryption replace-provider force-unlock ansible chef puppet ansible-vault ansible-inventory provisioning configuration' },
  { title: 'Cloud', track: 'cloud-k8s', keywords: 'aws azure gcp vpc subnet ipv4 ipcalc sipcalc prips eks auto mode gke autopilot aks automatic vpc lattice pod identity iam ec2 s3 ssm cloudtrail route53 graph iap cloud' },
  { title: 'Networking & Service Mesh', track: 'cloud-k8s', keywords: 'cilium ebpf hubble tetragon istio istioctl linkerd envoy ai gateway kgateway consul mesh proxy dns mtls bpf ct lb nat ztunnel config_dump' },
  { title: 'Web Servers & Hosting', track: 'core', keywords: 'nginx http errors 502 504 reverse proxy hosting vps ssl tls goaccess certbot caddy logrotate openssl curl resolve' },
  { title: 'Databases', track: 'cloud-k8s', keywords: 'db database databases sql nosql messaging queue streaming kafka kraft kcat rabbitmq amqp quorum dlq nats jetstream postgres postgresql psql pgbouncer pgvector pg_waldump pg_dump pg_restore pg_stat_activity redis valkey cache bigkeys memkeys hotkeys slowlog mysql mariadb innodb pt-query-digest pt-online-schema-change mysqlbinlog mongodb mongosh mongostat mongotop supabase rls postgrest firebase firestore rtdb dynamodb partiql rds aurora cloud sql spanner neon planetscale cockroachdb cosmosdb' },
  { title: 'Monitoring Tools', track: 'ops-sec', keywords: 'prometheus promtool amtool tsdb grafana elk elasticsearch logstash kibana beats datadog datadog-agent cloudwatch pagerduty nagios alerts cardinality' },
  { title: 'Observability', track: 'ops-sec', keywords: 'opentelemetry otel otelcol telemetrygen zpages tracing metrics logs melt red use lgtm loki logcli logql tempo traceql mimir mimirtool thanos alloy pyroscope parca beyla tetragon tetra ebpf profiling clickhouse victoriametrics vmalert-tool vmctl victorialogs logsql hyperdx signoz' },
  { title: 'SRE & Reliability', track: 'ops-sec', keywords: 'sre sli slo sla openslo error budget burn rate sloth mwmb incident management postmortem blameless aiops holmesgpt keep robusta chaos mesh stress-ng netem fis resilience disaster recovery dr velero restic rclone etcd pitr backup capacity planning load testing k6 vegeta hey fio iperf3' },
  { title: 'Security', track: 'ops-sec', keywords: 'iam identity zero trust spiffe spire svid openbao bao oidc eks pod identity ssm tailscale trivy snyk sonarqube aquasec vault raft lease ssh-keygen keytool step secrets compliance' },
  { title: 'DevSecOps', track: 'ops-sec', keywords: 'sast dast sca owasp zap iac security syft grype sigstore cosign rekor-cli slsa sbom openvex vexctl vex guac gitleaks trufflehog checkov conftest opa kyverno kube-linter chainguard wolfi ml-bom ai-bom modelscan' },
  { title: 'Edge Scenarios', track: 'ops-sec', keywords: 'air-gapped offline incident troubleshooting production outages war room diagrams 502 prestop conntrack ndots retry storm nat gateway multi-attach pdb cfs throttling xid s3 lockout skopeo crane nft iptables imdsv2 drop_caches oom d-state' },
  { title: 'AI, GenAI & FinOps', track: 'ai-career', keywords: 'ai ml llm rag agents mcp a2a agentgateway firecracker kata gvisor sandbox aiops mlops finops opencost focus 1.1 cost cloud optimization gpu nvidia nvidia-smi nvlink mig dcgmi dra kueue resourceslice gang scheduling kuberay skypilot llm-d inferencepool nixl vllm sglang radixattention xgrammar langfuse phoenix promptfoo deepeval dcgm ttft inference' },
  { title: 'ALM', track: 'ai-career', keywords: 'jira jql tuleap tuleap-cfg forgeupgrade agile sprint board ticketing lifecycle' },
  { title: 'Interview Prep', track: 'ai-career', keywords: 'interview questions fresher junior mid senior staff system design sre platform rapid fire revision career one-liners incident' },
]

export function normalizeQuery(query) {
  return String(query || '').trim().toLowerCase()
}

export function filterCategories(items, { track = 'all', query = '' } = {}) {
  const q = normalizeQuery(query)
  const terms = q ? q.split(/\s+/).filter(Boolean) : []

  return items.map((item, index) => {
    const meta = CATEGORY_CATALOG.find((entry) => entry.title === item.title)
    const itemTrack = meta?.track || 'core'
    const trackMatches = track === 'all' || itemTrack === track
    if (!trackMatches) return { index, visible: false, track: itemTrack }

    if (!terms.length) return { index, visible: true, track: itemTrack }

    const haystack = `${item.title || ''} ${item.details || ''} ${meta?.keywords || ''}`.toLowerCase()
    const queryMatches = terms.every((term) => haystack.includes(term))
    return { index, visible: queryMatches, track: itemTrack }
  })
}

export function countVisible(results) {
  return results.reduce((acc, item) => acc + (item.visible ? 1 : 0), 0)
}

# DevOps Cheatsheets

![DevOps Cheatsheets](./public/brand-preview.png)

[Live Website](https://devops.atrivedi.online/) · [llms.txt](https://devops.atrivedi.online/llms.txt) · [Visual Interactive Course ↗](https://built-to-orchestrate.vercel.app/) · [Contributing](./CONTRIBUTING.md)

**162 practical, production-tested cheatsheets** across **21 domains** — built for students through Senior/Staff DevOps, Platform, SRE, Cloud, Security, and AI-Infra engineers. Fast, searchable (`Ctrl+K` / `⌘K`), crawler-friendly, and free under the repo license.

---

## Interactive Calculators (Zero Backend, Runs in Your Browser)

| Tool | Location | What It Does |
| --- | --- | --- |
| **IPv4 Subnet Calculator** | [`Cloud/VPC-Subnets-and-IPv4.md`](./Cloud/VPC-Subnets-and-IPv4.md) | CIDR math, broadcast, wildcard mask, usable hosts & AWS reserved IPs |
| **Cron Expression Builder** | [`Fundamentals/Cron.md`](./Fundamentals/Cron.md) | 5-field editor, presets, plain-English translation & next 5 UTC runs |
| **K8s QoS & Requests Checker** | [`Kubernetes/Kubernetes-Production-Ops.md`](./Kubernetes/Kubernetes-Production-Ops.md) | `Guaranteed`/`Burstable`/`BestEffort` class, OOM eviction & CFS throttling checks, copy-ready YAML |
| **SLO Burn-Rate Calculator** | [`SRE/SLIs-SLOs-and-Error-Budgets.md`](./SRE/SLIs-SLOs-and-Error-Budgets.md) | Allowed downtime budget, MWMBR alert thresholds (`14.4x / 1h`, `6x / 6h`), Prometheus & Sloth YAML |

## War-Room Outage Diagrams

Custom SVG diagrams in `public/diagrams/`:

- **CoreDNS `ndots:5` Conntrack Exhaustion Cascade** — [`Edge-Scenarios/Production-Outage-Scenarios.md`](./Edge-Scenarios/Production-Outage-Scenarios.md)
- **Microservice Retry Amplification Storm** — [`Edge-Scenarios/Production-Outage-Scenarios.md`](./Edge-Scenarios/Production-Outage-Scenarios.md)
- **First-10-Minutes Production Outage Triage Tree** — [`Edge-Scenarios/Production-Outage-Scenarios.md`](./Edge-Scenarios/Production-Outage-Scenarios.md)
- **Kubernetes Rolling Update 502 Graceful Shutdown Race** — [`Edge-Scenarios/Kubernetes-Edge-Cases.md`](./Edge-Scenarios/Kubernetes-Edge-Cases.md)

---

## All 21 Domains (162 Cheatsheets)

| Group | Domain | Start Here | Sheets | Highlights |
| --- | --- | --- | ---: | --- |
| Core & Cloud | **Fundamentals** | [`Fundamentals/Linux-Daily-Commands.md`](./Fundamentals/Linux-Daily-Commands.md) | 10 | Linux daily & internals, `drop_caches`, `systemd`, OpenSSL/PKI, Cron builder, Vim, Nano |
| Core & Cloud | **Programming** | [`Programming/Bash.md`](./Programming/Bash.md) | 7 | Bash, Python, FastAPI, Boto3 (AWS SDK), `psutil`/DevOps libs, Go, YAML |
| Core & Cloud | **Version Control & GitOps** | [`Version-Control/Git.md`](./Version-Control/Git.md) | 6 | Git, GitHub, GitLab, Bitbucket, Gerrit, GitOps |
| Core & Cloud | **CI/CD Automation** | [`CI-CD/GitHub-Actions.md`](./CI-CD/GitHub-Actions.md) | 10 | GitHub Actions, GitLab CI, Jenkins, Dagger, Nix Flakes, Harness, JFrog |
| Core & Cloud | **Infrastructure as Code** | [`Infrastructure-Management/Terraform.md`](./Infrastructure-Management/Terraform.md) | 7 | Terraform, OpenTofu/Pulumi, Terramate/Spacelift, Packer, Ansible, Chef, Puppet |
| Core & Cloud | **Cloud Services** | [`Cloud/AWS.md`](./Cloud/AWS.md) | 7 | AWS, VPC/IPv4 calculator, Azure, GCP, EKS Auto Mode, Terraform on AWS |
| Core & Cloud | **Web Servers & Hosting** | [`Hosting/Nginx.md`](./Hosting/Nginx.md) | 3 | NGINX, HTTP error debugging, Hosting platforms |
| Core & Cloud | **Databases & Messaging** | [`Databases/PostgreSQL.md`](./Databases/PostgreSQL.md) | 8 | PostgreSQL, Redis/Valkey, MySQL, MongoDB, Kafka/RabbitMQ/NATS, Supabase, Firebase, DynamoDB |
| Kubernetes & Platform | **Containers & Images** | [`Containerization/Docker.md`](./Containerization/Docker.md) | 9 | Docker, internals, distroless, Harbor, Podman, CRI-O, SpinKube/WASI |
| Kubernetes & Platform | **Kubernetes** | [`Kubernetes/Kubernetes.md`](./Kubernetes/Kubernetes.md) | 14 | Daily ops, internals, QoS checker, Helm, Kustomize, Gateway API, Karpenter/KEDA, Talos, CNPG |
| Kubernetes & Platform | **Platform Engineering** | [`Platform-Engineering/Platform-Engineering-and-IDP.md`](./Platform-Engineering/Platform-Engineering-and-IDP.md) | 7 | IDPs, Backstage, Crossplane, kro/Kratix, vCluster, Argo CD/Flux, ESO/cert-manager |
| Kubernetes & Platform | **Networking & Service Mesh** | [`Networking/Cilium-and-eBPF.md`](./Networking/Cilium-and-eBPF.md) | 6 | Cilium & eBPF, Istio, Linkerd, Envoy, Envoy AI Gateway/kgateway, Consul |
| Observability, SRE & Security | **Monitoring Tools** | [`Monitoring/Prometheus.md`](./Monitoring/Prometheus.md) | 11 | Prometheus, Grafana, ELK Stack, Beats, Datadog, CloudWatch, PagerDuty, Nagios |
| Observability, SRE & Security | **Observability** | [`Observability/Observability-Concepts.md`](./Observability/Observability-Concepts.md) | 5 | MELT/RED/USE, OpenTelemetry, Grafana LGTM+P, Beyla/Tetragon eBPF, ClickHouse/VictoriaMetrics |
| Observability, SRE & Security | **SRE & Reliability** | [`SRE/SLIs-SLOs-and-Error-Budgets.md`](./SRE/SLIs-SLOs-and-Error-Budgets.md) | 7 | SLO burn-rate calculator, OpenSLO/Sloth, AIOps (HolmesGPT/K8sGPT), Chaos, DR, k6 |
| Observability, SRE & Security | **Security & Compliance** | [`Security/IAM-and-Identity.md`](./Security/IAM-and-Identity.md) | 8 | IAM, Zero-Trust, SPIFFE/SPIRE/OpenBao, Vault, Trivy, Snyk, SonarQube, AquaSec |
| Observability, SRE & Security | **DevSecOps** | [`DevSecOps/DevSecOps.md`](./DevSecOps/DevSecOps.md) | 11 | SAST, DAST, SCA, OWASP ZAP, Secrets, IaC security, Syft/Grype, Sigstore, SLSA, OpenVEX/GUAC |
| Observability, SRE & Security | **Edge Scenarios** | [`Edge-Scenarios/Production-Outage-Scenarios.md`](./Edge-Scenarios/Production-Outage-Scenarios.md) | 5 | War-room outage playbooks, K8s/Cloud edge cases with SVG diagrams, Air-gapped deploys |
| AI Infra & Career | **AI, GenAI & FinOps** | [`AI-ML/AI-Fundamentals.md`](./AI-ML/AI-Fundamentals.md) | 13 | GPU/vLLM/SGLang/`llm-d`, Kueue/DRA, KubeRay/SkyPilot, MCP/A2A, OTel GenAI evals, OpenCost/FOCUS |
| AI Infra & Career | **Interview Prep** | [`Interview-Prep/Fresher-0-to-1-Years.md`](./Interview-Prep/Fresher-0-to-1-Years.md) | 6 | Fresher (0–1y) through Senior (5+y), Platform & SRE System Design, Rapid-Fire revision |
| AI Infra & Career | **ALM** | [`ALM/Jira.md`](./ALM/Jira.md) | 2 | Jira & Tuleap |

*Plus repository docs (`README.md`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`), `index.md`, and `about.md` (167 total Markdown files).*

---

## Run Locally

```bash
npm install      # install VitePress, self-hosted fonts & analytics
npm run dev      # start local dev server at http://localhost:3000
npm test         # run pure unit tests + broken-link checker
npm run build    # build static site + llms.txt + llms-full.txt + sitemap.xml
```

---

## Contribute a Cheatsheet or Outage Playbook

1. **Fork & drop a Markdown file** into the matching category folder (e.g., `Kubernetes/My-Tool.md`). The VitePress sidebar, navigation menu, search index, `sitemap.xml`, and `llms.txt` update automatically on build.
2. **Include runnable commands with crisp explanations** — pair every flag or YAML block with why/when engineers reach for it in production. Use the *"Suggest an edit or PR on GitHub"* link at the bottom of any page for fast fixes.
3. **Verify before opening a PR:**
   ```bash
   npm test && npm run build
   ```
   See [`CONTRIBUTING.md`](./CONTRIBUTING.md) for formatting conventions.

---

Maintained by [@trivediayush](https://github.com/trivediayush) · Companion visual course: [Built to Orchestrate ↗](https://built-to-orchestrate.vercel.app/) · If this collection saved you time on-call, please consider starring the repo.

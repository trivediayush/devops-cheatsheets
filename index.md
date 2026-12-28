---
layout: home

hero:
  name: DevOps Cheatsheets
  text: Every tool. Every level. Interview-ready.
  tagline: 150+ command-and-concept cheatsheets for DevOps, Platform, SRE & AI Infra Engineers — from Linux, YAML, PostgreSQL, Redis, Supabase & Firebase to Kubernetes, Backstage, Crossplane, Cilium eBPF, HolmesGPT AIOps, Gateway API Inference (llm-d), and GPU clusters. Press Ctrl+K to search anything.
  image:
    light: /hero-light.svg
    dark: /hero-dark.svg
    alt: DevOps Cheatsheets workflow and command reference overview
  actions:
    - theme: brand
      text: Interview Prep
      link: /Interview-Prep/Fresher-0-to-1-Years
    - theme: alt
      text: Practice Labs ↗
      link: https://practice.atrivedi.online/
    - theme: alt
      text: Browse All
      link: /Platform-Engineering/Platform-Engineering-and-IDP

features:
  - icon:
      src: /icons/linux.svg
      width: 28
      height: 28
    title: Fundamentals
    details: Linux, systemd & journalctl, OpenSSL/TLS & PKI, networking, editors and distributions — start here.
    link: /Fundamentals/Linux-Daily-Commands
  - icon:
      src: /icons/bash.svg
      width: 28
      height: 28
    title: Programming
    details: Bash, Python, FastAPI, Boto3 (AWS SDK), psutil & DevOps libraries, Go and YAML (YML).
    link: /Programming/Bash
  - icon:
      src: /icons/git.svg
      width: 28
      height: 28
    title: Version Control & GitOps
    details: Git, GitHub, GitLab, Bitbucket, Gerrit and GitOps workflows.
    link: /Version-Control/Git
  - icon:
      src: /icons/github-actions.svg
      width: 28
      height: 28
    title: CI/CD Automation
    details: GitHub Actions, GitLab CI, Dagger, Nix Flakes & Devbox hermetic CI, Jenkins, Harness, JFrog and deployment strategies.
    link: /CI-CD/GitHub-Actions
  - icon:
      src: /icons/docker.svg
      width: 28
      height: 28
    title: Containers & Images
    details: Docker, internals, distroless images, Harbor, Podman, CRI-O, SpinKube, wasmCloud and WASI 0.2.
    link: /Containerization/Docker
  - icon:
      src: /icons/kubernetes.svg
      width: 28
      height: 28
    title: Kubernetes
    details: Workloads, internals, Helm, Kustomize, Gateway API, Karpenter/KEDA, Kyverno/OPA, Falco, Talos Linux and CloudNativePG.
    link: /Kubernetes/Kubernetes
  - icon:
      src: /icons/platform.svg
      width: 28
      height: 28
    title: Platform Engineering
    details: IDPs & Golden Paths, Backstage, Crossplane, kro & Kratix, vCluster, Argo CD, Rollouts, Flux v2, External Secrets and cert-manager.
    link: /Platform-Engineering/Platform-Engineering-and-IDP
  - icon:
      src: /icons/terraform.svg
      width: 28
      height: 28
    title: Infrastructure as Code
    details: Terraform, OpenTofu, Terragrunt, Terramate, Spacelift, Pulumi, Packer (golden AMIs), Ansible, Chef and Puppet.
    link: /Infrastructure-Management/Terraform
  - icon:
      src: /icons/aws.svg
      width: 28
      height: 28
    title: Cloud
    details: AWS, Azure, GCP, EKS Auto Mode & GKE Autopilot, VPC Lattice, VPC/IPv4 subnetting, Terraform and Kubernetes on AWS.
    link: /Cloud/AWS
  - icon:
      src: /icons/istio.svg
      width: 28
      height: 28
    title: Networking & Service Mesh
    details: Cilium & eBPF (Hubble, Tetragon), Istio, Linkerd, Envoy, Envoy AI Gateway, kgateway and Consul.
    link: /Networking/Cilium-and-eBPF
  - icon:
      src: /icons/nginx.svg
      width: 28
      height: 28
    title: Web Servers & Hosting
    details: Nginx, web-server errors and shared/VPS/cloud hosting.
    link: /Hosting/Nginx
  - icon:
      src: /icons/database.svg
      width: 28
      height: 28
    title: Databases
    details: PostgreSQL, Redis & Valkey, MySQL & MariaDB, MongoDB, Kafka/RabbitMQ/NATS, Supabase, Firebase, DynamoDB and cloud databases.
    link: /Databases/PostgreSQL
  - icon:
      src: /icons/prometheus.svg
      width: 28
      height: 28
    title: Monitoring Tools
    details: Prometheus, Grafana, ELK Stack (Elasticsearch, Logstash, Kibana), Beats, Datadog, CloudWatch, PagerDuty and Nagios.
    link: /Monitoring/Prometheus
  - icon:
      src: /icons/opentelemetry.svg
      width: 28
      height: 28
    title: Observability
    details: MELT, RED/USE, OpenTelemetry, Grafana LGTM+P, Beyla/Tetragon eBPF profiling, ClickHouse, VictoriaMetrics and HyperDX.
    link: /Observability/Observability-Concepts
  - icon:
      src: /icons/sre.svg
      width: 28
      height: 28
    title: SRE & Reliability
    details: SLIs/SLOs, OpenSLO & Sloth burn rates, AIOps (HolmesGPT, K8sGPT, Keep), incident command, Chaos Mesh, Velero DR and k6.
    link: /SRE/SLIs-SLOs-and-Error-Budgets
  - icon:
      src: /icons/security.svg
      width: 28
      height: 28
    title: Security
    details: IAM, Zero-Trust, SPIFFE/SPIRE & OpenBao, EKS Pod Identity, OIDC, Trivy, Snyk, SonarQube, AquaSec and Vault.
    link: /Security/IAM-and-Identity
  - icon:
      src: /icons/devsecops.png
      width: 28
      height: 28
    title: DevSecOps
    details: SAST, DAST, SCA, secrets, IaC security, Syft/Grype, Sigstore, SLSA, OpenVEX, GUAC and AI-BOMs.
    link: /DevSecOps/DevSecOps
  - icon:
      src: /icons/edge-scenarios.svg
      width: 28
      height: 28
    title: Edge Scenarios
    details: War-room outage playbooks, Kubernetes/Cloud/Security edge cases with diagrams & answers, and air-gapped deploys.
    link: /Edge-Scenarios/Real-World-Scenarios
  - icon:
      src: /icons/ai.png
      width: 28
      height: 28
    title: AI, GenAI & FinOps
    details: AI fundamentals, GPU/vLLM/SGLang & llm-d inference, Kueue/DRA, KubeRay & SkyPilot, MCP/A2A sandboxing, OTel GenAI evals, AIOps/MLOps and AI FinOps (OpenCost/FOCUS).
    link: /AI-ML/AI-Fundamentals
  - icon:
      src: /icons/agile.svg
      width: 28
      height: 28
    title: ALM
    details: Jira and Tuleap — trackers, boards and lifecycle management.
    link: /ALM/Jira
  - icon:
      src: /icons/interview.svg
      width: 28
      height: 28
    title: Interview Prep
    details: Questions & model answers tiered fresher to 5+ years, Platform & SRE System Design, and rapid-fire revision.
    link: /Interview-Prep/Fresher-0-to-1-Years
---

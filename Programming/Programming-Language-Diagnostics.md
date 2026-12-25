# Programming Language Diagnostics — DevOps Cheatsheet

**Advanced runtime, dependency, profiling, and shell-debug commands for Python, Go, and Bash.**

---

## **1. Python**

```bash
python -X dev -W default app.py
python -m pip check
python -m pip debug --verbose
python -m compileall -q .
python -m cProfile -o profile.out app.py
py-spy top --pid <pid>
py-spy dump --pid <pid>
```

---

## **2. Go**

```bash
go env
go test -race ./...
go test -run TestName -count=1 ./...
go tool pprof http://localhost:6060/debug/pprof/profile
go tool trace trace.out
go version -m ./service
```

---

## **3. Bash & ShellCheck**

```bash
bash -n script.sh
shellcheck -x script.sh
bash -x script.sh
PS4='+${BASH_SOURCE}:${LINENO}: ' bash -x script.sh
shopt -s inherit_errexit
```

---

## **4. YAML & JSON Validation**

```bash
yamllint .
yq '... comments=""' config.yaml >/dev/null
jq empty config.json
python -c 'import yaml,sys; yaml.safe_load(sys.stdin)' < config.yaml
```

**Debugging habit:** reproduce with a minimal input, pin dependency versions, preserve stderr and exit status, and avoid tracing production processes longer than necessary.
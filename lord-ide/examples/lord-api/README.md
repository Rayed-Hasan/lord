# lord-api — narrow-stack lifecycle demo

This fixture is the Step-3 narrow stack: one containerized API, Compose,
one CI provider (GitHub Actions), Trivy, a Terraform staging environment,
and Prometheus health/metrics checks.

## Lifecycle flow

1. **Change** — edit `src/server.js`; the run captures git diff + diagnostics.
2. **Checks** — `runner.exec` (`node --test`), `docker.build`,
   `security.trivy_image`, `security.syft_sbom`,
   `ci.github_actions.validate`, `terraform.plan` (`cwd: terraform/staging`),
   `docker.compose_config`.
3. **Approval & action** — `terraform.apply` is `remote-mutate`: request
   approval for environment `staging`, a human approves in the Lifecycle
   Runs panel, then LORD executes the recorded mutation.
4. **Proof** — `docker.compose_up`, `docker.health`,
   `observability.prometheus_query` (`up{job="lord-api"}`),
   `observability.loki_query`, then `complete`.

## Try it

- Web UI: open the **Lifecycle Runs** sidebar panel → New → goal
  "deploy lord-api to staging" → run checks → request approval → approve →
  execute → add proof → complete.
- Agent: ask the agent to run the flow; it uses `lifecycle_tool` ops and can
  only *request* remote-mutate approvals — a human approves in the panel.
- API: `POST /api/lifecycle` with `action` = `create | captureChange |
  runCheck | call | requestApproval | decideApproval | executeAction |
  addProof | complete | cancel`.

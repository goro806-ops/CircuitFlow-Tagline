# CircuitFlow turnkey platform workflow

CircuitFlow exposes a single project-control path over the existing authenticated agent API. A client can create a project, inspect its lifecycle state, run the current KiCad and SPICE validations together, and download one release-candidate package without manually coordinating separate endpoints. Design runs are persisted so a phone client does not have to keep one HTTP request open for the entire agent pipeline.

## Control endpoints

After authenticating with an API key or bearer session token:

- `POST /api/agents/run` creates and persists a design project from a hardware prompt synchronously.
- `POST /api/agents/run-async` queues a durable design run and returns a `run_id` immediately with HTTP 202.
- `GET /api/agents/runs/:id` returns the owner-scoped run state: `queued`, `running`, `completed`, or `failed`. Completed runs include a project URL.
- `GET /api/agents/projects/:id/turnkey-status` returns the project stage, validation state, BOM audit summary, release fingerprint, evidence flags, reviewer counts, blockers, and download URLs.
- `POST /api/agents/projects/:id/validate-all` reruns the server-generated KiCad and SPICE checks, records both results against the current design fingerprint, appends an audit-history event, and returns the refreshed turnkey overview.
- `GET /api/agents/projects/:id/release-package` downloads a ZIP containing the project JSON, turnkey overview, release-readiness result, manifest, generated KiCad files, BOM audit, SPICE validation record, and release notes.

The control endpoints are private for owned projects. The existing owner check remains in force, and no client-supplied validation status or release fingerprint is accepted.

## Release-package behavior

The package is explicitly a **release candidate**. It is not a certificate, a regulatory filing, or a production authorization. If automated checks or required evidence are missing, the package still downloads so the user can inspect the blockers, but its manifest and README preserve `production_ready: false` and the exact readiness status.

The release fingerprint changes when design inputs change. Recorded KiCad and SPICE results become stale when their source design fingerprint no longer matches, so the user must rerun `validate-all` before relying on those records.

## Phone-friendly sequence

1. Sign in and call `POST /api/agents/run-async` with a prompt.
2. Store the returned `run_id` and poll `GET /api/agents/runs/:id` every few seconds.
3. When the run is `completed`, store its `project_id` and poll `GET /api/agents/projects/:id/turnkey-status` while displaying its `stage`, `validation`, and `blockers` fields.
4. Call `POST /api/agents/projects/:id/validate-all` when the design needs fresh automated checks.
5. Download `GET /api/agents/projects/:id/release-package` when the candidate package is ready for review.
6. Complete evidence and qualified human sign-off through the existing release-evidence and release-signoff endpoints.

The platform remains responsible for explaining and enforcing gates. It must not fabricate physical test results, certification, or human approvals.

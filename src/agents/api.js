/**
 * Multi-agent HTTP API – /api/agents  (v1.10)
 */

const express = require("express");
const crypto = require("crypto");
const { version: APP_VERSION } = require("../../package.json");
const {
  optionalAuth,
  registerUser,
  loginUser,
  getGoogleAuthUrl,
  loginWithGoogleCode,
  isGoogleOAuthConfigured,
  getGoogleRedirectUri,
  requireAuth
} = require("./auth");
const store = require("./store");
const { generateEnclosureStl } = require("./exportStl");
const { generateKicadProject } = require("./exportKicad");
const { validateKicadBundle } = require("../engine/kicadCli");
const { runSimulationAndThermal } = require("../engine/spice");
const { evaluateReleaseReadiness, designFingerprint } = require("./releaseGate");
const { auditBom } = require("./bomVerification");
const { assertOwner } = require("./projectAccess");
const { redactSecrets } = require("./redact");
const { buildTurnkeyOverview, buildReleaseManifest } = require("./turnkey");
const { ZipArchive } = require("archiver");

const router = express.Router();

router.use(optionalAuth);

async function loadProjectOrThrow(id) {
  const project = await store.loadProject(id);
  if (!project) {
    const err = new Error(`Project not found: ${id}`);
    err.status = 404;
    throw err;
  }
  return project;
}

router.post("/auth/register", async (req, res) => {
  try {
    const { name, email, password } = req.body || {};
    const user = await registerUser({ name, email, password });
    res.json({
      success: true,
      user,
      usage: {
        api_key: "Authorization: Bearer <api_key>",
        login: email && password ? "POST /api/agents/auth/login" : null
      }
    });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, error: err.message });
  }
});

router.post("/auth/login", async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ success: false, error: "email and password required" });
    }
    const result = await loginUser(email, password);
    res.json({ success: true, ...result, usage: "Authorization: Bearer <token>" });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, error: err.message });
  }
});

router.get("/auth/google", (req, res) => {
  try {
    const url = getGoogleAuthUrl(req);
    res.redirect(url);
  } catch (err) {
    res.status(err.status || 500).json({ success: false, error: err.message });
  }
});

router.get("/auth/google/callback", async (req, res) => {
  try {
    const { code, error } = req.query;
    if (error) {
      return res.redirect(`/agents.html?auth_error=${encodeURIComponent(String(error))}`);
    }
    const result = await loginWithGoogleCode(code, req);
    const q = new URLSearchParams({
      token: result.token,
      name: result.user.name || "",
      email: result.user.email || ""
    });
    res.redirect(`/agents.html#google_auth=1&${q.toString()}`);
  } catch (err) {
    console.error("[auth/google/callback]", err);
    res.redirect(`/agents.html?auth_error=${encodeURIComponent(err.message || "oauth_failed")}`);
  }
});

router.get("/auth/google/status", (req, res) => {
  res.json({
    success: true,
    configured: isGoogleOAuthConfigured(),
    redirect_uri_hint: getGoogleRedirectUri(req),
    start_url: "/api/agents/auth/google"
  });
});

router.get("/llm/test", async (req, res) => {
  try {
    const { getLLMInfo, callLLM } = require("./llm");
    const info = getLLMInfo();
    if (!info.enabled) {
      return res.json({ success: false, error: "No LLM provider configured", llm: info });
    }
    const text = await callLLM(
      "You are a test assistant. Reply with ONLY valid JSON.",
      'Return exactly: {"ok": true, "provider_check": "pass"}',
      { json: true, temperature: 0 }
    );
    res.json({
      success: Boolean(text),
      llm: info,
      raw_response: text,
      message: text
        ? "LLM call succeeded – pipeline can use this provider"
        : "LLM call returned empty – check Render logs for [LLM] error lines"
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post("/run", requireAuth, async (req, res) => {
  try {
    const prompt = (req.body && req.body.prompt) || "";
    if (!prompt || typeof prompt !== "string") {
      return res.status(400).json({ success: false, error: "prompt (string) is required" });
    }

    let runPipeline;
    try {
      ({ runPipeline } = require("./langgraphOrchestrator"));
    } catch {
      ({ runPipeline } = require("./orchestrator"));
    }

    const project = await runPipeline(prompt);

    project.owner_id = req.user.user_id;
    project.owner_name = req.user.name;
    await store.saveProject(project);

    res.json({
      success: true,
      project_id: project.project_id,
      status: project.status,
      owner_id: project.owner_id || null,
      summary: {
        constraints: project.user_intent?.parsed_constraints,
        architecture_mcu: project.architecture?.mcu_family,
        bom_estimate: project.bom?.estimated_total,
        bom_source: project.bom?.source,
        priced_items: project.bom?.priced_items,
        schematic_components: project.schematic?.components?.length,
        schematic_pin_aware: !!project.schematic?.pin_maps_used,
        pcb: project.pcb
          ? {
              size_mm: `${project.pcb.outline.width_mm}x${project.pcb.outline.height_mm}`,
              layers: project.pcb.layers,
              placements: project.pcb.placements?.length
            }
          : null,
        firmware_modules: project.firmware?.modules?.length,
        enclosure: project.enclosure?.outer_mm,
        enclosure_has_openscad: !!project.enclosure?.export?.openscad,
        reviews: project.reviews?.length || 0,
        needs_human: !!project.escalation || project.status === "needs_human"
      },
      project
    });
  } catch (err) {
    console.error("[api/agents/run]", redactSecrets(err.message));
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post("/run-async", requireAuth, async (req, res) => {
  try {
    const prompt = (req.body && req.body.prompt) || "";
    if (!prompt || typeof prompt !== "string") return res.status(400).json({ success: false, error: "prompt (string) is required" });
    if (prompt.length > 12000) return res.status(400).json({ success: false, error: "prompt must be 12000 characters or fewer" });
    const run = {
      run_id: `run_${crypto.randomBytes(12).toString("hex")}`,
      owner_id: req.user.user_id,
      status: "queued",
      prompt,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
    await store.createRun(run);
    setImmediate(async () => {
      await store.updateRun(run.run_id, { status: "running", started_at: new Date().toISOString() });
      try {
        let runPipeline;
        try {
          ({ runPipeline } = require("./langgraphOrchestrator"));
        } catch {
          ({ runPipeline } = require("./orchestrator"));
        }
        const project = await runPipeline(prompt);
        project.owner_id = run.owner_id;
        project.owner_name = req.user.name;
        await store.saveProject(project);
        await store.updateRun(run.run_id, { status: "completed", project_id: project.project_id, completed_at: new Date().toISOString() });
      } catch (error) {
        console.error("[api/agents/run-async]", redactSecrets(error.message));
        await store.updateRun(run.run_id, { status: "failed", error: redactSecrets(error.message), completed_at: new Date().toISOString() });
      }
    });
    res.status(202).json({ success: true, run_id: run.run_id, status: run.status, status_url: `/api/agents/runs/${run.run_id}` });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, error: err.message });
  }
});

router.get("/runs/:id", requireAuth, async (req, res) => {
  try {
    const run = await store.getRun(req.params.id, req.user.user_id);
    if (!run) return res.status(404).json({ success: false, error: "Run not found" });
    const response = { ...run };
    delete response.prompt;
    res.json({ success: true, run: response, project_url: run.project_id ? `/api/agents/projects/${run.project_id}` : null });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, error: err.message });
  }
});

router.get("/projects", async (req, res) => {
  try {
    const userId = req.user ? req.user.user_id : null;
    const projects = await store.listProjects(userId);
    res.json({ success: true, projects, filtered_by_owner: !!userId, ownerless_only: !userId });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get("/projects/:id", async (req, res) => {
  try {
    const project = await loadProjectOrThrow(req.params.id);
    assertOwner(req, project);
    res.json({ success: true, project });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, error: err.message });
  }
});

router.get("/projects/:id/export", async (req, res) => {
  try {
    const project = await loadProjectOrThrow(req.params.id);
    assertOwner(req, project);
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Content-Disposition", `attachment; filename="${project.project_id}.json"`);
    res.send(JSON.stringify(project, null, 2));
  } catch (err) {
    res.status(err.status || 500).json({ success: false, error: err.message });
  }
});

router.get("/projects/:id/enclosure.scad", async (req, res) => {
  try {
    const project = await loadProjectOrThrow(req.params.id);
    assertOwner(req, project);
    const scad = project.enclosure?.export?.openscad;
    if (!scad) return res.status(404).json({ success: false, error: "No OpenSCAD export" });
    res.setHeader("Content-Type", "text/plain");
    res.setHeader("Content-Disposition", `attachment; filename="${project.project_id}_enclosure.scad"`);
    res.send(scad);
  } catch (err) {
    res.status(err.status || 500).json({ success: false, error: err.message });
  }
});

router.get("/projects/:id/enclosure.stl", async (req, res) => {
  try {
    const project = await loadProjectOrThrow(req.params.id);
    assertOwner(req, project);
    if (!project.enclosure) return res.status(404).json({ success: false, error: "No enclosure" });
    const stl = generateEnclosureStl(project.enclosure);
    res.setHeader("Content-Type", "application/sla");
    res.setHeader("Content-Disposition", `attachment; filename="${project.project_id}_enclosure.stl"`);
    res.send(stl);
  } catch (err) {
    res.status(err.status || 500).json({ success: false, error: err.message });
  }
});

router.get("/projects/:id/kicad", async (req, res) => {
  try {
    const project = await loadProjectOrThrow(req.params.id);
    assertOwner(req, project);
    if (!project.schematic || !project.pcb) {
      return res.status(404).json({ success: false, error: "Need schematic and PCB" });
    }
    const kicad = generateKicadProject(project);
    res.json({ success: true, kicad, validation: validateKicadBundle(kicad.files) });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, error: err.message });
  }
});

router.post("/projects/:id/kicad-validation", requireAuth, async (req, res) => {
  try {
    const project = await loadProjectOrThrow(req.params.id);
    assertOwner(req, project);
    if (!project.schematic || !project.pcb) return res.status(404).json({ success: false, error: "Need schematic and PCB" });
    const kicad = generateKicadProject(project);
    const validation = validateKicadBundle(kicad.files);
    const bundleHash = crypto.createHash("sha256");
    for (const name of Object.keys(kicad.files).sort()) bundleHash.update(name).update("\0").update(String(kicad.files[name])).update("\0");
    const bundle_sha256 = bundleHash.digest("hex");
    project.kicad_validation = {
      ...validation,
      bundle_sha256,
      source_design_fingerprint: designFingerprint(project),
      recorded_at: new Date().toISOString(),
      recorded_by: req.user.user_id,
      source: "server-generated-kicad-export"
    };
    project.history = project.history || [];
    project.history.push({ timestamp: new Date().toISOString(), agent: "KiCadValidationRecorder", action: "kicad_validation_recorded", details: { status: validation.status, bundle_sha256, recorded_by: req.user.user_id } });
    await store.saveProject(project);
    res.json({ success: true, project_id: project.project_id, kicad_validation: project.kicad_validation, readiness: evaluateReleaseReadiness(project) });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, error: err.message });
  }
});

router.post("/projects/:id/spice-validation", requireAuth, async (req, res) => {
  try {
    const project = await loadProjectOrThrow(req.params.id);
    assertOwner(req, project);
    const result = runSimulationAndThermal(project.architecture || {}, project.bom || {}, project.consumer || {}, project.enclosure || project.shape || {});
    const netlist_sha256 = crypto.createHash("sha256").update(String(result.spiceNetlist || "")).digest("hex");
    const source_design_fingerprint = designFingerprint(project);
    project.spice_validation = {
      engine: result.simulation.engine,
      status: result.simulation.status,
      available: result.simulation.available === true,
      analytical_fallback: result.simulation.analytical_fallback === true,
      netlist_sha256,
      source_design_fingerprint,
      recorded_at: new Date().toISOString(),
      recorded_by: req.user.user_id,
      source: "server-generated-spice-simulation"
    };
    project.history = project.history || [];
    project.history.push({ timestamp: new Date().toISOString(), agent: "SpiceValidationRecorder", action: "spice_validation_recorded", details: { status: project.spice_validation.status, engine: project.spice_validation.engine, netlist_sha256, recorded_by: req.user.user_id } });
    await store.saveProject(project);
    res.json({ success: true, project_id: project.project_id, spice_validation: project.spice_validation, readiness: evaluateReleaseReadiness(project) });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, error: err.message });
  }
});

router.post("/projects/:id/validate-all", requireAuth, async (req, res) => {
  try {
    const project = await loadProjectOrThrow(req.params.id);
    assertOwner(req, project);
    if (!project.schematic || !project.pcb) return res.status(404).json({ success: false, error: "Need schematic and PCB" });
    const kicad = generateKicadProject(project);
    const kicadValidation = validateKicadBundle(kicad.files);
    const bundleHash = crypto.createHash("sha256");
    for (const name of Object.keys(kicad.files).sort()) bundleHash.update(name).update("\0").update(String(kicad.files[name])).update("\0");
    project.kicad_validation = {
      ...kicadValidation,
      bundle_sha256: bundleHash.digest("hex"),
      source_design_fingerprint: designFingerprint(project),
      recorded_at: new Date().toISOString(),
      recorded_by: req.user.user_id,
      source: "server-generated-kicad-export"
    };
    const spiceResult = runSimulationAndThermal(project.architecture || {}, project.bom || {}, project.consumer || {}, project.enclosure || project.shape || {});
    project.spice_validation = {
      engine: spiceResult.simulation.engine,
      status: spiceResult.simulation.status,
      available: spiceResult.simulation.available === true,
      analytical_fallback: spiceResult.simulation.analytical_fallback === true,
      netlist_sha256: crypto.createHash("sha256").update(String(spiceResult.spiceNetlist || "")).digest("hex"),
      source_design_fingerprint: designFingerprint(project),
      recorded_at: new Date().toISOString(),
      recorded_by: req.user.user_id,
      source: "server-generated-spice-simulation"
    };
    project.history = project.history || [];
    project.history.push({ timestamp: new Date().toISOString(), agent: "TurnkeyValidationCoordinator", action: "validate_all_recorded", details: { kicad_status: kicadValidation.status, spice_status: project.spice_validation.status, recorded_by: req.user.user_id } });
    await store.saveProject(project);
    res.json({ success: true, project_id: project.project_id, overview: buildTurnkeyOverview(project), readiness: evaluateReleaseReadiness(project) });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, error: err.message });
  }
});

router.get("/projects/:id/turnkey-status", async (req, res) => {
  try {
    const project = await loadProjectOrThrow(req.params.id);
    assertOwner(req, project);
    res.json({ success: true, ...buildTurnkeyOverview(project) });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, error: err.message });
  }
});

router.get("/projects/:id/kicad.sch", async (req, res) => {
  try {
    const project = await loadProjectOrThrow(req.params.id);
    assertOwner(req, project);
    const bundle = generateKicadProject(project);
    const name = Object.keys(bundle.files).find(f => f.endsWith(".kicad_sch"));
    res.setHeader("Content-Type", "text/plain");
    res.setHeader("Content-Disposition", `attachment; filename="${name}"`);
    res.send(bundle.files[name]);
  } catch (err) {
    res.status(err.status || 500).json({ success: false, error: err.message });
  }
});

router.get("/projects/:id/kicad.pcb", async (req, res) => {
  try {
    const project = await loadProjectOrThrow(req.params.id);
    assertOwner(req, project);
    const bundle = generateKicadProject(project);
    const name = Object.keys(bundle.files).find(f => f.endsWith(".kicad_pcb"));
    res.setHeader("Content-Type", "text/plain");
    res.setHeader("Content-Disposition", `attachment; filename="${name}"`);
    res.send(bundle.files[name]);
  } catch (err) {
    res.status(err.status || 500).json({ success: false, error: err.message });
  }
});

router.get("/projects/:id/release-readiness", async (req, res) => {
  try {
    const project = await loadProjectOrThrow(req.params.id);
    assertOwner(req, project);
    const readiness = evaluateReleaseReadiness(project);
    res.json({
      success: true,
      project_id: project.project_id,
      ...readiness,
      note: "This endpoint evaluates evidence and recorded human decisions; it does not certify or authorize a product."
    });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, error: err.message });
  }
});

router.get("/projects/:id/release-package", async (req, res) => {
  try {
    const project = await loadProjectOrThrow(req.params.id);
    assertOwner(req, project);
    const overview = buildTurnkeyOverview(project);
    const manifest = buildReleaseManifest(project, overview);
    const kicad = project.schematic && project.pcb ? generateKicadProject(project) : { files: {} };
    const archive = new ZipArchive({ zlib: { level: 9 } });
    const buffers = [];
    const completed = new Promise((resolve, reject) => {
      archive.on("data", (chunk) => buffers.push(chunk));
      archive.on("end", () => resolve(Buffer.concat(buffers)));
      archive.on("error", reject);
    });
    archive.append(JSON.stringify(project, null, 2), { name: "00_Project/project.json" });
    archive.append(JSON.stringify(overview, null, 2), { name: "00_Project/turnkey-overview.json" });
    archive.append(JSON.stringify(evaluateReleaseReadiness(project), null, 2), { name: "00_Project/release-readiness.json" });
    archive.append(JSON.stringify(manifest, null, 2), { name: "00_Project/manifest.json" });
    for (const [name, content] of Object.entries(kicad.files)) archive.append(String(content), { name: `01_Design/${name}` });
    archive.append(JSON.stringify(project.bom || {}, null, 2), { name: "02_BOM/bom.json" });
    archive.append(JSON.stringify(auditBom(project), null, 2), { name: "02_BOM/bom-audit.json" });
    archive.append(JSON.stringify(project.spice_validation || {}, null, 2), { name: "03_Simulation/spice-validation.json" });
    archive.append(`# CircuitFlow turnkey release candidate\n\nStatus: **${overview.readiness_status}**\n\nProduction ready: **${overview.production_ready ? "yes" : "no"}**\n\nThis package contains automated outputs and evidence status. It is not a certification or substitute for qualified human review.\n`, { name: "04_Release/README.md" });
    archive.finalize();
    const buffer = await completed;
    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", `attachment; filename="${project.project_id}-release-candidate.zip"`);
    res.send(buffer);
  } catch (err) {
    res.status(err.status || 500).json({ success: false, error: err.message });
  }
});

router.get("/projects/:id/bom-audit", async (req, res) => {
  try {
    const project = await loadProjectOrThrow(req.params.id);
    assertOwner(req, project);
    res.json({
      success: true,
      project_id: project.project_id,
      audit: auditBom(project),
      note: "This is an evidence audit. A passing result is not manufacturer approval or regulatory certification."
    });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, error: err.message });
  }
});

router.post("/projects/:id/release-evidence", requireAuth, async (req, res) => {
  try {
    const project = await loadProjectOrThrow(req.params.id);
    assertOwner(req, project);
    const allowed = [
      "design_warnings_resolved",
      "applicability_confirmed",
      "part_verification_complete",
      "spice_model_provenance_complete",
      "spice_model_not_applicable",
      "spice_model_not_applicable_rationale",
      "lab_reports_complete",
      "material_battery_complete",
      "user_docs_complete"
    ];
    const incoming = req.body || {};
    const unknown = Object.keys(incoming).filter(key => !allowed.includes(key));
    if (unknown.length) return res.status(400).json({ success: false, error: `Unsupported evidence fields: ${unknown.join(", ")}` });
    if (Object.keys(incoming).length === 0) return res.status(400).json({ success: false, error: "At least one evidence field is required" });
    for (const key of allowed) {
      if (key in incoming && !["spice_model_not_applicable_rationale"].includes(key) && typeof incoming[key] !== "boolean") {
        return res.status(400).json({ success: false, error: `${key} must be boolean` });
      }
      if (key === "spice_model_not_applicable_rationale" && (typeof incoming[key] !== "string" || !incoming[key].trim())) {
        return res.status(400).json({ success: false, error: "spice_model_not_applicable_rationale must be a non-empty string" });
      }
    }
    project.release_evidence = { ...(project.release_evidence || {}), ...incoming, updated_at: new Date().toISOString(), updated_by: req.user.user_id };
    project.history = project.history || [];
    project.history.push({ timestamp: new Date().toISOString(), agent: "ReleaseEvidenceReviewer", action: "release_evidence_updated", details: { fields: Object.keys(incoming), updated_by: req.user.user_id } });
    await store.saveProject(project);
    res.json({ success: true, project_id: project.project_id, release_evidence: project.release_evidence, readiness: evaluateReleaseReadiness(project) });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, error: err.message });
  }
});

router.post("/projects/:id/release-signoff", requireAuth, async (req, res) => {
  try {
    const project = await loadProjectOrThrow(req.params.id);
    assertOwner(req, project);
    const { role, name, evidence, decision, conflict_disclosed, reviewed_revision } = req.body || {};
    const roles = ["electrical_engineer", "firmware_engineer", "mechanical_dfa_engineer", "manufacturing_test_engineer", "safety_regulatory_reviewer", "product_owner"];
    if (!roles.includes(role)) return res.status(400).json({ success: false, error: `role must be one of: ${roles.join(", ")}` });
    if (decision !== "approved" && decision !== "rejected") return res.status(400).json({ success: false, error: "decision must be approved or rejected" });
    if (!String(name || "").trim() || !String(evidence || "").trim() || !String(reviewed_revision || "").trim()) return res.status(400).json({ success: false, error: "name, evidence, and reviewed_revision are required" });
    if (typeof conflict_disclosed !== "boolean") return res.status(400).json({ success: false, error: "conflict_disclosed must be boolean" });
    const currentRevision = evaluateReleaseReadiness(project).release_revision;
    if (String(reviewed_revision).trim() !== currentRevision) return res.status(409).json({ success: false, error: "reviewed_revision does not match the current release fingerprint; refresh readiness and review the current package", release_revision: currentRevision });
    project.release_signoff = { ...(project.release_signoff || {}), [role]: { name: String(name).trim().slice(0, 160), evidence: String(evidence).trim().slice(0, 500), decision, conflict_disclosed, reviewed_revision: String(reviewed_revision).trim().slice(0, 160), signed_at: new Date().toISOString(), signed_by: req.user.user_id } };
    project.history = project.history || [];
    project.history.push({ timestamp: new Date().toISOString(), agent: "ReleaseSignoffReviewer", action: "release_signoff_updated", details: { role, decision, signed_by: req.user.user_id } });
    await store.saveProject(project);
    res.json({ success: true, project_id: project.project_id, role, release_signoff: project.release_signoff, readiness: evaluateReleaseReadiness(project) });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, error: err.message });
  }
});

router.post("/projects/:id/review", requireAuth, async (req, res) => {
  try {
    const { decision, comments } = req.body || {};
    const allowed = ["approved", "changes_requested", "rejected"];
    if (!allowed.includes(decision)) {
      return res.status(400).json({ success: false, error: `decision must be one of: ${allowed.join(", ")}` });
    }
    const project = await loadProjectOrThrow(req.params.id);
    assertOwner(req, project);
    if (!project.escalation) {
      project.escalation = {
        project_id: project.project_id,
        status: "manual_review",
        summary: { reasons_for_escalation: ["Manual review via API"] }
      };
    }
    project.escalation.human_decision = decision;
    project.escalation.human_comments = comments || null;
    project.escalation.reviewed_by = req.user.name || req.user.user_id;
    project.escalation.reviewed_by_user_id = req.user.user_id;
    project.escalation.reviewed_at = new Date().toISOString();
    project.escalation.status =
      decision === "approved" ? "human_approved" : decision === "rejected" ? "human_rejected" : "human_changes_requested";
    if (decision === "approved") project.status = "approved";
    else if (decision === "rejected") project.status = "failed";
    else project.status = "in_progress";
    project.history = project.history || [];
    project.history.push({
      timestamp: new Date().toISOString(),
      agent: "HumanReviewer",
      action: "human_decision",
      details: { decision, reviewed_by: project.escalation.reviewed_by }
    });
    await store.saveProject(project);
    res.json({ success: true, project_id: project.project_id, status: project.status, escalation: project.escalation });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, error: err.message });
  }
});

router.get("/status", async (req, res) => {
  let llmInfo = { enabled: false, provider: null, model: null };
  let checkpointer = "memory";
  let checkpointerInfo = { backend: "memory", ready: true, error: null, checked_at: null };
  let pricingLive = false;
  let liveProviders = [];
  try {
    llmInfo = require("./llm").getLLMInfo();
  } catch (_) {}
  try {
    const checkpointModule = require("./checkpointer");
    const checkpoint = checkpointModule.createCheckpointer();
    checkpointer = (await checkpoint.ready) ? checkpoint.type : "memory";
    checkpointerInfo = checkpointModule.getCheckpointerInfo();
  } catch (_) {}
  try {
    const pricing = require("./pricing");
    pricingLive = pricing.isLivePricingEnabled();
    liveProviders = pricing.getLiveProviders();
  } catch (_) {}

  try {
    await store.initPostgres();
  } catch (_) {}

  const checkpointerConfigured = Boolean(process.env.DATABASE_URL);

  res.json({
    success: true,
    version: APP_VERSION,
    foundation: "complete",
    orchestrator: "langgraph",
    llm_enabled: llmInfo.enabled,
    llm: llmInfo,
    store: store.getStoreInfo(),
    pricing: {
      mode: pricingLive ? "live" : "mock",
      providers: liveProviders
    },
    auth: {
      modes: ["api_key", "password", "google_oauth"],
      google_configured: isGoogleOAuthConfigured(),
      google_start: "/api/agents/auth/google",
      register: "POST /api/agents/auth/register",
      login: "POST /api/agents/auth/login"
    },
    exports: ["json", "openscad", "stl", "kicad_sch", "kicad_pcb", "turnkey_release_package"],
    checkpointer: checkpointerInfo.backend || checkpointer,
    checkpointer_configured: checkpointerConfigured,
    checkpointer_ready: checkpointerInfo.ready,
    checkpointer_error: checkpointerInfo.error,
    endpoints: {
      google: "GET /api/agents/auth/google",
      run: "POST /api/agents/run",
      run_async: "POST /api/agents/run-async",
      run_status: "GET /api/agents/runs/:id",
      validate_all: "POST /api/agents/projects/:id/validate-all",
      turnkey_status: "GET /api/agents/projects/:id/turnkey-status",
      release_package: "GET /api/agents/projects/:id/release-package",
      status: "GET /api/agents/status",
      llm_test: "GET /api/agents/llm/test",
      ui: "/agents.html"
    }
  });
});

module.exports = router;

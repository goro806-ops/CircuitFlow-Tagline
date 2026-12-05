'use strict';

const crypto = require('crypto');
const { evaluateReleaseReadiness } = require('./releaseGate');
const { auditBom } = require('./bomVerification');

function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function projectStage(project = {}) {
  if (!project || !project.project_id) return 'not_started';
  if (project.status === 'failed') return 'failed';
  if (project.status === 'needs_human' || project.escalation) return 'human_review';
  if (project.release_signoff && Object.keys(project.release_signoff).length) return 'release_review';
  if (project.kicad_validation || project.spice_validation) return 'validation';
  if (project.schematic || project.pcb || project.bom) return 'design_generated';
  return project.status || 'created';
}

function validationSummary(project = {}) {
  const kicad = project.kicad_validation || {};
  const spice = project.spice_validation || {};
  return {
    kicad: {
      recorded: Boolean(Object.keys(kicad).length),
      status: kicad.status || null,
      pcb_status: kicad.pcb?.status || null,
      schematic_status: kicad.schematic?.status || null,
      semantic_meaningful: kicad.semantic?.meaningful === true,
      stale: Boolean(kicad.source_design_fingerprint && kicad.source_design_fingerprint !== require('./releaseGate').designFingerprint(project))
    },
    spice: {
      recorded: Boolean(Object.keys(spice).length),
      status: spice.status || null,
      engine: spice.engine || null,
      analytical_fallback: spice.analytical_fallback === true,
      stale: Boolean(spice.source_design_fingerprint && spice.source_design_fingerprint !== require('./releaseGate').designFingerprint(project))
    }
  };
}

function buildTurnkeyOverview(project = {}) {
  const readiness = evaluateReleaseReadiness(project);
  const bom = auditBom(project);
  const validation = validationSummary(project);
  return {
    schema_version: 1,
    project_id: project.project_id || null,
    stage: projectStage(project),
    status: project.status || null,
    updated_at: project.updated_at || null,
    revision: readiness.release_revision,
    production_ready: readiness.production_ready,
    readiness_status: readiness.status,
    blockers: readiness.blockers,
    counts: {
      history: project.history?.length || 0,
      bom_items: project.bom?.line_items?.length || project.bom?.items?.length || 0,
      schematic_components: project.schematic?.components?.length || 0,
      pcb_placements: project.pcb?.placements?.length || project.pcb?.placedComponents?.length || 0,
      reviewers_required: readiness.required_review_roles.length,
      reviewers_recorded: Object.keys(project.release_signoff || {}).length
    },
    validation,
    bom: {
      verified: bom.verified,
      status: bom.status,
      blockers: bom.blockers,
      warnings: bom.warnings
    },
    evidence: project.release_evidence || {},
    exports: {
      json: `/api/agents/projects/${project.project_id}/export`,
      kicad: `/api/agents/projects/${project.project_id}/kicad`,
      schematic: `/api/agents/projects/${project.project_id}/kicad.sch`,
      pcb: `/api/agents/projects/${project.project_id}/kicad.pcb`,
      enclosure_stl: `/api/agents/projects/${project.project_id}/enclosure.stl`,
      release_package: `/api/agents/projects/${project.project_id}/release-package`
    },
    note: 'Turnkey control status only. A production-ready result requires current evidence and qualified human approvals; this endpoint never certifies a product.'
  };
}

function buildReleaseManifest(project = {}, overview = buildTurnkeyOverview(project)) {
  const files = [
    '00_Project/project.json',
    '00_Project/turnkey-overview.json',
    '00_Project/release-readiness.json',
    '01_Design/kicad_schematic.kicad_sch',
    '01_Design/kicad_board.kicad_pcb',
    '01_Design/netlist.json',
    '02_BOM/bom.json',
    '02_BOM/bom-audit.json',
    '03_Simulation/spice-validation.json',
    '04_Release/README.md'
  ];
  return {
    schema_version: 1,
    package_type: 'circuitflow-turnkey-release-candidate',
    project_id: project.project_id || null,
    design_revision: overview.revision,
    generated_at: new Date().toISOString(),
    production_ready: overview.production_ready,
    readiness_status: overview.readiness_status,
    files,
    file_count: files.length,
    manifest_sha256: sha256(JSON.stringify({ project_id: project.project_id, revision: overview.revision, files }))
  };
}

module.exports = { projectStage, validationSummary, buildTurnkeyOverview, buildReleaseManifest, sha256 };

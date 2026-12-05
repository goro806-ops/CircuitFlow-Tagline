'use strict';

const assert = require('assert');
const { buildTurnkeyOverview, buildReleaseManifest, projectStage } = require('../src/agents/turnkey');

function runTests() {
  const project = {
    project_id: 'turnkey-fixture',
    status: 'in_progress',
    bom: { line_items: [{ ref: 'R1' }] },
    schematic: { components: [{ ref: 'U1' }] },
    pcb: { placements: [{ ref: 'U1' }] },
    history: [{ action: 'created' }]
  };
  const overview = buildTurnkeyOverview(project);
  assert.strictEqual(projectStage(project), 'design_generated');
  assert.strictEqual(overview.project_id, 'turnkey-fixture');
  assert.strictEqual(overview.production_ready, false);
  assert.ok(Array.isArray(overview.blockers));
  assert.strictEqual(overview.counts.bom_items, 1);
  assert.ok(overview.exports.release_package.endsWith('/release-package'));
  const manifest = buildReleaseManifest(project, overview);
  assert.strictEqual(manifest.package_type, 'circuitflow-turnkey-release-candidate');
  assert.strictEqual(manifest.project_id, 'turnkey-fixture');
  assert.match(manifest.manifest_sha256, /^[a-f0-9]{64}$/);
  assert.ok(manifest.files.includes('00_Project/turnkey-overview.json'));
  console.log('Turnkey overview and release manifest checks passed.');
}

if (require.main === module) runTests();
module.exports = { runTests };

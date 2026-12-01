const assert = require('assert');
const { auditBom, auditPartConsistency } = require('../src/agents/bomVerification');

const blocked = auditBom({
  bom: { line_items: [{ ref: 'U1', category: 'Power', mpn: 'TBD', package: 'Module' }] }
});
assert.strictEqual(blocked.verified, false);
assert.strictEqual(blocked.status, 'BLOCKED');
assert.ok(blocked.blockers.some(item => item.includes('exact manufacturer part number')));
assert.ok(blocked.blockers.some(item => item.includes('ratings or rating evidence')));

const verified = auditBom({
  bom: { line_items: [{
    ref: 'U1',
    category: 'Power',
    manufacturer: 'Example Semiconductor',
    mpn: 'EX-1234',
    datasheet_url: 'https://vendor.example/EX-1234.pdf',
    package: 'QFN-16',
    footprint: 'Vendor:QFN-16_3x3mm_P0.5mm',
    lifecycle_status: 'active',
    verification_evidence_id: 'BOM-001',
    ratings: { vin_max: '6V' },
    spice_model: {
      id: 'example-ex-1234',
      source_url: 'https://vendor.example/models/ex-1234.lib',
      license_status: 'private-vendor-license-recorded',
      pin_map_verified: true
    }
  }] }
});
assert.strictEqual(verified.verified, true);
assert.strictEqual(verified.status, 'PASS');
assert.strictEqual(verified.blocked_count, 0);

const merged = auditBom({
  bom: { line_items: [{ ref: 'U1', manufacturer: 'Example Semiconductor', mpn: 'EX-1234', datasheet_url: 'https://vendor.example/ds.pdf', package: 'QFN', footprint: 'Vendor:QFN', lifecycle_status: 'active', verification_evidence_id: 'BOM-002' }] },
  schematic: { components: [{ ref: 'U1', category: 'MCU', pins: { power: ['VDD'] } }] }
});
assert.strictEqual(merged.component_count, 1);
assert.strictEqual(merged.components[0].category, 'MCU');

const inconsistent = auditPartConsistency({
  bom: { line_items: [{ ref: 'U1', mpn: 'ABC-123', footprint: 'Vendor:QFN-16' }] },
  schematic: { components: [{
    ref: 'U1', mpn: 'ABC-124', footprint: 'Vendor:QFN-20',
    symbol_library_id: 'Vendor:MCU', symbol_name: 'ABC-124',
    pin_map_verified: false, footprint_verified: false
  }] }
});
assert.strictEqual(inconsistent.verified, false);
assert.ok(inconsistent.blockers.some(item => item.includes('manufacturer part numbers do not match')));
assert.ok(inconsistent.blockers.some(item => item.includes('footprints do not match')));
assert.ok(inconsistent.blockers.some(item => item.includes('pin-map verification')));

const consistent = auditPartConsistency({
  bom: { line_items: [{ ref: 'U1', mpn: 'ABC-123', footprint: 'Vendor:QFN-16' }] },
  schematic: { components: [{
    ref: 'U1', mpn: 'ABC-123', footprint: 'Vendor:QFN-16',
    symbol_library_id: 'Vendor:MCU', symbol_name: 'ABC-123',
    pin_map_verified: true, footprint_verified: true
  }] }
});
assert.strictEqual(consistent.verified, true);

console.log('BOM manufacturer-part verification tests passed.');

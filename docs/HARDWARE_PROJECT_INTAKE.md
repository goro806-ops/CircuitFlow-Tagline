# Hardware Project Intake

Use this document to start a real CircuitFlow hardware project. Automated platform readiness does not replace product-specific engineering evidence or human approval.

## 1. Product identity and intended use

- Project name:
- Product revision:
- Owner:
- Intended users:
- Intended markets and countries:
- Indoor/outdoor and environmental conditions:
- Safety-critical functions or foreseeable misuse:
- Target production quantity and manufacturing location:

## 2. Requirements

- Input power source and range:
- Battery chemistry, capacity, charger, and protection requirements:
- Maximum current and peak load:
- Required rails and tolerances:
- Operating temperature and storage temperature:
- Interfaces and protocols:
- Wireless radios and frequencies:
- Mechanical envelope and mounting constraints:
- Reliability, lifetime, and ingress requirements:
- Applicable standards or certifications:

Attach or link the approved product requirements specification.

## 3. Design files

Provide immutable or versioned paths for:

- KiCad project, schematic, PCB, and libraries
- BOM with manufacturer part numbers, approved alternates, lifecycle status, and quantities
- Netlist or connectivity export
- Mechanical CAD, board outline, enclosure constraints, and keep-outs
- Firmware repository, target commit, build instructions, and binary checksum
- Manufacturing drawings and assembly notes

Every part in the BOM must match its schematic reference, manufacturer part number, symbol identity, footprint, and pin map.

## 4. Simulation inputs

For every power-critical or safety-relevant component, record:

- Vendor and exact model revision
- Source URL or supplier document identifier
- License or redistribution constraints
- Model checksum
- Temperature and tolerance limits
- Testbench file and expected acceptance limits

Required simulations normally include startup, shutdown, load transient, short-circuit or protection behavior, battery extremes, thermal stress, and worst-case component tolerances.

## 5. Automated validation plan

Define the required passing checks before running them:

- KiCad ERC:
- KiCad DRC:
- Schematic-to-PCB consistency:
- BOM-to-KiCad consistency:
- Manufacturer-part verification:
- SPICE testbench suite:
- Thermal/current margin:
- Firmware hardware-interface checks:
- Manufacturing-rule checks:
- Release evidence requirements:

Record failures, waivers, corrective actions, and approving reviewers. Do not mark a failure as approved without a real human decision.

## 6. Prototype and laboratory evidence

For each prototype, record serial number, board revision, firmware revision, equipment IDs, calibration status, operator, date, test conditions, raw data location, and result.

Minimum bring-up evidence should cover:

- Power-rail voltage and ripple
- Inrush and steady-state current
- Thermal measurements under representative and worst-case load
- Reset, clock, and communication behavior
- Sensor, actuator, and radio operation
- Charging, battery protection, and fault behavior where applicable
- Mechanical fit and environmental exposure
- EMC pre-compliance observations

Simulation results must not substitute for required physical measurements.

## 7. Human and regulatory sign-off

Required reviewers depend on the product, but may include:

- Electrical engineering
- Firmware engineering
- Mechanical engineering
- Manufacturing/DFM
- Test and reliability engineering
- EMC/EMI specialist
- Battery-safety specialist
- Regulatory/compliance representative
- Supply-chain owner

Each approval must identify the person, role, scope, evidence reviewed, decision, date, and release revision. CircuitFlow must never fabricate an approval.

## 8. Release package acceptance

A production release may proceed only when:

- Automated gates pass or have documented human dispositions.
- Real vendor models and simulation provenance are present where required.
- Prototype measurements pass their defined limits.
- BOM, schematic, PCB, firmware, and manufacturing data are revision-consistent.
- Safety, EMC, battery, regulatory, and manufacturing reviews are complete where applicable.
- Human approvals are recorded for the exact release revision.
- The immutable release package and fingerprint are generated.
- A pilot build and manufacturing test plan are approved.

## 9. Intake completion checklist

- [ ] Product requirements attached
- [ ] Intended use and markets defined
- [ ] Safety and regulatory scope identified
- [ ] KiCad source files attached
- [ ] BOM and manufacturer-part data attached
- [ ] Mechanical constraints attached
- [ ] Firmware revision identified
- [ ] SPICE model provenance collected
- [ ] Validation limits defined
- [ ] Prototype plan defined
- [ ] Human reviewers assigned
- [ ] Release acceptance criteria approved

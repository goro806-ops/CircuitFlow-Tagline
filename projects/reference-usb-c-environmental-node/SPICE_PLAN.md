# SPICE Validation Plan

Status: vendor-model validation is now configured but remains `REVIEW_REQUIRED`. The first run uses the official Texas Instruments TLV75533P unencrypted PSpice transient model. GitHub Actions downloads the model at runtime, verifies both archive and model SHA-256 digests, runs the deck, and stores the simulator output as an artifact. The model file is intentionally not committed to Git.

## Testbench scope

The reproducible deck is `tlv75533p-vendor-model.cir`. It models `USB_VBUS_5V -> C1 -> TLV75533P -> C2 -> 3V3_LOAD` with a 100 mA nominal load and a 0-to-150 mA load step. The model subcircuit pin order is `EN, GND, VIN, VOUT, NC`.

The physical DBV SOT-23-5 package pin map is different and must not be confused with the model order: `pin 1=IN, pin 2=GND, pin 3=EN, pin 4=NC, pin 5=OUT`. This mapping comes from the TI TLV755P datasheet and is recorded in `project.json`. The KiCad symbol and footprint are still unverified.

The input sweep shall cover the intended 5 V operating range and include a low-input corner that remains within the LDO operating specification. The transient test shall record minimum and maximum 3.3 V, settling time, input current, and regulator dissipation. A short-circuit test shall be treated as a protection characterization, not as proof of safe unlimited operation.

## Initial acceptance limits

- Steady-state `+3V3`: 3.135 V to 3.465 V.
- Load transient: no excursion outside the same band after the defined measurement window.
- Input current: record the simulated value and compare it with prototype measurement.
- Regulator junction estimate: below the selected package and project thermal limit.
- Startup: monotonic rise with no repeated restart under the nominal load.
- Evidence: simulator version, model source, model checksum, netlist, raw output, plots, and reviewer disposition.

These limits are project acceptance criteria, not a certification claim. They must be reviewed against the final schematic, component tolerances, temperature range, and PCB thermal design.

## Model provenance

- Vendor: Texas Instruments.
- Exact part: TLV75533P.
- Official archive: `https://www.ti.com/lit/zip/SBVM831`.
- Archive SHA-256: `2792e5695c960b7823bf63bb137a50e28abbce25979031886d901036fcadb0d6`.
- Extracted model: `TLV75533P_TRANS.lib`.
- Extracted model SHA-256: `965b1877f574dab28e6e0a3ee9098a75325cf104ddf7cd103cf6307c2a918d34`.
- Dialect: PSpice transient model. ngspice 42 and 45.2 require the documented `.spiceinit` setting `set ngbehavior=ps` for this model's PSpice behavioral expressions; CI enables that setting explicitly and does not modify the vendor file.

TI states that this model includes startup behavior, line transients, load transients, current limit, and current foldback. TI also states that quiescent current, noise characteristics, and temperature effects are not modeled. Those limitations prevent the model from being treated as a complete sign-off or thermal certification result.

Passive models must include capacitor DC-bias assumptions and resistor tolerances. The USB-C connector and BME280 are not normally modeled as active power devices; their electrical effects must be represented by documented parasitics or measured values where relevant.

## Required follow-up

After the schematic exists, run the CircuitFlow SPICE provenance gate. Do not promote the result to release evidence while the model is not privately ingested, the ngspice run has not converged, or the design uses unreviewed pin assignments. Correlate the simulation with measured startup, ripple, load transient, and thermal data from a real prototype. A qualified human reviewer must disposition the vendor-model limitations before any release decision.

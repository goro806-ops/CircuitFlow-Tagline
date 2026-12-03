# SPICE Validation Plan

Status: planning artifact. The first run must use vendor models where available and record model provenance and checksums. A behavioral model or analytical estimate is not equivalent to a vendor-validated result.

## Testbench scope

The power-path testbench is `USB_VBUS_5V -> C1 -> TLV75533P -> C2 -> 3V3_LOAD`. The load is a controlled current sink representing the STM32G031K8T6, BME280, pull-ups, and test header. Add a 100 mA steady-state case and a 0-to-150 mA load transient case.

The input sweep shall cover the intended 5 V operating range and include a low-input corner that remains within the LDO operating specification. The transient test shall record minimum and maximum 3.3 V, settling time, input current, and regulator dissipation. A short-circuit test shall be treated as a protection characterization, not as proof of safe unlimited operation.

## Initial acceptance limits

- Steady-state `+3V3`: 3.135 V to 3.465 V.
- Load transient: no excursion outside the same band after the defined measurement window.
- Input current: record the simulated value and compare it with prototype measurement.
- Regulator junction estimate: below the selected package and project thermal limit.
- Startup: monotonic rise with no repeated restart under the nominal load.
- Evidence: simulator version, model source, model checksum, netlist, raw output, plots, and reviewer disposition.

These limits are project acceptance criteria, not a certification claim. They must be reviewed against the final schematic, component tolerances, temperature range, and PCB thermal design.

## Required model provenance

The TLV755P model must come from the manufacturer or an approved model source and be tied to the exact TLV75533P variant where possible. Passive models must include capacitor DC-bias assumptions and resistor tolerances. The USB-C connector and BME280 are not normally modeled as active power devices; their electrical effects must be represented by documented parasitics or measured values where relevant.

## Required follow-up

After the schematic exists, run the CircuitFlow SPICE provenance gate. Do not promote the result to release evidence while the design uses analytical estimates, placeholder models, or unreviewed pin assignments. Correlate the simulation with measured startup, ripple, load transient, and thermal data from a real prototype.

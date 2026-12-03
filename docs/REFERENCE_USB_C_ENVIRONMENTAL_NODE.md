# Reference Project: USB-C Environmental Sensor Node

**Status: engineering reference only — not approved for manufacture or safety-critical use.**

This project is the first concrete validation target for CircuitFlow. It is intentionally low-voltage, USB-C powered, and battery-free so the platform can exercise BOM, KiCad, SPICE, and release gates without inventing battery or mains-safety approvals.

## Product definition

The node accepts 5 V USB-C power, regulates it to 3.3 V, measures temperature, relative humidity, and barometric pressure, and exposes the sensor over I²C to a small embedded controller. The first revision is intended for indoor environmental monitoring and engineering evaluation. It does not include a battery, mains connection, radio, medical function, alarm function, or life-safety function.

The initial electrical limits are 5 V nominal USB input, 3.3 V logic, 100 mA maximum continuous 3.3 V load, and 150 mA maximum transient load. The design target is -20 °C to +60 °C ambient for the assembled node. These are project assumptions and must be approved or changed before a real product release.

## Provisional architecture

USB-C VBUS feeds input protection and a 3.3 V LDO. The USB-C receptacle is configured as a power sink with 5.1 kΩ pull-down resistors on CC1 and CC2. The MCU communicates with the BME280 over I²C at no more than 400 kHz in the first revision. SWD is provided for firmware loading and measurement access.

The TLV75533P is selected as the first power model. TI specifies a 1.45 V to 5.5 V input range, 500 mA output capability, 1 µF minimum input and output capacitors, integrated current limit, thermal shutdown, and a 3.3 V dropout specification suitable for a 5 V-to-3.3 V rail at the stated load [1]. The design still requires a thermal calculation and measured ripple/current results.

The STM32G031K8T6 is selected as the controller. ST specifies up to 64 MHz CPU operation, 1.7 V to 3.6 V standard operating voltage, I²C and SPI peripherals, and 64 KB flash / 8 KB SRAM for the relevant device family [2]. The firmware pin map and exact package symbol/footprint must be verified against the selected orderable part before release.

The BME280 is selected as the environmental sensor. Bosch specifies 1.71 V to 3.6 V VDD, 1.2 V to 3.6 V VDDIO, I²C up to 3.4 MHz, SPI up to 10 MHz, and an operating range of -40 °C to +85 °C [3]. The first validation target uses I²C, local 100 nF decoupling, and the default address configuration.

The Molex 1054500101 is the provisional USB-C receptacle [4]. Its exact footprint, mechanical keep-outs, shell grounding, and board-edge constraints must be verified from the manufacturer drawing before KiCad release.

## Provisional BOM

| Ref | Function | Manufacturer | Manufacturer part number | Status |
| --- | --- | --- | --- | --- |
| J1 | USB-C receptacle | Molex | 1054500101 | Provisional; verify drawing and footprint |
| U1 | 3.3 V LDO | Texas Instruments | TLV75533PDBVR | Datasheet-backed selection |
| U2 | MCU | STMicroelectronics | STM32G031K8T6 | Datasheet-backed family; verify exact package data |
| U3 | Temperature/humidity/pressure sensor | Bosch Sensortec | BME280, SPN 0 273 141 185 | Datasheet-backed selection; verify AVL/orderable package |
| D1 | USB/CC ESD protection | Texas Instruments | TPD1E05U06DPYTG4 | Provisional; confirm protection topology |
| R1, R2 | USB-C CC pull-downs | Yageo | RC0402FR-075K1L | Provisional passive; verify availability and tolerance |
| R3, R4 | I²C pull-ups | Yageo | RC0402FR-0710KL | Provisional passive; calculate bus rise time |
| C1 | LDO input capacitor | Murata | GRM155R61A105KE15D | Provisional passive; verify DC-bias derating |
| C2 | LDO output capacitor | Murata | GRM155R61A105KE15D | Provisional passive; verify DC-bias derating |
| C3, C4 | MCU/sensor decoupling | Murata | GRM155R71C104KA01D | Provisional passive; verify package and voltage rating |

The BOM is intentionally marked provisional. It is not yet a release BOM because distributor availability, lifecycle, approved alternates, exact KiCad library identities, and footprint land patterns have not been independently audited.

## Validation plan

The first automated run must check that every BOM reference exists in the schematic, every manufacturer part number matches the intended symbol and footprint, the MCU and sensor I²C pins have an approved pin map, the USB-C CC resistors are present, and no schematic part lacks a BOM line.

KiCad ERC/DRC must be run with the actual schematic and board files. The board must include USB-C mechanical keep-outs, ESD return paths, decoupling placement, an accessible SWD header, and explicit net classes. A production claim must remain blocked until the exact connector drawing and footprints are approved.

The initial ngspice testbench should model the 5 V input, TLV75533P supply path, input/output capacitors, a 100 mA continuous load, a 150 mA transient load, and a short-circuit/current-limit case. Acceptance limits are 3.3 V rail within ±5% in steady state, no loss of regulation during the defined transient, and junction/board temperature within the component and project limits. These are engineering limits, not vendor guarantees.

Prototype evidence must measure input current, 3.3 V rail voltage and ripple, startup behavior, load transient response, MCU programming, I²C communication, sensor self-test, and thermal behavior. Human reviewers must approve the schematic, PCB, BOM, simulation evidence, prototype results, and any deviations before a release gate can pass.

## Explicit exclusions

This reference project does not claim USB-IF certification, EMC compliance, electrical-safety certification, environmental qualification, production readiness, or suitability for medical, automotive, outdoor, battery-powered, or safety-critical use. Those claims require additional requirements, testing, and qualified human approval.

## References

[1]: https://www.ti.com/lit/ds/symlink/tlv755p.pdf "Texas Instruments TLV755P datasheet"
[2]: https://www.st.com/resource/en/datasheet/stm32g031c6.pdf "STMicroelectronics STM32G031x4/x6/x8 datasheet"
[3]: https://www.bosch-sensortec.com/media/boschsensortec/downloads/datasheets/bst-bme280-ds002.pdf "Bosch Sensortec BME280 datasheet"
[4]: https://www.molex.com/en-us/products/part-detail/1054500101 "Molex 1054500101 USB Type-C receptacle"

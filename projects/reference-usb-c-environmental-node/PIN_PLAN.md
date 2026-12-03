# Reference Node Pin and Net Plan

Status: provisional engineering input. This document is not a final schematic or approved pin map.

## Power nets

- `USB_VBUS_5V`: J1 VBUS pins, C1, U1 VIN, and the input side of the ESD/protection network.
- `+3V3`: U1 VOUT, C2, U2 VDD/VDDA, U3 VDD/VDDIO, and I²C pull-ups.
- `GND`: J1 shield strategy and ground pins for U1, U2, U3, C1-C4, D1, and J2. The shield-to-ground decision requires EMC review.

## USB-C sink configuration

- CC1: J1 CC1 to R1, then R1 to GND.
- CC2: J1 CC2 to R2, then R2 to GND.
- USB data pairs: not populated in revision A; route only if a future firmware update requires USB data.
- VBUS: protected and decoupled before U1.

The exact J1 pin numbering and mechanical footprint must be checked against the Molex drawing before schematic approval.

## MCU assignment

The STM32G031K8T6 assignment is provisional and must be checked against the exact package symbol:

- I²C1_SCL: MCU pin selected from the package alternate-function table; assign to U3 SCK/SCL.
- I²C1_SDA: MCU pin selected from the package alternate-function table; assign to U3 SDI/SDA.
- SWDIO: J2 SWDIO.
- SWCLK: J2 SWCLK.
- NRST: J2 NRST with the required reset network.
- UART_TX/UART_RX: optional debug header pins, not connected to the USB-C data pins in revision A.
- Unused GPIOs: mark no-connect or assign test points explicitly; do not leave ambiguous pins in the schematic.

## BME280 connection

- U3 VDD: `+3V3`.
- U3 VDDIO: `+3V3`.
- U3 GND pins: `GND`.
- U3 CSB: `+3V3` for I²C mode.
- U3 SDO: `GND` for the default I²C address; verify this choice against the final sensor part.
- U3 SDI/SDA: MCU I²C SDA with R3 pull-up to `+3V3`.
- U3 SCK/SCL: MCU I²C SCL with R4 pull-up to `+3V3`.

## Required approval checks

Before KiCad release, approve the exact MCU alternate-function pins, BME280 package and address wiring, USB-C receptacle pin mapping, SWD header orientation, reset circuit, ESD return path, and all unconnected-pin markings. The BOM-to-KiCad gate must reject any mismatch.

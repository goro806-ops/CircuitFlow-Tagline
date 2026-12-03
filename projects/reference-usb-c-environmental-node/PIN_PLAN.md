# Reference Node Pin and Net Plan

Status: source-backed engineering input, not a final schematic or approved pin map. The manifest now records numeric package pins for the MCU, but `pin_map_verified` remains false until the exact KiCad symbol, package orientation, and full schematic connectivity are reviewed.

## Power nets

- `USB_VBUS_5V`: J1 VBUS pins, C1, U1 IN and EN.
- `+3V3`: U1 OUT, STM32G031K8T6 VDD/VDDA, BME280 VDD/VDDIO, and I²C pull-ups.
- `GND`: J1 shield strategy and ground pins for U1, U2, U3, C1-C4, D1, and J2. The shield-to-ground decision requires EMC review.

## USB-C sink configuration

- CC1: J1 CC1 to R1, then R1 to GND.
- CC2: J1 CC2 to R2, then R2 to GND.
- USB data pairs: not populated in revision A; route only if a future firmware update requires USB data.
- VBUS: protected and decoupled before U1.

The exact J1 pin numbering and mechanical footprint must be checked against the Molex drawing before schematic approval.

## MCU assignment

The selected MCU is STM32G031K8T6 in the LQFP-32 package. The following package pins and alternate functions are sourced from the official ST datasheet:

- Pin 4, VDD/VDDA: `+3V3`.
- Pin 5, VSS/VSSA: `GND`.
- Pin 6, PF2-NRST: `NRST` with the required reset network.
- Pin 19, PA9 / I2C1_SCL: `I2C_SCL`.
- Pin 21, PA10 / I2C1_SDA: `I2C_SDA`.
- Pin 24, PA13 / SWDIO: `SWDIO`.
- Pin 25, PA14-BOOT0 / SWCLK: `SWCLK`.

UART_TX/UART_RX are not assigned in revision A. Unused GPIOs must be marked no-connect or assigned test points explicitly; they must not remain ambiguous in the final schematic.

## BME280 connection

The BME280 package pin assignments are sourced from the official Bosch datasheet:

- Pin 1, GND: `GND`.
- Pin 2, CSB: `+3V3` to select I²C mode.
- Pin 3, SDI/SDA: `I2C_SDA` with R3 pull-up to `+3V3`.
- Pin 4, SCK/SCL: `I2C_SCL` with R4 pull-up to `+3V3`.
- Pin 5, SDO: `GND` for the default I²C address 0x76; confirm this choice against the purchased sensor.
- Pin 6, VDDIO: `+3V3`.
- Pin 7, GND: `GND`.
- Pin 8, VDD: `+3V3`.

## Required approval checks

Before KiCad release, approve the exact MCU and sensor library symbols, package orientations, verified footprints, USB-C receptacle pin mapping, SWD header orientation, reset circuit, ESD return path, and all unconnected-pin markings. The BOM-to-KiCad gate must reject any mismatch.

## Sources

- STMicroelectronics, [STM32G031x4/x6/x8 datasheet](https://www.st.com/resource/en/datasheet/stm32g031c6.pdf), Figures 7 and Table 12-13.
- Bosch Sensortec, [BME280 datasheet](https://www.bosch-sensortec.com/media/boschsensortec/downloads/datasheets/bst-bme280-ds002.pdf), Section 7.1 and Table 35.

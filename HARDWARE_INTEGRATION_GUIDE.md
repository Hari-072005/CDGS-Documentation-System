# Continuous Documentation Generation System (CDGS)
## ESP32 Hardware Integration & Circuit Guide

This document provides complete instructions for connecting, flashing, wiring, and testing the physical hardware status indicator for the **Continuous Documentation Generation System (CDGS)**.

---

### 1. Hardware Bill of Materials (BOM)

| # | Component | Quantity | Specification / Role |
|---|---|---|---|
| 1 | **ESP32 Dev Module** | 1 | 30-pin or 38-pin NodeMCU ESP-WROOM-32 with micro-USB / Type-C port |
| 2 | **Green LED** | 1 | 5mm or 3mm (Documentation Generation SUCCESS indicator) |
| 3 | **Red LED** | 1 | 5mm or 3mm (Documentation Generation ERROR indicator) |
| 4 | **Buzzer** | 1 | 3.3V active buzzer (5V compatible with 3.3V logic high) |
| 5 | **Resistors** | 2 | 220Ω current-limiting resistors (1/4W) |
| 6 | **Breadboard** | 1 | Standard half-size or full-size solderless breadboard |
| 7 | **Jumper Wires** | 6 | Male-to-Male (M-M) jumper wires |
| 8 | **USB Cable** | 1 | High-quality USB data cable (capable of serial data transmission) |

---

### 2. GPIO Pin Configuration

| Hardware Component | ESP32 GPIO Pin | Connection Details | Resistor Required |
|---|---|---|---|
| **Green LED Anode (+)** | **GPIO 2** | Long leg connected to GPIO 2 through resistor | 220Ω in series |
| **Green LED Cathode (-)** | **GND** | Short leg connected directly to Ground rail | None |
| **Red LED Anode (+)** | **GPIO 4** | Long leg connected to GPIO 4 through resistor | 220Ω in series |
| **Red LED Cathode (-)** | **GND** | Short leg connected directly to Ground rail | None |
| **Buzzer Positive (+)** | **GPIO 22** | Positive terminal (marked `+` or long pin) to GPIO 22 | Direct (3.3V active) |
| **Buzzer Negative (-)** | **GND** | Negative terminal to Ground rail | None |

> [!IMPORTANT]
> **Strict Pin Restrictions:**
> - GPIO 25, GPIO 26, and GPIO 27 are **NOT USED**.
> - GPIO 2 is a bootstrapping strapping pin on some ESP32 boards. The 220Ω resistor to ground allows clean bootup without holding the pin in an illegal flashing state.
> - An active buzzer is used (emits sound upon receiving `HIGH`).

---

### 3. Circuit Schematic & Breadboard Connections

```text
                       +------------------------+
                       |    ESP32 DEV MODULE    |
                       |                        |
                       |                 GPIO 2 |----[ 220Ω ]---->| (Anode) Green LED (Cathode) ----+
                       |                        |                                                   |
                       |                 GPIO 4 |----[ 220Ω ]---->| (Anode)  Red LED  (Cathode) ----+
                       |                        |                                                   |
                       |                GPIO 22 |----------------> (+) Active Buzzer (-) -----------+
                       |                        |                                                   |
                       |                    GND |---------------------------------------------------+
                       +------------------------+
```

#### Step-by-Step Wiring Sequence:
1. **Power Off:** Ensure the ESP32 is unplugged from the computer while placing components.
2. **Mount ESP32:** Insert the ESP32 module across the center divider of the breadboard.
3. **Common Ground:** Connect an ESP32 `GND` pin to the blue negative (`-`) bus rail on the breadboard.
4. **Green LED (GPIO 2):**
   - Insert the Green LED into the breadboard.
   - Connect the shorter leg (Cathode) to the `GND` rail.
   - Connect one leg of a 220Ω resistor to the longer leg (Anode).
   - Connect the other leg of the resistor to **GPIO 2** on the ESP32 with a jumper wire.
5. **Red LED (GPIO 4):**
   - Insert the Red LED into the breadboard.
   - Connect the shorter leg (Cathode) to the `GND` rail.
   - Connect one leg of a 220Ω resistor to the longer leg (Anode).
   - Connect the other leg of the resistor to **GPIO 4** on the ESP32 with a jumper wire.
6. **Buzzer (GPIO 22):**
   - Connect the negative (`-`) pin of the buzzer to the `GND` rail.
   - Connect the positive (`+`) pin of the buzzer to **GPIO 22** on the ESP32.

---

### 4. ESP32 Arduino Firmware Setup & Flashing

The firmware is located in `CDGS_ESP32.ino` (and `hardware/CDGS_ESP32/CDGS_ESP32.ino`).

#### Flashing Instructions:
1. Install the [Arduino IDE](https://www.arduino.cc/en/software) (version 2.x recommended).
2. Install the **ESP32 Board Package**:
   - Open **File → Preferences**.
   - Add this URL to *Additional Boards Manager URLs*:  
     `https://raw.githubusercontent.com/espressif/arduino-esp32/gh-pages/package_esp32_index.json`
   - Open **Tools → Board → Boards Manager**, search for `esp32` by Espressif Systems, and click **Install**.
3. Open `CDGS_ESP32.ino` in Arduino IDE.
4. In **Tools → Board**, select **ESP32 Dev Module**.
5. Connect your ESP32 to your PC using the USB data cable.
6. In **Tools → Port**, select the corresponding COM port (e.g., `COM3`, `COM4` on Windows or `/dev/ttyUSB0` on Linux/macOS).
7. In **Tools → Upload Speed**, select `115200` (or `921600`).
8. Click the **Upload** button (arrow icon). If your board requires it, hold down the `BOOT` button on the ESP32 when the terminal says `Connecting...`, then release once writing starts.
9. Upon completion, the board reboots and transmits:
   ```text
   CDGS_HARDWARE_READY
   ```

---

### 5. Web Serial Communication Protocol

The frontend communicates with the ESP32 directly via the browser's Web Serial API (`navigator.serial`) at **115200 baud**.

| Command (Frontend → ESP32) | Hardware Action | Acknowledgement (ESP32 → Frontend) |
|---|---|---|
| `IDLE` | Green LED: OFF<br>Red LED: OFF<br>Buzzer: OFF | `IDLE_ACK` |
| `SUCCESS` | Green LED: **ON**<br>Red LED: OFF<br>Buzzer: **1 short beep** (200ms) | `SUCCESS_ACK` |
| `ERROR` | Green LED: OFF<br>Red LED: **ON**<br>Buzzer: **3 short beeps** (200ms ON / 200ms OFF) | `ERROR_ACK` |
| *(On Boot / Reset)* | All outputs initialized to LOW (idle) | `CDGS_HARDWARE_READY` |

---

### 6. Verification and Step-by-Step Testing

#### Test 1: Hardware Connection
1. Open Google Chrome or Microsoft Edge.
2. Navigate to your local CDGS dashboard (`http://localhost:5173/dashboard`) or live website (`https://cdgs.netlify.app/dashboard`).
3. Locate the **Hardware Integration – ESP32** card.
4. Click **[ Connect ESP32 ]**.
5. A browser permission popup will appear. Select your ESP32 device (e.g. `CP2102 USB to UART Bridge Controller` or `CH340`) and click **Connect**.
6. The dashboard status updates to:
   ```text
   Status: CONNECTED (115200)
   Last Response: CDGS_HARDWARE_READY (or IDLE_ACK)
   ```

#### Test 2: Success Signal Verification
1. Click the **[ Test Success ]** button in the dashboard.
2. **Expected Physical Result:**
   - Green LED turns **ON**.
   - Red LED remains **OFF**.
   - Buzzer produces **one short 200ms beep**.
   - The dashboard displays `Last Response: SUCCESS_ACK`.
   - Green LED status card on dashboard shows **ON**.

#### Test 3: Error Signal Verification
1. Click the **[ Test Error ]** button in the dashboard.
2. **Expected Physical Result:**
   - Green LED turns **OFF**.
   - Red LED turns **ON**.
   - Buzzer produces **three distinct 200ms beeps**.
   - The dashboard displays `Last Response: ERROR_ACK`.
   - Red LED status card on dashboard shows **ON**.

#### Test 4: Idle Signal Verification
1. Click the **[ Reset Hardware ]** button in the dashboard.
2. **Expected Physical Result:**
   - Both Green and Red LEDs turn **OFF**.
   - Buzzer remains silent.
   - The dashboard displays `Last Response: IDLE_ACK`.
   - Dashboard status cards display both LEDs as **OFF**.

#### Test 5: End-to-End Documentation Generation Integration
1. Keep the ESP32 connected via USB.
2. Navigate to **Repositories** and open a connected repository (e.g., `movie_booking-using-java`).
3. Note the header badge displays `ESP32 Ready` (with live green dot).
4. Click **[ Run Pipeline & Build Docs ]**.
5. **Observed Behavior:**
   - As generation starts, the ESP32 receives `IDLE` (all LEDs turn OFF, indicating pipeline in progress).
   - The backend runs Tree-sitter AST extraction, diagram generation, and AI synthesis.
   - Upon successful generation and publication:
     - The ESP32 receives `SUCCESS`.
     - The **Green LED illuminates** and the **buzzer beeps once**.
     - The web page reloads the newly published documentation artifacts.

---

### 7. Netlify Deployment & HTTPS Requirements

- **HTTPS Requirement:** The browser **Web Serial API** requires a secure context (`HTTPS` or `http://localhost`). The live CDGS Netlify site runs on HTTPS (`https://cdgs.netlify.app/`), which satisfies browser security specifications.
- **Supported Browsers:** Google Chrome, Microsoft Edge, Opera, or Chromium-based browsers version 89+. (Firefox and Safari do not support the Web Serial API by default).
- **Graceful Fallback:** If a user visits on an unsupported browser or does not have an ESP32 connected, CDGS functions normally without throwing errors or halting pipeline builds.

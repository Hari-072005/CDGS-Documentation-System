/*
 * ======================================================================================
 * CDGS_ESP32.ino - Continuous Documentation Generation System (CDGS) Hardware Controller
 * ======================================================================================
 * 
 * Target Microcontroller: ESP32 Dev Module (38-pin or 30-pin)
 * Communication: USB Serial via Web Serial API @ 115200 Baud
 * 
 * Pin Configuration:
 *   - Green LED : GPIO 2  (Active HIGH through 220 Ohm resistor -> GND)
 *   - Red LED   : GPIO 4  (Active HIGH through 220 Ohm resistor -> GND)
 *   - Buzzer    : GPIO 22 (Active 3.3V Buzzer -> GND)
 *   - Ground    : GND
 * 
 * Note: GPIO 25, 26, 27 are strictly excluded.
 * 
 * Required Behavior:
 *   1. Default state (IDLE / Boot):
 *      - Buzzer strictly OFF (GPIO 22 driven LOW).
 *      - Both LEDs OFF (GPIO 2 & GPIO 4 LOW).
 *      - Silent USB connection and dashboard loading.
 *   2. SUCCESS:
 *      - Green LED ON, Red LED OFF.
 *      - Exactly TWO short beeps (200ms on, 150ms off, 200ms on).
 *      - Buzzer immediately switches OFF after 2 beeps (GPIO 22 LOW).
 *      - Green LED remains ON until next operation starts.
 *   3. ERROR / FAILURE:
 *      - Red LED ON, Green LED OFF.
 *      - Exactly THREE short beeps (200ms on, 150ms off, 3 times).
 *      - Buzzer immediately switches OFF after 3 beeps (GPIO 22 LOW).
 *      - Red LED remains ON until next operation starts.
 * 
 * Safety & Reliability:
 *   - Immediate GPIO 22 LOW initialization on boot.
 *   - 100% Non-blocking timing with millis() (zero delay() calls).
 *   - Reliable state machine with beep counter.
 *   - Every beep phase ends with GPIO 22 LOW.
 *   - IDLE command immediately cancels any ongoing beep sequence.
 *   - Deduplication prevents repeated commands from causing continuous sound.
 * ======================================================================================
 */

// Hardware Pin Definitions
const int GREEN_LED_PIN = 2;
const int RED_LED_PIN   = 4;
const int BUZZER_PIN    = 22;

// Beep Timing Constants (milliseconds)
const unsigned long BEEP_ON_TIME  = 200; // 200ms active beep
const unsigned long BEEP_OFF_TIME = 150; // 150ms silent interval between beeps

// Beep State Machine Phases
enum BeepPhase {
  BEEP_PHASE_IDLE = 0,
  BEEP_PHASE_ON   = 1,
  BEEP_PHASE_OFF  = 2
};

// System Operation States
enum SystemState {
  STATE_IDLE    = 0,
  STATE_SUCCESS = 1,
  STATE_ERROR   = 2
};

// State Variables
SystemState currentState     = STATE_IDLE;
BeepPhase   currentBeepPhase = BEEP_PHASE_IDLE;
int         targetBeepCount  = 0;
int         beepsCompleted   = 0;
unsigned long phaseStartTime = 0;

// Non-blocking serial input buffer
String serialBuffer = "";

/**
 * Immediately cancels any active beep sequence and ensures GPIO 22 is driven LOW.
 */
void stopBuzzer() {
  digitalWrite(BUZZER_PIN, LOW);
  currentBeepPhase = BEEP_PHASE_IDLE;
  targetBeepCount  = 0;
  beepsCompleted   = 0;
}

/**
 * Applies the IDLE state:
 * - Cancels any ongoing beeps immediately.
 * - Forces buzzer pin LOW.
 * - Turns both Green and Red LEDs OFF.
 */
void applyIdleState() {
  stopBuzzer();
  digitalWrite(GREEN_LED_PIN, LOW);
  digitalWrite(RED_LED_PIN, LOW);
  currentState = STATE_IDLE;
}

/**
 * Applies the SUCCESS state:
 * - Green LED ON, Red LED OFF.
 * - Starts a controlled sequence of exactly TWO short beeps (200ms each).
 */
void applySuccessState() {
  // If already in SUCCESS state and beeps are finished, avoid re-buzzing
  if (currentState == STATE_SUCCESS && currentBeepPhase == BEEP_PHASE_IDLE) {
    digitalWrite(RED_LED_PIN, LOW);
    digitalWrite(GREEN_LED_PIN, HIGH);
    digitalWrite(BUZZER_PIN, LOW);
    return;
  }

  // Update LEDs
  digitalWrite(RED_LED_PIN, LOW);
  digitalWrite(GREEN_LED_PIN, HIGH);

  // Configure non-blocking 2-beep sequence
  currentState     = STATE_SUCCESS;
  targetBeepCount  = 2;
  beepsCompleted   = 0;
  phaseStartTime   = millis();
  currentBeepPhase = BEEP_PHASE_ON;

  // Turn buzzer ON for first beep
  digitalWrite(BUZZER_PIN, HIGH);
}

/**
 * Applies the ERROR / FAILURE state:
 * - Red LED ON, Green LED OFF.
 * - Starts a controlled sequence of exactly THREE short beeps (200ms each).
 */
void applyErrorState() {
  // If already in ERROR state and beeps are finished, avoid re-buzzing
  if (currentState == STATE_ERROR && currentBeepPhase == BEEP_PHASE_IDLE) {
    digitalWrite(GREEN_LED_PIN, LOW);
    digitalWrite(RED_LED_PIN, HIGH);
    digitalWrite(BUZZER_PIN, LOW);
    return;
  }

  // Update LEDs
  digitalWrite(GREEN_LED_PIN, LOW);
  digitalWrite(RED_LED_PIN, HIGH);

  // Configure non-blocking 3-beep sequence
  currentState     = STATE_ERROR;
  targetBeepCount  = 3;
  beepsCompleted   = 0;
  phaseStartTime   = millis();
  currentBeepPhase = BEEP_PHASE_ON;

  // Turn buzzer ON for first beep
  digitalWrite(BUZZER_PIN, HIGH);
}

/**
 * Non-blocking buzzer state machine updated on every loop iteration.
 * Strictly guarantees buzzer pin is LOW when idle or between beeps.
 */
void updateBuzzer() {
  if (currentBeepPhase == BEEP_PHASE_IDLE) {
    // Failsafe: buzzer must NEVER remain HIGH in idle state
    digitalWrite(BUZZER_PIN, LOW);
    return;
  }

  unsigned long now = millis();

  if (currentBeepPhase == BEEP_PHASE_ON) {
    // Check if active beep duration has elapsed
    if (now - phaseStartTime >= BEEP_ON_TIME) {
      digitalWrite(BUZZER_PIN, LOW); // Turn buzzer OFF immediately
      beepsCompleted++;

      if (beepsCompleted >= targetBeepCount) {
        // Sequence fully finished: return to IDLE phase, buzzer stays LOW
        currentBeepPhase = BEEP_PHASE_IDLE;
        targetBeepCount  = 0;
        beepsCompleted   = 0;
      } else {
        // Transition to inter-beep silent gap
        currentBeepPhase = BEEP_PHASE_OFF;
        phaseStartTime   = now;
      }
    }
  } else if (currentBeepPhase == BEEP_PHASE_OFF) {
    // Check if silent interval between beeps has elapsed
    if (now - phaseStartTime >= BEEP_OFF_TIME) {
      // Start next active beep
      digitalWrite(BUZZER_PIN, HIGH);
      currentBeepPhase = BEEP_PHASE_ON;
      phaseStartTime   = now;
    }
  }
}

/**
 * Dispatches verified serial commands from the Web Serial client.
 */
void handleCommand(const String& cmd) {
  if (cmd == "IDLE") {
    applyIdleState();
    Serial.println("IDLE_ACK");
  } else if (cmd == "SUCCESS") {
    applySuccessState();
    Serial.println("SUCCESS_ACK");
  } else if (cmd == "ERROR") {
    applyErrorState();
    Serial.println("ERROR_ACK");
  }
}

/**
 * Non-blocking serial reader. Consumes characters into buffer and dispatches on newline.
 */
void processSerial() {
  while (Serial.available() > 0) {
    char c = (char)Serial.read();
    if (c == '\n' || c == '\r') {
      serialBuffer.trim();
      if (serialBuffer.length() > 0) {
        handleCommand(serialBuffer);
        serialBuffer = "";
      }
    } else {
      if (serialBuffer.length() < 32) {
        serialBuffer += c;
      }
    }
  }
}

void setup() {
  // CRITICAL: Initialize GPIO 22 to LOW immediately during startup before anything else
  // to prevent any power-on floating voltage from sounding the buzzer
  digitalWrite(BUZZER_PIN, LOW);
  pinMode(BUZZER_PIN, OUTPUT);
  digitalWrite(BUZZER_PIN, LOW);

  // Configure LED pins
  digitalWrite(GREEN_LED_PIN, LOW);
  pinMode(GREEN_LED_PIN, OUTPUT);
  digitalWrite(GREEN_LED_PIN, LOW);

  digitalWrite(RED_LED_PIN, LOW);
  pinMode(RED_LED_PIN, OUTPUT);
  digitalWrite(RED_LED_PIN, LOW);

  // Initialize USB Serial communication at 115200 baud
  Serial.begin(115200);

  // Enforce clean IDLE state (buzzer OFF, LEDs OFF)
  applyIdleState();

  // Send ready broadcast to Web Serial interface
  Serial.println("CDGS_HARDWARE_READY");
}

void loop() {
  // Non-blocking serial command processing
  processSerial();

  // Non-blocking buzzer timing and safety state machine
  updateBuzzer();
}

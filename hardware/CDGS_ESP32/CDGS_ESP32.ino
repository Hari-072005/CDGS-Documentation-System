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
 *   - Buzzer    : GPIO 22 (Active HIGH, 3.3V compatible active buzzer -> GND)
 *   - Ground    : GND
 * 
 * Note: GPIO 25, 26, 27 are strictly excluded.
 * 
 * Serial Protocol:
 *   Incoming Commands:
 *     - "IDLE"    -> Both LEDs OFF, Buzzer OFF. Responds "IDLE_ACK\n"
 *     - "SUCCESS" -> Green LED ON, Red LED OFF, 1 short beep (200ms). Responds "SUCCESS_ACK\n"
 *     - "ERROR"   -> Green LED OFF, Red LED ON, 3 short beeps (200ms on / 200ms off). Responds "ERROR_ACK\n"
 *   Startup Broadcast:
 *     - "CDGS_HARDWARE_READY\n"
 * ======================================================================================
 */

#define GREEN_LED 2
#define RED_LED   4
#define BUZZER    22

void idleSignal() {
  digitalWrite(GREEN_LED, LOW);
  digitalWrite(RED_LED, LOW);
  digitalWrite(BUZZER, LOW);
}

void successSignal() {
  digitalWrite(RED_LED, LOW);
  digitalWrite(GREEN_LED, HIGH);

  // 1 short beep (200ms)
  digitalWrite(BUZZER, HIGH);
  delay(200);
  digitalWrite(BUZZER, LOW);
}

void errorSignal() {
  digitalWrite(GREEN_LED, LOW);
  digitalWrite(RED_LED, HIGH);

  // 3 short beeps (200ms on, 200ms off)
  for (int i = 0; i < 3; i++) {
    digitalWrite(BUZZER, HIGH);
    delay(200);
    digitalWrite(BUZZER, LOW);
    if (i < 2) {
      delay(200);
    }
  }
}

void setup() {
  // Initialize serial communication at 115200 baud
  Serial.begin(115200);

  // Configure output pins
  pinMode(GREEN_LED, OUTPUT);
  pinMode(RED_LED, OUTPUT);
  pinMode(BUZZER, OUTPUT);

  // Initialize to idle state (all OFF)
  idleSignal();

  // Send ready broadcast to Web Serial interface
  Serial.println("CDGS_HARDWARE_READY");
}

void loop() {
  if (Serial.available()) {
    String command = Serial.readStringUntil('\n');
    command.trim();

    if (command == "SUCCESS") {
      successSignal();
      Serial.println("SUCCESS_ACK");
    }
    else if (command == "ERROR") {
      errorSignal();
      Serial.println("ERROR_ACK");
    }
    else if (command == "IDLE") {
      idleSignal();
      Serial.println("IDLE_ACK");
    }
  }
}

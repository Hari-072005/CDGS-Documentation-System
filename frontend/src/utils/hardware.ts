/**
 * ======================================================================================
 * CDGS Web Serial Hardware Utility (ESP32 Integration)
 * ======================================================================================
 * Communicates with the ESP32 microcontroller via Web Serial API over USB @ 115200 baud.
 * 
 * Hardware Signals:
 *   - "IDLE"    -> Green LED OFF, Red LED OFF, Buzzer OFF
 *   - "SUCCESS" -> Green LED ON, Red LED OFF, Buzzer 1 short beep (200ms)
 *   - "ERROR"   -> Green LED OFF, Red LED ON, Buzzer 3 short beeps (200ms on/off)
 * 
 * Expected ACKs:
 *   - CDGS_HARDWARE_READY (boot/initialization)
 *   - SUCCESS_ACK
 *   - ERROR_ACK
 *   - IDLE_ACK
 * ======================================================================================
 */

// Ambient Web Serial API type definitions for TypeScript compatibility
export interface SerialPortOptions {
  baudRate: number
  dataBits?: number
  stopBits?: number
  parity?: 'none' | 'even' | 'odd'
  bufferSize?: number
  flowControl?: 'none' | 'hardware'
}

export interface SerialPort {
  readable: ReadableStream<Uint8Array> | null
  writable: WritableStream<Uint8Array> | null
  open(options: SerialPortOptions): Promise<void>
  close(): Promise<void>
  forget?(): Promise<void>
}

export interface SerialConnectionEvent extends Event {
  port: SerialPort
}

export type HardwareStatus = 'DISCONNECTED' | 'CONNECTING' | 'CONNECTED'

export interface HardwareState {
  status: HardwareStatus
  greenLed: boolean
  redLed: boolean
  buzzer: boolean
  lastResponse: string
  lastError: string | null
}

type StatusCallback = (status: HardwareStatus) => void
type ResponseCallback = (response: string) => void
type StateListener = (state: HardwareState) => void

// Internal singleton connection state
let esp32Port: SerialPort | null = null
let reader: ReadableStreamDefaultReader<Uint8Array> | null = null
let writer: WritableStreamDefaultWriter<Uint8Array> | null = null
let readLoopPromise: Promise<void> | null = null
let keepReading = false

let hardwareStatus: HardwareStatus = 'DISCONNECTED'
let hardwareLedState = {
  greenLed: false,
  redLed: false,
  buzzer: false,
}
let lastHardwareResponse = 'Waiting for device...'
let lastHardwareError: string | null = null

let statusCallback: StatusCallback | null = null
let responseCallback: ResponseCallback | null = null
const stateListeners = new Set<StateListener>()

// Pending acknowledgement resolvers
type AckResolver = {
  expectedAck: string
  resolve: (ack: string) => void
  reject: (err: Error) => void
  timer: ReturnType<typeof setTimeout>
}
const pendingAcks = new Set<AckResolver>()

/**
 * Notifies all registered state listeners
 */
function notifyStateChange() {
  const state = getHardwareSnapshot()
  if (statusCallback) {
    statusCallback(state.status)
  }
  for (const listener of stateListeners) {
    try {
      listener(state)
    } catch (err) {
      console.error('Error in hardware state listener:', err)
    }
  }
}

/**
 * Updates the current connection status
 */
function updateStatus(status: HardwareStatus, error: string | null = null) {
  hardwareStatus = status
  lastHardwareError = error
  if (status === 'DISCONNECTED') {
    hardwareLedState = { greenLed: false, redLed: false, buzzer: false }
  }
  notifyStateChange()
}

/**
 * Returns an immutable snapshot of the hardware state
 */
export function getHardwareSnapshot(): HardwareState {
  return {
    status: hardwareStatus,
    greenLed: hardwareLedState.greenLed,
    redLed: hardwareLedState.redLed,
    buzzer: hardwareLedState.buzzer,
    lastResponse: lastHardwareResponse,
    lastError: lastHardwareError,
  }
}

/**
 * Backward-compatible status getter
 */
export function getHardwareStatus(): HardwareStatus {
  return hardwareStatus
}

/**
 * Checks if ESP32 is currently connected and ready
 */
export function isHardwareConnected(): boolean {
  return hardwareStatus === 'CONNECTED' && esp32Port !== null
}

/**
 * Register legacy callbacks
 */
export function setHardwareCallbacks(onStatus: StatusCallback | null, onResponse: ResponseCallback | null) {
  statusCallback = onStatus
  responseCallback = onResponse
}

/**
 * Subscribe to hardware state changes (React hook friendly)
 */
export function subscribeHardwareState(listener: StateListener): () => void {
  stateListeners.add(listener)
  // Call immediately with current state
  listener(getHardwareSnapshot())
  return () => {
    stateListeners.delete(listener)
  }
}

/**
 * Automatically handle physical USB cable unplugging
 */
function setupDisconnectListener() {
  if (typeof navigator !== 'undefined' && 'serial' in navigator) {
    const navSerial = (navigator as unknown as { serial: EventTarget }).serial
    if (navSerial && typeof navSerial.addEventListener === 'function') {
      navSerial.addEventListener('disconnect', (event: Event) => {
        const serialEvt = event as unknown as SerialConnectionEvent
        if (serialEvt.port === esp32Port || !esp32Port) {
          console.warn('[CDGS Hardware] ESP32 device physically disconnected.')
          void disconnectESP32()
        }
      })
    }
  }
}

// Register browser disconnect listener once
if (typeof window !== 'undefined') {
  setupDisconnectListener()
}

/**
 * Request Web Serial permission and open port at 115200 baud
 */
export async function connectESP32(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !('serial' in navigator)) {
    const msg = 'Web Serial API is not supported in this browser. Please use Google Chrome, Microsoft Edge, or Opera.'
    updateStatus('DISCONNECTED', msg)
    throw new Error(msg)
  }

  if (esp32Port) {
    return true
  }

  updateStatus('CONNECTING', null)

  try {
    const navSerial = (navigator as unknown as { serial: { requestPort: () => Promise<SerialPort> } }).serial
    const port = await navSerial.requestPort()

    await port.open({
      baudRate: 115200,
      dataBits: 8,
      stopBits: 1,
      parity: 'none',
      bufferSize: 1024,
      flowControl: 'none',
    })

    esp32Port = port
    keepReading = true
    lastHardwareResponse = 'Connected. Waiting for device...'
    updateStatus('CONNECTED', null)

    // Start background reading loop
    readLoopPromise = readSerialData().catch((err) => {
      console.warn('[CDGS Hardware] Read loop ended:', err)
    })

    // Requirement 1 & 7: Send IDLE immediately after successful connection
    // Guarantees both LEDs are OFF and buzzer is OFF (silent initialization)
    try {
      await sendHardwareCommand('IDLE', { waitForAck: false })
    } catch {
      // Ignore transient write error during initial handshake
    }

    return true
  } catch (error: unknown) {
    esp32Port = null
    const err = error as Error
    const msg = err.name === 'NotFoundError'
      ? 'No serial port selected.'
      : (err.message || 'Failed to connect to ESP32.')
    
    updateStatus('DISCONNECTED', msg)
    throw error
  }
}

/**
 * Continuous serial reading loop
 */
async function readSerialData() {
  const decoder = new TextDecoder()
  let buffer = ''

  while (esp32Port && esp32Port.readable && keepReading) {
    try {
      reader = esp32Port.readable.getReader()
      while (keepReading) {
        const { value, done } = await reader.read()
        if (done) break

        if (value) {
          buffer += decoder.decode(value, { stream: true })
          const lines = buffer.split(/\r?\n/)
          buffer = lines.pop() || ''

          for (const rawLine of lines) {
            const message = rawLine.trim()
            if (!message) continue

            handleIncomingSerialMessage(message)
          }
        }
      }
    } catch (error: unknown) {
      if (keepReading) {
        console.error('[CDGS Hardware] Serial read error:', error)
      }
    } finally {
      if (reader) {
        try {
          reader.releaseLock()
        } catch {}
        reader = null
      }
    }
  }
}

/**
 * Dispatches and updates state based on incoming messages from ESP32
 */
function handleIncomingSerialMessage(message: string) {
  lastHardwareResponse = message

  // Parse state based on firmware protocol
  if (message === 'SUCCESS_ACK') {
    hardwareLedState = { greenLed: true, redLed: false, buzzer: false }
  } else if (message === 'ERROR_ACK') {
    hardwareLedState = { greenLed: false, redLed: true, buzzer: false }
  } else if (message === 'IDLE_ACK') {
    hardwareLedState = { greenLed: false, redLed: false, buzzer: false }
  } else if (message === 'CDGS_HARDWARE_READY') {
    hardwareLedState = { greenLed: false, redLed: false, buzzer: false }
  }

  // Trigger callback if defined
  if (responseCallback) {
    try {
      responseCallback(message)
    } catch (err) {
      console.error('[CDGS Hardware] Response callback error:', err)
    }
  }

  // Resolve any pending wait-for-ack promises
  for (const item of Array.from(pendingAcks)) {
    if (message === item.expectedAck || message === 'CDGS_HARDWARE_READY') {
      clearTimeout(item.timer)
      pendingAcks.delete(item)
      item.resolve(message)
    }
  }

  notifyStateChange()
}

// Mutex queue to prevent concurrent serial writes
let writeQueue: Promise<void> = Promise.resolve()

export interface SendCommandOptions {
  waitForAck?: boolean
  timeoutMs?: number
}

/**
 * Sends a command to the ESP32 ("IDLE", "SUCCESS", "ERROR")
 * Automatically prevents concurrent write collisions.
 */
export function sendHardwareCommand(
  command: 'IDLE' | 'SUCCESS' | 'ERROR' | string,
  options: SendCommandOptions = {},
): Promise<string> {
  const { waitForAck = true, timeoutMs = 4000 } = options

  // Enqueue this write behind any currently executing writes
  const currentTask = writeQueue.catch(() => {}).then(async () => {
    if (!esp32Port || !esp32Port.writable) {
      throw new Error('ESP32 is not connected.')
    }

    try {
      writer = esp32Port.writable.getWriter()
      const encoder = new TextEncoder()
      const payload = encoder.encode(command.trim() + '\n')
      await writer.write(payload)
    } finally {
      if (writer) {
        try {
          writer.releaseLock()
        } catch {}
        writer = null
      }
    }

    // Speculative LED/buzzer state update while waiting for ACK
    if (command === 'SUCCESS') {
      hardwareLedState = { greenLed: true, redLed: false, buzzer: true }
      notifyStateChange()
    } else if (command === 'ERROR') {
      hardwareLedState = { greenLed: false, redLed: true, buzzer: true }
      notifyStateChange()
    } else if (command === 'IDLE') {
      hardwareLedState = { greenLed: false, redLed: false, buzzer: false }
      notifyStateChange()
    }

    if (!waitForAck) {
      return `${command}_SENT`
    }

    // Wait for the corresponding acknowledgement from ESP32
    return new Promise<string>((resolve, reject) => {
      const expectedAck = `${command.toUpperCase()}_ACK`

      const timer = setTimeout(() => {
        pendingAcks.delete(ackItem)
        console.warn(`[CDGS Hardware] Timeout waiting for ${expectedAck} from ESP32.`)
        // Resolve with timeout fallback rather than rejecting so application workflow is never halted
        resolve(`${expectedAck}_TIMEOUT`)
      }, timeoutMs)

      const ackItem: AckResolver = {
        expectedAck,
        resolve,
        reject,
        timer,
      }

      pendingAcks.add(ackItem)
    })
  })

  // Chain writeQueue
  writeQueue = currentTask.then(() => {}, () => {})
  return currentTask
}

/**
 * Safely disconnects the ESP32 and releases all locks
 */
export async function disconnectESP32(): Promise<void> {
  if (!esp32Port) {
    updateStatus('DISCONNECTED')
    return
  }

  const port = esp32Port
  keepReading = false

  // Reject any pending acks
  for (const item of Array.from(pendingAcks)) {
    clearTimeout(item.timer)
    item.reject(new Error('Hardware disconnected before acknowledgement received.'))
  }
  pendingAcks.clear()

  try {
    if (reader) {
      await reader.cancel().catch(() => {})
      try {
        reader.releaseLock()
      } catch {}
      reader = null
    }

    if (readLoopPromise) {
      await readLoopPromise.catch(() => {})
      readLoopPromise = null
    }

    if (writer) {
      try {
        writer.releaseLock()
      } catch {}
      writer = null
    }

    await port.close().catch((err: unknown) => {
      console.warn('[CDGS Hardware] Port close warning:', err)
    })
  } catch (error: unknown) {
    console.error('[CDGS Hardware] Disconnect error:', error)
  } finally {
    esp32Port = null
    reader = null
    writer = null
    readLoopPromise = null
    lastHardwareResponse = 'Disconnected'
    updateStatus('DISCONNECTED')
  }
}

/**
 * Deduplication registry for pipeline terminal notifications.
 * Ensures SUCCESS or ERROR commands are dispatched at most once per pipeline run ID.
 */
const notifiedPipelineRuns = new Set<string>()

export function isPipelineRunNotified(runId: string): boolean {
  return notifiedPipelineRuns.has(runId)
}

export function resetPipelineRunNotification(runId: string): void {
  notifiedPipelineRuns.delete(runId)
}

export function resetAllPipelineNotifications(): void {
  notifiedPipelineRuns.clear()
}

/**
 * Dispatches hardware status notification strictly once for terminal pipeline states.
 * - 'success' or 'completed' -> Sends 'SUCCESS' (Green LED ON, Red OFF, 1 beep)
 * - 'failed', 'error', or 'cancelled' -> Sends 'ERROR' (Red LED ON, Green OFF, 3 beeps)
 * - Intermediate states ('queued', 'running', 'retrying') -> NO-OP, returns false.
 * - Deduplicates: returns false if already notified for this runId.
 */
export async function notifyPipelineTerminalStatus(
  runId: string,
  status: string,
): Promise<boolean> {
  if (!runId) return false
  const s = status.toLowerCase()

  const isSuccess = s === 'success' || s === 'completed'
  const isFailed = s === 'failed' || s === 'error' || s === 'cancelled'

  // Requirement: Only terminal states trigger hardware alerts
  if (!isSuccess && !isFailed) {
    return false
  }

  // Requirement: Deduplicate notifications per pipeline run ID
  if (notifiedPipelineRuns.has(runId)) {
    return false
  }
  notifiedPipelineRuns.add(runId)

  if (!isHardwareConnected()) {
    return false
  }

  try {
    if (isSuccess) {
      await sendHardwareCommand('SUCCESS', { waitForAck: true, timeoutMs: 3000 })
      return true
    } else {
      await sendHardwareCommand('ERROR', { waitForAck: true, timeoutMs: 3000 })
      return true
    }
  } catch (err) {
    console.warn('[CDGS Hardware] Terminal status notification warning:', err)
    return false
  }
}


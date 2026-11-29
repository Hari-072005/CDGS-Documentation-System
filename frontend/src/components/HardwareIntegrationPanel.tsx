import { useState, useEffect } from 'react'
import toast from 'react-hot-toast'
import {
  connectESP32,
  disconnectESP32,
  sendHardwareCommand,
  subscribeHardwareState,
  type HardwareState,
} from '../utils/hardware'

export default function HardwareIntegrationPanel() {
  const [hardware, setHardware] = useState<HardwareState>({
    status: 'DISCONNECTED',
    greenLed: false,
    redLed: false,
    buzzer: false,
    lastResponse: 'Waiting for device...',
    lastError: null,
  })

  const [connecting, setConnecting] = useState(false)
  const [testingCommand, setTestingCommand] = useState<string | null>(null)

  useEffect(() => {
    // Subscribe to global hardware state updates
    const unsubscribe = subscribeHardwareState((state) => {
      setHardware(state)
    })
    return () => {
      unsubscribe()
    }
  }, [])

  async function handleConnect() {
    setConnecting(true)
    try {
      await connectESP32()
      toast.success('ESP32 connected successfully over Web Serial!')
    } catch (err: unknown) {
      const error = err as Error
      if (error.name !== 'NotFoundError') {
        toast.error(error.message || 'Failed to connect ESP32.')
      }
    } finally {
      setConnecting(false)
    }
  }

  async function handleDisconnect() {
    try {
      await disconnectESP32()
      toast.success('ESP32 disconnected.')
    } catch (err: unknown) {
      const error = err as Error
      toast.error(error.message || 'Failed to disconnect cleanly.')
    }
  }

  async function handleSendCommand(command: 'SUCCESS' | 'ERROR' | 'IDLE') {
    if (hardware.status !== 'CONNECTED') {
      toast.error('Connect ESP32 first before sending test signals.')
      return
    }

    setTestingCommand(command)
    try {
      const ack = await sendHardwareCommand(command, { waitForAck: true, timeoutMs: 3000 })
      if (ack.endsWith('_ACK')) {
        toast.success(`Hardware acknowledged: ${ack}`)
      } else {
        toast(`Command sent (${command})`, { icon: '⚡' })
      }
    } catch (err: unknown) {
      const error = err as Error
      toast.error(error.message || `Failed to send ${command} command.`)
    } finally {
      setTestingCommand(null)
    }
  }

  const isConnected = hardware.status === 'CONNECTED'

  return (
    <div className="glass-card p-5 sm:p-6 space-y-6" id="esp32-hardware-panel">
      {/* Header & Connection Status */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/[0.08]">
        <div>
          <div className="flex items-center gap-2.5 mb-1">
            <div className="w-8 h-8 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="4" y="4" width="16" height="16" rx="2" />
                <rect x="9" y="9" width="6" height="6" />
                <line x1="9" y1="1" x2="9" y2="4" />
                <line x1="15" y1="1" x2="15" y2="4" />
                <line x1="9" y1="20" x2="9" y2="23" />
                <line x1="15" y1="20" x2="15" y2="23" />
                <line x1="20" y1="9" x2="23" y2="9" />
                <line x1="20" y1="14" x2="23" y2="14" />
                <line x1="1" y1="9" x2="4" y2="9" />
                <line x1="1" y1="14" x2="4" y2="14" />
              </svg>
            </div>
            <h2 className="text-base font-bold tracking-tight text-white">
              Hardware Integration – ESP32
            </h2>
          </div>
          <p className="text-xs text-slate-400">
            Physical indicator telemetry responding automatically to documentation generation results (GPIO 2, 4, 22).
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-400 font-medium">Status:</span>
            {hardware.status === 'CONNECTED' ? (
              <span className="badge-emerald flex items-center gap-1.5 py-1 px-2.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                CONNECTED (115200)
              </span>
            ) : hardware.status === 'CONNECTING' ? (
              <span className="badge-blue flex items-center gap-1.5 py-1 px-2.5">
                <span className="w-2 h-2 rounded-full bg-blue-400 animate-ping" />
                CONNECTING...
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 py-1 px-2.5 rounded-full text-xs font-medium bg-slate-800 text-slate-400 border border-slate-700">
                <span className="w-2 h-2 rounded-full bg-slate-500" />
                DISCONNECTED
              </span>
            )}
          </div>

          {!isConnected ? (
            <button
              type="button"
              disabled={connecting}
              onClick={() => { void handleConnect() }}
              className="btn-primary"
              id="btn-connect-esp32"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
              </svg>
              {connecting ? 'Connecting…' : 'Connect ESP32'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => { void handleDisconnect() }}
              className="btn-secondary text-rose-300 border-rose-500/20 hover:bg-rose-500/10 hover:border-rose-500/40"
              id="btn-disconnect-esp32"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
              Disconnect
            </button>
          )}
        </div>
      </div>

      {/* Hardware Components State Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* Green LED (GPIO 2) */}
        <div className={`p-4 rounded-xl border transition-all ${
          hardware.greenLed
            ? 'bg-emerald-950/20 border-emerald-500/50 shadow-lg shadow-emerald-500/10'
            : 'bg-surface-subtle border-white/[0.06]'
        }`}>
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <span className={`w-3.5 h-3.5 rounded-full border transition-all ${
                hardware.greenLed
                  ? 'bg-emerald-400 border-emerald-300 shadow-[0_0_12px_#34d399]'
                  : 'bg-slate-700 border-slate-600'
              }`} />
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Green LED
              </span>
            </div>
            <span className="text-[11px] font-mono font-medium px-2 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700">
              GPIO 2
            </span>
          </div>
          <div className="flex items-baseline justify-between mt-3">
            <span className={`text-2xl font-bold font-mono tracking-tight ${
              hardware.greenLed ? 'text-emerald-400' : 'text-slate-500'
            }`}>
              {hardware.greenLed ? 'ON' : 'OFF'}
            </span>
            <span className="text-[11px] text-slate-400">
              Success Signal
            </span>
          </div>
        </div>

        {/* Red LED (GPIO 4) */}
        <div className={`p-4 rounded-xl border transition-all ${
          hardware.redLed
            ? 'bg-rose-950/20 border-rose-500/50 shadow-lg shadow-rose-500/10'
            : 'bg-surface-subtle border-white/[0.06]'
        }`}>
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <span className={`w-3.5 h-3.5 rounded-full border transition-all ${
                hardware.redLed
                  ? 'bg-rose-500 border-rose-400 shadow-[0_0_12px_#f43f5e]'
                  : 'bg-slate-700 border-slate-600'
              }`} />
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Red LED
              </span>
            </div>
            <span className="text-[11px] font-mono font-medium px-2 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700">
              GPIO 4
            </span>
          </div>
          <div className="flex items-baseline justify-between mt-3">
            <span className={`text-2xl font-bold font-mono tracking-tight ${
              hardware.redLed ? 'text-rose-400' : 'text-slate-500'
            }`}>
              {hardware.redLed ? 'ON' : 'OFF'}
            </span>
            <span className="text-[11px] text-slate-400">
              Failure Signal
            </span>
          </div>
        </div>

        {/* Buzzer (GPIO 22) */}
        <div className={`p-4 rounded-xl border transition-all ${
          hardware.buzzer
            ? 'bg-amber-950/20 border-amber-500/50 shadow-lg shadow-amber-500/10'
            : 'bg-surface-subtle border-white/[0.06]'
        }`}>
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <div className={`w-4 h-4 rounded-full flex items-center justify-center ${
                hardware.buzzer ? 'text-amber-400 animate-bounce' : 'text-slate-500'
              }`}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                  <path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07" />
                </svg>
              </div>
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Buzzer
              </span>
            </div>
            <span className="text-[11px] font-mono font-medium px-2 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700">
              GPIO 22
            </span>
          </div>
          <div className="flex items-baseline justify-between mt-3">
            <span className={`text-2xl font-bold font-mono tracking-tight ${
              hardware.buzzer ? 'text-amber-400' : 'text-slate-500'
            }`}>
              {hardware.buzzer ? 'ACTIVE' : 'OFF'}
            </span>
            <span className="text-[11px] text-slate-400">
              Audible Alert
            </span>
          </div>
        </div>
      </div>

      {/* Manual Testing & Calibration Controls */}
      <div className="space-y-3 pt-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Hardware Diagnostics & Testing
          </span>
          {!isConnected && (
            <span className="text-[11px] text-slate-500 italic">
              Connect USB to enable controls
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={!isConnected || testingCommand !== null}
            onClick={() => { void handleSendCommand('SUCCESS') }}
            className="btn-secondary border-emerald-500/20 text-emerald-300 hover:bg-emerald-500/10 hover:border-emerald-500/40 disabled:opacity-40 disabled:cursor-not-allowed"
            id="btn-test-success"
          >
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
            <span>{testingCommand === 'SUCCESS' ? 'Testing…' : 'Test Success'}</span>
          </button>

          <button
            type="button"
            disabled={!isConnected || testingCommand !== null}
            onClick={() => { void handleSendCommand('ERROR') }}
            className="btn-secondary border-rose-500/20 text-rose-300 hover:bg-rose-500/10 hover:border-rose-500/40 disabled:opacity-40 disabled:cursor-not-allowed"
            id="btn-test-error"
          >
            <span className="w-2 h-2 rounded-full bg-rose-400" />
            <span>{testingCommand === 'ERROR' ? 'Testing…' : 'Test Error'}</span>
          </button>

          <button
            type="button"
            disabled={!isConnected || testingCommand !== null}
            onClick={() => { void handleSendCommand('IDLE') }}
            className="btn-secondary border-slate-700 text-slate-300 hover:bg-white/[0.04] disabled:opacity-40 disabled:cursor-not-allowed"
            id="btn-reset-hardware"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
              <path d="M3 3v5h5" />
            </svg>
            <span>{testingCommand === 'IDLE' ? 'Resetting…' : 'Reset Hardware'}</span>
          </button>
        </div>
      </div>

      {/* Device Response & Telemetry Box */}
      <div className="p-3.5 rounded-xl bg-slate-900/80 border border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-mono">
        <div className="flex items-center gap-2 text-slate-400">
          <span className="text-slate-500 font-sans">Last Response:</span>
          <span className="text-brand-300 font-semibold px-2 py-0.5 rounded bg-brand-500/10 border border-brand-500/20">
            {hardware.lastResponse}
          </span>
        </div>

        <div className="flex items-center gap-2 text-slate-400 text-[11px] font-sans">
          <span>Target:</span>
          <span className="text-slate-300 font-mono">ESP32 Dev Module (115200 Baud)</span>
        </div>
      </div>

      {/* Error Message Box (if any) */}
      {hardware.lastError && (
        <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs flex items-center gap-2.5">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden="true">
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
          <span>{hardware.lastError}</span>
        </div>
      )}
    </div>
  )
}

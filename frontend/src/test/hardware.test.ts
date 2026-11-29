import { describe, it, expect, beforeEach, vi } from 'vitest'
import {
  getHardwareSnapshot,
  getHardwareStatus,
  isHardwareConnected,
  sendHardwareCommand,
  disconnectESP32,
  subscribeHardwareState,
  notifyPipelineTerminalStatus,
  isPipelineRunNotified,
  resetPipelineRunNotification,
  resetAllPipelineNotifications,
} from '../utils/hardware'

describe('CDGS ESP32 Hardware Utility', () => {
  beforeEach(async () => {
    await disconnectESP32()
  })

  it('initializes with default disconnected state', () => {
    const snapshot = getHardwareSnapshot()
    expect(snapshot.status).toBe('DISCONNECTED')
    expect(snapshot.greenLed).toBe(false)
    expect(snapshot.redLed).toBe(false)
    expect(snapshot.buzzer).toBe(false)
    expect(isHardwareConnected()).toBe(false)
    expect(getHardwareStatus()).toBe('DISCONNECTED')
  })

  it('rejects sending commands when ESP32 is not connected', async () => {
    await expect(sendHardwareCommand('IDLE')).rejects.toThrow('ESP32 is not connected.')
    await expect(sendHardwareCommand('SUCCESS')).rejects.toThrow('ESP32 is not connected.')
    await expect(sendHardwareCommand('ERROR')).rejects.toThrow('ESP32 is not connected.')
  })

  it('notifies subscribers upon subscribing', () => {
    const listener = vi.fn()
    const unsubscribe = subscribeHardwareState(listener)

    expect(listener).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'DISCONNECTED',
        greenLed: false,
        redLed: false,
        buzzer: false,
      }),
    )

    unsubscribe()
  })

  it('handles disconnectESP32 safely when already disconnected', async () => {
    await expect(disconnectESP32()).resolves.toBeUndefined()
    expect(isHardwareConnected()).toBe(false)
  })

  it('rejects intermediate pipeline statuses and prevents accidental notifications', async () => {
    resetAllPipelineNotifications()
    expect(await notifyPipelineTerminalStatus('run-1', 'queued')).toBe(false)
    expect(await notifyPipelineTerminalStatus('run-1', 'running')).toBe(false)
    expect(await notifyPipelineTerminalStatus('run-1', 'retrying')).toBe(false)
    expect(isPipelineRunNotified('run-1')).toBe(false)
  })

  it('deduplicates terminal notifications per pipeline run ID', async () => {
    resetAllPipelineNotifications()
    const runId = 'test-run-123'

    // First terminal call registers runId (returns false because hardware is disconnected in test env)
    const result1 = await notifyPipelineTerminalStatus(runId, 'success')
    expect(result1).toBe(false)
    expect(isPipelineRunNotified(runId)).toBe(true)

    // Second terminal call for same runId is rejected by deduplication
    const result2 = await notifyPipelineTerminalStatus(runId, 'success')
    expect(result2).toBe(false)

    // Resetting allows notification tracking again
    resetPipelineRunNotification(runId)
    expect(isPipelineRunNotified(runId)).toBe(false)
  })
})

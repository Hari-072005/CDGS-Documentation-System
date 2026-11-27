import '@testing-library/jest-dom/vitest'

// Mock BroadcastChannel if not available in Node/JSDOM environment
if (typeof globalThis.BroadcastChannel === 'undefined') {
  class MockBroadcastChannel {
    name: string
    onmessage: ((event: MessageEvent) => void) | null = null
    static channels = new Map<string, MockBroadcastChannel[]>()

    constructor(name: string) {
      this.name = name
      const list = MockBroadcastChannel.channels.get(name) || []
      list.push(this)
      MockBroadcastChannel.channels.set(name, list)
    }

    postMessage(data: any) {
      const list = MockBroadcastChannel.channels.get(this.name) || []
      list.forEach((ch) => {
        if (ch !== this && ch.onmessage) {
          ch.onmessage(new MessageEvent('message', { data }))
        }
      })
    }

    close() {
      const list = MockBroadcastChannel.channels.get(this.name) || []
      const idx = list.indexOf(this)
      if (idx !== -1) list.splice(idx, 1)
    }
  }

  globalThis.BroadcastChannel = MockBroadcastChannel as any
}


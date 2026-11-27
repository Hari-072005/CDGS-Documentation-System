import { describe, it, expect, vi, beforeEach } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import SessionWarningModal from '../components/SessionWarningModal'
import LoginPage from '../pages/LoginPage'
import { useAuthStore } from '../store/authStore'
import { api } from '../lib/api'
import { fetchCurrentUser } from '../hooks/useAuth'

// Mock api
vi.mock('../lib/api', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
  },
  getErrorMessage: (_err: unknown, fallback: string) => fallback,
}))

describe('Frontend Session Experience & Testing Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAuthStore.getState().clearUser()
  })

  // 1. Session warning modal appearance and formatted countdown
  it('displays session warning modal with formatted countdown (MM:SS)', () => {
    const handleStay = vi.fn()
    const handleLogout = vi.fn()

    const { rerender } = render(
      <SessionWarningModal
        isOpen={true}
        remainingSeconds={120}
        onStaySignedIn={handleStay}
        onLogout={handleLogout}
      />,
    )

    expect(screen.getByText('Session Expiring Soon')).toBeInTheDocument()
    expect(screen.getByTestId('session-countdown')).toHaveTextContent('02:00')

    // Countdown updates correctly
    rerender(
      <SessionWarningModal
        isOpen={true}
        remainingSeconds={65}
        onStaySignedIn={handleStay}
        onLogout={handleLogout}
      />,
    )
    expect(screen.getByTestId('session-countdown')).toHaveTextContent('01:05')

    rerender(
      <SessionWarningModal
        isOpen={true}
        remainingSeconds={9}
        onStaySignedIn={handleStay}
        onLogout={handleLogout}
      />,
    )
    expect(screen.getByTestId('session-countdown')).toHaveTextContent('00:09')
  })

  // 2. "Stay signed in" button triggers callback
  it('calls onStaySignedIn when user clicks "Stay signed in"', () => {
    const handleStay = vi.fn()
    const handleLogout = vi.fn()

    render(
      <SessionWarningModal
        isOpen={true}
        remainingSeconds={90}
        onStaySignedIn={handleStay}
        onLogout={handleLogout}
      />,
    )

    const stayBtn = screen.getByRole('button', { name: /stay signed in/i })
    fireEvent.click(stayBtn)
    expect(handleStay).toHaveBeenCalledTimes(1)
  })

  // 3. "Log out" button triggers callback
  it('calls onLogout when user clicks "Log out"', () => {
    const handleStay = vi.fn()
    const handleLogout = vi.fn()

    render(
      <SessionWarningModal
        isOpen={true}
        remainingSeconds={90}
        onStaySignedIn={handleStay}
        onLogout={handleLogout}
      />,
    )

    const logoutBtn = screen.getByRole('button', { name: /log out/i })
    fireEvent.click(logoutBtn)
    expect(handleLogout).toHaveBeenCalledTimes(1)
  })

  // 4. Modal does not render when isOpen is false
  it('does not render modal when isOpen is false', () => {
    render(
      <SessionWarningModal
        isOpen={false}
        remainingSeconds={120}
        onStaySignedIn={vi.fn()}
        onLogout={vi.fn()}
      />,
    )

    expect(screen.queryByText('Session Expiring Soon')).not.toBeInTheDocument()
  })

  // 5. GitHub login errors are displayed appropriately on LoginPage
  it('displays GitHub OAuth errors appropriately', () => {
    render(
      <MemoryRouter initialEntries={['/login?error=access_denied']}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(screen.getByTestId('oauth-error-alert')).toBeInTheDocument()
    expect(screen.getByText('access_denied')).toBeInTheDocument()
  })

  // 5b. GitHub 2FA required alert with link to GitHub security settings
  it('displays GitHub 2FA required alert with link to GitHub security settings', () => {
    render(
      <MemoryRouter initialEntries={['/login?error=Two-factor%20authentication%20(2FA)%20is%20required&error_type=2fa_required']}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(screen.getByTestId('github-2fa-error-alert')).toBeInTheDocument()
    expect(screen.getByText(/GitHub 2FA Verification Required/i)).toBeInTheDocument()
    const link = screen.getByRole('link', { name: /Enable 2FA in GitHub Security Settings/i })
    expect(link).toHaveAttribute('href', 'https://github.com/settings/security')
  })

  // 6. Session expiration message is displayed on LoginPage
  it('displays session expired message on LoginPage when redirected with ?expired=true', () => {
    render(
      <MemoryRouter initialEntries={['/login?expired=true']}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(screen.getByTestId('session-expired-alert')).toBeInTheDocument()
    expect(
      screen.getByText(/Your session has ended due to 30 minutes of inactivity/i),
    ).toBeInTheDocument()
  })

  // 7. Multi-tab synchronization via BroadcastChannel
  it('synchronizes session events across tabs via BroadcastChannel', async () => {
    const channelA = new BroadcastChannel('cdgs_session_channel')
    const channelB = new BroadcastChannel('cdgs_session_channel')

    let receivedMessage: any = null
    channelB.onmessage = (event) => {
      receivedMessage = event.data
    }

    channelA.postMessage({
      type: 'USER_ACTIVITY',
      timestamp: Date.now(),
    })

    await waitFor(() => {
      expect(receivedMessage).not.toBeNull()
      expect(receivedMessage.type).toBe('USER_ACTIVITY')
    })

    channelA.postMessage({
      type: 'LOGOUT',
      timestamp: Date.now(),
    })

    await waitFor(() => {
      expect(receivedMessage.type).toBe('LOGOUT')
    })

    channelA.close()
    channelB.close()
  })

  // 8. Refreshing the page restores a valid session via fetchCurrentUser
  it('restores authenticated user and session when refreshing the page', async () => {
    const mockUser = {
      id: 'user-123',
      githubLogin: 'devtest',
      githubName: 'Dev Test',
      githubAvatarUrl: null,
      email: 'dev@test.com',
    }
    const mockSession = {
      id: 'session-456',
      createdAt: new Date().toISOString(),
      lastActivityAt: new Date().toISOString(),
      idleExpiresAt: new Date(Date.now() + 1800000).toISOString(),
      absoluteExpiresAt: new Date(Date.now() + 28800000).toISOString(),
      remainingIdleSeconds: 1800,
      remainingAbsoluteSeconds: 28800,
    }

    vi.mocked(api.get).mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          user: mockUser,
          session: mockSession,
        },
      },
    })

    const result = await fetchCurrentUser(true)

    expect(api.get).toHaveBeenCalledWith('/auth/me')
    expect(result?.data.user.id).toBe('user-123')
    expect(useAuthStore.getState().isAuthenticated).toBe(true)
    expect(useAuthStore.getState().user?.githubLogin).toBe('devtest')
    expect(useAuthStore.getState().session?.id).toBe('session-456')
  })
})


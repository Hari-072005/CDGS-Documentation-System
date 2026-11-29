import { useEffect, useState, useCallback, useRef } from 'react'
import toast from 'react-hot-toast'
import { api, getErrorMessage } from '../lib/api'
import {
  isHardwareConnected,
  sendHardwareCommand,
  notifyPipelineTerminalStatus,
} from '../utils/hardware'

export interface PipelineRunItem {
  id: string
  commit_sha: string
  branch: string
  status: 'queued' | 'running' | 'success' | 'failed' | 'retrying'
  current_stage: 'webhook' | 'clone' | 'diff' | 'docgen' | 'ai' | 'publish'
  duration_ms: number | null
  created_at: string
  repository?: {
    full_name: string
    name: string
  }
}

function getStatusBadge(status: PipelineRunItem['status']) {
  switch (status) {
    case 'success':
      return 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
    case 'running':
      return 'bg-blue-500/10 text-blue-400 border-blue-500/20'
    case 'queued':
      return 'bg-slate-500/10 text-slate-300 border-slate-500/20'
    case 'retrying':
      return 'bg-amber-500/10 text-amber-400 border-amber-500/20'
    case 'failed':
      return 'bg-rose-500/10 text-rose-400 border-rose-500/20'
    default:
      return 'bg-slate-500/10 text-slate-400 border-slate-500/20'
  }
}

export default function PipelineRunsTable() {
  const [runs, setRuns] = useState<PipelineRunItem[]>([])
  const [loading, setLoading] = useState(true)
  const [triggeringAll, setTriggeringAll] = useState(false)

  const fetchRuns = useCallback((showSpinner = true) => {
    if (showSpinner) setLoading(true)
    api
      .get<{ success: boolean; data: { runs: PipelineRunItem[]; total: number } }>(
        '/pipeline-runs?limit=10',
      )
      .then((res) => setRuns(res.data.data.runs ?? []))
      .catch(() => setRuns([]))
      .finally(() => {
        if (showSpinner) setLoading(false)
      })
  }, [])

  useEffect(() => {
    fetchRuns(true)
  }, [fetchRuns])

  // Track runs that were observed actively running in this browser session.
  // Prevents historical finished runs from firing repeated hardware notifications.
  const observedActiveRunIdsRef = useRef<Set<string>>(new Set())
  const initialLoadDoneRef = useRef(false)

  // Poll active runs every 3 seconds if any run is active
  useEffect(() => {
    if (!initialLoadDoneRef.current) {
      if (runs.length > 0) {
        initialLoadDoneRef.current = true
        // Only mark currently running/queued runs as active to watch
        runs.forEach((r) => {
          if (r.status === 'queued' || r.status === 'running') {
            observedActiveRunIdsRef.current.add(r.id)
          }
        })
      }
    } else {
      // For runs currently being tracked, check if any reached terminal state
      runs.forEach((r) => {
        if (observedActiveRunIdsRef.current.has(r.id)) {
          if (r.status === 'success' || r.status === 'failed') {
            void notifyPipelineTerminalStatus(r.id, r.status)
            observedActiveRunIdsRef.current.delete(r.id)
          }
        } else if (r.status === 'queued' || r.status === 'running') {
          observedActiveRunIdsRef.current.add(r.id)
        }
      })
    }

    const hasActiveRun = runs.some((r) => r.status === 'queued' || r.status === 'running')
    if (!hasActiveRun) return

    const interval = setInterval(() => {
      fetchRuns(false)
    }, 3000)

    return () => clearInterval(interval)
  }, [runs, fetchRuns])

  async function handleTriggerAllPipelines() {
    setTriggeringAll(true)
    if (isHardwareConnected()) {
      try {
        await sendHardwareCommand('IDLE')
      } catch (hwErr) {
        console.warn('[CDGS Hardware] Failed to send IDLE:', hwErr)
      }
    }

    try {
      const res = await api.post<{ success: boolean; message: string }>('/repositories/trigger-all')
      toast.success(res.data.message || 'Triggered pipeline runs for all repositories!')
      fetchRuns(true)
    } catch (err: unknown) {
      if (isHardwareConnected()) {
        try {
          await sendHardwareCommand('ERROR')
        } catch (hwErr) {
          console.warn('[CDGS Hardware] Failed to send ERROR:', hwErr)
        }
      }
      toast.error(getErrorMessage(err, 'Failed to trigger pipelines.'))
    } finally {
      setTriggeringAll(false)
    }
  }

  return (
    <div className="glass-card p-5 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2 h-2 rounded-full bg-blue-400 animate-pulse" />
            <h2 className="text-base font-bold tracking-tight text-white">
              Recent Pipeline Runs
            </h2>
          </div>
          <p className="text-xs text-slate-400">
            Real-time change detection, AST analysis, and documentation builds.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={triggeringAll}
            onClick={() => { void handleTriggerAllPipelines() }}
            className="btn-primary"
          >
            <svg
              width="13"
              height="13"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinejoin="round"
              className={triggeringAll ? 'animate-spin' : ''}
              aria-hidden="true"
            >
              <path d="M9 1.5L2 9H8L7 14.5L14 7H8L9 1.5Z" />
            </svg>
            {triggeringAll ? 'Triggering…' : 'Run Pipeline for All Repos'}
          </button>

          <button
            type="button"
            onClick={() => fetchRuns(true)}
            disabled={loading}
            className="btn-secondary"
            aria-label="Refresh pipeline runs"
          >
            <svg
              width="13"
              height="13"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={loading ? 'animate-spin' : ''}
              aria-hidden="true"
            >
              <path d="M14 8A6 6 0 1 1 8 2M14 2V8H8" />
            </svg>
            Refresh
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <div className="w-6 h-6 rounded-full border-2 border-brand-500 border-t-transparent animate-spin" />
        </div>
      ) : runs.length === 0 ? (
        <div className="py-12 text-center text-slate-400 text-xs border border-dashed border-white/10 rounded-xl space-y-3 bg-surface-subtle">
          <p>No pipeline runs recorded yet. Push code to any connected repo or click below to trigger builds.</p>
          <button
            type="button"
            disabled={triggeringAll}
            onClick={() => { void handleTriggerAllPipelines() }}
            className="btn-primary"
          >
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 1.5L2 9H8L7 14.5L14 7H8L9 1.5Z" />
            </svg>
            {triggeringAll ? 'Running Pipelines…' : 'Trigger Full Pipeline Now'}
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left" aria-label="Recent pipeline runs">
            <thead>
              <tr className="border-b border-white/[0.08] text-[11px] font-semibold text-slate-400 uppercase tracking-wider bg-surface-subtle">
                <th className="px-4 py-2.5">Repository</th>
                <th className="px-4 py-2.5">Commit</th>
                <th className="px-4 py-2.5">Branch</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Stage</th>
                <th className="px-4 py-2.5">Duration</th>
                <th className="px-4 py-2.5 text-right">Triggered</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {runs.map((run) => (
                <tr key={run.id} className="hover:bg-white/[0.025] transition-colors">
                  <td className="px-4 py-3 font-medium text-slate-200">
                    {run.repository?.full_name ?? '—'}
                  </td>
                  <td className="px-4 py-3 font-mono font-medium text-brand-300">
                    {run.commit_sha.slice(0, 7)}
                  </td>
                  <td className="px-4 py-3">
                    <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-white/[0.04] text-slate-300 border border-white/5">
                      {run.branch}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`text-[10px] font-semibold font-mono uppercase px-2 py-0.5 rounded-full border ${getStatusBadge(
                        run.status,
                      )}`}
                    >
                      {run.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-300 capitalize">
                    {run.current_stage}
                  </td>
                  <td className="px-4 py-3 text-slate-400 font-mono">
                    {run.duration_ms !== null ? `${run.duration_ms} ms` : '—'}
                  </td>
                  <td className="px-4 py-3 text-slate-400 text-right font-mono text-[11px]">
                    {new Date(run.created_at).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

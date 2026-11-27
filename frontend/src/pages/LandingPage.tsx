import React from 'react'
import { Link } from 'react-router-dom'
import { useAuthStore } from '../store/authStore'
import AuthButton from '../components/AuthButton'

interface Feature {
  icon: React.ReactNode
  title: string
  description: string
  tag: string
}

const FEATURES: Feature[] = [
  {
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M16 18l6-6-6-6" />
        <path d="M8 6l-6 6 6 6" />
      </svg>
    ),
    title: 'Multi-Language AST Parsing',
    description:
      'Grounded code analysis using Tree-sitter parsers for TypeScript, JavaScript, Python, and Java to extract accurate structural symbols and relationships.',
    tag: 'Static Analysis',
  },
  {
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <path d="M3 9h18" />
        <path d="M9 21V9" />
      </svg>
    ),
    title: 'Grounded Architecture Diagrams',
    description:
      'Generates 7 verified diagram types—System Architecture, Sequence, ER, Component, Deployment, Activity, and Class—tied directly to codebase evidence.',
    tag: 'Verified Models',
  },
  {
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
        <path d="M7 11V7a5 5 0 0 1 10 0v4" />
      </svg>
    ),
    title: 'AES-256 Token Protection',
    description:
      'GitHub OAuth credentials encrypted with AES-256-GCM, HttpOnly session tokens, and strict CSRF protection for enterprise compliance.',
    tag: 'Security',
  },
  {
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <polyline points="14 2 14 8 20 8" />
        <line x1="16" y1="13" x2="8" y2="13" />
        <line x1="16" y1="17" x2="8" y2="17" />
        <polyline points="10 9 9 9 8 9" />
      </svg>
    ),
    title: 'A4 PDF & Word Report Exports',
    description:
      'Compiles formal documentation snapshots with cover pages, table of contents, and crisp vector SVG diagrams for audits and technical leadership.',
    tag: 'Formal Reports',
  },
  {
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <polyline points="23 4 23 10 17 10" />
        <polyline points="1 20 1 14 7 14" />
        <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
      </svg>
    ),
    title: 'Automated Webhook Sync',
    description:
      'Monitors commit push events in real-time, executing background BullMQ workers to prevent architectural documentation drift.',
    tag: 'Automation',
  },
  {
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
      </svg>
    ),
    title: 'In-Workflow Diagram Controls',
    description:
      'Fine-grained control directly in your repository workbench. Review AI recommendations or select custom diagrams before triggering builds.',
    tag: 'Pipeline Control',
  },
]

export default function LandingPage() {
  const { isAuthenticated } = useAuthStore()

  return (
    <div className="animate-fade-in space-y-24 pb-20">
      {/* Hero Section */}
      <section className="pt-16 sm:pt-24 pb-6">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          {/* Subtle system indicator */}
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.04] border border-white/10 mb-8">
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
            <span className="text-xs font-mono text-slate-300">
              Grounded Code Intelligence for GitHub
            </span>
          </div>

          {/* Clean bold heading */}
          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-white mb-6 leading-[1.12]">
            Continuous Architecture & Technical Documentation
          </h1>

          {/* Subtitle */}
          <p className="text-base sm:text-lg text-slate-300 max-w-2xl mx-auto mb-10 leading-relaxed">
            Eliminate architectural drift. CDGS parses your repository into structural ASTs, maps system dependencies, and generates verified Mermaid diagrams with formal PDF exports.
          </p>

          {/* Action CTAs */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            {isAuthenticated ? (
              <Link
                to="/dashboard"
                id="hero-cta-dashboard"
                className="btn-primary text-sm px-5 py-2.5"
              >
                Go to Workspace Dashboard
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path d="M3 8H13M13 8L9 4M13 8L9 12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </Link>
            ) : (
              <AuthButton size="md" />
            )}

            <Link
              to="/repositories"
              id="hero-cta-explore"
              className="btn-secondary text-sm px-5 py-2.5"
            >
              Explore Repositories
            </Link>
          </div>
        </div>
      </section>

      {/* Interactive Code & Architecture Artifact Preview */}
      <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="glass-card overflow-hidden">
          {/* Editor Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.08] bg-surface-subtle">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-white/20 inline-block" />
              <span className="w-2.5 h-2.5 rounded-full bg-white/20 inline-block" />
              <span className="w-2.5 h-2.5 rounded-full bg-white/20 inline-block" />
              <span className="text-xs font-mono text-slate-400 ml-2">docs/architecture.md</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-mono text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                Tree-sitter AST
              </span>
              <span className="text-[10px] font-mono text-slate-400 bg-white/[0.04] px-2 py-0.5 rounded border border-white/5">
                Mermaid.js
              </span>
            </div>
          </div>

          {/* Editor Content */}
          <div className="p-5 sm:p-6 font-mono text-xs sm:text-sm leading-relaxed overflow-x-auto text-slate-300 space-y-3 bg-surface-card">
            <p className="text-slate-400">// Universal Code Model constructed from AST symbol index</p>
            <p className="text-slate-100 font-semibold text-base"># System Architecture</p>
            <p className="text-slate-400">High-level architectural topology grounded in codebase evidence:</p>
            <div className="p-4 rounded-lg bg-surface-subtle border border-white/[0.06] text-xs space-y-1">
              <p className="text-brand-400">```mermaid</p>
              <p className="text-slate-300">flowchart TB</p>
              <p className="text-slate-400">  Client[&quot;React 18 SPA (Vite)&quot;] --&gt;|REST / Cookies| Gateway[&quot;Express API Gateway&quot;]</p>
              <p className="text-slate-400">  Gateway --&gt;|Job Queue| RedisWorker[&quot;BullMQ Async Workers&quot;]</p>
              <p className="text-slate-400">  RedisWorker --&gt;|AST Analysis| TreeSitter[&quot;Tree-sitter AST Engines&quot;]</p>
              <p className="text-slate-400">  RedisWorker --&gt;|PDF Render| Puppeteer[&quot;Headless Chromium Print&quot;]</p>
              <p className="text-brand-400">```</p>
            </div>
            <p className="text-xs text-slate-400 font-sans">Figure 1: Grounded Architectural Topology</p>
          </div>
        </div>
      </section>

      {/* Features Grid */}
      <section id="features" aria-label="Features" className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center mb-12">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white mb-3">
            Engineered for Modern Engineering Teams
          </h2>
          <p className="text-slate-400 max-w-2xl mx-auto text-sm sm:text-base leading-relaxed">
            From automated GitHub OAuth to AST static analysis and Puppeteer vector PDF rendering, CDGS keeps your software architecture verifiable and auditable.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {FEATURES.map((feature) => (
            <div
              key={feature.title}
              className="card-interactive p-5 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-4">
                  <div className="w-8 h-8 rounded-lg bg-brand-500/10 border border-brand-500/20 flex items-center justify-center text-brand-300">
                    {feature.icon}
                  </div>
                  <span className="text-[10px] uppercase tracking-wider font-mono text-slate-400 bg-white/[0.04] px-2 py-0.5 rounded border border-white/5">
                    {feature.tag}
                  </span>
                </div>
                <h3 className="text-base font-semibold text-slate-100 mb-2">
                  {feature.title}
                </h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  {feature.description}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Bottom CTA Banner */}
      <section className="max-w-4xl mx-auto px-4">
        <div className="glass-card p-8 sm:p-12 text-center relative overflow-hidden">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white mb-3">
            Ready to Automate Your Repository Documentation?
          </h2>
          <p className="text-slate-400 max-w-lg mx-auto mb-8 text-sm leading-relaxed">
            Connect your GitHub account in seconds. Inspect code structure and generate versioned architectural documentation on demand.
          </p>
          <div className="flex justify-center">
            {isAuthenticated ? (
              <Link to="/dashboard" className="btn-primary text-sm px-6 py-2.5">
                Go to Workspace Dashboard
              </Link>
            ) : (
              <AuthButton size="md" />
            )}
          </div>
        </div>
      </section>
    </div>
  )
}

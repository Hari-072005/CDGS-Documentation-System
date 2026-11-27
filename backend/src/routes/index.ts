import { Router } from 'express'
import { healthRouter } from './health'
import { authRouter } from '../auth/auth.router'
import { repositoriesRouter } from '../repositories/repositories.router'
import { githubRouter } from '../github/github.router'
import { pipelineRouter } from '../pipeline/pipeline.router'
import { webhookRouter } from '../webhook/webhook.router'
import { notificationsRouter } from '../notifications/notifications.router'
import { codeAnalyzerRouter } from './codeAnalyzer.router'
import { docAnalysisRouter } from './docAnalysis.router'
import { diagramsRouter } from '../diagrams/diagrams.router'

/**
 * Root API router.
 * Mounted at /api/v1 in app.ts.
 */
export const apiRouter = Router()

apiRouter.use('/health', healthRouter)
apiRouter.use('/auth', authRouter)
apiRouter.use('/github', githubRouter)
apiRouter.use('/repositories', repositoriesRouter)
apiRouter.use('/pipeline-runs', pipelineRouter)
apiRouter.use('/webhooks', webhookRouter)
apiRouter.use('/notifications', notificationsRouter)
apiRouter.use('/code-analyzer', codeAnalyzerRouter)
apiRouter.use('/diagrams', diagramsRouter)
apiRouter.use('/', docAnalysisRouter)





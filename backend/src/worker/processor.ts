import type { Job } from 'bullmq'
import { getSupabaseClient } from '../db/supabaseClient'
import { updateStageProgress, completePipelineRun } from '../pipeline/pipeline.service'
import { checkoutRepository, cleanupWorkspace, getWorkspacePath } from '../git/git.service'
import { generateChangeSet } from '../git/diff.service'
import { detectWorkspaceChangedStructures } from '../codeAnalyzer/gitDiffAnalyzer'
import { generateAndPersistDocumentation } from '../docgen/docgen.service'
import { createNotification } from '../notifications/notifications.service'
import type { DocumentationPipelineJob } from '../pipeline/pipeline.types'
import { logger } from '../logger'

/**
 * Processes a DocumentationPipelineJob in the BullMQ worker.
 *
 * Workflow:
 * 1. Validate payload & fetch repository token
 * 2. Update stage = clone, status = running
 * 3. Checkout repo into isolated workspace
 * 4. Update stage = diff, status = running
 * 5. Generate ChangeSet via git diff
 * 6. Run Tree-sitter AST analysis & Git diff line matching to detect changed classes/functions/methods
 * 7. Update stage = docgen, generate documentation artifacts for affected structures
 * 8. Update stage = publish, complete pipeline run (status = success)
 * 9. ALWAYS cleanup workspace in finally block
 */
/**
 * Core implementation for executing a DocumentationPipelineJob (works both via BullMQ worker & in-process fallback).
 */
export async function executePipelineJobDirectly(
  data: DocumentationPipelineJob,
  attemptsMade = 0,
): Promise<void> {
  const runId = data.pipelineRunId
  // Parent workspace container: /tmp/cdgs-pipeline/<runId>/
  const workspacePath = getWorkspacePath(runId)

  logger.info(
    { pipelineRunId: runId, repo: `${data.owner}/${data.repo}`, attemptsMade },
    'Executing DocumentationPipelineJob',
  )

  try {
    const supabase = getSupabaseClient()

    // 1. Fetch encrypted GitHub access token from repository relation
    const { data: repoRecord, error: repoErr } = await supabase
      .from('repositories')
      .select('id, user_id, users(github_access_token_enc)')
      .eq('id', data.repositoryId)
      .single()

    if (repoErr || !repoRecord) {
      throw new Error(`Repository ${data.repositoryId} not found in database.`)
    }

    const encryptedToken = (repoRecord as any).users?.github_access_token_enc || null

    // 2. Update stage: clone
    await updateStageProgress({
      runId,
      stage: 'clone',
      status: 'running',
      retryCount: attemptsMade,
    })

    // 3. Checkout repository into namespaced isolated workspace
    const checkoutResult = await checkoutRepository(
      {
        pipelineRunId: runId,
        owner: data.owner,
        repo: data.repo,
        branch: data.branch,
        beforeSha: data.beforeSha,
        afterSha: data.afterSha,
        encryptedToken,
      },
      120000, // 2 minute clone timeout
    )

    // 4. Update stage: diff
    await updateStageProgress({
      runId,
      stage: 'diff',
      status: 'running',
    })

    // 5. Generate ChangeSet from git diff
    const changeset = await generateChangeSet(
      checkoutResult.workspaceDir,
      checkoutResult.beforeSha,
      checkoutResult.afterSha,
    )

    // 6. Tree-sitter AST analysis & Changed Structure Detection
    logger.info({ pipelineRunId: runId }, 'Running Tree-sitter AST analysis & Git diff line matching')
    const affectedStructures = await detectWorkspaceChangedStructures(
      checkoutResult.workspaceDir,
      checkoutResult.beforeSha,
      checkoutResult.afterSha,
      changeset,
    )

    logger.info(
      {
        pipelineRunId: runId,
        changedFiles: changeset.files.length,
        affectedStructuresCount: affectedStructures.affectedStructures.length,
      },
      'Tree-sitter AST analysis complete',
    )

    // 7. Documentation Generation & AI Synthesis for affected code structures
    await updateStageProgress({ runId, stage: 'docgen', status: 'running' })

    await generateAndPersistDocumentation(
      data.repositoryId,
      `${data.owner}/${data.repo}`,
      runId,
      data.afterSha,
      checkoutResult.workspaceDir,
      changeset,
      affectedStructures,
      data.diagramOptions,
    )

    // 7. Mark publish stage running then complete the run
    await updateStageProgress({ runId, stage: 'publish', status: 'running' })

    await completePipelineRun({
      runId,
      status: 'success',
      changeset,
    })

    // Notify user: pipeline success + docs generated
    const userId = data.triggeredBy ?? repoRecord.user_id
    void createNotification({
      userId,
      repositoryId: data.repositoryId,
      pipelineRunId: runId,
      type: 'pipeline_success',
      title: `Pipeline succeeded — ${data.owner}/${data.repo}`,
      body: `Change detection & documentation pipeline for commit ${data.afterSha.slice(0, 7)} on \`${data.branch}\` completed successfully.`,
      commitSha: data.afterSha,
      branch: data.branch,
    })
    void createNotification({
      userId,
      repositoryId: data.repositoryId,
      pipelineRunId: runId,
      type: 'docs_generated',
      title: `Docs generated — ${data.owner}/${data.repo}`,
      body: `New documentation artifacts were generated for commit ${data.afterSha.slice(0, 7)}. Open the Generated Docs tab to view them.`,
      commitSha: data.afterSha,
      branch: data.branch,
    })

    logger.info(
      { pipelineRunId: runId, filesChanged: changeset.files.length },
      'Pipeline run & Phase 4 documentation generation completed successfully',
    )
  } catch (err: any) {
    const errorMessage = err.message || 'Worker pipeline job execution failed'
    logger.error({ pipelineRunId: runId, err: errorMessage }, 'Pipeline run failed')

    // Report failure to pipeline service (best-effort, do not throw)
    await completePipelineRun({
      runId,
      status: 'failed',
      errorMessage,
    }).catch(() => {})

    // Notify user: pipeline failed — use data.triggeredBy from job payload
    const failedUserId = data.triggeredBy
    if (failedUserId) {
      void createNotification({
        userId: failedUserId,
        repositoryId: data.repositoryId,
        pipelineRunId: runId,
        type: 'pipeline_failed',
        title: `Pipeline failed — ${data.owner}/${data.repo}`,
        body: `Pipeline for commit ${data.afterSha.slice(0, 7)} on \`${data.branch}\` failed: ${errorMessage.slice(0, 120)}`,
        commitSha: data.afterSha,
        branch: data.branch,
      })
    }

    throw err
  } finally {
    // ALWAYS cleanup workspace directory (§16)
    await cleanupWorkspace(workspacePath).catch(() => {})
  }
}

/**
 * Processes a DocumentationPipelineJob in the BullMQ worker.
 */
export async function processPipelineJob(job: Job<DocumentationPipelineJob>): Promise<void> {
  return executePipelineJobDirectly(job.data, job.attemptsMade)
}

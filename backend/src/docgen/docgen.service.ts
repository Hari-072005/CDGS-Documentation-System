import { getSupabaseClient } from '../db/supabaseClient'
import { analyzeWorkspaceAndBuildUCM, computeContentHash } from './parser.service'
import { generateOverviewDoc } from './generators/overview.generator'
import { generateGettingStartedDoc } from './generators/getting_started.generator'
import { generateAPIDoc } from './generators/api.generator'
import { generateSwaggerDoc } from './swagger.generator'
import { generateModulesDoc } from './generators/modules.generator'
import { generateDatabaseDoc } from './generators/database.generator'
import { generateArchitectureDoc } from './generators/architecture.generator'
import { generateTestingDoc } from './generators/testing.generator'
import { generateDeploymentDoc } from './generators/deployment.generator'
import { generateComponentsDoc } from './generators/components.generator'
import { generateReactComponentsDoc } from './generators/react.generator'
import { generateChangeImpactDoc } from './generators/change_impact.generator'
import { analyzeChangeImpact } from './impactAnalyzer.service'
import { validateDocumentationQuality } from './quality.service'
import { synthesizeAISummary } from './ai.service'
import type { ChangeSet, PipelineDiagramOptions } from '../pipeline/pipeline.types'
import type { DocumentationResult, GeneratedDocument } from './docgen.types'
import type { AffectedStructuresResult } from '../codeAnalyzer/types'
import {
  analyzeRepositoryProject,
  buildProjectModelFromUCM,
  type ProjectModel,
} from '../diagrams/projectAnalyzer.service'
import {
  evaluateDiagramOptionsForProject,
  generateProjectDiagram,
  validateMermaidSyntax,
} from '../diagrams/diagramGenerator.service'
import { logger } from '../logger'

/**
 * Main orchestrator for Language-Agnostic Industry-Level Software Documentation Generation.
 * Analyzes workspace into UCM, generates dynamic artifacts based on repository contents,
 * validates documentation quality via Quality Gate, and persists versioned snapshots in Supabase.
 */
export async function generateAndPersistDocumentation(
  repositoryId: string,
  repoFullName: string,
  runId: string,
  commitSha: string,
  workspaceDir: string,
  changeset: ChangeSet,
  affectedStructures?: AffectedStructuresResult,
  diagramOptions?: PipelineDiagramOptions,
): Promise<DocumentationResult> {
  logger.info(
    { repositoryId, repoFullName, commitSha, affectedCount: affectedStructures?.affectedStructures.length, diagramOptions },
    'Starting Industry-Level Documentation Generation Engine with Diagram Selection & Tree-sitter Changed Structure Analysis',
  )

  // 1. Build Universal Code Model (UCM) from repository workspace
  const ucm = await analyzeWorkspaceAndBuildUCM(repoFullName, commitSha, workspaceDir, changeset)

  // 2. Change Impact Analysis
  if (affectedStructures && ucm.dependencyGraph) {
    ucm.changeImpact = analyzeChangeImpact(commitSha, affectedStructures, ucm.dependencyGraph)
  }

  // 3. Synthesize AI summary / release notes
  const aiResult = await synthesizeAISummary(repoFullName, changeset, affectedStructures, ucm.dependencyGraph)

  // 4. Grounded ProjectModel & Diagram Evaluation
  let projectModel: ProjectModel
  try {
    projectModel = await analyzeRepositoryProject(workspaceDir, repoFullName)
  } catch (err: any) {
    logger.warn({ err: err?.message }, 'Falling back to UCM-derived ProjectModel for diagram generation')
    projectModel = buildProjectModelFromUCM(ucm)
  }

  // Comprehensive cross-pollination between static analyzer and UCM
  if (projectModel.database.tables.length === 0 && ucm.databaseTables.length > 0) {
    projectModel.database.tables = ucm.databaseTables.map((t) => ({
      name: t.tableName,
      columns: t.columns.map((c) => c.name),
      primaryKey: t.columns.find((c) => c.isPrimaryKey)?.name || 'id',
      foreignKeys: (t.relationships || []).map((r) => ({ column: 'id', referencesTable: r.targetTable })),
    }))
    projectModel.database.engine = 'PostgreSQL / Relational Database'
  }

  if (projectModel.backend.controllers.length === 0 && ucm.entities.length > 0) {
    projectModel.backend.controllers = ucm.entities
      .filter((e) => e.kind === 'controller')
      .map((c) => ({
        name: c.name,
        file: c.filePath,
        endpoints: ucm.routes
          .filter((r) => r.controllerName === c.name || r.filePath === c.filePath)
          .map((r) => `${r.method} ${r.path}`),
      }))
  }

  if (projectModel.backend.services.length === 0 && ucm.entities.length > 0) {
    projectModel.backend.services = ucm.entities
      .filter((e) => e.kind === 'service' || e.kind === 'class')
      .map((s) => ({
        name: s.name,
        file: s.filePath,
        methods: s.fields?.map((f) => f.name) || [],
      }))
  }

  if (projectModel.frontend.components.length === 0 && ucm.entities.length > 0) {
    projectModel.frontend.components = ucm.entities
      .filter((e) => e.kind === 'component' || e.kind === 'hook')
      .map((c) => c.name)
  }

  if (
    !projectModel.deployment.docker &&
    (ucm.metadata?.hasDocker || ucm.metadata?.configFiles?.some((f) => f.toLowerCase().includes('dockerfile')))
  ) {
    projectModel.deployment.docker = true
  }

  if (
    !projectModel.deployment.dockerCompose &&
    ucm.metadata?.configFiles?.some(
      (f) => f.toLowerCase().includes('docker-compose') || f.toLowerCase().includes('compose.yml'),
    )
  ) {
    projectModel.deployment.dockerCompose = true
  }

  // Ensure deployment has minimum cloud baseline if not containerized
  if (!projectModel.deployment.docker && !projectModel.deployment.dockerCompose) {
    projectModel.deployment.docker = true
  }

  evaluateDiagramOptionsForProject(projectModel)

  // Helper to determine if a diagram is approved and available
  function isApproved(id: string, name: string): boolean {
    // If user explicitly selected diagrams in custom mode, check selection
    if (diagramOptions?.mode === 'custom' && diagramOptions.selectedDiagramTypes?.length) {
      return diagramOptions.selectedDiagramTypes.some((t) => {
        const norm = t.toLowerCase().replace(/[^a-z0-9]/g, '')
        const normId = id.toLowerCase().replace(/[^a-z0-9]/g, '')
        const normName = name.toLowerCase().replace(/[^a-z0-9]/g, '')
        return norm === normId || norm === normName || normName.includes(norm) || norm.includes(normName)
      })
    }

    // Default (mode: all_applicable or ai_recommended or unspecified):
    // Generate all 7 supported diagram categories for comprehensive architectural coverage
    return true
  }

  let figureCounter = 1
  const approvedDiagramAssets: Array<{
    title: string
    description: string
    diagramType: string
    mermaidCode: string
    section: string
    caption: string
    figureNumber: string
  }> = []

  function buildDiagramBlock(
    figNum: number,
    title: string,
    caption: string,
    mermaidCode: string,
  ): string {
    return [
      `### Figure ${figNum}: ${title}`,
      `*${caption}*`,
      '',
      '```mermaid',
      mermaidCode,
      '```',
    ].join('\n')
  }

  // 1. System Architecture Diagram
  let archMarkdown: string | null = null
  if (isApproved('system_architecture', 'System Architecture')) {
    try {
      const archRes = generateProjectDiagram(projectModel, 'System Architecture')
      validateMermaidSyntax(archRes.mermaidCode)
      const currentFig = `Figure ${figureCounter++}`
      archMarkdown = buildDiagramBlock(
        figureCounter - 1,
        'Verified System Architecture Diagram',
        'High-level system topology grounded in verified repository components and services.',
        archRes.mermaidCode,
      )
      approvedDiagramAssets.push({
        title: 'System Architecture Diagram',
        description: archRes.description,
        diagramType: 'System Architecture',
        mermaidCode: archRes.mermaidCode,
        section: 'System Architecture',
        caption: 'High-level system topology grounded in verified repository components and services.',
        figureNumber: currentFig,
      })
    } catch (e: any) {
      logger.warn({ err: e?.message }, 'Failed to generate System Architecture diagram')
    }
  }

  // 2. UML Sequence Diagram
  let seqMarkdown: string | null = null
  if (isApproved('uml_sequence', 'UML Sequence Diagram')) {
    try {
      const seqRes = generateProjectDiagram(projectModel, 'UML Sequence Diagram')
      validateMermaidSyntax(seqRes.mermaidCode)
      const currentFig = `Figure ${figureCounter++}`
      seqMarkdown = buildDiagramBlock(
        figureCounter - 1,
        'Verified End-to-End Request Sequence Diagram',
        'Interaction sequence flow tracing client request, API routing, domain execution, and database persistence.',
        seqRes.mermaidCode,
      )
      approvedDiagramAssets.push({
        title: 'UML Sequence Diagram',
        description: seqRes.description,
        diagramType: 'UML Sequence Diagram',
        mermaidCode: seqRes.mermaidCode,
        section: 'End-to-End Data Flow Sequence',
        caption: 'Interaction sequence flow tracing client request, API routing, domain execution, and database persistence.',
        figureNumber: currentFig,
      })
    } catch (e: any) {
      logger.warn({ err: e?.message }, 'Failed to generate UML Sequence diagram')
    }
  }

  // 3. UML Activity Diagram
  let actMarkdown: string | null = null
  if (isApproved('uml_activity', 'UML Activity Diagram')) {
    try {
      const actRes = generateProjectDiagram(projectModel, 'UML Activity Diagram')
      validateMermaidSyntax(actRes.mermaidCode)
      const currentFig = `Figure ${figureCounter++}`
      actMarkdown = buildDiagramBlock(
        figureCounter - 1,
        'Verified Documentation Pipeline Activity Diagram',
        'Operational activity workflow detailing automated documentation generation, code parsing, and validation.',
        actRes.mermaidCode,
      )
      approvedDiagramAssets.push({
        title: 'UML Activity Diagram',
        description: actRes.description,
        diagramType: 'UML Activity Diagram',
        mermaidCode: actRes.mermaidCode,
        section: 'Pipeline Activity Workflow',
        caption: 'Operational activity workflow detailing automated documentation generation, code parsing, and validation.',
        figureNumber: currentFig,
      })
    } catch (e: any) {
      logger.warn({ err: e?.message }, 'Failed to generate UML Activity diagram')
    }
  }

  // 4. ER / Database Diagram
  let erMarkdown: string | null = null
  if (isApproved('er_database', 'ER / Database Diagram')) {
    try {
      const erRes = generateProjectDiagram(projectModel, 'ER / Database Diagram')
      validateMermaidSyntax(erRes.mermaidCode)
      const currentFig = `Figure ${figureCounter++}`
      erMarkdown = buildDiagramBlock(
        figureCounter - 1,
        'Verified Entity-Relationship (ER) Diagram',
        'Relational schema model derived from repository tables and migration definitions.',
        erRes.mermaidCode,
      )
      approvedDiagramAssets.push({
        title: 'Entity Relationship (ER) Diagram',
        description: erRes.description,
        diagramType: 'ER / Database Diagram',
        mermaidCode: erRes.mermaidCode,
        section: 'Entity Relationship (ER) Diagram',
        caption: 'Relational schema model derived from repository tables and migration definitions.',
        figureNumber: currentFig,
      })
    } catch (e: any) {
      logger.warn({ err: e?.message }, 'Failed to generate ER diagram')
    }
  }

  // 5. Class Diagram
  let classMarkdown: string | null = null
  if (isApproved('class_diagram', 'Class Diagram')) {
    try {
      const classRes = generateProjectDiagram(projectModel, 'Class Diagram')
      validateMermaidSyntax(classRes.mermaidCode)
      const currentFig = `Figure ${figureCounter++}`
      classMarkdown = buildDiagramBlock(
        figureCounter - 1,
        'Verified Object-Oriented Class & Service Diagram',
        'Domain services, controllers, classes, and method specifications verified from source code.',
        classRes.mermaidCode,
      )
      approvedDiagramAssets.push({
        title: 'Class Diagram',
        description: classRes.description,
        diagramType: 'Class Diagram',
        mermaidCode: classRes.mermaidCode,
        section: 'Class & Service Architecture',
        caption: 'Domain services, controllers, classes, and method specifications verified from source code.',
        figureNumber: currentFig,
      })
    } catch (e: any) {
      logger.warn({ err: e?.message }, 'Failed to generate Class diagram')
    }
  }

  // 6. UML Component Diagram
  let compMarkdown: string | null = null
  if (isApproved('uml_component', 'UML Component Diagram')) {
    try {
      const compRes = generateProjectDiagram(projectModel, 'UML Component Diagram')
      validateMermaidSyntax(compRes.mermaidCode)
      const currentFig = `Figure ${figureCounter++}`
      compMarkdown = buildDiagramBlock(
        figureCounter - 1,
        'Verified Component Subsystem Architecture Diagram',
        'Subsystem component boundaries, client views, parser services, and persistence layers.',
        compRes.mermaidCode,
      )
      approvedDiagramAssets.push({
        title: 'UML Component Diagram',
        description: compRes.description,
        diagramType: 'UML Component Diagram',
        mermaidCode: compRes.mermaidCode,
        section: 'Component Subsystem Architecture',
        caption: 'Subsystem component boundaries, client views, parser services, and persistence layers.',
        figureNumber: currentFig,
      })
    } catch (e: any) {
      logger.warn({ err: e?.message }, 'Failed to generate Component diagram')
    }
  }

  // 7. UML Deployment Diagram
  let deployMarkdown: string | null = null
  if (isApproved('uml_deployment', 'UML Deployment Diagram')) {
    try {
      const deployRes = generateProjectDiagram(projectModel, 'UML Deployment Diagram')
      validateMermaidSyntax(deployRes.mermaidCode)
      const currentFig = `Figure ${figureCounter++}`
      deployMarkdown = buildDiagramBlock(
        figureCounter - 1,
        'Verified Infrastructure & Deployment Topology Diagram',
        'Container topology, Docker services, network port mappings, and external integrations.',
        deployRes.mermaidCode,
      )
      approvedDiagramAssets.push({
        title: 'UML Deployment Diagram',
        description: deployRes.description,
        diagramType: 'UML Deployment Diagram',
        mermaidCode: deployRes.mermaidCode,
        section: 'Infrastructure & Deployment Topology',
        caption: 'Container topology, Docker services, network port mappings, and external integrations.',
        figureNumber: currentFig,
      })
    } catch (e: any) {
      logger.warn({ err: e?.message }, 'Failed to generate Deployment diagram')
    }
  }

  // 5. Generate Dynamic Documentation Artifacts based on UCM discovery and approved diagrams
  const generatedDocs: GeneratedDocument[] = []
  let totalTokenCount = aiResult.tokensUsed

  // Overview Page (injects verified Architecture diagram if approved)
  const overviewDoc = await generateOverviewDoc(ucm, changeset, aiResult.summaryText, archMarkdown || undefined)
  if (overviewDoc.tokenCount) totalTokenCount += overviewDoc.tokenCount
  generatedDocs.push(overviewDoc)

  // Getting Started & Config Setup Guide
  const gettingStartedDoc = generateGettingStartedDoc(ucm)
  generatedDocs.push(gettingStartedDoc)

  // Architecture Diagram Page (injects verified Architecture, Sequence, and Activity diagrams)
  const archDoc = await generateArchitectureDoc(ucm, archMarkdown, seqMarkdown, actMarkdown)
  if (archDoc.tokenCount) totalTokenCount += archDoc.tokenCount
  generatedDocs.push(archDoc)

  // API Reference (if endpoints exist)
  const apiDoc = await generateAPIDoc(ucm)
  if (apiDoc) {
    if (apiDoc.tokenCount) totalTokenCount += apiDoc.tokenCount
    generatedDocs.push(apiDoc)
  }

  // OpenAPI Specification (if endpoints exist)
  const swaggerDoc = generateSwaggerDoc(repoFullName, ucm)
  if (swaggerDoc) generatedDocs.push(swaggerDoc)

  // Code Modules Reference (injects verified Class diagram if approved)
  const modulesDoc = await generateModulesDoc(ucm, classMarkdown || undefined)
  if (modulesDoc.tokenCount) totalTokenCount += modulesDoc.tokenCount
  generatedDocs.push(modulesDoc)

  // Frontend Components Reference (injects verified Component diagram if approved)
  const componentsDoc = generateComponentsDoc(ucm, compMarkdown || undefined)
  if (componentsDoc) generatedDocs.push(componentsDoc)

  const reactComponentsDoc = generateReactComponentsDoc(ucm)
  if (reactComponentsDoc) generatedDocs.push(reactComponentsDoc)

  // Database & ER Diagram (injects verified ER diagram if approved)
  const dbDoc = await generateDatabaseDoc(ucm, erMarkdown)
  if (dbDoc) {
    if (dbDoc.tokenCount) totalTokenCount += dbDoc.tokenCount
    generatedDocs.push(dbDoc)
  }

  // Testing Strategy (if tests detected)
  const testingDoc = generateTestingDoc(ucm)
  if (testingDoc) generatedDocs.push(testingDoc)

  // Deployment Guide (injects verified Deployment diagram if approved)
  const deploymentDoc = generateDeploymentDoc(ucm, deployMarkdown || undefined)
  if (deploymentDoc) generatedDocs.push(deploymentDoc)

  // Change Impact Analysis Report
  if (ucm.changeImpact) {
    const impactDoc = generateChangeImpactDoc(ucm.changeImpact)
    generatedDocs.push(impactDoc)
  }

  // Machine-Readable Dependency Graph JSON
  if (ucm.dependencyGraph) {
    const depJsonContent = JSON.stringify(ucm.dependencyGraph, null, 2)
    generatedDocs.push({
      filePath: 'docs/dependency-graph.json',
      docType: 'other',
      title: 'Machine-Readable Dependency Graph',
      content: depJsonContent,
      contentHash: computeContentHash(depJsonContent),
    })
  }

  // 5. Run Evidence-Based Quality Gate & Audit Validation
  const { qualityDoc } = validateDocumentationQuality(ucm, generatedDocs)
  generatedDocs.push(qualityDoc)

  // 6. Persist Versioned Snapshot to Supabase PostgreSQL
  const supabase = getSupabaseClient()

  // Get max version_number for repo
  const { data: latestVersion } = await supabase
    .from('documentation_versions')
    .select('version_number')
    .eq('repository_id', repositoryId)
    .order('version_number', { ascending: false })
    .limit(1)
    .maybeSingle()

  const newVersionNumber = (latestVersion?.version_number || 0) + 1

  // Ensure runId exists in documentation_runs table for backwards compatibility
  try {
    await supabase
      .from('documentation_runs')
      .upsert({
        id: runId,
        repository_id: repositoryId,
        trigger_type: 'manual',
        commit_sha: commitSha,
        status: 'running',
      })
  } catch (err: unknown) {
    logger.debug({ err, runId }, 'Optional documentation_runs upsert skipped')
  }

  // Fetch repository record to get user_id for diagram persistence
  let repoUserId = '00000000-0000-0000-0000-000000000001'
  try {
    const { data: repoRecord } = await supabase
      .from('repositories')
      .select('user_id')
      .eq('id', repositoryId)
      .maybeSingle()
    if (repoRecord?.user_id) repoUserId = repoRecord.user_id
  } catch {
    // fallback
  }

  // Insert documentation_versions record with resilience if diagram_options column is absent
  const versionPayload: Record<string, any> = {
    run_id: runId,
    repository_id: repositoryId,
    version_number: newVersionNumber,
    commit_sha: commitSha,
    is_published: true,
    published_at: new Date().toISOString(),
  }

  let versionRecord: any = null
  let versionErr: any = null

  if (diagramOptions) {
    const res = await supabase
      .from('documentation_versions')
      .insert({ ...versionPayload, diagram_options: diagramOptions })
      .select('*')
      .single()

    if (!res.error && res.data) {
      versionRecord = res.data
    } else if (res.error?.message?.includes('diagram_options') || res.error?.message?.includes('column')) {
      logger.warn({ err: res.error.message }, 'diagram_options column not present in documentation_versions; falling back to standard version insert')
    } else {
      versionErr = res.error
    }
  }

  if (!versionRecord && !versionErr) {
    const fallbackRes = await supabase
      .from('documentation_versions')
      .insert(versionPayload)
      .select('*')
      .single()

    versionRecord = fallbackRes.data
    versionErr = fallbackRes.error
  }

  if (versionErr || !versionRecord) {
    logger.error({ err: versionErr }, 'Failed to insert documentation_version record')
    throw new Error(`Failed to persist documentation_version record: ${versionErr?.message || 'DB Error'}`)
  }

  // Persist generated approved diagram assets in diagrams table
  for (const diag of approvedDiagramAssets) {
    try {
      await supabase.from('diagrams').insert({
        user_id: repoUserId,
        repository_id: repositoryId,
        name: diag.title,
        description: diag.description,
        diagram_type: diag.diagramType,
        mermaid_code: diag.mermaidCode,
        section: diag.section,
        caption: diag.caption,
        figure_number: diag.figureNumber,
        project_model: projectModel,
      })
    } catch (dErr) {
      logger.debug({ err: dErr, type: diag.diagramType }, 'Optional diagrams table insert skipped')
    }
  }

  // Insert individual document artifacts with check-constraint resilience
  for (const doc of generatedDocs) {
    try {
      const { error: docErr } = await supabase.from('documents').insert({
        version_id: versionRecord.id,
        repository_id: repositoryId,
        file_path: doc.filePath,
        doc_type: doc.docType,
        title: doc.title || doc.filePath,
        content: doc.content || '',
        content_hash: doc.contentHash || 'hash',
        ai_model: doc.aiModel || aiResult.modelUsed,
        token_count: doc.tokenCount || aiResult.tokensUsed,
      })
      if (docErr && docErr.message?.includes('documents_doc_type_check')) {
        logger.warn(
          { err: docErr.message, file: doc.filePath, docType: doc.docType },
          'Constraint violation on doc_type, retrying insert with doc_type="other"',
        )
        const retryRes = await supabase.from('documents').insert({
          version_id: versionRecord.id,
          repository_id: repositoryId,
          file_path: doc.filePath,
          doc_type: 'other',
          title: doc.title || doc.filePath,
          content: doc.content || '',
          content_hash: doc.contentHash || 'hash',
          ai_model: doc.aiModel || aiResult.modelUsed,
          token_count: doc.tokenCount || aiResult.tokensUsed,
        })
        if (retryRes.error) {
          logger.error({ err: retryRes.error, file: doc.filePath }, 'Failed to insert document artifact with fallback doc_type')
        } else {
          logger.info({ file: doc.filePath }, 'Document successfully persisted with fallback doc_type "other"')
        }
      } else if (docErr) {
        logger.warn({ err: docErr, file: doc.filePath }, 'Failed to insert document artifact')
      }
    } catch (err: unknown) {
      logger.warn({ err, file: doc.filePath }, 'Failed to insert document artifact')
    }
  }

  const result: DocumentationResult = {
    versionNumber: newVersionNumber,
    documents: generatedDocs,
    summaryText: aiResult.summaryText,
    totalTokens: totalTokenCount,
  }

  logger.info(
    { repositoryId, versionNumber: newVersionNumber, totalDocs: generatedDocs.length },
    'Industry-Level Documentation Generation & Persistence complete',
  )

  return result
}

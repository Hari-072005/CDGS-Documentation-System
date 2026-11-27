export interface DiagramTemplate {
  id: string
  name: string
  type: string
  description: string
  code: string
}

export const DIAGRAM_TYPES = [
  'System Architecture',
  'UML Sequence Diagram',
  'Class Diagram',
  'ER / Database Diagram',
  'UML Component Diagram',
  'UML Deployment Diagram',
  'Authentication Flow',
  'Documentation Pipeline Flow',
  'Flowchart',
  'State Diagram',
] as const

export type DiagramType = (typeof DIAGRAM_TYPES)[number]

export const DIAGRAM_TEMPLATES: Record<DiagramType, DiagramTemplate> = {
  'System Architecture': {
    id: 'system-architecture',
    name: 'System Architecture',
    type: 'System Architecture',
    description: 'High-level multi-tier architecture verified from actual CDGS repository: React Frontend, Express Backend, Supabase PostgreSQL, and Redis/BullMQ worker.',
    code: `flowchart TB
    %% Verified CDGS System Architecture
    classDef client fill:#3b82f6,stroke:#1d4ed8,stroke-width:2px,color:#ffffff;
    classDef frontend fill:#0284c7,stroke:#0369a1,stroke-width:2px,color:#ffffff;
    classDef backend fill:#4f46e5,stroke:#3730a3,stroke-width:2px,color:#ffffff;
    classDef database fill:#059669,stroke:#047857,stroke-width:2px,color:#ffffff;
    classDef worker fill:#d97706,stroke:#b45309,stroke-width:2px,color:#ffffff;
    classDef external fill:#64748b,stroke:#475569,stroke-width:2px,color:#ffffff;

    User(["👤 Developer / User"]):::client

    subgraph FrontendLayer["Client Tier — React 18 + Vite (SPA)"]
        Dashboard["Dashboard View"]:::frontend
        Repos["Repositories View"]:::frontend
        RepoDetail["Repository Detail View"]:::frontend
        Diagrams["Diagram Generator View"]:::frontend
        MermaidEngine["MermaidRenderer (SVG/Pan-Zoom)"]:::frontend
    end

    subgraph BackendLayer["Application Tier — Node.js + Express API (/api/v1)"]
        APIGateway["Express Router & Auth Guard"]:::backend
        AuthCtrl["Auth Controller"]:::backend
        RepoCtrl["Repositories Controller"]:::backend
        DiagCtrl["Diagrams Controller"]:::backend
        PipelineCtrl["Pipeline Controller"]:::backend
        AnalyzerSvc["Project Analysis Service"]:::backend
        DocgenSvc["Docgen Engine"]:::backend
    end

    subgraph PersistenceLayer["Data & Messaging Tier"]
        SupabaseDB[("Supabase PostgreSQL\\n(Users, Repos, Docs, Diagrams)")]:::database
        RedisQueue[("Redis Queue Broker\\n(BullMQ Streaming)")]:::worker
        BullWorker["BullMQ Worker Process\\n(Tree-sitter AST & Diff)"]:::worker
    end

    subgraph ExternalTier["External Integrations"]
        GitHubAPI["GitHub REST API & OAuth"]:::external
        PuppeteerEngine["Puppeteer Chromium\\n(PDF & Word Export)"]:::external
    end

    User -->|Browser Actions| FrontendLayer
    FrontendLayer -->|HTTPS REST API + JWT Cookie| APIGateway
    APIGateway --> AuthCtrl
    APIGateway --> RepoCtrl
    APIGateway --> DiagCtrl
    APIGateway --> PipelineCtrl

    AuthCtrl -->|OAuth Token Exchange| GitHubAPI
    AuthCtrl -->|User Record Management| SupabaseDB
    DiagCtrl -->|Scan Workspace AST| AnalyzerSvc
    DiagCtrl -->|Save & Embed Diagrams| SupabaseDB
    PipelineCtrl -->|Enqueue Documentation Jobs| RedisQueue
    RedisQueue --> BullWorker
    BullWorker -->|Checkout Repository| GitHubAPI
    BullWorker -->|Persist Versions & Docs| SupabaseDB
    RepoCtrl -->|Generate PDF / Word| PuppeteerEngine`,
  },

  'UML Sequence Diagram': {
    id: 'uml-sequence',
    name: 'UML Sequence Diagram',
    type: 'UML Sequence Diagram',
    description: 'Chronological message flow for Asynchronous Documentation Generation and Tree-sitter AST analysis.',
    code: `sequenceDiagram
    autonumber
    actor Dev as Developer
    participant Client as React Frontend
    participant API as Repositories API (/api/v1)
    participant Queue as Redis Queue (BullMQ)
    participant Worker as Background Worker
    participant Git as Git Engine (/tmp workspace)
    participant AST as Tree-sitter AST Parser
    participant DB as Supabase PostgreSQL

    Dev->>Client: Click "Run Pipeline & Build Docs"
    Client->>API: POST /repositories/:id/trigger-pipeline
    API->>DB: INSERT INTO pipeline_runs (status: 'queued', stage: 'init')
    API->>Queue: enqueuePipelineJob({ runId, repo, commitSha })
    API-->>Client: 202 Accepted { runId }
    Queue->>Worker: Dispatch DocumentationPipelineJob
    Worker->>DB: UPDATE pipeline_runs (status: 'running', stage: 'clone')
    Worker->>Git: checkoutRepository(commitSha) in isolated workspace
    Git-->>Worker: Verified workspace directory
    Worker->>DB: UPDATE stage = 'diff'
    Worker->>Git: generateChangeSet(beforeSha, afterSha)
    Worker->>AST: detectWorkspaceChangedStructures(workspace, diff)
    AST-->>Worker: Affected classes, functions, and routes
    Worker->>DB: UPDATE stage = 'docgen'
    Worker->>Worker: Generate Markdown artifacts (Architecture, API, DB, Quality)
    Worker->>DB: INSERT INTO documentation_versions & documents
    Worker->>DB: UPDATE pipeline_runs (status: 'success', stage: 'publish')
    Worker->>Git: cleanupWorkspace()
    Client->>API: GET /repositories/:id/docs/latest
    API->>DB: SELECT * FROM documents WHERE version_id = latest
    DB-->>API: Return published documentation snapshot
    API-->>Client: 200 OK { documents, version }
    Client-->>Dev: Display generated documentation and diagrams`,
  },

  'Class Diagram': {
    id: 'class-diagram',
    name: 'Class Diagram',
    type: 'Class Diagram',
    description: 'Object-oriented structural model displaying actual CDGS entities, types, attributes, and relationships.',
    code: `classDiagram
    direction TB

    class User {
        +UUID id
        +String githubLogin
        +String email
        +String githubAccessTokenEnc
        +DateTime createdAt
        +authenticate() Boolean
    }

    class Repository {
        +UUID id
        +UUID userId
        +String owner
        +String name
        +String fullName
        +String defaultBranch
        +String selectedBranch
        +Boolean isActive
        +getTree() TreeItem[]
        +getCommits() CommitItem[]
    }

    class DocumentationVersion {
        +UUID id
        +UUID repositoryId
        +UUID runId
        +Integer versionNumber
        +String commitSha
        +Boolean isPublished
        +DateTime publishedAt
    }

    class Document {
        +UUID id
        +UUID versionId
        +UUID repositoryId
        +String filePath
        +String docType
        +String title
        +String content
        +String contentHash
        +exportPdf() Buffer
        +exportDocx() Buffer
    }

    class Diagram {
        +UUID id
        +UUID userId
        +UUID repositoryId
        +UUID documentId
        +String name
        +String diagramType
        +String mermaidCode
        +String caption
        +renderSvg() SVG
        +insertIntoDoc(docId, section) Document
    }

    class PipelineRun {
        +UUID id
        +UUID repositoryId
        +String commitSha
        +String beforeSha
        +String branch
        +String status
        +String currentStage
        +Integer retryCount
        +trigger(commitSha) void
    }

    class UniversalCodeModel {
        +String repoName
        +String commitSha
        +String primaryLanguage
        +String[] frameworks
        +UCMEntity[] entities
        +UCMRoute[] routes
        +UCMDatabaseTable[] databaseTables
        +DependencyGraph dependencyGraph
    }

    User "1" --> "*" Repository : owns
    User "1" --> "*" Diagram : creates
    Repository "1" --> "*" PipelineRun : executes
    Repository "1" --> "*" DocumentationVersion : versions
    DocumentationVersion "1" --> "*" Document : contains
    PipelineRun "1" ..> "1" UniversalCodeModel : parses_into
    UniversalCodeModel "1" ..> "*" Document : generates
    Diagram "*" ..> "0..1" Document : embedded_in`,
  },

  'ER / Database Diagram': {
    id: 'er-database',
    name: 'ER / Database Diagram',
    type: 'ER / Database Diagram',
    description: 'Entity Relationship schema showing actual PostgreSQL database tables in db/schema.sql and migrations.',
    code: `erDiagram
    USERS {
        uuid id PK
        string github_login
        string email
        string avatar_url
        timestamptz created_at
    }

    REPOSITORIES {
        uuid id PK
        uuid user_id FK
        int github_repo_id
        string owner
        string name
        string full_name
        string default_branch
        boolean is_active
    }

    PIPELINE_RUNS {
        uuid id PK
        uuid repository_id FK
        string commit_sha
        string before_sha
        string status
        string current_stage
        timestamptz created_at
    }

    DOCUMENTATION_VERSIONS {
        uuid id PK
        uuid repository_id FK
        uuid run_id FK
        int version_number
        string commit_sha
        boolean is_published
    }

    DOCUMENTS {
        uuid id PK
        uuid version_id FK
        uuid repository_id FK
        string file_path
        string doc_type
        string title
        text content
        string content_hash
    }

    DIAGRAMS {
        uuid id PK
        uuid user_id FK
        uuid repository_id FK
        uuid document_id FK
        string name
        string diagram_type
        text mermaid_code
        string caption
        timestamptz updated_at
    }

    AUDIT_LOGS {
        uuid id PK
        uuid user_id FK
        string action
        string resource
        uuid resource_id
        timestamptz created_at
    }

    USERS ||--o{ REPOSITORIES : "owns"
    USERS ||--o{ DIAGRAMS : "authors"
    USERS ||--o{ AUDIT_LOGS : "triggers"
    REPOSITORIES ||--o{ PIPELINE_RUNS : "triggers"
    REPOSITORIES ||--o{ DOCUMENTATION_VERSIONS : "versions"
    REPOSITORIES ||--o{ DOCUMENTS : "owns"
    REPOSITORIES ||--o{ DIAGRAMS : "belongs_to"
    PIPELINE_RUNS ||--o| DOCUMENTATION_VERSIONS : "yields"
    DOCUMENTATION_VERSIONS ||--o{ DOCUMENTS : "contains"
    DOCUMENTS ||--o{ DIAGRAMS : "embeds"`,
  },

  'UML Component Diagram': {
    id: 'uml-component',
    name: 'UML Component Diagram',
    type: 'UML Component Diagram',
    description: 'Component architecture detailing cohesive subsystems, boundaries, and internal communication paths.',
    code: `flowchart LR
    %% Verified UML Component Architecture
    subgraph UI_Module["Frontend UI Component [React + Vite]"]
        Pages["Pages (Dashboard, Repositories, Diagrams)"]
        Renderer["MermaidRenderer (SVG Engine)"]
        State["Zustand Client Store"]
    end

    subgraph Gateway_Module["API Server Component [Express.js]"]
        Router["Express Router (/api/v1)"]
        AuthMiddleware["JWT Authentication Guard"]
        Validators["Zod Schema Validation Engine"]
    end

    subgraph Analysis_Module["Analysis & Diagram Component"]
        ProjAnalyzer["Project Analysis Service"]
        DiagGen["Diagram Generator Service"]
        SyntaxValidator["Mermaid Syntax Validator"]
    end

    subgraph Pipeline_Module["Documentation Pipeline Engine"]
        QueueBroker["BullMQ Job Queue"]
        WorkerProcess["Pipeline Worker Process"]
        TreeSitterParser["Tree-sitter AST Multi-language Parser"]
        PDFExport["Puppeteer PDF & Word Service"]
    end

    subgraph Persistence_Module["Database & Storage Component"]
        PostgresClient["Supabase PostgreSQL Client"]
        RedisClient["Redis Connection Client"]
    end

    Pages --> Router
    Router --> AuthMiddleware
    AuthMiddleware --> Validators
    Validators --> ProjAnalyzer
    Validators --> DiagGen
    DiagGen --> SyntaxValidator
    Validators --> QueueBroker
    QueueBroker --> WorkerProcess
    WorkerProcess --> TreeSitterParser
    WorkerProcess --> PDFExport
    DiagGen --> PostgresClient
    WorkerProcess --> PostgresClient
    QueueBroker --> RedisClient`,
  },

  'UML Deployment Diagram': {
    id: 'uml-deployment',
    name: 'UML Deployment Diagram',
    type: 'UML Deployment Diagram',
    description: 'Hardware, container runtime, and network communication topology verified from docker-compose.yml and deployment configurations.',
    code: `flowchart TB
    %% Verified UML Deployment Topology
    subgraph ClientHost["Developer Workstation / Browser Host"]
        BrowserNode["Desktop Web Browser (Chrome/Firefox/Edge)"]
    end

    subgraph ContainerCluster["Docker Compose Container Runtime (Local / Staging Host)"]
        subgraph FrontendContainer["Container: frontend:3000"]
            ViteServer["Vite Static Server / React SPA Bundle"]
        end

        subgraph BackendContainer["Container: backend:3001"]
            NodeProcess["Node.js 20+ Runtime\\nExpress API Gateway"]
            ASTEngine["Tree-sitter C-bindings & AST Parser"]
            ChromiumInstance["Puppeteer Headless Chromium"]
        end

        subgraph WorkerContainer["Container: worker"]
            BullWorkerProcess["BullMQ Asynchronous Background Worker"]
        end

        subgraph RedisContainer["Container: redis:6379"]
            RedisDB["Redis In-memory Storage & PubSub Broker"]
        end
    end

    subgraph CloudServices["Managed Cloud Infrastructure"]
        SupabaseCloud["Supabase Managed PostgreSQL (Port 5432 / HTTPS)"]
        GitHubCloud["GitHub API & Git Cloud (github.com)"]
    end

    BrowserNode -->|HTTP 3000| ViteServer
    BrowserNode -->|HTTP 3001 / REST API| NodeProcess
    NodeProcess -->|TCP 6379 (BullMQ Stream)| RedisDB
    WorkerContainer -->|TCP 6379 (Consume Jobs)| RedisDB
    NodeProcess -->|HTTPS / SSL (Postgres Wire)| SupabaseCloud
    WorkerContainer -->|HTTPS / SSL (Postgres Wire)| SupabaseCloud
    NodeProcess -->|HTTPS REST| GitHubCloud
    WorkerContainer -->|Git Clone / HTTPS| GitHubCloud`,
  },

  'Authentication Flow': {
    id: 'auth-flow',
    name: 'Authentication Flow',
    type: 'Authentication Flow',
    description: 'Detailed sequence of GitHub OAuth 2.0 callback, JWT cookie issuance, and protected route access.',
    code: `sequenceDiagram
    autonumber
    actor Dev as Developer / User
    participant Client as React SPA Client
    participant API as Express API (/api/v1/auth)
    participant GitHub as GitHub OAuth 2.0
    participant Supabase as Supabase PostgreSQL

    Dev->>Client: Click "Sign in with GitHub"
    Client->>GitHub: Redirect to GitHub OAuth Authorization
    Dev->>GitHub: Authorize Application
    GitHub-->>API: Redirect with authorization code (/callback)
    API->>GitHub: POST /login/oauth/access_token (code, client_secret)
    GitHub-->>API: Return access_token & user profile
    API->>Supabase: UPSERT user into users (github_id, login, token_enc)
    Supabase-->>API: Return user record UUID
    API->>API: Generate HMAC SHA-256 JWT (expires 7 days)
    API-->>Client: Set httpOnly cookie 'cdgs_token' & Redirect to /dashboard
    Client->>API: GET /api/v1/auth/me (Cookie: cdgs_token)
    API->>API: Verify JWT signature & extract userId
    API-->>Client: 200 OK { user: profile }
    Client-->>Dev: Render Dashboard with Connected Repositories`,
  },

  'Documentation Pipeline Flow': {
    id: 'doc-pipeline-flow',
    name: 'Documentation Pipeline Flow',
    type: 'Documentation Pipeline Flow',
    description: 'Step-by-step decision tree for Change Detection, AST Parsing, and Documentation Quality Gate.',
    code: `flowchart TD
    Start([Push / Manual Trigger]) --> FetchDiff[Fetch Git Diff: BeforeSha vs AfterSha]
    FetchDiff --> ParseAST[Tree-sitter AST Parser Engine]
    ParseAST --> ChangeCheck{Structural Code Changes Detected?}
    ChangeCheck -- No --> MarkUnchanged[Mark Documentation as Up-To-Date]
    ChangeCheck -- Yes --> ImpactAnalysis[Compute Change Impact Graph]
    ImpactAnalysis --> GenOverview[Generate Overview & Readme]
    ImpactAnalysis --> GenArch[Generate Architecture & Mermaid Diagrams]
    ImpactAnalysis --> GenAPI[Generate OpenAPI / Swagger Docs]
    ImpactAnalysis --> GenDB[Generate Schema & ER Diagrams]
    GenOverview & GenArch & GenAPI & GenDB --> QualityGate[Evidence-Based Quality Gate Audit]
    QualityGate --> ScoreCheck{Quality Score >= 70%?}
    ScoreCheck -- Yes --> PublishVersion[Publish Documentation Version in Supabase]
    ScoreCheck -- No --> FlagAudit[Attach Quality Audit Warnings & Publish]
    PublishVersion --> Notify[Create Notification & Ready for PDF/Word Export]
    FlagAudit --> Notify`,
  },

  'Flowchart': {
    id: 'flowchart',
    name: 'Flowchart',
    type: 'Flowchart',
    description: 'Logical decision and data flow for Project-Aware Diagram Generation.',
    code: `flowchart TD
    Start([User Requests Diagram]) --> SelectRepo[Select Repository or Current CDGS Project]
    SelectRepo --> Analyze[Project Analysis Pipeline]
    Analyze --> ScanManifest[Inspect package.json, Dockerfile, SQL schemas]
    ScanManifest --> ExtractEntities[Language-aware AST Entity Extraction]
    ExtractEntities --> CompileModel[Generate Structured ProjectModel with Evidence]
    CompileModel --> ChooseType{Selected Diagram Type}
    ChooseType -->|Architecture| GenArch[Build Tiered Flowchart with Protocols]
    ChooseType -->|UML Sequence| GenSeq[Map Real Workflow Message Flow]
    ChooseType -->|Class Diagram| GenClass[Map Verified OOP Entities & Associations]
    ChooseType -->|ER Diagram| GenER[Map SQL Tables & Foreign Keys]
    GenArch & GenSeq & GenClass & GenER --> Validate[Validate Mermaid Syntax]
    Validate --> Render[Live Interactive Preview with Pan/Zoom]
    Render --> Action{User Action}
    Action -->|Refine| RefinePrompt[Natural Language Prompt Grounded in Facts]
    RefinePrompt --> Validate
    Action -->|Save| SaveDB[Persist to Diagrams Table]
    Action -->|Add to Doc| InsertDoc[Embed Rendered Figure into Documentation Markdown]
    Action -->|Export| ExportFiles[Export SVG / PNG / Word .docx / PDF]`,
  },

  'State Diagram': {
    id: 'state-diagram',
    name: 'State Diagram',
    type: 'State Diagram',
    description: 'Complete lifecycle state machine for diagram authoring, verification, refinement, and persistence.',
    code: `stateDiagram-v2
    [*] --> Discovered : Select Repository
    Discovered --> Analyzed : Scan Source Code & Schemas
    Analyzed --> Generated : Generate Verified Diagram
    Generated --> Previewing : Live SVG Rendering
    Previewing --> Refinement : User Enters Natural Language Prompt
    Refinement --> Validating : Check Mermaid Syntax
    Validating --> Previewing : Syntax Verified
    Validating --> SyntaxError : Invalid Tokens Detected
    SyntaxError --> Editing : Edit Code in Live Editor
    Editing --> Validating : Re-render
    Previewing --> Saved : Save to User Account
    Saved --> InsertedToDocument : Click "Add to Document"
    InsertedToDocument --> Exported : Export as PDF / Word (.docx) / SVG
    Exported --> [*]`,
  },
}

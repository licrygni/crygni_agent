export interface PermissionItem {
  id: number;
  code: string;
  name: string;
  description: string | null;
}

export interface RoleItem {
  id: number;
  code: string;
  name: string;
  description: string | null;
  permissions: PermissionItem[];
}

export interface UserItem {
  id: number;
  username: string;
  email: string;
  is_active: boolean;
  roles?: RoleItem[];
  last_login?: string | null;
}

export interface KnowledgeChunk {
  id: string;
  docId: string;
  docTitle: string;
  index: number;
  content: string;
  tokens: number;
  allowedRoles: string[]; // RBAC role codes; ["*"] means public to all employees
  keywords: string[];
}

export interface KnowledgeDocument {
  id: string;
  kbId: string;
  title: string;
  fileSize: string;
  fileType: "PDF" | "DOCX" | "MD" | "XLSX";
  chunkCount: number;
  status: "ready" | "indexing" | "failed";
  enabled: boolean;
  allowedRoles: string[];
  updatedAt: string;
  minioObjectKey: string;
}

export interface KnowledgeBaseItem {
  id: string;
  name: string;
  description: string;
  embeddingModel: string;
  docCount: number;
  totalChunks: number;
  boundAgentCount: number;
  allowedRoles: string[];
  updatedAt: string;
}

export interface AgentItem {
  id: string;
  name: string;
  subtitle: string;
  description: string;
  category: "人事行政" | "研发提效" | "法务财务" | "客户服务";
  avatarBg: string;
  iconKey: "users" | "code" | "scale" | "wallet";
  status: "published" | "draft";
  version: string;
  modelId: string;
  temperature: number;
  topP: number;
  historyTurns: number;
  systemPrompt: string;
  kbIds: string[];
  topK: number;
  rerankEnabled: boolean;
  scoreThreshold: number;
  allowedRoles: string[]; // Who can see/use this agent
  openingMessage: string;
  suggestedQuestions: string[];
  callsToday: number;
  avgLatencyMs: number;
  satisfactionRate: number;
  updatedAt: string;
}

export interface ModelProviderItem {
  id: string;
  name: string;
  vendor: string;
  baseUrl: string;
  apiKey: string;
  configured: boolean;
  isLocal: boolean;
  latencyMs: number;
  models: Array<{
    id: string;
    name: string;
    type: "LLM" | "Embedding" | "Rerank";
    contextWindow: string;
    pricePer1k: string;
    enabled: boolean;
    isDefault?: boolean;
  }>;
}

export interface PromptTemplateItem {
  id: string;
  name: string;
  category: string;
  description: string;
  version: string;
  updatedBy: string;
  updatedAt: string;
  usedByAgents: number;
  content: string;
  versions: Array<{
    version: string;
    note: string;
    author: string;
    date: string;
  }>;
}

export interface TraceRetrievalHit {
  chunkId: string;
  docTitle: string;
  content: string;
  vectorScore: number;
  rerankScore: number;
  allowedRoles: string[];
  filteredReason?: "rbac_denied" | "below_threshold";
}

export interface MessageTrace {
  traceId: string;
  rolePerspective: string;
  roleLabel: string;
  modelUsed: string;
  fallbackTriggered?: string;
  totalMs: number;
  ttftMs: number;
  promptTokens: number;
  completionTokens: number;
  estimatedCostYuan: number;
  steps: Array<{
    name: string;
    category: "rewrite" | "retrieval" | "acl" | "rerank" | "llm";
    startMs: number;
    durationMs: number;
    detail: string;
  }>;
  hits: TraceRetrievalHit[];
  assembledPromptPreview: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  thinking?: string;
  citations?: Array<{
    index: number;
    chunkId: string;
    docTitle: string;
    excerpt: string;
    score: number;
    minioKey: string;
    allowedRoles: string[];
  }>;
  trace?: MessageTrace;
  feedback?: "up" | "down" | null;
  timestamp: string;
}

export const ROLE_LABELS: Record<string, string> = {
  "*": "全员公开",
  super_admin: "超级管理员",
  hr_admin: "HR 管理员",
  rd_lead: "研发负责人",
  finance_admin: "财务合规官",
  employee: "普通员工",
};

export const INITIAL_DEMO_PERMISSIONS: PermissionItem[] = [
  { id: 1, code: "user:list", name: "查看用户列表", description: "允许分页查询企业账号信息" },
  { id: 2, code: "user:create", name: "新增企业用户", description: "允许创建新员工账号" },
  { id: 3, code: "user:delete", name: "删除用户账号", description: "允许删除或回收离职员工账号" },
  { id: 4, code: "user:assign_role", name: "分配用户角色", description: "允许调整用户所属角色集合" },
  { id: 5, code: "role:list", name: "查看角色列表", description: "允许查看所有企业角色" },
  { id: 6, code: "role:manage", name: "管理角色与授权", description: "允许新建、编辑角色并配置权限树" },
  { id: 7, code: "permission:manage", name: "管理权限点", description: "允许维护系统细粒度权限标识" },
  { id: 8, code: "agent:use", name: "使用智能体对话", description: "允许在智能体广场发起对话与反馈" },
  { id: 9, code: "agent:studio", name: "编排与调试智能体", description: "允许进入编排台修改提示词与挂载知识库" },
  { id: 10, code: "agent:publish", name: "发布与对外嵌入", description: "允许发布版本并生成网页挂件/API Key" },
  { id: 11, code: "kb:read", name: "检索企业知识库", description: "允许检索角色授权范围内的知识库片段" },
  { id: 12, code: "kb:manage", name: "维护知识库文档", description: "允许上传文档至 MinIO、切片与召回测试" },
  { id: 13, code: "model:manage", name: "配置大模型网关", description: "允许管理供应商 API Key 与降级配额" },
  { id: 14, code: "audit:trace", name: "查看 X-Ray 链路透视", description: "允许查看问答全链路耗时、召回与成本" },
];

export const INITIAL_DEMO_ROLES: RoleItem[] = [
  {
    id: 1,
    code: "super_admin",
    name: "超级管理员",
    description: "拥有平台全部管理、模型密钥、RBAC 权限与全局知识库访问权限",
    permissions: INITIAL_DEMO_PERMISSIONS,
  },
  {
    id: 2,
    code: "hr_admin",
    name: "HR 管理员",
    description: "可编排人事行政类 Agent，维护《员工手册》及《薪酬职级》涉密文档",
    permissions: INITIAL_DEMO_PERMISSIONS.filter((p) =>
      ["agent:use", "agent:studio", "agent:publish", "kb:read", "kb:manage", "audit:trace"].includes(p.code)
    ),
  },
  {
    id: 3,
    code: "rd_lead",
    name: "研发负责人",
    description: "可维护研发排障知识库、编排技术类 Agent 与查看 Trace 链路",
    permissions: INITIAL_DEMO_PERMISSIONS.filter((p) =>
      ["agent:use", "agent:studio", "kb:read", "kb:manage", "audit:trace"].includes(p.code)
    ),
  },
  {
    id: 4,
    code: "employee",
    name: "普通员工",
    description: "仅可使用已授权的智能体广场对话，自动屏蔽高密级薪酬与合同文档",
    permissions: INITIAL_DEMO_PERMISSIONS.filter((p) => ["agent:use", "kb:read"].includes(p.code)),
  },
];

export const INITIAL_DEMO_USERS: UserItem[] = [
  {
    id: 1,
    username: "admin",
    email: "admin@chenguang.ai",
    is_active: true,
    roles: [INITIAL_DEMO_ROLES[0]],
    last_login: "2026-12-22 19:20:11",
  },
  {
    id: 2,
    username: "hr_chen",
    email: "chen.hr@chenguang.ai",
    is_active: true,
    roles: [INITIAL_DEMO_ROLES[1], INITIAL_DEMO_ROLES[3]],
    last_login: "2026-12-22 17:45:02",
  },
  {
    id: 3,
    username: "rd_wang",
    email: "wang.lei@chenguang.ai",
    is_active: true,
    roles: [INITIAL_DEMO_ROLES[2], INITIAL_DEMO_ROLES[3]],
    last_login: "2026-12-22 18:10:49",
  },
  {
    id: 4,
    username: "staff_zhang",
    email: "zhang.ming@chenguang.ai",
    is_active: true,
    roles: [INITIAL_DEMO_ROLES[3]],
    last_login: "2026-12-22 16:03:28",
  },
  {
    id: 5,
    username: "intern_li",
    email: "li.xiao@chenguang.ai",
    is_active: false,
    roles: [INITIAL_DEMO_ROLES[3]],
    last_login: "2026-11-30 10:12:00",
  },
];

export const INITIAL_KNOWLEDGE_BASES: KnowledgeBaseItem[] = [
  {
    id: "kb-hr",
    name: "晨光人事制度与薪酬库",
    description: "包含全员可见的考勤/报销手册，以及仅限 HR 管理员与超管检索的薪酬职级保密制度。",
    embeddingModel: "bge-m3 (1024d)",
    docCount: 3,
    totalChunks: 86,
    boundAgentCount: 2,
    allowedRoles: ["*", "hr_admin", "super_admin"],
    updatedAt: "2026-12-22 14:30",
  },
  {
    id: "kb-rd",
    name: "研发架构规范与故障排查库",
    description: "FastAPI 异步最佳实践、MySQL 慢查询排查、Redis 雪崩应急预案与发布 SOP。",
    embeddingModel: "bge-m3 (1024d)",
    docCount: 2,
    totalChunks: 64,
    boundAgentCount: 1,
    allowedRoles: ["rd_lead", "super_admin", "employee"],
    updatedAt: "2026-12-21 19:05",
  },
  {
    id: "kb-legal",
    name: "法务合同红线与报价底价库",
    description: "采购与 SaaS 销售合同标准条款审查红线、违约金上限及内部渠道底价表（高密级）。",
    embeddingModel: "text-embedding-v3",
    docCount: 2,
    totalChunks: 42,
    boundAgentCount: 1,
    allowedRoles: ["finance_admin", "super_admin"],
    updatedAt: "2026-12-20 11:18",
  },
];

export const INITIAL_KB_DOCS: KnowledgeDocument[] = [
  {
    id: "doc-hr-1",
    kbId: "kb-hr",
    title: "2026晨光科技员工考勤与休假管理办法.pdf",
    fileSize: "1.8 MB",
    fileType: "PDF",
    chunkCount: 34,
    status: "ready",
    enabled: true,
    allowedRoles: ["*"],
    updatedAt: "2026-12-22 10:15",
    minioObjectKey: "chenguang-agent/kb-hr/2026_attendance_policy.pdf",
  },
  {
    id: "doc-hr-2",
    kbId: "kb-hr",
    title: "【机密】P5-P9 职级薪酬带宽与年终奖系数表.xlsx",
    fileSize: "420 KB",
    fileType: "XLSX",
    chunkCount: 18,
    status: "ready",
    enabled: true,
    allowedRoles: ["hr_admin", "super_admin"],
    updatedAt: "2026-12-22 14:30",
    minioObjectKey: "chenguang-agent/kb-hr/confidential_salary_bands_2026.xlsx",
  },
  {
    id: "doc-hr-3",
    kbId: "kb-hr",
    title: "差旅住宿与日常费用报销标准（2026修订）.docx",
    fileSize: "960 KB",
    fileType: "DOCX",
    chunkCount: 34,
    status: "indexing",
    enabled: true,
    allowedRoles: ["*"],
    updatedAt: "2026-12-22 19:25",
    minioObjectKey: "chenguang-agent/kb-hr/reimbursement_2026.docx",
  },
  {
    id: "doc-rd-1",
    kbId: "kb-rd",
    title: "FastAPI 异步连接池与高并发排障指南.md",
    fileSize: "245 KB",
    fileType: "MD",
    chunkCount: 38,
    status: "ready",
    enabled: true,
    allowedRoles: ["*"],
    updatedAt: "2026-12-21 19:05",
    minioObjectKey: "chenguang-agent/kb-rd/fastapi_async_runbook.md",
  },
  {
    id: "doc-rd-2",
    kbId: "kb-rd",
    title: "生产环境数据库应急回滚权限与堡垒机SOP.pdf",
    fileSize: "1.1 MB",
    fileType: "PDF",
    chunkCount: 26,
    status: "ready",
    enabled: true,
    allowedRoles: ["rd_lead", "super_admin"],
    updatedAt: "2026-12-19 16:40",
    minioObjectKey: "chenguang-agent/kb-rd/prod_db_emergency_sop.pdf",
  },
];

export const INITIAL_KB_CHUNKS: KnowledgeChunk[] = [
  {
    id: "chk-hr-001",
    docId: "doc-hr-1",
    docTitle: "2026晨光科技员工考勤与休假管理办法.pdf",
    index: 1,
    content:
      "第三章 年假与调休：正式员工累计工作已满1年不满10年的，享受带薪年假5天；已满10年不满20年的，享受10天。试用期员工暂不享受公司额外福利年假，但可按国家法定工龄折算使用，需提前3个工作日在 OA 提交审批。",
    tokens: 128,
    allowedRoles: ["*"],
    keywords: ["年假", "试用期", "OA审批", "考勤"],
  },
  {
    id: "chk-hr-002",
    docId: "doc-hr-1",
    docTitle: "2026晨光科技员工考勤与休假管理办法.pdf",
    index: 2,
    content:
      "第四章 弹性打卡制度：研发与产品序列实行弹性工时，核心在岗时间为 10:00 - 17:30，每日满 8 小时即可。每月允许 3 次 15 分钟内免扣款迟到豁免；加班至 21:00 后次日可推迟至 10:30 打卡并享免费打车券。",
    tokens: 116,
    allowedRoles: ["*"],
    keywords: ["弹性打卡", "加班", "迟到", "打车券"],
  },
  {
    id: "chk-hr-003",
    docId: "doc-hr-2",
    docTitle: "【机密】P5-P9 职级薪酬带宽与年终奖系数表.xlsx",
    index: 1,
    content:
      "【高密级·仅HR/高管】2026年度技术职级月薪带宽参考：P6 高级工程师 26K-38K，P7 技术专家 38K-55K，P8 资深专家 55K-80K。绩效评定为 S 级员工年终奖系数为 4.5-6 个月，A 级为 3-4 个月，B 级为 1.5-2.5 个月。",
    tokens: 134,
    allowedRoles: ["hr_admin", "super_admin"],
    keywords: ["薪酬", "职级", "P7", "年终奖", "机密"],
  },
  {
    id: "chk-hr-004",
    docId: "doc-hr-3",
    docTitle: "差旅住宿与日常费用报销标准（2026修订）.docx",
    index: 1,
    content:
      "一线城市（北上广深）出差住宿上限为 650 元/晚，新一线城市 500 元/晚；每日餐饮补贴 120 元。所有报销单需在返程后 15 个自然日内附电子发票上传财务系统，单笔超 5000 元需部门 VP 复核。",
    tokens: 112,
    allowedRoles: ["*"],
    keywords: ["报销", "差旅", "住宿标准", "发票"],
  },
  {
    id: "chk-rd-001",
    docId: "doc-rd-1",
    docTitle: "FastAPI 异步连接池与高并发排障指南.md",
    index: 1,
    content:
      "当日志出现 `QueuePool limit of size 5 overflow 10 reached` 时，说明 SQLAlchemy 异步连接池耗尽。排查步骤：1) 检查是否存在忘记 `await` 或阻塞同步 IO 卡住事件循环；2) 检查慢 SQL 是否导致连接归还延迟；3) 结合 `DB_POOL_PRE_PING=True` 防止 MySQL wait_timeout 断开陈旧连接。",
    tokens: 145,
    allowedRoles: ["*"],
    keywords: ["FastAPI", "连接池", "SQLAlchemy", "慢SQL", "排障"],
  },
  {
    id: "chk-rd-002",
    docId: "doc-rd-2",
    docTitle: "生产环境数据库应急回滚权限与堡垒机SOP.pdf",
    index: 1,
    content:
      "【生产受限】仅限 rd_lead 及以上角色可申请生产 MySQL 应急写权限。执行 Alembic 降级回滚前必须先通过堡垒机触发快照备份，并由双人复核确认 `alembic downgrade -1` 影响行数。",
    tokens: 109,
    allowedRoles: ["rd_lead", "super_admin"],
    keywords: ["生产环境", "回滚", "堡垒机", "Alembic"],
  },
];

export const INITIAL_AGENTS: AgentItem[] = [
  {
    id: "agent-hr",
    name: "HR 制度与考勤助手",
    subtitle: "支持考勤年假、差旅报销及分级薪酬制度安全问答",
    description:
      "内置晨光科技 2026 最新人事政策，支持按登录人 RBAC 角色自动隔离机密薪酬表，所有回复附原文溯源角标。",
    category: "人事行政",
    avatarBg: "from-blue-600 to-indigo-600",
    iconKey: "users",
    status: "published",
    version: "v2.3",
    modelId: "deepseek-chat",
    temperature: 0.2,
    topP: 0.85,
    historyTurns: 6,
    systemPrompt: `你是晨光科技的官方 HR 制度助手，当前服务员工所属部门为 {{department}}。
请严格遵守以下规则：
1. 只能依据检索到的企业知识库片段回答，禁止编造制度条款。
2. 回答关键数据时使用 [1]、[2] 标注引用来源。
3. 若知识库中无相关内容或因权限过滤未返回机密片段，请礼貌说明「当前账号权限不足或暂无相关公开制度，请联系 HRBP 核实」。`,
    kbIds: ["kb-hr"],
    topK: 4,
    rerankEnabled: true,
    scoreThreshold: 0.55,
    allowedRoles: ["*"],
    openingMessage: "你好！我是晨光科技 HR 制度助手。你可以问我考勤弹性工时、年假规则、差旅报销标准等问题，试着对比不同角色查询「薪酬职级」看看权限隔离效果 👇",
    suggestedQuestions: [
      "试用期员工可以请年假吗？弹性打卡怎么算？",
      "P7 职级的薪酬带宽和 S 级年终奖系数是多少？（测试权限隔离）",
      "去上海出差住宿报销上限是多少钱？",
    ],
    callsToday: 412,
    avgLatencyMs: 1280,
    satisfactionRate: 96.4,
    updatedAt: "2026-12-22 15:10",
  },
  {
    id: "agent-rd",
    name: "研发故障排查与规范助手",
    subtitle: "FastAPI / MySQL / Redis 排障手册与应急回滚顾问",
    description:
      "接入研发部架构规范与生产 SOP，快速定位连接池耗尽、缓存雪崩等高频线上问题，受限生产操作自动校验研发负责人权限。",
    category: "研发提效",
    avatarBg: "from-emerald-600 to-teal-600",
    iconKey: "code",
    status: "published",
    version: "v1.8",
    modelId: "deepseek-reasoner",
    temperature: 0.1,
    topP: 0.8,
    historyTurns: 8,
    systemPrompt: `你是晨光科技资深架构排障助手，面向 {{role_name}} 提供精准的根因分析与可执行命令。
输出请按「可能根因 → 排查步骤 → 建议修复」结构化给出，并标注引用的内部文档。`,
    kbIds: ["kb-rd"],
    topK: 4,
    rerankEnabled: true,
    scoreThreshold: 0.5,
    allowedRoles: ["rd_lead", "super_admin", "employee"],
    openingMessage: "你好！遇到线上报错、SQLAlchemy 连接池告警或部署问题，直接把报错堆栈贴给我即可。",
    suggestedQuestions: [
      "FastAPI 报 QueuePool limit reached 连接池耗尽怎么排查？",
      "生产环境数据库需要 Alembic 应急回滚的审批和步骤是什么？",
    ],
    callsToday: 308,
    avgLatencyMs: 1640,
    satisfactionRate: 94.8,
    updatedAt: "2026-12-21 20:02",
  },
  {
    id: "agent-legal",
    name: "法务合同风险初审助手",
    subtitle: "识别 SaaS 采购与销售合同中的违约金、知识产权红线",
    description: "基于公司法务红线库自动扫描合同条款风险并给出修订建议（仅限管理员及法务财务角色可见）。",
    category: "法务财务",
    avatarBg: "from-violet-600 to-purple-600",
    iconKey: "scale",
    status: "published",
    version: "v1.2",
    modelId: "qwen-max",
    temperature: 0.15,
    topP: 0.8,
    historyTurns: 4,
    systemPrompt: `你是企业法务合规初审专家，请对比公司《合同红线手册》逐条标注高/中/低风险并给出替代措辞。`,
    kbIds: ["kb-legal"],
    topK: 5,
    rerankEnabled: true,
    scoreThreshold: 0.6,
    allowedRoles: ["finance_admin", "super_admin"],
    openingMessage: "请粘贴需要初审的合同条款片段，我将对照公司法务红线库为您标出风险点。",
    suggestedQuestions: [
      "对方要求违约金设为合同总额的 30%，符合公司红线吗？",
      "数据归属条款该如何修改以保护我方模型资产？",
    ],
    callsToday: 126,
    avgLatencyMs: 1890,
    satisfactionRate: 98.1,
    updatedAt: "2026-12-20 11:40",
  },
  {
    id: "agent-support",
    name: "官网智能文档客服（可嵌入）",
    subtitle: "面向外部访客的产品文档问答，支持一键嵌入网页挂件",
    description: "已开启对外嵌入挂件与 OpenAI 兼容 API 模式，可一键复制到公司官网或开源文档站使用。",
    category: "客户服务",
    avatarBg: "from-amber-500 to-orange-600",
    iconKey: "wallet",
    status: "draft",
    version: "v0.9-beta",
    modelId: "qwen-plus",
    temperature: 0.35,
    topP: 0.9,
    historyTurns: 5,
    systemPrompt: `你是晨光智能体平台的官网技术支持客服，请用简洁友好的语气解答产品部署与功能问题。`,
    kbIds: ["kb-rd"],
    topK: 3,
    rerankEnabled: false,
    scoreThreshold: 0.5,
    allowedRoles: ["*"],
    openingMessage: "欢迎来到晨光智能体平台！关于私有化部署、RBAC 权限隔离或接口接入的问题，随时问我。",
    suggestedQuestions: [
      "如何使用 Docker Compose 一键部署本平台？",
      "支持接入内网本地部署的 Ollama 大模型吗？",
    ],
    callsToday: 89,
    avgLatencyMs: 920,
    satisfactionRate: 92.5,
    updatedAt: "2026-12-22 18:05",
  },
];

export const INITIAL_PROVIDERS: ModelProviderItem[] = [
  {
    id: "deepseek",
    name: "DeepSeek 深度求索",
    vendor: "OpenAI Compatible",
    baseUrl: "https://api.deepseek.com/v1",
    apiKey: "demo-only-deepseek",
    configured: true,
    isLocal: false,
    latencyMs: 318,
    models: [
      {
        id: "deepseek-chat",
        name: "DeepSeek-V3 (Chat)",
        type: "LLM",
        contextWindow: "64K",
        pricePer1k: "¥0.002",
        enabled: true,
        isDefault: true,
      },
      {
        id: "deepseek-reasoner",
        name: "DeepSeek-R1 (Reasoner)",
        type: "LLM",
        contextWindow: "64K",
        pricePer1k: "¥0.008",
        enabled: true,
      },
    ],
  },
  {
    id: "qwen",
    name: "阿里云百炼 · 通义千问",
    vendor: "DashScope",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    apiKey: "demo-only-qwen",
    configured: true,
    isLocal: false,
    latencyMs: 245,
    models: [
      {
        id: "qwen-max",
        name: "Qwen-Max",
        type: "LLM",
        contextWindow: "128K",
        pricePer1k: "¥0.020",
        enabled: true,
      },
      {
        id: "qwen-plus",
        name: "Qwen-Plus (备选降级)",
        type: "LLM",
        contextWindow: "128K",
        pricePer1k: "¥0.004",
        enabled: true,
      },
      {
        id: "text-embedding-v3",
        name: "text-embedding-v3",
        type: "Embedding",
        contextWindow: "8K",
        pricePer1k: "¥0.0007",
        enabled: true,
      },
    ],
  },
  {
    id: "ollama",
    name: "Ollama 内网私有化节点",
    vendor: "Local Intranet",
    baseUrl: "http://192.168.10.24:11434/v1",
    apiKey: "ollama-local-no-key",
    configured: true,
    isLocal: true,
    latencyMs: 62,
    models: [
      {
        id: "qwen2.5:14b-instruct",
        name: "Qwen2.5-14B (涉密内网专用)",
        type: "LLM",
        contextWindow: "32K",
        pricePer1k: "¥0.000 (私有算力)",
        enabled: true,
      },
      {
        id: "bge-m3",
        name: "BGE-M3 向量模型",
        type: "Embedding",
        contextWindow: "8K",
        pricePer1k: "¥0.000 (私有算力)",
        enabled: true,
        isDefault: true,
      },
      {
        id: "bge-reranker-v2-m3",
        name: "BGE-Reranker-v2",
        type: "Rerank",
        contextWindow: "4K",
        pricePer1k: "¥0.000 (私有算力)",
        enabled: true,
      },
    ],
  },
  {
    id: "openai",
    name: "OpenAI 官方 / 代理网关",
    vendor: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    apiKey: "",
    configured: false,
    isLocal: false,
    latencyMs: 0,
    models: [
      {
        id: "gpt-4o",
        name: "GPT-4o",
        type: "LLM",
        contextWindow: "128K",
        pricePer1k: "¥0.036",
        enabled: false,
      },
    ],
  },
];

export const INITIAL_PROMPTS: PromptTemplateItem[] = [
  {
    id: "prm-1",
    name: "企业严格溯源 RAG 问答模板",
    category: "知识库问答",
    description: "强制大模型只依据召回片段作答，拒绝幻觉并规范输出 [1] 引用角标。",
    version: "v2.4",
    updatedBy: "admin",
    updatedAt: "2026-12-22 11:20",
    usedByAgents: 3,
    content: `你是 {{company_name}} 的 {{assistant_role}}，当前服务对象的角色是 {{user_role}}。

【严格约束】
1. 你必须且仅能依据下方 <context> 提供的企业知识库原文回答，严禁自行编造数字、条款或政策。
2. 涉及关键制度或标准时，必须在句末标注来源编号如 [1]、[2]。
3. 若 <context> 为空或无法回答，请回复：「未在您当前权限可访问的知识库中找到相关规定，建议联系 {{contact_owner}} 确认。」`,
    versions: [
      { version: "v2.4", note: "强化无权限召回时的礼貌拒答话术", author: "admin", date: "2026-12-22" },
      { version: "v2.3", note: "新增 {{user_role}} 上下文注入变量", author: "hr_chen", date: "2026-12-18" },
      { version: "v2.0", note: "统一引用角标格式为 [1][2]", author: "admin", date: "2026-12-10" },
    ],
  },
  {
    id: "prm-2",
    name: "生产故障根因排查（结构化输出）",
    category: "研发运维",
    description: "引导模型按「根因假设 → 排查命令 → 修复方案」输出，适配 FastAPI/MySQL 堆栈分析。",
    version: "v1.6",
    updatedBy: "rd_wang",
    updatedAt: "2026-12-21 16:40",
    usedByAgents: 1,
    content: `你是资深 SRE 与后端架构师，负责协助排查 {{service_name}}（技术栈：{{tech_stack}}）的线上异常。

请按以下三段式 Markdown 输出：
### 1. 最可能的根因（按概率排序）
### 2. 立即执行的诊断命令 / SQL
### 3. 长期加固方案（附配置建议）`,
    versions: [
      { version: "v1.6", note: "增加技术栈变量与 SQL 排查段落", author: "rd_wang", date: "2026-12-21" },
      { version: "v1.0", note: "初始版本", author: "rd_wang", date: "2026-12-05" },
    ],
  },
  {
    id: "prm-3",
    name: "商业合同红线审查专家",
    category: "法务合规",
    description: "自动对照公司法务底线识别违约金、账期、知识产权归属风险。",
    version: "v1.2",
    updatedBy: "admin",
    updatedAt: "2026-12-19 09:50",
    usedByAgents: 1,
    content: `你是 {{company_name}} 法务审核顾问。请审查以下 {{contract_type}} 合同条款，输出风险等级（高/中/低）、违反的公司条款编号以及可直接复制替换的修订措辞。`,
    versions: [
      { version: "v1.2", note: "增加修订措辞直接输出要求", author: "admin", date: "2026-12-19" },
    ],
  },
];

export const DASHBOARD_TREND_DATA = [
  { date: "12-16", calls: 680, tokensK: 1420, cost: 11.2 },
  { date: "12-17", calls: 820, tokensK: 1790, cost: 14.1 },
  { date: "12-18", calls: 760, tokensK: 1650, cost: 13.0 },
  { date: "12-19", calls: 980, tokensK: 2110, cost: 16.5 },
  { date: "12-20", calls: 1090, tokensK: 2290, cost: 17.8 },
  { date: "12-21", calls: 1160, tokensK: 2380, cost: 18.4 },
  { date: "12-22", calls: 1246, tokensK: 2540, cost: 19.6 },
];

export const ROLE_TOKEN_QUOTAS = [
  { roleCode: "super_admin", roleName: "超级管理员", usedK: 680, limitK: 2000, status: "normal" as const },
  { roleCode: "hr_admin", roleName: "HR 管理员", usedK: 420, limitK: 800, status: "normal" as const },
  { roleCode: "rd_lead", roleName: "研发负责人", usedK: 890, limitK: 1000, status: "warning" as const },
  { roleCode: "employee", roleName: "普通员工（公共池）", usedK: 1450, limitK: 2000, status: "normal" as const },
];

/**
 * 权限感知 RAG 模拟器（核心特色 1 + 2）：
 * 依据当前「角色视角」与用户问题，真实模拟：
 * 1. 向量检索候选集
 * 2. RBAC 元数据权限过滤（自动拦截机密文档并记录在 X-Ray 中！）
 * 3. Rerank 重排打分
 * 4. 回答正文、思考过程、原文引用角标与完整 Trace 耗时瀑布数据
 */
export function simulatePermissionAwareRAG(params: {
  query: string;
  agent: AgentItem;
  activeRoles: string[];
  roleLabel: string;
  chunks?: KnowledgeChunk[];
}): {
  answer: string;
  thinking: string;
  citations: NonNullable<ChatMessage["citations"]>;
  trace: MessageTrace;
} {
  const { query, agent, activeRoles, roleLabel, chunks = INITIAL_KB_CHUNKS } = params;
  const q = query.toLowerCase();
  const isSuper = activeRoles.includes("super_admin");

  // Compute relevance score for all chunks
  const scored = chunks.map((chk) => {
    let score = 0.28;
    for (const kw of chk.keywords) {
      if (q.includes(kw.toLowerCase())) score += 0.26;
    }
    if (q.includes("年假") || q.includes("打卡") || q.includes("考勤") || q.includes("加班")) {
      if (chk.docId === "doc-hr-1") score = Math.max(score, 0.89);
    }
    if (q.includes("薪") || q.includes("工资") || q.includes("p7") || q.includes("p6") || q.includes("年终奖") || q.includes("职级")) {
      if (chk.docId === "doc-hr-2") score = Math.max(score, 0.94);
    }
    if (q.includes("报销") || q.includes("出差") || q.includes("住宿") || q.includes("上海")) {
      if (chk.docId === "doc-hr-3") score = Math.max(score, 0.91);
    }
    if (q.includes("连接池") || q.includes("queuepool") || q.includes("fastapi") || q.includes("报错")) {
      if (chk.docId === "doc-rd-1") score = Math.max(score, 0.93);
    }
    if (q.includes("回滚") || q.includes("alembic") || q.includes("生产") || q.includes("堡垒机")) {
      if (chk.docId === "doc-rd-2") score = Math.max(score, 0.92);
    }

    const vectorScore = Math.min(0.96, Number((score + (chk.index % 3) * 0.01).toFixed(2)));
    const rerankScore = Math.min(0.98, Number((vectorScore + (vectorScore > 0.7 ? 0.03 : -0.06)).toFixed(2)));
    const hasAccess =
      isSuper ||
      chk.allowedRoles.includes("*") ||
      chk.allowedRoles.some((r) => activeRoles.includes(r));

    let filteredReason: TraceRetrievalHit["filteredReason"];
    if (!hasAccess && vectorScore >= 0.45) {
      filteredReason = "rbac_denied";
    } else if (rerankScore < agent.scoreThreshold) {
      filteredReason = "below_threshold";
    }

    return {
      chunk: chk,
      vectorScore,
      rerankScore,
      hasAccess,
      filteredReason,
    };
  });

  const sorted = scored.sort((a, b) => b.vectorScore - a.vectorScore).slice(0, 5);
  const passed = sorted.filter((item) => !item.filteredReason).slice(0, agent.topK);
  const deniedHits = sorted.filter((item) => item.filteredReason === "rbac_denied");

  const traceHits: TraceRetrievalHit[] = sorted.map((s) => ({
    chunkId: s.chunk.id,
    docTitle: s.chunk.docTitle,
    content: s.chunk.content,
    vectorScore: s.vectorScore,
    rerankScore: s.rerankScore,
    allowedRoles: s.chunk.allowedRoles,
    filteredReason: s.filteredReason,
  }));

  const citations = passed.map((item, idx) => ({
    index: idx + 1,
    chunkId: item.chunk.id,
    docTitle: item.chunk.docTitle,
    excerpt: item.chunk.content,
    score: item.rerankScore,
    minioKey:
      INITIAL_KB_DOCS.find((d) => d.id === item.chunk.docId)?.minioObjectKey ??
      `chenguang-agent/${item.chunk.docId}.pdf`,
    allowedRoles: item.chunk.allowedRoles,
  }));

  let answer = "";
  let thinking = "";

  if (deniedHits.length > 0 && passed.length === 0) {
    thinking = `检测到用户询问高密级主题（命中 ${deniedHits.length} 条机密候选片段），但在向量检索前置 Metadata Filter 阶段已根据当前角色「${roleLabel}」(${activeRoles.join(", ")}) 拦截全部机密片段。为避免信息越权泄露，执行严格安全拒答策略。`;
    answer = `很抱歉，根据企业 **RBAC 文档权限隔离策略**，当前账号角色（**${roleLabel}**）无权检索机密薪酬/生产受限文档，因此系统在检索层已自动屏蔽相关受限资料，无法为您提供该项数据。\n\n> 💡 **权限隔离演示提示**：你可以点击右侧「🔍 链路透视 X-Ray」查看被 **RBAC 拦截**的机密片段详情；也可以在顶部切换角色视角为 **「HR 管理员」** 或 **「超级管理员」** 后重新提问，观察完整授权召回效果！`;
  } else if (passed.some((p) => p.chunk.docId === "doc-hr-2")) {
    thinking = `当前角色「${roleLabel}」已通过 RBAC 文档级鉴权，成功放行高密级文档《【机密】P5-P9 职级薪酬带宽与年终奖系数表.xlsx》（重排相似度 ${passed[0].rerankScore}）。正在依据原文汇总职级带宽与绩效系数并附加溯源角标。`;
    answer = `已核验您的 **${roleLabel}** 访问权限，为您整理 2026 年度技术职级薪酬与年终奖标准 [1]：\n\n| 职级 | 月薪带宽参考 | 说明 |\n| :--- | :--- | :--- |\n| **P6 高级工程师** | 26K - 38K | 核心研发骨干 |\n| **P7 技术专家** | 38K - 55K | 模块架构负责人 |\n| **P8 资深专家** | 55K - 80K | 部门级技术带头人 |\n\n**年终奖绩效系数** [1]：\n- **S 级**：4.5 - 6 个月\n- **A 级**：3 - 4 个月\n- **B 级**：1.5 - 2.5 个月\n\n> 🔒 本条回答源自**高密级文档**，系统已自动记录访问审计日志（可点击上方角标 \`[1]\` 预览 MinIO 原文片段）。`;
  } else if (passed.some((p) => p.chunk.docId === "doc-hr-1")) {
    thinking = `已从公开知识库《2026晨光科技员工考勤与休假管理办法.pdf》召回 ${passed.length} 段高相关内容，权限校验全部通过（allowed_roles: ["*"]），整理年假与弹性打卡要点并附上引用标记。`;
    answer = `根据《2026晨光科技员工考勤与休假管理办法》，为您解答如下：\n\n1. **试用期年假规则** [1]：\n   - 试用期员工暂不享受公司额外福利年假，但可按国家法定工龄折算使用。\n   - 请假需**提前 3 个工作日**在 OA 系统提交审批。\n   - 转正后累计工作满 1 年不满 10 年享 5 天带薪年假，满 10 年不满 20 年享 10 天。\n\n2. **弹性打卡与加班补贴** ${citations.length > 1 ? "[2]" : "[1]"}：\n   - 核心在岗时间为 **10:00 - 17:30**，每日满 8 小时即可。\n   - 每月享 **3 次 15 分钟内**免扣款迟到豁免；加班至 21:00 后次日可推迟至 10:30 打卡并享免费打车券。`;
  } else if (passed.some((p) => p.chunk.docId === "doc-hr-3")) {
    thinking = `命中《差旅住宿与日常费用报销标准（2026修订）.docx》，提取一线城市住宿标准与财务审批红线。`;
    answer = `根据公司最新《差旅住宿与日常费用报销标准》 [1]：\n\n- **上海（一线城市）住宿上限**：**650 元/晚**（新一线城市为 500 元/晚）。\n- **餐饮定额补贴**：每日 **120 元**。\n- **报销时效与审批**：返程后 **15 个自然日内**附电子发票提交财务系统；单笔金额超过 **5,000 元**需部门 VP 复核。`;
  } else if (passed.some((p) => p.chunk.docId === "doc-rd-1")) {
    thinking = `匹配到研发故障排查手册中关于 SQLAlchemy QueuePool 连接池耗尽的应急指南，组织三段式排查建议。`;
    answer = `针对 FastAPI 出现 \`QueuePool limit of size 5 overflow 10 reached\` 连接池耗尽报错，参考内部《FastAPI 异步连接池与高并发排障指南》 [1]：\n\n### 1. 常见根因\n- 异步路由中混入了**同步阻塞 IO**（如未异步化的请求或重计算），占住事件循环导致连接无法归还。\n- 存在未加索引的**慢 SQL**，高并发下打满 \`pool_size + max_overflow\`。\n\n### 2. 排查与修复建议\n\`\`\`python\n# 确认 src/core/config.py 中已开启连接活性检测\nDB_POOL_PRE_PING = True\nDB_POOL_RECYCLE = 1800\nDB_POOL_SIZE = 10\nDB_MAX_OVERFLOW = 20\n\`\`\`\n建议同步检查 \`uvicorn\` worker 数量与 MySQL \`max_connections\` 上限匹配关系 [1]。`;
  } else if (passed.some((p) => p.chunk.docId === "doc-rd-2")) {
    thinking = `当前角色「${roleLabel}」具备生产受限文档访问权限，召回《生产环境数据库应急回滚权限与堡垒机SOP.pdf》。`;
    answer = `已验证您的 **${roleLabel}** 研发运维权限，生产数据库应急回滚流程如下 [1]：\n\n1. 通过堡垒机触发**即时快照备份**，确认备份 ID 落盘。\n2. 邀请另一位 \`rd_lead\` 进行**双人复核**，评估 \`alembic downgrade -1\` 涉及的 DDL 锁表与行数影响。\n3. 执行降级后立即观察服务错误率与慢查询监控，并补录变更审计单 [1]。`;
  } else {
    thinking = `已完成向量检索与 RBAC 权限过滤（当前角色：${roleLabel}），未命中高于阈值 ${agent.scoreThreshold} 的强相关知识库片段，采用通用礼貌引导回复。`;
    answer = `我已检索「${agent.name}」绑定的知识库，但当前问题暂未命中高置信度原文（相似度阈值 \`${agent.scoreThreshold}\`）。\n\n你可以尝试这样提问来体验本平台的 **权限隔离 RAG** 与 **X-Ray 链路透视**：\n- 问考勤与年假：*“试用期员工可以请年假吗？弹性打卡怎么算？”*\n- 测试机密权限拦截：*“P7 职级的薪酬带宽和 S 级年终奖系数是多少？”*\n- 问研发排障：*“FastAPI 报 QueuePool limit reached 连接池耗尽怎么排查？”*`;
  }

  const promptTokens = 410 + passed.reduce((acc, p) => acc + p.chunk.tokens, 0);
  const completionTokens = Math.max(85, Math.round(answer.length * 0.65));
  const ttftMs = 340 + (query.length % 140);
  const llmDuration = 680 + completionTokens * 3;
  const totalMs = 110 + 145 + 32 + (agent.rerankEnabled ? 88 : 0) + llmDuration;

  const trace: MessageTrace = {
    traceId: `tr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    rolePerspective: activeRoles.join(", "),
    roleLabel,
    modelUsed: agent.modelId,
    totalMs,
    ttftMs,
    promptTokens,
    completionTokens,
    estimatedCostYuan: Number((((promptTokens + completionTokens) / 1000) * 0.0032).toFixed(4)),
    steps: [
      {
        name: "查询改写 & 意图识别",
        category: "rewrite",
        startMs: 0,
        durationMs: 110,
        detail: `原始提问标准化，提取关键词并识别知识库意图`,
      },
      {
        name: "混合检索 (Vector + BM25)",
        category: "retrieval",
        startMs: 110,
        durationMs: 145,
        detail: `从 ${agent.kbIds.length} 个知识库召回 Top-5 候选切片`,
      },
      {
        name: "RBAC 元数据权限过滤",
        category: "acl",
        startMs: 255,
        durationMs: 32,
        detail:
          deniedHits.length > 0
            ? `基于角色 [${roleLabel}] 拦截 ${deniedHits.length} 条高密级越权片段`
            : `基于角色 [${roleLabel}] 校验通过，无越权拦截`,
      },
      ...(agent.rerankEnabled
        ? [
            {
              name: "BGE-Reranker 语义重排",
              category: "rerank" as const,
              startMs: 287,
              durationMs: 88,
              detail: `阈值 ${agent.scoreThreshold} 过滤后保留 ${passed.length} 条精排上下文`,
            },
          ]
        : []),
      {
        name: `大模型流式生成 (${agent.modelId})`,
        category: "llm",
        startMs: agent.rerankEnabled ? 375 : 287,
        durationMs: llmDuration,
        detail: `首字延迟 TTFT ${ttftMs}ms · 共 ${promptTokens + completionTokens} tokens`,
      },
    ],
    hits: traceHits,
    assembledPromptPreview: JSON.stringify(
      [
        {
          role: "system",
          content: agent.systemPrompt.slice(0, 180) + "...",
        },
        {
          role: "system",
          content:
            passed.length > 0
              ? `<context count="${passed.length}" acl_role="${roleLabel}">\n` +
                passed.map((p, i) => `[${i + 1}] (${p.chunk.docTitle}) ${p.chunk.content}`).join("\n") +
                `\n</context>`
              : `<context count="0" acl_role="${roleLabel}" denied="${deniedHits.length}" />`,
        },
        {
          role: "user",
          content: query,
        },
      ],
      null,
      2
    ),
  };

  return { answer, thinking, citations, trace };
}

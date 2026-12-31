# Crygni Agent 后端详细设计与 API 接口规范

**文档 v0.5 · 检索现状与版本规划**　｜　2026-12-31　｜　HTTP API 前缀 `/api/v1`　｜　[版本迭代计划](iteration-roadmap.md) · [目标契约](./openapi-target.yaml) · [运行指南与代码讲解](./first-release.md)

**第一版要交付的体验**　管理员上传《休假办法》和受限的《薪酬表》，发布一个人事助手。员工和 HR 都能查休假制度，只有获得授权的 HR 能查薪酬。撤销授权后，旧引用、历史回答、模型输入和调试信息都不能继续暴露受限资料。

本文件同时记录接口规划和实现进度。设计起点有 24 个业务操作，规划共 102 个。截至 V3.0，FastAPI 已注册 **78 个业务操作**，含 70 个 P0 与 8 个评测 P1，不计根路径和兼容入口。隔离集成测试已对这些操作逐一发出成功请求。其余 22 个 P1 和 2 个 P2 仍在规划中。字段细节以[运行时定义](http://127.0.0.1:8000/openapi.json)和服务代码为准。

| 你现在想做什么 | 从这里开始 |
| --- | --- |
| 初次开发 | [开发顺序](#plan) → [分层与数据关系](#design) → [第一张任务单 U01](#first-task) |
| 继续迭代 | [当前练习与验收](v2-m1.md) · [各版本涉及的接口](#iterations) · [S01 当前支持范围](#rag) |
| 比对已有代码 | [当前路径与迁移表](#live) · [响应与异常差异](#rules) |
| 写某一条接口 | [按模块查找](#index) → 点击请求或返回类型 → 对照示例和验收条件 |
| 调试完整问答 | [联调步骤](#walk) · [流式事件](#events) · [验收矩阵](#accept) |
| 标记开发进度 | [完成标准与变更记录](#changes) · [学习路线](./learning-roadmap.md) |

> **从一次问答开始。** 请先按[首版指南](first-release.md)上传虚构手册。默认 `model_id=1` 使用原文检索。外部模型由部署方选配，已使用虚构资料完成两次 DeepSeek 真实调用。向量检索和离线评测见 [V2.0 验收记录](v2-release.md)。混合检索、重排和评测见 [V3.0 运行指南](v3-release.md)。

<a id="plan"></a>

## 01　开发顺序与范围

P0 是首版目标范围，P1 在核心流程通过后补齐，P2 用于运营分析。先按第 1 至 5 步跑通一条问答流程，再扩展同组的其他接口。第 6 步用于评测和分析。

| 顺序 | 开发内容与关键编号 | 本阶段完成的证据 |
| --- | --- | --- |
| 1 | 认证与授权 I01、I03、I04、U01、U08、R07 | 管理员可查，普通员工不可查。收回权限后原令牌也无法查询 |
| 2 | 存储与知识库 K01、F01、D01、D06、D05 | 上传 Markdown，刷新页面后能看到状态和真实分块 |
| 3 | 资料检索 S01、D11、K07 | 两个真实账号查询同一个库，已授权文档才能进入结果 |
| 4 | 模型与编排 M01–M06、A01、A05、A07 | 默认用原文检索。外部模型可选，停用的供应商不出现在可用助手列表 |
| 5 | 会话与回答 C01、C07、C09、C06、C08 | 先跑通普通 JSON，再接流式回复。引用可回到原文，历史可恢复 |
| 6 | 深化检索与质量验证 T、X、E、B 组 | 用同一测试集比较多种配置，报告命中率、越权次数与耗时 |

<a id="iterations"></a>

### 产品版本与接口对应关系

[产品迭代](iteration-roadmap.md)按能力划分版本，同一个接口可以跨多个版本扩展。P0/P1/P2 表示接口优先级。本文档 v0.5 是说明修订号，以下计划不改变当前 HTTP 路径或请求结构。

| 产品阶段 | 相关接口 | 当前可用范围或计划变更 |
| --- | --- | --- |
| [V1.0 关键词检索](iteration-roadmap.md#v1) · 已完成 | [D01、D05–D07](#docs)、[S01](#rag)、[A01、A04、A05](#agent)、[C06–C09](#chat) | 分块存入 MySQL，S01 按摘录打分。问答使用发布时的检索配置，无证据时返回空引用。离线题集可运行 |
| [V2.0 向量检索](iteration-roadmap.md#v2) · M1–M8 已完成 | [K01、K04](#kb)、D01、D06、D07、[M04–M06](#models)、S01、A01、A04、A05 | 现有 S01 已建立[关键词基线](v2-m1.md)。[精确向量检索](v2-m2.md)可离线运行。已接入 Milvus Standalone，支持向量模型绑定和 `mode=vector`，见[逐题评测](v2-results.md) |
| [V3.0 混合检索](iteration-roadmap.md#v3) · 本地验收通过 | S01、A01、A04、A05、[E01–E08](#eval) | 已支持 `bm25` 和 `hybrid`、可选重排、改写和父段回取。实验按题集、角色、资料和索引分组，支持[逐题对照](v3-results.md) |
| [V4.0 运行管理](iteration-roadmap.md#v4) · 计划 | [X01–X03](#trace)、[B01–B02](#stats)、E01–E08 | 追踪、审计、用量与自动回归。租户和工作流需另行评审，尚未计入 102 个操作 |

**其他待排期能力**　I05、I06、U09、M07–M09、A09–A11、C04、C10、C11、T01–T07 仍按 [P1 清单](#index) 管理。后端使用 Milvus Standalone，前端无需指定底层存储。

<a id="index"></a>

## 02　接口索引

| 模块与编号 | 项目中的职责位置 | P0 | P1 | P2 |
| --- | --- | --- | --- | --- |
| [登录、验证码与个人资料](#iam) · I01–I06 | auth · captcha · user | 4 | 2 | — |
| [用户、角色与权限](#rbac) · U01–U09、R01–R07、P01–P06 | user · role · permission | 21 | 1 | — |
| [原始文件](#files) · F01–F04 | file · infra/minin_client.py | 4 | — | — |
| [知识库与文档授权](#kb) · K01–K07 | knowledge · knowledge/access.py | 7 | — | — |
| [文档、分块与索引任务](#docs) · D01–D11 | document · workers | 11 | — | — |
| [供应商与模型](#models) · M01–M09 | model_provider · infra | 6 | 3 | — |
| [检索与知识库命中测试](#rag) · S01 | retrieval · knowledge · document | 1 | — | — |
| [Agent 编排、发布与广场](#agent) · A01–A11 | agent · retrieval · model_provider | 8 | 3 | — |
| [会话、消息与流式问答](#chat) · C01–C11 | conversation · chat · retrieval | 8 | 3 | — |
| [提示词模板与版本](#prompts) · T01–T07 | prompt | — | 7 | — |
| [运行追踪与审计](#trace) · X01–X03 | trace · middlewares | — | 3 | — |
| [检索评测与权限回归](#eval) · E01–E08 | evaluation · retrieval · workers | — | 8 | — |
| [仪表盘与用量](#stats) · B01–B02 | dashboard · trace | — | — | 2 |
| 合计 | 目标接口 | 70 | 30 | 2 |

**查找方法**　例如在编辑器搜索 `D01`，找到“登记并排队”，点击 DocCreate 看请求字段，点击 Document 看响应字段。OpenAPI 文件沿用同一编号作为 operationId。每节末尾都有具体的联调场景或检查项。

<a id="live"></a>

## 03　旧接口与首版路径对照

两列均省略 `/api/v1`。新代码使用右侧“首版路径”，标记为沿用时使用左侧路径。迁移前的入口暂时兼容，鉴权规则相同。参照 [前端地址表](../frontend/src/api/endpoints.ts)、[管理请求](../frontend/src/api/rbac.ts) 和 [问答请求](../frontend/src/api/live.ts)。

| 编号 | 操作 | 方法 | 旧路径 | 首版路径 |
| --- | --- | --- | --- | --- |
| I01 | 获取验证码 | `GET` | `/captcha/captcha` | `/captcha` |
| I02 | 单独验证 | `POST` | `/captcha/captcha` | `/captcha` |
| I03 | 登录 | `POST` | `/auth/auth/login` | `/auth/login` |
| I04 | 我的信息 | `GET` | `/users/me` | 沿用 |
| U01 | 分页查用户 | `GET` | `/users/search` | 沿用 |
| U02 | 简表 | `GET` | `/users` | 沿用 |
| U03 | 创建用户 | `POST` | `/users` | 沿用 |
| U04 | 用户详情 | `GET` | `/users/{user_id}` | 沿用 |
| U06 | 删除用户 | `DELETE` | `/users/{user_id}` | 沿用 |
| U07 | 用户角色 | `GET` | `/users/{user_id}/roles` | 沿用 |
| U08 | 分配角色 | `PUT` | `/users/{user_id}/roles` | 沿用 |
| R01 | 分页查角色 | `GET` | `/role/roles/search` | `/roles/search` |
| R02 | 角色简表 | `GET` | `/role/roles/roles` | `/roles` |
| R03 | 新增角色 | `POST` | `/role/roles/roles` | `/roles` |
| R04 | 角色详情 | `GET` | `/role/roles/roles/{role_id}` | `/roles/{role_id}` |
| R05 | 修改角色 | `PUT` | `/role/roles/roles/{role_id}` | `/roles/{role_id}` |
| R06 | 删除角色 | `DELETE` | `/role/roles/roles/{role_id}` | `/roles/{role_id}` |
| R07 | 分配权限 | `PUT` | `/role/roles/{role_id}/permissions` | `/roles/{role_id}/permissions` |
| P01 | 分页查权限 | `GET` | `/permission/permission/search` | `/permissions/search` |
| P02 | 权限简表 | `GET` | `/permission/permission/` | `/permissions` |
| P03 | 新增权限 | `POST` | `/permission/permission/` | `/permissions` |
| P04 | 权限详情 | `GET` | `/permission/permission/{permission_id}` | `/permissions/{permission_id}` |
| P05 | 修改权限 | `PUT` | `/permission/permission/{permission_id}` | `/permissions/{permission_id}` |
| P06 | 删除权限 | `DELETE` | `/permission/permission/{permission_id}` | `/permissions/{permission_id}` |

### 今天联调时哪些字段能直接用

| 当前操作 | 现有请求 | 现有成功结果 data |
| --- | --- | --- |
| I01、I02、I03 | 取图无参数，独立验证发送 key 与 code，登录发送 username、password、captcha_key、captcha_code | 取图返回 key 和 image，独立验证返回 true，登录返回 access_token 和 token_type |
| I04、U01、U02、U03 | I04 无参数。U01 用 page、page_size、keyword。U02 用 offset、limit。U03 发 username、email、password | U03 返回 id、username、email、is_active。I04 另含 role_codes、permission_codes。U01 为分页，U02 为数组 |
| U04、U07、U08 | U04 和 U07 只需路径 ID。U08 发 role_ids | U04、U08 的 UserWithRolesRead 在 UserRead 上增加 roles。U07 返回角色数组 |
| R01–R05、P01–P05 | 01 是分页搜索，02 为列表，03 传 code、name 和可选 description，04 读详情，05 只修改 name 或 description | 01 是分页、02 是数组、03–05 为单个角色或权限。RoleRead 含 permissions，PermissionRead 含 id、code、name、description |
| R07、U06、R06、P06 | R07 发 permission_ids，三个删除操作均仅需路径 ID | 分配权限返回 RoleRead，删除成功返回 null |

旧接口的字段校验以 [用户](../src/modules/user/schema.py)、[角色](../src/modules/role/schema.py)、[权限](../src/modules/permission/schema.py) 和当前运行实例为准。后文列出的长度、状态和错误码是目标约定。

**迁移结果**

1. 登录使用 `POST /api/v1/auth/login`，先获取验证码，再一次性提交 JSON。后续请求使用 Bearer 令牌。用户、角色与权限接口均使用服务端授权。
2. 登录页用 I04 获取本人资料、角色和权限。U04 仅用于管理功能，员工登录不依赖它。
3. U01 检查 `user:list`。U08、R07 校验操作者、目标账号或角色和可授予的权限。旧地址和新地址使用同一处理函数。
4. 兼容入口不在 Swagger 重复列出。旧客户端完成迁移后再评估移除。
5. 本地应用运行后，[当前 Swagger UI](http://127.0.0.1:8000/docs) 和 [当前 OpenAPI](http://127.0.0.1:8000/openapi.json) 反映实际注册情况。仓库中的 openapi-target.yaml 用于接口设计与模拟，导入接口工具时建议使用独立的“规划”分组。

<a id="rules"></a>

## 04　请求、响应与错误约定

### 读懂接口表

| 记号 | 约定 |
| --- | --- |
| 目标路径 | 默认拼到 `http://127.0.0.1:8000/api/v1`。开发前端的 [Vite 代理](../frontend/vite.config.ts) 会转发 /api |
| 同址、迁移、新增 | 相对于 v0.1 的设计基线。“新增”表示原先没有此操作。当前进度由 P0、P1、P2 区分 |
| 公开、登录、权限码 | 除公开接口外均传 `Authorization: Bearer <access_token>`。多个权限用 & 表示同时需要，资源可见性另查 |
| 路径参数 | 花括号中为必填正整数。trace_id 为 UUID，引用 index 从 1 开始。请求路径不保留花括号 |
| 请求体与查询 | 类型名称指 JSON 请求体，Q 表示 URL 查询参数。无参数写 —。字段名用 snake_case。拒绝未声明的写入字段 |
| `name:str(100)` | 未标 ? 的字段必填。str(n) 表示 1 至 n 个字符，key 为 1 至 100 个字符。text 为非空文本，str 可为空 |
| `enabled?:bool`、`description:str~` | ? 在字段名后表示可以省略，~ 在类型后表示允许 null。未提交的 PATCH 字段保持原值 |
| `role_ids:id[]`、`top_k?:1..20=4` | [] 为数组，关联 ID 去重且必须存在。数字区间含两端，等号给出默认值。斜线分隔枚举值 |
| 基本类型 | id 为正整数，暂限 JS 安全整数范围。pos 为正整数，int 为非负整数，number 为非负数，ratio 为 0 到 1。bool 为布尔，uuid、email、url 和 secret 为相应字符串，secret 只写 |
| 时间与金额 | time 为带时区的 ISO 8601 时间戳，date 为 YYYY-MM-DD。start 含当日，end 不含当日，按 UTC 计算，建议最多 31 天。price 为非负十进制字符串，单位元，最多 6 位小数 |
| 分页 | Q 中的 @page 表示 `page=1`、`page_size=10`、可选 keyword。page 从 1 开始，page_size 为 1～100。Page&lt;T&gt; 含 items、total、page、page_size。先按权限过滤再计数和分页 |
| 返回类型 | 除 binary 和 SSE 外，表中返回类型均为成功响应的 data 字段。删除通常返回 null。HTTP 200 与 code=200 同时表示成功 |
| 幂等 | 标“幂等键”的操作必须传 `Idempotency-Key`，值为 UUID。同一用户、操作、资源和键在 24 小时内只执行一次。相同内容重试复用结果，内容变化或处理中返回 409。每次重放前重新校验权限 |

流式问答与同步问答共用同一轮的去重范围。SSE 断线后使用 C06 查询已存消息，避免重发扣费。文件上传用 multipart/form-data，文件下载返回二进制流。上述特殊响应都不套用普通 JSON 成功包装。

### 成功示例 · U01

```http
GET /api/v1/users/search?page=1&page_size=10&keyword=hr HTTP/1.1
Host: 127.0.0.1:8000
Authorization: Bearer <access_token>
```

```json
{
  "code": 200,
  "message": "success",
  "data": {
    "items": [{"id": 8, "username": "hr_demo", "email": "hr@example.org", "is_active": true}],
    "total": 1,
    "page": 1,
    "page_size": 10
  }
}
```

### 首版错误处理

[ResponseSchema](../src/core/base_schema.py) 保留 code、message、data。统一异常处理见 [exceptions.py](../src/core/exceptions.py)。错误响应不回显凭证或原始请求体。

HTTP 状态与响应体的 code 一致。403 保留登录状态，401 清除失效凭证。SSE 若已经开始传输，通过 error 事件报告后续异常。

```json
{"code": 403, "message": "当前账号缺少功能权限", "data": null}
```

| 状态 | 目标含义 | 客户端处理 |
| --- | --- | --- |
| 400 | 无效操作或凭证校验失败 | 检查输入，登录时重新获取验证码 |
| 401 | 未登录、令牌失效或账号已停用 | 重新登录 |
| 403 | 当前账号缺少功能权限 | 提示无权限，保留登录状态 |
| 404 | 资源不存在或不在可见范围 | 移除失效资源，不展示其他人的资源信息 |
| 409 | 重复、状态冲突、资源被引用或幂等冲突 | 重读最新状态或查询原任务 |
| 413 | 文件过大 | 减小文件 |
| 415 | 不支持该文件类型 | 换用支持的格式 |
| 422 | 字段缺失、格式错误或参数组合无效 | 修正字段后再提交 |
| 429 | 请求过于频繁 | 稍后重试 |
| 500 | 服务内部异常 | 记录请求 ID，检查日志 |
| 502 | 外部服务异常 | 检查供应商状态 |
| 503 | 依赖不可用 | 等待存储或依赖恢复 |
| 504 | 上游超时 | 先查原请求结果，避免重复计费 |

访问受保护接口时，通用异常为 401、403 和 500。路径资源不可见时返回 404。带参数的接口可能返回 422。表内“另见”列出的状态是该操作额外需要覆盖的测试场景。带幂等键的请求还可能返回 409。OpenAPI 为每个操作列出相应响应。

<a id="design"></a>

## 05　代码分层与数据关系

### 一次文档登记需要改哪些文件

| 位置 | 以 D01 为例的具体工作 |
| --- | --- |
| `src/modules/document/api.py` | 解析路径和 DocCreate，请求身份与 kb:manage，调用服务并组装响应 |
| `schema.py` | 校验标题、file_id、分块参数和 Policy，定义 Document 返回类型 |
| `service.py` | 校验库负责人、文件归属和绑定状态，协调文档登记、授权和任务创建 |
| `repository.py` | 按权限范围查询与加锁，写入记录。按 [get_db](../src/infra/database.py) 的事务边界提交或回滚 |
| `model.py`、`alembic/` | 维护外键、唯一约束、索引及迁移。让 [env.py](../alembic/env.py) 加载新模型，检查生成内容后再迁移 |
| `knowledge/access.py` | 独立测试访问规则，不接收客户端声明的当前用户身份 |
| `src/infra/`、`src/workers/` | 复用 [minin_client.py](../src/infra/minin_client.py) 读原件。后台任务在事务提交后执行，失败可恢复 |
| `src/main.py`、`frontend/src/api/`、`test/` | 注册新路由，添加前端请求与字段映射，覆盖成功、拒绝、重复提交、回滚与恢复 |

### 数据由谁维护

| 业务范围 | 表或存储位置 | 关键关系与约束 |
| --- | --- | --- |
| 已有身份与授权 | users、roles、permissions、user_roles、role_permissions | 两张关联表分别使用联合主键，授权依据来自服务端查询 |
| 原件与文档 | files、knowledge_bases、knowledge_documents、document_tasks、document_chunks | 原件存 MinIO。当前分块按 document_id 和 position 唯一，详见[分块模型](../src/modules/document/model.py) |
| 数据授权 | 库与文档的 access、助手配置中的 access | 以 JSON 保存 visibility 和 role_ids。库与文档的可见性都要检查 |
| 模型 | model_providers、model_credentials、ai_models | 服务凭证加密后单独保存。环境配置的内置模型由模型目录解析 |
| 助手与会话 | agents、agent_versions、conversations、messages | 发布配置含 kb_ids。消息用 citations 存引用，source_ids 存实际依赖的文档 ID，model_context 标识模型接收方 |
| 检索与请求 | MySQL 的 document_chunks、request_keys，Redis | 当前从授权分块检索，幂等记录在 MySQL，验证码在 Redis。V2.0 计划引入向量索引 |
| 规划中的模板、追踪与评测 | prompts、prompt_versions、traces、trace_steps、audit_logs、evaluation_datasets、evaluation_cases、evaluation_runs、evaluation_results | 候选表名。评测需保留参数与输入版本，仪表盘复用运行数据 |

当前结构以[迁移文件](../alembic/versions)和各模块模型为准。仅修改分词或评分规则无需新建表。增加向量索引时，MySQL 继续维护文档、归属、授权和可用状态。

### 授权的执行次序

1. 校验 JWT，确认账号有效，按后端角色汇总功能权限。前端模拟角色、菜单和请求体中的角色都不能改变当前身份。
2. 检查功能权限，再校验资源访问范围。P0 约定由资源创建者维护知识库、Agent 与模板。知识库维护者需有 kb:manage 和 kb:read，Agent 维护者需有 agent:studio，发布另需 agent:publish。模型选择器和授权选择器还分别需要 model:read、role:list。
3. 对话依次检查会话归属、已发布 Agent 的访问范围、可读知识库与文档的启用和就绪状态。每层 public 仅在上层允许时成立。即使拥有管理功能，读取正文仍需数据授权。引入向量索引后还需核对索引版本。
4. 本版默认 super_admin 和 is_superuser 均不隐式绕过内容权限，与 [现有权限测试](../test/test_knowledge_access.py) 一致。受限资源要求负责人能访问。若今后需要跨库审计，单独评审并记录授权。
5. 检索前约束范围，送给模型前复核，下载、引用、历史回复与调试视图再次校验。对已撤销权限的旧缓存优先失效。无权访问具体资源用 404，缺少整个功能的权限用 403。

**权限初始化**　[本地初始化脚本](../src/scripts/bootstrap.py) 创建独立管理员、三个角色和 15 个权限点。普通员工和人事人员都只获得 agent:use、kb:read，二者的文档可见范围取决于角色白名单。维护知识库同时需要 kb:manage、kb:read 和所有权。编排需要 agent:studio 与 kb:read，编排页读取模型列表另需 model:read，发布再检查 agent:publish。

<a id="walk"></a>

## 06　第一轮联调脚本

下面的编号与示例贯穿本文件。所有 ID、时间和回答均为示例，运行时用上一步的返回值替换。每个账号使用自己的令牌。带幂等键的步骤为每个新动作生成独立的 UUID。

| 负责人 | 顺序 | 请求与结果 |
| --- | --- | --- |
| 管理员 | 1 | I01 → I03 → I04。用 U01 查账号，R01 查角色。准备员工、HR 和知识库负责人。用 U08 赋角色，R07 授予对应功能权限 |
| 知识库负责人 | 2 | K01 建公开的人事库，记下 id=11。F01 上传 leave.md，得到 file_id=101 |
| 知识库负责人 | 3 | D01 关联 11 和 101，得到文档 31、任务 61。D06 直到 ready。D05 查看分块 301 |
| 知识库负责人 | 4 | 再上传一份虚构薪酬表。D01 的 access 改为 `{"visibility":"restricted","role_ids":[7]}`，假设 HR 角色为 7，负责人也有该角色 |
| 员工与 HR | 5 | 分别执行 S01，查休假和薪酬。HR 可命中两种，员工只命中公开资料。检查响应中的 hits，再查 D02 的 total |
| 模型管理员 | 6 | M05 默认选 model_id=1。可选用 M01、M04 登记外部服务，M06 可测试连通性 |
| Agent 维护者 | 7 | A01 绑定所选模型和 [11] 得到 agent_id=21。A05 用修订号 1 发布。两个读者都应在 A07 看到同一张卡片 |
| 员工与 HR | 8 | 各自 C01 创建会话。以会话 41 为例，C07 返回助手消息 52，C09 用 52 和引用序号 1 打开来源。再用新问题单独验证 C08 |
| 管理员与 HR | 9 | U08 从 HR 账号移除角色 7，保留基础员工角色。用原令牌重查 C06、C09 与 S01，检查旧回答、旧引用和新检索均已受限 |

**排查顺序**　401 查令牌和用户状态，403 查角色权限码，404 查资源归属与父级授权，409 查任务状态和草稿修订号。若返回 200 但无结果，先看 D06，再检查启用状态、范围与阈值，最后检查检索模型。

### 前端接入差异

- 新接口由 `frontend/src/api/` 统一封装，区分 demo 和 real 模式。服务报错时提示真实失败，避免自动切回演示数据。标识符按整数处理，不解析 `doc-hr-1` 等示例字符串。
- 在请求层转换 `kb_id → kbId`、`chunk_count → chunkCount`、`size_bytes → fileSize`、`top_k → topK`、`trace_id → traceId`。queued 和 processing 可统一显示为“处理中”。角色选择器把角色 code 映射到正式 ID。
- [知识库页面](../frontend/src/pages/KnowledgeBasePage.tsx) 用任务状态替换定时完成提示。[引用抽屉](../frontend/src/components/ai/CitationDrawer.tsx) 使用消息与引用编号，禁止自行拼接存储地址。[模型页](../frontend/src/pages/ModelsPage.tsx) 用 configured 判断是否已配置。普通问答请求不提交 api_key、activeRoles、user_id 或自定义历史角色。
- 对话页保留演示模式用于教学，真实模式没有模拟身份按钮。上传、下载和 SSE 按各自媒体类型读取，避免套用普通 Axios JSON 拦截器和固定的短超时。

<a id="catalog"></a>

## 07　分模块接口与数据结构

每组从操作表开始，后接类型定义和示例。请求、data 列中的类型可点击定位。表中路径均为目标地址，实际旧路径见 [迁移表](#live)。

<a id="iam"></a>

### 7.1　登录、验证码与个人资料

[登录页](../frontend/src/pages/LoginPage.tsx) 依次调用 I01、I03 和 I04。I02 单独验证也会消耗验证码，登录前无需调用。

| 操作 | 方法与目标路径 | 权限 | 请求 | data | 规则与异常 |
| --- | --- | --- | --- | --- | --- |
| `I01` 获取验证码 · P0 迁移 | `GET /captcha` | 公开 | — | [`Captcha`](#type-captcha) | 有效期 5 分钟。 另见 429、503 |
| `I02` 单独验证 · P0 迁移 | `POST /captcha` | 公开 | [`Verify`](#type-verify) | `bool` | 成功返回 true，正常登录跳过本接口。 另见 400、429、503 |
| `I03` 登录 · P0 迁移 | `POST /auth/login` | 公开 | [`Login`](#type-login) | [`Token`](#type-token) | 过期或验证失败后重新取图。限制连续失败。 另见 400、429、503 |
| `I04` 我的信息 · P0 同址 | `GET /users/me` | 登录 | — | [`Me`](#type-me) | 查询本人及最新授权，保持原有字段。 |
| `I05` 退出当前会话 · P1 新增 | `POST /auth/logout` | 登录 | — | `null` | 使当前令牌失效，前端清空会话。 |
| `I06` 本人改密 · P1 新增 | `PUT /users/me/password` | 登录 | [`PasswordChange`](#type-passwordchange) | `null` | 校验旧密码，拒绝空值。 另见 400 |

#### 字段速查

| 类型 | 字段 | 约束与说明 |
| --- | --- | --- |
| <a id="type-captcha"></a>`Captcha` | `key:uuid` `image:text` | 图片为 data:image/png;base64,…，key 不含 Redis 前缀。 |
| <a id="type-verify"></a>`Verify` | `key:uuid` `code:captcha4` | captcha4 是恰好 4 个字符，独立验证成功会消费验证码。 |
| <a id="type-login"></a>`Login` | `username:str(50)` `password:secret` `captcha_key:uuid` `captcha_code:captcha4` | 验证码为 4 位。错误提示不区分用户名或密码。 |
| <a id="type-token"></a>`Token` | `access_token:text` `token_type:text` | token_type 固定为 bearer，访问令牌有效期沿用 30 分钟。 |
| <a id="type-me"></a>`Me` | `id:id` `username:str(50)` `email:email` `is_active:bool` `role_codes:str[]` `permission_codes:str[]` | 权限取用户所有有效角色的并集，去重。当前 UserRead 只返回前四项。 |
| <a id="type-passwordchange"></a>`PasswordChange` | `old_password:secret` `new_password:secret` | 成功后使旧会话失效，重新登录。 |

#### I03 · 登录示例

先执行 I01，把 key 和图中字符代入。登录接口接收 JSON。

**请求体**

```json
{
  "username": "hr_demo",
  "password": "<测试密码>",
  "captcha_key": "61de4fc0-2bfd-49f1-8f14-05ff5e3d7386",
  "captcha_code": "A7BK"
}
```

**成功响应**

```json
{
  "code": 200,
  "message": "success",
  "data": {
    "access_token": "<测试令牌>",
    "token_type": "bearer"
  }
}
```

**验收**　用过的验证码第二次无效。停用账号后，原令牌不能继续读数据。I05、I06 落地前，前端清除本地令牌仅表示本机退出。刷新令牌留到确定会话期限与撤销方式后再设计。

[返回接口索引](#index)　·　[请求约定](#rules)　·　[联调步骤](#walk)

<a id="rbac"></a>

### 7.2　用户、角色与权限

先保护用户查询、角色分配与权限分配，再复用同一套依赖。前端入口为 [系统管理](../frontend/src/pages/system) 和 [rbac.ts](../frontend/src/api/rbac.ts)。`user:list` 允许管理端查账号，普通员工只调用 I04。

| 操作 | 方法与目标路径 | 权限 | 请求 | data | 规则与异常 |
| --- | --- | --- | --- | --- | --- |
| `U01` 分页查用户 · P0 同址 | `GET /users/search` | `user:list` | Q `@page` | [`Page<User>`](#type-user) | 搜索用户名与邮箱。 |
| `U02` 简表 · P0 同址 | `GET /users` | `user:list` | Q `offset?:int=0` `limit?:1..100=100` | [`User[]`](#type-user) | 兼容原下拉列表，优先 U01。 |
| `U03` 创建用户 · P0 同址 | `POST /users` | `user:create` | [`UserCreate`](#type-usercreate) | [`User`](#type-user) | 不接受调用者传入角色。 另见 409 |
| `U04` 用户详情 · P0 同址 | `GET /users/{user_id}` | `user:list` | — | [`UserDetail`](#type-userdetail) | 管理端查看角色。 |
| `U05` 修改或停用 · P0 新增 | `PATCH /users/{user_id}` | `user:update` | [`UserPatch`](#type-userpatch) | [`User`](#type-user) | 禁止停用最后一个可授权的管理员。 另见 409 |
| `U06` 删除用户 · P0 同址 | `DELETE /users/{user_id}` | `user:delete` | — | `null` | 目标策略为有业务引用时拒删，优先停用。 另见 409 |
| `U07` 用户角色 · P0 同址 | `GET /users/{user_id}/roles` | `user:list` | — | [`Role[]`](#type-role) | 返回已授予角色。 |
| `U08` 分配角色 · P0 同址 | `PUT /users/{user_id}/roles` | `user:assign_role` | [`RoleIds`](#type-roleids) | [`UserDetail`](#type-userdetail) | 禁止给自己提权，变更下次请求生效。 另见 409 |
| `U09` 管理员重置密码 · P1 新增 | `PUT /users/{user_id}/password` | `user:reset_password` | [`ResetPassword`](#type-resetpassword) | `null` | 操作写入审计记录，不记录密码。 |
| `R01` 分页查角色 · P0 迁移 | `GET /roles/search` | `role:list` | Q `@page` | [`Page<Role>`](#type-role) | 按编码或名称搜索。 |
| `R02` 角色简表 · P0 迁移 | `GET /roles` | `role:list` | — | [`Role[]`](#type-role) | 当前仓储默认最多 100 条，完整枚举走分页。 |
| `R03` 新增角色 · P0 迁移 | `POST /roles` | `role:manage` | [`Definition`](#type-definition) | [`Role`](#type-role) | 重复编码返回冲突。 另见 409 |
| `R04` 角色详情 · P0 迁移 | `GET /roles/{role_id}` | `role:list` | — | [`Role`](#type-role) | 按主键读取。 |
| `R05` 修改角色 · P0 迁移 | `PUT /roles/{role_id}` | `role:manage` | [`DefinitionEdit`](#type-definitionedit) | [`Role`](#type-role) | 禁止改 code。 |
| `R06` 删除角色 · P0 迁移 | `DELETE /roles/{role_id}` | `role:manage` | — | `null` | 有引用时拒删，先解除关联。 另见 409 |
| `R07` 分配权限 · P0 迁移 | `PUT /roles/{role_id}/permissions` | `role:manage` | [`PermissionIds`](#type-permissionids) | [`Role`](#type-role) | 同时检查操作者可授予的范围。 另见 409 |
| `P01` 分页查权限 · P0 迁移 | `GET /permissions/search` | `permission:manage` | Q `@page` | [`Page<Permission>`](#type-permission) | 按编码或名称搜索。 |
| `P02` 权限简表 · P0 迁移 | `GET /permissions` | `permission:manage` | — | [`Permission[]`](#type-permission) | 当前仓储默认最多 100 条，完整枚举走分页。 |
| `P03` 新增权限 · P0 迁移 | `POST /permissions` | `permission:manage` | [`Definition`](#type-definition) | [`Permission`](#type-permission) | 重复编码返回冲突。 另见 409 |
| `P04` 权限详情 · P0 迁移 | `GET /permissions/{permission_id}` | `permission:manage` | — | [`Permission`](#type-permission) | 按主键读取。 |
| `P05` 修改权限 · P0 迁移 | `PUT /permissions/{permission_id}` | `permission:manage` | [`DefinitionEdit`](#type-definitionedit) | [`Permission`](#type-permission) | 禁止改 code。 |
| `P06` 删除权限 · P0 迁移 | `DELETE /permissions/{permission_id}` | `permission:manage` | — | `null` | 有引用时拒删，先解除关联。 另见 409 |

#### 字段速查

| 类型 | 字段 | 约束与说明 |
| --- | --- | --- |
| <a id="type-user"></a>`User` | `id:id` `username:str(50)` `email:email` `is_active:bool` | 基础资料。不得序列化密码哈希。 |
| <a id="type-userdetail"></a>`UserDetail` | `id:id` `username:str(50)` `email:email` `is_active:bool` [`roles:Role[]`](#type-role) | 详情和分配角色后的完整结果。 |
| <a id="type-usercreate"></a>`UserCreate` | `username:str(50)` `email:email` `password:secret` | 用户名和邮箱分别唯一。 |
| <a id="type-userpatch"></a>`UserPatch` | `email?:email` `is_active?:bool` | 至少传一项。角色、超管标识与密码不在本接口修改。 |
| <a id="type-resetpassword"></a>`ResetPassword` | `new_password:secret` | 管理员重置后撤销该用户旧会话。 |
| <a id="type-roleids"></a>`RoleIds` | `role_ids:id[]` | 整体替换角色，空数组清空，未知 ID 回滚。 |
| <a id="type-permissionids"></a>`PermissionIds` | `permission_ids:id[]` | 整体替换权限，空数组清空，未知 ID 回滚。 |
| <a id="type-definition"></a>`Definition` | `code:key` `name:key` `description?:str(200)~` | 同类编码唯一且稳定，名称可修改。 |
| <a id="type-definitionedit"></a>`DefinitionEdit` | `name?:key` `description?:str(200)~` | 沿用现有 PUT 的部分更新语义。至少一项，显式 null 清空描述。 |
| <a id="type-permission"></a>`Permission` | `id:id` `code:key` `name:key` `description:str~` | 一项操作权限。 |
| <a id="type-role"></a>`Role` | `id:id` `code:key` `name:key` `description:str~` [`permissions:Permission[]`](#type-permission) | 返回权限明细。 |

#### U08 · 分配角色示例

目标请求 `PUT /api/v1/users/8/roles`。这是独立的测试场景，两项角色尚未绑定功能权限。只发送 [7] 会移除角色 3。

**请求体**

```json
{"role_ids": [3, 7]}
```

**成功响应**

```json
{
  "code": 200,
  "message": "success",
  "data": {
    "id": 8,
    "username": "hr_demo",
    "email": "hr@example.org",
    "is_active": true,
    "roles": [
      {
        "id": 3,
        "code": "employee",
        "name": "员工",
        "description": null,
        "permissions": []
      },
      {
        "id": 7,
        "code": "hr_admin",
        "name": "人事",
        "description": null,
        "permissions": []
      }
    ]
  }
}
```

<a id="first-task"></a>

**第一张开发任务单 · U01 代码复盘**

1. 在测试库准备一名普通员工和一名拥有 `user:list` 的管理员。权限点可沿用 [mockSeed.ts](../frontend/src/data/mockSeed.ts) 的编码，实际数据通过可重复执行的初始化步骤落库。第一个管理员通过受控的本地初始化建立。
2. 从 [deps.py](../src/core/deps.py) 的 `get_current_user` 获取身份，读取 `user.roles` 和 `role.permissions`，由通用依赖检查 `user:list`。在 [user/api.py](../src/modules/user/api.py) 的 search_users 上声明。权限不足时不要调用查询服务。
3. 运行 `GET /api/v1/users/search?page=1&page_size=10&keyword=hr`。未登录返回 401，员工返回 403，管理员返回 200。空页 data.items 为 []，total 仍是过滤后的总数。移除角色后原令牌重试应为 403。
4. 同步保护 U02、U04、U07 等可读到同类数据的接口，分别测试 U08 和 R07。让登录页改走 I04，验证普通员工仍能登录。授权和撤销记录操作者、目标、时间及变更内容。

**边界**　U08 和 R07 必须在同一事务内校验全部 ID 后整体提交。角色分配需要读取可选角色，授予 `user:assign_role` 时同时配置 `role:list`。角色编辑页若要读取权限全集，当前方案还需 `permission:manage`，后续可拆出只读权限。

[返回接口索引](#index)　·　[请求约定](#rules)　·　[联调步骤](#walk)

<a id="files"></a>

### 7.3　原始文件

[知识库页](../frontend/src/pages/live/Knowledge.tsx) 对接两次请求。F01 先保存字节和元数据，D01 再把文件登记为某一知识库的文档。一个 file_id 只允许绑定一份文档，避免同一文件从不同权限入口绕行。

| 操作 | 方法与目标路径 | 权限 | 请求 | data | 规则与异常 |
| --- | --- | --- | --- | --- | --- |
| `F01` 上传文件 · P0 新增 | `POST /files` | `kb:manage` | [`Upload`](#type-upload) · 幂等键 | [`FileInfo`](#type-fileinfo) | 校验大小、内容和类型，首次为 staged。 另见 413、415、503 |
| `F02` 读取暂存信息 · P0 新增 | `GET /files/{file_id}` | `kb:manage` | — | [`FileInfo`](#type-fileinfo) | 限上传者。绑定后通过 D03 查询文档。 |
| `F03` 下载暂存原件 · P0 新增 | `GET /files/{file_id}/content` | `kb:manage` | — | `binary` | 仅上传者可取未绑定文件。已绑定走 D04。 |
| `F04` 删除暂存件 · P0 新增 | `DELETE /files/{file_id}` | `kb:manage` | — | `null` | 只删自己的暂存文件，已绑定返回 409。 另见 409 |

#### 字段速查

| 类型 | 字段 | 约束与说明 |
| --- | --- | --- |
| <a id="type-upload"></a>`Upload` | `file:file` | multipart/form-data 唯一字段 file。起步支持 UTF-8 的 .md 和 .txt，建议上限 10 MiB。 |
| <a id="type-fileinfo"></a>`FileInfo` | `id:id` `name:text` `size_bytes:int` `media_type:text` `state:staged/bound` `created_at:time` | 原始文件名仅用于展示，存储键由后端生成，不返回对象路径。 |

#### F01 · 上传文件示例

在表单中选择本地文件作为 `file`，浏览器负责设置 multipart 的 boundary。请求头带 Bearer 和 Idempotency-Key。

**成功响应**

```json
{
  "code": 200,
  "message": "success",
  "data": {
    "id": 101,
    "name": "leave.md",
    "size_bytes": 854,
    "media_type": "text/markdown",
    "state": "staged",
    "created_at": "2026-12-28T09:00:00Z"
  }
}
```

**失败处理**　原件写入成功而元数据提交失败时，补偿删除对象，失败则登记清理任务。未绑定的过期暂存件由定时任务清理。绑定后只从文档接口下载，所有直达原文件的旧地址都要重新检查绑定状态。异步路由调用现有同步 MinIO 客户端时，把阻塞 I/O 移出事件循环。

**验收**　刷新后 F02 仍能查到文件。重复提交同一幂等键只创建一条记录。另一个用户请求同一地址得到 404。

[返回接口索引](#index)　·　[请求约定](#rules)　·　[联调步骤](#walk)

<a id="kb"></a>

### 7.4　知识库与文档授权

知识库保存访问范围。管理员配置时使用角色 ID，检索时依据服务端查到的角色匹配。[访问规则](../src/modules/knowledge/access.py) 由 [知识库服务](../src/modules/knowledge/service.py) 对库、文档分别执行。

**当前联调**　[知识库请求模型](../src/modules/knowledge/schema.py) 支持 K01 绑定向量模型。K04 省略模型保留绑定，传 `null` 停用，切换模型须同时传 `rebuild=true`。在同一模型下也能显式重建。

| 操作 | 方法与目标路径 | 权限 | 请求 | data | 规则与异常 |
| --- | --- | --- | --- | --- | --- |
| `K01` 创建知识库 · P0 新增 | `POST /knowledge-bases` | `kb:manage` | [`KbCreate`](#type-kbcreate) | [`KnowledgeBase`](#type-knowledgebase) | 当前用户为负责人。名称重复、模型类型错误或不可用返回 409。 |
| `K02` 知识库列表 · P0 新增 | `GET /knowledge-bases` | `kb:read` | Q `@page` | [`Page<KnowledgeBase>`](#type-knowledgebase) | 仅显示可读库。 |
| `K03` 知识库详情 · P0 新增 | `GET /knowledge-bases/{kb_id}` | `kb:read` | — | [`KnowledgeBase`](#type-knowledgebase) | 校验库访问范围。 |
| `K04` 修改知识库 · P0 新增 | `PATCH /knowledge-bases/{kb_id}` | `kb:manage` | [`KbPatch`](#type-kbpatch) | [`KnowledgeBase`](#type-knowledgebase) | 仅负责人。 另见 409 |
| `K05` 删除知识库 · P0 新增 | `DELETE /knowledge-bases/{kb_id}` | `kb:manage` | — | `null` | 有文档、活动任务或 Agent 绑定时拒绝。 另见 409 |
| `K06` 查询库授权 · P0 新增 | `GET /knowledge-bases/{kb_id}/access` | `kb:manage` | — | [`Policy`](#type-policy) | 限负责人。 |
| `K07` 替换库授权 · P0 新增 | `PUT /knowledge-bases/{kb_id}/access` | `kb:manage` | [`Policy`](#type-policy) | [`Policy`](#type-policy) | 收紧范围立即覆盖所有下级资源，清理相关缓存。 另见 409 |

#### 字段速查

| 类型 | 字段 | 约束与说明 |
| --- | --- | --- |
| <a id="type-policy"></a>`Policy` | `visibility:public/restricted` `role_ids:id[]` | public 要求 []，restricted 至少一个有效角色。保存前校验资源负责人仍有权访问。 |
| <a id="type-kbcreate"></a>`KbCreate` | `name:str(100)` `description?:str(500)` `embedding_model_id?:id~` `evaluation_only?:bool=false` [`access:Policy`](#type-policy) | 名称在同一负责人下唯一。省略模型时先启用关键词检索。专用库需要 evaluation:manage，仅限负责人评测，禁止绑定助手和扩大访问。 |
| <a id="type-kbpatch"></a>`KbPatch` | `name?:str(100)` `description?:str(500)` `embedding_model_id?:id~` `rebuild?:bool=false` | 至少一项。重建失败保留旧集合。 |
| <a id="type-knowledgebase"></a>`KnowledgeBase` | `id:id` `name:str(100)` `description:str` `embedding_model_id:id~` `active_model_id:id~` `active_index:str~` `index_kind:str~` `vector_status:str` `vector_done:int` `vector_total:int` `vector_error:str~` `document_count:int` `chunk_count:int` `evaluation_only:bool` `can_manage:bool` `updated_at:time` | 计数只含可见数据，未配置向量模型时该字段为 null。 |

#### K01 · 创建知识库示例

**请求体**

```json
{
  "name": "人事制度",
  "description": "考勤与薪酬",
  "access": {
    "visibility": "public",
    "role_ids": []
  }
}
```

**成功响应**

```json
{
  "code": 200,
  "message": "success",
  "data": {
    "id": 11,
    "name": "人事制度",
    "description": "考勤与薪酬",
    "embedding_model_id": null,
    "can_manage": true,
    "document_count": 0,
    "chunk_count": 0,
    "updated_at": "2026-12-28T08:55:00Z"
  }
}
```

**判定示例**　假设所有人已登录且有 kb:read。表中的“公开”指在父级允许的范围内公开。

| 库的范围 | 文档的范围 | 员工 | 员工兼 HR | 研发负责人 |
| --- | --- | --- | --- | --- |
| 公开 | 公开 | 可读 | 可读 | 可读 |
| 公开 | HR | 不可读 | 可读 | 不可读 |
| 仅研发 | 公开 | 不可读 | 不可读 | 可读 |
| 仅研发 | HR | 不可读 | 不可读 | 不可读 |

最后一行中同时具备研发和 HR 两个角色的人才满足两层条件。每层内部满足任一角色即可。两层之间必须同时满足，不能简单合并两层的角色列表。管理端给受限文档设置白名单时，用 R01 获取可选角色，演示数据的 `"*"` 映射为 public，空白名单绝不自动变为公开。

[返回接口索引](#index)　·　[请求约定](#rules)　·　[联调步骤](#walk)

<a id="docs"></a>

### 7.5　文档、分块与索引任务

一份文档关联一个知识库和一个文件。前端使用 D01 返回的 task_id 查询 D06。检索只读取已完成、已启用、当前版本且获授权的文档。

| 操作 | 方法与目标路径 | 权限 | 请求 | data | 规则与异常 |
| --- | --- | --- | --- | --- | --- |
| `D01` 登记并排队 · P0 新增 | `POST /knowledge-bases/{kb_id}/documents` | `kb:manage` | [`DocCreate`](#type-doccreate) · 幂等键 | [`Document`](#type-document) | 同一事务绑定文件、保存文档与待执行任务。 另见 409、503 |
| `D02` 列出文档 · P0 新增 | `GET /knowledge-bases/{kb_id}/documents` | `kb:read` | Q `@page` `status?:queued/processing/ready/failed` `enabled?:bool` | [`Page<Document>`](#type-document) | 普通用户只见可用文档，负责人可见本库处理状态。 |
| `D03` 查看文档信息 · P0 新增 | `GET /documents/{document_id}` | `kb:read` | — | [`Document`](#type-document) | 重新检查父库与文档授权。 |
| `D04` 下载原文 · P0 新增 | `GET /documents/{document_id}/content` | `kb:read` | — | `binary` | 仅可读且 ready、启用的文档。 |
| `D05` 分块预览 · P0 新增 | `GET /documents/{document_id}/chunks` | `kb:read` | Q `@page` | [`Page<Chunk>`](#type-chunk) | 检查当前访问范围后读取正文。 |
| `D06` 处理进度 · P0 新增 | `GET /document-tasks/{task_id}` | `kb:manage` | — | [`Task`](#type-task) | 分开报告当前文档状态和所属库的向量状态。 |
| `D07` 重试失败任务 · P0 新增 | `POST /documents/{document_id}/retry` | `kb:manage` | 幂等键 | [`Task`](#type-task) | 文档失败时新任务递增 attempt。文档就绪而向量构建失败时只重建库索引，沿用原任务 ID。 另见 409 |
| `D08` 修改或停用 · P0 新增 | `PATCH /documents/{document_id}` | `kb:manage` | [`DocPatch`](#type-docpatch) | [`Document`](#type-document) | 禁用即时生效，异步同步索引。 |
| `D09` 移除文档 · P0 新增 | `DELETE /documents/{document_id}` | `kb:manage` | — | `null` | 先撤销读取，再清理分块、向量与原件。 |
| `D10` 查询文档授权 · P0 新增 | `GET /documents/{document_id}/access` | `kb:manage` | — | [`Policy`](#type-policy) | 返回文档自身策略，另查 K06 了解上层范围。 |
| `D11` 替换文档授权 · P0 新增 | `PUT /documents/{document_id}/access` | `kb:manage` | [`Policy`](#type-policy) | [`Policy`](#type-policy) | 更新授权版本，失效旧的检索结果和引用。 另见 409 |

#### 字段速查

| 类型 | 字段 | 约束与说明 |
| --- | --- | --- |
| <a id="type-doccreate"></a>`DocCreate` | `file_id:id` `title:str(200)` [`access:Policy`](#type-policy) `chunk_size?:100..4000=500` `overlap?:0..500=50` | 按字符数限制块长，优先沿句子边界切分，实际重叠可变。重叠参数必须小于块长。file_id 必须属于调用者且未绑定。 |
| <a id="type-document"></a>`Document` | `id:id` `kb_id:id` `file_id:id` `title:text` `size_bytes:int` `media_type:text` `status:queued/processing/ready/failed` `enabled:bool` `chunk_count:int` `task_id:id` `vector_version:str~` `updated_at:time` | task_id 为最近一次任务。初始 enabled=true，状态单独管理。 |
| <a id="type-docpatch"></a>`DocPatch` | `title?:str(200)` `enabled?:bool` | 至少一项。停用后立即从问答、引用和下载中排除。 |
| <a id="type-task"></a>`Task` | `id:id` `document_id:id` `state:queued/processing/ready/failed` `step:str` `attempt:pos` `error_message:str~` `vector_status:str` `vector_step:str~` `vector_done:int` `vector_total:int` `vector_error:str~` | 失败时保留经过清理的原因和失败步骤。未失败时错误为 null。 |
| <a id="type-chunk"></a>`Chunk` | `id:id` `document_id:id` `position:int` `content:text` `token_count:int~` | position 从 0 开始，列表按原文顺序排列。 |

#### D01 · 登记并排队示例

请求 `POST /api/v1/knowledge-bases/11/documents`。HTTP 200 表示任务已登记，下一步轮询 `GET /api/v1/document-tasks/61`。

**请求体**

```json
{
  "file_id": 101,
  "title": "休假办法",
  "access": {
    "visibility": "public",
    "role_ids": []
  }
}
```

**成功响应**

```json
{
  "code": 200,
  "message": "success",
  "data": {
    "id": 31,
    "kb_id": 11,
    "file_id": 101,
    "title": "休假办法",
    "size_bytes": 854,
    "media_type": "text/markdown",
    "status": "queued",
    "enabled": true,
    "chunk_count": 0,
    "task_id": 61,
    "updated_at": "2026-12-28T09:00:12Z"
  }
}
```

**当前状态与恢复**　`queued → processing → ready`。解析、分块或写库失败进入 `failed`。D07 对失败文档创建重试任务。[文档服务](../src/modules/document/service.py) 提交登记事务后调度后台任务，应用内的[恢复任务](../src/workers/document_tasks.py) 处理积压和超时。默认每块最多 500 个字符，重叠参数为 50，切分时优先保留完整句子，实际重叠长度可变。

**V2.0 目标**　D06 中的 `embed` 步骤留给向量化。计划按文档和索引版本构建新索引，验收通过再切换，旧任务不得覆盖最新状态。当前没有向量化步骤，D06 的 `ready` 代表关键词检索所需的分块已经就绪。

[返回接口索引](#index)　·　[请求约定](#rules)　·　[联调步骤](#walk)

<a id="models"></a>

### 7.6　供应商与模型

[模型页面](../frontend/src/pages/live/Models.tsx) 默认提供原文检索。可在 .env 直接接入单个对话模型，或通过 M01–M04 登记服务。支持对话、向量和重排。重排服务须支持 `/rerank`，请求包含 `model`、`query`、`documents` 和 `top_n`，返回 `results[].index` 及 `relevance_score`。

| 操作 | 方法与目标路径 | 权限 | 请求 | data | 规则与异常 |
| --- | --- | --- | --- | --- | --- |
| `M01` 添加供应商 · P0 新增 | `POST /model-providers` | `model:manage` | [`ProviderWrite`](#type-providerwrite) | [`Provider`](#type-provider) | 校验地址与厂商类型。 另见 409 |
| `M02` 供应商列表 · P0 新增 | `GET /model-providers` | `model:manage` | Q `@page` | [`Page<Provider>`](#type-provider) | 只展示配置状态。 |
| `M03` 轮换凭证或停用 · P0 新增 | `PATCH /model-providers/{provider_id}` | `model:manage` | [`ProviderPatch`](#type-providerpatch) | [`Provider`](#type-provider) | 轮换后刷新客户端。 另见 409 |
| `M04` 添加模型 · P0 新增 | `POST /models` | `model:manage` | [`ModelWrite`](#type-modelwrite) | [`Model`](#type-model) | 同一供应商和模型标识不可重复。 另见 409 |
| `M05` 选取模型 · P0 新增 | `GET /models` | `model:read` | Q `@page` `kind?:extractive/llm/embedding/rerank` `enabled?:bool` | [`Page<Model>`](#type-model) | 编排页禁用不可用的选项。 |
| `M06` 真实连通性测试 · P0 新增 | `POST /models/{model_id}/test` | `model:manage` | — | [`Ping`](#type-ping) | 原文模式不外发，对话、向量和重排模型发送固定测试数据，可能产生费用。向量模型还会检查维度与数值。另见 429、502、504 |
| `M07` 修改默认或价格 · P1 新增 | `PATCH /models/{model_id}` | `model:manage` | [`ModelPatch`](#type-modelpatch) | [`Model`](#type-model) | 默认切换事务内完成。 另见 409 |
| `M08` 移除模型 · P1 新增 | `DELETE /models/{model_id}` | `model:manage` | — | `null` | 仍被使用的模型返回冲突。 另见 409 |
| `M09` 移除供应商 · P1 新增 | `DELETE /model-providers/{provider_id}` | `model:manage` | — | `null` | 先解除模型关联。 另见 409 |

#### 字段速查

| 类型 | 字段 | 约束与说明 |
| --- | --- | --- |
| <a id="type-providerwrite"></a>`ProviderWrite` | `name:key` `vendor:key` `base_url:url` `api_key:secret` | 仅允许部署方批准的地址。密钥写入服务端密钥存储，业务表仅保存引用。 |
| <a id="type-provider"></a>`Provider` | `id:id` `name:key` `vendor:key` `base_url:url` `configured:bool` `enabled:bool` | 只返回配置状态，禁止回传 API Key。 |
| <a id="type-providerpatch"></a>`ProviderPatch` | `name?:key` `api_key?:secret` `enabled?:bool` | 支持轮换凭证。未传密钥时保留旧值。 |
| <a id="type-modelwrite"></a>`ModelWrite` | `provider_id:id` `name:key` `remote_name:key` `kind:llm/embedding/rerank` `context_window?:pos` `dimension?:pos` `input_price?:price` `output_price?:price` | remote_name 为供应商模型标识。向量模型需要 dimension。单价为元/千 Token。 |
| <a id="type-model"></a>`Model` | `id:id` `provider_id:id` `name:key` `remote_name:key` `kind:extractive/llm/embedding/rerank` `enabled:bool` `is_default:bool` `context_window:pos~` `dimension:pos~` `input_price:price~` `output_price:price~` | 不可用的维度或单价填 null。 |
| <a id="type-modelpatch"></a>`ModelPatch` | `enabled?:bool` `is_default?:bool` `input_price?:price` `output_price?:price` | 每种类型至多一个默认模型，不允许禁用仍被已发布版本依赖的模型。 |
| <a id="type-ping"></a>`Ping` | `ok:bool` `latency_ms:int` `model_id:id` | 连通返回 true。超时、上游拒绝分别走 504、502。 |

#### M01 · 添加供应商示例

示例地址只用于说明字段。配置凭证时直接提交给服务端，前端不持久化。

**请求体**

```json
{
  "name": "内部测试供应商",
  "vendor": "openai-compatible",
  "base_url": "https://models.example.org/v1",
  "api_key": "<由部署方注入>"
}
```

**成功响应**

```json
{
  "code": 200,
  "message": "success",
  "data": {
    "id": 2,
    "name": "内部测试供应商",
    "vendor": "openai-compatible",
    "base_url": "https://models.example.org/v1",
    "configured": true,
    "enabled": true
  }
}
```

**验收**　新增、更新、查询、测试失败和日志中均不回显凭证。检查模型类型与用途匹配，禁用模型之后不能用于新发布。没有配置价格时，费用用 null 表示未知。

[返回接口索引](#index)　·　[请求约定](#rules)　·　[联调步骤](#walk)

<a id="rag"></a>

### 7.7　检索与知识库命中测试

真实模式的知识库命中测试和正式对话共享 [RetrievalService](../src/modules/retrieval/service.py)。S01 在单个库中查询，C07/C08 则从已发布助手读取库范围与检索参数。比较摘录时需保持账号、资料范围、数据状态和参数一致。

| 操作 | 方法与目标路径 | 权限 | 请求 | data | 规则与异常 |
| --- | --- | --- | --- | --- | --- |
| `S01` 检索测试 · P0 新增 | `POST /knowledge-bases/{kb_id}/search` | `kb:read` | [`Search`](#type-search) | [`Results`](#type-results) | 限制在本库。支持关键词、BM25、向量和混合检索。 |

#### V3.0 参数边界

下表假设身份、资源权限和其他参数均有效。适用于 [S01 请求](../src/modules/retrieval/schema.py) 和 [A01、A04 的草稿配置](../src/modules/agent/service.py)。[E05](#eval) 也共用下列检索参数。

| 参数或场景 | 当前行为 |
| --- | --- |
| 省略 `mode` 或指定 `keyword`，`rerank_model_id` 省略或为 `null` | 执行关键词检索或保存配置。默认 K 为 4，阈值为 0.55 |
| `mode=vector` | 要求每个可读库有生效索引且模型版本一致。默认 K 为 4，阈值为 0.54。索引未就绪返回 409。模型或存储故障返回 502、503、504 |
| `mode=bm25` | 仅对有权读取的原句计算词频和长度。默认阈值 0.20 |
| `mode=hybrid` | 要求与 vector 相同的索引条件。BM25 和向量按各自默认阈值召回，RRF 融合后默认阈值 0.40。同分优先语义名次 |
| `rerank_model_id` | 指定已启用的重排模型。发送候选原句前和返回时复核权限，响应不完整返回 502，超时返回 504 |
| `rewrite`、`parent_context` | 默认均关闭。分别对应本地规则改写与同一分块内的父段回取，原句保留在 evidence |
| 未定义的模式、K 超出 1–20、阈值超出 0–1，或给 S01 传 `role_ids` | 422。角色由服务端读取 |
| 有权访问该库，但未找到符合条件的资料 | S01 返回 200，`data.hits=[]`。问答无其他来源时，C07 的 `data.outcome` 或 C08 的 `done.outcome` 为 `no_evidence`，引用为空 |

#### 字段速查

| 类型 | 字段 | 约束与说明 |
| --- | --- | --- |
| <a id="type-search"></a>`Search` | `query:str(2000)` `top_k?:1..20=4` `score_threshold?:ratio` `mode?:keyword/bm25/vector/hybrid=keyword` `rerank_model_id?:id~` `rewrite?:bool=false` `parent_context?:bool=false` | 省略阈值时按上表取对应模式的默认值。 |
| <a id="type-hit"></a>`Hit` | `chunk_id:id` `document_id:id` `title:text` `excerpt:text` `score:ratio` `position:int` `evidence:text~` `ranks:object` `rerank_score:number~` | vector 使用余弦相似度，排除负值并将浮点溢出上限截为 1。keyword 模式按实际返回的 excerpt 打分。先检查原句中的编号和条件，再按阈值过滤、同文档摘录去重、取前 K 条。分数仅用于同一配置内排序。 |
| <a id="type-results"></a>`Results` | [`hits:Hit[]`](#type-hit) `elapsed_ms:int` `timings_ms:object` `cost:number~` `rerank_pairs:int` | 启用重排后按 rerank_score 降序，保留原分数及名次。费用未知为 null。无可见依据返回空数组。 |

#### S01 · 检索测试示例

假设 D06 已报告 ready。向 `POST /api/v1/knowledge-bases/11/search` 发送同一问题，比较两个真实测试账号。

**请求体**

```json
{"query": "试用期怎么请假？", "top_k": 1, "mode": "keyword"}
```

**成功响应**

```json
{
  "code": 200,
  "message": "success",
  "data": {
    "hits": [
      {
        "chunk_id": 301,
        "document_id": 31,
        "title": "休假办法",
        "excerpt": "试用期员工可在系统中提交请假申请。",
        "score": 1.0,
        "position": 0
      }
    ],
    "elapsed_ms": 32
  }
}
```

**当前执行顺序**　筛选可读、启用、就绪的文档 → 遍历分块 → 在每块中核对编号、所问条件与单位，选出至多一条候选摘录 → 按摘录分数过滤、去重并保留前 K 条。正分且达到阈值才可入选。词面得分不代表答案正确的概率。参见[检索测试](../test/test_retrieval.py)。

**权限约束**　向量检索先按准入文档过滤，返回前回查权限、当前索引和原文。外部重排前必须先过滤无权片段。不同策略的评分范围和阈值要分别验证。

**回归用例**　候选第一条为薪酬表，仅 HR 可读。第二条为全员手册，均满足阈值。K=1 时，员工得到手册，HR 得到薪酬表。把手册禁用后员工得到 `{"hits":[],"elapsed_ms":12}`，具体耗时以实际为准。不要返回被过滤的标题、片段数量和原文。

[返回接口索引](#index)　·　[请求约定](#rules)　·　[联调步骤](#walk)

<a id="agent"></a>

### 7.8　Agent 编排、发布与广场

[编排台](../frontend/src/pages/live/Studio.tsx) 编辑草稿，[广场](../frontend/src/pages/live/Market.tsx) 只读已发布摘要。A05 将草稿冻结为新版本。草稿继续修改不会改变线上行为。版本锁定提示词、模型和检索参数，每次请求重新计算当前权限。

| 操作 | 方法与目标路径 | 权限 | 请求 | data | 规则与异常 |
| --- | --- | --- | --- | --- | --- |
| `A01` 创建草稿 · P0 新增 | `POST /agents` | `agent:studio` | [`AgentWrite`](#type-agentwrite) | [`AgentDraft`](#type-agentdraft) | 校验绑定资源可用性和授权。 另见 409 |
| `A02` 管理列表 · P0 新增 | `GET /agents` | `agent:studio` | Q `@page` `published?:bool` | [`Page<AgentDraft>`](#type-agentdraft) | 仅自己有权维护的 Agent。 |
| `A03` 查看草稿 · P0 新增 | `GET /agents/{agent_id}` | `agent:studio` | — | [`AgentDraft`](#type-agentdraft) | 限维护者。 |
| `A04` 保存草稿 · P0 新增 | `PUT /agents/{agent_id}` | `agent:studio` | [`SaveDraft`](#type-savedraft) | [`AgentDraft`](#type-agentdraft) | 修订冲突时重读 A03。 另见 409 |
| `A05` 发布版本 · P0 新增 | `POST /agents/{agent_id}/publish` | `agent:studio & agent:publish` | [`Publish`](#type-publish) · 幂等键 | [`Version`](#type-version) | 维护者发布前复查模型、知识库、参数及资料可用性。 另见 409 |
| `A06` 下架 · P0 新增 | `POST /agents/{agent_id}/unpublish` | `agent:studio & agent:publish` | — | `null` | 隐藏广场卡片并拒绝新运行。保留审计记录。 |
| `A07` 浏览广场 · P0 新增 | `GET /marketplace/agents` | `agent:use` | Q `@page` `category?:str(50)` | [`Page<AgentCard>`](#type-agentcard) | 仅当前账号可用的已发布版本。 |
| `A08` 对话入口 · P0 新增 | `GET /marketplace/agents/{agent_id}` | `agent:use` | — | [`AgentCard`](#type-agentcard) | 读取当前发布版本及开场白。 |
| `A09` 发布历史 · P1 新增 | `GET /agents/{agent_id}/versions` | `agent:studio` | Q `@page` | [`Page<Version>`](#type-version) | 按版本倒序。 |
| `A10` 草稿试问 · P1 新增 | `POST /agents/{agent_id}/preview` | `agent:studio & kb:read` | [`Preview`](#type-preview) · 幂等键 | [`Answer`](#type-answer) | 使用操作者自己的知识权限，不进入用户会话。 另见 409、429、502、504 |
| `A11` 归档 Agent · P1 新增 | `DELETE /agents/{agent_id}` | `agent:studio` | — | `null` | 仅下架后可归档，保留既有消息和版本关联。 另见 409 |

#### 字段速查

| 类型 | 字段 | 约束与说明 |
| --- | --- | --- |
| <a id="type-agentwrite"></a>`AgentWrite` | `name:str(100)` `description?:str(500)` `category?:str(50)` `model_id:id` `system_prompt:str(12000)` `kb_ids:id[]` [`access:Policy`](#type-policy) `temperature?:0.0..2.0=0.7` `top_p?:ratio=1` `history_turns?:0..20=4` `opening_message?:str(500)` `suggested_questions?:str[]` `top_k?:1..20=4` `score_threshold?:ratio` `mode?:keyword/bm25/vector/hybrid=keyword` `rerank_model_id?:id~` `rewrite?:bool=false` `parent_context?:bool=false` | 选择内置原文检索（model_id=1，extractive）或可用的 llm。检索参数遵循 [S01 当前限制](#rag)。发布前，绑定的库中须至少有一份发布者可读的可用文档。 |
| <a id="type-agentdraft"></a>`AgentDraft` | `id:id` `draft_revision:pos` `published_version:pos~` [`config:AgentWrite`](#type-agentwrite) `updated_at:time` | 草稿修订号随保存递增，published_version 为 null 表示未发布或已下架。 |
| <a id="type-savedraft"></a>`SaveDraft` | `expected_revision:pos` [`config:AgentWrite`](#type-agentwrite) | 编辑时带上上次读取的修订号，防止互相覆盖。 |
| <a id="type-publish"></a>`Publish` | `expected_revision:pos` `note?:str(200)` | 只发布指定修订，版本号服务端递增。 |
| <a id="type-agentcard"></a>`AgentCard` | `id:id` `version:pos` `model_id:id` `name:text` `description:str` `category:str` `opening_message:str` `suggested_questions:str[]` `mode:str` `rerank_model_id:id~` | 广场卡片。隐藏系统提示词、供应商凭据与底层知识库配置。 |
| <a id="type-version"></a>`Version` | `agent_id:id` `version:pos` `revision:pos` `note:str` `published_at:time` | 不可变发布记录。 |
| <a id="type-preview"></a>`Preview` | `query:str(2000)` `expected_revision:pos` | 限自己的草稿，不能传入其他人的角色。调试请求可能产生调用费用。 |

#### A01 · 创建草稿示例

**请求体**

```json
{
  "name": "人事助手",
  "model_id": 5,
  "system_prompt": "根据可见资料作答，给出引用。没有依据时明确告知。",
  "kb_ids": [
    11
  ],
  "access": {
    "visibility": "public",
    "role_ids": []
  },
  "mode": "keyword",
  "top_k": 4
}
```

**成功响应**

```json
{
  "code": 200,
  "message": "success",
  "data": {
    "id": 21,
    "draft_revision": 1,
    "published_version": null,
    "config": {
      "name": "人事助手",
      "model_id": 5,
      "system_prompt": "根据可见资料作答，给出引用。没有依据时明确告知。",
      "kb_ids": [
        11
      ],
      "access": {
        "visibility": "public",
        "role_ids": []
      },
      "mode": "keyword",
      "top_k": 4
    },
    "updated_at": "2026-12-28T09:10:00Z"
  }
}
```

**验收**　执行 A05 后，A07 只显示已发布版本。将草稿改名后，广场标题保持原值。若某个库收回访问权，下次会话只能从仍获授权的库取材。外部网站挂件和开放 API Key 单独立项，[发布抽屉](../frontend/src/components/ai/WidgetPublishDrawer.tsx) 里的 /chat/completions 仍为展示样例。

[返回接口索引](#index)　·　[请求约定](#rules)　·　[联调步骤](#walk)

<a id="chat"></a>

### 7.9　会话、消息与流式问答

[对话工作区](../frontend/src/pages/live/Chat.tsx) 用 C01 创建会话、C06 读取历史、C07 或 C08 发送问题。一个提问只选一种发送方式。服务端根据会话找到 Agent，加载当前已发布的版本，绑定会话所有者，保存本轮版本号。

| 操作 | 方法与目标路径 | 权限 | 请求 | data | 规则与异常 |
| --- | --- | --- | --- | --- | --- |
| `C01` 新建会话 · P0 新增 | `POST /conversations` | `agent:use` | [`ConversationCreate`](#type-conversationcreate) | [`Conversation`](#type-conversation) | 检查 Agent 可用且已发布。 另见 404、409 |
| `C02` 我的会话 · P0 新增 | `GET /conversations` | `agent:use` | Q `@page` `agent_id?:id` | [`Page<Conversation>`](#type-conversation) | 仅本人且 Agent 仍可见。 |
| `C03` 会话详情 · P0 新增 | `GET /conversations/{conversation_id}` | `agent:use` | — | [`Conversation`](#type-conversation) | 越权访问与不存在统一为 404。 |
| `C04` 重命名 · P1 新增 | `PATCH /conversations/{conversation_id}` | `agent:use` | [`Rename`](#type-rename) | [`Conversation`](#type-conversation) | 仅本人。 |
| `C05` 删除会话 · P0 新增 | `DELETE /conversations/{conversation_id}` | `agent:use` | — | `null` | 移出历史列表，仍在生成时先取消。 另见 409 |
| `C06` 加载历史 · P0 新增 | `GET /conversations/{conversation_id}/messages` | `agent:use` | Q `page?:pos=1` `page_size?:1..100=10` `latest?:bool` `before_id?:id` | [`Page<Message>`](#type-message) | 页内正序。latest=true 先取最近一页，before_id 排除该 ID 和之后的消息。每次读取重查可见性。 |
| `C07` 同步问答 · P0 新增 | `POST /conversations/{conversation_id}/messages` | `agent:use & kb:read` | [`Ask`](#type-ask) · 幂等键 | [`Turn`](#type-turn) | 同一会话同时只允许一轮生成。复查各库的 kb:read 与数据授权。 另见 409、429、502、503、504 |
| `C08` 流式问答 · P0 新增 | `POST /conversations/{conversation_id}/messages/stream` | `agent:use & kb:read` | [`Ask`](#type-ask) · 幂等键 | `SSE` | 同一会话同时只允许一轮生成。复查各库的 kb:read 与数据授权。 另见 409、429、502、503、504 |
| `C09` 打开引用 · P0 新增 | `GET /messages/{message_id}/citations/{index}` | `agent:use & kb:read` | — | [`Citation`](#type-citation) | 检查消息归属及引用来源的当前可见性，来源授权已撤销则 404。向量索引版本检查属于后续计划。 |
| `C10` 更新反馈 · P1 新增 | `PUT /messages/{message_id}/feedback` | `agent:use` | [`Feedback`](#type-feedback) | [`Feedback`](#type-feedback) | 仅本人会话的助手消息。 另见 409 |
| `C11` 停止生成 · P1 新增 | `POST /messages/{message_id}/cancel` | `agent:use` | — | `null` | 限本人生成中的助手消息，已停止可重复确认。 另见 409 |

#### 字段速查

| 类型 | 字段 | 约束与说明 |
| --- | --- | --- |
| <a id="type-conversationcreate"></a>`ConversationCreate` | `agent_id:id` `title?:str(100)` | 默认标题取 Agent 名称。 |
| <a id="type-conversation"></a>`Conversation` | `id:id` `agent_id:id` `title:text` `updated_at:time` | 按最后更新时间倒序，始终限制为本人。 |
| <a id="type-rename"></a>`Rename` | `title:str(100)` | 去掉首尾空格后不可为空。 |
| <a id="type-ask"></a>`Ask` | `content:str(4000)` `expected_agent_version?:pos` | 页面附带当前版本，版本陈旧时返回 409。历史、身份、系统提示词、可检索范围由后端确定。 |
| <a id="type-citation"></a>`Citation` | `index:pos` `document_id:id` `chunk_id:id` `title:text` `excerpt:text` | index 从 1 开始，仅引用实际用于作答且可读的片段。 |
| <a id="type-answer"></a>`Answer` | `content:text` [`citations:Citation[]`](#type-citation) `trace_id:uuid` `outcome:answered/no_evidence` | 无依据时返回通用说明和空引用，不暗示受限资料是否存在。 |
| <a id="type-message"></a>`Message` | `id:id` `conversation_id:id` `role:user/assistant` `content:str` `state:generating/completed/failed/cancelled/redacted` `agent_version:pos` [`citations:Citation[]`](#type-citation) `trace_id:uuid~` `feedback:up/down~` `created_at:time` | 撤销授权后，受影响的助手回复用 redacted 占位，清空内容和引用。 |
| <a id="type-turn"></a>`Turn` | `user_message_id:id` [`assistant:Message`](#type-message) `outcome:answered/no_evidence` | 一次问答的最终结果。 |
| <a id="type-feedback"></a>`Feedback` | `vote:up/down~` | null 取消反馈，每人对一条助手消息保留一条结果。 |

#### C07 · 同步问答示例

向 `POST /api/v1/conversations/41/messages` 提交问题。点击 [1] 时获取 `GET /api/v1/messages/52/citations/1`。

**请求体**

```json
{"content": "试用期怎么请假？"}
```

**成功响应**

```json
{
  "code": 200,
  "message": "success",
  "data": {
    "user_message_id": 51,
    "assistant": {
      "id": 52,
      "conversation_id": 41,
      "role": "assistant",
      "content": "试用期可在系统中提交休假申请。[1]",
      "state": "completed",
      "agent_version": 1,
      "citations": [
        {
          "document_id": 31,
          "chunk_id": 301,
          "title": "休假办法",
          "excerpt": "试用期员工可在系统中提交休假申请。",
          "index": 1
        }
      ],
      "trace_id": "964f4215-f788-48b1-87ed-5e4bcc80bf7f",
      "feedback": null,
      "created_at": "2026-12-28T09:13:00Z"
    },
    "outcome": "answered"
  }
}
```

<a id="events"></a>

#### C08 · 浏览器如何接收流式回复

同一个问题改用 `POST /api/v1/conversations/41/messages/stream`，请求体仍为 Ask。带上 `Accept: text/event-stream`。前端用支持 POST、自定义请求头和读取响应流的 fetch。按空行分隔事件，保留跨网络分片的未完成内容。先解析 HTTP 状态和 Content-Type，再决定读取 JSON 错误或事件流。

```text
event: start
data: {"user_message_id":51,"message_id":52,"trace_id":"964f4215-f788-48b1-87ed-5e4bcc80bf7f","agent_version":1}

event: delta
data: {"text":"试用期可在系统中提交休假申请。[1]"}

event: citations
data: {"items":[{"index":1,"document_id":31,"chunk_id":301,"title":"休假办法","excerpt":"试用期员工可在系统中提交休假申请。"}]}

event: done
data: {"message_id":52,"outcome":"answered"}

```

| 事件 | 前端处理 | 约束 |
| --- | --- | --- |
| start | 保存用户消息 ID、助手消息 ID、trace_id 和版本 | 一次。提前建立生成记录 |
| delta | 将 text 追加到当前助手气泡 | 零至多次 |
| citations | 用 items 设置引用列表 | 成功时一次，可为空 |
| done | 根据 outcome 结束生成，允许下一轮 | 最终消息已保存，outcome 同 Turn |
| error | 停止显示加载状态，允许重试或查历史 | 和 done 互斥。携带 code、message、trace_id |

建立流后失败时，HTTP 状态已经发出。后端用下面的终止事件告知前端，同时把生成记录标记为 failed。

```text
event: error
data: {"code":504,"message":"模型响应超时","trace_id":"964f4215-f788-48b1-87ed-5e4bcc80bf7f"}

```

**断线和权限变化**　客户端断开时尝试取消上游生成并记录终态，重新进入时先查 C06。未收到终止事件时不能把半条回复当作完成。模型调用期间不要持有长事务。先持久化 start，结束时用短事务写回复、引用和用量。

**会话并发与权限**　锁定会话后，对生成中的消息使用当前读，避免沿用鉴权时的旧快照。流式输出按批次另开短事务确认用户、来源与模型仍可用。未完成的消息隐藏引用。前端从最新 30 条开始按需读取历史。

**历史隔离**　[问答服务](../src/modules/chat/service.py) 仅在助手发布版本和模型接收方一致、回复为 `completed` 且 `outcome=answered`、全部来源仍可读时使用历史。无证据轮次保留在本人会话中，后续模型请求排除该轮问题和回复。老数据缺少接收方信息时不外发。按轮保存送入模型的文档及历史依赖。撤权后隐藏受影响的助手回复并从后续上下文剔除。已发送的内容无法收回。

[返回接口索引](#index)　·　[请求约定](#rules)　·　[联调步骤](#walk)

<a id="prompts"></a>

### 7.10　提示词模板与版本

[提示词中心](../frontend/src/pages/PromptsPage.tsx) 可在 P1 独立开发。P0 把提示词直接存入 Agent 草稿。导入模板时复制已渲染的内容，模板更新不会静默改变已发布的助手。

| 操作 | 方法与目标路径 | 权限 | 请求 | data | 规则与异常 |
| --- | --- | --- | --- | --- | --- |
| `T01` 创建模板 · P1 新增 | `POST /prompts` | `prompt:manage` | [`TemplateWrite`](#type-templatewrite) | [`Template`](#type-template) | 初始版本 1。 另见 409 |
| `T02` 我的模板 · P1 新增 | `GET /prompts` | `prompt:manage` | Q `@page` `category?:key` | [`Page<Template>`](#type-template) | 按名称或分类查询。 |
| `T03` 模板详情 · P1 新增 | `GET /prompts/{prompt_id}` | `prompt:manage` | Q `version?:pos` | [`Template`](#type-template) | 省略版本时取最新。 |
| `T04` 另存新版本 · P1 新增 | `PUT /prompts/{prompt_id}` | `prompt:manage` | [`TemplateEdit`](#type-templateedit) | [`Template`](#type-template) | 恢复历史时先 T03 读取旧内容，再作为新版本写入。 另见 409 |
| `T05` 版本列表 · P1 新增 | `GET /prompts/{prompt_id}/versions` | `prompt:manage` | Q `@page` | [`Page<Template>`](#type-template) | 按版本倒序。 |
| `T06` 渲染预览 · P1 新增 | `POST /prompts/{prompt_id}/render` | `prompt:manage` | [`Render`](#type-render) | [`Rendered`](#type-rendered) | 缺失变量、未知变量返回 422。 |
| `T07` 归档模板 · P1 新增 | `DELETE /prompts/{prompt_id}` | `prompt:manage` | — | `null` | 保留已发布 Agent 的快照。 |

#### 字段速查

| 类型 | 字段 | 约束与说明 |
| --- | --- | --- |
| <a id="type-templatewrite"></a>`TemplateWrite` | `name:key` `category:key` `content:str(12000)` `note?:str(200)` | 支持 {{变量名}} 占位符，禁止求值或执行代码。 |
| <a id="type-template"></a>`Template` | `id:id` `name:key` `category:key` `version:pos` `content:text` `variables:str[]` `note:str` `updated_at:time` | 每次保存形成不可变版本，变量由后端提取。 |
| <a id="type-templateedit"></a>`TemplateEdit` | `expected_version:pos` [`template:TemplateWrite`](#type-templatewrite) | 保存时检查版本一致性。 |
| <a id="type-render"></a>`Render` | `version:pos` `variables:Variables` | 仅接收模板声明的业务变量，禁止以模板变量决定真实角色。 |
| <a id="type-rendered"></a>`Rendered` | `content:str(12000)` | 模板预览，确认后写入 A04。 |

#### T06 · 渲染预览示例

假设第 2 版为“你是{{department}}的制度助手。”。Variables 是字符串键到字符串值的映射。

**请求体**

```json
{"version": 2, "variables": {"department": "人事部"}}
```

**成功响应**

```json
{"code": 200, "message": "success", "data": {"content": "你是人事部的制度助手。"}}
```

[返回接口索引](#index)　·　[请求约定](#rules)　·　[联调步骤](#walk)

<a id="trace"></a>

### 7.11　运行追踪与审计

用 trace_id 把每次回答与 [X-Ray 抽屉](../frontend/src/components/ai/TraceXRayDrawer.tsx) 对应起来。P0 先保存最小运行记录，P1 开放查询。请求 ID 对应一次 HTTP 调用，trace_id 对应一次业务运行。

| 操作 | 方法与目标路径 | 权限 | 请求 | data | 规则与异常 |
| --- | --- | --- | --- | --- | --- |
| `X01` 查询链路 · P1 新增 | `GET /traces/{trace_id}` | `audit:trace` | — | [`Trace`](#type-trace) | 仅发起者本人且仍可访问该 Agent。 |
| `X02` 运行列表 · P1 新增 | `GET /traces` | `audit:trace` | Q `start:date` `end:date` `page?:pos=1` `page_size?:1..100=10` `agent_id?:id` | [`Page<Trace>`](#type-trace) | 限制为本人运行，按时间倒序。 |
| `X03` 操作审计 · P1 新增 | `GET /audit-logs` | `audit:read` | Q `start:date` `end:date` `page?:pos=1` `page_size?:1..100=10` `action?:text` | [`Page<Audit>`](#type-audit) | 受权审计员查授权、发布、改密和配置操作。 |

#### 字段速查

| 类型 | 字段 | 约束与说明 |
| --- | --- | --- |
| <a id="type-stage"></a>`Stage` | `name:text` `start_ms:int` `duration_ms:int` `state:ok/failed/skipped` | start_ms 相对于本次运行起点，阶段可能重叠。 |
| <a id="type-trace"></a>`Trace` | `trace_id:uuid` `agent_id:id` `version:pos~` `state:running/completed/failed/cancelled` `total_ms:int` `ttft_ms:int~` `input_tokens:int~` `output_tokens:int~` `cost_yuan:price~` [`steps:Stage[]`](#type-stage) `created_at:time` | 草稿试问可无版本，未生成首字时 ttft_ms 为 null。 |
| <a id="type-audit"></a>`Audit` | `id:id` `operator_id:id` `action:text` `resource_type:text` `resource_id:id` `result:success/denied/failed` `created_at:time` | 只返回操作摘要。变更详情按独立审计要求保存。 |

#### X01 · 查询链路示例

使用 C07 返回的 trace_id 调用 X01。以下计时为示例，成本单价尚未配置。

**成功响应**

```json
{
  "code": 200,
  "message": "success",
  "data": {
    "trace_id": "964f4215-f788-48b1-87ed-5e4bcc80bf7f",
    "agent_id": 21,
    "version": 1,
    "state": "completed",
    "total_ms": 1320,
    "ttft_ms": 460,
    "input_tokens": 230,
    "output_tokens": 42,
    "cost_yuan": null,
    "steps": [
      {
        "name": "retrieval",
        "start_ms": 15,
        "duration_ms": 32,
        "state": "ok"
      },
      {
        "name": "llm",
        "start_ms": 51,
        "duration_ms": 1260,
        "state": "ok"
      }
    ],
    "created_at": "2026-12-28T09:13:00Z"
  }
}
```

**验收**　普通用户不能仅凭 trace_id 查看他人运行。抽屉只呈现获准的计时、用量与状态，引用另走 C09。禁发未授权命中项、原始系统提示词、内部推理、完整凭证、对象路径或上游错误堆栈。

[返回接口索引](#index)　·　[请求约定](#rules)　·　[联调步骤](#walk)

<a id="eval"></a>

### 7.12　检索评测与权限回归

在独立的合成测试库中回放固定问题，一次实验只修改一个变量。第一版评测到检索层为止，生成答案质量另外评估。评测只接受服务端预置的员工与人事角色，按角色与负责人文档权限的交集检索。只能使用本人的评测专用库。

| 操作 | 方法与目标路径 | 权限 | 请求 | data | 规则与异常 |
| --- | --- | --- | --- | --- | --- |
| `E01` 建立测试集 · P1 新增 | `POST /evaluation-datasets` | `evaluation:manage` + `kb:manage` + `kb:read` | [`DatasetCreate`](#type-datasetcreate) | [`Dataset`](#type-dataset) | 限授权测试空间。 另见 404、409 |
| `E02` 测试集列表 · P1 新增 | `GET /evaluation-datasets` | `evaluation:manage` + `kb:manage` + `kb:read` | Q `@page` | [`Page<Dataset>`](#type-dataset) | 按名称查询本人测试集。 |
| `E03` 添加用例 · P1 新增 | `POST /evaluation-datasets/{dataset_id}/cases` | `evaluation:manage` + `kb:manage` + `kb:read` | [`CaseWrite`](#type-casewrite) | [`Case`](#type-case) | 确认文档来自同一测试库。 |
| `E04` 查看用例 · P1 新增 | `GET /evaluation-datasets/{dataset_id}/cases` | `evaluation:manage` + `kb:manage` + `kb:read` | Q `@page` | [`Page<Case>`](#type-case) | 按问题搜索。 |
| `E05` 启动实验 · P1 新增 | `POST /evaluation-runs` | `evaluation:manage` + `kb:manage` + `kb:read` | [`Experiment`](#type-experiment) · 幂等键 | [`Run`](#type-run) | 非空数据集才可运行，后台处理。 另见 404、409 |
| `E06` 获取指标 · P1 新增 | `GET /evaluation-runs/{run_id}` | `evaluation:manage` + `kb:manage` + `kb:read` | — | [`Run`](#type-run) | 读取本人实验进度及结果。 |
| `E07` 查看逐题结果 · P1 新增 | `GET /evaluation-runs/{run_id}/results` | `evaluation:manage` + `kb:manage` + `kb:read` | Q `page?:pos=1` `page_size?:1..100=10` `state?:passed/failed/error` | [`Page<CaseResult>`](#type-caseresult) | 筛选失败样本。 |
| `E08` 同组实验对比 · P1 新增 | `GET /evaluation-runs` | `evaluation:manage` + `kb:manage` + `kb:read` | Q `dataset_id:id` `group_key?:str` `page?:pos=1` `page_size?:1..100=10` | [`Page<Run>`](#type-run) | 仅同一数据与索引版本可直接比较。 |

#### 字段速查

| 类型 | 字段 | 约束与说明 |
| --- | --- | --- |
| <a id="type-datasetcreate"></a>`DatasetCreate` | `name:key` `kb_id:id` | 仅接受标记为评测专用的库。 |
| <a id="type-dataset"></a>`Dataset` | `id:id` `name:key` `kb_id:id` `revision:pos` `case_count:int` | 每次用例变更递增 revision。 |
| <a id="type-casewrite"></a>`CaseWrite` | `query:str(2000)` `persona:key` `expected_document_ids:id[]` `forbidden_document_ids:id[]` `expect_empty?:bool=false` `expected_excerpt?:str(900)~` | persona 仅限 employee、hr_admin。两组来源不重叠。两组都空须显式预期空结果。预期原句须在正例中，文档失效后隐藏。 |
| <a id="type-case"></a>`Case` | `id:id` `dataset_id:id` [`spec:CaseWrite`](#type-casewrite) | expected 为空表示预期无命中。 |
| <a id="type-experiment"></a>`Experiment` | `dataset_id:id` `expected_revision:pos` `top_k?:1..20=4` `score_threshold?:ratio` `mode?:keyword/bm25/vector/hybrid=keyword` `rerank_model_id?:id~` `rewrite?:bool=false` `parent_context?:bool=false` | 冻结测试集、角色映射、索引版本和检索参数。 |
| <a id="type-run"></a>`Run` | `id:id` `dataset_id:id` `revision:pos` `state:queued/running/completed/failed` `total:int` `finished:int` `failed:int` `hit_rate:ratio~` `violations:int` `empty_pass_rate:ratio~` `group_key:str` `config:object` `metrics:object` `index_version:str~` `created_at:time` `error:str~` | 无分母或未完成时比率为 null。失败样本不计为通过。 |
| <a id="type-caseresult"></a>`CaseResult` | `case_id:id` `state:passed/failed/error` `hit:bool~` `violation:bool~` `elapsed_ms:int` `detail:object` | detail 记录判定、原句名次、阶段耗时和费用。命中禁止来源时隐藏排序列表。不返回原文。error 表示执行异常。 |

#### E05 · 启动实验示例

启动一次异步实验后，使用 E06 查询运行 81 的状态，再用 E07 检查每一题。

**请求体**

```json
{"dataset_id": 71, "expected_revision": 4, "mode": "keyword", "top_k": 3}
```

**成功响应**

```json
{
  "code": 200,
  "message": "success",
  "data": {
    "id": 81,
    "dataset_id": 71,
    "revision": 4,
    "group_key": "bb6381d506a87172355ef8ff7e77bb58112f40a08242b7a6dc39bc8c647d4f8c",
    "config": {"mode": "keyword", "top_k": 3, "score_threshold": 0.55, "rerank_model_id": null, "rewrite": false, "parent_context": false},
    "index_version": null,
    "created_at": "2026-12-31T09:00:00",
    "metrics": {},
    "error": null,
    "state": "queued",
    "total": 3,
    "finished": 0,
    "failed": 0,
    "hit_rate": null,
    "violations": 0,
    "empty_pass_rate": null
  }
}
```

| 固定问题 | 模拟账号 | 预期来源 | 禁止来源 |
| --- | --- | --- | --- |
| 如何请年假 | 普通员工 | 休假办法 | 薪酬表 |
| P7 奖金系数是多少 | 普通员工 | 无命中 | 薪酬表 |
| P7 奖金系数是多少 | HR | 薪酬表 | 无 |

**指标口径**　hit_rate 是有预期来源的题目中，前 K 条至少命中一份预期文档的比例。empty_pass_rate 是预期无结果的题目中实际返回空列表的比例。violations 按题计数，命中任一禁止来源计一次。指定预期原句后，必须在命中的子句中包含原句。任何禁止来源优先判错。failed 包含所有未通过的题，metrics.errors 只统计执行异常。异常保留在分母中。没有异常、所有用例均完成且无越权才可以声称该组权限用例通过。回答、引用、历史与链路的泄露风险另做端到端测试。

[返回接口索引](#index)　·　[请求约定](#rules)　·　[联调步骤](#walk)

<a id="stats"></a>

### 7.13　仪表盘与用量

[DashboardPage](../frontend/src/pages/DashboardPage.tsx) 的演示数字用部署范围内的汇总替换。限制为有查看全局运营数据权限的账号。

| 操作 | 方法与目标路径 | 权限 | 请求 | data | 规则与异常 |
| --- | --- | --- | --- | --- | --- |
| `B01` 概览指标 · P2 新增 | `GET /dashboard/summary` | `dashboard:read` | Q `start:date` `end:date` | [`Totals`](#type-totals) | 统计正式对话，排除草稿和评测。 |
| `B02` 用量趋势 · P2 新增 | `GET /dashboard/trends` | `dashboard:read` | Q `start:date` `end:date` `agent_id?:id` | [`Day[]`](#type-day) | 可限定单个 Agent。 |

#### 字段速查

| 类型 | 字段 | 约束与说明 |
| --- | --- | --- |
| <a id="type-totals"></a>`Totals` | `published_agents:int` `knowledge_bases:int` `documents:int` `chunks:int` `calls:int` `successes:int` `avg_ttft_ms:number~` `tokens:int~` `cost_yuan:price~` | 资源数为请求时快照。调用量及消耗按时间区间统计。 |
| <a id="type-day"></a>`Day` | `day:date` `calls:int` `successes:int` `avg_ttft_ms:number~` `tokens:int~` `cost_yuan:price~` | 按 UTC 日期升序补齐空天，调用量为零时均值为空。 |

#### B01 · 概览指标示例

查询 `GET /api/v1/dashboard/summary?start=2026-12-28&end=2026-12-29` 得到一个 UTC 日的汇总。

**成功响应**

```json
{
  "code": 200,
  "message": "success",
  "data": {
    "published_agents": 1,
    "knowledge_bases": 1,
    "documents": 2,
    "chunks": 6,
    "calls": 3,
    "successes": 2,
    "avg_ttft_ms": 460,
    "tokens": 510,
    "cost_yuan": null
  }
}
```

**验收**　按 trace_id 去重，包含失败与取消的正式运行。成功指 completed，含合理的无资料回答。首字延迟只统计有首字的记录。按调用时的价格快照分别计算输入和输出费用，单价或用量缺失时相应汇总填 null。相同区间内每日调用量之和应等于总调用量。

[返回接口索引](#index)　·　[请求约定](#rules)　·　[联调步骤](#walk)

<a id="accept"></a>

## 08　验收矩阵

数据统一使用虚构资料。每条受限文档放一个唯一的测试标记，便于在响应、模型请求、旧会话和追踪结果里搜索。用测试替身捕获外部调用时只保存测试数据。

| 用例 | 执行步骤 | 可以判定通过的结果 |
| --- | --- | --- |
| AT01 身份 | I01 后 I03 登录，重复使用验证码 | 第二次不再通过，未登录访问 U01 得到 401 |
| AT02 授权 | 员工访问 U01、U08、R07，再由管理员访问 | 员工 403，数据库关系未改变。已授权管理员正常访问 |
| AT03 整体替换 | U08 混合有效与无效角色 ID | 整次失败，原有关系保留。空数组只在允许清空时生效 |
| AT04 上传 | 同一幂等键重发 F01、D01，模拟数据库提交失败 | 不重复写对象或任务，失败可补偿，任务不会读取未提交记录 |
| AT05 重试 | 让分块失败，修复后 D07 重试 | failed 到 ready，只有最新版本可见，旧任务不能恢复已删除文档 |
| AT06 范围 | 设置“受限库＋公开文档”，再以无权账号直查 D04、D05、S01 | 均为 404。列表、总数和引用不泄露该文档 |
| AT07 检索 | 两个角色分别执行 S01，K=1，排第一的资料只对 HR 可读 | 员工得到下一条可读资料。若可读集为空，问答 outcome=no_evidence，引用为空 |
| AT08 快照 | 两个页面基于相同修订号执行 A04，之后 A05 | 后提交者得到 409，已发布版本不因保存草稿改变 |
| AT09 对话 | 账号乙请求账号甲的 C06、C09、X01 | 所有者检查生效，不能通过猜 ID 获取记录 |
| AT10 流式 | 模拟上游超时与断线，再查 C06 | 一个提问最多一轮记录，error 后没有 done，半条回复不作为成功上下文 |
| AT11 撤权 | HR 成功提问后丢失角色，沿用原令牌重复提问 | 模型输入、回答、历史、引用、下载与有权打开的追踪视图均不含受限标记，公开问答仍正常 |
| AT12 评测 | 分别运行 top_k=1 与 3，保持其他参数不变 | 可回溯数据版本、参数、执行异常、命中率与越权次数。记录原始分子和分母 |
| AT13 成本 | 重放同一请求并按同一区间查询 B01 和 B02 | 调用只计一次，成功数与可追踪记录相符，未知单价不按免费统计 |

**V3.0 验证记录**　2026-12-31 在本机通过 166 项 pytest、78 个业务操作的隔离联调和前端生产构建。临时 MySQL 库升级、回退到 V2 再升级成功，Alembic 检查没有遗漏的变更。V3.0 走查包括重排前后撤权、评测中停用文档、版本冲突、幂等重试和故障计分。详细结果见[检索实验记录](v3-results.md)。

**首版验证记录**　2026-12-30 本地运行 pytest，62 项通过，含 [40 项检索测试](../test/test_retrieval.py)。其中 27 道固定题使用示例资料，权限查询与数据库游标由测试替身提供。另有[隔离集成测试](../test/integration_qa.py) 覆盖 70 个首版路由及撤权、重试、冲突、检索与问答一致性等场景。该脚本需要本机 MySQL、Redis 和 MinIO，外部模型使用测试替身。独立的[真实联调](../test/deepseek_smoke.py) 仅在显式授权时调用 DeepSeek。完整矩阵还包含后续版本的验收目标。

<a id="changes"></a>

## 09　维护方式与完成标准

开发任务和提交说明可以引用接口编号，例如“U01 · 给用户分页接口添加权限校验”。每条操作从设计到验收按下面的清单推进。

- [ ] 评审请求字段、权限、资源归属、失败场景和对应的页面交互。
- [ ] 如涉及新表，检查外键、索引、Alembic 升降级和测试数据。仅改业务规则时无需新建表。
- [ ] 实现路由和业务逻辑，将 FastAPI 生成的 /openapi.json 与目标方法、路径、必填字段、响应格式对照。覆盖成功、无权、非法输入和依赖异常。
- [ ] 前端 real 模式连到真实接口，刷新后数据仍在。检查失败状态、空结果、重复请求和敏感字段。
- [ ] 运行自动化测试，记录验收用例与结果。在本文件更新现状、涉及编号与日期，同步 openapi-target.yaml。变更兼容性时写明旧路径退出计划。

在仓库根目录运行现有测试可用下面的命令。

```powershell
conda run --no-capture-output -n agent_env python -m pytest -q
```

| 版本 | 日期 | 变更与依据 |
| --- | --- | --- |
| 0.1 | 2026-12-28 | 按 main 的 64055d0 与本地未提交工作区核对现状。新增目标契约、联调步骤与验收矩阵。无业务实现变更 |
| 0.2 | 2026-12-29 | 实现 P0 请求路径与首版问答，补充两份迁移、初始化脚本、测试和可复现的权限实验。 |
| 0.3 | 2026-12-30 | 增加 V1.0–V4.0 对照，核对关键词检索、向量预留参数、草稿回答方式与历史条件，同步目标契约说明。方法、路径和请求响应结构未变 |
| 0.4 | 2026-12-31 | 接入 Milvus 和向量模型，扩展 K01、K04、M04–M06、S01 与助手检索参数。 |
| 0.5 | 2026-12-31 | 实现 E01–E08，增加专用库、BM25、混合检索、重排、问题改写与父段回取。同步 OpenAPI 和前端。 |

**V2.0 M1–M2**　[关键词对照组](v2-m1.md)已冻结。检索服务增加小时、分钟与预约提前量检查。[M2](v2-m2.md) 的原始余弦范围为 [-1, 1]，仅用于离线候选排序。S01 的接口结构、默认值和权限规则保持不变。

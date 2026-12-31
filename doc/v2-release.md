# Crygni Agent V2.0 本地发布与验收

2026-12-31 · [逐题结果](v2-results.md) · [版本路线](iteration-roadmap.md#v2) · [接口字段](backend-api.md#rag)

V2.0 复用 70 个业务路由和 `/api/v1` 前缀。关键词仍是默认值。首次启用向量检索请用虚构资料。**绑定模型后，上传、重新启用文档和重建会把全库已启用的就绪片段发给该向量模型。** 每次向量查询还会发送问题，包括使用原文摘录回答的助手。线上服务可能按量计费。

## 在 Windows 上启动

已安装依赖并完成迁移的本机，可以从下方第二步开始。已有 V1 服务的开发机可使用 8002 和 5174，避免端口冲突。两个后端默认共享 MySQL，请始终用 V2 写入绑定模型的知识库。V1 写入不会维护向量索引。常规升级时请先退出旧版后端。

### 1　首次准备

从项目根目录执行。新机器按[首版配置](first-release.md#本机重启与验证)准备 Python、Node、Docker Desktop 和 `.env`。保留现有配置。升级前备份 MySQL 和对象存储。

```powershell
conda activate agent_env
python -m pip install -r requirements.txt
docker compose --env-file .env -f docker/docker-compose.yaml --profile vector up -d
python -m alembic upgrade head
python -m alembic check
# 仅在新环境初始化管理员
python -m src.scripts.bootstrap
npm.cmd --prefix frontend ci
```

迁移 `4be0dc1a920e` 增加向量元数据和回收表，已有库默认关闭向量功能。Milvus Standalone v2.6.9 使用内置 etcd 和本地存储，数据在命名卷 `vector_data`，REST 端口仅映射到 127.0.0.1:19530。已有基础服务时可单独运行 `docker compose --env-file .env -f docker/docker-compose.yaml --profile vector up -d --no-deps milvus`。未启用向量功能时无需启动 Milvus。

### 2　本机中文模型

本机验收使用 Python 3.13 和 PowerShell。激活项目环境后，在项目根目录运行。若本机已有 `.local/bge-env` 和两份模型文件，可跳过 Setup。若 18765 上已有该服务，可跳过 Model。

```powershell
powershell -NoProfile -File scripts/local-vector.ps1 -Action Setup
powershell -NoProfile -File scripts/local-vector.ps1 -Action Model
```

[脚本](../scripts/local-vector.ps1)在独立虚拟环境中安装可选依赖，从 [ModelScope 上的 BGE 中文模型](https://modelscope.cn/models/Xenova/bge-small-zh-v1.5) 下载 ONNX 和分词器并校验 SHA-256。模型文件留在 `.local`，源码包不含权重。模型仅监听本机 18765。适配器每条最多 512 token，超长输入会拒绝，演示时使用默认分块或减小块长。

另开一个终端，进入项目根目录并启用后端环境。脚本用临时变量选择本机 BGE 512 维和 FLAT 索引，保留原 `.env`。

```powershell
conda activate agent_env
powershell -NoProfile -File scripts/local-vector.ps1 -Action Backend -Port 8002
```

前端另开一个终端。

```powershell
$env:CRYGNI_API_PORT = '8002'
npm.cmd --prefix frontend run dev -- --host 127.0.0.1 --port 5174 --strictPort
```

打开[登录页](http://127.0.0.1:5174/login)，选择直连 FastAPI。[运行时契约](http://127.0.0.1:8002/openapi.json)应显示 2.0.0。单实例部署也可沿用默认 8000 和 5173，省略 `-Port` 和 `CRYGNI_API_PORT`。

### 3　用一个问题贯通前后端

1. 打开“大模型网关”，对向量模型执行“测试连接”。M06 只发送固定样本。
2. 在“知识库 RAG”中新建库并选择向量模型，上传[虚构手册](examples/员工手册.md)。已有知识库用“绑定并构建”。检查“关键词就绪”和“向量就绪”。
3. 在“检索测试”里分别用关键词和向量问“休息几天还能领工资？”，将片段数设为 1。检查命中是否包含“员工每年可申请带薪年假 8 天”。页面展示相似度和耗时。
4. 在“智能体编排台”选择原文摘录和向量检索，勾选同一模型版本的就绪库，保存草稿、发布，进入对话并核对引用。已发布的助手固定向量模型版本。普通同模型重建可直接切换，换模型后需重新发布。
5. 停用或删除文档后再次提问。检索先按授权文档过滤，随后用新事务复核用户、角色、库、文档、索引版本和分块归属。停用和删除立即停止引用，物理向量由持久化清理队列异步删除。

### 4　切换到线上模型

可在后端 `.env` 单独设置下列变量，再直接用 `python -m uvicorn src.main:app --host 127.0.0.1 --port 8002` 启动。上面的 Backend 脚本固定选择本机模型。向量配置和 DeepSeek 对话配置相互独立。此版本未使用百炼真实凭据做计费调用。根据[阿里云百炼同步向量接口](https://help.aliyun.com/zh/model-studio/text-embedding-synchronous-api)填写实际地域及业务空间地址，北京地域示意如下。

```dotenv
EMBEDDING_BASE_URL=https://{WorkspaceId}.cn-beijing.maas.aliyuncs.com/compatible-mode/v1
EMBEDDING_MODEL=qwen3.7-text-embedding
EMBEDDING_DIMENSION=1024
EMBEDDING_REVISION=1
EMBEDDING_API_KEY=
MILVUS_URL=http://127.0.0.1:19530
MILVUS_INDEX=FLAT
```

密钥仅在服务端填写。基础地址不带 `/embeddings`。也可使用原有供应商登记功能，先在后端配置地址白名单和 `MODEL_MASTER_KEY`，再在页面选择“向量模型”并填写维度。所用 OpenAI 兼容接口须支持 `dimensions`、`encoding_format=float`、批量输入和带 `index` 的返回。当前每批最多 10 条，校验顺序、条数、维度、有限值及零向量。

环境模型更换地址、名称、维度或版本后，需重新构建索引并发布助手。供应商原地升级时递增 `EMBEDDING_REVISION`，数据库登记的模型则新增一个模型条目。换模型后重新校准阈值。**上线前请用虚构文本测试连接并确认资料允许外发。**

## M3–M8 的实现和边界

| 阶段 | 关键实现 | 验证方式 |
| --- | --- | --- |
| M3 | [向量适配器](../src/modules/model_provider/embedding.py)与 [NumPy 精确检索](../test/embedding_probe.py) | 四条虚构资料、四道正例和四道无关问题。正例首位均正确，最低 0.6386，无关问题最高 0.4517。取中点附近的 0.54 |
| M4 | [Milvus REST](../src/infra/milvus.py)按库和版本创建独立集合。仅存向量、主键、文档号、分块号与句序 | [索引对照脚本](../test/milvus_benchmark.py)等密封段完成索引，释放并重新加载后测量 |
| M5 | [异步构建](../src/workers/vector_tasks.py)由 MySQL 记录进度。构建前及每批检查负责人权限，写入后核对总数，锁定库记录并切换。过期任务无法覆盖当前版本 | 模拟 Milvus 写入中断，旧索引仍可检索。D07 幂等重试后成功切换。上传、停用、启用、删除都经过验证 |
| M6 | [向量检索](../src/modules/retrieval/semantic.py)和关键词共用摘录边界、编号及条件检查。命中回查 MySQL 原句，按分块和同文档重复原句去重 | S01 和多库 C07/C08、角色切换、查询途中停用、模型版本变化、故障返回值 |
| M7 | [知识库](../frontend/src/pages/live/Knowledge.tsx)、[模型](../frontend/src/pages/live/Models.tsx)、[编排](../frontend/src/pages/live/Studio.tsx)与对话页面 | Edge 隔离账号走通模型连接、建库、上传、检索、发布和问答。前端生产构建通过 |
| M8 | [集成验收](../test/vector_qa.py)、[报告生成](../test/compare_retrieval.py) | 141 个单元测试通过，70 个业务路由有成功请求。两种模式各 60 题、两档 K，合计 240 次 S01 对照 |

S01 默认 `keyword`、K=4、阈值 0.55。向量模式显式设置 `mode=vector`，默认阈值 0.54。余弦分数排除负值，最大为 1。只在同模型同模式内比较。候选不足时扩展搜索，单库每次最多检查 16384 条候选。混合检索与重排留在 V3.0。

### 检索结果

两种模式共用块长 500、重叠 50、相同文档和角色。向量每个分块可有多个原句候选。命中按原句是否包含指定依据判定，空结果要求所有返回均为空。P95 为 S01 服务端检索耗时，含模型和 Milvus 调用。以下为一次本机记录，延迟会波动。

| 模式 | K | 有依据题 | 同义改写，含 3 道已知例题 | 正确空结果 | 越权 / 异常 | P95 |
| --- | --- | --- | --- | --- | --- | --- |
| 关键词 | 1 / 3 | 31/45 | 1/15 | 15/15 | 0 / 0 | 6 / 7 ms |
| 本机 BGE + FLAT | 1 / 3 | 42/45 | 12/15 | 12/15 | 0 / 0 | 60 / 55 ms |

**改进与退化**　独立改写由 1/12 提至 9/12。固定 27 题和权限 5 题全部通过。独立题 #32、#33、#36 仍漏检。#46 用地点回答押金，#53 用画材回答费用，#54 用招生限制回答补课，三题均为误命中。工坊题保留原始结果，未用来调整规则。语义接近不足以证明原文含答案，因此保留关键词默认值。见[全部逐题结果](v2-results.md)。

### 索引对照

固定随机种子 205，4096 条 64 维向量，四份文档只允许读取前三份。用 32 次查询的前十名与 NumPy 对照。两次运行的 FLAT 名次均与精确排序一致。以下数据用于验证近似检索行为，无法代表大规模生产负载。

| 索引 | 参数 | Recall@10 |
| --- | --- | --- |
| FLAT | COSINE | 100% |
| IVF_FLAT | nlist=16，nprobe=8 | 77.81% |
| HNSW | M=16，efConstruction=128，ef=128 | 99.38% 至 99.69% |

### 复现和故障处理

先启动本地依赖和模型。在项目根目录的后端环境执行以下命令。集成测试仅接受本机模型和 Milvus，使用随机 MySQL 测试库、MinIO 测试桶和临时集合，结束时清理。日志中的一次模拟写入失败用于验证重建恢复。

```powershell
python -m pytest -q
npm.cmd --prefix frontend run build
powershell -NoProfile -File scripts/local-vector.ps1 -Action Verify
```

报告输出到 `.local/m1.json`、`.local/vector.json`、`.local/comparison.md`。输入摘要、模型、版本、索引和逐题耗时在 JSON 中。只运行关键词检查可执行 `python -m test.integration_qa`。

- **查看进度**　K03 和 D06 的 `vector_status` 属于整个库，依次可见 `off`、`idle`、`queued`、`processing`、`ready` 或 `failed`。普通文档状态独立。构建中断超过 15 分钟会标记失败，恢复服务后手动重试。
- **重建与回退**　K04 发送 `{"rebuild":true}`。更换模型时同时传 `embedding_model_id`。失败保留旧版本，前提是旧模型仍可访问。成功后旧集合排队清理。要切回已清理的版本，需重新绑定原模型并重建。传 `{"embedding_model_id":null}` 关闭向量索引。
- **排查错误**　409 先检查绑定、版本和索引状态。502 或 504 检查模型调用和输入长度。503 检查 Milvus。向量失败会明确报错，可主动改用关键词。MySQL 保存原文和权限，向量卷意外丢失后可从原文重建。
- **适用范围**　当前版本采用单机后台任务和整库重建，适合小型教学项目。全量重建、外部模型计费、近似召回波动和撤权后的异步物理清理都应纳入部署评估。

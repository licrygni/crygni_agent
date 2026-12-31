# crygni_agent
一站式管理agent、大模型、提示词、知识库的平台

## V3.0 · 混合检索与评测

[启动与使用指南](doc/v3-release.md) · [7 种配置、60 道题的对照结果](doc/v3-results.md) · [评测接口 E01–E08](doc/backend-api.md#eval)

知识库和助手支持关键词、BM25、Milvus 向量和混合检索，可分别开启问题改写、重排和父段回取。默认沿用关键词。用管理员账号进入「检索评测」，可在专用库按员工和人事两种身份回放同一题集，逐题查看哪些配置改善或退化。

本地固定题集上，混合检索配合规则改写命中 43/45 道原句，15 道无依据或无权限题均返回空结果。建议先按下方配置完成迁移，再按 [V3.0 指南](doc/v3-release.md) 启动本地模型和应用。

## V2.0 · Milvus 向量检索

[本地启动、百炼配置与验收](doc/v2-release.md) · [60 道题逐题对照](doc/v2-results.md)

默认保留关键词。启用向量检索后，可在知识库选择模型、查看进度、重建索引，在编排台保存并发布向量助手。本机 BGE 实测同义改写从 1/15 提升到 12/15，无依据题出现 3 次误命中。已有 V1.0 后端进程需在迁移后重启，也可以按指南使用独立端口。

## 配置与 DeepSeek

第一次在新机器上运行时，先从 [.env.example](.env.example) 创建本机 `.env` 并填写独立凭据。已存在的配置请保留。使用 `docker compose --env-file .env -f docker/docker-compose.yaml up -d` 启动本机依赖，运行 `python -m alembic upgrade head` 更新表结构。详见[启动与环境配置](doc/first-release.md#本机重启与验证)。

[选择 DeepSeek 问答](doc/first-release.md#使用-deepseek-问答) 需要服务端配置，只有发布了外部模型的助手才会在证据命中时调用服务。普通测试使用模拟传输。仅在希望发送两条真实计费测试请求时执行 `python -m test.deepseek_smoke --live`。

## 首版问答

[启动、示例文件与讲解](doc/first-release.md) · [本机登录](http://127.0.0.1:5173/login) · [实际接口](http://127.0.0.1:8000/docs)

真实登录后，创建知识库，上传 [员工手册](doc/examples/员工手册.md)，在编排台勾选知识库、保存并发布助手。问“年假多少天”，核对原文与引用。默认使用本机关键词检索，可选接入 OpenAI 兼容的对话服务。

V3.0 的 78 个业务接口隔离联调使用 `python -m test.integration_qa`。测试会在本机 MySQL 和 MinIO 创建并清理随机命名的测试库与存储桶。详情见 [验证方式](doc/first-release.md#怎么验证)。

## 开发文档

- [V2.0 第二阶段 · 余弦相似度与 Top-K](doc/v2-m2.md)　用 `python -X utf8 -m exercises.lesson_02_vector` 计算相似度，再用 `python -X utf8 -m exercises.lesson_03_topk` 验证员工与 HR 的检索结果。两节练习都使用手工向量。
- [V2.0 第一阶段 · 检索基线与代码练习](doc/v2-m1.md)　运行 `python -X utf8 -m test.retrieval_baseline` 查看 60 个用例的对照结果。该阶段只需要关键词检索。
- [版本迭代计划 V1.0–V4.0](doc/iteration-roadmap.md) · [V3.0 开发顺序](doc/iteration-roadmap.md#v3) · [各版本涉及的接口](doc/backend-api.md#iterations)
- [后端详细设计与 API 接口规范](doc/backend-api.md) · [当前路径对照](doc/backend-api.md#live) · [接口索引](doc/backend-api.md#index) · [第一张任务单 U01](doc/backend-api.md#first-task)
- [OpenAPI 3.1 目标契约](doc/openapi-target.yaml) 用于设计和模拟。运行中的 FastAPI 服务通过 `/openapi.json` 提供实际接口定义。
- [学习路线与第一课](doc/learning-roadmap.md)

## 登录配置

登录接口使用项目根目录 `.env` 中的 `JWT_SECRET_KEY` 签发令牌。可用以下命令生成密钥。

```sh
python -c "import secrets; print(secrets.token_hex(32))"
```

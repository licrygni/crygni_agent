# crygni_agent
一站式管理agent、大模型、提示词、知识库的平台

## 配置与 DeepSeek

第一次在新机器上运行时，先从 [.env.example](.env.example) 创建本机 `.env` 并填写独立凭据。已存在的配置请保留。使用 `docker compose --env-file .env -f docker/docker-compose.yaml up -d` 启动本机依赖，运行 `python -m alembic upgrade head` 更新表结构。详见[启动与环境配置](doc/first-release.md#本机重启与验证)。

[选择 DeepSeek 问答](doc/first-release.md#使用-deepseek-问答) 需要服务端配置，只有发布了外部模型的助手才会在证据命中时调用服务。普通测试使用模拟传输。仅在希望发送两条真实计费测试请求时执行 `python -m test.deepseek_smoke --live`。

## 首版问答

[启动、示例文件与讲解](doc/first-release.md) · [本机登录](http://127.0.0.1:5173/login) · [实际接口](http://127.0.0.1:8000/docs)

真实登录后，创建知识库，上传 [员工手册](doc/examples/员工手册.md)，在编排台勾选知识库、保存并发布助手。问“年假多少天”，核对原文与引用。默认使用本机关键词检索，可选接入 OpenAI 兼容的对话服务。

首版 70 个接口的隔离联调使用 `python -m test.integration_qa`。测试会在本机 MySQL 和 MinIO 创建并清理随机命名的测试库与存储桶。详情见 [验证方式](doc/first-release.md#怎么验证)。

## 开发文档

- [版本迭代计划 V1.0–V4.0](doc/iteration-roadmap.md) · [当前练习与验收条件](doc/iteration-roadmap.md#next) · [各版本涉及的接口](doc/backend-api.md#iterations)
- [后端详细设计与 API 接口规范](doc/backend-api.md) · [当前路径对照](doc/backend-api.md#live) · [接口索引](doc/backend-api.md#index) · [第一张任务单 U01](doc/backend-api.md#first-task)
- [OpenAPI 3.1 目标契约](doc/openapi-target.yaml) 用于设计和模拟。运行中的 FastAPI 服务通过 `/openapi.json` 提供实际接口定义。
- [学习路线与第一课](doc/learning-roadmap.md)

## 登录配置

登录接口使用项目根目录 `.env` 中的 `JWT_SECRET_KEY` 签发令牌。可用以下命令生成密钥。

```sh
python -c "import secrets; print(secrets.token_hex(32))"
```

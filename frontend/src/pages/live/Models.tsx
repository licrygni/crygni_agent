import { useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { api, useRows, useAction, type Model } from "@/api/live";
import { Badge, Button, Card, Input } from "@/components/ui/primitives";
import { toast } from "@/components/ui/Toast";
import { useAuthStore } from "@/store/authStore";
import { Page, Notice, selectClass } from "./Common";

interface Provider {
  id: number;
  name: string;
  base_url: string;
  enabled: boolean;
}

function ModelRow({ model, manage }: { model: Model; manage: boolean }) {
  const test = useAction(
    () => api<{ latency_ms: number }>("/models/" + model.id + "/test", "POST"),
    (data) => toast.success("连接成功", data.latency_ms + " ms"),
  );
  return (
    <Card className="p-5 flex flex-wrap items-center justify-between gap-4">
      <div className="space-y-2">
        <Badge variant={model.enabled ? "emerald" : "default"}>
          {!model.enabled
            ? "不可用"
            : model.kind === "extractive"
              ? "原文"
              : model.kind === "embedding"
                ? "向量模型"
                : model.kind === "rerank"
                  ? "重排模型"
                  : "对话模型"}
        </Badge>
        <div className="font-semibold">{model.name}</div>
        <p className="text-sm text-slate-500">
          {model.kind === "llm"
            ? "选择后将发送问题、可读片段和设置范围内的历史消息。"
            : model.kind === "embedding"
              ? `${model.dimension} 维 · 索引时接收文档片段，检索时接收问题。`
              : model.kind === "rerank"
                ? "接收问题与已授权候选片段，按相关性重排。"
                : "只展示授权原文，向量检索仍会调用向量模型。"}
        </p>
      </div>
      {manage && model.kind !== "extractive" && model.enabled && (
        <Button
          variant="secondary"
          loading={test.isPending}
          onClick={() => {
            if (window.confirm("发送一条测试消息到配置的模型？可能产生费用。")) test.mutate();
          }}
        >
          测试连接
        </Button>
      )}
    </Card>
  );
}

function ProviderSettings() {
  const [kind, setKind] = useState("llm");
  const providers = useRows<Provider>("/model-providers");
  const [selected, setSelected] = useState(0);
  const current = providers.data?.find((p) => p.id === selected);
  const toggle = useAction(() =>
    api("/model-providers/" + selected, "PATCH", { enabled: !current?.enabled }),
  );
  const [saving, setSaving] = useState(false);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    setSaving(true);
    try {
      if (!current) {
        const row = await api<Provider>("/model-providers", "POST", {
          ...values,
          vendor: "openai-compatible",
        });
        await providers.refetch();
        setSelected(row.id);
        toast.success("供应商已登记", "可以继续添加对话或向量模型");
      } else if ("api_key" in values) {
        await api("/model-providers/" + selected, "PATCH", values);
        toast.success("凭证已更新");
      } else {
        await api("/models", "POST", { ...values, kind, provider_id: current.id });
        toast.success("模型已添加");
      }
      form.reset();
      await refreshModels();
    } catch (error) {
      toast.error("操作未完成", (error as Error).message);
    } finally {
      setSaving(false);
    }
  }
  const client = useQueryClient();
  const refreshModels = () => client.invalidateQueries({ queryKey: ["live", "/models"] });
  return (
    <Card className="p-5 space-y-4 text-sm">
      <div className="font-semibold">OpenAI 兼容服务</div>
      <p className="leading-6 text-slate-500">
        只使用原文检索时可跳过。登记前，请在后端配置允许的地址 LLM_ALLOWED_BASE_URLS 和加密密钥
        MODEL_MASTER_KEY。也可直接在 .env 中配置单个模型。
      </p>
      <Notice error={providers.error} />
      <select
        aria-label="供应商"
        className={selectClass}
        value={selected}
        onChange={(e) => setSelected(Number(e.target.value))}
      >
        <option value="0">登记新供应商</option>
        {providers.data?.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name} · {p.enabled ? "启用" : "停用"}
          </option>
        ))}
      </select>
      {current ? (
        <div className="space-y-4" key={current.id}>
          <div className="flex items-center gap-3 flex-wrap">
            <span className="break-all text-slate-500">{current.base_url}</span>
            <Button
              variant="secondary"
              loading={toggle.isPending}
              onClick={() => {
                if (
                  !current.enabled ||
                  window.confirm("停用后，使用此供应商的助手将暂时无法回答。确认停用？")
                )
                  toggle.mutate();
              }}
            >
              {current.enabled ? "停用" : "启用"}
            </Button>
          </div>
          <form className="flex gap-3" onSubmit={save} autoComplete="off">
            <Input
              required
              type="password"
              name="api_key"
              autoComplete="new-password"
              aria-label="新凭证"
              placeholder="输入新的 API Key"
            />
            <Button type="submit" loading={saving} variant="secondary">
              更新凭证
            </Button>
          </form>
          {current.enabled && (
            <form className="grid gap-3 md:grid-cols-[1fr_1fr_auto]" onSubmit={save}>
              <select
                aria-label="模型类型"
                className={selectClass}
                value={kind}
                onChange={(e) => setKind(e.target.value)}
              >
                <option value="llm">对话模型</option>
                <option value="embedding">向量模型</option>
                <option value="rerank">重排模型 · /rerank</option>
              </select>
              {kind === "embedding" && (
                <Input
                  name="dimension"
                  aria-label="向量维度"
                  type="number"
                  min={2}
                  max={32768}
                  placeholder="向量维度，如 1024"
                  required
                />
              )}
              <Input required name="name" aria-label="显示名称" placeholder="模型显示名称" />
              <Input required name="remote_name" aria-label="模型标识" placeholder="供应商提供的模型标识" />
              <Button type="submit" loading={saving}>
                添加模型
              </Button>
            </form>
          )}
        </div>
      ) : (
        <form onSubmit={save} autoComplete="off" className="grid gap-3 md:grid-cols-2">
          <Input name="name" required aria-label="供应商名称" placeholder="供应商名称" />
          <Input
            name="base_url"
            required
            type="url"
            aria-label="接口地址"
            placeholder="https://服务地址/v1"
          />
          <Input
            name="api_key"
            required
            type="password"
            autoComplete="new-password"
            aria-label="服务凭证"
            placeholder="API Key"
          />
          <Button type="submit" loading={saving}>
            登记供应商
          </Button>
        </form>
      )}
    </Card>
  );
}

export function LiveModels() {
  const models = useRows<Model>("/models");
  const manage = useAuthStore((s) => !!s.user?.permissions?.includes("model:manage"));
  return (
    <Page title="模型管理" subtitle="知识库使用向量模型，助手可单独选择回答方式。">
      <Notice error={models.error} />
      {models.data
        ?.filter((m) => ["llm", "extractive", "embedding", "rerank"].includes(m.kind))
        .map((m) => (
          <ModelRow key={m.id} model={m} manage={manage} />
        ))}
      {manage && <ProviderSettings />}
    </Page>
  );
}

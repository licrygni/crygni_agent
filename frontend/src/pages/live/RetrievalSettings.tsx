import { type Advanced, type Model, type RetrievalMode } from "@/api/live";
import { selectClass } from "./Common";

export const labels: Record<RetrievalMode, string> = {
  keyword: "关键词",
  bm25: "BM25",
  vector: "向量",
  hybrid: "混合检索",
};
export const defaults: Record<RetrievalMode, number> = {
  keyword: 0.55,
  bm25: 0.2,
  vector: 0.54,
  hybrid: 0.4,
};
export const needsVector = (mode: RetrievalMode) => mode === "vector" || mode === "hybrid";

export function ModePicker({
  value,
  change,
  ready = true,
}: {
  value: RetrievalMode;
  change: (mode: RetrievalMode) => void;
  ready?: boolean;
}) {
  return (
    <select
      aria-label="检索方式"
      value={value}
      className={selectClass}
      onChange={(e) => change(e.target.value as RetrievalMode)}
    >
      <option value="keyword">关键词</option>
      <option value="bm25">BM25 · 词频与区分度</option>
      <option value="vector" disabled={!ready}>
        向量 · 语义相似度{!ready && "（索引未就绪）"}
      </option>
      <option value="hybrid" disabled={!ready}>
        混合 · BM25 + 向量{!ready && "（索引未就绪）"}
      </option>
    </select>
  );
}

export function AdvancedOptions({
  value,
  change,
  models,
}: {
  value: Advanced;
  change: (partial: Advanced) => void;
  models?: Model[];
}) {
  const selected = value.rerank_model_id;
  return (
    <div className="space-y-2 text-sm">
      <div className="flex flex-wrap gap-x-5 gap-y-2 items-center">
        <select
          aria-label="重排模型"
          className={selectClass + " max-w-xs"}
          value={selected ?? 0}
          onChange={(e) => change({ rerank_model_id: +e.target.value || null })}
        >
          <option value={0}>不使用重排</option>
          {selected && !models?.some((m) => m.id === selected) ? (
            <option value={selected} disabled>
              重排模型不可用
            </option>
          ) : null}
          {models
            ?.filter((m) => m.kind === "rerank")
            .map((m) => (
              <option key={m.id} value={m.id} disabled={!m.enabled}>
                {m.name}
              </option>
            ))}
        </select>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={!!value.rewrite}
            onChange={(e) => change({ rewrite: e.target.checked })}
          />
          本地问题改写
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={!!value.parent_context}
            onChange={(e) => change({ parent_context: e.target.checked })}
          />
          回取父段
        </label>
      </div>
      {!!selected && (
        <p className="text-xs text-amber-700 dark:text-amber-300">
          重排会把问题和已授权的候选原句发送至所选模型，在线服务可能计费。
        </p>
      )}
    </div>
  );
}

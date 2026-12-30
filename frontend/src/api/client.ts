import axios, { AxiosError } from "axios";
import { useAuthStore } from "@/store/authStore";

export interface ApiResponse<T> {
  code: number;
  message: string;
  data: T;
}

export interface PageResult<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

export class ApiBizError extends Error {
  code: number;

  constructor(code: number, message: string) {
    super(message);
    this.code = code;
    this.name = "ApiBizError";
  }
}

export const httpClient = axios.create({
  baseURL: "",
  timeout: 15000,
  headers: {
    "Content-Type": "application/json",
  },
});

httpClient.interceptors.request.use((config) => {
  const token = useAuthStore.getState().token;
  if (token && !config.headers.Authorization && useAuthStore.getState().mode === "real") {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

/**
 * 适配后端 src/core/exceptions.py：
 * 兼容旧服务的 HTTP 200 业务错误，新服务用 4xx/5xx。
 */
httpClient.interceptors.response.use(
  (response) => {
    const payload = response.data as ApiResponse<unknown>;
    if (payload && typeof payload === "object" && "code" in payload) {
      if (payload.code === 200) {
        return response;
      }
      if (payload.code === 401) {
        const { mode, logout } = useAuthStore.getState();
        if (mode === "real") {
          logout();
        }
      }
      return Promise.reject(new ApiBizError(payload.code, payload.message || "请求失败"));
    }
    return response;
  },
  (error: AxiosError<{ message?: string; detail?: string }>) => {
    if (error.response?.status === 401) {
      const { mode, logout } = useAuthStore.getState();
      if (mode === "real") {
        logout();
      }
    }
    const msg =
      error.response?.data?.message ||
      error.response?.data?.detail ||
      (error.code === "ERR_NETWORK" ? "无法连接到后端服务（请检查 FastAPI 是否已启动在 8000 端口）" : error.message);
    return Promise.reject(new ApiBizError(error.response?.status ?? 500, msg));
  }
);

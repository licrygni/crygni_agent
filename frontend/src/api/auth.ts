import { httpClient, type ApiResponse } from "./client";
import { API_ENDPOINTS } from "./endpoints";

export interface CaptchaData {
  key: string;
  image: string; // data:image/png;base64,...
}

export interface LoginPayload {
  username: string;
  password: string;
  captcha_key: string;
  captcha_code: string;
}

export interface TokenData {
  access_token: string;
  token_type: string;
}

export interface BackendUserRead {
  id: number;
  username: string;
  email: string;
  is_active: boolean;
  role_codes: string[];
  permission_codes: string[];
}

export async function fetchCaptcha(): Promise<CaptchaData> {
  const res = await httpClient.get<ApiResponse<CaptchaData>>(API_ENDPOINTS.captcha.get);
  return res.data.data;
}

export async function loginWithPassword(payload: LoginPayload): Promise<TokenData> {
  const res = await httpClient.post<ApiResponse<TokenData>>(API_ENDPOINTS.auth.login, payload);
  return res.data.data;
}

export async function fetchCurrentUser(token?: string): Promise<BackendUserRead> {
  const res = await httpClient.get<ApiResponse<BackendUserRead>>(API_ENDPOINTS.users.me, {
    headers: token ? {Authorization: "Bearer " + token} : {},
  });
  return res.data.data;
}

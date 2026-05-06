import axios, { AxiosError } from 'axios';

export interface FetchedModel {
  id: string;
  name: string;
}

interface ModelsResponse {
  data?: Array<{ id: string }>;
}

export async function fetchOpenAIModels(baseURL: string, apiKey: string): Promise<FetchedModel[]> {
  if (!baseURL) throw new Error('Base URL 未配置');
  if (!apiKey) throw new Error('API Key 未配置');
  const url = `${baseURL.replace(/\/$/, '')}/models`;
  try {
    const res = await axios.get<ModelsResponse>(url, {
      headers: { Authorization: `Bearer ${apiKey}` },
      timeout: 15000,
    });
    const data = res.data?.data ?? [];
    return data
      .filter((m) => typeof m.id === 'string')
      .map((m) => ({ id: m.id, name: m.id }))
      .sort((a, b) => a.id.localeCompare(b.id));
  } catch (e) {
    if (e instanceof AxiosError) {
      const status = e.response?.status;
      if (status === 401 || status === 403) throw new Error('API Key 无效或无权限');
      if (status === 404) throw new Error('该 endpoint 不支持 /models 列表');
      throw new Error(`拉取失败：${e.message}`);
    }
    throw e;
  }
}

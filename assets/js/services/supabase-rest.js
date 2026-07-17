import { SUPABASE_CONFIG } from "../config/supabase-config.js";

/** 判断公共连接信息是否已经填写。 */
export function isSupabaseConfigured() {
  const key =
    SUPABASE_CONFIG.publishableKey ||
    SUPABASE_CONFIG.anonKey ||
    "";
  return (
    /^https:\/\//.test(SUPABASE_CONFIG.url || "") &&
    !SUPABASE_CONFIG.url.includes("YOUR_PROJECT_REF") &&
    key.length > 20 &&
    !key.includes("YOUR_")
  );
}

function getPublicKey() {
  return (
    SUPABASE_CONFIG.publishableKey ||
    SUPABASE_CONFIG.anonKey ||
    ""
  );
}

/**
 * 调用 Supabase 自动生成的 PostgREST 只读接口。
 * 新 publishable key 只放在 apikey 头中，不伪装成用户 JWT。
 */
export async function selectRows(
  table,
  {
    select = "*",
    filters = [],
    order = null,
    signal = null,
  } = {},
) {
  if (!isSupabaseConfigured()) {
    throw new Error(
      "Supabase 尚未配置：请填写 assets/js/config/supabase-config.js",
    );
  }

  const baseUrl = SUPABASE_CONFIG.url.replace(/\/+$/, "");
  const url = new URL(`${baseUrl}/rest/v1/${table}`);
  url.searchParams.set("select", select);

  filters.forEach(({ column, operator, value }) => {
    url.searchParams.append(column, `${operator}.${value}`);
  });
  if (order) url.searchParams.set("order", order);

  const response = await fetch(url, {
    method: "GET",
    signal,
    headers: {
      Accept: "application/json",
      apikey: getPublicKey(),
      "Accept-Profile": "public",
    },
  });
  const responseText = await response.text();

  if (!response.ok) {
    let detail = responseText;
    try {
      const body = JSON.parse(responseText);
      detail = body.message || body.details || responseText;
    } catch {
      // 非 JSON 错误响应直接保留原文。
    }
    throw new Error(`Supabase ${response.status}：${detail}`);
  }

  return responseText ? JSON.parse(responseText) : [];
}

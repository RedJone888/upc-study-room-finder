/**
 * Supabase 公共连接配置示例。
 * Project URL 和 anon key 可以出现在浏览器中，但仍必须配合数据库 RLS。
 * service_role key 绝对不能写入前端文件或提交到代码仓库。
 */
export const SUPABASE_CONFIG = {
  url: "https://YOUR_PROJECT_REF.supabase.co",
  publishableKey: "YOUR_PUBLISHABLE_OR_ANON_KEY",
  assetBucket: "campus-assets",
};

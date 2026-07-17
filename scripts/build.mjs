import { access, cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { constants } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const outputDirectory = path.join(projectRoot, "dist");
const sourceConfigPath = path.join(
  projectRoot,
  "assets/js/config/supabase-config.js",
);
const assetsDirectory = path.join(projectRoot, "assets");
const outputConfigPath = path.join(
  outputDirectory,
  "assets/js/config/supabase-config.js",
);

const entryFiles = [
  "index.html",
  "home.html",
  "building.html",
  "floor.html",
  "classroom.html",
];

async function fileExists(filePath) {
  try {
    await access(filePath, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

function validateDeploymentConfig(url, publishableKey) {
  let parsedUrl;
  try {
    parsedUrl = new URL(url);
  } catch {
    throw new Error("SUPABASE_URL 不是合法网址");
  }

  if (parsedUrl.protocol !== "https:") {
    throw new Error("SUPABASE_URL 必须使用 HTTPS");
  }
  if (!publishableKey) {
    throw new Error("SUPABASE_PUBLISHABLE_KEY 不能为空");
  }
  if (
    publishableKey.startsWith("sb_secret_") ||
    publishableKey.includes("service_role")
  ) {
    throw new Error("禁止把 Supabase secret/service_role key 写入前端");
  }
}

async function generateSupabaseConfig() {
  const url = process.env.SUPABASE_URL?.trim();
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY?.trim();

  if (url || publishableKey) {
    if (!url || !publishableKey) {
      throw new Error(
        "SUPABASE_URL 和 SUPABASE_PUBLISHABLE_KEY 必须同时配置",
      );
    }
    validateDeploymentConfig(url, publishableKey);

    const configSource = `/**
 * 此文件由 scripts/build.mjs 在部署时生成，请勿手动提交实际配置。
 */
export const SUPABASE_CONFIG = {
  url: ${JSON.stringify(url)},
  publishableKey: ${JSON.stringify(publishableKey)},
  assetBucket: "campus-assets",
};
`;
    await writeFile(outputConfigPath, configSource, "utf8");
    return "Vercel 环境变量";
  }

  // 本地构建继续使用被 Git 忽略的配置文件，方便离线验证生产产物。
  if (!(await fileExists(sourceConfigPath))) {
    throw new Error(
      "缺少 Supabase 配置。请设置环境变量，或创建 assets/js/config/supabase-config.js",
    );
  }

  // 确认本地配置至少是可解析的 JavaScript 文本，避免复制空文件。
  const localConfig = await readFile(sourceConfigPath, "utf8");
  if (!localConfig.includes("SUPABASE_CONFIG")) {
    throw new Error("本地 supabase-config.js 格式不正确");
  }
  return "本地忽略文件";
}

await rm(outputDirectory, { recursive: true, force: true });
await mkdir(outputDirectory, { recursive: true });

for (const entryFile of entryFiles) {
  await cp(
    path.join(projectRoot, entryFile),
    path.join(outputDirectory, entryFile),
  );
}

await cp(
  assetsDirectory,
  path.join(outputDirectory, "assets"),
  {
    recursive: true,
    filter: (source) => {
      const basename = path.basename(source);
      const relativePath = path.relative(assetsDirectory, source);

      if (basename === ".DS_Store") return false;
      if (basename === "supabase-config.example.js") return false;

      const productionPngAssets = new Set([
        "image/brand/favicon-64.png",
        "image/brand/apple-touch-icon.png",
      ]);

      // 页面照片只发布 WebP；PNG 仅保留浏览器和主屏图标。
      if (
        relativePath.startsWith(`image${path.sep}`) &&
        path.extname(source) &&
        path.extname(source).toLowerCase() !== ".webp" &&
        !productionPngAssets.has(relativePath.split(path.sep).join("/"))
      ) {
        return false;
      }
      return true;
    },
  },
);

const configSource = await generateSupabaseConfig();
console.log(`生产构建完成：dist/（Supabase 配置来源：${configSource}）`);

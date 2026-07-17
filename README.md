# 中国石油大学（华东）空闲自习室查询

这是一个原生 HTML、CSS、JavaScript 编写的移动端静态应用。项目使用 ES Module
拆分页面、数据服务和业务工具，不依赖打包工具，启动静态服务器即可运行。

项目源自大学生创新创业项目构想，当前作为前端开发作品集项目维护。它重点展示移动端
信息架构、原生 JavaScript 模块化、时间与日程计算、筛选状态保持、Supabase 数据建模
以及分钟级实时数据刷新。

## 启动

```bash
python3 -m http.server 4173 --bind 127.0.0.1
```

打开 `http://127.0.0.1:4173/`。

## 目录

```text
campus/
├── index.html                    # 首页（标准网站入口）
├── home.html                     # 旧首页地址的兼容跳转
├── building.html                 # 教学楼详情
├── floor.html                    # 楼层教室筛选
├── classroom.html                # 教室详情与今日日程
├── assets/
│   ├── css/
│   │   ├── main.css              # CSS 唯一入口
│   │   ├── base.css              # 变量、重置、公共布局
│   │   ├── components.css        # 状态标签、筛选器、通用卡片
│   │   └── pages.css             # 各页面专属视觉
│   └── js/
│       ├── main.js               # JS 唯一入口与页面分发
│       ├── config/               # 可切换配置
│       ├── data/                 # 模拟数据
│       ├── services/             # API 请求层
│       ├── utils/                # 纯工具与业务计算
│       ├── ui/                   # 跨页面 UI
│       └── pages/                # 四个页面各自的控制器
├── docs/javascript-guide.md      # JavaScript 顺序讲解
├── docs/supabase-setup.md        # Supabase 建库与安全接入步骤
├── supabase/                     # 建表、种子数据、Storage 脚本
└── API.md                        # 后端接口约定
```

## 命名约定

- 文件夹和文件使用 `kebab-case`，例如 `room-status.js`、`classroom-page.js`。
- JavaScript 变量和函数使用 `camelCase`，例如 `previewTime`、`deriveLiveRoom`。
- 常量使用 `UPPER_SNAKE_CASE`，例如 `API_CONFIG`、`MOCK_DATA`。
- CSS 类名使用语义化 `kebab-case`，例如 `.room-card`、`.seat-ratio`。
- 页面初始化函数统一使用 `initXxxPage`，一眼就能分辨页面入口。

## 接入 Supabase

先在 `assets/js/config/supabase-config.js` 填写 Project URL 和公开的
publishable/anon key，然后编辑 `assets/js/config/api-config.js`：

```js
export const API_CONFIG = {
  dataSource: "supabase",
  mockDelay: 120,
};
```

前端通过 Supabase Data REST API 只读访问数据库，不需要传统后端。数据库必须保持
RLS 启用，并且只能向 `anon` 授予页面所需的 `select` 权限。

## Supabase

数据库脚本已经放在 `supabase/`，完整执行顺序见
`docs/supabase-setup.md`。不要把数据库密码或 `service_role` key 写进前端。

## 部署到 Vercel

项目采用“GitHub 保存源码、Vercel 自动部署”的方式。实际
`assets/js/config/supabase-config.js` 被 Git 忽略，生产构建会从 Vercel 环境变量生成
这份浏览器配置。

在 Vercel 项目设置中添加：

```text
SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
SUPABASE_PUBLISHABLE_KEY=sb_publishable_YOUR_KEY
```

然后导入 GitHub 仓库。Vercel 会根据 `vercel.json` 执行：

```bash
npm run build
```

最终只发布 `dist/` 中的 HTML、CSS、JavaScript 和图片。构建脚本会拒绝
`sb_secret_...` 或包含 `service_role` 的密钥，避免误把高权限密钥放入浏览器。

本地验证生产构建时无需设置环境变量，脚本会使用被 Git 忽略的本地配置：

```bash
npm run build
python3 -m http.server 4175 --directory dist
```

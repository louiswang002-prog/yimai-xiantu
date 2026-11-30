# 一脉仙途 · 新版试玩（Cloudflare Worker）

- 网址：https://yimai-xiantu-v2.louiswang002.workers.dev （首页自动跳到 game.html）
- 结构：`worker.mjs` 入口；`/core-api/*` 交给 Durable Object `GameStore`，存档在它自带的 SQLite；其余走 `public/` 静态文件。
- 部署：Cloudflare Workers Builds 绑定本仓库，推送到 main 自动 `npx wrangler deploy`。
- 源头工程在 Louis 电脑上的 core-v362-next（规则、测试、原图都在那里）；本仓库只放上线需要的文件，由 Claude 从那边同步过来。

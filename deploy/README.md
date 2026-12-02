# 一脉仙途 · 腾讯云香港服务器部署说明

## 一、第一次部署（大约 5 分钟）

1. 打开腾讯云控制台，进入你的服务器，点「**登录**」，会在网页里打开一个黑色终端窗口。
2. 把下面这一行完整复制进去，按回车：

   ```
   curl -fsSL https://raw.githubusercontent.com/louiswang002-prog/yimai-xiantu/main/deploy/install.sh | sudo bash
   ```

3. 中途会请你设一个**后台密码**（至少 6 位）。输入时屏幕上不会显示字，输完按回车即可。这个密码只保存在你自己的服务器上。
4. 最后出现「**部署完成 ✅**」，并显示一个网址 `http://你的IP/`，用手机打开就能玩。

如果打不开，去腾讯云控制台把这台服务器的「**防火墙**」（轻量服务器）或「**安全组**」（CVM）放行 **80** 和 **443** 端口。

## 二、把老玩家的存档搬过来

1. 先打开现在的后台：`yimaixiantu.com/admin.html`。登录后点右上角「**下载全部存档**」，会下载一个 `yimai-backup-….json` 文件。
2. 在腾讯云的网页终端里，用「**上传文件**」把这个文件传到服务器上。
3. 在终端运行（把文件名换成你实际的）：

   ```
   sudo yimai import yimai-backup-xxxx.json
   ```

搬完以后，玩家、账号、邀请码、聊天记录都还在，原来的账号密码照样能登录。

> 建议挑没人在玩的时候搬，搬完马上做第三步换域名。因为下载存档之后，老网站上新产生的进度不会带过来。

## 三、把域名换过来（开启 HTTPS）

1. 在域名的 DNS 管理里，把 `yimaixiantu.com` 和 `www` 的 **A 记录**改成腾讯云服务器的 IP。
   - 如果 DNS 在 Cloudflare 上：把旁边的小云朵点成**灰色**（仅 DNS），不要走 Cloudflare 代理，否则国内访问还是会慢。
2. 等几分钟解析生效后，在终端运行：

   ```
   sudo yimai domain yimaixiantu.com
   ```

   HTTPS 证书会自动申请，以后也会自动续期。

香港服务器**不需要 ICP 备案**。

## 四、以后怎么更新

不用做任何事。

- 我照常把代码推到 GitHub，服务器每 2 分钟会自己检查一次，有新代码就自动更新。Cloudflare 那边也会同时更新。
- 想立刻更新，可以运行：`sudo yimai update`

## 五、常用命令

| 命令 | 作用 |
|---|---|
| `yimai status` | 看运行状态、代码版本、存档大小 |
| `yimai logs` | 看游戏日志（出问题时发给我） |
| `sudo yimai restart` | 重启游戏 |
| `sudo yimai backup` | 马上备份（平时每天凌晨 4 点自动备份，保留 14 天，在 `/var/lib/yimai/backups`） |

## 技术备注

- 游戏代码放在 `/opt/yimai`，从 GitHub 拉取；存档放在 `/var/lib/yimai/yimai.sqlite`。
- `server.mjs` 是普通 Node 版入口，和 Cloudflare 用的 `worker.mjs` 共用同一套游戏逻辑。
- 前面用 Caddy 做 HTTPS 和压缩；系统服务名是 `yimai`、`caddy`、`yimai-update.timer`、`yimai-backup.timer`。

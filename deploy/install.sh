#!/usr/bin/env bash
# 一脉仙途 · 腾讯云（或任意 Linux 服务器）一键部署
# 用法（在服务器终端里，以 root 身份）：
#   curl -fsSL https://raw.githubusercontent.com/louiswang002-prog/yimai-xiantu/main/deploy/install.sh | sudo bash
#   加域名（域名已解析到本机后）：... | sudo bash -s -- yimaixiantu.com
# 做的事：装 Node 22、Caddy（自动 HTTPS）、git；把游戏代码放到 /opt/yimai；存档放 /var/lib/yimai；
#         开机自启；每 2 分钟从 GitHub 拉新代码（推送到 main 就自动更新）；每天凌晨 4 点备份存档、保留 14 天。
# 可以重复运行：已装过的会跳过，只更新配置。
set -euo pipefail
REPO=https://github.com/louiswang002-prog/yimai-xiantu.git
APP=/opt/yimai DATA=/var/lib/yimai NODE_DIR=/opt/node
DOMAIN="${1:-}"
say() { printf '\n\033[1;32m== %s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31m!! %s\033[0m\n' "$*"; exit 1; }
[ "$(id -u)" = 0 ] || die "请用 root 运行（命令前加 sudo）"

case "$(uname -m)" in x86_64) ARCH=x64; CARCH=amd64;; aarch64|arm64) ARCH=arm64; CARCH=arm64;; *) die "不支持的 CPU：$(uname -m)";; esac

say "1/7 安装基础工具"
if command -v apt-get >/dev/null; then apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq git curl xz-utils ca-certificates >/dev/null
elif command -v dnf >/dev/null; then dnf install -y -q git curl xz ca-certificates >/dev/null
elif command -v yum >/dev/null; then yum install -y -q git curl xz ca-certificates >/dev/null
else die "找不到 apt / dnf / yum"; fi

say "2/7 安装 Node.js 22"
if ! "$NODE_DIR/bin/node" -e 'process.exit(+process.versions.node.split(".")[0] >= 22 ? 0 : 1)' 2>/dev/null; then
  ok=
  for MIRROR in https://nodejs.org/dist https://npmmirror.com/mirrors/node; do
    NAME=$(curl -fsSL --max-time 20 "$MIRROR/latest-v22.x/SHASUMS256.txt" 2>/dev/null | grep -o "node-v22[0-9.]*-linux-$ARCH.tar.xz" | head -1) || true
    [ -n "$NAME" ] || continue
    curl -fsSL --max-time 300 "$MIRROR/latest-v22.x/$NAME" -o /tmp/node.tar.xz && { rm -rf "$NODE_DIR"; mkdir -p "$NODE_DIR"; tar -xJf /tmp/node.tar.xz -C "$NODE_DIR" --strip-components=1; ok=1; break; }
  done
  [ -n "$ok" ] || die "Node.js 下载失败，请检查服务器能否上网"
fi
"$NODE_DIR/bin/node" -v

say "3/7 安装 Caddy（负责 HTTPS 证书）"
if ! command -v caddy >/dev/null; then
  CV=$(curl -fsSL --max-time 20 https://api.github.com/repos/caddyserver/caddy/releases/latest | grep -o '"tag_name": *"v[0-9.]*"' | grep -o '[0-9.]*' | head -1) || true
  CV=${CV:-2.8.4}
  curl -fsSL --max-time 300 "https://github.com/caddyserver/caddy/releases/download/v$CV/caddy_${CV}_linux_$CARCH.tar.gz" -o /tmp/caddy.tgz || die "Caddy 下载失败"
  tar -xzf /tmp/caddy.tgz -C /usr/local/bin caddy && chmod +x /usr/local/bin/caddy
fi
caddy version | head -1

say "4/7 拉取游戏代码"
id yimai >/dev/null 2>&1 || useradd --system --home "$DATA" --shell /usr/sbin/nologin yimai
mkdir -p "$DATA/backups" /etc/caddy && chown -R yimai:yimai "$DATA"
if [ -d "$APP/.git" ]; then git -C "$APP" fetch -q origin main && git -C "$APP" reset -q --hard origin/main
else rm -rf "$APP"; git clone -q --depth 1 "$REPO" "$APP"; fi
git config --global --add safe.directory "$APP" 2>/dev/null || true
git -C "$APP" log --oneline -1

say "5/7 后台密码"
touch /etc/yimai.env && chmod 600 /etc/yimai.env
if ! grep -q '^ADMIN_PASSWORD=' /etc/yimai.env; then
  if [ -r /dev/tty ]; then
    echo "请设置后台（/admin.html）登录密码，至少 6 位。输入时屏幕不显示，直接回车跳过（之后第一次打开后台再设）："
    read -rs PW < /dev/tty || PW=""; echo
    if [ "${#PW}" -ge 6 ]; then printf 'ADMIN_PASSWORD=%s\n' "$PW" >> /etc/yimai.env; echo "已保存（只存在本机 /etc/yimai.env，仅 root 可读）"; fi
    unset PW
  fi
fi

say "6/7 写入服务配置"
install -m 755 "$APP/deploy/yimai" /usr/local/bin/yimai
cat > /etc/systemd/system/yimai.service <<EOF
[Unit]
Description=一脉仙途 游戏服务
After=network-online.target
[Service]
User=yimai
WorkingDirectory=$APP
Environment=YIMAI_DB=$DATA/yimai.sqlite PORT=8080 HOST=127.0.0.1 NODE_NO_WARNINGS=1
EnvironmentFile=-/etc/yimai.env
ExecStart=$NODE_DIR/bin/node $APP/server.mjs
Restart=always
RestartSec=2
[Install]
WantedBy=multi-user.target
EOF
cat > /etc/systemd/system/caddy.service <<EOF
[Unit]
Description=Caddy（HTTPS）
After=network-online.target
[Service]
ExecStart=/usr/local/bin/caddy run --config /etc/caddy/Caddyfile --adapter caddyfile
ExecReload=/usr/local/bin/caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
Environment=XDG_DATA_HOME=/var/lib/caddy XDG_CONFIG_HOME=/etc/caddy
Restart=always
AmbientCapabilities=CAP_NET_BIND_SERVICE
[Install]
WantedBy=multi-user.target
EOF
# 自动更新：每 2 分钟看一次 GitHub，有新提交就拉下来重启
cat > /etc/systemd/system/yimai-update.service <<EOF
[Unit]
Description=一脉仙途 自动更新
[Service]
Type=oneshot
ExecStart=/usr/local/bin/yimai update --quiet
EOF
cat > /etc/systemd/system/yimai-update.timer <<EOF
[Unit]
Description=每 2 分钟检查更新
[Timer]
OnBootSec=1min
OnUnitActiveSec=2min
[Install]
WantedBy=timers.target
EOF
# 每天 4 点备份
cat > /etc/systemd/system/yimai-backup.service <<EOF
[Unit]
Description=一脉仙途 存档备份
[Service]
Type=oneshot
ExecStart=/usr/local/bin/yimai backup
EOF
cat > /etc/systemd/system/yimai-backup.timer <<EOF
[Unit]
Description=每天 4 点备份存档
[Timer]
OnCalendar=*-*-* 04:00:00
Persistent=true
[Install]
WantedBy=timers.target
EOF
if [ -z "$DOMAIN" ] && [ -s /etc/yimai.domain ]; then DOMAIN=$(cat /etc/yimai.domain); fi
/usr/local/bin/yimai write-caddy "$DOMAIN"

say "7/7 启动"
systemctl daemon-reload
systemctl enable -q --now yimai caddy yimai-update.timer yimai-backup.timer
systemctl restart yimai caddy
# 系统自带防火墙若开着，放行 80/443（腾讯云控制台的防火墙要另外在网页上放行）
if command -v ufw >/dev/null && ufw status 2>/dev/null | grep -q active; then ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null; fi
if command -v firewall-cmd >/dev/null && firewall-cmd --state >/dev/null 2>&1; then firewall-cmd -q --permanent --add-service=http --add-service=https && firewall-cmd -q --reload; fi
sleep 3
if curl -fsS -o /dev/null http://127.0.0.1:8080/game.html; then
  IP=$(curl -fsS --max-time 5 https://api.ipify.org 2>/dev/null || hostname -I | awk '{print $1}')
  say "部署完成 ✅"
  if [ -n "$DOMAIN" ]; then echo "游戏：https://$DOMAIN/    后台：https://$DOMAIN/admin.html"
  else echo "游戏：http://$IP/    后台：http://$IP/admin.html"; echo "域名解析到 $IP 之后，运行：sudo yimai domain 你的域名   就会自动开启 HTTPS"; fi
  echo "常用命令：yimai status（看状态）  yimai logs（看日志）  yimai import 文件（导入旧存档）"
else
  die "游戏服务没有起来，运行 journalctl -u yimai -n 50 看看原因"
fi

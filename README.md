# 三国杀 Online · 移动端多人实时联机对战平台

专为 iPhone / Android / 微信内置浏览器设计的**服务器权威五人身份场三国杀 Online**。

## 核心特性
- **免下载、免注册**：填写昵称与阵营印记即可入座，自动生成加密临时身份，刷新/掉线自动恢复原房间与对局状态。
- **私人房间与微信邀请**：自动生成 6 位房号与专属邀请链接 (`/room/房间号`)，支持房间密码、隐藏大厅、一键复制微信群邀请文案与系统分享。
- **服务器权威五人身份场**：1 主公、1 忠臣、2 反贼、1 内奸；服务端严格校验出牌合法性、隔离隐藏手牌与保密身份、防伪造身份与重复操作。
- **16 名经典武将 + 完整牌堆**：曹操、司马懿、夏侯惇、郭嘉、甄姬、刘备、关羽、张飞、诸葛亮、赵云、孙权、周瑜、甘宁、吕布、华佗、貂蝉，含装备、延时锦囊（乐不思蜀/闪电）、无懈可击、濒死求桃与胜负奖惩。
- **智能 AI 补位**：人数不足 5 人时房主可一键补满 AI，AI 按真实身份阵营与规则进行策略出牌。
- **持久化重启恢复**：支持 PostgreSQL (`DATABASE_URL`) 与本地持久化自动降级，重启服务器自动恢复进行中的房间与对局快照。

## 中国内地免 VPN 直连上线指南（仅需 iPhone，无需电脑/Mac）

### 方案：Sealos 国内版（`https://cloud.sealos.run`，北京/杭州/广州机房，自带已备案公网 HTTPS 域名）
1. 将本项目推送到你的 GitHub 仓库（或通过 GitHub Actions 构建公开 Docker 镜像至 GHCR）。
2. 用 iPhone Safari 打开 `https://cloud.sealos.run`，使用**微信或手机号**登录。
3. （可选）在 Sealos「数据库」中一键创建一个 PostgreSQL 实例，复制内网连接串作为 `DATABASE_URL`。
4. 打开 Sealos「应用管理」→「新建应用」：
   - 镜像 / GitHub 仓库：填入你的仓库或镜像地址
   - 容器暴露端口：`8080`
   - 开启**外网访问（HTTPS）**（Sealos 自动分配中国内地免 VPN 直连的 HTTPS 域名，支持 WebSocket）
   - 环境变量（可选）：`DATABASE_URL=<步骤3的连接串>`
5. 点击部署，等待 1 分钟即可拿到**中国内地免 VPN 直连、微信群可直接点开的正式 HTTPS 游戏网址**！

## 本地开发与自动化测试
```bash
npm run install:all
npm run build
npm run test:all
```

## 数据库结构
完整 PostgreSQL 表结构见 `server/src/db/schema.sql`（包含 `players`、`rooms`、`game_snapshots`、`match_history` 四张表，服务启动连接 PostgreSQL 后会自动建表）。

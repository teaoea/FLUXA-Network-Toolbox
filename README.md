# FLUXA Network Toolbox

为 FLUXA 提供独立维护的网络分流规则集和内容处理插件。想决定连接走直连还是代理，选[规则集](#规则集)。想调整特定应用的请求或响应，选[插件](#插件)。

**28 个规则集** · 1316 条分流规则　｜　**14 个插件** · 49 条复写规则 · 4 份 DNS 过滤列表及 41 条内置域名

按各 YAML 文件中的条目累加，跨集合重复项分别计数，复写规则包含默认关闭的可选项。

[官方下载入口](https://github.com/teaoea/fluxa-app/releases) · [维护与校验](#维护与校验) · [许可与署名](#许可与署名)

## 如何订阅

1. 点击下表中的资源名称，先看覆盖范围、例外和启用条件。复制该行的完整 YAML 地址，或使用详情页的复制框。
2. **规则集**放入主配置的 `rule-providers` 列表。已有该列表时只追加条目。
3. **插件**在 FLUXA 的插件订阅入口逐个添加。先确认解密范围和脚本用途，再启用。不要把仓库首页或目录地址当作订阅源。

以下示例让命中微信集合的连接直连。测试样例供核对匹配范围使用，请勿作为订阅导入。

```yaml
rule-providers:
  - name: WeChat
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/WeChat/WeChat.yaml
    policy: direct
```

## 规则集

`direct` 和 `proxy` 覆盖多类服务。只想改变某一类流量时，优先选专项集合。多个集合可能覆盖同一主机，请检查主配置的匹配顺序。使用 `proxy` 前，确认配置中已有同名代理目标，或换成实际节点或策略组名称。

| 名称与说明 | 建议策略 | 主要覆盖范围 | 条数 | YAML 订阅地址 |
| --- | --- | --- | --- | --- |
| [direct](rules/direct/README.md) | `direct` | 局域网、.cn 域名、国内服务、公共 DNS 和连通性检测 | 154 | `https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/direct/direct.yaml` |
| [proxy](rules/proxy/README.md) | `proxy` | Google、YouTube、AI 服务、代码托管、社交与流媒体 | 158 | `https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/proxy/proxy.yaml` |
| [AI](rules/AI/README.md) | `proxy` | OpenAI、Claude、Gemini、xAI Grok、Perplexity、Cursor 与 Hugging Face | 82 | `https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/AI/AI.yaml` |
| [Alibaba](rules/Alibaba/README.md) | `direct` | 淘宝、天猫、支付宝、阿里云、钉钉、高德、优酷、夸克与饿了么 | 28 | `https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Alibaba/Alibaba.yaml` |
| [Apple](rules/Apple/README.md) | `flexible`（自选） | Apple 全系服务、iCloud、App Store、媒体、推送与 17/8 网段 | 36 | `https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Apple/Apple.yaml` |
| [Apple-DIRECT](rules/Apple-DIRECT/README.md) | `direct` | 系统更新、App Store 下载、国内 iCloud、推送和时间同步 | 39 | `https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Apple-DIRECT/Apple-DIRECT.yaml` |
| [Apple-PROXY](rules/Apple-PROXY/README.md) | `proxy` | Apple News、Apple TV、TestFlight、iCloud 专用代理和 Siri | 42 | `https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Apple-PROXY/Apple-PROXY.yaml` |
| [Baidu](rules/Baidu/README.md) | `direct` | 百度搜索、网盘、地图、贴吧、智能云及相关静态资源 | 14 | `https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Baidu/Baidu.yaml` |
| [Bilibili](rules/Bilibili/README.md) | `direct` | B 站主站、国际版、视频流 CDN、游戏、漫画、短链与猫耳 FM | 50 | `https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Bilibili/Bilibili.yaml` |
| [ByteDance](rules/ByteDance/README.md) | `direct` | 抖音、今日头条、西瓜视频、飞书、火山引擎、豆包和剪映 | 44 | `https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/ByteDance/ByteDance.yaml` |
| [ChinaBank](rules/ChinaBank/README.md) | `direct` | 国内银行、银联、网联及常用金融行情服务 | 55 | `https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/ChinaBank/ChinaBank.yaml` |
| [ChinaEcommerce](rules/ChinaEcommerce/README.md) | `direct` | 京东、拼多多、美团、携程、滴滴、12306 和快递服务 | 42 | `https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/ChinaEcommerce/ChinaEcommerce.yaml` |
| [ChinaGov](rules/ChinaGov/README.md) | `direct` | 政务、税务、高校、科研院所、运营商和公共服务 | 25 | `https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/ChinaGov/ChinaGov.yaml` |
| [ChinaMedia](rules/ChinaMedia/README.md) | `direct` | 爱奇艺、芒果 TV、斗鱼、微博、知乎、豆瓣与游戏社区 | 48 | `https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/ChinaMedia/ChinaMedia.yaml` |
| [ChinaTech](rules/ChinaTech/README.md) | `direct` | 华为、小米、WPS、Gitee、DeepSeek、Kimi 等国内服务 | 59 | `https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/ChinaTech/ChinaTech.yaml` |
| [Game-DIRECT](rules/Game-DIRECT/README.md) | `direct` | Steam、PlayStation、Nintendo 与 Epic Games 游戏下载 CDN | 20 | `https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Game-DIRECT/Game-DIRECT.yaml` |
| [Game-PROXY](rules/Game-PROXY/README.md) | `proxy` | Steam、PlayStation、Nintendo、Epic 商店认证与 Discord | 39 | `https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Game-PROXY/Game-PROXY.yaml` |
| [GitHub](rules/GitHub/README.md) | `proxy` | GitHub、npm、PyPI、Docker Hub、Homebrew、Crates、Go 与 Vercel | 30 | `https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/GitHub/GitHub.yaml` |
| [Google](rules/Google/README.md) | `proxy` | Google 搜索、Gmail、Drive、Play、Cloud、FCM、Firebase 与 Android | 33 | `https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Google/Google.yaml` |
| [LAN](rules/LAN/README.md) | `direct` | RFC 1918/4193/CGNAT 私有网段、本地回环及常见内网域名后缀 | 21 | `https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/LAN/LAN.yaml` |
| [Microsoft-DIRECT](rules/Microsoft-DIRECT/README.md) | `direct` | Windows 更新、Office/Xbox 下载 CDN、联网检测与世纪互联中国区 | 35 | `https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Microsoft-DIRECT/Microsoft-DIRECT.yaml` |
| [Microsoft-PROXY](rules/Microsoft-PROXY/README.md) | `proxy` | Microsoft Copilot、Bing 国际版、LinkedIn、OneDrive 国际端与 Skype | 16 | `https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Microsoft-PROXY/Microsoft-PROXY.yaml` |
| [NetEase](rules/NetEase/README.md) | `direct` | 网易门户、邮箱、网易云音乐、有道和 LOFTER | 13 | `https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/NetEase/NetEase.yaml` |
| [Reject-Ads](rules/Reject-Ads/README.md) | `reject` | 仅精确 `domain` 规则的跨平台广告投放与行为追踪远程拦截 | 41 | `https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Reject-Ads/Reject-Ads.yaml` |
| [Streaming](rules/Streaming/README.md) | `proxy` | YouTube、Netflix、Spotify、Disney+、TikTok、Max、Prime Video 与 Twitch | 69 | `https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Streaming/Streaming.yaml` |
| [Telegram](rules/Telegram/README.md) | `proxy` | Telegram 域名、短链及官方固定 IPv4/IPv6 数据中心网段 | 35 | `https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Telegram/Telegram.yaml` |
| [Tencent](rules/Tencent/README.md) | `direct` | QQ、腾讯云、腾讯视频、QQ 音乐、腾讯会议与 DNSPod | 25 | `https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Tencent/Tencent.yaml` |
| [WeChat](rules/WeChat/README.md) | `direct` | 微信、企业微信、微信支付、小程序、公众号、头像资源与直连 IP 网段 | 63 | `https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/WeChat/WeChat.yaml` |

## 插件

**DNS 去广告无需 HTTPS 解密。** 它只处理交给 FLUXA 解析的 DNS 查询，需要配套版本的 App 和 Core，启用或更新时会下载四份公开列表。企业应用内容检查只处理自有应用内部 HTTP，其他插件的 HTTPS 业务需要解密。使用这些 HTTPS 插件时请在主配置开启 `mitm.enabled: true`。启用的插件会补充各自声明的解密域名，无需在主配置重复填写。主配置的排除规则优先。部分插件会拦截指定主机下的所有路径，可能影响同一主机承载的其他功能。YouTube 还使用 JavaScript 处理 JSON 响应。仅需网络分流时无需启用这些插件。

| 名称与说明 | 处理内容 | 复写条数 | YAML 订阅地址 |
| --- | --- | --- | --- |
| [DNS 去广告](plugin/DNSAds/README.md) | anti-AD、EasyList 和 EasyList China 的域名过滤与本机名单管理 | 1 | `https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/DNSAds/DNSAds.plugin.yaml` |
| [高德地图去广告](plugin/AMap/README.md) | 开屏广告、推广素材、首页横幅和浮窗通知 | 4 | `https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/AMap/AMap.plugin.yaml` |
| [哔哩哔哩去广告](plugin/Bilibili/README.md) | 集中去广告、首页标签排序与预览、标题和 UID 屏蔽、直播过滤、导航和搜索设置 | 3 | `https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/Bilibili/Bilibili.plugin.yaml` |
| [京东去广告](plugin/JD/README.md) | 开屏、推广追踪、首页推荐和搜索广告 | 4 | `https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/JD/JD.plugin.yaml` |
| [网易云音乐去广告](plugin/NetEaseCloudMusic/README.md) | 开屏、广告素材、曝光上报和发现页横幅 | 4 | `https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/NetEaseCloudMusic/NetEaseCloudMusic.plugin.yaml` |
| [Apple AI](plugin/AppleAI/README.md) | 将国行 Siri 千问会话中的文本问答、撰写及可选图文问答转发至指定模型，外发需单独授权，支持本机自检 | 2 | `https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/AppleAI/AppleAI.plugin.yaml` |
| [淘宝去广告](plugin/Taobao/README.md) | 开屏、埋点追踪、首页弹窗和搜索推广 | 4 | `https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/Taobao/Taobao.plugin.yaml` |
| [微博去广告](plugin/Weibo/README.md) | 开屏、关注与推荐流、发现页和评论区推广 | 5 | `https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/Weibo/Weibo.plugin.yaml` |
| [X 去广告](plugin/X/README.md) | 时间线、搜索和回复区推广以及曝光上报 | 4 | `https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/X/X.plugin.yaml` |
| [闲鱼去广告](plugin/Xianyu/README.md) | 开屏、首页弹窗、信息流和搜索推广 | 4 | `https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/Xianyu/Xianyu.plugin.yaml` |
| [小红书去广告](plugin/Xiaohongshu/README.md) | 开屏、发现页、搜索推广和广告素材 | 4 | `https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/Xiaohongshu/Xiaohongshu.plugin.yaml` |
| [YouTube 去广告](plugin/YouTube/README.md) | 广告上报、插播接口、播放器广告位和信息流推广 | 4 | `https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/YouTube/YouTube.plugin.yaml` |
| [企业应用内容检查](plugin/EnterpriseGuard/README.md) | 自有应用 JSON 提交与下载清单检查，使用示例地址 | 2 | `https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/EnterpriseGuard/EnterpriseGuard.plugin.yaml` |
| [知乎去广告](plugin/Zhihu/README.md) | 开屏、首页推荐、回答列表和评论区广告 | 4 | `https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/Zhihu/Zhihu.plugin.yaml` |

## 维护与校验

本仓库自行维护规则和插件。更新时以本仓库上一版为基准，同时修改资源说明和正反例。订阅地址指向 `main`，路径和大小写保持稳定。详见[项目规范](AGENTS.md)。

插件校验依赖 Node.js 与 TypeScript（用于严格类型检查和离线 JS 回归）。首次在本地校验前，先在仓库根目录安装开发依赖，再分别运行规则集、插件与 TypeScript 检查。

```sh
npm ci
python3 scripts/validate_rules.py
python3 scripts/validate_plugins.py
node --test tests/*.mjs
python3 -B -m unittest discover -s tests
npm run typecheck
```

离线检查用于核对文件结构、规则和本地样例。订阅地址能否访问、App 能否导入及目标应用的实际效果需要分别验证。

### 本地发布到 Cloudflare

维护者使用 Node.js 22.19 或更高版本和 Python 3。首次检出后执行 `npm ci`，项目已固定官方 Cloudflare CLI。无需 GitHub Actions、GitHub Secrets 或 Cloudflare Git 集成。登录前在隔离环境完成上面的离线回归，发布命令只做静态检查，避免在有部署凭据的进程里执行插件 JS。

在 [Cloudflare 控制台](https://dash.cloudflare.com/) 的 Workers & Pages 查看 Your subdomain。若显示 `example.workers.dev`，将下面的 `example` 换成你的账户子域。确认所选账户中的 `fluxa-network-toolbox` 名称可用或已专用于本项目，部署会更新同名 Worker。首次用浏览器授权本机，并将公开下载地址记录到本地 Git 配置。

```sh
npm run release:login
git config --local toolbox.baseUrl https://fluxa-network-toolbox.example.workers.dev
npm run release -- --dry-run
```

试构建无需授权，未配置地址时使用 `https://preview.invalid`，也可用 `--base https://cdn.example.org` 临时指定。CLI 的授权保存在本机，不要将令牌写入仓库。若使用自定义域名，先在 Worker 绑定并确认可访问，再更新本地地址重新发布。仅改地址不会创建 DNS 记录。

审查并提交改动后，在干净的 `main` 上运行以下命令即授权推送当前提交、部署及失败时恢复上次验证过的静态资源。

```sh
npm run release
```

命令先校验并试构建，再检查本机登录、推送到 `origin/main`、部署静态文件，最后逐个下载比对 SHA-256。只发布规则集、插件 YAML、引用的 JS 和许可材料。脚本链接仅在发布副本中换域，保留版本参数。DNSAds 的第三方列表仍使用原地址。旧 GitHub 订阅不会自动切换，需将本文地址中的 `https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/` 替换为已验证的下载站点根地址加 `/`，保留路径大小写。

发布记录和已验证副本保存在本机 Git 目录的 `toolbox-releases/<域名>/`。部署后回读失败且有不同的本地已验证版本时，会尝试重新部署该副本并回读。请固定在同一台机器发布，避免其他机器的更新被旧副本覆盖。首发没有备份，部署中断或恢复未确认时请查 Cloudflare 部署历史。GitHub 推送成功后不会自动回退，源码纠正通过新提交完成。

## 许可与署名

自有规则、插件配置及脚本采用 [MIT AND FUCK Anthropic](LICENSE) 协议。商标与第三方权利说明见[第三方声明](licence/THIRD_PARTY_NOTICES.md)。品牌与商标归各自权利人所有。FLUXA 官方安装包遵循发行方的许可。

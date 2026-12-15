# Apple（苹果全系服务独立规则集，策略自选）

覆盖 Apple 官网、App Store、iCloud、Apple Music、Apple TV+、Apple News、APNs 推送、iMessage、FaceTime、系统更新、Shazam、Beats 与苹果官方独占 IP 网段。本集合为**策略自选（`flexible`）全量规则集**，可在主配置中自由绑定 `direct`（全部直连）或 `proxy`（全部代理／指定区域节点）。

订阅地址：

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Apple/Apple.yaml
```

测试样例：

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Apple/cases.yaml
```

## 用途与适用策略

- **覆盖服务**：Apple 官网与商店、App Store / TestFlight / iTunes、iCloud / CloudKit / iCloud Drive / 邮件（`me.com`、`mac.com`）、Apple Music / Apple TV+ / Apple News、系统更新与时间同步、APNs 推送与定位服务、Apple Pay、Shazam、Beats、Swift / WebKit，以及苹果独占 IPv4/IPv6 网段（`17.0.0.0/8`、`2620:149::/32`、`2a01:b740::/32`）。
- **明确排除**：不收录通用第三方 CDN（如裸 `akadns.net`）及公共 CA 证书域名。
- **推荐策略**：`flexible`（按需自选 `direct` 或 `proxy`／指定节点）。如果需要“系统更新与下载直连 + 外区服务走代理”的精细拆分，可改用 [Apple-PROXY](../Apple-PROXY/README.md) 与 [Apple-DIRECT](../Apple-DIRECT/README.md) 组合。
- **主文件与样例**：[Apple.yaml](Apple.yaml) · [cases.yaml](cases.yaml)

## 来源与编写原则

- **来源**：本项目自维护，基于 FLUXA Core 远程规则集规范与 304 项受支持后缀白名单整理。
- **规则选择**：品牌独有域使用 `domain-keyword` 跨后缀覆盖；`me.com`、`mac.com`、`swift.org`、`webkit.org`、`beatsbydre.com` 使用 `domain-suffix` 精确限定，防止误伤无关后缀；保留 Apple 官方独占 `17.0.0.0/8`、`2620:149::/32`、`2a01:b740::/32`。

## 主配置接入示例

将以下片段加入主配置的 `rule-providers`（若同时订阅了 `direct` 且希望 Apple 全部走代理，请将 `Apple` 放在 `direct` 之前）：

**方式一：全部走直连（`direct`）**

```yaml
rule-providers:
  - name: Apple
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Apple/Apple.yaml
    policy: direct
```

**方式二：全部走代理（`proxy`，可替换为具体节点或策略组名称）**

```yaml
rule-providers:
  - name: Apple
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Apple/Apple.yaml
    policy: proxy
```

## 校验样例说明

以下样例摘自 [cases.yaml](cases.yaml)：

- **应命中**：`www.apple.com.cn` 与 `apple.news` 命中 `domain-keyword,apple`；`mail.me.com` 命中 `domain-suffix,me.com`；`17.57.144.2` 命中 `ip-cidr,17.0.0.0/8`。
- **不应命中**：`myapple.com` 与 `apple.other.com` 不满足完整注册标签要求；`me.cn` 与 `www.swift.com` 不在限定后缀内；相邻网段 `18.0.0.1` 不属于 `17.0.0.0/8`。

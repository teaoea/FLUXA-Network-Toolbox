# Telegram（Telegram 独立规则集）

覆盖 Telegram 网页端、客户端、短链与官方固定 IPv4/IPv6 数据中心网段，方便单独绑定低延迟节点。

订阅地址：

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Telegram/Telegram.yaml
```

测试样例：

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Telegram/cases.yaml
```

## 用途与适用策略

- **覆盖服务**：Telegram 主站与 Web 客户端、短链 `t.me`、`telegra.ph`、`telesco.pe`、`fragment.com`，以及 Telegram 官方 DC1–DC5 IPv4/IPv6 地址段。
- **明确排除**：不包含通用第三方短链或非官方代理中转域。
- **推荐策略**：`proxy`（可在主配置中替换为具体的节点或策略组名称）。
- **主文件与样例**：[Telegram.yaml](Telegram.yaml) · [cases.yaml](cases.yaml)

## 来源与编写原则

- **来源**：本项目自维护，基于 FLUXA Core 远程规则集规范与 304 项受支持后缀白名单整理。
- **规则选择**：品牌专属域使用 `domain-keyword`；短链及特定后缀使用 `domain-suffix`；MTProto 直连 IP 流量通过官方精确 CIDR 网段覆盖。

## 主配置接入示例

将以下片段加入主配置的 `rule-providers`（如已有同名配置项，追加列表项即可）：

```yaml
rule-providers:
  - name: Telegram
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Telegram/Telegram.yaml
    policy: proxy
```

## 校验样例说明

以下样例摘自 [cases.yaml](cases.yaml)：`web.telegram.org`、`t.me`、`149.154.167.50` 应命中；`mytelegram.org`、`t.cn` 与相邻网段 `91.108.0.1` 不应命中。

# Reject-Ads（常见广告与追踪远程拦截规则集）

面向 `reject` 策略的远程拦截规则集，严格仅使用精确 `domain` 规则拦截常见跨平台广告投放与行为追踪域名，不含 `domain-keyword` 与 `domain-suffix`。

订阅地址：

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Reject-Ads/Reject-Ads.yaml
```

测试样例：

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Reject-Ads/cases.yaml
```

## 用途与适用策略

- **覆盖服务**：Google Ads/DoubleClick、字节穿山甲、腾讯优量汇（GDT）、百度网盟、淘宝/友盟埋点、京东/网易云/微博/小红书独立广告素材与追踪域名、Apple iAd 与常见移动统计域。
- **明确排除**：不包含任何业务主站、登录、支付或内容 CDN 域名；严格遵守远程拦截例外，不使用 `domain-keyword` 与 `domain-suffix`。
- **推荐策略**：`reject`。
- **主文件与样例**：[Reject-Ads.yaml](Reject-Ads.yaml) · [cases.yaml](cases.yaml)

## 来源与编写原则

- **来源**：本项目自维护，基于 FLUXA Core 远程规则集规范整理。
- **规则选择**：按 FLUXA Core 远程 `reject` 订阅约束，全部使用精确 `domain` 匹配，避免误拦截同主域下的正常子域。

## 主配置接入示例

将以下片段加入主配置的 `rule-providers`（如已有同名配置项，追加列表项即可）：

```yaml
rule-providers:
  - name: Reject-Ads
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Reject-Ads/Reject-Ads.yaml
    policy: reject
```

## 校验样例说明

以下样例摘自 [cases.yaml](cases.yaml)：`googleads.g.doubleclick.net`、`mi.gdt.qq.com` 与 `mobads.baidu.com` 应命中；主站域名及未列出的子域 `sub.mobads.baidu.com` 不应命中。

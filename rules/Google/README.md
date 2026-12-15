# Google（Google 全系服务独立规则集）

覆盖 Google 搜索、Gmail、Google Drive、Google Play、Google Cloud、Firebase、FCM 推送、Android 与 Chromium 等 Google 全系服务。

订阅地址：

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Google/Google.yaml
```

测试样例：

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Google/cases.yaml
```

## 用途与适用策略

- **覆盖服务**：Google 搜索、Gmail、Drive、Play、Cloud、FCM 推送（`mtalk.google.com`）、Android、Chromium、Firebase、Blogger 与 Waze。
- **明确排除**：不包含中国大陆独立运营的 `g.cn` 与非 Google 业务。
- **推荐策略**：`proxy`（可在主配置中替换为具体的节点或策略组名称）。
- **主文件与样例**：[Google.yaml](Google.yaml) · [cases.yaml](cases.yaml)

## 来源与编写原则

- **来源**：本项目自维护，基于 FLUXA Core 远程规则集规范与 304 项受支持后缀白名单整理。
- **规则选择**：Google 核心品牌及静态资源域使用 `domain-keyword` 跨后缀覆盖；短链 `goo.gl`、`g.co` 与 `waze.com` 使用 `domain-suffix` 精确限定。

## 主配置接入示例

将以下片段加入主配置的 `rule-providers`（如已有同名配置项，追加列表项即可）：

```yaml
rule-providers:
  - name: Google
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Google/Google.yaml
    policy: proxy
```

## 校验样例说明

以下样例摘自 [cases.yaml](cases.yaml)：`www.google.com.hk`、`mtalk.google.com` 与 `g.co` 应命中；`mygoogle.com`、`g.cn` 与 `goo.ne.jp` 不应命中。

# Bilibili（哔哩哔哩）

## 用途与适用策略

覆盖 B 站主站、API、国际版、支付、视频流与静态资源 CDN、短链、游戏、漫画及猫耳 FM 等关联生态服务。建议使用 `direct`，命中时使用直连；亦可按需绑定港澳台或指定节点。

**订阅文件**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Bilibili/Bilibili.yaml
```

**测试样例**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Bilibili/cases.yaml
```

[全部规则集](../../README.md#规则集)

## 来源与编写原则

本项目按 FLUXA Core 的远程规则格式独立维护。主站、API、视频流、静态资源及专属业务标签使用 `domain-keyword`（按完整可注册主域名标签匹配，不跨标签子串匹配）；短链 `b23.tv` 与 Akamai/网宿等第三方共享 CDN 上的 B 站专属节点使用精确 `domain` 规则，不放宽到第三方根域名；其余业务与活动域名使用 `domain-suffix` 限定后缀。不包含公用 HTTPDNS 或第三方共享 CDN 根域，避免用户在绑定指定节点时误伤其他应用。

## 主配置接入示例

将下列片段放入主配置。已有 `rule-providers` 时只追加以 `- name` 开头的列表项，保持缩进。

```yaml
rule-providers:
  - name: Bilibili
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Bilibili/Bilibili.yaml
    policy: direct
```

## 校验样例说明

短链 `b23.tv` 与第三方 CDN 节点使用精确主机规则，不向下扩展，也不影响同一第三方 CDN 下的其他主机。

| 目标 | 本集合的预期结果 |
| --- | --- |
| `api.bilibili.tv` / `biliintl.com` | 命中 `domain-keyword,bilibili` / `domain-keyword,biliintl` |
| `upos-hz-mirrorakam.akamaized.net` | 命中精确 `domain` 规则 |
| `b23.tv` | 命中 `domain,b23.tv` |
| `sub.b23.tv` | 不命中，交由其他规则处理 |

完整正反例见上方测试样例。在仓库根目录运行 `python3 scripts/validate_rules.py` 可检查规则及样例。实际出口还取决于主配置和其他分流规则。

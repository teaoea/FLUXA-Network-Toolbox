# WeChat（微信与企业微信）

## 用途与适用策略

覆盖微信、企业微信、微信支付、公众号和头像资源。建议使用 `direct`，命中时使用直连。

**订阅文件**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/WeChat/WeChat.yaml
```

**测试样例**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/WeChat/cases.yaml
```

[全部规则集](../../README.md#规则集)

## 来源与编写原则

本项目按 FLUXA Core 的远程规则格式独立维护。独立品牌域用关键词，`qq.com` 下仅列微信相关主机。若同时订阅 [Tencent](../Tencent/README.md)，其他 QQ 主机也可能命中该集合。

## 主配置接入示例

将下列片段放入主配置。已有 `rule-providers` 时只追加以 `- name` 开头的列表项，保持缩进。

```yaml
rule-providers:
  - name: WeChat
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/WeChat/WeChat.yaml
    policy: direct
```

## 校验样例说明

公众号主机以完整域名收录，子域须另有规则才会命中。

| 目标 | 本集合的预期结果 |
| --- | --- |
| `mp.weixin.qq.com` | 命中 `domain,mp.weixin.qq.com` |
| `sub.mp.weixin.qq.com` | 不命中，交由其他规则处理 |

完整正反例见上方测试样例。在仓库根目录运行 `python3 scripts/validate_rules.py` 可检查规则及样例。实际出口还取决于主配置和其他分流规则。

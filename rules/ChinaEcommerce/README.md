# ChinaEcommerce（电商与出行）

## 用途与适用策略

覆盖京东、拼多多、美团、携程、滴滴、12306 和快递服务。建议使用 `direct`，命中时使用直连。

**订阅文件**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/ChinaEcommerce/ChinaEcommerce.yaml
```

**测试样例**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/ChinaEcommerce/cases.yaml
```

[全部规则集](../../README.md#规则集)

## 来源与编写原则

本项目按 FLUXA Core 的远程规则格式独立维护。`jd.com`、`ke.com` 和 `zto.com` 等缩写限定后缀。淘宝和天猫见 [Alibaba](../Alibaba/README.md)。

## 主配置接入示例

将下列片段放入主配置。已有 `rule-providers` 时只追加以 `- name` 开头的列表项，保持缩进。

```yaml
rule-providers:
  - name: ChinaEcommerce
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/ChinaEcommerce/ChinaEcommerce.yaml
    policy: direct
```

## 校验样例说明

京东的短标签不会跨后缀匹配。

| 目标 | 本集合的预期结果 |
| --- | --- |
| `www.jd.com` | 命中 `domain-suffix,jd.com` |
| `jd.co.uk` | 不命中，交由其他规则处理 |

完整正反例见上方测试样例。在仓库根目录运行 `python3 scripts/validate_rules.py` 可检查规则及样例。实际出口还取决于主配置和其他分流规则。

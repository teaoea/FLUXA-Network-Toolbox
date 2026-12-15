# Alibaba（阿里系）

## 用途与适用策略

覆盖淘宝、天猫、支付宝、阿里云、钉钉、高德、优酷、夸克与饿了么。建议使用 `direct`，命中时使用直连。

**订阅文件**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Alibaba/Alibaba.yaml
```

**测试样例**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Alibaba/cases.yaml
```

[全部规则集](../../README.md#规则集)

## 来源与编写原则

本项目按 FLUXA Core 的远程规则格式独立维护。品牌词可跨受支持后缀匹配。`ele.me` 和 `quark.cn` 限定后缀，避免同名服务一并直连。

## 主配置接入示例

将下列片段放入主配置。已有 `rule-providers` 时只追加以 `- name` 开头的列表项，保持缩进。

```yaml
rule-providers:
  - name: Alibaba
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Alibaba/Alibaba.yaml
    policy: direct
```

## 校验样例说明

夸克只收录 `quark.cn` 及其子域。

| 目标 | 本集合的预期结果 |
| --- | --- |
| `pan.quark.cn` | 命中 `domain-suffix,quark.cn` |
| `quark.com` | 不命中，交由其他规则处理 |

完整正反例见上方测试样例。在仓库根目录运行 `python3 scripts/validate_rules.py` 可检查规则及样例。实际出口还取决于主配置和其他分流规则。

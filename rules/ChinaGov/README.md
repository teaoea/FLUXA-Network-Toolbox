# ChinaGov（政务与教育）

## 用途与适用策略

覆盖政务、税务、高校、科研院所、运营商和公共服务。建议使用 `direct`，命中时使用直连。

**订阅文件**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/ChinaGov/ChinaGov.yaml
```

**测试样例**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/ChinaGov/cases.yaml
```

[全部规则集](../../README.md#规则集)

## 来源与编写原则

本项目按 FLUXA Core 的远程规则格式独立维护。按后缀覆盖 `gov.cn`、`edu.cn` 和 `ac.cn` 下的各级机构。其他公共服务单列，`weather.com.cn` 等限定后缀。

## 主配置接入示例

将下列片段放入主配置。已有 `rule-providers` 时只追加以 `- name` 开头的列表项，保持缩进。

```yaml
rule-providers:
  - name: ChinaGov
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/ChinaGov/ChinaGov.yaml
    policy: direct
```

## 校验样例说明

前者位于 `gov.cn` 下，后者的顶级域为 `gov`。

| 目标 | 本集合的预期结果 |
| --- | --- |
| `etax.chinatax.gov.cn` | 命中 `domain-suffix,gov.cn` |
| `www.usa.gov` | 不命中，交由其他规则处理 |

完整正反例见上方测试样例。在仓库根目录运行 `python3 scripts/validate_rules.py` 可检查规则及样例。实际出口还取决于主配置和其他分流规则。

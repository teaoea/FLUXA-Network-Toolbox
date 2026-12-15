# direct（常用直连）

## 用途与适用策略

覆盖局域网、.cn 域名、国内服务、公共 DNS 和连通性检测。建议使用 `direct`，命中时使用直连。

**订阅文件**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/direct/direct.yaml
```

**测试样例**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/direct/cases.yaml
```

[全部规则集](../../README.md#规则集)

## 来源与编写原则

本项目按 FLUXA Core 的远程规则格式独立维护。全局范围较广，包含本地及保留网段、`domain-suffix,cn` 和 `geoip,CN`。如只需单个服务直连，优先选专项集合。

## 主配置接入示例

将下列片段放入主配置。已有 `rule-providers` 时只追加以 `- name` 开头的列表项，保持缩进。

```yaml
rule-providers:
  - name: direct
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/direct/direct.yaml
    policy: direct
```

## 校验样例说明

公共 DNS 使用完整主机名，不扩展到下级域名。

| 目标 | 本集合的预期结果 |
| --- | --- |
| `doh.pub` | 命中 `domain,doh.pub` |
| `sub.doh.pub` | 不命中，交由其他规则处理 |

完整正反例见上方测试样例。在仓库根目录运行 `python3 scripts/validate_rules.py` 可检查规则及样例。实际出口还取决于主配置和其他分流规则。

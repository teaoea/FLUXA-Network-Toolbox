# ChinaTech（科技与 AI）

## 用途与适用策略

覆盖华为、小米、WPS、Gitee、DeepSeek、Kimi 等国内服务。建议使用 `direct`，命中时使用直连。

**订阅文件**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/ChinaTech/ChinaTech.yaml
```

**测试样例**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/ChinaTech/cases.yaml
```

[全部规则集](../../README.md#规则集)

## 来源与编写原则

本项目按 FLUXA Core 的远程规则格式独立维护。品牌关键词覆盖同名注册域，`honor.com` 和 `115.com` 采用限定后缀，避免泛化英文词和数字。

## 主配置接入示例

将下列片段放入主配置。已有 `rule-providers` 时只追加以 `- name` 开头的列表项，保持缩进。

```yaml
rule-providers:
  - name: ChinaTech
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/ChinaTech/ChinaTech.yaml
    policy: direct
```

## 校验样例说明

`huawei` 前多出的字符会改变注册域标签。

| 目标 | 本集合的预期结果 |
| --- | --- |
| `www.huawei.com` | 命中 `domain-keyword,huawei` |
| `myhuawei.com` | 不命中，交由其他规则处理 |

完整正反例见上方测试样例。在仓库根目录运行 `python3 scripts/validate_rules.py` 可检查规则及样例。实际出口还取决于主配置和其他分流规则。

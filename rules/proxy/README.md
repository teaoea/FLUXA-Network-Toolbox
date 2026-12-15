# proxy（常用代理）

## 用途与适用策略

覆盖Google、YouTube、AI 服务、代码托管、社交与流媒体。建议使用 `proxy`，命中时通过配置的代理目标转发。请将 `proxy` 换成主配置中实际可用的节点或策略组名称。

**订阅文件**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/proxy/proxy.yaml
```

**测试样例**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/proxy/cases.yaml
```

[全部规则集](../../README.md#规则集)

## 来源与编写原则

本项目按 FLUXA Core 的远程规则格式独立维护。Google 使用关键词跨后缀匹配，`github.io` 等托管域按后缀覆盖，另含 Telegram 的部分 IP 网段。

## 主配置接入示例

将下列片段放入主配置。已有 `rule-providers` 时只追加以 `- name` 开头的列表项，保持缩进。

```yaml
rule-providers:
  - name: proxy
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/proxy/proxy.yaml
    policy: proxy
```

## 校验样例说明

短链只匹配指定主机，不包含其子域。

| 目标 | 本集合的预期结果 |
| --- | --- |
| `youtu.be` | 命中 `domain,youtu.be` |
| `sub.youtu.be` | 不命中，交由其他规则处理 |

完整正反例见上方测试样例。在仓库根目录运行 `python3 scripts/validate_rules.py` 可检查规则及样例。实际出口还取决于主配置和其他分流规则。

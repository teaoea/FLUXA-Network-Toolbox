# ChinaMedia（影音与社区）

## 用途与适用策略

覆盖爱奇艺、芒果 TV、斗鱼、微博、知乎、豆瓣与游戏社区。建议使用 `direct`，命中时使用直连。

**订阅文件**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/ChinaMedia/ChinaMedia.yaml
```

**测试样例**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/ChinaMedia/cases.yaml
```

[全部规则集](../../README.md#规则集)

## 来源与编写原则

本项目按 FLUXA Core 的远程规则格式独立维护。`qingting.fm`、`lizhi.fm`、`qy.net` 等限定后缀。B 站、抖音和优酷分别见 [Bilibili](../Bilibili/README.md)、[ByteDance](../ByteDance/README.md) 和 [Alibaba](../Alibaba/README.md)。

## 主配置接入示例

将下列片段放入主配置。已有 `rule-providers` 时只追加以 `- name` 开头的列表项，保持缩进。

```yaml
rule-providers:
  - name: ChinaMedia
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/ChinaMedia/ChinaMedia.yaml
    policy: direct
```

## 校验样例说明

`iqiyi` 必须是完整标签，不匹配仅包含它的词。

| 目标 | 本集合的预期结果 |
| --- | --- |
| `www.iqiyi.com` | 命中 `domain-keyword,iqiyi` |
| `myiqiyi.com` | 不命中，交由其他规则处理 |

完整正反例见上方测试样例。在仓库根目录运行 `python3 scripts/validate_rules.py` 可检查规则及样例。实际出口还取决于主配置和其他分流规则。

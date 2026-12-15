# Bilibili（哔哩哔哩）

## 用途与适用策略

覆盖B 站视频、直播、图片、游戏、漫画和短链。建议使用 `direct`，命中时使用直连。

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

本项目按 FLUXA Core 的远程规则格式独立维护。视频和静态资源使用关键词，`im9.com` 限定后缀。单独调整本集合会影响多个 B 站业务。

## 主配置接入示例

将下列片段放入主配置。已有 `rule-providers` 时只追加以 `- name` 开头的列表项，保持缩进。

```yaml
rule-providers:
  - name: Bilibili
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Bilibili/Bilibili.yaml
    policy: direct
```

## 校验样例说明

短链使用精确主机规则，不向下扩展。

| 目标 | 本集合的预期结果 |
| --- | --- |
| `b23.tv` | 命中 `domain,b23.tv` |
| `sub.b23.tv` | 不命中，交由其他规则处理 |

完整正反例见上方测试样例。在仓库根目录运行 `python3 scripts/validate_rules.py` 可检查规则及样例。实际出口还取决于主配置和其他分流规则。

# NetEase（网易系）

## 用途与适用策略

覆盖网易门户、邮箱、网易云音乐、有道和 LOFTER。建议使用 `direct`，命中时使用直连。

**订阅文件**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/NetEase/NetEase.yaml
```

**测试样例**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/NetEase/cases.yaml
```

[全部规则集](../../README.md#规则集)

## 来源与编写原则

本项目按 FLUXA Core 的远程规则格式独立维护。`netease` 等品牌使用关键词。数字域名限定在 `163.com`、`126.com`、`126.net` 和 `127.net`。

## 主配置接入示例

将下列片段放入主配置。已有 `rule-providers` 时只追加以 `- name` 开头的列表项，保持缩进。

```yaml
rule-providers:
  - name: NetEase
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/NetEase/NetEase.yaml
    policy: direct
```

## 校验样例说明

`163.com` 包含音乐子域，`163.org` 不在该范围内。

| 目标 | 本集合的预期结果 |
| --- | --- |
| `music.163.com` | 命中 `domain-suffix,163.com` |
| `163.org` | 不命中，交由其他规则处理 |

完整正反例见上方测试样例。在仓库根目录运行 `python3 scripts/validate_rules.py` 可检查规则及样例。实际出口还取决于主配置和其他分流规则。

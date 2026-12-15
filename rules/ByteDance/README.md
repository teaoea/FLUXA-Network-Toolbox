# ByteDance（字节跳动）

## 用途与适用策略

覆盖抖音、今日头条、西瓜视频、飞书、火山引擎、豆包和剪映。建议使用 `direct`，命中时使用直连。

**订阅文件**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/ByteDance/ByteDance.yaml
```

**测试样例**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/ByteDance/cases.yaml
```

[全部规则集](../../README.md#规则集)

## 来源与编写原则

本项目按 FLUXA Core 的远程规则格式独立维护。使用品牌与资源域关键词覆盖国内业务。没有按企业归属将 TikTok 一并纳入。

## 主配置接入示例

将下列片段放入主配置。已有 `rule-providers` 时只追加以 `- name` 开头的列表项，保持缩进。

```yaml
rule-providers:
  - name: ByteDance
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/ByteDance/ByteDance.yaml
    policy: direct
```

## 校验样例说明

抖音的关键词是 `douyin`，海外站点使用不同的注册域。

| 目标 | 本集合的预期结果 |
| --- | --- |
| `www.douyin.com` | 命中 `domain-keyword,douyin` |
| `tiktok.com` | 不命中，交由其他规则处理 |

完整正反例见上方测试样例。在仓库根目录运行 `python3 scripts/validate_rules.py` 可检查规则及样例。实际出口还取决于主配置和其他分流规则。

# Tencent（腾讯系）

## 用途与适用策略

覆盖QQ、腾讯云、腾讯视频、QQ 音乐、腾讯会议与 DNSPod。建议使用 `direct`，命中时使用直连。

**订阅文件**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Tencent/Tencent.yaml
```

**测试样例**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Tencent/cases.yaml
```

[全部规则集](../../README.md#规则集)

## 来源与编写原则

本项目按 FLUXA Core 的远程规则格式独立维护。`qq` 等关键词覆盖相关子域，`myapp.com` 限定后缀。只希望微信直连时可改选 [WeChat](../WeChat/README.md)。

## 主配置接入示例

将下列片段放入主配置。已有 `rule-providers` 时只追加以 `- name` 开头的列表项，保持缩进。

```yaml
rule-providers:
  - name: Tencent
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Tencent/Tencent.yaml
    policy: direct
```

## 校验样例说明

公共 DNS 端点采用精确主机规则。

| 目标 | 本集合的预期结果 |
| --- | --- |
| `doh.pub` | 命中 `domain,doh.pub` |
| `sub.doh.pub` | 不命中，交由其他规则处理 |

完整正反例见上方测试样例。在仓库根目录运行 `python3 scripts/validate_rules.py` 可检查规则及样例。实际出口还取决于主配置和其他分流规则。

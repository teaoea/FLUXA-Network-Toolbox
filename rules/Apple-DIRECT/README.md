# Apple-DIRECT（苹果推荐直连规则集）

## 用途与适用策略

建议使用 `direct` 直连系统更新、App Store 下载、静态资源、云上贵州 iCloud、时间同步、联网检测、APNs 推送和部分定位服务。注意 `17.0.0.0/8` 会覆盖整个网段，单凭 IP 无法区分具体服务。

**订阅文件**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Apple-DIRECT/Apple-DIRECT.yaml
```

**测试样例**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Apple-DIRECT/cases.yaml
```

[全部规则集](../../README.md#规则集)

## 来源与编写原则

本项目按 FLUXA Core 的远程规则格式独立维护。系统服务用精确主机名，例如 `time.apple.com`。`cdn-apple`、`mzstatic` 等关键词覆盖静态资源，`apple.com.cn`、`icloud.com.cn` 和 `push.apple.com` 按后缀匹配。定位服务只包含列出的主机及后缀。Apple News 和 Apple TV 的相关主机见 [Apple-PROXY](../Apple-PROXY/README.md)。

## 主配置接入示例

两组同时使用时，建议先列出代理服务，再列出范围较广的直连规则。将 `proxy` 换成实际节点或策略组名称。主配置中已有 `rule-providers` 时只追加列表项。

```yaml
rule-providers:
  - name: Apple-PROXY
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Apple-PROXY/Apple-PROXY.yaml
    policy: proxy
  - name: Apple-DIRECT
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Apple-DIRECT/Apple-DIRECT.yaml
    policy: direct
```

## 校验样例说明

| 目标 | 本集合的预期结果 |
| --- | --- |
| `updates.cdn-apple.com` | 命中 `domain-keyword,cdn-apple` |
| `www.icloud.com.cn` | 命中 `domain-suffix,icloud.com.cn` |
| `17.57.144.2` | 位于 `17.0.0.0/8` 内，命中 |
| `18.0.0.1` | 在上述网段之外，不命中 |
| `apple.news` | 不命中，本集合不包含新闻域名 |

完整正反例见上方测试样例。在仓库根目录运行 `python3 scripts/validate_rules.py` 可检查规则及样例。

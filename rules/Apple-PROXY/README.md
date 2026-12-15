# Apple-PROXY（苹果推荐代理规则集）

## 用途与适用策略

建议使用 `proxy` 转发 Apple News、Apple TV、播客、图书、TestFlight、iCloud 专用代理、Siri 和搜索建议的相关请求。是否可用仍取决于账号、地区和服务端条件。

**订阅文件**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Apple-PROXY/Apple-PROXY.yaml
```

**测试样例**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Apple-PROXY/cases.yaml
```

[全部规则集](../../README.md#规则集)

## 来源与编写原则

本项目按 FLUXA Core 的远程规则格式独立维护。按服务选择主机和子域，避免将整个 `apple.com` 交给代理。`smoot.apple.com`、CloudKit 与 MapKit 的服务域使用后缀匹配，Shazam 使用关键词。系统更新与国内 iCloud 相关主机见 [Apple-DIRECT](../Apple-DIRECT/README.md)。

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
| `c.apple.news` | 命中 `domain-suffix,apple.news` |
| `api-glb-sea.smoot.apple.com` | 命中 `domain-suffix,smoot.apple.com` |
| `gspe1-ssl.ls.apple.com` | 命中同名精确主机规则 |
| `myshazam.com` | 注册域标签与 `shazam` 不同，不命中 |
| `swcdn.apple.com` | 软件分发主机未列入代理范围，不命中 |

完整正反例见上方测试样例。在仓库根目录运行 `python3 scripts/validate_rules.py` 可检查规则及样例。

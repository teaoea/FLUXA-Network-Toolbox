# direct（常用直连规则集）

## 用途与适用策略

- **用途**：覆盖局域网/本机保留地址、`.cn` 顶级域、常用公共 DNS / NTP / 连通性检测主机、中国大陆主流互联网与云服务，以及 `geoip,CN`。
- **适用策略**：`direct`
- **订阅文件**：`rules/direct/direct.yaml`
- **测试样例**：`rules/direct/cases.yaml`

## 来源与编写原则

- **优先 `domain-keyword` 与 `domain`**：
  - 同一品牌或服务在受支持后缀下归属一致时，优先使用 `domain-keyword` 覆盖其注册域及各级子域。
  - 仅需匹配单个主机时（如 `doh.pub`、`captive.apple.com`、`time.apple.com`），使用 `domain`。
  - 仅在必要场景使用 `domain-suffix`：局域网保留后缀（`localhost`、`local`、`lan`、`home.arpa`、`internal`）、全量 `.cn`（`cn`），以及跨后缀存在不同归属的短标签（`jd.com`、`163.com`、`126.com`、`126.net`）。
- **GeoIP 兼容说明**：末尾包含 `geoip,CN`。当用户未在主配置中启用 GeoIP 时，Core 会自动忽略该条目，不影响其余规则加载。

## 主配置接入示例

```yaml
rule-providers:
  - name: direct
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/direct/direct.yaml
    policy: direct
```

## 校验样例说明

完整自动化正反例见 `cases.yaml`，覆盖：
- **应命中**：`baidu.com`、`api.baidu.com.cn`、`api.bilibili.tv`、`dns.alidns.com`、`captive.apple.com`、`router.home.arpa`、`mirrors.tuna.tsinghua.edu.cn`、`item.jd.com`、`192.168.1.1`、`fe80::1`。
- **不应命中**：`mybaidu.com`（相似标签）、`baidu.other.com`（非注册标签位置）、`baidu.invalid` / `bilibili.ai`（非白名单后缀）、`sub.doh.pub` / `www.apple.com`（精确主机不外溢）、`jd.co.uk`（不同归属的同名域）、`google.com`、`1.1.1.1`。

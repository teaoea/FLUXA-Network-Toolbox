# LAN（局域网与私有地址直连规则集）

覆盖 RFC 1918 / RFC 4193 / CGNAT / 本地回环与链路本地 IP 网段及常见内网域名后缀，确保路由器、NAS、打印机与局域网服务始终直连。

订阅地址：

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/LAN/LAN.yaml
```

测试样例：

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/LAN/cases.yaml
```

## 用途与适用策略

- **覆盖服务**：IPv4/IPv6 本地回环、RFC 1918 私有网段、CGNAT（`100.64.0.0/10`）、链路本地地址以及 `home.arpa`、`lan`、`local`、`internal` 等局域网域名。
- **明确排除**：不包含公网域名与公网 IP 段。
- **推荐策略**：`direct`。
- **主文件与样例**：[LAN.yaml](LAN.yaml) · [cases.yaml](cases.yaml)

## 来源与编写原则

- **来源**：本项目自维护，基于 FLUXA Core 远程规则集规范整理。
- **规则选择**：严格按 IANA 私有地址规范与 RFC 8375 编写；建议置于所有代理规则集之前。

## 主配置接入示例

将以下片段加入主配置的 `rule-providers`（如已有同名配置项，追加列表项即可）：

```yaml
rule-providers:
  - name: LAN
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/LAN/LAN.yaml
    policy: direct
```

## 校验样例说明

以下样例摘自 [cases.yaml](cases.yaml)：`nas.local`、`192.168.1.1` 与 `fd00::1` 应命中；相邻公网地址 `172.32.0.1`、`192.169.0.1` 与 `100.128.0.1` 不应命中。

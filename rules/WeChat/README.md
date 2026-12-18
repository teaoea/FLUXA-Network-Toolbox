# WeChat（微信与企业微信）

## 用途与适用策略

覆盖微信、企业微信、微信支付、小程序、公众号、视频号、头像图片资源及微信直连 IP 网段。建议使用 `direct`，命中时使用直连。

**订阅文件**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/WeChat/WeChat.yaml
```

**测试样例**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/WeChat/cases.yaml
```

[全部规则集](../../README.md#规则集)

## 来源与编写原则

本项目按 FLUXA Core 的远程规则格式独立维护。

- 微信与企业微信独立品牌域（如 `wechat`、`weixin`、`wechatpay`、`tenpay`、`servicewechat` 等）采用 `domain-keyword` 跨后缀覆盖。
- `qq.com`、`gtimg.com` 等腾讯主域下仅收录微信和企业微信相关子域后缀（如 `weixin.qq.com`、`wx.qq.com`、`wxwork.qq.com`、`wxs.qq.com`）与必要的辅助主机，不扩大到整个 `qq.com`。若同时订阅 [Tencent](../Tencent/README.md)，其他 QQ 主机也会命中该集合。
- 微信客户端长短连接和媒体传输经常通过 HTTPDNS 直接连 IP，且海外/港澳台及新加坡接入节点容易被 GeoIP 判为非中国大陆，因此补充常用直连 `ip-cidr` 与官方 HTTPDNS 地址。

## 主配置接入示例

将下列片段放入主配置。已有 `rule-providers` 时只追加以 `- name` 开头的列表项，保持缩进。

```yaml
rule-providers:
  - name: WeChat
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/WeChat/WeChat.yaml
    policy: direct
```

## 校验样例说明

`weixin.qq.com` 及 `wxwork.qq.com` 按子域后缀收录，`qq.com` 下其他无关业务不命中；IP 仅覆盖列出的网段边界。

| 目标 | 本集合的预期结果 |
| --- | --- |
| `i.work.weixin.qq.com` | 命中 `domain-suffix,weixin.qq.com` |
| `101.32.104.4` | 命中 `ip-cidr,101.32.104.0/21` |
| `im.qq.com` | 不命中，交由其他规则处理 |
| `101.32.112.1` | 不命中，位于 `101.32.104.0/21` 网段之外 |

完整正反例见上方测试样例。在仓库根目录运行 `python3 scripts/validate_rules.py` 可检查规则及样例。实际出口还取决于主配置和其他分流规则。

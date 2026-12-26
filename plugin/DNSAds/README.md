# DNS 去广告

在 FLUXA 解析域名时拦截广告和跟踪主机。合并 anti-AD、EasyList 和 EasyList China，提供本机查询、自定义放行与拦截。**需要支持 `dns.sources` 的 App 和 Core，无需 HTTPS 解密。** 更新插件时，App 会下载下列四份公开列表。

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/DNSAds/DNSAds.plugin.yaml
```

## 使用方式

1. 在插件页添加订阅并启用，应用配置。让设备使用 FLUXA 的 DNS 解析器，例如启动 VPN 并开启 DNS 接管。
2. 在插件详情中点 **管理 DNS 去广告**。输入完整域名，点 **查询**，即可查看当前插件的本地裁决、匹配规则与来源。无需打开网站。
3. 若误拦，点 **放行**。若要额外屏蔽一个主机，点 **拦截**。点 **恢复默认** 或移除名单条目即可撤销。设置从下一次解析起生效，其他插件仍可独立拒绝该域名。

## 受影响域名

| 规则来源 | DNS 处理方式 |
| --- | --- |
| [内置清单](DNSAds.plugin.yaml) | 与 [Reject-Ads](../../rules/Reject-Ads/README.md) 同步的 41 个精确域名 |
| [anti-AD](https://github.com/privacy-protection-tools/anti-AD) | 使用上游域名表，按主机全名匹配 |
| [anti-AD 放行表](https://github.com/privacy-protection-tools/dead-horse/blob/master/anti-ad-white-list.txt) | 精确放行可能影响业务的主机 |
| [EasyList](https://easylist.to/) 和 [EasyList China](https://easylist.to/pages/other-supplementary-filter-lists-and-easylist-variants.html) | 提取无条件整域规则和整域例外，匹配该域名及其子域 |

同一插件内，自定义完整域名优先，其次是订阅放行，最后是订阅与内置拦截。忽略大小写和结尾的根点。EasyList 的 `||ads.example.org^` 会拦截 `cdn.ads.example.org`，保留 `notads.example.org`。`@@||safe.ads.example.org^` 放行对应子树。相同拦截规则只计算一次，同名后缀规则覆盖精确匹配。管理页展示载入的拦截规则数，实际结果还取决于放行项和自定义名单。

## 启用条件与 HTTPS 解密需求

使用配套版本的 App、网络扩展和 Core。DNS 拦截本身无需开启脚本、复写或解密，也不需要安装证书。打开本机管理页需要活动内核和可用的网页脚本。iOS 从插件详情弹出 Safari，macOS 使用 Safari。只绑定一个回环地址。

## 处理范围与隐私说明

App 在安装或更新时读取 [订阅声明](DNSAds.plugin.yaml) 中的公开列表。列表站点会看到下载请求及来源 IP。下载的文本只作为过滤数据处理，不执行其中的代码。列表无法下载或候选校验失败时，已生效的版本保持不变。数据来源与权利说明见[第三方声明](../../licence/THIRD_PARTY_NOTICES.md#dns-去广告)。

Core 在配置加载阶段建立索引。匹配时在本机返回 `NXDOMAIN`，不向上游发出该查询，也不为它分配 Fake-IP。未命中时继续原有解析流程。

[管理脚本](dns.js) 仅在打开页面或操作名单时执行。查询按钮只检查输入的域名，不读取 DNS 历史，不发起外部请求。名单写到本插件 `$fluxa.storage` 的 `dns.overrides.v1` 键。清空此插件的持久化数据会移除自定义名单。

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/DNSAds/dns.js
```

## 已知限制

DNS 无法区分同一主机内的广告和业务路径。带请求条件、路径、通配符、正则或页面选择器的 EasyList 规则及例外无法在此层还原，均跳过。应用自带的加密 DNS、已有连接、客户端缓存和直连 IP 也可能绕过此插件。列表会更新，数量随版本变化。未验证真机广告展示效果。

## 停用方式

在插件页停用整个插件并应用配置。仅关闭管理按钮会保留 DNS 过滤。停用后新查询按原配置解析，既有缓存可能暂时影响结果。

## 回归样例

[离线样例](cases.yaml)覆盖内置精确域名与按钮地址。加载列表后可检查 `mobads.baidu.com` 和 `www.baidu.com`，分别预期拦截和放行。对于误拦域名，先查来源，再测试自定义放行和恢复默认。

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/DNSAds/cases.yaml
```

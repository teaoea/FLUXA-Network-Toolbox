# 微博去广告

## 概述

用于处理开屏、关注与推荐流、发现页和评论区推广，不处理个人资料查询。**需要 HTTPS 解密。** 开屏接口返回预设结果，信息流和评论列表按响应中的推广标记过滤。

**订阅文件**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/Weibo/Weibo.plugin.yaml
```

**测试样例**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/Weibo/cases.yaml
```

[全部插件](../../README.md#插件)

## 受影响域名

下表列出申请解密的主机及对应规则。请求是否被处理还取决于路径、方法和响应条件。

| 主机 | 对应功能 |
| --- | --- |
| `sdkapp.uve.weibo.com` | 开屏广告（SDK） |
| `wbapp.uve.weibo.com` | 开屏广告（拉取接口） |
| `api.weibo.cn` | 首页信息流广告、发现与搜索页广告卡片、评论区推广内容 |

## 启用条件与 HTTPS 解密需求

1. 在 FLUXA 的插件订阅入口添加上方地址，确认域名范围后启用插件和复写。
2. 主配置需开启 `mitm.enabled: true`。请确认设备已信任自己生成的 FLUXA 本地 CA，目标主机没有被 `exclude_hosts` 或 `bypass` 排除。

## 处理范围与隐私说明

插件使用声明式规则，根据 URL 和匹配条件处理请求或响应。没有 JavaScript、额外的数据上报或持久化操作。

## 已知限制

缓存素材、应用层加密内容和未解密的 HTTP/3 响应可能仍会显示推广。 下方离线样例用于核对规则行为，客户端实际效果需在目标版本上确认。

## 停用方式

在 FLUXA「策略」的插件列表中关闭「微博去广告」，重新连接并刷新相关页面。若曾出现异常，重复原操作，检查相关页面及个人资料查询是否正常。

## 回归样例

上方测试样例可在仓库根目录用 `python3 scripts/validate_plugins.py` 校验。

| 脱敏请求 | 预期结果 |
| --- | --- |
| `GET https://sdkapp.uve.weibo.com/interface/sdk/sdkad.php?a=1` | 命中「开屏广告（SDK）」，返回预设响应 |
| `GET https://api.weibo.cn/2/account/profile/basic` | 个人资料查询保持原样 |

[图标](icon.png)用于识别对应应用，详见[图标来源与商标说明](../../licence/THIRD_PARTY_NOTICES.md)。

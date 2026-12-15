# 小红书去广告

## 概述

用于处理开屏、发现页、搜索推广和广告素材，不处理笔记详情查询。**需要 HTTPS 解密。** 两个广告素材主机下所有路径都会被拦截。发现和搜索过滤针对标有推广信息的笔记。

**订阅文件**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/Xiaohongshu/Xiaohongshu.plugin.yaml
```

**测试样例**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/Xiaohongshu/cases.yaml
```

[全部插件](../../README.md#插件)

## 受影响域名

下表列出申请解密的主机及对应规则。请求是否被处理还取决于路径、方法和响应条件。

| 主机 | 对应功能 |
| --- | --- |
| `edith.xiaohongshu.com` | 开屏广告配置、首页发现流广告、搜索结果广告 |
| `ads-img-qc.xhscdn.com` | 独立广告素材拦截 |
| `ads-video-qc.xhscdn.com` | 独立广告素材拦截 |

## 启用条件与 HTTPS 解密需求

1. 在 FLUXA 的插件订阅入口添加上方地址，确认域名范围后启用插件和复写。
2. 主配置需开启 `mitm.enabled: true`。请确认设备已信任自己生成的 FLUXA 本地 CA，目标主机没有被 `exclude_hosts` 或 `bypass` 排除。

## 处理范围与隐私说明

插件使用声明式规则，根据 URL 和匹配条件处理请求或响应。没有 JavaScript、额外的数据上报或持久化操作。

## 已知限制

证书锁定、未解密的 HTTP/3 流量以及本地缓存可能影响效果。没有推广标记的内容可能保留。 下方离线样例用于核对规则行为，客户端实际效果需在目标版本上确认。

## 停用方式

在 FLUXA「策略」的插件列表中关闭「小红书去广告」，重新连接并刷新相关页面。若曾出现异常，重复原操作，检查相关页面及笔记详情查询是否正常。

## 回归样例

上方测试样例可在仓库根目录用 `python3 scripts/validate_plugins.py` 校验。

| 脱敏请求 | 预期结果 |
| --- | --- |
| `GET https://edith.xiaohongshu.com/api/sns/v2/system_service/splash_config` | 命中「开屏广告配置」，返回预设响应 |
| `GET https://edith.xiaohongshu.com/api/sns/v1/note/feed` | 笔记详情查询保持原样 |

[图标](icon.png)用于识别对应应用，详见[图标来源与商标说明](../../licence/THIRD_PARTY_NOTICES.md)。

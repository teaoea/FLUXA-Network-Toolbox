# X 去广告

## 概述

用于处理时间线、搜索和回复区推广以及曝光上报，不处理私信发送。**需要 HTTPS 解密。** 拦截推广曝光上报，并筛选时间线、搜索和详情响应中的推广条目。保留普通关注推荐和非推广系统卡片。

**订阅文件**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/X/X.plugin.yaml
```

**测试样例**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/X/cases.yaml
```

**配套脚本**（由插件自动引用）

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/X/x_response.js
```

[全部插件](../../README.md#插件)

## 受影响域名

下表列出申请解密的主机及对应规则。请求是否被处理还取决于路径、方法和响应条件。

| 主机 | 对应功能 |
| --- | --- |
| `api.x.com` | 推广曝光上报拦截、首页时间线推广推文、搜索结果推广推文、推文详情页回复区推广 |
| `x.com` | 推广曝光上报拦截、首页时间线推广推文、搜索结果推广推文、推文详情页回复区推广 |
| `api.twitter.com` | 推广曝光上报拦截、首页时间线推广推文、搜索结果推广推文、推文详情页回复区推广 |

## 启用条件与 HTTPS 解密需求

1. 在 FLUXA 的插件订阅入口添加上方地址，确认域名范围后启用插件和复写。
2. 主配置需开启 `mitm.enabled: true`。请确认设备已信任自己生成的 FLUXA 本地 CA，目标主机没有被 `exclude_hosts` 或 `bypass` 排除。

## 处理范围与隐私说明

- 声明式规则处理匹配请求的拦截或预设响应。
- `x_response.js` 在匹配的 JSON 响应上运行，仅根据接口结构移除明确的广告或推广条目。
- 脚本仅读取请求 URL 与响应正文，不读取凭据或请求头，无外部请求与持久化存储；解析失败或未命中广告项时返回空对象保留原响应。

## 已知限制

证书锁定、未解密的 HTTP/3 连接或 GraphQL 接口变化可能导致规则失效。 下方离线样例用于核对规则行为，客户端实际效果需在目标版本上确认。

## 停用方式

在 FLUXA「策略」的插件列表中关闭「X 去广告」，重新连接并刷新相关页面。若曾出现异常，重复原操作，检查相关页面及私信发送是否正常。

## 回归样例

上方测试样例可在仓库根目录用 `python3 scripts/validate_plugins.py` 校验。

| 脱敏请求 | 预期结果 |
| --- | --- |
| `POST https://api.x.com/1.1/promoted_content/log.json` | 命中「推广曝光上报拦截」，拦截请求 |
| `POST https://api.x.com/1.1/dm/new2.json` | 私信发送保持原样 |

[图标](icon.png)用于识别对应应用，详见[图标来源与商标说明](../../licence/THIRD_PARTY_NOTICES.md)。

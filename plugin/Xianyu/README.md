# 闲鱼去广告

## 概述

用于处理开屏、首页弹窗、信息流和搜索推广，不处理商品详情查询。**需要 HTTPS 解密。** 开屏与浮层接口返回预设结果，首页和搜索响应按广告标记过滤商品卡片。

**订阅文件**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/Xianyu/Xianyu.plugin.yaml
```

**测试样例**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/Xianyu/cases.yaml
```

**配套脚本**（由插件自动引用）

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/Xianyu/xianyu_response.js
```

[全部插件](../../README.md#插件)

## 受影响域名

下表列出申请解密的主机及对应规则。请求是否被处理还取决于路径、方法和响应条件。

| 主机 | 对应功能 |
| --- | --- |
| `g-acs.m.goofish.com` | 开屏广告、首页弹窗与浮层推广、首页信息流广告卡片、搜索结果推广商品 |
| `acs.m.goofish.com` | 开屏广告、首页弹窗与浮层推广、首页信息流广告卡片、搜索结果推广商品 |

## 启用条件与 HTTPS 解密需求

1. 在 FLUXA 的插件订阅入口添加上方地址，确认域名范围后启用插件和复写。
2. 主配置需开启 `mitm.enabled: true`。请确认设备已信任自己生成的 FLUXA 本地 CA，目标主机没有被 `exclude_hosts` 或 `bypass` 排除。

## 处理范围与隐私说明

- 声明式规则处理匹配请求的拦截或预设响应。
- `xianyu_response.js` 在匹配的 JSON 响应上运行，仅根据接口结构移除明确的广告或推广条目。
- 脚本仅读取请求 URL 与响应正文，不读取凭据或请求头，无外部请求与持久化存储；解析失败或未命中广告项时返回空对象保留原响应。

## 已知限制

独立长连接、未解密的 HTTP/3 流量及已经缓存的素材可能绕过本次处理。 下方离线样例用于核对规则行为，客户端实际效果需在目标版本上确认。

## 停用方式

在 FLUXA「策略」的插件列表中关闭「闲鱼去广告」，重新连接并刷新相关页面。若曾出现异常，重复原操作，检查相关页面及商品详情查询是否正常。

## 回归样例

上方测试样例可在仓库根目录用 `python3 scripts/validate_plugins.py` 校验。

| 脱敏请求 | 预期结果 |
| --- | --- |
| `GET https://g-acs.m.goofish.com/gw/mtop.taobao.idle.home.splash.get/1.0/` | 命中「开屏广告」，返回预设响应 |
| `POST https://acs.m.goofish.com/gw/mtop.taobao.idle.awesome.detail/1.0/` | 商品详情查询保持原样 |

[图标](icon.png)由本项目自绘（MIT），详见[图标来源与商标说明](../../licence/THIRD_PARTY_NOTICES.md)。

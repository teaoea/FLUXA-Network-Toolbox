# 淘宝去广告

## 概述

用于处理开屏、埋点追踪、首页弹窗和搜索推广，不处理订单创建。**需要 HTTPS 解密。** 两个 `adash` 主机下所有路径都会被拦截，可能影响非广告行为统计。搜索过滤针对响应中的推广商品。

**订阅文件**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/Taobao/Taobao.plugin.yaml
```

**测试样例**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/Taobao/cases.yaml
```

**配套脚本**（由插件自动引用）

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/Taobao/taobao_response.js
```

[全部插件](../../README.md#插件)

## 使用方式

1. 复制上方「订阅文件」代码块中的完整 HTTPS 链接。
2. 打开 FLUXA，进入「策略 → 插件」，新增插件订阅并粘贴该链接，下载完成后打开「淘宝去广告」开关。
3. 确认主配置已开启 HTTPS 解密并信任本机 CA，然后重新连接代理并冷启动淘宝应用，使新建请求命中规则。
4. **可配置项**（插件详情页「设置」区域原生控件，设置保存并应用后，从下一次匹配的请求生效）：

| 控件名称 | 是否必填 | 默认值 | 用途与填写示例 |
| --- | --- | --- | --- |
| 移除搜索推广商品 | 选填 | 开启（`true`） | 过滤搜索结果中的广告推广商品 |
| 屏蔽关键词 | 选填 | 空（`[]`） | 隐藏搜索结果中标题或店铺命中关键词的商品，例如添加 `拼团`。支持中英文逗号、换行分隔，忽略英文大小写 |
5. **验证步骤**：冷启动淘宝，刷新首页并搜索任意商品，再进入商品结算页确认。预期开屏与推广商品卡片减少，正常商品浏览与订单创建不受影响。

## 受影响域名

下表列出申请解密的主机及对应规则。请求是否被处理还取决于路径、方法和响应条件。

| 主机 | 对应功能 |
| --- | --- |
| `guide-acs.m.taobao.com` | 开屏广告、首页开屏与弹窗配置清理、搜索结果推广商品 |
| `acs.m.taobao.com` | 开屏广告、首页开屏与弹窗配置清理、搜索结果推广商品 |
| `adashxgc.ut.taobao.com` | 行为追踪与广告埋点拦截 |
| `adashx.m.taobao.com` | 行为追踪与广告埋点拦截 |

## 启用条件与 HTTPS 解密需求

1. 在 FLUXA 的插件订阅入口添加上方地址，确认域名范围后启用插件和复写。
2. 主配置需开启 `mitm.enabled: true`。请确认设备已信任自己生成的 FLUXA 本地 CA，目标主机没有被 `exclude_hosts` 或 `bypass` 排除。

## 处理范围与隐私说明

- 声明式规则处理匹配请求的拦截或预设响应。
- `taobao_response.js` 在匹配的 JSON 响应上运行，仅根据接口结构移除明确的广告或推广条目。
- 脚本仅读取请求 URL 与响应正文，不读取凭据或请求头，无外部请求与持久化存储；解析失败或未命中广告项时返回空对象保留原响应。

## 已知限制

通过独立长连接或未解密的 HTTP/3 传输时规则可能不生效。已缓存的开屏内容可能需要冷启动后再检查。 下方离线样例用于核对规则行为，客户端实际效果需在目标版本上确认。

## 停用方式

在 FLUXA「策略」的插件列表中关闭「淘宝去广告」，重新连接并刷新相关页面。若曾出现异常，重复原操作，检查相关页面及订单创建是否正常。

## 回归样例

上方测试样例可在仓库根目录用 `python3 scripts/validate_plugins.py` 校验。

| 脱敏请求 | 预期结果 |
| --- | --- |
| `GET https://guide-acs.m.taobao.com/gw/mtop.taobao.wireless.home.splash.awesome.get/1.0/` | 命中「开屏广告」，返回预设响应 |
| `POST https://trade-acs.m.taobao.com/gw/mtop.trade.order.build/4.0/` | 订单创建保持原样 |

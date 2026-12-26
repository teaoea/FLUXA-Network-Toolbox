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

**配套脚本**（由插件自动引用）

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/Weibo/weibo_response.js
```

[全部插件](../../README.md#插件)

## 使用方式

1. 复制上方「订阅文件」代码块中的完整 HTTPS 链接。
2. 打开 FLUXA，进入「策略 → 插件」，新增插件订阅并粘贴该链接，下载完成后打开「微博去广告」开关。
3. 确认主配置已开启 HTTPS 解密并信任本机 CA，然后重新连接代理并冷启动微博应用，使新建请求命中规则。
4. **可配置项**（插件详情页「设置」区域原生控件，设置保存并应用后，从下一次匹配的请求生效）：

| 控件名称 | 是否必填 | 默认值 | 用途与填写示例 |
| --- | --- | --- | --- |
| 移除发现与搜索推广 | 选填 | 开启（`true`） | 过滤发现页与搜索结果中的广告卡片 |
| 移除评论区推广 | 选填 | 开启（`true`） | 过滤微博评论区中的广告与推广内容 |
| 屏蔽关键词 | 选填 | 空（`[]`） | 隐藏信息流与发现页中正文或作者命中关键词的微博，例如添加 `抽奖`。支持中英文逗号、换行分隔，忽略英文大小写 |
5. **验证步骤**：冷启动微博，下拉刷新关注或推荐信息流，并打开任意微博评论区与个人主页。预期开屏与带推广标记的卡片减少，个人资料与正常内容加载保持正常。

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

- 声明式规则处理匹配请求的拦截或预设响应。
- `weibo_response.js` 在匹配的 JSON 响应上运行，仅根据接口结构移除明确的广告或推广条目。
- 脚本仅读取请求 URL 与响应正文，不读取凭据或请求头，无外部请求与持久化存储；解析失败或未命中广告项时返回空对象保留原响应。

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

# 知乎去广告

## 概述

基于 FLUXA Core 原生声明式复写能力，移除知乎客户端开屏广告、首页推荐流广告、问题回答列表广告及评论区推广，无需额外 JavaScript 脚本。

- **插件文件**：`plugin/Zhihu/Zhihu.plugin.yaml`
- **回归样例**：`plugin/Zhihu/cases.yaml`
- **订阅地址**：`https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/Zhihu/Zhihu.plugin.yaml`

## 受影响域名

仅申请以下单一业务接口域名，不涉及登录、支付及私信等域名：

- `api.zhihu.com`

## 启用条件与 HTTPS 解密需求

1. 主配置需开启 `mitm.enabled: true`，且未在主配置 `exclude_hosts` / `bypass` 中排除 `api.zhihu.com`。
2. 客户端需已安装并信任由 FLUXA 生成的本地 MitM CA 证书。

## 处理范围与隐私说明

- **纯声明式规则**：不包含任何 JS 脚本，不读取、记录或外传用户凭据与账号信息。
- 仅匹配开屏、推荐流、回答列表和评论区路径，保留普通回答、文章与评论条目。

## 已知限制

- 首次启用前已缓存的本地开屏广告需冷启动应用或等待过期后清除。
- 不处理回答正文内嵌的商品卡片或盐选专栏推荐。

## 停用方式

- 在 FLUXA 策略页的「插件」列表中关闭「知乎去广告」，或仅关闭其中单条复写规则，重新连接后生效。

## 回归样例

离线回归用例维护于 [cases.yaml](cases.yaml)，覆盖开屏拦截、首页推荐流广告清理、回答列表广告清理、评论区广告清理以及个人资料接口负例保护。

```bash
python3 scripts/validate_plugins.py
```

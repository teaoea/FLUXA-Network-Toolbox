# X 去广告

## 概述

基于 FLUXA Core 原生声明式复写能力，移除 X（原 Twitter）首页时间线、搜索时间线与推文详情页回复区中的推广推文（Promoted Tweets），并拦截推广曝光上报请求，无需额外 JavaScript 脚本。

- **插件文件**：`plugin/X/X.plugin.yaml`
- **回归样例**：`plugin/X/cases.yaml`
- **订阅地址**：`https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/X/X.plugin.yaml`

## 受影响域名

仅申请以下三个时间线与上报接口域名，不涉及登录认证、私信或媒体上传接口：

- `api.x.com`
- `x.com`
- `api.twitter.com`

## 启用条件与 HTTPS 解密需求

1. 主配置需开启 `mitm.enabled: true`，且未在主配置 `exclude_hosts` / `bypass` 中排除上述域名。
2. 客户端需已安装并信任由 FLUXA 生成的本地 MitM CA 证书。

## 处理范围与隐私说明

- **纯声明式规则**：不包含任何 JS 脚本，不读取、记录或外传 OAuth/Cookie 凭据、私信或发帖内容。
- 仅匹配 `HomeTimeline`、`HomeLatestTimeline`、`SearchTimeline`、`TweetDetail` 的 GraphQL 响应与推广日志上报接口，只删除携带明确 `promotedMetadata` 或 `Promoted` 注入标记的条目。

## 已知限制

- X 移动端部分版本可能启用证书锁定（Certificate Pinning）或 QUIC/HTTP3，此时 MitM 解密可能无法生效（Web 端与未锁定的客户端可正常生效）。
- 不移除关注推荐（Who to follow）或非推广类系统卡片。

## 停用方式

- 在 FLUXA 策略页的「插件」列表中关闭「X 去广告」，或仅关闭其中单条复写规则，重新连接后生效。

## 回归样例

离线回归用例维护于 [cases.yaml](cases.yaml)，覆盖推广上报拦截、首页时间线、搜索结果与推文详情页推广过滤，以及私信/发帖接口负例保护。

```bash
python3 scripts/validate_plugins.py
```

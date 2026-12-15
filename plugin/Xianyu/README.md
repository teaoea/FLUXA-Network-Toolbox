# 闲鱼去广告

## 概述

基于 FLUXA Core 原生声明式复写能力，移除闲鱼客户端开屏广告、首页弹窗浮层推广、信息流广告卡片及搜索结果推广商品，不涉及交易下单、聊一聊私信及支付接口，无需额外 JavaScript 脚本。

- **插件文件**：`plugin/Xianyu/Xianyu.plugin.yaml`
- **回归样例**：`plugin/Xianyu/cases.yaml`
- **订阅地址**：`https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/Xianyu/Xianyu.plugin.yaml`

## 受影响域名

仅申请以下两个闲鱼内容网关域名，不涉及登录、支付或聊天消息域名：

- `g-acs.m.goofish.com`
- `acs.m.goofish.com`

## 启用条件与 HTTPS 解密需求

1. 主配置需开启 `mitm.enabled: true`，且未在主配置 `exclude_hosts` / `bypass` 中排除上述域名。
2. 客户端需已安装并信任由 FLUXA 生成的本地 MitM CA 证书。

## 处理范围与隐私说明

- **纯声明式规则**：不包含任何 JS 脚本，不读取、记录或外传用户凭据、私信或订单信息。
- 仅在开屏、弹窗、首页刷新流与搜索结果接口执行规则，保留普通二手商品卡片。

## 已知限制

- 若闲鱼客户端通过自研长连接或 QUIC/HTTP3 通道传输，未走标准 HTTPS 时规则不会命中。
- 首次启用前已缓存的本地开屏素材需冷启动应用或等待过期。

## 停用方式

- 在 FLUXA 策略页的「插件」列表中关闭「闲鱼去广告」，或仅关闭其中单条复写规则，重新连接后生效。

## 回归样例

离线回归用例维护于 [cases.yaml](cases.yaml)，覆盖开屏广告、首页弹窗拦截、首页信息流与搜索推广商品过滤以及商品详情/下单接口负例保护。

```bash
python3 scripts/validate_plugins.py
```

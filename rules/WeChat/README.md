# WeChat（微信与企业微信专属直连规则集）

## 用途与适用策略

- **用途**：覆盖微信、企业微信、微信支付及常用静态图片/头像域名，便于在全局代理或自定义路由场景下单独保障微信直连。
- **适用策略**：`direct`
- **订阅文件**：`rules/WeChat/WeChat.yaml`
- **测试样例**：`rules/WeChat/cases.yaml`

## 来源与编写原则

- **来源**：本项目自维护，基于 FLUXA Core 远程规则集规范与 304 项受支持后缀白名单整理。
- **规则选择**：全部使用 `domain-keyword` 与精确 `domain`（不使用 `domain-suffix`），对挂在 `qq.com` 下的微信专用主机按精确 `domain` 收录，避免拉入无关站点。

## 主配置接入示例

```yaml
rule-providers:
  - name: WeChat
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/WeChat/WeChat.yaml
    policy: direct
```

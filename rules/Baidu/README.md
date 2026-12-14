# Baidu（百度系专属直连规则集）

## 用途与适用策略

- **用途**：覆盖百度搜索、百度网盘、百度地图、百度贴吧、百度智能云、文心一言及静态资源域名。
- **适用策略**：`direct`
- **订阅文件**：`rules/Baidu/Baidu.yaml`
- **测试样例**：`rules/Baidu/cases.yaml`

## 来源与编写原则

- **来源**：本项目自维护，基于 FLUXA Core 远程规则集规范与 304 项受支持后缀白名单整理。
- **规则选择**：全部使用 `domain-keyword`，不使用 `domain-suffix`。

## 主配置接入示例

```yaml
rule-providers:
  - name: Baidu
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Baidu/Baidu.yaml
    policy: direct
```

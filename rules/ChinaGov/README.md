# ChinaGov（中国政务、教育科研与公共服务专属直连规则集）

## 用途与适用策略

- **用途**：覆盖全国各级政府/税务/社保/医保/公安交管（`gov.cn`）、高校与教育网（`edu.cn`）、科研院所（`ac.cn`），以及 12306、学信网、国家电网、中国邮政、三大运营商与知网等非 `.gov.cn` 公共服务域名，避免政务办税、学籍认证等站点因代理出口异常而失败。
- **适用策略**：`direct`
- **订阅文件**：`rules/ChinaGov/ChinaGov.yaml`
- **测试样例**：`rules/ChinaGov/cases.yaml`

## 来源与编写原则

- **来源**：本项目自维护，基于 FLUXA Core 远程规则集规范与 304 项受支持后缀白名单整理。
- **规则选择**：
  - `gov.cn`、`edu.cn`、`ac.cn` 不在 Core 关键词后缀白名单内，且需完整覆盖各级政府/高校子域，因此采用 3 条 `domain-suffix` 统一覆盖；
  - 其余非 `.gov.cn` 公共服务优先使用 `domain-keyword`；对存在海外同名站点的标签（`csg.cn`、`ems.com.cn`、`weather.com.cn`、`189.cn`、`people.com.cn`）使用 `domain-suffix` 精确限定，避免误伤 `csg.com`、`ems.com`、`weather.com`、`people.com`。

## 主配置接入示例

```yaml
rule-providers:
  - name: ChinaGov
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/ChinaGov/ChinaGov.yaml
    policy: direct
```

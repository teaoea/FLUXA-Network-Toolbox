# 企业应用内容检查

[插件](EnterpriseGuard.plugin.yaml)适用于自有应用网关的专用 JSON 接口。它按正文决定是否继续处理请求。下列订阅是预定地址，本地示例使用保留域名，不会自动接管浏览器访问或其他应用。仅适合隔离测试，尚未发布或完成真实部署。

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/EnterpriseGuard/EnterpriseGuard.plugin.yaml
```

## 使用方式

发布后可在独立应用网关实例的插件订阅中添加上述地址，启用并刷新。可选输入“机密分类标记”填写非敏感分类代号，可按行输入多个标记，默认空列表。保存并应用后从下一次提交生效。此检查不使用脚本 HTTP 外发权限。向测试接口提交普通文本应放行，提交包含“企业机密”的文本应返回 403。内置策略固定，配置只增加标记。只在专用实例加载，当前插件接口不能自行识别透明网关入口。

## 受影响域名

仅 workspace.example.test 的四个 POST 接口和一个 GET 下载清单接口。上传和 AI 接收单字段 text。导航接收单字段 target，示例允许 docs.example.test 的简单路径，模拟钓鱼地址返回风险提示页，其他目标一律拒绝。API 只允许 list 操作且 limit 为 1 至 100 的整数。正常页面及其他路径不参与。

## 启用条件与 HTTPS 解密需求

不要求 HTTPS 解密或安装证书。示例用于隔离环境中自有应用已终止 TLS 后的内部 HTTP 消息，禁止通过未保护网络提交真实数据。需要宿主确实将请求和响应交给脚本引擎，并开启脚本。仅部署到普通透明路由网关不能保证触发。

## 处理范围与隐私说明

[提交检查](submit.js)识别 UTF-8 JSON 中的分类标记和部分手机号、邮箱格式，命中后在请求阶段返回本地拒绝响应。AI 使用阻断方式。每次拒绝生成事件编号，响应头 X-Policy-Event 与本地告警共用。告警包括时间、方法、路径、阶段、处置、原因和规则证据。异常 API 保留已知操作、整数 limit、额外字段数及允许范围。文本只记录分类、长度或标记序号，不记录原文、凭据、任意 URL 或身份。脚本无外部请求和独立存储。宿主需启用插件日志，容量不足会淘汰记录。宿主既有详细文件日志可能另外保存已缓冲报文。事件编号仅供关联，不能证明员工身份或保证防篡改。

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/EnterpriseGuard/submit.js
```

[下载检查](download.js)只接受企业扫描服务返回的 clean 清单和文件标识。恶意、未知或解析失败时拒绝发放清单。服务端必须独立验证下载权限和扫描结果。

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/EnterpriseGuard/download.js
```

## 已知限制

演示接口没有连接实际企业服务。只处理引擎交付的完整 JSON，未覆盖二进制、压缩包、流式接口、重定向或脚本执行失败时的旁路。不能代替服务端校验、恶意程序扫描或网站信誉库。固定规则可能误判或漏判。告警只在插件日志中显示。未验证真实网络和 App 订阅。

## 停用方式

关闭插件、刷新配置并重新提交合成测试数据，确认不再出现本插件的拒绝响应。

## 回归样例

见 [cases.yaml](cases.yaml)。同一上传路径提交公开资料应原样通过，企业机密应拒绝。另测风险提示、AI、API 与下载清单。

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/EnterpriseGuard/cases.yaml
```

/** @type {FluxaRequestHandler} */
(input) => {
  const ads = $fluxa.switch.name("去广告") ?? true;
  const path = input.url.split(/[?#]/, 1)[0];
  // 拦截开屏视频与开屏图片/动图后台预加载，分段下载也不返回素材。
  if (
    (/^http:\/\/upos-[a-z0-9-]+\.bilivideo\.com(?::80)?\/ssaxcode\//.test(path) && /-1-SPLASH(?:\.mp4)?$/.test(path)) ||
    /^https?:\/\/i[0-2]\.hdslb\.com(?::(?:80|443))?\/bfs\/splash\/.+$/.test(path)
  ) {
    if (!ads || input.method !== "GET") return {};
    return { response: { status: 204, headers: [{ name: "Cache-Control", value: "no-store" }] } };
  }
  if (path.includes("/x/v2/splash/")) {
    if (!ads || (input.method !== "GET" && input.method !== "POST")) return {};
    const data = { list: [], show: [], event_list: [] };
    if (!path.endsWith("/brand/list")) Object.assign(data, { keep_ids: [], max_time: 0 });
    // 延长冷/热启动开屏列表与展示接口的展示间隔，保留常规拉取周期方便关闭去广告后恢复。
    if (path.endsWith("/x/v2/splash/list") || path.endsWith("/x/v2/splash/show")) {
      Object.assign(data, { min_interval: 31536000, pull_interval: 900 });
    }
    return {
      response: {
        status: 200,
        headers: [
          { name: "Content-Type", value: "application/json; charset=utf-8" },
          { name: "Cache-Control", value: "no-store" },
        ],
        body: JSON.stringify({ code: 0, message: "0", ttl: 1, data }),
      },
    };
  }

  // 只协商服务端响应的帧编码，保持请求正文及其 grpc-encoding 原样。
  if (input.method !== "POST" || !input.headers.some(h =>
    h.name.toLowerCase() === "content-type" && /^application\/grpc(?:\+proto)?(?:;|$)/i.test(h.value))) return {};
  if (path.endsWith("/ViewProgress") || path.endsWith("/DmView")) {
    if (!($fluxa.switch.name("移除三连与关注浮层") ?? true)) return {};
  } else if (!ads && !$fluxa.switch.name("屏蔽直播内容") &&
      !["标题关键词屏蔽", "屏蔽 UP 主 UID", "屏蔽关键词"].some(k => $fluxa.input.name(k)?.length)) return {};
  const accept = "grpc-accept-encoding";
  const current = input.headers.find(h => h.name.toLowerCase() === accept);
  if (!current) return { headers: [...input.headers, {name: accept, value: "identity"}] };
  if (current.value === "identity") return {};
  return { headers: input.headers.map(h => h.name.toLowerCase() === accept ? { name: h.name, value: "identity" } : h) };
}

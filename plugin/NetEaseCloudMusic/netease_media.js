/** @type {FluxaRequestHandler} */
(input) => {
  const url = typeof input.url === "string" ? input.url : "";
  const path = url.split(/[?#]/)[0] || "";
  const dot = path.lastIndexOf(".");
  const ext = dot > path.lastIndexOf("/") ? path.slice(dot + 1).toLowerCase() : "";

  if (path.includes("://iadmusicmatvideo.music.126.net")) {
    /** @type {FluxaVideoFormat} */
    const fmt = ext === "m3u8" || ext === "mov" || ext === "webm" ? ext : "mp4";
    return { response: $fluxa.replace.video(fmt) };
  }

  /** @type {FluxaImageFormat} */
  let fmt = "gif";
  if (
    ext === "png" ||
    ext === "jpg" ||
    ext === "jpeg" ||
    ext === "webp" ||
    ext === "bmp" ||
    ext === "ico" ||
    ext === "svg"
  ) {
    fmt = ext;
  }
  return { response: $fluxa.replace.image(fmt) };
}

// capture_demo.js
// ikuuu.top 登录响应抓 Cookie（文件名保留 demo，QX/BoxJs 路径不变）
// 兼容 QX task_local / BoxJs 脚本执行 / Surge·Loon 重写环境，不依赖 this
const $ = (() => {
  const isQX = typeof $task !== "undefined" && typeof $prefs !== "undefined";
  const isHTTP =
    typeof $httpClient !== "undefined" && typeof $persistentStore !== "undefined";

  const prefs = {
    read(key) {
      if (isQX) return $prefs.valueForKey(key);
      if (isHTTP) return $persistentStore.read(key);
      return undefined;
    },
    write(key, value) {
      const text = value === undefined || value === null ? "" : String(value);
      if (isQX) return $prefs.setValueForKey(text, key);
      if (isHTTP) return $persistentStore.write(text, key);
      return false;
    }
  };

  const notify = (title, subtitle, body) => {
    if (typeof $notify !== "undefined") $notify(title, subtitle, body);
    else if (typeof $notification !== "undefined") $notification.post(title, subtitle, body);
  };

  return {
    prefs,
    notify,
    log: (...args) =>
      console.log(
        args
          .map((item) => (typeof item === "object" ? JSON.stringify(item) : String(item)))
          .join(" ")
      ),
    done: () => $done()
  };
})();

const cookieKey = "demo_cookie";

// 把 Set-Cookie（数组或逗号/换行拼接的字符串）拆成 [name, value]
function parseSetCookie(raw) {
  const list = Array.isArray(raw) ? raw : [raw];
  const pairs = [];
  list.forEach((item) => {
    if (!item) return;
    String(item)
      .split(/[\n,](?=\s*[^;,=\s]+=)/)
      .forEach((part) => {
        const first = part.split(";")[0].trim();
        const idx = first.indexOf("=");
        if (idx > 0) {
          pairs.push([first.slice(0, idx).trim(), first.slice(idx + 1).trim()]);
        }
      });
  });
  return pairs;
}

// Cookie 请求头格式（name=value; name=value）
function parseCookieString(raw) {
  const pairs = [];
  String(raw || "")
    .split(";")
    .forEach((part) => {
      const item = part.trim();
      const idx = item.indexOf("=");
      if (idx > 0) pairs.push([item.slice(0, idx).trim(), item.slice(idx + 1).trim()]);
    });
  return pairs;
}

// 兼容 SSPanel JSON 的 cookie 字段：字符串或 { name: value } 对象
function parseJsonCookie(value) {
  if (typeof value === "string") return parseCookieString(value);
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return Object.keys(value).map((name) => [name, String(value[name])]);
  }
  return [];
}

// 合并旧 Cookie 与新 Cookie，同名覆盖
function mergeCookies(base, pairs) {
  const map = {};
  String(base || "")
    .split(";")
    .forEach((part) => {
      const item = part.trim();
      const idx = item.indexOf("=");
      if (idx > 0) map[item.slice(0, idx).trim()] = item.slice(idx + 1).trim();
    });
  pairs.forEach(([name, value]) => {
    if (name) map[name] = value;
  });
  return Object.keys(map)
    .map((name) => `${name}=${map[name]}`)
    .join("; ");
}

(function capture() {
  try {
    const headers = ($response && $response.headers) || {};
    const setCookie = headers["Set-Cookie"] || headers["set-cookie"];
    let pairs = parseSetCookie(setCookie);

    // 部分 SSPanel 会把登录 Cookie 放在响应 JSON 的 cookie 字段
    if ($response && $response.body) {
      try {
        const body = JSON.parse($response.body);
        if (body && body.cookie !== undefined) {
          pairs = pairs.concat(parseJsonCookie(body.cookie));
        }
        if (body && body.data && body.data.cookie !== undefined) {
          pairs = pairs.concat(parseJsonCookie(body.data.cookie));
        }
      } catch (e) {
        // 非 JSON 响应，忽略
      }
    }

    if (pairs.length === 0) {
      $.log("未从登录响应中提取到 Cookie");
      return $.done();
    }

    const cookie = mergeCookies($.prefs.read(cookieKey), pairs);
    $.prefs.write(cookieKey, cookie);
    $.notify("Cookie 捕获成功", "ikuuu", "已合并 " + pairs.length + " 个 Cookie 字段");
    $.log("Cookie 已更新: " + pairs.map((p) => p[0]).join(","));
  } catch (e) {
    $.log("Cookie capture error: " + e.message);
  }
  $.done();
})();

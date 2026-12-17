// sign_demo.js
// ikuuu.top 定时签到（文件名保留 demo，QX/BoxJs 路径与 storage key 不变）
// 兼容 QX task_local / BoxJs 脚本执行 / Surge·Loon 环境，不依赖 this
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

  const http = {
    post(opts) {
      return new Promise((resolve, reject) => {
        if (isQX) {
          $task
            .fetch({
              url: opts.url,
              method: "POST",
              headers: opts.headers || {},
              body: opts.body || ""
            })
            .then(
              (resp) => resolve({ statusCode: resp.statusCode, body: resp.body }),
              (err) => reject(new Error((err && err.error) || String(err)))
            );
        } else if (isHTTP) {
          $httpClient.post(
            { url: opts.url, headers: opts.headers || {}, body: opts.body || "" },
            (err, resp, body) => {
              if (err) reject(new Error(String(err)));
              else
                resolve({
                  statusCode: (resp && (resp.status || resp.statusCode)) || 0,
                  body: body || ""
                });
            }
          );
        } else {
          reject(new Error("不支持的运行环境"));
        }
      });
    }
  };

  const notify = (title, subtitle, body) => {
    if (typeof $notify !== "undefined") $notify(title, subtitle, body);
    else if (typeof $notification !== "undefined") $notification.post(title, subtitle, body);
  };

  return {
    prefs,
    http,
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
const lastSignKey = "demo_last_sign";
const lastSignDateKey = "demo_last_sign_date";
const lastResultKey = "demo_last_result";
const notifyKey = "demo_notify";

const CHECKIN_URL = "https://ikuuu.top/user/checkin";
const USER_AGENT =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1";

function getTodayStr() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

// BoxJs 的布尔值可能以 "false" 字符串落盘
function isNotifyEnabled(value) {
  return !(value === false || value === "false" || value === 0 || value === "0");
}

function clip(text, len) {
  return String(text || "").slice(0, len);
}

(async () => {
  const cookie = $.prefs.read(cookieKey);
  const needNotify = isNotifyEnabled($.prefs.read(notifyKey) ?? true);
  const today = getTodayStr();
  const savedDate = $.prefs.read(lastSignDateKey);
  const now = new Date().toLocaleString("zh-CN");

  if (savedDate === today) {
    const msg = "今日已经签到，跳过执行";
    $.prefs.write(lastResultKey, "✅ 今日已签到");
    needNotify && $.notify("签到跳过", "ikuuu签到", msg);
    $.log(msg);
    return $.done();
  }

  if (!cookie) {
    const msg = "未获取 Cookie，请先登录 ikuuu.top 捕获";
    $.prefs.write(lastResultKey, "❌ 未签到：缺少 Cookie");
    needNotify && $.notify("签到失败", "ikuuu签到", msg);
    $.log(msg);
    return $.done();
  }

  try {
    const resp = await $.http.post({
      url: CHECKIN_URL,
      headers: {
        "Cookie": cookie,
        "User-Agent": USER_AGENT,
        "Referer": "https://ikuuu.top/user",
        "Origin": "https://ikuuu.top",
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: ""
    });

    const status = resp && resp.statusCode;
    const bodyText = clip(resp && resp.body, 2000);
    let data = {};
    try {
      data = JSON.parse(bodyText || "{}") || {};
    } catch (e) {
      data = {};
    }

    const ret = data.ret;
    const msg = clip(data.msg || "", 120);

    if (ret === 1 || ret === "1") {
      $.prefs.write(lastSignDateKey, today);
      $.prefs.write(lastSignKey, now);
      $.prefs.write(lastResultKey, "✅ 签到成功");
      needNotify && $.notify("✅ 签到成功", "ikuuu签到", msg || `上次签到：${now}`);
      $.log(`签到成功: ${msg || "ok"}`);
    } else if (/已经签到|已签到/.test(msg)) {
      $.prefs.write(lastSignDateKey, today);
      $.prefs.write(lastSignKey, now);
      $.prefs.write(lastResultKey, "✅ 今日已签到");
      needNotify && $.notify("签到跳过", "ikuuu签到", msg);
      $.log(msg);
    } else if (status === 302 || status === 401 || status === 403) {
      const reason = "Cookie 已失效，请重新登录";
      $.prefs.write(lastResultKey, `❌ 签到失败：${reason}`);
      needNotify && $.notify("❌ 签到失败", "ikuuu签到", reason);
      $.log(`${reason} (HTTP ${status})`);
    } else {
      const reason = msg || (status === 200 ? "返回内容无法解析" : `HTTP ${status}`);
      $.prefs.write(lastResultKey, `❌ 签到失败：${reason}`);
      needNotify && $.notify("❌ 签到失败", "ikuuu签到", reason);
      $.log(`签到失败: ${reason}`);
    }
  } catch (err) {
    $.prefs.write(lastResultKey, `⚠️ 异常：${err.message}`);
    needNotify && $.notify("⚠️ 签到异常", "ikuuu签到", err.message);
    $.log("Request error: " + err.message);
  }
  $.done();
})();

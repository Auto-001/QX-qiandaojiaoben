// sign_demo.js
const $ = this;
const cookieKey = "demo_cookie";
const lastSignKey = "demo_last_sign";
const lastSignDateKey = "demo_last_sign_date";
const lastResultKey = "demo_last_result";
const notifyKey = "demo_notify";

function getTodayStr() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

(async () => {
  const cookie = $.prefs.read(cookieKey);
  const needNotify = $.prefs.read(notifyKey) ?? true;
  const today = getTodayStr();
  const savedDate = $.prefs.read(lastSignDateKey);
  const now = new Date().toLocaleString("zh-CN");

  if (savedDate === today) {
    const msg = "今日已经签到，跳过执行";
    $.prefs.write(lastResultKey, "✅ 今日已签到");
    needNotify && $notify("签到跳过", "DemoSign", msg);
    $.log(msg);
    return $done();
  }

  if (!cookie) {
    const msg = "未获取 Cookie，请先登录站点捕获";
    $.prefs.write(lastResultKey, "❌ 未签到：缺少 Cookie");
    needNotify && $notify("签到失败", "DemoSign", msg);
    $.log(msg);
    return $done();
  }

  try {
    const resp = await $.http.post({
      url: "https://demo.example.com/signin",
      headers: {
        "Cookie": cookie,
        "User-Agent": "Mozilla/5.0"
      },
      body: ""
    });

    if (resp.statusCode === 200) {
      $.prefs.write(lastSignDateKey, today);
      $.prefs.write(lastSignKey, now);
      $.prefs.write(lastResultKey, "✅ 签到成功");
      const tip = `签到成功，返回：${resp.body.slice(0, 120)}`;
      needNotify && $notify("✅ 签到成功", "DemoSign", `上次签到：${now}`);
      $.log(tip);
    } else {
      $.prefs.write(lastResultKey, `❌ 失败，状态码：${resp.statusCode}`);
      needNotify && $notify("❌ 签到失败", "DemoSign", `状态码：${resp.statusCode}`);
      $.log(`Http status: ${resp.statusCode}`);
    }
  } catch (err) {
    $.prefs.write(lastResultKey, `⚠️ 异常：${err.message}`);
    needNotify && $notify("⚠️ 签到异常", "DemoSign", err.message);
    $.log("Request error: " + err.message);
  }
  $done();
})();

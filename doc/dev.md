# 开发文档
项目：QX-qiandaojiaoben
仓库：https://github.com/Auto-001/QX-qiandaojiaoben
分支：main
版本：v1.2.0

## 一、环境依赖
- Quantumult X：脚本运行载体，提供 `$`、`$.http`、`$.prefs`、`$notify`、`$request`、`$response`、`$done`
- BoxJs：chavy.boxjs.js，用于订阅加载、面板展示、配置存储可视化
- 网络：推荐 ghproxy 加速 raw 链接，规避 GitHub raw 访问慢问题

## 二、文件说明
### scripts/capture_demo.js
用途：拦截 ikuuu.top 登录响应（`/auth/login`），合并 `Set-Cookie`（含 SSPanel 响应里的 cookie 字段）后写入 `demo_cookie`。
依赖：QX 开启 MITM，域名 `ikuuu.top`。

### scripts/sign_demo.js
用途：ikuuu.top 签到主逻辑。
- 读取 `demo_cookie`，缺失直接失败退出
- 按本地日期 `demo_last_sign_date` 防重复签到
- POST `https://ikuuu.top/user/checkin`，携带 Cookie 与移动端 UA
- 解析返回 `ret/msg`，写入签到日期、时间、结果
- 通知开关 `demo_notify` 控制推送
- 日志输出

### boxjs/demo.task.json
用途：BoxJs 订阅描述文件。
- 定义面板配置项（Cookie、通知开关、只读状态）
- 定义手动执行按钮、cron 定时
- 版本号同步维护

## 三、完整源码列表
### capture_demo.js
```js
// capture_demo.js
// ikuuu.top 登录响应抓 Cookie（文件名保留 demo，QX/BoxJs 路径不变）
const $ = this;
const cookieKey = "demo_cookie";

// 把 Set-Cookie（数组或逗号/换行拼接的字符串）拆成 [name, value]
function parseSetCookie(raw) {
  const list = Array.isArray(raw) ? raw : [raw];
  const pairs = [];
  list.forEach((item) => {
    if (!item) return;
    String(item).split(/[\n,](?=\s*[^;,=\s]+=)/).forEach((part) => {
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
  String(raw || "").split(";").forEach((part) => {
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
  String(base || "").split(";").forEach((part) => {
    const item = part.trim();
    const idx = item.indexOf("=");
    if (idx > 0) map[item.slice(0, idx).trim()] = item.slice(idx + 1).trim();
  });
  pairs.forEach(([name, value]) => {
    if (name) map[name] = value;
  });
  return Object.keys(map).map((name) => `${name}=${map[name]}`).join("; ");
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
      return $done();
    }

    const cookie = mergeCookies($.prefs.read(cookieKey), pairs);
    $.prefs.write(cookieKey, cookie);
    $notify("Cookie 捕获成功", "ikuuu", "已合并 " + pairs.length + " 个 Cookie 字段");
    $.log("Cookie 已更新: " + pairs.map((p) => p[0]).join(","));
  } catch (e) {
    $.log("Cookie capture error: " + e.message);
  }
  $done();
})();
```

### sign_demo.js
```js
// sign_demo.js
// ikuuu.top 定时签到（文件名保留 demo，QX/BoxJs 路径与 storage key 不变）
const $ = this;
const cookieKey = "demo_cookie";
const lastSignKey = "demo_last_sign";
const lastSignDateKey = "demo_last_sign_date";
const lastResultKey = "demo_last_result";
const notifyKey = "demo_notify";

const CHECKIN_URL = "https://ikuuu.top/user/checkin";
const USER_AGENT = "Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1";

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
    needNotify && $notify("签到跳过", "ikuuu签到", msg);
    $.log(msg);
    return $done();
  }

  if (!cookie) {
    const msg = "未获取 Cookie，请先登录 ikuuu.top 捕获";
    $.prefs.write(lastResultKey, "❌ 未签到：缺少 Cookie");
    needNotify && $notify("签到失败", "ikuuu签到", msg);
    $.log(msg);
    return $done();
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
      needNotify && $notify("✅ 签到成功", "ikuuu签到", msg || `上次签到：${now}`);
      $.log(`签到成功: ${msg || "ok"}`);
    } else if (/已经签到|已签到/.test(msg)) {
      $.prefs.write(lastSignDateKey, today);
      $.prefs.write(lastSignKey, now);
      $.prefs.write(lastResultKey, "✅ 今日已签到");
      needNotify && $notify("签到跳过", "ikuuu签到", msg);
      $.log(msg);
    } else if (status === 302 || status === 401 || status === 403) {
      const reason = "Cookie 已失效，请重新登录";
      $.prefs.write(lastResultKey, `❌ 签到失败：${reason}`);
      needNotify && $notify("❌ 签到失败", "ikuuu签到", reason);
      $.log(`${reason} (HTTP ${status})`);
    } else {
      const reason = msg || (status === 200 ? "返回内容无法解析" : `HTTP ${status}`);
      $.prefs.write(lastResultKey, `❌ 签到失败：${reason}`);
      needNotify && $notify("❌ 签到失败", "ikuuu签到", reason);
      $.log(`签到失败: ${reason}`);
    }
  } catch (err) {
    $.prefs.write(lastResultKey, `⚠️ 异常：${err.message}`);
    needNotify && $notify("⚠️ 签到异常", "ikuuu签到", err.message);
    $.log("Request error: " + err.message);
  }
  $done();
})();
```

### demo.task.json
```json
{
  "name": "Demo 签到增强版",
  "desc": "Cookie捕获 + 签到 + 面板回显时间与结果 + 同一天防重复签到",
  "author": "Auto-001",
  "version": "1.2.0",
  "settings": [
    {
      "id": "demo_cookie",
      "name": "站点 Cookie",
      "type": "text",
      "default": ""
    },
    {
      "id": "demo_last_sign",
      "name": "上次签到时间",
      "type": "text",
      "default": "暂未签到",
      "disabled": true
    },
    {
      "id": "demo_last_sign_date",
      "name": "签到日期标记",
      "type": "text",
      "default": "",
      "disabled": true
    },
    {
      "id": "demo_last_result",
      "name": "签到结果",
      "type": "text",
      "default": "暂无记录",
      "disabled": true
    },
    {
      "id": "demo_notify",
      "name": "开启签到通知",
      "type": "boolean",
      "default": true
    }
  ],
  "tasks": [
    {
      "name": "手动执行签到",
      "script": "https://ghproxy.net/https://raw.githubusercontent.com/Auto-001/QX-qiandaojiaoben/main/scripts/sign_demo.js",
      "cron": "0 8 * * *"
    }
  ]
}
```

## 四、QX 配置汇总
MITM host：
```
ikuuu.top
```

Rewrite 规则（ikuuu.top 真实登录接口）：
```
^https?://ikuuu\.top/auth/login url script-response-body https://ghproxy.net/https://raw.githubusercontent.com/Auto-001/QX-qiandaojiaoben/main/scripts/capture_demo.js
```

task_local 定时（推荐，稳定性优先）：
```
0 8 * * * https://ghproxy.net/https://raw.githubusercontent.com/Auto-001/QX-qiandaojiaoben/main/scripts/sign_demo.js, tag=Demo签到, enabled=true
```

## 五、BoxJs 订阅地址
```
https://ghproxy.net/https://raw.githubusercontent.com/Auto-001/QX-qiandaojiaoben/main/boxjs/demo.task.json
```

## 六、运行流程
1. QX 开启代理、MITM，信任证书
2. BoxJs 正常加载 chavy.boxjs.js
3. BoxJs 添加本订阅，刷新订阅
4. 浏览器登录目标站点，rewrite 自动捕获 Cookie
5. BoxJs 面板：可手动点击签到；定时时间到 QX 自动执行
6. 签到完成自动保存日期、时间、结果；刷新面板查看状态

## 七、调试方法
1. QX 日志查看脚本运行日志、报错
2. 通知弹窗快速判断执行结果
3. BoxJs 面板直接查看存储状态
4. 修改代码后提交 main，刷新订阅、重载脚本

## 八、注意事项
1. `HttpOnly` 的 Cookie 无法通过该方式捕获
2. 防重复判断依赖设备本地时间，时间异常会导致判断错误
3. raw 链接优先使用 ghproxy 加速
4. 版本更新时，同步修改 `demo.task.json` 的 version
5. 站点或接口变更时，同步修改 `capture_demo.js` 的 MITM 域名与 `sign_demo.js` 的签到地址

## 九、版本记录
- v1.0.0：基础 Cookie 捕获 + 签到
- v1.1.0：增加签到时间、结果面板回显
- v1.2.0：增加同一天防重复签到逻辑

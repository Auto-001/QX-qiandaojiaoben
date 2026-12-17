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
用途：登录接口重写拦截，捕获 `Set-Cookie`，保存到 `demo_cookie`。
依赖：QX 开启 MITM，域名包含 `demo.example.com`。

### scripts/sign_demo.js
用途：签到主逻辑。
- 读取 Cookie
- 判断今日是否已签到，防止重复请求
- 发起签到 POST 请求
- 写入：签到日期标记、签到时间、签到结果
- 通知推送控制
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
const $ = this;
const cookieKey = "demo_cookie";

try {
  if ($response && $response.headers) {
    const setCookie = $response.headers["Set-Cookie"] || $response.headers["set-cookie"];
    if (setCookie) {
      $.prefs.write(cookieKey, setCookie);
      $notify("捕获 Cookie 成功", "DemoSign", "已保存至 BoxJs");
      $.log("Cookie captured: " + setCookie);
    }
  }
} catch (e) {
  $.log("Cookie capture error: " + e.message);
}
$done();
```

### sign_demo.js
```js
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
      "script": "https://mirror.ghproxy.com/https://raw.githubusercontent.com/Auto-001/QX-qiandaojiaoben/main/scripts/sign_demo.js",
      "cron": "0 8 * * *"
    }
  ]
}
```

## 四、QX 配置汇总
MITM host：
```
demo.example.com
```

Rewrite 规则：
```
^https?://demo.example.com/login url script-response-body https://mirror.ghproxy.com/https://raw.githubusercontent.com/Auto-001/QX-qiandaojiaoben/main/scripts/capture_demo.js
```

task_local 定时（推荐，稳定性优先）：
```
0 8 * * * https://mirror.ghproxy.com/https://raw.githubusercontent.com/Auto-001/QX-qiandaojiaoben/main/scripts/sign_demo.js, tag=Demo签到, enabled=true
```

## 五、BoxJs 订阅地址
```
https://mirror.ghproxy.com/https://raw.githubusercontent.com/Auto-001/QX-qiandaojiaoben/main/boxjs/demo.task.json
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
5. 替换 `demo.example.com`、签到接口为真实业务地址

## 九、版本记录
- v1.0.0：基础 Cookie 捕获 + 签到
- v1.1.0：增加签到时间、结果面板回显
- v1.2.0：增加同一天防重复签到逻辑

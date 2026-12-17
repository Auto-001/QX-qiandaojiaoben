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

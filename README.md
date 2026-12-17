# QX-qiandaojiaoben
Quantumult X + BoxJs 签到模板仓库
仓库地址：https://github.com/Auto-001/QX-qiandaojiaoben

功能：
- 登录站点自动捕获 Cookie
- BoxJs 面板可视化配置、状态回显
- 面板一键手动签到
- QX 定时自动签到
- 签到结果、上次签到时间持久化展示
- 同一天防重复签到

## 使用
BoxJs 订阅地址（ghproxy 加速）
```
https://mirror.ghproxy.com/https://raw.githubusercontent.com/Auto-001/QX-qiandaojiaoben/main/boxjs/demo.task.json
```

## Quantumult X 配套
1. MITM host：`demo.example.com`
2. Rewrite 抓 Cookie 规则
```
^https?://demo.example.com/login url script-response-body https://mirror.ghproxy.com/https://raw.githubusercontent.com/Auto-001/QX-qiandaojiaoben/main/scripts/capture_demo.js
```
3. task_local 定时任务
```
0 8 * * * https://mirror.ghproxy.com/https://raw.githubusercontent.com/Auto-001/QX-qiandaojiaoben/main/scripts/sign_demo.js, tag=Demo签到, enabled=true
```

## 文档
开发文档：`doc/dev.md`

## 声明
本项目仅用于学习研究，请遵守目标网站用户协议。

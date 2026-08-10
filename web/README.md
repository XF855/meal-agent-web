# NextMeal —— AI 饮食决策助手

NextMeal 是一个智能饮食决策 Agent，帮助用户在 1 分钟内决定"下一餐吃什么"。通过理解用户画像、饮食习惯、实时状态与地理位置，生成个性化餐食推荐，让每一餐的选择更省心、更安全、更愉快。

**在线体验：** 部署到 Vercel 后，浏览器直接打开 `https://xxx.vercel.app` 即可使用，无需安装 App。

---

## 一、产品概述

### 一句话介绍

一个记住你吃过什么、了解你现在状态、并持续优化下一餐推荐的 AI 饮食决策助手。

### 核心理念

> 吃得开心，吃得放心，吃得省心。

NextMeal 不做严格节食计划，不粗暴划分"健康 / 不健康"食物，而是在**安全、营养、口味、情绪、便利**五个维度之间帮用户快速做出决定。

### 适用场景

- 忙碌的上班族，每天纠结"吃什么"
- 朋友聚餐，需要兼顾多人口味和忌口
- 有过敏、忌口或特殊饮食需求的用户
- 希望饮食更多样化、更均衡的人群

### 明确不做（V1 范围）

- 医疗诊断或疾病治疗食谱
- 精确到克数的卡路里计算
- 自动减重计划
- 家庭健康管理平台

---

## 二、核心功能

### 2.1 个性化画像建档

两步引导式建档，构建后续所有推荐的决策基础：

- **基础信息：** 出生年份、身高体重、饮食类型（普通 / 素食 / 蛋奶素 / 清真 / 低碳水 / 高蛋白）
- **过敏与忌口：** 预设选项（花生、海鲜、牛奶、大豆等）+ 支持自由文本自定义添加，**硬性排除**，绝不出现于推荐中
- **健康偏好：** 软性倾向（低钠 / 低糖 / 低脂 / 低嘌呤 / 多蔬菜 / 多蛋白），引导方向而非严格禁止
- **口味画像：** 菜系偏好（川菜、粤菜、日料、韩料等 12 类）、辣度、最爱食物、不喜欢食物

### 2.2 今日状态与营养建议

**今日**页面每餐前动态采集：

- 饥饿程度、心情状态、可用时间、用餐场景（外卖/餐厅 或 在家做）
- 单餐预算（预设 + 自定义区间）
- 场景为"餐厅"时可授权定位，结合附近好评餐厅优化推荐
- 自由文本个性化补充（如"今天不想吃米饭，想吃茄子"）

**今日营养建议卡**分析近期饮食，给出 2~4 条针对性建议，可展开查看原因（如"深色蔬菜 · 1~2 拳头 · 连续两天蔬菜量偏少"）。

### 2.3 智能饮食记录

- **拍照识别：** 拍一张餐食照片 → Claude Vision 识别菜品与份量 → 用户确认或修改后保存，Agent 猜测绝不自动写入日记
- **手动记录：** 快速文本输入
- **外卖店铺记忆：** 可选填写店铺名，系统自动聚合常吃店铺，推荐时优先参考

### 2.4 三选一推荐

每次推荐固定返回三张卡片，各有侧重：

| 卡片 | 定位 | 优先维度 |
|------|------|----------|
| **今天最合适** | 营养均衡、饮食多样化 | 健康 + 多样性 |
| **今天最想吃** | 照顾情绪与口味偏好 | 心情 + 味道 |
| **今天最省事** | 时间、预算、便利性 | 速度 + 实惠 |

支持一键换方向：
- **更健康** —— 向营养均衡倾斜
- **更符合口味** —— 向口味偏好倾斜
- **直接换一批** —— 生成新方案同时避免重复

每张卡包含过敏原提示、可替换方案、做法/点单指南。开启定位时推荐结合附近餐厅，附 Google Maps 链接。

### 2.5 饭后反馈闭环

吃完后花 10 秒完成 4 项快评（满意度、饱腹感、饭后感受、是否愿意再吃），"其他"感受可自由填写细节。反馈数据直接优化下一次推荐。

### 2.6 聚餐决策

- 添加多位参与者，各自填写口味、辣度、过敏、忌口
- 支持粘贴朋友分享的 `MEAL1:` 画像文本，一键导入偏好
- Agent 合并全员画像：找出共同安全菜系，硬性排除任一成员过敏/忌口，预算取均值
- 输出三套方案：最适合所有人 / 最有趣 / 最方便
- 餐厅场景下整合 Google Places 推荐附近餐厅

### 2.7 画像分享与迁移

- 一键导出为 `MEAL1:` 编码文本（Base64 JSON，带版本前缀）
- 通过微信/短信/邮件发送，朋友粘贴即可导入，无需注册账号
- 兼容原始 JSON 格式的手动编辑
- 全部导入导出在本地完成，不上传服务器

### 2.8 三档年龄模式

由出生年份自动推导：

| 年龄段 | 模式 | 策略 |
|--------|------|------|
| 10–17 岁 | **成长模式** | 不推快速减重、不用 BMI 评价 |
| 18–59 岁 | **成人模式** | 全功能 |
| 60 岁以上 | **活力模式** | 偏软食、注重蛋白质来源、操作简单 |

---

## 三、系统架构

### 3.1 三层设计

```
┌─────────────────────────────────────────────────────────┐
│  前端 (静态 SPA, Vercel Edge Network)                    │
│  Vue 3 · vue-router · localStorage                      │
│  只负责 UI 与本地状态；所有智能通过 fetch 请求后端        │
└──────────────────────┬──────────────────────────────────┘
                       │  POST /api/agent  { action, payload }
                       ▼
┌─────────────────────────────────────────────────────────┐
│  Serverless Function (Node.js, /api/agent.js)            │
│  唯一后端入口，按 action 路由                             │
│  持有 ANTHROPIC_API_KEY（前端不可见）                     │
│  任何失败自动降级 Mock，UI 永不断线                       │
└──────────────────────┬──────────────────────────────────┘
                       │  POST /v1/messages
                       ▼
┌─────────────────────────────────────────────────────────┐
│  Claude Messages API                                     │
│  默认模型: claude-opus-4-7                                │
│  Vision 模式: recognizeMeal 传 base64 图片                │
│  通过 Anthropic tool_use 强制结构化 JSON 输出             │
└─────────────────────────────────────────────────────────┘
```

### 3.2 五个 API Action

| Action | 触发场景 | 关键输入 | 输出结构 |
|--------|----------|----------|----------|
| `recognizeMeal` | 今日拍照 | `imageDataUrl`, `profile`, `recentStores` | `{items: [{name, portion}]}` |
| `recommend` | 帮我决定 / 换一批 | `profile`, `todayContext`, `recentDiary`, `ageMode`, `location`, `refineHint` | `{picks: [...]}` |
| `dailyNutrition` | 今日页加载 | `profile`, `ageMode`, `recentDiary`, `todayContext` | `{items: [{name, portion, why}], summary}` |
| `party` | 聚餐生成方案 | `members[]`, `party{scene, budget}`, `location` | `{picks: [{key, title, dish, reason, budget, notes}]}` |
| `chat` | 详情页追问 | `userText`, `profile`, `todayContext`, `history` | `{reply, cards, note}` |

### 3.3 Google Places 附近餐厅集成

触发条件：`todayContext.scene === '餐厅'` 且用户授权定位。

1. 浏览器获取 `{lat, lng}`，缓存 30 分钟
2. Recommend / Party 时后端调 `POST https://places.googleapis.com/v1/places:searchNearby`
3. 搜索半径 3000m，涵盖 `restaurant` / `meal_takeaway` / `fast_food_restaurant` / `cafe` / `bakery`
4. FieldMask 精准选择字段（成本优化）
5. 客户端二次过滤：评分 ≥ 3.0、评价数 ≥ 3，按评分→距离排序取前 8
6. 按菜系类型注入 `typicalDishes` 线索，帮 Claude 判断餐厅可能提供的菜品
7. 注入 Claude 上下文，模型选择具体餐厅、引用评分和距离
8. 推荐卡附带 Google Maps 深度链接

**优雅降级：** Places API 报错、Key 缺失、用户拒绝定位时，静默回退为不带附近餐厅的普通推荐，UI 永不白屏。

### 3.4 架构设计原则

- **Key 只在服务端：** H5 前端源码人人可见，Claude Key 与 Google Places Key 必须放在 Serverless 环境变量
- **无跨域问题：** 浏览器只请求同源 `/api/agent`，请求永不离开 Vercel 域
- **Mock 兜底：** 网络抖动、额度耗尽、代理故障全部降级为确定性 Mock 数据
- **Serverless 无状态：** 所有用户数据（画像、日记、今日状态）存储在浏览器 `localStorage`，服务端不存任何个人信息，评委各自独立
- **tool_use 强制结构化：** Claude 响应对接 Anthropic tool_use 机制，配严格 JSON Schema，消除正则抓 JSON 的不确定性

---

## 四、推荐引擎

### 4.1 设计思路

**关键决策：推荐排序逻辑完全交给 Claude，前端只做数据组装。** 利用大模型对饮食文化的自然语言理解能力；代价是每次结果不完全可复现——在饮食推荐场景中可接受。

### 4.2 System Prompt 核心约束

1. **安全优先：** 过敏和忌口硬性排除，绝不出现于任何推荐
2. **约束分级：** `allergies`（硬排除）> `taboos`（硬排除）> `healthPrefs`（软倾向）
3. **固定卡片结构：** 单人 balanced/crave/easy，聚餐 all/fun/easy
4. **菜名具体化：** 附份量、做法或点单方式
5. **店铺记忆：** 有 `recentStores` 时优先推荐常吃店铺的菜
6. **附近餐厅：** 有 `nearbyPlaces` 时三张卡至少两张来自附近餐厅，格式"餐厅名 · 菜品"，reason 写评分和距离
7. **方向响应：** `refineHint` 非空时显著向该方向靠拢
8. **强制 JSON：** 通过 `tool_use` 机制确保输出合法 JSON

### 4.3 输入上下文

```json
{
  "profile": {
    "basic": { "birthYear", "height", "weight", "allergies", "taboos", "healthPrefs", "diet" },
    "prefer": { "cuisines", "spicy", "favorites", "dislikes" }
  },
  "todayContext": { "hunger", "mood", "time", "scene", "crave", "personalNote", "budget" },
  "recentDiary": [/* 最近 6 条带反馈的饮食记录 */],
  "ageMode": "adult | growth | senior",
  "recentStores": [/* 从日记聚合的常吃店铺 */],
  "nearbyPlaces": [/* Google Places 排名前 8（如有） */],
  "refineHint": "healthier | tastier | null | 自由文本",
  "previousPicks": [/* 上一批推荐，用于去重 */]
}
```

### 4.4 输出结构

```json
{
  "picks": [
    {
      "key": "balanced",
      "title": "今天最合适",
      "dish": "番茄虾仁豆腐煲 + 一拳米饭 + 一份青菜",
      "reason": "最近两餐蛋白质多为猪肉，换成虾和豆腐更丰富。",
      "budget": "30~45 元",
      "time": "25 分钟",
      "allergens": ["虾", "大豆"],
      "swaps": ["虾仁 ↔ 鸡胸肉"],
      "howto": "外卖搜'豆腐煲'，或在家：热油姜蒜，番茄炒软后加水、豆腐、虾仁煮 5 分钟。"
    }
  ]
}
```

---

## 五、页面与用户流程

### 5.1 完整用户旅程

```
建档 (Brand → Basic → Prefer)
    │
    ▼
┌──────────────────────────────────────────────────┐
│  今日 (首页)                                       │
│  · 每日营养建议（可展开原因）                       │
│  · 动态状态：饥饿/心情/时间/场景/预算/个性化补充     │
│  · 快捷入口：拍照记录 / 帮我决定 / 手动添加         │
│  · 今日提醒（基于近期饮食模式）                     │
└──────┬───────────────────────────────────────────┘
       │
       ├── 拍照 → Claude Vision 识别
       │    └── 确认页（核验/修改） → 日记 或 推荐
       │
       ├── 帮我决定
       │    └── 推荐列表(3 卡) → 换一批 → 详情 → 追问 → "就吃这个" → 饭后反馈
       │
       └── 手动记录 → 日记
│
▼
┌──────────┐  ┌──────────┐  ┌──────────┐
│  聚餐    │  │  日记    │  │  我的    │
│  多人    │  │  按天    │  │  画像    │
│  合并    │  │  编辑    │  │  导出    │
│  推荐    │  │  删除    │  │  导入    │
└──────────┘  └──────────┘  └──────────┘
```

### 5.2 路由清单

未完成建档的用户，任何路径都会被 `router.beforeEach` 拦截到 `/onboarding/brand`。

| 路由 | 视图文件 | 功能 |
|------|----------|------|
| `/onboarding/brand` | `Brand.vue` | 品牌页，开始建档或先体验 |
| `/onboarding/basic` | `Basic.vue` | 基础信息 + 过敏忌口（支持自定义添加） |
| `/onboarding/prefer` | `Prefer.vue` | 菜系、辣度、最爱/不喜欢食物 |
| `/today` | `Today.vue` | **今日 Tab。** 营养建议 + 状态问答 + 快捷入口 |
| `/capture/confirm` | `Confirm.vue` | 拍照识别后确认/修改菜品 |
| `/recommend` | `RecommendList.vue` | 三卡推荐 + 换一批（更健康/更合口味/直接换） |
| `/recommend/detail` | `RecommendDetail.vue` | 单卡详情 + 追问 + 就吃这个 |
| `/recommend/feedback` | `Feedback.vue` | 饭后 4 项快评 |
| `/party` | `Party.vue` | **聚餐 Tab。** 多人画像合并 → 三套方案 |
| `/diary` | `Diary.vue` | **日记 Tab。** 按天分组、编辑/删除、周概览 |
| `/mine` | `Mine.vue` | **我的 Tab。** 画像查看/修改、导出/导入、清空数据 |

---

## 六、项目结构

```
web/
├── index.html                    入口
├── package.json                  Vue 3 / vue-router / Vite
├── vite.config.js                开发服务器 + /api 代理
├── vercel.json                   SPA 回退规则
├── .env.example                  环境变量示例
├── api/
│   └── agent.js                  Vercel Serverless Function（唯一后端，765 行）
└── src/
    ├── main.js                   挂载 App、注册 router、引入全局样式
    ├── App.vue                   根容器 + TabBar + 页面过渡动效
    ├── router.js                 hash 路由 + 建档拦截守卫
    ├── components/
    │   └── TabBar.vue            底部导航：今日 / 聚餐 / 日记 / 我的
    ├── services/
    │   ├── agent.js              统一 fetch → /api/agent；失败降级本地 mock
    │   └── store.js              localStorage 封装 + 画像导出/导入 + 店铺聚合 + 定位缓存
    ├── styles/
    │   └── global.css            CSS 变量设计系统 + 全局组件样式
    └── views/                    11 个页面组件（见路由清单）
```

---

## 七、数据与隐私

### 7.1 存储策略

**所有用户数据存储在浏览器 `localStorage`，服务端不持久化任何信息。** 这是刻意的架构选择：

- 无需用户账号、无密码、无数据库
- 每台设备独立会话，评委互不干扰
- 服务端零个人信息合规负担

| localStorage Key | 内容 | 写入位置 |
|------------------|------|----------|
| `meal_profile` | 长期画像 `{basic, prefer, onboarded}` | 建档页、我的页导入 |
| `meal_diary` | 日记数组，含反馈 `[{id, meal, items[], feedback}]` | 确认页、详情页、反馈页 |
| `meal_today_ctx` | 今日状态 + 个性化补充 + 预算 | 今日页 |
| `meal_last_reco` | 上次推荐 `{picks, refineHint}` | 推荐列表页 |
| `meal_pending` | 页面间临时数据 | 今日→确认、列表→详情 |
| `meal_nutrition` | 今日营养建议缓存 | 今日页 |
| `meal_location` | `{lat, lng, accuracy, savedAt}` (30 分钟有效) | 今日页定位 |

### 7.2 画像导出格式

```
MEAL1:eyJ2IjoxLCJleHBvcnRlZEF0IjoxNzIwMDAsInByb2ZpbGUiOnsiYmFzaWMiOns...
```

- `MEAL1:` 版本前缀 + URL 安全 Base64(JSON)
- 解码结构：`{v: 1, exportedAt: timestamp, profile: {basic, prefer}}`
- 兼容直接粘贴 JSON 或 `{basic, prefer}` 片段
- 可通过任意通讯工具分享，无需登录

### 7.3 隐私红线

- **过敏和忌口是硬过滤**，绝不参与"评分加权"——安全优先于口味
- **不作医疗诊断**，遇到严重症状描述应引导专业医疗
- **未成年人保护**：成长模式不推快速减重、不用 BMI 评价
- **画像导出可控**：用户主动选择导出
- **不用用户数据训练公共模型**：Prompt 里的画像仅用于当次推荐，Serverless 请求结束即抛弃

---

## 八、UI 设计系统

### 8.1 视觉语言

**极简 · 温暖：** 奶油底色 + 咖啡色系文字 + 陶土色点缀。所有颜色通过 CSS 变量集中管理，改主题只需改 `:root` 中 9 个变量。

| 变量 | 色值 | 用途 |
|------|------|------|
| `--ink` | `#2a1e17` 深咖 | 主文字 |
| `--ink-2` | `#5a4a3f` 中咖 | 次级文字 |
| `--ink-3` | `#a89684` 浅咖 | 说明文字、占位符 |
| `--paper` | `#fbf7f0` 奶油 | 页面底色 |
| `--paper-2` | `#f3ecdf` 米黄 | 输入框、次级面 |
| `--accent` | `#c46a3a` 陶土橙 | 主按钮、active 态 |
| `--accent-soft` | `#f0d9c5` | active tag 底色 |
| `--danger` | `#a04a3a` 红棕 | 仅用于删除/清空操作 |
| `--line` | `rgba(74,52,40,0.10)` | 极细分割线 |

- **字体：** `SF Pro Display`、系统无衬线、`PingFang SC`、`Noto Serif SC`——中文偏好衬线
- **卡片：** 无阴影无圆角背景，靠充足垂直留白 + 1px 底部分割线区隔
- **按钮：** 全部胶囊形（`border-radius: 999px`），主按钮陶土实心，次按钮透明描边
- **标签：** 默认描边胶囊，active 时填 `--accent-soft`
- **底部导航：** 奶油底 + 极细顶边，纯文字 + 陶土 active

### 8.2 页面过渡动效

- **Tab 切换**（今日 ↔ 聚餐 ↔ 日记 ↔ 我的）：横向滑动 + 淡入淡出，方向按 Tab 顺序决定
- **进入详情/建档页：** 淡入 + 微上浮 6px
- **缓动函数：** `cubic-bezier(0.22, 1, 0.36, 1)`，240~300ms
- **`mode="out-in"`** 保证同一时刻只有一个页面在 DOM

### 8.3 营养卡手风琴

- 默认全部收起，显示"品类 · 份量"
- 点击展开"原因"，带动画过渡（Vue `<transition>` JS hooks）
- 同时只展开一项，chevron 图标联动旋转

---

## 九、部署

### 9.1 部署到 Vercel

```bash
cd meal
git init && git add web/ && git commit -m "NextMeal: initial release"
git remote add origin https://github.com/<your-org>/nextmeal.git
git branch -M main && git push -u origin main
```

Vercel 后台：Import 该仓库 → **Root Directory 设为 `web`** → 添加环境变量 → Deploy。

### 9.2 环境变量

| 变量 | 是否必填 | 默认值 | 说明 |
|------|----------|--------|------|
| `ANTHROPIC_API_KEY` | 必填 | — | Claude API 密钥；不填自动走 mock |
| `ANTHROPIC_MODEL` | 可选 | `claude-opus-4-7` | 模型选择 |
| `ANTHROPIC_BASE_URL` | 可选 | `https://api.anthropic.com` | 第三方代理地址 |
| `ANTHROPIC_AUTH_STYLE` | 可选 | `x-api-key` | 鉴权方式（`x-api-key` 或 `bearer`） |
| `GOOGLE_PLACES_API_KEY` | 可选 | — | 启用附近餐厅推荐 |

**注意：** 添加环境变量后需 Redeploy（取消勾选 "Use existing Build Cache"）。

### 9.3 验证 Agent 是否接通

打开线上地址 → 走到"帮我决定" → F12 Network → 查看 `/api/agent` 响应：
- `"source": "claude"` → 已接通
- `"source": "mock"` → Claude 调用失败被兜底，去 Vercel Logs 排查
- 5xx / `"source": "local-mock"` → 请求未到后端

### 9.4 常见错误

| 日志 | 原因 | 解决方案 |
|------|------|----------|
| `claude_http_401` | Key 错误或代理需 Bearer | 重新粘 Key 或设 `ANTHROPIC_AUTH_STYLE=bearer` |
| `claude_http_400 model not found` | 模型名代理不支持 | 更换 `ANTHROPIC_MODEL` |
| `claude_http_429` | 限流/额度耗尽 | 等待或切换模型 |
| `claude_no_json` | 模型未返回 JSON | 通常 Prompt 描述不够清晰 |
| `places_http_403` | Google Places Key 无效或未启用 | 检查 Key 和 API 启用状态 |

---

## 十、本地开发

```bash
cd web
npm install
npm run dev              # http://localhost:5173，Agent 走本地 mock
# 联调 Serverless：
vercel dev               # 同时起前端 + /api，需要本地 .env.local
```

生产构建：`npm run build` → 输出至 `dist/`。

---

## 十一、路线图

### 已完成

- [x] 三步建档流程（品牌 + 基础信息 + 口味偏好）
- [x] 三档年龄模式（成长 / 成人 / 活力）
- [x] 过敏原和忌口自定义添加
- [x] 每日动态状态 + 个性化补充（自由文本）
- [x] 今日营养建议卡（可展开原因）
- [x] 拍照 + Claude Vision 识别（用户主动确认）
- [x] 外卖店铺跟踪与推荐集成
- [x] 三选一推荐 + 换一批（更健康/更合口味/直接换）
- [x] 推荐详情 + 追问对话
- [x] 饭后反馈（含自定义感受）
- [x] 饮食日记（编辑/删除/周概览）
- [x] 画像导出/导入（`MEAL1:` 编码文本）
- [x] 聚餐 Agent（多人画像合并 → 三套方案）
- [x] Google Places 附近餐厅集成
- [x] iOS 极简风格 UI + 页面过渡动效 + 手风琴动画

### 规划中

- [ ] 菜品知识库接入（约束 Claude 在精选菜谱库内推荐）
- [ ] 跨设备同步（将 `store.js` 的 localStorage 层替换为 Vercel KV 或 Supabase）
- [ ] PWA 支持（离线可用 + service worker）
- [ ] 多语言支持
- [ ] 热量与宏量营养素估算
- [ ] 周/月饮食计划生成

---

## 术语速查

- **画像：** 长期不变的用户信息（`meal_profile`）
- **今日状态：** 当天动态采集的临时上下文（`meal_today_ctx`）
- **年龄模式：** 由出生年份推导的推荐策略档位（growth / adult / senior）
- **三选一：** 每次推荐固定返回的三张卡（balanced / crave / easy；聚餐为 all / fun / easy）
- **refineHint：** 换一批时传给模型的方向信号（`healthier` / `tastier` / 自由文本 / null）
- **MEAL1:：** 画像导出编码前缀
- **Mock 兜底：** Claude 不可用时返回的确定性假数据，保证 UI 不白屏

---

*如果你是接手这个项目的下一位工程师或 AI Agent：先看这份 README，再看 `api/agent.js`（后端逻辑全在这一个文件），最后看 `src/views/RecommendList.vue` 和 `src/views/Today.vue`（前端主线两页）。理解这三处即可开始改动。*

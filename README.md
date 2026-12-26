# 轻跑 QINGPAO

同城跑腿微信小程序 + 人工派单管理后台。用户在小程序里浏览服务、填写需求；客服在后台审核并用人工方式把订单派给跑腿员，随后更新服务进度。

品牌主色为橙色 `#FF6B35`，视觉上走「轻量、可信、有温度」的路线。

---

## 功能一览

### 用户端（微信小程序）

- **账号登录**：默认走 WorkBuddy 云服务的微信一键登录（自动建账号，订单存云端）；切到自建后端时仍可用手机号 + 密码登录。下单自动带入联系人和手机号，订单跟随账号而不是设备，换手机也能看到。
- **服务价格直接改**：在「发布需求」页的报价卡片里就能改起步价（输入框 + `-1 / +1`），保存后首页、下单页和后续订单立即按新价计算，不再需要单独的价格管理页。
- **服务展示**：首页拉取可上线的服务，展示价格、简介、标签和三步服务流程。
- **需求表单**：选择服务，填写取件地址、送达地址、联系人、手机号、期望时间、需求说明和备注。
- **地图选点**：取件点和送达点都可以调起微信地图选点，自动回填地址并保存经纬度；两个点都选好后，表单内直接显示路线示意图，可一键切换到地图 App 查看。
- **订单列表**：全部 / 待派单 / 进行中 / 已完成 / 已取消筛选，下拉刷新。
- **订单详情**：状态说明、跑腿员信息与一键拨号、路线、地图位置（含取件点 / 送达点标记与导航按钮）、需求说明、订单进度时间线。
- **订单取消**：仅待派单、已派单状态可由用户取消；服务中及之后不可取消。
- **联系客服**：内置客服微信复制入口（`qingpao_service`，上线前请替换）。

### 管理后台（浏览器）

- 账号密码登录，HMAC 签名的无状态令牌，默认 12 小时有效。
- **工作台**：待派单队列、订单状态统计、今日数据、服务概览。
- **订单管理**：按状态筛选，按订单号 / 客户 / 手机号搜索，查看完整需求。
- **人工派单**：填写跑腿员姓名、手机号和内部备注，支持重新指派。
- **状态流转**：开始服务、完成订单、取消订单，带确认操作。
- **服务管理**：新增、编辑、上线 / 下线、排序。

---

## 技术栈

- **小程序**：微信原生小程序（WXML / WXSS / JavaScript），无第三方框架。
- **云服务**：WorkBuddy 云服务（云数据库 + 微信登录），SDK `@tencent-ai/workbuddy-cloud-sdk`，无需自建服务器。
- **自建服务端（可选）**：Node.js 24 内置 `node:http` + `node:sqlite`，**零第三方依赖**，用于管理后台与人工派单。
- **后台前端**：原生 JavaScript 单页应用，无需构建。
- **数据存储**：默认在云数据库（PostgreSQL + RLS 行级隔离）；切到自建后端时用 SQLite，默认 `server/data/qingpao.db`。

> 服务端需要 Node.js 24 及以上版本，以直接使用内置的 `node:sqlite`。管理后台仍走自建服务端。

---

## 项目结构

```text
.
├─ miniprogram/                 微信小程序
│  ├─ app.js / app.json / app.wxss
│  ├─ config.js                 API 地址配置
│  ├─ images/                   TabBar 图标
│  ├─ pages/
│  │  ├─ index/                 服务展示首页
│  │  ├─ login/                 账号登录 / 注册
│  │  ├─ order-create/          需求提交表单（含地图选点与价格修改）
│  │  ├─ orders/                订单列表
│  │  ├─ order-detail/          订单详情（含地图位置）
│  │  └─ profile/               我的
│  └─ utils/
│     ├─ request.js            统一请求入口（cloud / remote / demo 三种数据源）
│     ├─ cloud.js              WorkBuddy 云服务客户端（全局初始化一次）
│     ├─ cloud-backend.js      REST 路径 → 云数据库 / 云登录的映射层
│     ├─ workbuddy-cloud-diagnostics.js  云请求失败诊断（vConsole 可见）
│     ├─ demo-backend.js        演示数据层（服务 / 账号 / 订单）
│     └─ format.js              状态文案与时间格式化
├─ server/
│  ├─ index.js                  HTTP 服务、路由、校验、静态资源
│  ├─ db.js                     SQLite 表结构与数据访问
│  ├─ auth.js                   后台 / 用户令牌（密钥按 scope 隔离）
│  ├─ config.js                 服务端配置
│  ├─ package.json              服务端独立启动配置（供公网发布使用）
│  ├─ public/admin/             管理后台静态页面
│  └─ data/                     SQLite 数据与密钥（运行时生成，不参与发布）
├─ scripts/
│  ├─ smoke-test.js             端到端 API 冒烟测试
│  ├─ sync-server-deploy.js     把 server/ 同步到独立发布目录
│  └─ generate_tab_icons.py     TabBar 图标生成脚本（开发用）
├─ project.config.json          微信开发者工具项目配置
└─ package.json
```

---

## 本地运行

### 1. 启动服务端

```bash
# 在项目根目录
npm start
```

打开：

- 管理后台：<http://localhost:3000/admin/>
- 健康检查：<http://localhost:3000/api/health>

默认管理账号：

```text
用户名：admin
密码：  Qp-Errand-2026-9k7t
```

> 默认密码仅用于本地体验。正式部署前务必通过 `ADMIN_PASSWORD` 修改，并设置固定的 `ADMIN_TOKEN_SECRET`。
> `ADMIN_TOKEN_SECRET` 必须有固定值：公网环境进程会被重启、也可能跑多实例，密钥一变，登录立刻失效。

### 2. 导入小程序

1. 打开微信开发者工具，选择「导入项目」。
2. 项目目录选择本仓库根目录（`project.config.json` 已指向 `miniprogram/`）。
3. AppID 可使用测试号；如已有自己的小程序 AppID，替换 `project.config.json` 中的 `appid`。
4. 开发者工具会读取 `project.config.json`，本地开发已关闭合法域名校验（`urlCheck: false`）。

### 3. 数据源配置

编辑 [miniprogram/config.js](miniprogram/config.js)：

```js
module.exports = {
  CLOUD_CONFIG: {
    endpoint: 'https://mp-api.app.workbuddy.host',
    publishableKey: 'wbpk_...',
    workBuddyOAuthClientId: 'cb_...'
  },
  API_BASE_URL: 'https://qingpao-errand.app.workbuddy.host',
  SHARE_CODE: 'SBV6K2C3QM',
  DATA_SOURCE: 'cloud'
};
```

`DATA_SOURCE` 决定小程序读哪份数据，默认 `'cloud'`：

| 值 | 行为 |
| --- | --- |
| `cloud` | **默认**。走 WorkBuddy 云服务（云数据库 + 微信登录）。启动时探测一次云服务，可用就全程读云端；不可达时回落到内置演示数据，首页标注「· 演示」。 |
| `auto` | 依次尝试：云服务 → 自建后端 → 演示数据。 |
| `remote` | 强制走自建 Node 后端（`API_BASE_URL`），用于本地联调或自建部署。 |
| `demo` | 强制使用内置演示数据，不发业务网络请求。 |

- 云服务的 `endpoint` / `publishableKey` 是 `workbuddy_cloud_service` 下发的公开配置，两者必须同时传入，缺一不可。
- `SHARE_CODE` 只服务于自建后端的公网发布实例；用云服务时不参与。
- **本地联调自建后端**：`DATA_SOURCE` 改 `'remote'`，`API_BASE_URL` 改 `http://127.0.0.1:3000`、`SHARE_CODE` 留空，先 `npm start`，模拟器里勾选「不校验合法域名」。

### 4. 云服务：云数据库与登录

云服务已为「轻跑同城跑腿」开通，模块：**Database + Auth**。

**数据表**（PostgreSQL，已开启 RLS）：

| 表 | 用途 | 权限策略 |
| --- | --- | --- |
| `services` | 服务目录，已写入 6 条种子数据 | 所有人可读；**已登录用户可改价**；无删除权限 |
| `orders` | 跑腿订单 | `owner_id` 默认取 `auth.uid()`，只能读写自己的订单；无删除策略 |

- 客户端**从不传 `owner_id`**，归属由数据库默认值 + RLS 决定；读别人的订单既不会报错也不会返回数据。
- 价格改在「发布需求」页完成，写的是云端的 `services.price`；新订单保存下单时的金额快照。
- 客户端代码：`utils/cloud.js` 全局初始化一次，`utils/cloud-backend.js` 把页面里原来的 REST 路径映射成云调用，页面不需要感知数据来自云端还是自建后端。

**登录**：`wx.login` 拿 code → `cloud.auth.signInWithWechat(code, appid)` 换云端会话，首次登录自动建账号。会话由 SDK 持久化，冷启动自动恢复。

> 云请求失败会在 vConsole 里留下 `[WorkBuddy Cloud] ...` 日志（由 `utils/workbuddy-cloud-diagnostics.js` 输出），真机排查时先看这一行。

### 5. 登录账号

- **云服务模式（默认）**：「我的」→ 点头像区域 →「微信一键登录」，无需注册。
- **自建后端模式**：手机号 + 密码注册 / 登录（6 - 32 位密码）。
- 下单时联系人和手机号会自动填入账号信息，订单归属账号；退出登录再登录，订单仍在。
- 退出登录会同时清掉云端会话与本地缓存，下次进入不会自动回到登录态。

### 6. 地图选点与价格修改

**地图选点**（发布需求页）：

1. 取件地址、送达地址右侧各有「地图选」按钮，点击调起微信地图选点。
2. 选完自动回填地址名称，并保存经纬度（`pickupLat/pickupLng`、`deliveryLat/deliveryLng`）。
3. 两个点都有坐标后，表单内显示路线示意图；点「打开地图」可切换到微信内置地图查看并导航。
4. 订单详情页同样会展示取件点 / 送达点标记，可直接唤起导航。

> 地图选点依赖 `app.json` 的 `requiredPrivateInfos: ["chooseLocation"]`。首次使用微信会请求位置权限，用户拒绝后仍可手动输入地址，不影响下单。

**价格修改**（同样在发布需求页）：

- 报价卡片里的价格是输入框，可直接输入，也可以点 `-1 / +1` 微调；数字键盘输入，最多两位小数。
- 点「保存价格」后立即生效：首页服务列表、下单页报价、后续新订单都按新价计算。
- 不再有独立的「服务价格管理」页面；「我的」里也没有这个入口。
- **电脑上**：<http://localhost:3000/admin/> →「服务管理」→ 编辑，价格字段下方也有快捷调价按钮。
- 服务价格是「起步价」。新订单会保存下单时的金额快照，之后改价不影响历史订单。

---

## 服务端配置

通过环境变量覆盖默认值：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `3000` | 监听端口 |
| `HOST` | `0.0.0.0` | 监听地址 |
| `DB_PATH` | `server/data/qingpao.db` | SQLite 文件路径 |
| `ADMIN_USERNAME` | `admin` | 后台用户名 |
| `ADMIN_PASSWORD` | `admin123` | 后台密码 |
| `ADMIN_TOKEN_SECRET` | 自动生成 | 后台令牌签名密钥；未设置时生成到数据库同目录的 `.admin-token-secret` |
| `OWNER_PHONES` | 空 | 允许在小程序端调整服务价格的手机号，逗号分隔。**留空表示任何已登录用户都能改价，仅适合自用 / 演示** |

示例：

```bash
PORT=8080 \
ADMIN_USERNAME=operator \
ADMIN_PASSWORD='replace-with-a-strong-password' \
ADMIN_TOKEN_SECRET='replace-with-a-long-random-secret' \
npm start
```

Windows PowerShell 可使用：

```powershell
$env:PORT="8080"
$env:ADMIN_PASSWORD="replace-with-a-strong-password"
$env:ADMIN_TOKEN_SECRET="replace-with-a-long-random-secret"
npm start
```

首次启动会自动建表，并写入 6 个示例服务：

| 服务 | 起步价 |
| --- | --- |
| 帮我取 | ¥5 |
| 帮我送 | ¥6 |
| 帮我买 | ¥8 |
| 代排队 | ¥10 |
| 打印代办 | ¥4 |
| 其他跑腿 | ¥6 |

服务价格可以在后台「服务管理」里随时修改。新订单会保存下单时的服务名称和金额快照，之后修改或下线服务不会影响历史订单。

---

## 订单状态与派单流程

```text
                    ┌────────── 客服派单 ──────────┐
                    ▼                              │
 待派单 pending ──> 已派单 assigned ──> 服务中 running ──> 已完成 completed
       │                  │                    │
       └──────────────────┴────────────────────┴──> 已取消 canceled
```

- **待派单**：用户刚提交，等待客服确认。
- **已派单**：客服已经填写跑腿员并指派，支持再次派单修改跑腿员。
- **服务中**：跑腿员已开始处理。
- **已完成**：订单结束。
- **已取消**：用户或客服取消。

允许的管理端流转：

| 当前状态 | 可变为 |
| --- | --- |
| `pending` | `canceled`（通过派单可变为 `assigned`） |
| `assigned` | `running` / `completed` / `canceled`（也可重新派单） |
| `running` | `completed` / `canceled` |
| `completed` | 不可变更 |
| `canceled` | 不可变更 |

用户只能在 `pending` 和 `assigned` 时取消订单。

---

## API 概览

所有接口返回 JSON。错误格式统一为：

```json
{
  "error": {
    "message": "面向用户的中文提示",
    "code": "VALIDATION_ERROR"
  }
}
```

### 用户端

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `GET` | `/api/health` | 健康检查 |
| `POST` | `/api/auth/register` | 注册，body：`{ "phone", "password", "nickname"? }` |
| `POST` | `/api/auth/login` | 登录，body：`{ "phone", "password" }` |
| `GET` | `/api/auth/profile` | 当前账号资料，需 Bearer 用户令牌 |
| `GET` | `/api/services` | 已上线的服务列表 |
| `PUT` | `/api/services/:id/price` | 修改服务起步价，body：`{ "price": 8.5 }` |
| `POST` | `/api/orders` | 提交需求 |
| `GET` | `/api/orders?userId=...` | 当前用户的订单 |
| `GET` | `/api/orders/:id?userId=...` | 订单详情 |
| `POST` | `/api/orders/:id/cancel` | 取消订单，body：`{ "userId": "..." }` |

提交需求示例：

```json
{
  "userId": "qp_mock_user_001",
  "serviceId": 1,
  "pickupAddress": "幸福路 88 号快递驿站",
  "pickupLat": 30.274085,
  "pickupLng": 120.15507,
  "deliveryAddress": "阳光花园 3 栋 1201",
  "deliveryLat": 30.279085,
  "deliveryLng": 120.16507,
  "contactName": "张先生",
  "contactPhone": "13800138000",
  "expectedTime": "1 小时内",
  "description": "请帮我取一个中号包裹，取件码 1234。",
  "note": "到了请电话联系"
}
```

四个坐标字段均可省略；省略时订单照常创建，只是详情页不显示地图。金额不从前端传入，由服务端按当前服务价格计算并快照，避免被篡改。

### 管理后台

除登录接口外，均需请求头：

```text
Authorization: Bearer <token>
```

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `POST` | `/api/admin/login` | 登录，body：`{ "username", "password" }` |
| `GET` | `/api/admin/stats` | 工作台统计 |
| `GET` | `/api/admin/orders?status=&search=&limit=` | 订单列表与搜索 |
| `GET` | `/api/admin/orders/:id` | 订单详情 |
| `POST` | `/api/admin/orders/:id/dispatch` | 人工派单 |
| `POST` | `/api/admin/orders/:id/status` | 变更状态 |
| `GET` | `/api/admin/services` | 全部服务（含下线） |
| `POST` | `/api/admin/services` | 新增服务 |
| `PUT` | `/api/admin/services/:id` | 编辑服务 |

派单示例：

```json
{
  "runnerName": "王师傅",
  "runnerPhone": "13700003333",
  "adminNote": "客户着急，优先处理"
}
```

---

## 测试

```bash
npm test
```

冒烟测试会：

1. 选取空闲端口，用临时 SQLite 数据库启动一个独立服务进程；
2. 验证健康检查、服务列表、下单、订单详情、越权访问、取消订单；
3. 验证用户注册 / 登录 / 资料读取、重复手机号拦截、错误密码拦截，以及用户令牌与后台令牌互相不可越权；
4. 验证后台登录、错误密码、未授权访问、统计、搜索、人工派单、状态流转；
5. 验证服务新增、编辑、下线及下线服务不可下单；
6. 验证后台页面、CSP 安全头和根路径跳转；
7. 结束后自动关闭服务并删除临时数据库。

测试不会读写 `server/data/qingpao.db`，可以随时运行。

---

## 数据与备份

- 默认数据库：`server/data/qingpao.db`。
- 启用 WAL 模式，运行中会同时出现 `-wal` / `-shm` 文件，备份时不要只复制主文件。
- 建议停服后复制整个 `server/data/` 目录，或使用 SQLite 的 `.backup` 命令做一致性备份。
- 当前服务端按单进程设计，适合单机小规模运营。需要多实例时，应改用独立数据库服务并补充并发控制。

---

## 上线前必须处理

这是一个可运行的完整原型，但以下事项在正式运营前必须补齐：

1. **修改默认后台密码和令牌密钥**：设置强随机 `ADMIN_PASSWORD` 与 `ADMIN_TOKEN_SECRET`，不要使用 `admin123`。
2. **限制谁能改价**：云服务模式下 `services` 的更新策略是「任何已登录用户」，自建后端模式下 `OWNER_PHONES` 留空同样是任何注册用户。对外运营前必须收紧：云端可把更新策略改成只允许店主账号（例如建一张 `price_managers(owner_id)` 表，策略改为 `EXISTS (...)`），自建后端则设置 `OWNER_PHONES=店主手机号`。否则等于把定价权开放给所有用户。
3. **接入微信身份体系**：云服务模式已用 `wx.login` + 微信登录建立身份；自建后端模式仍是手机号 + 密码账号（令牌与后台令牌隔离），生产环境建议补 `getPhoneNumber` 或手机号实名，并把账号与 `openid` 绑定。
4. **配置 HTTPS 与合法域名**：小程序正式环境必须使用 HTTPS。走云服务时要把 `mp-api.app.workbuddy.host` 加入 request 合法域名；走自建后端时配置自己的已备案域名。`urlCheck: false` 仅用于开发。
5. **替换客服联系方式**：目前客服微信写死为 `qingpao_service`，请替换为实际账号或企业客服。
6. **补充支付能力**：当前只记录「起步价」和费用快照，没有在线支付、退款、垫付结算。代买类服务需要设计清楚垫付和实报实销流程。
7. **补充通知能力**：目前没有订阅消息、短信或电话通知。派单后需要运营人员主动联系客户。
8. **完善权限与审计**：后台目前只有一个管理员角色，没有操作日志、多账号、细粒度权限。
9. **增加接口防护**：正式环境应给下单接口增加频率限制、验证码或风控，防止刷单。
10. **隐私与合规**：订单会收集联系人、手机号和地址，需要准备隐私政策、用户协议，并按业务要求做数据保留与删除策略。
11. **替换示例服务与文案**：六个服务和价格是演示数据，应在后台上线前按实际业务调整。
12. **确认已联动**：保持 `DATA_SOURCE: 'cloud'`，在真机登录后下一单，确认首页不再显示「· 演示」、订单出现在「我的订单」里；否则数据只会留在手机本地的演示层。
13. **地图与隐私接口**：小程序需在公众平台「开发管理 → 接口设置」中申请 `wx.chooseLocation` / `wx.getLocation`（`app.json` 已声明 `requiredPrivateInfos`），并在「用户隐私保护指引」中说明位置信息的用途，否则真机上选点会被拒绝。
14. **云服务配额**：云数据库与登录按 WorkBuddy 云服务配额计费，正式放量前确认额度；环境被停用后小程序会自动回落到演示数据。

---

## 常见问题

**端口 3000 被占用**

```bash
PORT=3100 npm start
```

**小程序提示「不在以下 request 合法域名列表中」**

本地开发请确认 `project.config.json` 的 `setting.urlCheck` 为 `false`；正式环境请配置 HTTPS 合法域名。

**真机无法连接本地服务**

不要使用 `127.0.0.1`，改成电脑局域网 IP；确认手机和电脑同一网络，防火墙放行服务端口。

**Node 启动时报 `node:sqlite` 相关错误**

请升级到 Node.js 24 或更高版本，运行 `node -v` 检查。

**后台登录后很快失效**

登录令牌默认 12 小时有效，重新登录即可。若服务端使用临时 `ADMIN_TOKEN_SECRET` 或数据库目录被删除，旧令牌也会失效。

**真机上地图选点没反应 / 提示权限被拒绝**

先确认 `app.json` 里有 `requiredPrivateInfos: ["getLocation","chooseLocation"]`，再到微信公众平台「开发管理 → 接口设置」申请对应接口权限。用户拒绝授权时仍可手动输入地址，不影响下单。

**发布后接口返回「链接不完整」**

公网发布实例要求每个请求带 `sharecode`。检查 `miniprogram/config.js` 的 `SHARE_CODE` 是否和发布链接里的一致；换用自己的域名时把它留空。

**首页一直显示「· 演示」，登录后也看不到云端订单**

说明云服务探测失败，小程序回落到了本地演示数据。按顺序检查：

1. 微信公众平台「开发管理 → 服务器域名」是否把 `mp-api.app.workbuddy.host` 加进了 request 合法域名；
2. 手机网络是否正常，vConsole 里是否有 `[WorkBuddy Cloud] request failed`（`url not in domain list` 就是域名没配）；
3. 云服务是否被停用或额度耗尽（WorkBuddy 云服务管理面板可看状态与用量）。

**点「微信一键登录」提示未打开微信登录 / 未绑定小程序**

这是应用侧的登录开关和微信绑定没就绪，不是代码问题。在 WorkBuddy 的小程序应用空间完成微信绑定，并打开微信登录开关后再试。

# MyLife

个人生活管理 App，做成 PWA：手机上添加到主屏幕后像普通 App 一样用，电脑上直接用浏览器打开。

目前完成的模块：**目标**、**任务**、**日历**、**习惯**、**记账**、**日记**、**身心健康**、**收藏**、**食谱**（含餐单、买菜清单）。打开 App 先看到首页（总览）：今天要做的、模块格子、接下来 7 天、目标进度、本月数字、那年今天，每一行都点得进去，首页只看不改（规则在 `src/lib/overview.ts`）；模块里左上角「⌂ 首页」回首页，右下角 ⋯ 直接切换模块。

每一页右下角的紫色 ＋ 是快速添加：点了再点一样（任务、记一笔、日记、事件、记饮食、喝水 +1、收藏、目标），打开那个模块原本的新增面板，存好后停在原页。首页右上角 🔍 一次搜遍所有模块。删掉的东西先进首页最下面的「回收站」，30 天内可以还原，满 30 天自动永久删除（照片一起删）。完成或取消满 30 天的任务会收进归档，画面上看不出差别（第一次会先在首页问要不要下载备份）。规则详见 `docs/2026-11-25-quick-add-search-trash-design.md`。

首页「回顾」：每周、每月、每年回顾（完成的任务、习惯、花费、心情、身体、这段时间的好事，每个数字都点得进去），最下面三个问题写成一篇「反思」日记；「生活时间线」把日记、完成的目标和里程碑、看完 / 去过的收藏、不重复的事件、第一次煮的菜、存够的钱排成一条。「资料健康」（设置里，有建议时首页最下面也有一行）：照片和最大一份资料用了多少、上次下载备份、同步，加上断掉的关联、可能记重的、不完整的资料，只给建议，修的按钮要自己按。改习惯的安排或每天目标、改预算，从改的那天（那个月）起才用新的，以前的数字不会变。规则详见 `docs/2026-11-25-review-timeline-health-design.md`（计算在 `src/lib/review.ts`、`timeline.ts`、`health.ts`）。

首页最下面「设置」：主题颜色（紫、粉、蓝、绿、黄、杏、缤纷，后五个直接用色卡的颜色）、深色模式（跟着手机 / 浅色 / 深色）、首页模块的顺序，加上导出、恢复、回收站、资料健康、帐号。颜色都写在 `src/lib/themes.ts`（字和底色的对比有测试），App 里不写死颜色（`ui.test.ts` 会检查）。字全部用手机自带的。规则详见 `docs/2026-11-25-polish-themes-design.md`。外观（格子布背景、平贴的白卡片、分页按钮、渐变、线条图示）见 `docs/2026-12-29-new-look-design.md`。

## 用到的东西

| 部分 | 用什么 | 费用 |
|---|---|---|
| 网页 | React + Vite + Tailwind，放在 GitHub Pages | 免费 |
| 数据和登录 | Firebase（Firestore + Authentication），Spark 免费方案 | 免费 |

没有用 AI，没有付费服务，没有自己的域名。

## 为什么平时不需要维护

- 网站发布后就是一堆静态文件，放着不动就能一直用
- Firebase 免费方案不会因为长时间没人用而暂停
- 数据会缓存在手机和电脑上，没网也能看、能改，联网后自动同步
- 所有软件包都锁定了精确版本（`package.json` + `package-lock.json`），以后重新构建得到的结果一样

## 备份数据

首页最下面点「导出数据」，会下载一个 JSON 文件，里面是全部任务（包括归档的）、习惯、习惯记录、记账（账目、账户、预算、固定支出、存钱目标）、日记文字、身心健康（每天的记录、SOP 清单和打勾记录）、收藏、目标、日历事件和分类。照片比较大，另外用首页的「导出照片」导出成一个文件。

文件里有版本号（`schemaVersion`），以前没有版本号的备份当作版本 1。

## 从备份恢复

首页最下面点「从备份恢复」，选资料备份和／或照片备份，先看预览再按「恢复」。规则（详见 `docs/2026-11-24-backup-restore-design.md`）：

- 只加不删：备份里的每一条放回去，同一条用备份的版本；备份之后新加的保留
- 设置（分类、账户、收藏夹、SOP）合并，现在才有的保留
- 开始写入前先下载一份现在的资料（`mylife-恢复前-日期.json`）；要连网
- 同一份恢复两次结果一样；中途失败可以再试一次

## 修改代码

需要 Node 22 或以上版本。

```bash
npm install     # 安装依赖
npm run dev     # 本地运行，浏览器打开显示的网址
npm test        # 跑测试（日期计算、重复任务、视图分组、习惯统计、记账计算、日记统计、身心健康统计、收藏、备份恢复、写入规则、返回键、目标、日历重复规则、搜索、回收站、任务归档）
```

选 emoji 的面板用的全部 emoji 和中文名称在 `src/lib/emojiData.ts`，由 `scripts/emoji-data.mjs` 产生（Emoji 15.0 + CLDR 中文名称，App 不连网拿）。以后想加新的 emoji，照脚本开头的说明跑一次。

推送到 `main` 分支后，GitHub Actions 会自动测试、构建，并发布到 GitHub Pages（见 `.github/workflows/deploy.yml`）。发布后，手机或电脑打开 App、或从背景切回来时会发现新版，下载好后自动刷新一次（`src/main.tsx` 的 `registerSW`）。几年后如果这个流程因为 GitHub 更新而报错，通常只需要把 workflow 里 `actions/...@v4` 这类版本号改成最新版。已经发布的网站不受影响。

## 文件说明

| 文件 | 作用 |
|---|---|
| `src/firebase.ts` | Firebase 项目配置 |
| `src/store/` | 所有数据读写：每个模块一个文件；`core.ts` 是共用的路径、写入追踪（同步状态）、共用监听、每月一份的写法 |
| `src/lib/` | 日期、重复任务、视图分组、习惯统计（连续天数、完成率、热力图）、记账（金额、余额、预算、到期日）、日记（那年今天、回顾、搜索）、身心健康（睡眠、SOP 周期、趋势）的计算，以及备份检查和恢复规则（都有测试） |
| `src/pages/` | 页面 |
| `src/ui.tsx` | 共用的样式和弹出面板 |
| `firestore.rules` | 数据权限规则：每个人只能读写自己的数据。这个文件只是留底，实际生效的是贴在 Firebase 控制台 Firestore → Rules 里的那份，改了要重新贴 |
| `docs/` | 每个模块的设计记录 |

## 数据结构（Firestore）

写入规则（详见 `docs/2026-11-24-write-rules-design.md`）：

- 删除留记号，不直接删（回收站）：每条一份的写 `deletedAt`；每月一份的写 `deleted.{id}`；读的时候跳过
- 修改只写改过的栏位，不会盖掉删除记号；换月份时旧月份留记号
- 监听共用：每份资料只开一个监听，切换页面不重开，登出时关掉
- 回收站用监听本来就读到的删掉的东西（不另外读）；还原 = 拿掉记号；永久删除（手动或满 30 天）在交易里先从服务器确认还在回收站才删，要连网

```
users/{uid}/tasks/{id}                    （任务、习惯、固定支出、存钱目标、收藏项：deletedAt = 删掉的时间，在回收站里）
  title, notes        文字
  date                'YYYY-MM-DD' 本地日期；null = 收件箱或以后再说
  someday             true = 以后再说
  repeat              none | daily | weekly | monthly | yearly
  category            分类名称或 null
  important           是否重要
  status              open | done | cancelled
  closedAt            完成或取消的时间（毫秒）
  nextId              重复任务完成时生成的下一次任务 id
  createdAt           创建时间（毫秒）

users/{uid}/habits/{id}
  name, emoji         名称和 emoji
  category            习惯分类名称或 null
  kind                check（打勾）| count（数量）| duration（时长，分钟）
  target, unit        每天目标和单位
  schedule            { type: 'daily' } | { type: 'days', days: [1,3,5] }（0=周日）| { type: 'weekly', times: 3 }
  start               'YYYY-MM-DD' 从这天开始算
  pauses              [{ from, to }]，to 为 null 表示正在暂停
  past                以前的安排和目标 { 'YYYY-MM-DD': { schedule, target } }，key 是那套用到哪天为止；
                      某天用第一个不早于那天的，没有就用现在的（改安排不改写过去，见 src/lib/habits.ts 的 ruleOn）
  createdAt           创建时间（毫秒）

users/{uid}/habitLogs/{habitId}_{YYYY}      每个习惯每年一份
  habitId, year
  days                { 'YYYY-MM-DD': { v: 数值, skip?: true, note?: 文字 } }

users/{uid}/meta/settings
  categories          任务分类 [{ name, color }]
  habitCategories     习惯分类 [{ name, color }]
  theme               主题颜色：lav | pink | blue | green | yellow | apricot | mix（没有 = lav；这台设备另外记在 localStorage，打开时先用）
  dark                深色模式：auto（跟着手机，预设）| light | dark
  homeOrder           首页模块的顺序 [模块 id]；没有 = 原本的顺序，以后新加的模块排在后面

金额一律存「分」的整数（RM 12.50 存 1250）

users/{uid}/finance/{YYYY-MM}             每个月的账一份
  month
  deleted             { [id]: 删除时间 }（删掉的、换到别的月份的）
  txs                 { [id]: { type, amount, currency, original, rate, category,
                        account, toAccount, date, note, billId, createdAt } }
                      type: expense | income | transfer | refund | adjust
                      amount 是马币；外币时 original 是外币金额、rate 是 1 外币 = 多少马币

users/{uid}/meta/finance
  accounts            [{ id, name, emoji, kind: daily | saving, opening, archived }]
  expenseCats, incomeCats   [{ name, emoji }]
  budget              { total, byCategory: { 分类: 金额 } }（这个月起用的）
  pastBudgets         以前的预算 { 'YYYY-MM': budget }，key 是那套用到哪个月为止（见 src/lib/finance.ts 的 budgetFor）
  lastRates           每种外币上次用的汇率

users/{uid}/bills/{id}                    固定支出
  name, emoji, amount, category, account
  repeat              { type: 'monthly', day } | { type: 'yearly', month, day }

users/{uid}/savings/{id}                  存钱目标
  name, emoji, target, deadline
  moves               [{ date, amount（存入为正、取出为负）, note }]

users/{uid}/journal/{YYYY-MM}             每个月的日记一份
  month
  deleted             { [id]: 删除时间 }
  entries             { [id]: { type, date, mood, title, body, items, photos,
                        tags, place, review?, createdAt, updatedAt } }
                      review：回顾写的反思是哪一段（week:2026-11-16、month:2026-11、year:2026）
                      type: diary | note | gratitude | reflection
                      mood: 1 ✨ 很好 … 5 ☔️ 很差，或 null
                      items: 感恩的 3 行；photos: [{ id, bytes }]，最多 4 张

users/{uid}/journalPhotos/{id}            { data }  压缩后的大图（JPEG，长边 1600）
users/{uid}/journalThumbs/{id}            { data }  小图（长边 320），列表只读小图
（日记里的 mood 是旧数据：心情已经搬到身心健康，那天没在身心健康记心情时才用它）

users/{uid}/wellness/{YYYY-MM}            每个月一份
  days                { 'YYYY-MM-DD': { mood, energy, stress（1 最好 … 5 最差）,
                        sleep: { bed, wake, quality }（记在醒来那天）,
                        exercise: [{ id, kind, minutes, note }], symptoms, weight（kg）, note } }

users/{uid}/sopRuns/{sopId}_{YYYY}        SOP 打勾记录，每个清单每年一份
  sopId, year
  runs                { 周期: { done: [步骤 id], complete, at } }
                      周期：'2026-11-23' | 'W2026-11-23'（那周周一）| 'M2026-11' | '2026-11-23#id'（需要时）

users/{uid}/meta/wellness
  sops                [{ id, name, emoji, freq, time, steps: [{ id, text }] }]
  exerciseKinds, symptoms, waterHabitId（null = 自动找名字带「水」的数量习惯）

users/{uid}/meta/collections
  folders             [{ id, name, emoji, statuses（最后一个算完成）, fields: [{ id, name, type, options, price }],
                        layout: list | grid, hidden }]
  deletedFolders      回收站里的收藏夹（删除时从 folders 搬过来，加 deletedAt；里面的项写同一个 deletedAt）

users/{uid}/meta/system
  schemaVersion       资料版本（现在是 4：2 = 删除改成留记号，3 = 完成很久的任务搬进 taskArchive，
                      4 = 习惯 past、预算 pastBudgets、日记 review）；资料比 App 新时页面顶部提示更新
  archiveStarted      true = 已经在首页按过「开始归档」（第一次归档前先问要不要下载备份）
  lastBackup          上次下载备份的时间（毫秒，哪台设备下载都算；资料健康用来提醒）
  healthIgnore        { [那一组的 key]: 时间 }：资料健康按过「不是重复」的
                      以后改结构：新栏位尽量可选、不升版本；必须改旧资料时版本 +1，
                      在 src/lib/backup.ts 的 UPGRADES 加一步（恢复旧备份用），再加启动迁移（先提示下载备份，每一步可重跑）

users/{uid}/taskArchive/{YYYY-MM}         完成或取消满 30 天的任务，按完成的月份每月一份：tasks.{id} = 任务的全部栏位，deleted.{id} = 搬回任务清单时留的记号
                      App 把任务清单和归档合成一份清单显示（同一个 id 用任务清单那份）；改归档的任务时先搬回任务清单再改；
                      每台设备每天检查一次，在交易里搬（规则在 src/lib/archive.ts）

users/{uid}/goals/{id}                    每个目标一份
  （任务、习惯、存钱目标有 goalId：属于哪个目标，最多一个；目标里不另外存清单）
  title, emoji, note, level（life | year | month）, period（'2027' / '2026-12' / null）, due,
  status（todo | doing | paused | done | cancelled）,
  progress            { type: manual, pct } | { type: number, start, current, target, unit } | { type: milestones }
                      | { type: linked, by: tasks | habits | savings }（按关联的东西自动算）
  milestones          { [id]: { text, done, doneAt, order } }（一个一个写）
  log                 [{ id, date, kind（progress | status | milestone）, value, status, note }]（只加不改）

users/{uid}/events/{id}                   日历事件每个一份（deletedAt = 删掉的时间）
  title, emoji, note, start, end（第一天和最后一天）, time, endTime（'HH:MM'；全天的是 null）
                      日期和时间都是当地的，不换算时区，出国看也是当时填的时间
  repeat（none | daily | weekly | monthly | yearly）, until（最后一次最晚哪天开始；null 一直重复）
                      每一次都从 start 往后算：每月 31 号遇到小月放月底，2/29 平年放 2/28；
                      一次的长度不能比重复间隔长
  skips               「只删这一次」删掉的那几次的开始日期；改开始日期或重复方式时清空
  （没有提醒通知：准时推送要一台一直开着的服务器）
  日历上也显示其他模块有日期的东西（任务、固定支出、存钱截止、目标截止日、日记、健康、习惯、收藏的日期栏位），
  每次从读到的资料现场算，不另外存；点了跳到那个模块打开那一项，按返回回到日历（规则在 src/lib/calendar.ts）

users/{uid}/recipes/{id}                  每道食谱一份（deletedAt = 删掉的时间）
  name, emoji, photos（和日记共用照片集合，第一张是封面）, category, tags, servings（原本几人份）,
  prep, cook（分钟）, difficulty, ingredients: [{ id, name, qty（null = 适量）, unit, note, alt（可以换）}],
  steps, equipment, note, source, status（try | tried | fav）, rating, kcal（每份）,
  cooked: [{ id, date, rating, note, entryId }]（煮过的纪录，只加不改）
  看的时候换算份数，原本的份量不改；分类和标签不另存设定（预设的 + 用过的）

users/{uid}/meals/{YYYY-MM}               餐单每月一份：meals.{id} = { date, slot（breakfast | lunch | dinner | snack）,
                      recipeId, title, emoji（食谱不见了时的备用）, servings, note, status（planned | cooked | skipped）, cookedId }
                      删除留 deleted 记号；标「煮了」会在食谱 cooked 加一条，改回时用 cookedId 拿掉
users/{uid}/grocery/{id}                  买菜清单一张一份：name, emoji, items.{id} = { name, amounts: [{ qty, unit }]
                      （单位不一样分开，不换算）, category, note, price（分）, checked, from（哪几道菜）, order }

users/{uid}/food/{YYYY-MM}                饮食纪录每月一份：foods.{id} = { date, slot, name, emoji, qty（几份）, serving（一份是多少）,
                      kcal（这一笔，存下来）, ref（meal: / recipe: / mine: 来源，内置的是 null）}；删除留 deleted 记号
users/{uid}/foods/{id}                    我的食物（内置表没有的）：name, emoji, kcal（一份）, serving
  减肥目标在 meta/wellness 的 diet：sex, birthYear, height, activity, targetWeight, pace, kcal（自己填的，null 用建议的）,
  addExercise, startWeight, startDate；建议目标用 Mifflin-St Jeor × 活动量 − 每周目标，最少 1,200（src/lib/diet.ts）
  内置约 160 种常见食物在 src/lib/foods.ts（大概数字）

users/{uid}/items/{id}                    收藏的每一项一份（感想可以很长）
  folderId, title, status, values: { 栏位 id: 值 }, photos（和日记共用 journalPhotos / journalThumbs）,
  link, tags, note, rating（1–5 星）, review（感想）, notes: [{ id, date, text }], doneAt
```

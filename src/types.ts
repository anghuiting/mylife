export type Repeat = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly'

// 模块（首页格子、切换、跳转用）
export type Module = 'goals' | 'tasks' | 'calendar' | 'habits' | 'finance' | 'journal' | 'wellness' | 'collections' | 'recipes'

// 页面：首页、模块，和从首页进去的回顾、时间线、资料健康、设置（不是模块，没有格子）
export type Page = 'home' | Module | 'review' | 'timeline' | 'health' | 'settings'

// 从日历跳到某个模块时要打开什么：那一项的 id、那一天、收藏的文件夹、要记的固定支出、记账的哪一页
// period：从首页进回顾时先看周、月还是年；month：记账停在哪个月（'YYYY-MM'）
export type Target = { id?: string; date?: string; folderId?: string; billId?: string; editBill?: string; tab?: 'savings' | 'meals' | 'grocery' | 'diet'; amount?: number; note?: string; period?: 'week' | 'month' | 'year'; month?: string }

export type Task = {
  id: string
  title: string
  notes: string
  date: string | null // 'YYYY-MM-DD'，本地日期；null 表示在收件箱或以后再说
  someday: boolean
  repeat: Repeat
  category: string | null
  important: boolean
  status: 'open' | 'done' | 'cancelled'
  closedAt: number | null // 完成或取消的时间（毫秒）
  nextId?: string | null // 重复任务完成时生成的下一次，撤销完成时用来删掉它
  goalId?: string | null // 属于哪个目标（最多一个）；旧资料没有
  createdAt: number
  archived?: boolean // 在归档里（taskArchive）；只在记忆里，不存
}

// 日历事件：users/{uid}/events/{id}；日期和「几点」都是当地的，不换算时区
export type CalEvent = {
  id: string
  title: string
  emoji: string
  note: string
  start: string // 第一天 'YYYY-MM-DD'
  end: string // 最后一天，一天的事和 start 一样
  time: string | null // 开始时间 'HH:MM'；null 表示全天
  endTime: string | null // 结束那天的结束时间；全天的是 null
  repeat: Repeat
  until: string | null // 最后一次最晚哪天开始；null 表示一直重复
  skips: string[] // 「只删这一次」删掉的那几次的开始日期
  createdAt: number
  updatedAt: number
}

// 食谱：users/{uid}/recipes/{id}；原本的份量是准的，看的时候换算份数不会改它
export type RecipeStatus = 'try' | 'tried' | 'fav' // 想试 / 试过 / 最爱
export type Difficulty = 'easy' | 'medium' | 'hard'
export type Ingredient = { id: string; name: string; qty: number | null; unit: string; note: string; alt: string } // qty null = 适量 / 少许（写在 unit）
export type Cooked = { id: string; date: string; rating: number | null; note: string; entryId: string | null }
export type Recipe = {
  id: string
  name: string
  emoji: string
  photos: JournalPhoto[] // 第一张是封面
  category: string | null
  tags: string[]
  servings: number // 原本几人份，预设 1
  prep: number | null // 准备几分钟
  cook: number | null // 煮几分钟
  difficulty: Difficulty | null
  ingredients: Ingredient[]
  steps: string[]
  equipment: string
  note: string
  source: string // 网址或说明
  status: RecipeStatus
  rating: number | null // 1–5
  kcal: number | null // 每份卡路里（减肥管理用）
  cooked: Cooked[] // 煮过的纪录，只加不改
  createdAt: number
  updatedAt: number
}

// 餐单：users/{uid}/meals/{YYYY-MM}，meals 里一餐一项；有食谱的用 recipeId 找，title / emoji 是食谱不见了时的备用
export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snack'
export type Meal = {
  id: string
  date: string
  slot: MealSlot
  recipeId: string | null
  title: string
  emoji: string
  servings: number
  note: string
  status: 'planned' | 'cooked' | 'skipped'
  cookedId: string | null // 标「煮了」时加到食谱「煮过」的那一条
  createdAt: number
}

// 买菜清单：users/{uid}/grocery/{id}；每一样在 items 里，一样一样写
export type Amount = { qty: number | null; unit: string; max?: number | null } // qty null = 适量（或写在 unit 的「少许」）；max 是范围（2-3 个）的上限
export type GroceryItem = {
  name: string
  amounts: Amount[] // 单位不一样的分开（不换算）
  category: string
  note: string
  price: number | null // 估计价钱（分）
  checked: boolean
  from: string[] // 哪几道菜要用
  order: number
}
export type GroceryList = { id: string; name: string; emoji: string; items: Record<string, GroceryItem>; createdAt: number; updatedAt: number }

export type Category = { name: string; color: string }

export type HabitKind = 'check' | 'count' | 'duration'

export type Schedule =
  | { type: 'daily' }
  | { type: 'days'; days: number[] } // 0=周日 … 6=周六
  | { type: 'weekly'; times: number } // 每周 N 次，哪天都行

export type Pause = { from: string; to: string | null } // [from, to) 不算；to 为 null 表示正在暂停

// 改安排或每天目标以前的规则：key 是那套规则用到哪天为止（含），见 lib/habits 的 ruleOn
export type HabitRule = { schedule: Schedule; target: number }

export type Habit = {
  id: string
  name: string
  emoji: string
  category: string | null
  kind: HabitKind
  target: number // 每天目标；check 固定为 1
  unit: string
  schedule: Schedule
  start: string // 'YYYY-MM-DD'，从这天开始算
  pauses: Pause[]
  goalId?: string | null // 属于哪个目标
  past?: Record<string, HabitRule> // 以前的安排和目标；旧资料没有
  createdAt: number
}

export type DayLog = { v: number; skip?: boolean; note?: string }

export type Logs = Record<string, DayLog> // 一个习惯：'YYYY-MM-DD' → 当天记录

export type Currency = 'MYR' | 'SGD' | 'CNY' | 'THB'

export type TxType = 'expense' | 'income' | 'transfer' | 'refund' | 'adjust'

// 金额一律是「分」的整数，amount 是马币
export type Tx = {
  id: string
  type: TxType
  amount: number // adjust 可以是负数，其他都是正数
  currency: Currency
  original: number | null // 外币金额（分）；马币为 null
  rate: number | null // 1 外币 = 多少马币
  category: string | null
  account: string
  toAccount: string | null // 转账的目标账户
  date: string
  note: string
  billId: string | null // 从固定支出记的
  createdAt: number
}

export type Account = { id: string; name: string; emoji: string; kind: 'daily' | 'saving'; opening: number; archived: boolean }

export type FinCat = { name: string; emoji: string }

export type Budget = { total: number | null; byCategory: Record<string, number> }

export type FinanceSettings = {
  accounts: Account[]
  expenseCats: FinCat[]
  incomeCats: FinCat[]
  budget: Budget
  pastBudgets?: Record<string, Budget> // 以前的预算：key 是那套预算用到哪个月为止（含）；旧资料没有
  lastRates: Partial<Record<Currency, number>>
}

export type Bill = {
  id: string
  name: string
  emoji: string
  amount: number
  category: string
  account: string
  repeat: { type: 'monthly'; day: number } | { type: 'yearly'; month: number; day: number }
  createdAt: number
}

export type SavingGoal = {
  id: string
  name: string
  emoji: string
  target: number
  deadline: string | null
  moves: { date: string; amount: number; note: string }[] // 存入为正，取出为负
  goalId?: string | null // 属于哪个目标
  createdAt: number
}

export type JournalType = 'diary' | 'note' | 'gratitude' | 'reflection'

export type Mood = 1 | 2 | 3 | 4 | 5 // 1 = ✨ 很好 … 5 = ☔️ 很差

export type JournalPhoto = { id: string; bytes: number } // bytes 是大图大小，用来估算空间

export type Entry = {
  id: string
  type: JournalType
  date: string
  mood: Mood | null
  title: string
  body: string
  items: string[] // 感恩类的 3 行
  photos: JournalPhoto[]
  tags: string[]
  place: string
  review?: string // 回顾写的反思：那一段的 key（week:2026-11-16、month:2026-11、year:2026），见 lib/review
  createdAt: number
  updatedAt: number
}

export type Level = Mood // 1 = 最好 … 5 = 最差

export type SopFreq = { type: 'daily' } | { type: 'days'; days: number[] } | { type: 'weekly' } | { type: 'monthly' } | { type: 'ondemand' }

export type Sop = {
  id: string
  name: string
  emoji: string
  freq: SopFreq
  time: string | null // 'HH:MM'，用来排序
  steps: { id: string; text: string }[]
  createdAt: number
}

export type SopRun = { done: string[]; complete: boolean; at: number } // complete 是打勾当时算的，以后改步骤不变

export type Exercise = { id: string; kind: string; minutes: number; note: string }

export type WellDay = {
  mood: Mood | null
  energy: Level | null
  stress: Level | null
  sleep: { bed: string | null; wake: string | null; quality: Level | null } // 记在醒来那天
  exercise: Exercise[]
  symptoms: string[]
  weight: number | null // kg
  note: string
}

export type WellnessSettings = {
  sops: Sop[]
  exerciseKinds: { emoji: string; name: string }[]
  symptoms: string[]
  waterHabitId: string | null // null = 自动找名字带「水」的数量类习惯
  diet?: DietSettings | null // 减肥目标；没设定是 null（旧资料没有这个栏位）
}

// 减肥目标：建议的每天千卡按这些算；开始体重和日期是第一次设定时记下的
export type DietSettings = {
  sex: 'f' | 'm'
  birthYear: number
  height: number // cm
  activity: 'low' | 'light' | 'moderate' | 'high'
  targetWeight: number
  pace: number // 每周减几 kg
  kcal: number | null // 自己填的每天目标；null 用建议的
  addExercise: boolean // 运动消耗加回「还可以吃」
  startWeight: number
  startDate: string
}

// 饮食纪录：users/{uid}/food/{YYYY-MM}，foods 里一笔一项；千卡存下来，以后改食物表不会改到过去
export type FoodEntry = {
  id: string
  date: string
  slot: MealSlot
  name: string
  emoji: string
  qty: number // 吃了几份
  serving: string // 一份是多少（「1 碗」）
  kcal: number // 这一笔的千卡
  ref: string | null // 'meal:<id>' 从餐单加的、'recipe:<id>'、'mine:<id>'；内置的是 null
  createdAt: number
}

// 我的食物（内置表没有的）：users/{uid}/foods/{id}
export type MyFood = { id: string; name: string; emoji: string; kcal: number; serving: string; createdAt: number }

export type FieldType = 'text' | 'number' | 'date' | 'select'

export type CField = { id: string; name: string; type: FieldType; options?: string[]; price?: boolean } // price：数字存「分」

export type Folder = {
  id: string
  name: string
  emoji: string
  statuses: string[] // 最后一个算完成；[] = 没有状态
  fields: CField[]
  layout: 'list' | 'grid'
  hidden: boolean
  createdAt: number
}

export type ItemNote = { id: string; date: string; text: string }

export type Item = {
  id: string
  folderId: string
  title: string
  status: string | null
  values: Record<string, string | number | null> // 栏位 id → 值
  photos: JournalPhoto[]
  link: string
  tags: string[]
  note: string
  rating: number | null // 1–5 星，5 最好
  review: string // 感想，不限字数
  notes: ItemNote[]
  doneAt: string | null // 变成最后一个状态的日期
  createdAt: number
  updatedAt: number
}

// deletedFolders：回收站里的收藏夹（删除时从 folders 搬过来），folders 只有现在用的
export type CollectionsSettings = { folders: Folder[]; deletedFolders?: BinnedFolder[] }
export type BinnedFolder = Folder & { deletedAt: number }

// ---------- 目标 ----------

export type GoalLevel = 'life' | 'year' | 'month'
export type GoalStatus = 'todo' | 'doing' | 'paused' | 'done' | 'cancelled'
export type LinkBy = 'tasks' | 'habits' | 'savings'
// 每个目标选一种进度方式
export type GoalProgress =
  | { type: 'manual'; pct: number } // 0–100
  | { type: 'number'; start: number; current: number; target: number; unit: string } // 可以往下减（体重、负债）
  | { type: 'milestones' } // 完成几个里程碑算几成
  | { type: 'linked'; by: LinkBy } // 按关联的任务、习惯或存钱目标自动算
// 里程碑按 id 存，每个单独写：两台设备同时打勾不同的里程碑，两边都会留下；order 决定顺序
export type Milestone = { text: string; done: boolean; doneAt: string | null; order: number }
// 进度记录：写下当时的文字，以后改目标的设定也不会变
export type GoalLog = { id: string; date: string; kind: 'progress' | 'status' | 'milestone'; value: number | null; status: GoalStatus | null; note: string }

export type Goal = {
  id: string
  title: string
  emoji: string
  note: string
  level: GoalLevel
  period: string | null // 年度 '2027'；月度 '2026-12'；人生 null
  due: string | null // 'YYYY-MM-DD'；没填时年度 / 月度用那一年 / 那个月的最后一天
  status: GoalStatus
  progress: GoalProgress
  milestones: Record<string, Milestone>
  log: GoalLog[]
  createdAt: number
  updatedAt: number
}

# 餐单和买菜清单（R2）

依据：
- 产品构想 4.11 Meal Planner、4.12 Grocery List；
- 画面预览：https://claude.ai/artifact/EHctPjXYbubXbbSSXxH9Zj（用户 2026-11-24 同意）。

## 放在哪里

- 「食谱」模块上面加三个标签：食谱 / 餐单 / 买菜。记住上次用的标签（`localStorage`，只是方便）。
- 从别处跳过来可以带：
  - `Target.tab`：`'meals'` 或 `'grocery'`；
  - `Target.date`：餐单停在哪一周。

## 资料

```ts
export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snack'
export type Meal = {
  id: string; date: string; slot: MealSlot
  recipeId: string | null // 从食谱选的；直接打字的是 null
  title: string; emoji: string // 选食谱时先抄一份，食谱被删了还看得到；有食谱时画面用食谱现在的名称
  servings: number; note: string
  status: 'planned' | 'cooked' | 'skipped'
  cookedId: string | null // 标「煮了」时加到食谱「煮过」的那一条，取消时拿掉
  createdAt: number
}
export type Amount = { qty: number | null; unit: string } // qty null = 适量（或写在 unit 的「少许」）
export type GroceryItem = { name: string; amounts: Amount[]; category: string; note: string; price: number | null /* 分 */; checked: boolean; from: string[] /* 哪几道菜 */; order: number }
export type GroceryList = { id: string; name: string; emoji: string; items: Record<string, GroceryItem>; createdAt: number; updatedAt: number }
```

- **餐单**：`users/{uid}/meals/{YYYY-MM}`，`meals` 里一餐一项，删除留记号。和日记一样用 `saveInMonth` / `deleteInMonth`，改日期会换月份。
- **买菜清单**：`users/{uid}/grocery/{id}`，一张一份，删除是软删除。
  - 每一样存在 `items.{id}`，改一样只写那一样（`writeFields`），删一样写删除。
  - 两台设备各自打勾不同的东西都会留下。
- 第一次打开「买菜」时，没有清单就先建一张「🛒 买菜」。
- **备份**：
  - `MAPS` 加 `meals: 'meals'`，`MOVABLE` 加 `meals`；
  - `WHOLE` 加 `grocery`；
  - `fetchAll` 加这两个；
  - 恢复预览写「餐单」「买菜清单」。

## 规则（`lib/meals.ts`，有测试）

**餐单**
- `weekDays(date)`：那一周周一到周日。
- `mealsByDay(meals, from, to)`：日期 → 那天的餐，按早餐、午餐、晚餐、点心排，同一餐按加进去的先后。
- 显示名称：有食谱而且找得到，用食谱现在的名称和 emoji；不然用存的 `title` / `emoji`。

**生成买菜清单**
- `weekSources(meals, recipes, from, to)`：
  - 这周有食谱、没跳过的餐，按食谱合起来；
  - 几人份加总（例如番茄炒蛋两次，1 + 2 = 3 人份）；
  - 找不到的食谱不算。
- `groceryFrom(sources)`：
  - 每道食谱的食材按「要的份数 ÷ 原本份数」换算，同名的放一起；
  - 名称前后空白不算，英文不分大小写；
  - `from` 记哪几道菜。
- `addAmount(amounts, a)`：
  - 同单位、都有数量就加起来；
  - 单位不一样就多一项（不换算）；
  - 「适量」（没有数量也没有单位）只留一个，已经有数量的就不再加适量；
  - 「少许」这种没有数量的，同单位只留一个。
- `amountsText(amounts)`：「500 g · 2 只」「适量」。
- `mergeInto(list, generated)`：
  - 清单里还没打勾、同名的，把数量加上去，`from` 合起来；
  - 其他的加成新的一样，种类用 `guessCategory`。
- `guessCategory(name)`：按关键字先猜。顺序是：
  1. 特例（玉米 → 蔬果）；
  2. 蛋奶豆制品；
  3. 肉类海鲜；
  4. 干货调料；
  5. 蔬果；
  6. 都不是 → 其他。
- 手动加一样：用食谱的 `parseIngredient` 读「牛奶 2 盒」。
- 排序：
  - 种类按「蔬果、肉类海鲜、蛋奶豆制品、干货调料、其他」；
  - 每组里没打勾的在前，再按 `order`；
  - 打勾的排在最后一组「已买」。
- 估计总价：没打勾、有价钱的加起来。

## 画面

**餐单**
- ‹ 这周日期 › 和「回到这周」。
- 一天一张小卡：
  - 写「周二 · 今天」；
  - 每一餐一行：餐别、emoji、名称、几人份（不是 1 才写）、状态（✓ 煮了 / 跳过，划掉）、备注；
  - 「＋ 加一餐」。
- 最下面「🛒 用这周的餐单生成买菜清单」。
- **加一餐 / 改一餐**（面板）：
  - 日期、餐别；
  - 「吃什么」：搜索框，下面列出符合的食谱；点一道选中，或者直接用打的字（例如「外面吃」）；
  - 几人份（预设 1）、备注。
  - 新的一餐可以勾「加一个准备任务」，写任务名称（预设「准备：鸡汤」）和日期（预设前一天）。存的时候在任务里加一个。
  - 改的时候：
    - 「煮了」：状态改成 cooked。有食谱的话在食谱「煮过」加一条（日期 = 那餐的日期），并记下 `cookedId`。
    - 「跳过」。
    - 「改回还没煮」：拿掉那条「煮过」。
    - 删除。
  - 点食谱名称可以看那道菜。

**买菜**
- 上面一排清单 chip，加「＋」新清单（打名称）。
- 长按或在清单面板里改名、删除清单。
- 按种类分组的卡片，每样一行：
  - 打勾框、名称；
  - 小字：哪几道菜、备注；
  - 右边是数量、估计价钱。
- 点名称打开这一样的面板，可以改名称、数量、种类、备注、估计价钱，或删掉。
- 下面一个输入框「＋ 加一样（例如 牛奶 2 盒）」，按 Enter 加。
- 「清掉已买的」「记到记账」。记到记账时：
  - 跳到记账，打开「记一笔」；
  - 金额是没打勾的估计总价（都打勾了就用全部的估计总价）；
  - 备注是清单名称，分类选「买菜」（有的话）。
- **生成**（面板）：
  - 「这周的餐单」或「选几道食谱」（勾食谱、改几人份）；
  - 加到哪张清单（或新清单）；
  - 下面是规则说明。

**别的地方**
- **日历**：多一个来源「🍽️ 餐单」。
  - 标题是「早餐 · 番茄炒蛋」，按餐别排在没有时间的事后面。
  - 煮了、跳过的划掉。
  - 点了跳到餐单那一周。
- **首页**：
  - 「今天」卡片多一行「餐单」：今天的几餐，点了到餐单。
  - 接下来 7 天不放餐单（太多了）。
- **记账**：`Target` 加 `amount`、`note`，打开「记一笔」并填好。

## 不做的

- 一次排一整个月、复制上一周：以后再说。
- 买菜清单的单位换算（g 和 kg、杯和毫升）：不做，单位不一样就分开写。

## 实际做法补充

- 从一个模块跳到另一个模块的「‹ 返回」变成通用的：日历跳出去回日历，买菜清单「记到记账」回买菜清单，左上角写原来模块的名称。
- 「生成」面板的一周也可以 ‹ › 换别的周；从餐单按按钮进来时停在那一周。
- 点清单 chip 切换清单；再点一次现在的那张（chip 后面有 ⋯）打开设定，可以改名、换 emoji、删掉整张。
- 改一样的数量用文字「500 g · 2 只」，用 · , 、 分开（`parseAmounts`）。
- 自己加的没写数量就不显示「适量」。
- 加一餐面板里选了食谱，可以点「看食谱 ›」看那道菜（会先关掉面板）。

## 测试（`lib/meals.test.ts`）

- `weekDays`。
- `mealsByDay` 的排序。
- `weekSources`：跳过的不算、几人份加总、食谱不见了不算。
- `groceryFrom`：
  - 换算份数；
  - 同名同单位加总；
  - 不同单位分开；
  - 适量只留一个；
  - 有数量后不再加适量；
  - `from`。
- `mergeInto`：和还没打勾的同名的合起来；已经打勾的不合。
- `guessCategory`：鸡蛋、牛奶、鸡腿、番茄酱、玉米、青葱、面包。
- `amountsText`、排序、估计总价。
- 日历的餐单项目（`lib/calendar.test.ts`）。

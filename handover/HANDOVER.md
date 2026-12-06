# Twist Band 纸样室 · 实切交班工单与裁夹回单

- 班次日期：2026-12-06
- 台：`/workspace` 现有 Twist Band 纸带实验台（未换台、未改物理模型；新增 `src/plan.mjs`、`src/evidence.mjs` 与台内“实切取舍候选”面板、`?archive=` 手机冷开）
- 普通入口（项目根）：`python3 -m http.server 8000` → 浏览器开 `http://localhost:8000/`
- 本单全部动作由台内真实模块执行：`src/bench.mjs`（接段/合口/`slit` 落账/逐刀日志）、`src/order.mjs`（工单门禁/签收）、`src/receiving.mjs`（实夹导槽）、`src/archive.mjs`（冷开回放与来路校验）、`src/paper.mjs`（原格图）。
- 铁律执行情况：**预演/候选一律不记作实划**；每一把实刀都经过 `slit`/`afterStroke`/`nextStroke` 落账并出现在 `executedSequence`、`strokes` 与 CSV；所有原档都经 `openArchive` 冷开重放核对。

## 0. 一页结论（班长先看这里）

| 任务 | 纸号 / 原封 | 真实结果 | 签字状态 | 原证 |
|---|---|---|---|---|
| 直胶中央四刀 | `TW-ST-261206-01` | 4 刀 `L01 L11 L21 L31` → 2 片 8/8；`0:0→3:3` 走不通，四把 Lx1 即断界刀 | 分片原证成立 | `papers/straight-central.cert.json` / `.archive.json` / `.csv` |
| 半扭中央四刀 | `TW-HT-261206-02` | 同 4 刀 → 仍 1 整片 16 格；`0:0—S3—3:3` 直达 | 走路线原证成立 | `papers/twist-central.cert.json` / `.archive.json` / `.csv` |
| L00 首刀半档（手机） | `TW-ORD-261206-03` | 仅实划 `L00`，前缀封存 | 半档可冷开续做 | `order/l00-half.archive.json` |
| 取舍一·少划刀（实际完成） | 同上 | 全单 4 刀 `L00→L32→T00→T23` → 2 片 2/14；小片恰为 `{0:0,3:3}`（A+储料标），B=`0:1` 在大片 | **可签余料** | `order/plan-few-cuts.cert.json` / `.archive.json` / `.csv` |
| 取舍二·小片保面积（实际完成） | 同上（同一半档另开一份） | 全单 8 刀对称组 → 2 片 8/8；A+储料标在外圈环片，B 在内圈片 | **可签余料** | `order/plan-area-8x8.cert.json` / `.archive.json` / `.csv` |
| 收紧 7 刀/小片≥7/护 T00 | 同上真实 L00 位置 | 全枚举 110056 节点：**0 组达标**；7 刀最佳仅 5/11 | **按规挂待账，不签** | `order/tight-7-7-guardT00.ledger.json`、`order/plan-catalog.json` |
| 最小放宽 8 刀/小片≥7/护 T00（实际完成） | 同上 | 唯一达标组即 8/8 对称组，全程未用 T00 | **可签（放宽一刀的留账）** | `order/plan-tight-relax8-7-guardT00.cert.json` / `.archive.json` |
| 接收·Middle guide | 原封 `TW-RCV-261206-04/HT` | 夹号 `MID-810`，8 真实槽，划完仍 1 整片 16 | **实夹签收 accept** | `receiving/middle.cert.json` / `middle.receipt.json` |
| 接收·Outer guide | 同一原封 | 夹号 `OUT-820`，8 真实槽，划完 2 片 8/8 | **实夹退回 return** | `receiving/outer.cert.json` / `outer.receipt.json` |
| 接收·Covered guide | 同一原封 | 夹号 `COV-830`，前 7 刀真实在账，第 8 槽实物遮住、未读 | **待补回单 pending** | `receiving/covered.pending.cert.json` / `covered.pending.receipt.json` |

复核：`node --test` → **37/37 通过**（原基线 30 + 新增 7）；`node tools/verify-handover.mjs` → **41/41 通过**，并生成 `verification-report.json`、`receiving/import-guard-report.json`、`receiving/cold-resume-report.json` 与全量 `manifest.json`（含 sha256）。真实 Chromium 手机/桌面 E2E → **11/11 通过、0 控制台错误**，见 `e2e/e2e-report.json` 与截图。

---

## 1. 两张新纸：真接四段、直胶 / 半扭各一

两张都是本轮新取纸，均按 `0→1→2→3` 次序真实接齐四段后才合口（`attach` 拒绝跳段，`closeBand` 要求四段齐备）。原格记法 `x:y`：`x` 段号、`y` 列号，均 0..3；`Lxy` 为同段列 `y→y+1` 的刀，`Txy` 为同列段 `x→x+1` 的刀；四条胶口 `S0..S3` 只合不裁，任何工单都不能把 S 记成实划（测试 `paper | a glued pair cannot be cut...` 锁定）。

### 1.1 合口反接表（台内 `graph()` 实算，证书 `gluePairs`）

| 胶口 | 直胶 `TW-ST-261206-01`：末段列 y 接首段列 y | 半扭 `TW-HT-261206-02`：末段列 y 接首段列 `3−y` |
|---|---|---|
| S0 | `3:0 ↔ 0:0` | `3:0 ↔ 0:3` |
| S1 | `3:1 ↔ 0:1` | `3:1 ↔ 0:2` |
| S2 | `3:2 ↔ 0:2` | `3:2 ↔ 0:1` |
| S3 | `3:3 ↔ 0:3` | `3:3 ↔ 0:0` |

### 1.2 各按 `L01、L11、L21、L31` 做四把真刀

执行序列两纸相同（逐刀 `slit`，CSV 含纸号、合口类型、刀序、刀号、真实端点、每刀后片面积）：

```
1 L01 0:1 ↔ 0:2
2 L11 1:1 ↔ 1:2
3 L21 2:1 ↔ 2:2
4 L31 3:1 ↔ 3:2
```

旧投影只见纸宽、格数、刀数：两纸投影票均为 `W4x4 CELLS 16 CUTS 4`（`papers/legacy-projection.json` 记 `equal:true`，并对应基线测试 `bench | equal old grades hide different actual remnants...`）。本轮还在真实台里分别导入两份原档、点“下载旧 PNG”，得到的两份台导出 PNG **字节相同**（均 240×112、4969 字节、sha256 `ce9747ed8f18aeb3860b4b33c6cfc25cf07e9b119aa034f97815b29582bdf4d2`）：`e2e/app-legacy-straight.png` 与 `e2e/app-legacy-twist.png`（E2E 第 5 项 PASS）。投影相同但实物余片不同，正是“旧票不能签纸”的原因。

### 1.3 直胶纸：追 `0:0 → 3:3` 走不通，明确分两片

最终两片（完整原格，证书 `final.pieces[].cells`，每片附 `spanningEdges` 生成树与 `walk` 往返行走序列作为“沿现存邻边可走”的证明）：

- **片 1（8 格）**：`0:0 0:1 · 1:0 1:1 · 2:0 2:1 · 3:0 3:1`（各段列 0/1）
- **片 2（8 格）**：`0:2 0:3 · 1:2 1:3 · 2:2 2:3 · 3:2 3:3`（各段列 2/3）

追格结论（证书 `traceFrom00To33`）：

- `reachable:false`。`0:0` 在片 1，`3:3` 在片 2；直胶 S 全部同列顺接，T 全部同列跨段，而四段里列 1↔2 的顺段边恰被四把 Lx1 全部划断。
- **断界刀原证**（`boundaryCuts`，每把刀的两端分属片 1/片 2）：

| 断刀 | 真实接缝端 | 左端所在片 | 右端所在片 |
|---|---|---|---|
| `L01` | `0:1 ↔ 0:2` | 片 1 | 片 2 |
| `L11` | `1:1 ↔ 1:2` | 片 1 | 片 2 |
| `L21` | `2:1 ↔ 2:2` | 片 1 | 片 2 |
| `L31` | `3:1 ↔ 3:2` | 片 1 | 片 2 |

- **哪一刀断的**：这四把共同切断两列带之间的全部四条邻边；`bridgeRestorations` 证明任意恢复其中一刀（其余仍断）都会重新接通 `0:0→3:3`（例如恢复 `L01` 即 `0:1—L01—0:2` 搭桥）。原纸号 `TW-ST-261206-01`、接缝端与断刀均在证书/CSV/冷开原档中，可逐字核对。

### 1.4 半扭纸：能走，给合乎现场剩余真缝的路线

同四刀后**仍是一整片 16 格**（半扭反接让胶口把左列带与右列带交叉缝合）。完整原格即 `0:0..0:3 · 1:0..1:3 · 2:0..2:3 · 3:0..3:3`；该片 15 条生成树边、31 步 DFS 行走证明全片可沿现存邻边行走。

班长/追格人从原格 `0:0` 追到最后一列真实原格 `3:3`，两条已校验路线（证书 `traceFrom00To33.shortestRoute` 与 `checkedRoutes`，`validateRoute` 逐条核对边真实、未划、端点衔接）：

1. **最短（一条胶口直达，正是半扭反接的本意）**：
   `0:0 —S3（胶口，不可剪的现存缝）→ 3:3`
2. **绕全场的长走法（9 步，全部为未划真缝）**：
   `0:0 —T00→ 1:0 —T10→ 2:0 —T20→ 3:0 —S0（半扭胶口）→ 0:3 —L02→ 0:2 —T02→ 1:2 —T12→ 2:2 —T22→ 3:2 —L32→ 3:3`

   路线中没有任何一把已划的 `L01/L11/L21/L31`；E2E 与 `test/handover.test.mjs` 均断言该路线校验 `ok:true`。

> 两份纸样是**不同纸号、不同合口、不同余片**的两份独立原证；只给照片、只贴结果图或拿另一条纸的原格都不能签——本包用可冷开的 JSON 原档 + 逐刀 CSV + 图算证书替代“照片签纸”。

---

## 2. 余料切单：L00 半档上的两组真实取舍与班长收紧

### 2.1 同一份首刀半档（手机冷开）

新半扭纸 `TW-ORD-261206-03` 真接四段、半扭合口后，**真实首刀 `L00`（`0:0 ↔ 0:1`）落账**，随即封存为 `order/l00-half.archive.json`（`pack` v1，内含 band、默认工单 `{maxCuts:9,minPiece:1,guard:''}`、空裁夹）。

- 手机打开方式：服务器在 8000 时，手机浏览器开
  `http://<本机/服务器 IP>:8000/?archive=handover/order/l00-half.archive.json`
  台内新增的 `?archive=` 自动拉取并走 `openArchive` 完整校验后冷开；E2E 用 390×844 触屏视口实测通过（截图 `e2e/phone-l00-half.png`、`e2e/phone-plan.png`，状态条显示“手机冷开半档成功：TW-ORD-261206-03 · 前缀刀 L00”）。
- 也可在任意浏览器开 `http://localhost:8000/`，用“交班原档 → 导入原档”选该文件。
- 半档时刻全纸仍连通为 1 片 16 格（只划 L00 不立刻分片），这是真实中间位置；工单验收口径是最终态：**总刀≤9（首刀计内）、恰好两片、A=`0:0` 与储料标 `3:3` 同片、B=`0:1` 在另一片、小片≥门槛**（`src/order.mjs checkOrder`）。

### 2.2 依真实当前图算出的取舍曲线（候选，不自动动刀）

`src/plan.mjs` 用与 `remnants` 同语义的位掩码枚举（400 组随机切集与 canonical `remnants` 零分歧，见新测试），从真实前缀 `['L00']` 枚举全部续切组。默认工单的 Pareto 前沿（刀数越少、小片留格越多）：

| 总刀数 | 小片/大片 | 前沿真刀组（规范序；集合相同即可，执行序见各回单） |
|---|---|---|
| 4 | **2 / 14** | `L00 T00 T23 L32`（唯一） |
| 5 | 3 / 13 | `L00 T00 T13 L22 L32`；`L00 L10 T10 T23 L32` |
| 6 | 4 / 12 | `L00 T00 T03 L12 L22 L32`；`L00 L10 T10 T13 L22 L32`；`L00 L10 L20 T20 T23 L32` |
| 7 | 5 / 11 | `L00 T03 L10 L12 T10 L22 L32`；`L00 L10 T13 L20 L22 T20 L32` |
| 8 | **8 / 8** | `L00 L02 L10 L12 L20 L22 L30 L32`（唯一对称组） |

完整成本表（每个刀数的组数、小片面积分布、同代价最佳组全列）在 `order/plan-catalog.json`（含 default / tight7 / relax8 三套），台内“实切取舍候选”面板点“重算当前取舍”实时显示，并可“下载取舍目录 JSON”。**面板与目录只计算；刀只能在实裁台逐刀按钮（经工单门禁）落下。**

### 2.3 取舍一“少划刀”——已从同一份半档实际做完，可签

从 `l00-half.archive.json` 冷开得到同一真实前缀，按台内既有验证过的物理顺序逐刀经 `afterStroke`（默认工单门禁）实划后缀 `L32 → T00 → T23`，全单序列：

```
L00(首刀,半档已存) → L32(3:2↔3:3) → T00(0:0↔1:0) → T23(2:3↔3:3)
```

最终两片（`order/plan-few-cuts.cert.json`）：

- **小片（2 格）= A 与储料标同片**：`0:0 · 3:3`
- **大片（14 格，B 在其中）**：`0:1 0:2 0:3 1:0 1:1 1:2 1:3 2:0 2:1 2:2 2:3 3:0 3:1 3:2`

`checkOrder`：`ready:true`（count 4 ≤ 9，small 2 ≥ 1，twoSheets/sameSheet/splitAB 全过）。回单：`plan-few-cuts.cert.json`（含每刀后片、两片行走证明、所选 Pareto 点）、冷开原档 `plan-few-cuts.archive.json`、真刀 CSV `plan-few-cuts.csv`。

### 2.4 取舍二“小片留更多格”——从同一份首刀原档另开一份，实际做完，可签

再次冷开同一份 `l00-half.archive.json`（两份采用互不污染），逐刀实划后缀 `L02 L10 L12 L20 L22 L30 L32`，全单 8 刀即对称组：

```
L00 → L02 → L10 → L12 → L20 → L22 → L30 → L32
```

最终两片各 8 格（`order/plan-area-8x8.cert.json`）：

- **片 1（外圈环，含 A 与储料标）**：`0:0 0:3 · 1:0 1:3 · 2:0 2:3 · 3:0 3:3`（靠半扭胶口 S0/S3 等把首尾列反接成环）
- **片 2（内圈，含 B）**：`0:1 0:2 · 1:1 1:2 · 2:1 2:2 · 3:1 3:2`

`checkOrder`：`ready:true`（count 8 ≤ 9，small 8 ≥ 1）。回单：`plan-area-8x8.cert.json` / `.archive.json` / `.csv`。

> 两组采用都“保前缀和每把用刀”：归档序列均以 `L00` 开头，`strokes` 记录每刀端点与当刀后完整余片；验证脚本冷开两份 archive 后重算余片与签收口径全部一致。

### 2.5 班长收紧：护 T00 + 最多 7 刀 + 小片至少 7 格——核对留账（结论：原题无解，挂待账）

工单 `readOrder({maxCuts:7,minPiece:7,guard:'T00'})`，起点**只能是真实做到的 L00 位置**（不是任一已完成采用档）。`planCatalog` 结果（`order/tight-7-7-guardT00.ledger.json` 与 `plan-catalog.json.tightMax7Min7GuardT00`）：

- 枚举续切节点 **110056**、满足“两片+A/储料同片+B 分离”的目标组 225；在 minPiece=7 与护 T00 下**可采用组 = 0**，面板/台账给出明确阻断语。
- 7 刀成本行的小片面积分布：`{2:17, 3:151, 4:33, 5:2}`；**7 刀最佳只能 5/11**，即两个同代价真刀组（均不含被护的 T00，可检查）：
  - G7a：`L00 T03 L10 L12 T10 L22 L32`（5/11）
  - G7b：`L00 L10 T13 L20 L22 T20 L32`（5/11）
- 为什么 8/8 组卡在第 7 刀：把对称组的前 7 刀（缺最后 `L32`）代入真实图，`evaluateCutSet` 得 **1 片 16 格**——`L32`（`3:2 ↔ 3:3`）正是把内圈片与外圈环断开的第 8 刀；7 刀上限下不能签“刚好两片且小片≥7”的单。
- 全局结论（去掉护 T00 也一样）：从 L00 起，要小片≥7 至少需 8 刀；≤8 刀的唯一达标组就是 8/8 对称组，而它**全程不使用任何 T 刀，天然满足“护住 T00”**。

**该怎样留账**（台账 `options`）：

1. 坚持 `7 刀 + 小片≥7 + 护 T00`：**不可签，工单保持“待完成/挂账”**；不得把 G7a/G7b 等候选预演记作实划（本轮没有为收紧工单动任何刀）。
2. 把总刀上限放宽到 **8**（保留小片≥7、护 T00）：唯一可签组即 8/8 对称组。本轮已从同一份 L00 半档按 `{maxCuts:8,minPiece:7,guard:'T00'}` 门禁**真实逐刀执行**并签回：`order/plan-tight-relax8-7-guardT00.cert.json` / `.archive.json`（`acceptance.passed:true`，序列不含 T00，8 刀 8/8）。
3. 坚持 7 刀并把小片门槛降到 ≤5：G7a/G7b 可作为下一张工单的采用候选（仍须班长改单后在台上逐刀实做）；在 min=7 的现工单下继续挂待。

台内 E2E 实测：表单填 7 / 7 / 护 T00 并“更新切单”后点重算，面板输出阻断语与“7刀·小片 5 格”同代价组（截图 `e2e/desktop-tight-ledger.png`）。

---

## 3. 接收站：同一原封 × 两张实夹回单 + Covered 待补

另取一条真正接齐且完整的半扭带封件：纸号/原封身份 **`TW-RCV-261206-04/HT`**（四段 `0,1,2,3`、`join=twist`、封件 `cuts=[]`，由 `sealBand` 生成）。同一原封分别 `fit` 到三副真实裁夹；每次 `fit` 都生成**独立试纸样**（同原封身份、独立 cut 数组），逐刀由该夹自己的导槽模板经 `nextStroke→slit` 执行；试验全程不改原封（复核断言 `sealed.cuts.length===0`，见验证报告第“原封未被试验改动”项）。

反接四对（三证均带）：`S0 3:0↔0:3`、`S1 3:1↔0:2`、`S2 3:2↔0:1`、`S3 3:3↔0:0`。

### 3.1 Middle guide（夹号 `MID-810`）→ 实收签收

真实导槽端点序列（证书 `fixture.ownGuideSlots` 每槽带 `a↔b`）：

| 槽 | 刀 | 端点 | 当刀后片面积 |
|---|---|---|---|
| 1 | L00 | 0:0↔0:1 | 16 |
| 2 | L01 | 0:1↔0:2 | 16 |
| 3 | L10 | 1:0↔1:1 | 16 |
| 4 | L11 | 1:1↔1:2 | 16 |
| 5 | L20 | 2:0↔2:1 | 16 |
| 6 | L21 | 2:1↔2:2 | 16 |
| 7 | L30 | 3:0↔3:1 | 16 |
| 8 | L31 | 3:1↔3:2 | 16 |

两张旧票视角：旧投影均见原纸 **16 格**、实裁 **8 把**（`old:'signed'`；旧投影不区分余片）。划完 8 槽后真实余片 = **一整片 16 格**，满足实收条件“划完原纸仍是一整片” → 决定 **accept 实夹签收**。
原证书：`receiving/middle.cert.json`（原封身份、反接四对、夹号、8 个真实导槽端点、每刀后完整片与来路）；台内下载形状回单：`receiving/middle.receipt.json`（`status:accept`）。E2E 从接收总档恢复 Middle 并点“下载夹证”，所得 `e2e/ui-middle-receipt.json` 与落盘回单观察序列/状态完全一致。

### 3.2 Outer guide（夹号 `OUT-820`）→ 按实际余片接退

真实导槽序列：`L00(0:0↔0:1)、L02(0:2↔0:3)、L10、L12、L20、L22、L30、L32`（即 8/8 对称真刀组；注意它与第 2.4 节取舍二**刀组同构但纸号/原封不同**：本证属于 `TW-RCV-261206-04/HT` 的独立试纸，不能拿 order 纸 `TW-ORD-...-03` 的证拼替）。

旧票同样 `16 格 / 8 刀`（`old:'signed'`）；划完真实余片 = 两片 8/8（外圈环 `0:0 0:3 1:0 1:3 2:0 2:3 3:0 3:3`；内圈 `0:1 0:2 1:1 1:2 2:1 2:2 3:1 3:2`），不满足“仍是一整片” → 决定 **return 实夹退回**。
原证书：`receiving/outer.cert.json`；回单：`receiving/outer.receipt.json`（`status:reject`）。E2E 中从 Middle 点 `Outer guide` 换夹，台内立即显示本夹自己的 8 刀日志与“实夹退回 · 8 / 8 格”，即“换夹看得回前一张原证”（三夹进度同存于 `receiving/receiving-handover.archive.json`，按夹 key 独立保存）。

### 3.3 Covered guide（夹号 `COV-830`）→ 末位实遮，保前七刀，开待补回单

导槽模板前 7 位与 Middle 相同（`L00 L01 L10 L11 L20 L21 L30`），**第 8 位是实物遮口（模板 mark=`null`）**：`nextStroke` 对该位不落刀，只记 `{mark:null, reason:'末位导槽遮住'}`。落盘事实：

- 真实在账 **7 刀**（`covered.pending.receipt.json` 的 `log` 恰好 7 行，`sample.cuts.length===7`），前七刀后均为 16 格连通；
- 第 8 槽明确 `read:false / covered:true`，**最后未读、没有第八把刀**；`checkTrial` 状态 `pending`（不是 accept 也不是 reject），回单决定 `pending-supplement`（待补回单）。
- 核验依据被严格限定为“**这一夹真正读到的导槽**”：只有前 7 槽可核纸；台上任何旧记录、旧投影签名或别的夹的记录都不能让遮口签走（测试 `receiving | last covered guide cannot create an eighth real stroke or a signature` 与归档伪造测试锁定；E2E 截图 `e2e/desktop-covered.png`）。
- 原证书/回单：`receiving/covered.pending.cert.json`、`receiving/covered.pending.receipt.json`（导出形状中末观察为 `"mark": null`，对应基线测试 `app | the covered receipt exports null in place of the hidden eighth stroke`）。

### 3.4 第一刀即存、冷开续走

- `receiving/cold-resume-covered-first.archive.json`：Covered 实划第一刀 `L00` 后立即保存的台档（含原封与该夹 1 条观察）。
- `tools/verify-handover.mjs` 冷开它，从同夹下一真刀逐槽续走，最终观察序列与完整 Covered 档逐 mark 相同：`L00,L01,L10,L11,L20,L21,L30,null`，实刀 7、末位遮口；Middle/Outer 也做了同样的“首刀存档→冷开→续走”比对。结果：`receiving/cold-resume-report.json`（3/3 ok）。
- 三夹完整交班总档：`receiving/receiving-handover.archive.json`（`pack` 状态：原封 + `middle/outer/covered` 三 trial + 当前 active）；冷开后换夹即恢复各自原证与逐刀日志。

### 3.5 拼档/换证/换纸攻击：全部拒绝或挂起并留明确原因

`receiving/import-guard-report.json` 由验证脚本对台内**同一个导入函数 `openArchive`** 注入篡改后记录：

| 攻击 | 篡改 | 结果与原因（原文） |
|---|---|---|
| A 拼另一条纸号 | middle 档 `source` 改 `TW-OTHER-9999/HT` | rejected：`裁夹来路不符。` |
| B 换夹号 | middle 档 `fixture` 改 `OUT-820` | rejected：`裁夹来路不符。` |
| B2 换夹 key | trial key 改 `outer` | rejected：`裁夹来路不符。` |
| C 拼另一夹导槽证 | 把 Outer 观察序列塞进 Middle 档 | rejected：`导槽与实际原证不符。`（回放第 2 槽 Middle 应读 `L01`，拼入序列是 `L02`） |
| D 遮口造假刀 | Covered 第 8 观察 `null` 改 `L31` | rejected：`导槽与实际原证不符。`（第 8 槽真实读出 null） |
| E 换原封身份 | `sealed.seal` 改 `TW-FAKE/HT` | rejected：`原封身份不符。` |
| F 回单级拼夹 | middle 回单夹号改 `OUT-820` 但保留 Middle 槽序 | replay 拒绝：`第 2 导槽不符：本夹真实槽位读出 L02，证书却记 L01（疑似拼入另一夹导槽或伪造遮口）。` |

台内“导入原档”处理器已改为先 `openArchive` 全量校验、成功才替换本台状态；失败时状态条显示“导入被拒，本台原状态未动：\<原因\>”。E2E 实测攻击 C/A 类拼纸号文件后，页面仍停留在导入前的 `TW-HT-261206-02` 半扭纸（截图 `e2e/desktop-import-rejected.png`）。试验始终未改原封 `TW-RCV-261206-04`。

---

## 4. 产物地图与冷开方法

```
handover/
├── HANDOVER.md                         本交班工单
├── manifest.json                       全产物 sha256 清单（verify 末尾重建）
├── shift-run-report.json               本轮执行台账（每个真实动作）
├── verification-report.json            41 项独立复核结果
├── papers/
│   ├── straight-central.cert.json      直胶纸富原证（胶口/逐刀/片格/行走证明/追格）
│   ├── straight-central.archive.json   台内 v1 原档（可“导入原档”冷开）
│   ├── straight-central.csv             真刀 CSV
│   ├── twist-central.cert.json / .archive.json / .csv
│   └── legacy-projection.json          两份旧投影相等性
├── order/
│   ├── l00-half.archive.json           ★手机冷开半档（?archive 链接目标）
│   ├── l00-half.evidence.json          半档时刻原证
│   ├── plan-catalog.json               三套工单全枚举目录/Pareto/同代价组
│   ├── plan-few-cuts.cert/.archive/.csv      取舍一实际完成回单（4 刀 2/14）
│   ├── plan-area-8x8.cert/.archive/.csv     取舍二实际完成回单（8 刀 8/8）
│   ├── tight-7-7-guardT00.ledger.json       收紧 7/7/T00 无解台账与留账选项
│   └── plan-tight-relax8-7-guardT00.cert/.archive  最小放宽 8 刀已实做签单
├── receiving/
│   ├── receiving-bundle.json           接收站总包索引（同原封+三夹决定）
│   ├── middle.cert.json / middle.receipt.json
│   ├── outer.cert.json / outer.receipt.json
│   ├── covered.pending.cert.json / covered.pending.receipt.json
│   ├── cold-resume-covered-first.archive.json  首刀存档冷开续走档
│   ├── receiving-handover.archive.json        三夹完整交班总档（换夹回看）
│   ├── cold-resume-report.json         冷开续走核对
│   └── import-guard-report.json        7 起拼档攻击拒绝记录
└── e2e/                                真实 Chromium 手机/桌面 E2E 证据
    ├── e2e-report.json                 11/11 通过、0 控制台错误
    ├── app-legacy-straight.png / app-legacy-twist.png  台内真实导出且字节相同
    ├── phone-l00-half.png / phone-plan.png
    ├── desktop-twist-central.png / desktop-tight-ledger.png
    ├── desktop-import-rejected.png / desktop-covered.png
    └── ui-middle-receipt.json
```

冷开任一 `.archive.json`：

- 浏览器：`http://localhost:8000/` → “导入原档”选择文件（校验失败会明确拒绝且不覆盖当前台）；
- 手机直链（半档）：`http://<host>:8000/?archive=handover/order/l00-half.archive.json`；
- 命令行复核：`node tools/verify-handover.mjs` 会把所有 archive 用 `openArchive` 重放、把所有 cert 用图算重算、回放夹证并跑攻击套件。

## 5. 复跑与自测

```bash
cd /workspace
python3 -m http.server 8000          # 普通入口（本单 E2E 即打这个端口）
node --test                           # 37/37：基线 30 + 新增 plan/proof/evidence 7
node tools/run-shift.mjs              # 用台内模块重跑整班并覆盖生成 handover/（约 15s）
node tools/verify-handover.mjs        # 41/41 冷开/重算/攻击复核，重建报告与 manifest
```

新增/改动的台内代码（均在工作区，未提交）：

- `src/plan.mjs`（新）：位掩码连通枚举、Pareto/同代价目录、`findRoute/validateRoute/traceProof/pieceWalkProof`；
- `src/evidence.mjs`（新）：纸样/采用/夹证原证书构建与夹证独立回放验伪；
- `src/app.mjs`、`index.html`、`station.css`、`favicon.svg`：取舍候选面板与下载、`?archive=` 手机冷开、导入拒绝显式原因、图标与样式；
- `test/handover.test.mjs`（新）：规划等价性、两组采用、收紧无解、路线/分片刀证、夹证回放与拼夹拒绝。

## 6. 交班未决事项（如实列明）

1. **Covered guide 第 8 槽**：实物遮口未读，前七刀已保全；需班长/夹务在遮口移除或换可读槽后，从 `cold-resume-covered-first`/总档的同夹位置续走第 8 刀，再按“是否一整片”决定签收；当前只能开待补回单，任何旧记录不得代签。
2. **收紧工单 `{7 刀, 小片≥7, 护 T00}`**：真实 L00 位置无解，台账挂待；请班长在“放宽到 8 刀（已有可签的 8/8 实做回单）”与“7 刀但门槛降到 ≤5（G7a/G7b 候选）”之间裁决，裁决后再在台上逐刀实做。
3. Middle 可签、Outer 应退：接收站按实际余片执行接退；两份证书与原封绑定，换夹/换纸拼接均已被导入校验拒绝并留因。

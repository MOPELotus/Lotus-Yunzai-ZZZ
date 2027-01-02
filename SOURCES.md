# 来源与许可索引

本文件用于记录 `zzz` 子仓的外部参考来源、固定采用点与许可文件。历史采用点仅代表对应范围的基线，不代表已同步上游全部后续提交。

## 主要参考来源

- **战绩、式舆、危局与展柜**：兼容 [ZZZure/ZZZ-Plugin 2.5.4](https://github.com/ZZZure/ZZZ-Plugin/tree/20575991eb9cd51461d6a10b186c66b2fc8e2309)（`20575991`）与后续同步点 `f02b7727`，沿用 [AGPL-3.0 许可](LICENSE)。
- **伤害计算**：沿用 [ZZZure/ZZZ-Plugin bf47b77](https://github.com/ZZZure/ZZZ-Plugin/tree/bf47b77790aa7540f03a1e3c6866be0876b12b82/src/model/damage) 的代理人、音擎与驱动盘规则，保留 AGPL-3.0。
- **Enka 展柜**：遵循 [Enka.Network 绝区零公开接口规范](https://github.com/EnkaNetwork/API-docs/blob/master/docs/zzz/api.md)。
- **母带模板与卡池历史**：版式参照 [thisee/xhh f898ce6d](https://github.com/thisee/xhh/tree/f898ce6d08ee7a09bede98ef6e9f493d770560d0/resources/zzz_md)；卡池历史读取自 [GachaClock](https://github.com/iaoongin/GachaClock/blob/main/spider/data/zzz/history.json)。
- **内置素材**：默认模板与字体见 [主仓内置资源清单](https://github.com/MOPELotus/Lotus-Yunzai/tree/main/resources/builtin)。

详细说明见 [README.md](README.md)。

### 绝区零每日便笺（ZZZure/ZZZ-Plugin）
- 上游仓库：https://github.com/ZZZure/ZZZ-Plugin
- 固定提交：`c2acc9d9a8b63cf4130c003aab56ee0175939047`
- 实际采用范围：仅参考 `resources/note/index.html`、`index.scss`、`index.css` 与 `playerinfo/specialtitle` 布局，并在当前架构原生 Skia 中实现玩家信息、电池电量/剩余恢复/进度条及每日状态列表（非全量同步上游）；实际使用 `resources/note/images/` 下的 7 个图像资源（`BgFrame.png`、`IconStamina.png`、`PetSelectBG.png`、`batteryBg.png`、`ActivityGeneralBtnBg02.png`、`yes.png`、`no.png`），图像指纹与固定 SHA 记录于 `assets/daily-note/SOURCES.json`。
- 许可声明：代码部分沿用上游 AGPL-3.0 许可协议，游戏内图像资源版权归原权利方所有。

### Enka 驱动盘与 3.5 Beta 资料

采用 [ZZZure/ZZZ-Plugin 的映射数据](https://github.com/ZZZure/ZZZ-Plugin/tree/a0adceb2f3b4ca988c469086c10af6a4d6064a8c)（AGPL-3.0，游戏素材版权归原权利方）。本模块保留代理人、音擎和驱动盘三份精简表，主仓另存邦布等原始映射。荆棘玫瑰和星之碑两件套各提升防御力 16%，赤翼夜曲两件套提升能量自动回复 20%。未知属性和空加成沿用已有的过滤逻辑。

上游 `95bd847c` 将休琪、塞西莉亚及相关音擎调整标为 3.5 Beta。音擎 14169 的名称仍为占位符，正式名称及数值待核。

相关属性修复与评分规则按需范围适配自上游 ZZZure/ZZZ-Plugin（提交 0dd0db4a7a2ae9683fe1b5826ffe8d42c9cdde8e，许可证 AGPL-3.0），本次采用锋御暴伤35%转初始暴击率修复、锋御穿透值评分权重0.3以及挽昼及知更鸟评分规则；本仓库仅进行范围适配并保留历史采用点，保持原有许可证与素材来源不变，并非整仓同步。

### 启幕编演

- **固定来源与许可**：参考 [ZZZure/ZZZ-Plugin@232dc9373ab7ad110baee67aee35e0ebf80772bf](https://github.com/ZZZure/ZZZ-Plugin/tree/232dc9373ab7ad110baee67aee35e0ebf80772bf)（AGPL-3.0），实际参考 `dist/apps/voidFrontBattlePeriod.js`、`dist/model/voidFrontBattlePeriod.js` 与 `dist/lib/mysapi/tool.js`。
- **接口与素材采用**：独立接入 `GET /event/game_record_zzz/api/zzz/void_front_battle_period_detail_v2`（`schedule_type` 1/2，`lang=zh-cn&uid&region`）；采用原生 Skia 新分页排版，页脚为 `Lotus-Yunzai · 绝区零`，复用已有背景、字体、图标及官方头像，未复制新增游戏素材。
- **验证边界**：基于人工 fixture 完成 13 项测试（239 断言），覆盖真实模块派发至独立 v2、参数与默认档案、拒绝代查、模型字段、异常边界及分页，i18n 通过；两页已在物理 NVIDIA RTX A4000（Vulkan/580.196.07）渲染输出并实际查看。测试数据为人工 fixture，不能视为真实官方返回；真实账号记录尚未验证，不代表任何游戏版本全量同步。


### 充值记录

参考固定上游 [kissnavel/genshin@1a9d02a](https://github.com/kissnavel/genshin/tree/1a9d02a188c51fa9f1a5d29c6d2da32c78894c3f)的 model/payLogData.js、model/payLogPrices.js、model/payLogCurrency.js。该上游无 LICENSE，未复制代码，仅参考端点、商品名称与数值事实；消费者、模型、映射及文字分页由本项目自行实现，新范围无图像素材，原仓 LICENSE 与其他来源不受影响。仅 fixture 和模拟模块验证，无真人接口验证。

- SIMNet (https://github.com/PaiGramTeam/SIMNet/commit/351fad5259c38df5b63a56c0b0c4fde555205b5e, MIT)：仅参考官方公开字段与协议事实（紧凑金额字符串、zenkov_detail 的 map_ids[] 与 difficulty 过滤参数），独立 Bun/TS 实现，未复制源码或素材。


- **ZZZure/ZZZ-Plugin 3.0.0（局部适配）**：固定源 [https://github.com/ZZZure/ZZZ-Plugin/tree/1d649136beb46631375cc384b97e135e8035c139](https://github.com/ZZZure/ZZZ-Plugin/tree/1d649136beb46631375cc384b97e135e8035c139)（SHA：`1d649136beb46631375cc384b97e135e8035c139`，许可：`AGPL-3.0`）。保留原 `0dd0db4a` 及其他历史采用点、许可与游戏素材来源，不整仓同步。本次仅在 Lotus-Yunzai 绝区零模块现有 Bun/TS 消费者内做范围适配：式舆等高阶评级（`SS`/`SS+`/`SSS`/`SSS+`）及已知官方枚举别名规范化、提醒阈值与群榜等级顺序；危局/临界/式舆等现有卡片按当前官方记录提供的 `max_score`、`total_max_score` 等明确正数上限字段判定满分，缺字段时沿用既有 fallback，不凭新未知评级推断满分；面板旧存档技能 `type`/等级映射兼容、伤害默认技能按显式主技能→终结技→最高顺序选取、技能说明多段倍率与已知富文本清理；菲林月账 `YY-MM` 与两位年输入兼容及来源名称修正；群排名配置显式 `rank.enable=false` 或 `0` 时优先于白名单及聊天覆盖，缺失设置保持既有行为。保持未知数据拒绝与安全边界；现有 Skia 独立版式不被上游 HTML 重绘覆盖；上游已删除的旧便笺素材本地仍消费，保留固定历史文件与许可。

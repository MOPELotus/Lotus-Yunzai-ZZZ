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

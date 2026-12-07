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

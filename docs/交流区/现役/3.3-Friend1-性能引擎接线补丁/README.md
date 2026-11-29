# 3.3 Friend1 接线候选补丁（未应用）

这两个补丁是**待总控审核的宿主接线候选**，本线**没有**把它们应用到 `viewer.ts`/`sky-city*.ts`，也没有基于应用后的代码提交。所有验证都是在工作树上临时应用、typecheck、然后立即 `git checkout --` 还原完成的。

| 补丁 | 目标 | 作用 | 风险 |
| --- | --- | --- | --- |
| `0001-viewer-aerial-batcher.patch` | `tools/voxel-tavern/town-blockout/viewer.ts` | 把 `createTownViewBatches()` 换成 PF03-A 候选 `createAerialInstanceBatches()`（持久实例缓冲、只传脏区间、同视角零写入） | 中：影响全场景 aerial 实例批处理；行为由 `tests/town-engine-perf-aerial-batches.test.ts` 锁定，但真实浏览器逐帧 A/B 未做 |
| `0002-sky-city-dream-presentation.patch` | `sky-city.ts`、`sky-city-host.ts` | 把已存在的 `dreamPresentation(active)` 透出到 host，供 PF02-B 变体层驱动天空之城梦/空双态 | 低：只加一个透传方法，不改默认行为 |

## 已执行的验证

```powershell
# 1) 补丁可干净应用（只检查，不改文件）
git apply --check --verbose docs/交流区/现役/3.3-Friend1-性能引擎接线补丁/0001-viewer-aerial-batcher.patch
git apply --check --verbose docs/交流区/现役/3.3-Friend1-性能引擎接线补丁/0002-sky-city-dream-presentation.patch

# 2) 临时应用 + 类型检查 + 还原（本线实际执行结果：apply 0、tsc 0、revert 0）
git apply docs/交流区/现役/3.3-Friend1-性能引擎接线补丁/0001-viewer-aerial-batcher.patch docs/交流区/现役/3.3-Friend1-性能引擎接线补丁/0002-sky-city-dream-presentation.patch
node node_modules/typescript/bin/tsc -p tools/voxel-tavern/engine-perf-tsconfig.json --noEmit
git checkout -- tools/voxel-tavern/town-blockout/viewer.ts tools/voxel-tavern/town-blockout/sky-city.ts tools/voxel-tavern/town-blockout/sky-city-host.ts
```

## 应用后仍必须做的事（否则不能算验收）

1. 真实浏览器逐帧对照：同一机位、同画质、同天气，`viewBatches=on` 的 baseline 与候选各 ≥120 帧，比 p95/p99/长帧/上传字节；本线只有引擎级单测与合成场景证据。
2. 坑口首显长帧：本补丁不解决，需要 PF03-B `RetentionWarmup` 在保留带构建处喂流（见交接文档 §2.F）。
3. 天空双态：应用后还需要在宿主把 `scene-state-change` 接到 `setDreamPresentation`，并用**真实天空之城**画面验证梦/空切换只更新受影响部件（现有 variant 测试只是 fixture，不是真实岛体）。
4. 真机：手机 30FPS 未验，不得用桌面数据替代。

## 回退

```powershell
git checkout -- tools/voxel-tavern/town-blockout/viewer.ts tools/voxel-tavern/town-blockout/sky-city.ts tools/voxel-tavern/town-blockout/sky-city-host.ts
```

两个补丁都不含持久化状态或资源所有权变更，回退后行为与 `6127c19c` 基线一致。

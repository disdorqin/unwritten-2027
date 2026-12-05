# D19｜C17 径向几何准入外包

C 固定 ce5bbaa0582bb9775f828cc4fa2f643a7d1d7ff7，Cosmos 上游 10d95a4bb477e03b532bb0da8b4ddf492a323554，实际官方 WASM SHA 5527114c5ab508e692b5028f6d08bd12bde431ce8fa2d4087f38418c49c80a9d。**不复制上游算法、不重建 C terrain。**

## 上游源码有限上界的审计（不是二进制形式证明）

固定源码路径 packages/terrain-generation/src/，实际读取 GitHub 对应提交：
- landscape/make_terrain_function.rs blob c7f79cca8cdfc3dcdf0bf7589bcd54051c1e4c6c：陆地 mask、山脉 mask、零 bumps。
- landscape/continent_layer.rs 3dc783c9c568b2db2ceff379620a076af9ac620c；mountain_layer.rs bb3a36a7f31a4bc8067f6b8f41b21b729663b6e6。
- landscape/simple_fractal_layer.rs 387bfbca40f963b77973f324d65757f0533b1343；simplex_noise_layer.rs 3b9e34521d07c07e16f2c241b359f9a89b8792fc。
- utils/math.rs a2552f6c20fa8b9ae8e25bb7ff7298774fbe4bac；utils/simplex.rs d6f7fea086d6da60f72b9b57ef9613f6ead7a880。

实数模型下，4D simplex 的每个有效角满足 t=0.6-r²≥0，梯度模 sqrt(3)，单项绝对值 ≤ sqrt(3)*r*(0.6-r²)^4。最大值发生于 r²=0.6/9；五项乘27的保守和小于4.89。不使用注释声称的[-1,1]作为证明。按宽松5.2噪声限：陆地最终smoothstep处于[0,1]；平滑绝对值非负，山脉单项≤1，归一化后经 smooth-max(k=10)与阈值0.4得到山脉上界 (1+ln(2)/10-0.4)/0.6<1.116。山脉 mask 单 octave、总幅度1.5，上界 (5.2+1)/3≈2.067；下界可负，山脉项非负。按源码参数0.35*relief与0.55*relief，原高程上界小于1.62*relief。零bumps；C landforms为原高程与datum局部凸组合，再加有界局部偏置（绝对值≤41m）。源公式给当前经验17/9/7km外包提供保守依据，不将这个实数推导宣称为已完成所有IEEE754运算的形式证明。

C采用该提交官方发布WASM而非本地可复现Rust编译；源码到二进制对应和全量未来patch未独立证明。**因此实际准入必须逐网格验证。** planet-envelope.ts按绝对顶点径向长度验证原生/拼接/环带mesh，拒绝非有限顶点、越界及无效索引。所有三角形是顶点凸组合，故获准网格整面位于外球内。内球条件仅检查顶点，不主张整个内部体积。校验后的实际缓冲必须保持只读并与选择/generation绑定；真实host需对所有选定的地形、设施及动态实体实施，不得仅校验后替换缓冲。

实证：verify-d18-authored-collar.test.ts UW_D19_ENVELOPE=1。C54原生patch（三级6面三体）228150顶点、442368三角面，6环带357120三角面；六域实际GLB包围盒角的最大径向长度均小于对应外包；越界与非法索引拒绝。详见 d19-admitted-planet-envelope-receipt.json。它证明已审几何及准入条件，不等于全星球高程已实测，不允许用未知地形当可走支撑。

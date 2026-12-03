# 未写镇加载动画｜生成概念图素材
六张2列×3行生成拼图（atlas-01至06），每张六个独立概念画面，共36张可用关键帧。场景依次为小镇、陨石坑、群山、晶洞、天空之城、星空。生成插画不是现有游戏实机截图，不是连续动作动画。
原始PNG只作为美术源，禁止直接加入生产首屏下载清单。使用已有Python Pillow运行：
```sh
python tools/build-loading-seq.py
# 可选全部36张
python tools/build-loading-seq.py --all
```
默认产生12张压缩WebP（每章两张）及manifest.json，输出tools/voxel-tavern/public/loading-seq/。不需要GPU。默认使用12张；更多只作为备选。文件名包含内容哈希，manifest按章节顺序。图像为约2.7:1横向全景，不拉伸，桌面object-fit:cover或contain配背景；手机可用中央裁剪/contain。仅保留当前和下一张解码，CSS opacity/transform缓慢淡入淡出和平移，勿使用高负载WebGL动画、勿提前解码所有图片。第一张加载优先，其他图片延后/低优先级，播放不阻塞游戏资源。加载完即可进入，不必播放完整序列。进度条来自实际加载阶段，禁止伪造；美术资源不是性能优化证据。
Data/Dot可直接从该目录取用。正式发布前确认WebP/manifest进入Vite dist及实际Docker静态产物；不将原始PNG部署。若时间紧，直接使用每章一张。

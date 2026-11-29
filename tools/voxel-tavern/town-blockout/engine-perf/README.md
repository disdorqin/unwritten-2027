# 鐙珛鎬ц兘寮曟搸 v0.1锝淔riend1 / lane-friend
## 瀹氫綅涓庣姝簨椤?
鍚屼竴娓告垙鍐呭彲绉绘鐨勫鎴风鎬ц兘瀛愮郴缁燂紝涓嶆槸鍙︿竴濂楀湴鍥炬垨鐜╂硶寮曟搸銆傜函鏍稿績鍙鎻忚堪绗?typed arrays锛岄€氳繃adapter娑堣垂Three鍦烘櫙锛涙ā鍨嬨€佹敮鎾戙€佺鎾炪€佽仈鏈虹敱鍘無wner淇濇寔鏉冨▉銆傛柊澧炰换浣曟ā鍨嬪彲娉ㄥ唽owner/id/revision/bounds/staticGeometry/coverageRequired锛屾棤闇€閲嶅啓鏍稿績銆佹棤闇€鍦ㄦ牳蹇冨垪鍑洪晣鍚嶃€佸北鍚嶆垨璧勪骇鍚嶃€傛棫妯″瀷鏈€傞厤鏃朵繚鐣欏師娓叉煋璺緞銆傛€ц兘寮曟搸涓嶄細浣夸换鎰忓鏉傛ā鍨嬭嚜鍔ㄩ浂鎴愭湰锛氬姩鎬併€侀€忔槑銆佷氦浜掋€侀楠肩瓑涓嶅畨鍏ㄥ悎鎵归』鍘熸牱鍥為€€銆傜幇闃舵涓嶆帴鐢熶骇viewer銆?
## 宸插缓妯″潡涓庢墿灞曚换鍔?
|璺緞|褰撳墠瀹炵幇|Friend1鍚庣画|
|---|---|---|
|index.ts|鍗曚竴鍏紑鍏ュ彛|鐗堟湰鍖朅PI锛屼笉鏆撮湶鍐呴儴鍙彉瀵硅薄|
|residency.ts/core/planner.ts|璺濈/婊炲洖/蹇呬繚瑕嗙洊瑙勫垝|绉诲姩棰勬祴銆佸鐜╁鏈湴瑙嗚銆佸姩鎬侀绠梶
|core/contracts.ts/core/registry.ts/core/engine.ts|閫氱敤鎻忚堪绗︺€佺鍙ｃ€佺櫥璁般€侀€愬抚椹荤暀瑙勫垝|澧為噺绱㈠紩/鍙樻洿璁㈤槄銆佸揩鐓с€佺湡姝ｆ祦閫佹墽琛屽櫒|
|cache/resource-cache.ts|瀛楄妭棰勭畻銆丩RU銆佸紩鐢ㄧ绾︺€侀噴鏀緗CPU/GPU鍒嗘睜銆佸叡浜潗璐ㄧ汗鐞嗗紩鐢ㄣ€丟PU涓婁笅鏂囦涪澶便€佸唴瀛橀珮姘翠綅|
|streaming/build-coordinator.ts|寮傛浠诲姟鍘婚噸銆佸彇娑堛€佽繃鏈熺粨鏋滈噴鏀緗鐪熸Worker姹犮€佷紭鍏堢骇鏇存柊銆侀檺骞跺彂銆侀噸璇曘€佷紶杈撴墍鏈夋潈|
|streaming/budget-queue.ts|鍒嗙墖浼樺厛闃熷垪銆佸瓧鑺?棰勮鏃堕棿棰勭畻銆佸疄娴嬭秴棰勭畻|涓婁紶鍒囩墖銆侀ゥ楗块槻鎶ゃ€侀€傚簲甯ф椂銆佷换鍔″け璐ユ仮澶峾
|rendering/visibility.ts|淇濆畧鍙鎬у喅瀹殀鍥哄畾chunk bounds銆佽閿?淇濆畧閬尅锛宲roof key鍚玸cene revision+camera epoch锛岃浆鍚戝悗杩囨湡璇佹嵁澶辨晥|
|rendering/batching.ts|瀹夊叏鍚堟壒鍒濈瓫|鍒嗗潡鍑犱綍鍚堝苟銆佸疄渚嬪寲銆侀€忔槑/浜や簰/闃村奖绛夊洖閫€銆丠LOD鍙婃帴缂潀
|simulation/visual-scheduler.ts|绾瑙変换鍔″垎棰戯紝涓嶈拷璧剁垎鍙憒杩滃绮掑瓙/鍔ㄧ敾/闊虫晥棰勭畻锛涙潈濞佷豢鐪熶笉鎺ユ璋冨害|
|metrics/frame-profiler.ts|瀹屾暣甯у垎浣嶆暟鍜岄暱甯CPU鍚勯樁娈点€佺湡瀹炲紓姝PU璁℃椂銆佷笂浼犮€佺紦瀛樺懡涓€佸唴瀛樸€佸喎/鐑惎鍔▅
|adapters/|閫氱敤Three涓栫晫鍖呭洿鐩掔櫥璁版牱渚媩Three GPU绔彛/Worker/瀹夸富妗
## 鍐荤粨鎺ュ彛涓庢暟鎹祦
鐧昏鈫掓寜浣嶇疆瑙勫垝鈫掓煡CPU/GPU缂撳瓨鈫掑紓姝ユ瀯寤衡啋棰勭畻涓婁紶鈫掓浛鎹㈡椂淇濈暀鍘熺綉鏍尖啋鍙敼鍙樺彲瑙侀泦鍚堚啋鎸夊紩鐢ㄩ噴鏀俱€傛覆鏌搆ey=(owner,id,revision,tier)锛寉aw缁濅笉鍙備笌椹荤暀/缃戞牸鐢熸垚key锛涢伄鎸roof渚嬪锛岄渶鍖呭惈鐩告満鐗堟湰銆侭uildCoordinator鍏变韩涓€涓狿romise锛岃皟鐢ㄦ柟鍙兘鐢卞崟涓€鍗忚皟鑰呮帴鏀剁粨鏋滃苟杞Щ鎵€鏈夋潈锛屼笉鑳藉涓秷璐硅€呭悇鑷猟ispose锛涘彇娑堟棫revision锛岃繃鏈?閿欒涓嶆浛鎹㈠綋鍓嶅彲鐢ㄨ祫婧愩€傜紦瀛榩ut鎴愬姛鍚庤幏寰楄祫婧愭墍鏈夋潈锛涘け璐ョ敱璋冪敤鑰呴噴鏀撅紱鏄剧ず鏈熼棿鎸乴ease锛宧ide鍚庨噴鏀俱€傚抚闃熷垪浠呭鍙垏鍓插悓姝ュ伐浣滅粰杞椂闄愶紝璁板綍涓嶅彲鎶㈠崰瓒呴绠楋紱bytes鏄浼版彁浜ゅ瓧鑺傝€岄潪瀹為檯GPU甯﹀銆俢overageRequired浠嶉渶鍘熷鍙鍏滃簳锛岃鍒掑櫒涓嶈兘鍑┖鐢熸垚鍦板舰锛涗换浣曟病鏈塺eady璧勬簮鐨勬儏鍐靛洖閫€鏃у涓汇€傛ā鍨嬭嫢鏀瑰彉revision锛屽厛鍑嗗鏂拌祫婧愶紝鍐嶅師瀛愪氦鎹㈡樉绀猴紱鍗歌浇姘歌繙涓嶅奖鍝嶅湴褰upport/blocked銆?
### 閫傞厤鍣ㄧず渚?
鏂拌祫浜х敱瀹夸富娉ㄥ唽濡?owner=expansion, id=bridge-01, revision=git-or-content-rev, bounds=瀹為檯涓栫晫绫冲埗鍖呭洿鐩? staticGeometry=true, coverageRequired=false銆傛牳蹇冩棤闇€鐭ラ亾bridge绫诲瀷銆俆hree adapter妫€鏌orld matrix锛堢缉鏀?鏃嬭浆/骞崇Щ锛夈€佹潗璐ㄧ姸鎬佸強浜や簰鏍囩锛屾媶绌洪棿鍧楋紝鑳藉畨鍏ㄤ紭鍖栨墠浣跨敤鏂拌矾寰勶紱鏃ц祫浜т篃鍙€愭壒杩佺Щ銆傚疄闄呭嚑浣曘€丩OD绠€鍖栥€乄orker鍜孏PU绔彛椤籉riend1瀹炵幇锛屼笉鎶婂綋鍓嶇函閫昏緫绉颁綔宸茶繍琛屽紩鎿庛€?
## 瀹炴柦椤哄簭涓庢敹宸ラ棬
F0 濂戠害鍐荤粨鍜孋I锛堟€绘帶宸插垵濮嬪寲锛夛紱F1 鐢熶骇娴忚鍣ㄧ湡瀹炴祴缁樹笌褰掑洜锛汧2 Worker/缂撳瓨/棰勭畻鍙婃柊澧炴湭鐭ヨ祫浜ixture锛汧3 Three adapter/闈欐€佸悎鎵广€丠LOD銆侀伄鎸★紱F4 瑙嗚鍒嗛/鐗╃悊鏌ヨ寤鸿锛堜笉鏀规潈濞侊級锛汧5 鎺ョ嚎鍊欓€夈€侀暱甯т笓椤广€佸喎鐑?鎵嬫満/鍏ㄥ浘澶嶆祴銆傛瘡涓€闃舵浜ゅ彲杩愯瀹為檯妯″潡鍙婃柊澧炴柇瑷€锛屼笉鍑嗕互TODO銆佺┖鍑芥暟銆佸崟鍏冩祴璇曠豢鍐掔О鐢熶骇瀹屾垚銆侫/D2/鎬绘帶鍗曞啓鍏叡瀹夸富锛汧鎻愪氦绮剧‘鎺ョ嚎琛ヤ竵锛屼笉鐩存帴淇敼鍏舵枃浠躲€?
## 鑷姩鍖栨鏌?
浠庝粨搴撴牴鎵ц锛?
- node tools/check-engine-perf-boundary.mjs
- node node_modules/typescript/bin/tsc -p tools/voxel-tavern/engine-perf-tsconfig.json --noEmit
- node --import tsx --test tests/town-engine-perf-*.test.ts
GitHub Actions verify-engine-perf.yml 鍙礋璐ｆ灦鏋?鍔熻兘纭畾鎬ф鏌ワ紱鍏变韩CI runner涓嶈兘璇佹槑鐜╁鐢佃剳FPS銆傛牳蹇冪姝㈠閮?adapter渚濊禆锛宎dapter鍏佽three鍙婂唴閮ㄦ帴鍙ｏ紱璺ㄥ涓昏闂彧鑳界敱鎬绘帶妗ヤ紶鍏ャ€傞潤鎬佹鏌ヤ笉鏄伓鎰忎唬鐮佹矙绠便€?
鍙戝竷璇佹嵁闂細node --import tsx tools/check-engine-perf-release.mjs <evidence.json>銆傜己鐪熷疄鍘熷鎶ュ憡鐩存帴澶辫触锛汮SON鏍煎紡瑙佷笅銆傚彂甯冮棬鍙鏌ュ０鏄庡拰闃堝€硷紝涓嶈兘鏇夸唬鎬绘帶瀹炴満/瑙嗚/纰版挒鍙奡HA瀹℃牳銆傛瘡涓狿C/鐪熷疄鎵嬫満銆?涓満鏅嚦灏?涓厤瀵癸紝>=120杩炵画甯?arm锛屽浐瀹氭潯浠躲€佷氦閿欓『搴忋€佸畬鏁撮暱甯э紱涓嶅垹闄ゅ紓甯告暟鎹€?0/30FPS鐩爣绾?6.7/33.3ms锛岃剼鏈寜17/34ms瀹瑰樊妫€娴嬶紝骞跺垪鐩爣杈炬垚锛涜浆鍚戞湭杈惧埌鐩爣鏃惰嚦灏慞95涓嬮檷30%鎵嶉€氳繃鏆傚畾鍊欓€夐棬锛屼笉鑳芥爣浣滅粷瀵硅揪鏍囥€傚疄闄呭叏灞€鍙戝竷闂ㄤ粛鐢辨€绘帶鍐冲畾锛屼笉鑷姩閮ㄧ讲銆?
璇佹嵁schema锛堝瓧娈佃鏄庯紝闈炲疄闄呮暟鎹級锛歴cope=production-browser; baselineSha/candidateSha瀹屾暣40浣? checks={sameContent,sameQuality,coverage,collision,interaction,multiplayer,rollback}鍏ㄤ负true涓斿彲鏍革紱runs=[{runId,deviceClass:'pc'|'mobile-real',case:'plaza-turn'|'crater-turn'|'front-turn'|'rear-turn'|'walk-stream'|'sled'|'cable'|'cold-entry',sameConditions,hardware,viewport,dpr,quality,rawEvidence,errorCount,baseline:FrameCounters[],candidate:FrameCounters[]}]; gpuMs涓嶆敮鎸佹椂null銆傚師濮嬭瘉鎹暀.evidence/鎴栧鏍搁檮浠讹紝涓嶆彁浜ゅ法閲忕紦瀛?绉佸瘑鏁版嵁銆侰I涓嶈嚜鍔ㄨ繍琛屼吉閫犺瘉鎹紝涓嶅緱涓轰簡閫氳繃闃堝€奸殣钘忔ā鍨嬨€佹敼鐢昏川銆佺缉鐭矾绾裤€?
## PF01 瀹¤ v2锛堢湡瀹炶瘖鏂級
`adapters/scene-audit.ts` 鐜板湪涓庣紪璇戝櫒鍏辩敤鍒ゅ畾璋撹瘝锛屽苟瑙ｅ喅鏃х粺璁″洓绫荤己鍙ｏ細

- 闅愯棌绁栧厛锛氬惈涓嶅彲瑙佺鍏堢殑鏁存５瀛愭爲鍗曠嫭璁板叆 `hidden.{objects,meshes,triangles}`锛屼笉鍐嶆妸鍏朵腑瀛愪欢绠楁垚鍙寮€閿€锛堟棫鍋氭硶浼氶亣鍒?`visible=false` 鍙烦鑷韩銆佺鍏堥殣钘忎粛缁熻锛夈€俙skipInvisible:false` 鎵嶈鍏ュ彲瑙併€?
- 澶氭潗璐細涓夎褰㈡寜 `geometry.groups` + `drawRange` 绮剧‘鍒嗛厤鍒板悇鏉愯川锛涘崟鏉愯川鏃跺拷鐣?groups锛坮enderer 鍗曟潗璐ㄦ暣鎵圭粯鍒讹級銆備笉鍐嶇敤骞冲潎鍊兼帺鐩栫儹鏉愯川銆?
- 鍔ㄦ€佺埗绾э細`perfDynamic` 娌跨埗閾句紶閫掞紝鍒嗙被涓?`classification.dynamicMeshes`锛屽苟鍖哄垎 `selfDynamicMeshes`銆?
- 闆跺疄渚嬶細`InstancedMesh.count===0` 璁?`zeroInstanceMeshes`銆? 涓夎褰€佷笉杩涘悎鎵瑰€欓€夈€?
- 鍙﹀垎绫?skinned/transparent/interactive/multi-material/morph/custom-shader锛涙瘡涓笉鍚堟牸鍊欓€夋妸棣栦釜鍘熷洜缁?`BatchSkip.detail` 甯﹀埌瑙勫垝鎶ュ憡锛屽璁′笌缂栬瘧鍣ㄥ `custom-shader` 浣跨敤鍚屼竴涓皳璇嶏紙`adapters/three-material-rules.ts`锛夈€?

鐪熷疄鍦烘櫙璇佹嵁锛圥C 鏃犲ご Chrome锛屽叚绔欑偣锛宍.evidence/engine-perf/pf01-scene-audit.json`锛夛細

| 绔欑偣 | 鍙缃戞牸 | 鍙涓夎 | 瀹炵粯 draws | 闅愯棌瀛愭爲缃戞牸/涓夎 | 闈欐€?| Instanced | 閫忔槑 | 鑷畾涔夌潃鑹插櫒 | 闆跺疄渚?| 鏉愯川 | 瑙勫垝鐪?draws |
|---|---|---|---|---|---|---|---|---|---|---|---|
| plaza | 2126 | 2850426 | 542 | 2290 / 2811234 | 2023 | 511 | 24 | 81 | 1 | 703 | 1035 |
| craterRim | 2115 | 2682640 | 87 | 2396 / 3701330 | 2025 | 500 | 24 | 68 | 1 | 699 | 1038 |
| ridgePass | 2212 | 3021172 | 676 | 2647 / 3402556 | 2104 | 568 | 24 | 86 | 1 | 691 | 1056 |
| northForest | 2219 | 3065102 | 521 | 2797 / 4103868 | 2105 | 574 | 24 | 92 | 1 | 687 | 1053 |
| iceRink | 2256 | 2926508 | 553 | 3055 / 3863060 | 2150 | 588 | 27 | 81 | 0 | 712 | 1069 |
| station | 2306 | 3229486 | 990 | 3135 / 3805322 | 2183 | 615 | 27 | 98 | 1 | 721 | 1071 |

缁撹锛氶殣钘忓瓙鏍戠害鍗犲叏鏍戜竴鍗婏紙鏃х殑鍙缁熻浼氭妸瀹冨綋寮€閿€锛屾柊鐨勬寜鏈粯鍒跺崟鍒楋級锛涘彲瑙佸唴瀹归噷闆跺鏉愯川銆侀浂鍔ㄦ€佺埗绾э紝浣?68鈥?8 涓嚜瀹氫箟鐫€鑹插櫒缃戞牸鏃犳硶鍚堟壒锛涚珯鐐?draws 87鈥?90銆佸疄缁樹笁瑙?1.16鈥?.58M锛岀珯鍙拌秴鍘?300 draws 棰勭畻锛屾槸鍚庣画 PF04/PF05 鐨勭湡瀹炵摱棰堛€俙dynamicMeshes===0` 璇存槑鐜板瓨闂?鍔ㄧ敾涓嶉潬 `perfDynamic` 鏍囪椹卞姩锛屾帴绾挎椂蹇呴』琛ュ涓绘爣璁版垨鏀圭敤鍙彉瀹炰緥璺緞銆?

閲囬泦鍛戒护锛堢湡 WebGL锛屽嬁涓庡叾瀹?GPU 浠诲姟骞惰锛夛細
`node --import tsx tools/verify-engine-perf-profile.mjs --audit --sites plaza,craterRim,ridgePass,northForest,iceRink,station --out .evidence/engine-perf/pf01-scene-audit.json`

## PF02-A 闈欐€佷笘鐣岀紪璇戝櫒
涓夊眰锛歚assets/asset-descriptor.ts`锛堢函鏍稿績璧勪骇濂戠害锛夆啋`rendering/compile-plan.ts`锛堢函鏍稿績 CPU 瑙勫垝锛夆啋`adapters/static-world-compiler.ts`锛圱hree 鐪熷疄瀹炵幇锛夈€?

- 璧勪骇濂戠害锛歚AssetPartDescriptor` 鍚?owner/domainId/spaceId/floorId/assetId/partId/geometryRev/materialRev/transformRev/涓夌淮 bounds/kind/coverageRequired/prototypeId/stateGroup/variantId/pickId/supportId/shadow 鏍囧織銆俙assetResourceKey` 涓嶅惈鐩告満/鏄煎/鐘舵€?epoch锛沗assetBaseResourceKey` 涓嶅惈 variant锛屼緵澶氭€佸叡浜簳搴э紱`AssetRegistry` 缁存姢 dirty 搴忓垪锛宍VariantStateTracker` 鎷掔粷鏃?sequence銆?
- 缂栬瘧瑙勫垝锛氬悓绌洪棿鍧?鍚屾潗璐ㄧ鍚?鍚屽睘鎬у竷灞€+鍚?shadow/layers/renderOrder 鎵嶆垚缁勶紱鍚?geometryId 涓旀斁缃暟鈮? 璧?InstancedMesh锛屽惁鍒欏悓缁勫浠跺悎骞讹紱鍗曚欢/涓嶅畨鍏ㄥ師鏍?passthrough 骞惰璞佸厤鍘熷洜銆傞绠?`minMergeMembers=2, maxTrianglesPerBatch=60000, maxMembersPerBatch=4096, maxInstancesPerBatch=8192`銆?
- Three 缂栬瘧鍣細`compileStaticWorld({root,...})` 閬嶅巻鐪熷疄鍦烘櫙锛岀儤鐒?root-local 涓栫晫鐭╅樀锛屾寜 cell/妤煎眰/绌洪棿鍒?chunk锛涘鏉愯川鎸?groups 鎷嗗垎锛涢暅鍍忓浐瀹氫欢鍦ㄥ悎骞惰矾寰勭炕杞紶缁曘€佸疄渚嬭矾寰勮眮鍏嶏紱姣忔缂栬瘧杈撳嚭 `StaticCompileReport`锛坈andidates/sourceDraws/drawsAfter/savedDraws/涓夎/瀛楄妭/璞佸厤鍙拌处/chunks锛変笌 `CompiledChunk`锛堝惈 `ChunkDescriptor` 鍙洿鎺ヨ繘 `PerfEngine`锛夈€?
- 瀹夊叏杈圭晫锛氱粷涓嶅姩 `root.visible`銆佷笉鍒犻櫎 authoring 瀵硅薄銆佷笉鏀圭鎾?pick锛沗apply()` 鍙妸琚畬鍏ㄤ唬鐞嗙殑鍘?mesh `layers.mask` 缃?0 骞惰褰曞師鍊硷紝`restore()` 杩樺師锛沗dispose()` 鍙噴鏀捐嚜寤哄嚑浣曪紱`builder()` 杩斿洖鐨?payload `owned:false`锛屾窐姹板彧浠庣埗绾хЩ闄わ紝鍏变韩鍑犱綍涓嶉噴鏀俱€?
- 褰撳墠闄愬埗锛氱紪璇戝櫒涓€娆℃€у悓姝ョ紪璇戯紱Worker/鍒嗗抚涓婁紶灞炰簬 PF03锛涘皻鏈帴鍏ョ敓浜?viewer锛團 鍙氦鐙珛寮€鍏宠ˉ涓侊級銆?

楠岃瘉锛歚node --import tsx --test tests/town-engine-perf-assets.test.ts tests/town-engine-perf-compile-plan.test.ts tests/town-engine-perf-static-compiler.test.ts`锛堝彟鏈夊叏閲?`tests/town-engine-perf-*.test.ts` 141 椤癸級銆?

## PF02-B 澶氭€佷笌鐘舵€佸樊寮傚眰

涓ゅ眰锛歚assets/variant-set.ts`锛堢函鏍稿績鐘舵€?宸紓锛夆啋`adapters/variant-switch.ts`锛圱hree 瀹為檯鍒囨崲锛夈€?

- `VariantSlot` 鎶娿€屽叕鍏遍潤鎬佸簳搴с€嶄笌銆岀鏁ｇ姸鎬併€嶅垎寮€锛歚basePartIds/baseRevision` 姘镐笉灞炰簬浠讳綍鍙樹綋璧勬簮锛沗variants[variantId]` 鍙垪璇ョ姸鎬佺嫭鏈夌殑閮ㄤ欢涓?revision銆傚洜姝ょ姸鎬佺炕杞椂閲嶅缓閿噷鏍规湰娌℃湁搴曞骇閮ㄤ欢銆?
- `VariantSet.apply()` 澶勭悊鏉冨▉娑堟伅 `{domainId,assetId,stateGroup,stateId,sequence}`锛氭瘡 slot 涓ユ牸閫掑銆佹棫 sequence/鏈煡 slot/鏈煡 variant 鐩存帴鎷掔粷锛涘悓涓€鐘舵€佽鏉冨▉閲嶇敵鏃惰繑鍥?`changed:false` 涓庣┖宸紓锛岃皟鐢ㄦ柟鍙浂宸ヤ綔璺宠繃銆?
- `VariantSwitchController`锛氱敤 `ResourceCache`锛堢绾?瀛楄妭棰勭畻锛夈€乣BuildCoordinator`锛堝悓涓€鍙樹綋骞跺彂鍘婚噸锛変笌 `ThreeRenderPort` 瀹屾垚銆屾瀯寤衡啋涓婁紶鈫抴arm鈫掓樉绀衡啋閲婃斁鏃с€嶃€傚彉浣撲笂浼犲悗鍏堥殣钘忥紝warm 閫氳繃涓旀湭琚洿鏂扮殑 sequence 鍙栦唬鎵嶆樉绀猴紱琚彇浠ｇ殑寮傛缁撴灉姘歌繙涓嶄細闂幇锛屾瀯寤哄け璐?鍙栨秷淇濈暀鏃х姸鎬佸彲瑙併€傞噸澶嶅垏鎹㈠凡缂撳瓨涓?revision 鏈彉鐨勫彉浣撴槸 cache hit锛? build銆? upload銆?
- 鍥?fixture锛堢湡瀹?Three 瀵硅薄涓庣鍙ｏ紝瑙?`tests/town-engine-perf-variant.test.ts`锛夛細鍚屾埧鐏紑鍏筹紙鍙缓 bulb锛沷ff/on 寰幆鍛戒腑缂撳瓨锛夈€佸ぉ绌轰箣鍩庢ⅵ/绌猴紙鍏变韩 `sky-wall` 搴曞骇姘镐笉鍑虹幇鍦?build 閿級銆佺熆鐐归噰闆嗭紙鍙崲 crystal/rubble锛宲ick target 涓庣鎾炰唬鐞嗚妭鐐规暟銆佺埗绾с€佸彲瑙佹€т笉鍙橈級銆佹湭澶彿鑸遍棬锛堜簲杞紑鍏冲彧涓婁紶涓や釜鍙剁墖鍚勪竴娆★級銆?
- 鐪熷疄鐜╁璺緞鐨勮竟鐣岋細F 鍙彁渚涙帶鍒跺櫒涓庣姸鎬侀泦锛屼笉鎺ョ鏉冨▉鐘舵€併€佹嬀鍙栥€佺鎾炪€佽仈鏈猴紱瀹夸富鎶婃棦鏈夌姸鎬佹秷鎭浆鎴?`VariantStateMessage`锛岀敱瀹夸富鍐冲畾鍝簺鐘舵€佺粍璧版璺緞锛堟湭鐭ユā鍨嬩粛璧板師璺緞锛夈€?

楠岃瘉锛歚node --import tsx --test tests/town-engine-perf-variant.test.ts`锛? 鐢ㄤ緥锛夛紱鍏ㄩ噺 149 鐢ㄤ緥瑙佷笂銆?

## PF03-A 椹荤暀闆堕噸寤轰笌鎸佷箙瀹炰緥缂撳啿

涓や釜浜や粯鐗╋細

- 寮曟搸灞傦細`PerfEngine` 瀵瑰凡椹荤暀銆乺evision 鏈彉鐨勯潤鎬?chunk 鍙仛鏄剧ず/闅愯棌锛沗tests/town-engine-perf-resident-turns.test.ts` 鐢ㄧ湡瀹炲抚寰幆璇佹槑銆屽師鍦?240 甯ц浆韬?+ 甯﹀唴鎶栧姩銆嶆湡闂?`buildsCompleted/uploadsCompleted/showCount/hideCount` 鍏ㄩ儴涓嶅彉锛坆uilder 1 娆°€乸ort upload 1 娆★級锛岃法甯﹁璧板彧閲嶅缓 1 娆★紝杩斿洖鏃舵渶澶氬啀 1 娆°€?
- 瀹夸富璺緞锛歚adapters/aerial-instance-batches.ts` 鏄?`tools/voxel-tavern/town-blockout/town-view-batches.ts` 鐨勬寔涔呭寲鏇挎崲鍊欓€夛紝鍏紑褰㈢姸鍚屼负 `{group, update, warm}`锛屽彟鏈?`stats()/resetStats()/dispose()/restore()`銆傚涓绘瘡娆＄浉鏈哄彉鍖栭兘浼氶噸鍐欏叏閮ㄥ彲瑙佸疄渚嬫Ы骞舵妸鏁存 `instanceMatrix` 鏍囪剰锛涙湰妯″潡淇濈暀鍚屾牱鐨勫彲瑙佹€?闈㈠墧闄?瀹炰緥璧勬牸瑙勫垯锛屼絾锛?
  - 瀹归噺鍗曡皟澧為暱锛坄MIN_CAPACITY=64`锛岀炕鍊嶏級锛岀缉灏忎笉閲婃斁锛屾潵鍥炶浆韬笉鍐嶅洜瀹归噺杈圭晫閲嶅缓 `InstancedMesh`锛?
  - `instanceMatrix.version` 鍙樺寲鏃舵寜鐭╅樀閫愰」姣旇緝锛屾湭鍙樼殑瀹炰緥瀵硅薄澶嶇敤韬唤锛屽洜姝ょЩ鍔ㄤ竴涓疄渚嬪彧鑴忎竴涓Ы锛?
  - 鍙啓鍙樺寲妲斤紝鍙笂浼?`[minChanged,maxChanged]` 杩欎竴娈电殑瀛楄妭鑼冨洿锛坄addUpdateRange`锛夛紝鍚岃瑙掗噸澶嶅抚鐩存帴璺宠繃銆侀浂鍐欏叆闆朵笂浼狅紱
  - 婧愬璞′粎鍦ㄦ湰甯у唴鎶戝埗鍥惧眰锛宍restore()/dispose()` 鎭㈠銆?
- 瀹炴祴锛坄tests/town-engine-perf-aerial-batches.test.ts`锛? 鐢ㄤ緥锛屽悓鍦烘櫙鍚?360掳 璺緞锛夛細8 鏂瑰悜涓よ疆杞韩閲屽涓?batcher 鐨?`setMatrixAt` 鍐欏叆娆℃暟鏄湰妯″潡鐨?2 鍊嶄互涓婏紙鏂█ `< host/2`锛夛紝鏈ā鍧楅涓柟鍚戝悗 `reallocations=0/builds=0`锛涘崟瀹炰緥绉诲姩鍙啓 2 涓Ы锛堣瀹炰緥鐨?2 涓彲瑙侀潰锛夛紝`uploadedInstances=2`銆傝繖浜涙槸 CPU 渚фЫ浣?涓婁紶鑼冨洿璁℃暟锛屼笉鏄?GPU 姣鏁般€?
- 鎺ョ嚎鏂瑰紡锛團 涓嶇洿鎺ユ敼 viewer锛夛細瀹夸富鎶?`createTownViewBatches()` 鎹㈡垚 `createAerialInstanceBatches()`锛屾妸 `group` 鎸傚埌鍚屼竴鐖剁骇銆佸湪娓叉煋鍓嶈皟鐢?`update(enabled, camera, roots)`銆佸惎鍔ㄦ椂璋冪敤 `warm(roots)`锛涗笉婊¤冻璧勬牸鐨勫璞★紙閫忔槑/澶氭潗璐?鑷畾涔夌潃鑹插櫒/鍔ㄦ€佸疄渚嬬煩闃?闀滃儚锛夌収鏃х敱鍘熻矾寰勭粯鍒躲€?
- 鍧戝彛闀垮抚瀹氫綅缁撹锛堟壙鎺?P32 璇佹嵁锛屾湭澹扮О宸蹭慨锛夛細P32 杞ㄨ抗閲屽潙鍙ｉ暱甯т富浣撴槸棣栨樉鏃剁殑鍙樹綋鐫€鑹插櫒缂栬瘧锛坄getProgramInfoLog`锛変笌鏂?buffer 涓婁紶锛坄bufferData`锛夛紝涓嶆槸瑙嗚鍒囨崲鐨勫疄渚嬪啓鍏ワ紱鍥犳鏈ā鍧楀彧娑堟帀杞韩閲嶅啓/閲嶄紶锛岄鏄剧紪璇戜粛椤荤敱棰勭紪璇?棰勭儹璺緞锛圥F03-B/PF04锛夎鐩栥€?

楠岃瘉锛歚node --import tsx --test tests/town-engine-perf-aerial-batches.test.ts tests/town-engine-perf-resident-turns.test.ts`锛涘叏閲?158 鐢ㄤ緥瑙佷笂銆?

## PF02-C 杩滄櫙澶氳瑙掑浘闆嗘浛韬紙R3锛?

涓夊眰锛屽潎鍙嫭绔嬭繍琛岋細

- 绂荤嚎鐑樼剻锛歚tools/build-impostor-atlas.mjs`锛圥laywright + 鐜版湁 Vite bake 椤?`engine-perf-demo/impostor.html`/`impostor-bake.ts`锛夌洿鎺ヨ鍙?`front-ridge-vegetation.ts` 鐨勭湡瀹?pine/flagpine/shrub 鍘熷瀷鍑犱綍锛屼笉閲嶅仛妯″瀷銆傛瘡涓師鍨嬮粯璁ゆ覆鏌?8 涓柟浣嶏紙浠拌 `[0]`锛屽彲浼?`--elevations=-30,0,30`锛夛紝鐢?*璺熼殢鐩告満鐨勮瑙掑榻愪腑鎬у厜**锛堜笉鐑樺お闃虫柟鍚戯級锛?px 鍐呯缉鐣欓€忔槑淇濇姢杈癸紝鎵撳寘鎴?`1024脳128` PNG 骞跺啓鍑?manifest銆傜儤鐒欎骇鐗╁湪 `assets-source/impostor/front-ridge/`锛坄manifest.json` + 3 寮犲浘闆嗭級锛屽甫婧愭枃浠?revision銆佸浘闆?revision銆乥ounds銆乸ivot銆侀€愬潡瑕嗙洊鐜囥€乤lphaCutoff銆丼RGB銆佸唴瀛樹及绠椾笌鎵€鏈夋潈瀛楁銆?
- 绾牳蹇冿細`assets/impostor-manifest.ts` 瀹氫箟 schema锛坄town-engine-perf/impostor-manifest@1`锛夈€佹牎楠屻€佸浘闆嗗唴瀛樿处銆乣projectedHeightPx`锛堟姇褰遍珮搴﹀畾涔?LOD锛屼笉鐢ㄨ窛绂伙級銆乣chooseImpostorRepresentation`锛?2px 杩涘叆銆?8.4px 閫€鍑猴紝20% 婊炲洖锛夈€佹柟浣?浠拌鏈€杩戝潡銆乣planImpostorInstances`锛堣眮鍏嶄氦浜?鍦版爣銆佹湭鐭ュ師鍨嬨€佽繎鏅€佸疄渚嬮绠椼€佹寜璺濈瑁佸壀锛変笌 `planImpostorMemory`锛堣澶囩汗鐞嗗昂瀵?鍐呭瓨棰勭畻鎷掔粷锛夈€?
- Three 閫傞厤锛歚adapters/impostor-render.ts` 鐨?`ImpostorField` 鍙敤 `InstancedMesh` 骞抽潰 + 鑷畾涔夌潃鑹插櫒锛氱粫 Y 杞?billboard锛堟爲淇濇寔绔栫洿锛夛紝鎸夌浉鏈烘柟浣嶉€夊垪銆佹寜鐩告満淇话閫夎锛宍alphaTest` 瑁佸壀锛宍uTint` 鎺ュ彈瀹夸富鏄煎浜害锛堝浘鍍忔湰韬笉鍚お闃虫柟鍚戯級銆俙update(camera,candidates)` 杩斿洖 `showImpostor/showMesh` 渚涘涓婚殣钘?鎭㈠鐪熷疄缃戞牸锛涘凡鍐欏叆鐨勫疄渚嬫Ы鍙湪浣嶇疆/缂╂斁/鍥惧潡鍙樺寲鏃堕噸鍐欏苟鎸?`[min,max]` 娈典笂浼狅紝鍚岃瑙掗噸澶嶅抚闆跺啓鍏ラ浂涓婁紶銆備换涓€鍘熷瀷鍔犺浇澶辫触銆佽秴绾圭悊涓婇檺鎴栬秴鍐呭瓨棰勭畻鍗虫暣绫诲洖閫€绠€鍖?3D锛坄failedPrototypes` 鍙锛夈€?
- 瀹夊叏杈圭晫锛歨ost 浠嶆嫢鏈夌湡瀹炵綉鏍笺€佹嬀鍙栥€佺鎾炪€佸ぉ姘斾笌鑱旀満锛涘彲璧板湴褰?寤虹瓚鍐呴儴/妗ユ/閲嶈浜や簰涓嶅緱鏇挎崲涓哄浘鐗囷紙manifest 涓?planner 鐨?`exempt` 瀛楁鏄涓荤櫧鍚嶅崟鍏ュ彛锛夛紱F 涓嶆敼 viewer锛屽彧缁欑嫭绔嬪紑鍏充笌鏇挎崲鐐癸紙杩滄爲鎸夊師鍨嬬瓫閫夊悗浼?`candidates`锛宍showImpostor` 鏃舵妸瀵瑰簲婧愬璞′粠 3D 璺緞闅愯棌锛夈€?
- 褰撳墠闄愬埗锛氭湰杞彧鐑樼剻鍓嶅北 pine/flagpine/shrub锛堟诞搴?4 鏍戠涓庡叾浣欒惤鍖烘湭鍋氾級锛涘浘闆嗗彧鏈夊崟浠拌锛岀紗杞?婊戠繑鏈轰刊瑙嗚搴﹀皻鏈獙璇侊紱灏氭湭鎺ュ叆鐢熶骇 viewer锛屼篃娌℃湁鐪熸満/鍚岀敾璐?A/B 甯ф椂闂磋瘉鎹€傚浘闆?`lighting` 鍥哄畾 `view-aligned-neutral`锛屼笉鍏佽鐑樻樇澶滃お闃炽€?
- 閲囨牱瀹炴祴锛圥C 鏃犲ご Chrome锛岀湡瀹?WebGL锛夛細鍥鹃泦鐑樼剻鏃跺姣忎釜杞粨鍋?2px alpha 鑶ㄨ儉 + 棰滆壊娓楄壊銆傚師鍥犳槸杩滄爲鍦?128px 鍧楀唴鍙湁绾?40px 瀹斤紝mip 骞冲潎浼氭妸 32px 鍧楃殑瑕嗙洊闄嶅埌 0.3 浠ヤ笅骞舵暣浣撹 `alphaTest` 瑁佹帀锛堝疄娴嬩笁妫垫爲鍦?300m 澶?0 鍍忕礌锛夛紱鑶ㄨ儉鍚庢寜鍩虹灞傚弻绾挎€ч噰鏍峰彲淇濈暀杞粨銆備唬浠锋槸鏋佽繙璺濈杞诲井闂儊锛屽睘宸茶褰曢檺鍒躲€?
- 杩愯鏃惰瘉鎹細`node tools/verify-impostor-runtime.mjs`锛圴ite 5213 + Playwright 鐪熷疄 WebGL锛? 妫?120m 杩滄爲锛岀嫭绔?`perspective` 鐩告満锛夎緭鍑?`.evidence/engine-perf/pf02c-impostor-runtime.json`锛歚loadedPrototypes=3`銆乣instances=3`銆乣draws=1`銆乣renderTriangles=6`銆乣programs=1`銆乣glError=0`銆乣alphaPixels=85`銆佺浜屽抚 `uploads/writes` 澧為噺 0锛涙埅鍥?`.evidence/engine-perf/impostor-runtime-debug.png` 鍙涓変釜鐙珛鏍戝舰杞粨銆傝繖鏄姛鑳借瘉鎹紝涓嶆槸甯х巼璇佹嵁銆?
- 鐑樼剻鍛戒护锛歚node tools/build-impostor-atlas.mjs --out assets-source/impostor/front-ridge`锛堝け璐?exit 1锛岃繍琛屾椂鍥為€€ 3D锛夈€傞獙璇侊細`node --import tsx --test tests/town-engine-perf-impostor.test.ts`锛?3 鐢ㄤ緥锛屽惈鐪熷疄 manifest/PNG 澶存牎楠屼笌鈥滃熀纭€灞傞噰鏍封€濇柇瑷€锛夛紱鍏ㄩ噺 `tests/town-engine-perf-*.test.ts` 171 椤广€?

## PF04-A 浣撶礌 AO 涓庡厜鐓э紙闈欐€佺儤鐒欙級

涓夊眰锛屽潎鍙嫭绔嬭繍琛岋細

- 绾牳蹇?`rendering/voxel-ao.ts`锛氬崰鎹煡璇紙`VoxelOccupancy`/`createSetOccupancy`/`addBox`锛夈€侀€愰潰鍥涜 AO锛堜袱涓晶闈㈤兘閬尅鈫?锛屽惁鍒?`3-閬尅鏁癭锛涗寒搴︾嚎鎬ф槧灏勫埌鏈€浣?0.45锛夈€?*鎶?AO 绾冲叆璐績鍚堝苟閿?*锛坄voxelQuadKey`/`mergeFaceMask`锛孉O 涓嶅悓鐨勯潰涓嶅緱鍚堝苟锛夈€乣assertStaticBake({dynamicSun})` 鍦ㄤ紶鍏ュ姩鎬佸お闃虫椂鐩存帴鎶涢敊锛堢姝㈡妸鍔ㄦ€佷富鐏儤杩涢潤鎬侊級锛屼互鍙?`worldToCell`/`sideNormal`/`sideTangents`銆備笉渚濊禆 three銆?
- Three 閫傞厤 `adapters/voxel-ao-bake.ts`锛歚bakeVertexAo(geometry, matrixWorld, {occupancy, grid, minBrightness, guards, allowPartial})` 鍏堟妸鍑犱綍 de-index锛堝叡浜珛鏂逛綋瑙掑繀椤绘寜闈㈡媶寮€锛屽惁鍒欒竟鐣屽鍥涜浜掔浉姹℃煋锛夛紝閫愪笁瑙掑舰鐢ㄤ腑蹇冪偣娌挎硶绾垮弽鎺?solid 鏍硷紝鍐嶉€愰《鐐规寜鍒囧悜 du/dv 鍙栬 AO 涔樺埌鏃㈡湁椤剁偣鑹诧紱`enableBakedVertexColors` 鍙厠闅嗘湭寮€椤剁偣鑹茬殑 `MeshStandardMaterial`锛屽叾浠栨潗璐ㄥ師鏍疯繑鍥炲苟鐢辫皟鐢ㄦ柟璁″叆涓嶆敮鎸併€?
- 缂栬瘧鍣?`compileStaticWorld({ ao })`锛氬彧瀵?merge 鎵圭儤鐒欏苟鎶婂悎骞跺嚑浣曟浛鎹负甯﹂《鐐硅壊鐨勭増鏈紝瀹炰緥鎵逛繚鎸佸疄鏃惰矾寰勫苟璁″叆 `report.ao.instancedSkipped`锛屼笉鏀寔鏉愯川璁″叆 `unsupportedMaterials`锛沗root.matrixWorld` 鍙備笌鐑樼剻锛屾潗璐ㄥ厠闅嗗湪 `dispose()` 缁熶竴閲婃斁銆?

杈圭晫锛氬彧澶勭悊浣撶礌鍗犳嵁锛堥潪浣撶礌/骞虫粦 AO 涓嶅湪鏈寘鍐掑厖锛夛紱涓嶇儤澶槼鏂瑰悜锛涗笉淇敼纰版挒銆佹嬀鍙栥€佽仈鏈烘潈濞佷笌瀹夸富 viewer锛汚O 鏄《鐐硅壊涔樼畻锛屼笉鍔ㄦ樇澶?澶╂皵/瀹炴椂闃村奖銆?

璇佹嵁锛歚node tools/verify-voxel-ao.mjs`锛圴ite 5214 + Playwright 鐪熷疄 WebGL锛屼袱闂寸浉鍚屼綋绱犳埧锛屽乏鎴跨儤鐒?AO銆佸彸鎴垮钩鍧︼級鈫?`.evidence/engine-perf/pf04a-voxel-ao.json`锛歚ok=true`銆乣quads=680`銆乣draws=2`銆乣triangles=1360`銆乣bakeMs=4.7`銆丄O 鎴胯创澧欏湴鏉夸寒搴?`188.1` vs 寮€闃斿湴鏉?`218.84`锛堢害 14% 鍙樻殫锛夛紝骞冲潶瀵圭収鎴?`219.33`/`219.33`锛堝畬鍏ㄤ竴鑷达級銆乣glError=0`锛涙埅鍥?`.evidence/engine-perf/pf04a-voxel-ao.png`銆傝繖鏄姛鑳借瘉鎹紝涓嶆槸甯х巼璇佹嵁銆?

楠岃瘉锛歚node --import tsx --test tests/town-engine-perf-voxel-ao.test.ts` 9 鐢ㄤ緥锛涘叏閲?`tests/town-engine-perf-*.test.ts` 180 椤广€?

## PF04-B 闈炰綋绱犲鍐呮帴瑙︽殫閮紙mesh AO锛?

- 绾牳蹇?`rendering/hemisphere-samples.ts`锛氱‘瀹氭€?Hammersley 浣欏鸡鍔犳潈鍗婄悆閲囨牱锛坄hemisphereSamples`锛夈€佷换鎰忔硶绾跨殑姝ｅ垏鍩猴紙`orthonormalBasis`锛夈€佹牱鏈棆杞紙`rotateSample`锛夛紝鏃?three 渚濊禆銆?
- Three 閫傞厤 `adapters/mesh-ao-bake.ts`锛歚bakeMeshAmbientOcclusion(mesh, {occluders, samples, radius, minBrightness, bias, multiplyExisting, maxRays})`銆俤e-index 鍚庡湪涓栫晫绌洪棿浠庢瘡涓《鐐规姇 `samples` 鏉?`radius` 浠ュ唴鐨勭煭灏勭嚎锛屾妸閬尅姣斾緥涔樿繘椤剁偣鑹诧紙淇濈暀鍘熻壊鏃跺彲 `multiplyExisting`锛夛紱杈撳叆鍑犱綍涓嶈淇敼锛沗maxRays` 鍦ㄥ紑绠楀墠棰勬锛岄伩鍏嶅紑鍙戞湡鐑樼剻澶辨帶銆?*鎺ュ彛瑕佹眰锛氶伄鎸′綋鏉愯川闇€ `side=DoubleSide`锛堟垨鍦ㄥ皠绾挎柟鍚戞湞鍐呯殑灏侀棴澹充綋鍐咃級锛屽惁鍒欒儗闈笁瑙掑舰浼氳 raycast 璺宠繃鑰屾紡閬尅**锛岃瑕佹眰宸插啓鍏ユ枃妗ｄ笌娴嬭瘯澶瑰叿銆?
- 閫傜敤杈圭晫锛氬皝闂潤鎬佸唴鏅紙閰掗銆佽埍瀹ゃ€佸鍏凤級鐨勬帴瑙︽殫閮紱涓嶅鐞嗕綋绱狅紙PF04-A 宸茶鐩栵級銆佷笉鐑樺お闃虫柟鍚戙€佷笉鐢熸垚 lightMap 璐村浘銆佷笉鍙備笌鍔ㄦ€佺墿浣?浜や簰鐗?纰版挒/鎷惧彇锛涘彧鎻愪緵寮€鍙戞湡绂荤嚎鐑樼剻銆?
- 璇佹嵁锛歚node tools/verify-mesh-ao.mjs`锛圴ite 5215 + Playwright 鐪熷疄 WebGL锛屼袱闂寸浉鍚岄潪浣撶礌鎴匡紝宸︽埧 5 涓綉鏍?2544 椤剁偣鍏ㄩ儴鐑樼剻銆?161ms锛夆啋 `.evidence/engine-perf/pf04b-mesh-ao.json`锛氬闈㈡帴瑙︽殫閮?`118.13` vs 澧欓《 `140.33`锛堢害 16% 鍙樻殫锛夛紝鍦版澘杩戝 `90.6` vs 寮€闃?`102.67`锛堢害 12%锛夛紝骞冲潶瀵圭収鎴?`215.33/215.33` 涓?`173.33/173.33`锛堝畬鍏ㄤ竴鑷达級锛宍glError=0`锛涙埅鍥?`.evidence/engine-perf/pf04b-mesh-ao.png`銆傝繖鏄姛鑳借瘉鎹紝涓嶆槸甯х巼璇佹嵁銆?
- 楠岃瘉锛歚node --import tsx --test tests/town-engine-perf-mesh-ao.test.ts` 5 鐢ㄤ緥锛涘叏閲?`tests/town-engine-perf-*.test.ts` 185 椤广€?

## PF06 绂荤嚎闈欐€佽祫浜у寘锛坄static-pack@1`锛?

- 绾牳蹇?`assets/static-pack.ts`锛氶瓟鏁?`TWPK`銆佺増鏈?1銆乽32 manifest JSON 闀垮害銆? 瀛楄妭瀵归綈鍚庣殑閫?chunk 鏁版嵁锛坧ositions f32脳3n銆乶ormals f32脳3n銆佸彲閫?`color` f32脳3n銆乮ndices u32锛夛紱`validateStaticPack` 鏍￠獙 schema/鏉愯川涓?chunk id 鍞竴/鏁扮粍闀垮害/绱㈠紩瓒婄晫锛堝惊鐜鏌ワ紝閬垮厤澶ф暟缁?`Math.max(...)` 鐖嗘爤锛?`byteOffset` 杩炵画/`byteLength`/`totalBytes`/stats 涓€鑷达紱`encodeStaticPack`/`decodeStaticPack`锛堣秺鐣屻€乵agic銆乿ersion 鍏ㄩ儴鎶?`StaticPackError`锛夛紱`staticPackRevision` 涓?FNV-1a锛屼换浣曞瓧鑺傚彉鍖栭兘鏀瑰彉 revision銆?
- 閫傞厤鍣?`adapters/static-pack-export.ts`锛歚exportStaticPack({compile, packId, domainId, scene, compiler, notes})` 娑堣垂宸茬紪璇戠殑 `StaticWorldCompile`锛屾妸姣忎釜 merge batch 鍐欐垚涓€涓?chunk锛?*璺宠繃 InstancedMesh**锛堝疄渚嬫壒娆＄暀鍦ㄥ疄鏃惰矾寰勶紝璁″叆 `skippedInstanced`锛夛紝鏉愯川琛ㄦ寜 `serializePackMaterial` 绋冲畾閿幓閲嶏紱鍏堢紪鐮佸崰浣?revision锛屽啀鐢ㄥ瓧鑺傜畻鍑烘渶缁?revision 閲嶇紪鐮併€俙adapters/static-pack-loader.ts`锛歚loadStaticPack(bytes, {materialFor})` 鍙В鐮佸缓鍑犱綍/鏉愯川锛屼笉杩愯闈欐€佺紪璇戝櫒锛沗dispose()` 閲婃斁鑷缓鍑犱綍涓庢湭琚?override 鐨勬潗璐ㄣ€?
- 瑙勫垯杈圭晫锛歱ack 鍙惈寮€鍙戞湡宸茬‘璁ょǔ瀹氱殑闈欐€佸悎鎵瑰嚑浣曪紙S0/S1锛夛紝涓嶅惈楂樼簿婧愶紱鍔ㄦ€併€侀€忔槑銆佷氦浜掋€佽嚜瀹氫箟鐫€鑹插櫒銆佸疄渚嬫壒娆°€佸甫鐘舵€佸彉浣撶户缁蛋鍘熻矾寰勶紱纰版挒/鎷惧彇/鏀拺浣跨敤缂栬瘧鍓嶇殑 authoring 瀵硅薄锛宲ack 涓嶆敼鍙樻潈濞佹暟鎹紱鏁版嵁甯?`source.scene/compiler/notes` 涓?revision锛屽涓诲繀椤绘瘮瀵?revision 鍚庢墠鑳芥浛鎹€?
- 鏋勫缓锛歚node --import tsx tools/build-static-pack.mjs` 鈫?`assets-source/static-packs/town-demo.pack`銆乣town-demo.manifest.json`銆乣town-demo.source.json`锛堟紨绀烘埧闂磋惤鍦ㄥ崟涓?64m 鏍硷細floor/wall 涓や釜鏉愯川鎵规杩?pack锛屼笁涓叡浜嚑浣曠璧?1 涓?InstancedMesh锛岄€忔槑绐楄眮鍏嶏紱`sourceDraws=24 鈫?drawsAfter=4`锛屽叾涓?pack 2 draw + 瀹炰緥 1 + 璞佸厤 1锛夈€?
- 璇佹嵁锛歚node tools/verify-static-pack.mjs`锛圴ite 5216 + Playwright 鐪熷疄 WebGL锛夆啋 `.evidence/engine-perf/pf06-static-pack.json`锛歚ok=true`銆乣loadedChunks=2`銆乣draws=2`銆乣triangles=240`銆乣vertices=720`銆乣revision=be120c85` 涓?manifest 涓€鑷淬€乣vertexColorChunks=2`锛圓O 椤剁偣鑹查殢 pack 淇濈暀锛夈€乣loadMs鈮?0`锛堜粠 30KB 瀛楄妭鎼缓锛屼笉鍐嶉噸鏂扮敓鎴愭柟鍧楋級銆乣glError=0`锛涙埅鍥?`.evidence/engine-perf/pf06-static-pack.png`锛堢背鑹插 + 妫曡壊鍦版澘涓ょ鏉愯川锛岃瘉鏄庢潗璐ㄧ鍚嶅惈鍩鸿壊鍚庝笉鍐嶈閿欒鍚堝苟锛夈€傝繖鏄姛鑳借瘉鎹紝涓嶆槸甯х巼璇佹嵁锛涘彧浠ｈ〃涓€涓紨绀烘埧闂达紝鏈帴鍏ョ敓浜?viewer銆?
- 妗嗘灦淇锛氱紪璇戞潗璐ㄧ鍚嶆柊澧?`color/emissive/emissiveIntensity/roughness/metalness`鈥斺€旀鍓嶄粎鎸夊嚑浣?璐村浘/鐘舵€佺鍚嶏紝棰滆壊涓嶅悓浣嗗叾浣欑浉鍚岀殑鏉愯川浼氳鍚堝苟鎴愪竴涓?draw 骞跺叡鐢ㄩ涓潗璐ㄥ瑙傦紙鏈?demo 澧欓潰琚煋鎴愬湴鏉胯壊鐨勭湡瀹炵己闄凤級銆俙planCompile` 鏂板鐢ㄤ緥閿佸畾璇ヨ鍒欍€?
- 楠岃瘉锛歚node --import tsx --test tests/town-engine-perf-static-pack.test.ts` 7 鐢ㄤ緥锛涘叏閲?`tests/town-engine-perf-*.test.ts` 192 椤广€?

## PF05 首区证据（广场 / 陨石坑口，真实场景图）

`tools/verify-engine-perf-profile.mjs` 新增 `--compile` 模式（同样注入 viewer 模块作用域）：

```powershell
node tools/verify-engine-perf-profile.mjs --compile --sites plaza,craterRim --out .evidence/engine-perf/pf05-region-compile.json
```

| 站点 | 候选网格 | 计划前 draw | 计划后 draw | 三角面 | merge / inst 批次 | 豁免 | 编译 ms |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 广场 | 2023 | 2128 | 1048（-50.8%） | 1,785,700 | 38 / 359 | 651 | 422 |
| 坑口 | 2025 | 2117 | 1050（-50.4%） | 1,698,420 | 40 / 364 | 646 | 303 |

广场豁免构成：single-member 545、transparent 26、custom-shader 78、negative-determinant 1、zero-instances 1；透明云与火山蒸汽按规则原样保留。实例批次合计 114,225 个放置，合并批次只收 94 个成员（坑口 106,446 / 99）。站点数字随天气与可见集合有 ±3 draw 级波动，引用时以证据 JSON 当次为准。

`--compile` 同时会在证据里输出页面 `#jump` 选择器的全部目的地（当前 36 个，全部是镇内地表站点：广场、木屋、纪念馆、年集、游乐区、河畔/坡地街巷、冰湖、爆竹摊、森林街区、火车站、温泉、城堡、雪场、河岸、羊圈、坑口、山口/山口站、钟楼、酒馆、邮局、长殿、灯坊、集市、暖房、灯塔、舞台、镇公所）。前山/后山/地下四层/天空之城/未央号/外星落区不在这 36 个目的地里，需要各自的进入路线与世界坐标，尚未量测。

结论与限制（必须同时引用）：

1. 静态编译把真实场景的绘制提交砍半，但 1045 draws / 1.78M 三角仍高于 300 draws / 1.5M 三角预算；剩余大头是 545 个无法再合并的单件与 78 个自定义着色器网格，必须继续做 HLOD/impostor/区域拆分与材质族收敛，不能宣称达标。
2. 表内是编译器的**规划计数**（`drawsAfter`），不是 `renderer.info` 实测帧，也不是同画质帧时间对照；`apply()` 接线、同机位 A/B、真机都仍需总控联合。
3. `renderer.info.memory.geometries` 在编译前后不变，是因为派生几何从未上传/渲染；它**不能**证明「释放正确」，释放正确性只由 `dispose()` 路径的单测覆盖。
4. 编译约 300ms 是开发期装填成本，不是每帧成本；同一稳定内容不应每次进区重编，PF06 的 `static-pack@1` 已能把派生结果固化成文件并校验 revision。

## 鐮旂┒渚濇嵁
Sodium: https://github.com/CaffeineMC/sodium/blob/dev/common/src/main/java/net/caffeinemc/mods/sodium/client/render/chunk/RenderSectionManager.java 鍙?ChunkBuilder銆丱cclusionCuller锛屽弬鑰冮槦鍒?鍖哄潡鏋勫缓涓庡紓姝ラ伄鎸★紝涓嶅鍒朵笂娓镐唬鐮併€傜幇鏈変笓椤筆32-1..5涓哄敮涓€浠诲姟婧愶紱鍙﹁鐜板焦鏋舵瀯楠屾敹缁嗗垯銆?


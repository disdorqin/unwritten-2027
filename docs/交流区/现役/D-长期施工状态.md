# D｜4.0最终总装长期施工状态
2026-12-05 · 原 `.worktrees/window-d` / `v4-sky-space`。实际已推功能基线 `431778b8231d3e4d465317bfeaf26a78ece9d502`（本收件索引提交另计）。最终入口 `assets-source/world-v4/review-d6-pre/D-FINAL-HANDOFF.md` / `D-FINAL-RECEIPT.json`。integration `53992122f`；AB观察 `a3639b65c`（编译器实测固定1d4242742）；C `ce5bbaa05`，C17 原生地形固定 `c4e5c1a457c64010522d5ff2e8efeb2a09562bec`、tree `1750865548632ac679adbfe55ab39a49682f321c`；新唯一合成固定 `ce5bbaa0582bb9775f828cc4fa2f643a7d1d7ff7`、tree `7ebefd55975054bbf05f8199fb10f22e32ed120d`。候选离线验收不等于正式准入。mountAllowed=false，原权限、正典星台、旧存档、town-release、公共核心不动。

恢复依据：根 AGENTS、项目脑 §7、现役 README、《4.0-最终总装长期任务池-CD》《4.0-CD世界深度融合与宇宙核心加速施工令》、统一运行时总装架构、D R5 REVIEW/HANDOFF、D6 R6-HANDOFF。冻结选择 `review-d-r3/selection.json` + `integrity.json`：22包/704分片/2529放置/806唯一资产；新六门、正典北口、球面算法均是独立修订或纯模块，不叠挂原选集。新几何最终纳入选择清单须有明确互斥 variant 与审核。

|TaskID|status|实物/证据|下一步、依赖、owner|
|---|---|---|---|
|D01|RESTORED|原704唯一选择、D6回执、真实分支与 C/AB SHA|D 自行滚动恢复，禁止重做已收件成果|
|D02|DOORS + OFFSET GEOMETRY PASS / ROTATED TREAD CONTROLLER HOLD|acf8e3ef7/be299f985：6叶+6铰链GLB，闭/开射线360/360各；C 7ab3f6ce5 独立复核六门通过；ca16b9134真实偏移楼梯路线、两户门洞闭双向阻挡/开双向通过、上下层路线几何通过|C06 c06-donor-controller.json两户full仍fail（191/225帧）；c06-tread-minimal.json已隔离AB旋转踏步近邻查询，AB公共控制器修订后定向复验。另一D未提交梯口variant不覆盖；原347130b6保留|
|D03|CORE LINK OFFLINE PASS / FULL PARTIAL|d03-core-link-receipt.json：原落地跑道→旧核心→实体桥→新主环，同场景LOD0/1各5838支撑、5838净空、17406双向扫掠，最大台阶0.1800001m；原栏杆仍阻挡、唯一星台保留|完整区域地基/功能房差额D04、实际host待准入；D|
|D04|OFFLINE FUNCTION ROUTES + DOOR VARIANT PASS / HOST PENDING|原20栋R5保留；新增18/18功能路线，88152支撑/净空、262206双向扫掠；学院两门内移12cm、实心背板/搭接条、固定门框，4579/4579闭门、51/51开放、362顺序姿态、7/7学院定向复验；AB实际provider 14障碍、旧新分片互斥|正式状态绑定、占用联锁、真实控制器/加载验收待AB及准入；装饰壳不推断可入；D|
|D05|OFFLINE FRAME CONTRACT PASS / AB BINDING PENDING|47条已证路线、24226坐标点，ENH[-690,-250,750]–[432,308,796]；旧帧拒绝10041点，新西东候选帧覆盖全部，195重叠点双帧一致，12-byte原编解码最大误差5mm|原sky帧与锚点冻结；AB负责同逻辑域的显式版本/帧身份、原子切换与防陈旧包，不新增游戏域或授予通行；D/AB|
|D06|D-P01 OFFLINE STABLE CONTENT / FRONTIER + HOST HOLD|D03/04/05实物与坐标回执串联；AB compiler实际编译160 sky分片/1211放置/219资产，独立学院variant唯一替换；原112放置首件、25房室、18闭动态、唯一原星台均保留；全资源摘要固定|112放置不能单独替代原子街区；闭frontier真实provider和版本帧绑定待AB准入；D-P01离线内容已交|
|D07|REVISED GEOMETRY + S PASS / AUTHORITY HOLD|独立D07正典两叶/铰座修订，原0.0021m²门框重叠消除，722组姿态/3933闭门/1887开门；128m实际联合双向7686支撑净空/23040扫掠；压力两对新叶消除1cm固体重叠，3698位置组合，7770闭门射线、918分段支撑/2718扫掠，始终另一对闭；AB独立S和编译通过|原封闭默认不动；权限、真实压力/占用联锁与实际控制器AB准入后接；D07新旧互斥，详见d07-joint-pressure-receipt.json|
|D08|STATIC + MOVING S PASS / LIVE AUTHORITY HOLD|AB 1d631d36d实际95 BSP cell租约/7三角组，五条上层/机械层1829中心脚位全过、0阻挡/残留；植物区原65缺S点以原cell-0--1-0的12真实地板三角修复；货梯/机械层11333坐标样本、旧拒9070、候选低层帧5mm；原25槽/5实物接板路线保留|AB e2db9d469 18/18动态门租约变位与越界拒绝；model5四腿10300乘员槽采样，静态/动态阻挡0、脚位误差0、4越界拒绝、0残留；AB c14824d20新四段单租约已实测10300槽/8端点、稳定surfaceId、0碰撞/错域/残留，取消S换腿重注册；真实乘员/压力/低层帧仍待权威，原cap与失败机库封闭；D/AB|
|D09|REVISED FOUR-SHIP GEOMETRY + S PASS / HOST HOLD|D07港口[256,422,-6]→四舰真实驾驶舱及返程，15312支撑净空/45864扫掠、60闭门射线；6cm外移真实铰轴+固定铰座，95025网格/28832实体盒检查、轴承外0接触；AB 32 collider/720开放/12闭门/12非目标闭门/0残留；原舷窗共用外景、原舰体/唯一shipId保留|新旧门互斥、铰座近V及独立S；实际占用/压力/舰船租约/渲染性能待AB，总装D10；D|
|D10|D-P02 OFFLINE STABLE SELECTION / HOST HOLD|AB 63e534688实际编译62分片394放置131资产，39组328房室放置/19默认闭门户，38首件+7边界闭门；四舰各22近/8远，独立S同组，D07/08/09真实增量唯一互斥；9份d10-stable-station回执、原封闭版本保留|实际旧正典墙原子替换、完整S源消费/权限/气闸联锁/双访客及真实加载待总控AB_A64；D-P02离线包交付|
|D11|INPUT DELIVERED / AB REVIEW|7c06e38d9 175源记录（14精确/50障碍/52动态/59 BSP）|只处理AB实际selector/geometry/state错误，不重造公共provider|
|D12|LOCAL CONTENT + FRAME PASS / SPHERE HOLD|六区实际冻结GLB主落点→设施内舱→原路返→16m接带，8061m、53874支撑/净空对、161514扫掠、54/54闭门/开门射线，21,394候选帧样本+旧12锚5mm；原X04旧浮岛绕行保留|原旧H及E80/N64不动，新候选return仍在pad；接带终点只作实测；D18已实消费C合成、真实候选chart与六点末段起降通过；AB权限/实际host及完整航程仍待准入|
|D13|D-P03 LOCAL CONTENT STABLE / HOST HOLD|AB 63e534688 全量实际编译704分片、2537放置、813资产、2282资源哈希183.36MB、191禁用动态；11新增4移除、D06/10互斥、六parent×64 child、旧域/星台/封闭保持；D13八份可重复清单|AB 1d4242742最新实际compiler复验704/2537/813、1452 LOD slot/152133700B及全部SHA、原选择/资源digest不变；另编译24种互斥落地kit单独manifest、五新V/S资源，默认禁用；d-final-ab-compiler-receipt及d-final-kit-*。D02原donor单列不叠D新版；六球面直拼实测拒绝，C canonical合成及D独立证据另附D18（未改D13冻结摘要）；全量S及正式准入、实际PC/手机未验；D-P03离线内容交付|
|D14|OFFLINE PASS|c4dca64d9 固定IR Apache2纯源码闭包、LICENSE/NOTICE/UPSTREAM|不引第二运行时；D|
|D15|OFFLINE PASS|b597be274：实际复现旋转origin错误残差16216m和参考系环；修复后2×10000重定位、误差测试0，参考图环负例通过|生产GPU渲染坐标由AB接；D|
|D16|OFFLINE PASS|c4dca64d9/913e7f90b 同一20Hz 6DoF积分、惯性、姿态、燃料、捕获；原三紧凑夹具通过|正式输入/权限与共享tick由AB|
|D17|OFFLINE PASS|913e7f90b：一个三体500km物理配置、星图/解析轨道、独立body-fixed survey，原12址保护|物理配置不等于最终游戏航程，AB须统一共享时钟|
|D18|VERTICAL + C17 COMPOSED TERRAIN PASS / HOST HOLD|a863bb917、913e7f90b：实消费C17原生WASM/真实三角，75/75样本、旧12锚，三条实飞降返；448672 tick、120步、6534近地扫掠、三穿地负例；262cf8998实测六站点拒直拼；C ce5bbaa05已交唯一环带合成，D独立实消费同体一API双站点，六源/网格hash与C完全一致、10811路线/POI地形下方采样、误差<2e-10m、每体264互斥cell；同一六站点图真实anchor半径，32433跨时转换最大0.1571mm，原模型/权限保持，联合12/12；d18-c17-composed-route-receipt.json|原直拼拒绝保留，环带几何已证非正式通行；C17原网格357120环带三角中897超过30°，四有陡坡域实际原生坡限负例通过；六条独立东向穿越带513–525m，37746真实chart/transition/native查询，整带保守三角最大坡9.976°、采样最大步差0.04751m；405非地形放置实物保守包络零重叠，58命名水源也无交；d18-ring-route/scene-receipt。通路仅chart边缘至native，待设施到chart边缘及正式frame/水体/控制器联验；六站点真实GLB中心2×2m、35m柱486顶面射线/0重叠三角，点飞行器30m悬停夹具末段降落/步行/登舰/起飞六处通过，4398段检查含12故意拒绝，48步；d18-pad-column及authored-pad-approach回执。非完整跨星实飞；桥/设施/水/舰体S、原子S/V选面、权限及实际host仍待联验；不复制C引擎，不动旧域|
|D19|D-P04 SIX REAL SITE POINT VOYAGES PASS / HULL + HOST HOLD|同一500km三体六站点图；D19全量近景789放置/2786360真实三角/465唯一V，六站点双层净空航廊，原升高标线使近地宽度收至9m；真实复现X01随转速度缺失横偏122m，修制导当前点随转速度及2ω×v补偿，六处未央停靠点→落区→下舰8步→登舰→返港完整20Hz 934279tick/13116近地段/零拒绝，联合16/16；d19-approach-*及d19-full-voyage-receipt.json|独立同图tick0六次试验非同时访客；候选relief外包未全局证明；四舰×六站点实际21随舰组件(不含dock deck)24/24原foot datum捕获穿地1.102–2.425m，已交真实bounds及保守hover 2.607–3.761m（0.5°/0.15m姿态与平移容差+0.25m净空），24/24固定姿态垂直包络；新独立deployed着陆kit五GLB(27432B)；四舰六区864真实脚垫接触/2400腹部接合采样，22/24实体直坡及上下接缝通行，AB 1616ad85f原生v2精确坡面租约6534支撑/通行+4356扶栏拒绝+6534错域拒绝、5资源/0残留；X02远征/工程原直坡拒绝保留；同pad独立180°舰体/kit互斥替代两7m坡28.31°/29.87°、舰壳0.307/0.765m净空、528地面采样/3132扫掠接原北向道路，AB 594支撑/396扶栏/594错域，24/24实体部署候选（22零yaw+2旋转），新增hull-required图显式禁旧point route/capture，真实24姿态源+V/S哈希/时钟/generation/姿态/支撑/闭门/独占租约绑定的意图检查24正/554负例、严格TS及回归10/10，意图不改phase；未有正式host及真实swept-hull证据不能捕获；新增闭合实舰24种30m末段下/上真实积分16420段，505源哈希，保守舰体净空0.307m+、最大偏移0.01031m，121拒绝（缺完整运动见证拒绝），声明chart线性+最短弧插值；仅闭合舰体，不含gear运动与全球航行；收放动画/占用及闭门到开放联锁仍待，不能把hover当landed；水/设施及真实host、共享时钟授权与游戏航程节奏仍待；不另建服务器|
|D20|OFFLINE PASS|2f87ac1b6 原创20Hz四舰/真实弹体/护盾/AI/三波护航|不复制AGPL；实际难度后续|
|D21|OFFLINE PASS|207846d9f 609/623tick两胜，140tick失败负例，实际飞行dock读回，幂等候选意图；零命中挂机胜利不计个人解锁|AB唯一奖励/权限账本；协作贡献规则后续调整|
|D22|D-P05 PURE CANDIDATE READY|207846d9f mission-session.ts：输入序列、身份绑定、受信日志恢复、返港校验与重复拒绝；严格类型/联合14/14|只供AB审查，真实host必须持有header/日志/capture/账本；不是客户端授权|
|D23|BLOCKED_APPROVAL|D06/AB_A63|等待总控隔离天空准入，双访客真实host；D+AB|
|D24|BLOCKED_APPROVAL|D10/AB_A64|等待未央首件及隔离权限；D+AB|
|D25|BLOCKED_APPROVAL|D13/D19/AB_A65|六落区逐域接入，不能混旧新位置；D+AB|
|D26|BLOCKED_APPROVAL|D19/D22/AB_A72/A73/A74|真实PC飞行战斗、1–2访客/服务器权威；D+AB|
|D27|BLOCKED_APPROVAL|D23–26/AB_A83|真实PC/手机性能、画质、资源退出及原功能回归；无硬件/准入不宣称完成|

## 本次独立提交
- a863bb917：C17前版真实球面三角支持消费；随后更新固定C17 native surfaceAt。
- 207846d9f：D22可恢复任务日志，实际返港读回，个人贡献与幂等解锁意图。
- b597be274：修复旋转参考系浮动原点和环检测，明确记录上游变更。
- 913e7f90b：同一飞行积分器与C17 500km真实网格，三星飞行/降落/10m行走/起飞/返港纵切。

## 本轮续建交付与剩余门槛
- 8c7bc255d D10 / D-P02：62分片394放置131资产，39房室、19闭门户，9份稳定清单；962b1c720 D09四舰实体与S前置已消费。
- 262cf8998 D12：6处真实设施往返及16m接带，8061m、53874支撑净空对、161514扫掠；独立坐标帧及C17原直拼残差拒绝。
- 964244768 D13 / D-P03：704分片2537放置813唯一资产，2282资源183.36MB、191禁用动态；8份清单确定性重放。
- 748cf05e5 D08：AB c14824d20 单货梯S租约全四腿10300槽验证，原surfaceId保持；最初TLS推送失败后已恢复正常推送。
- fec9b9f83 D18：C ce5bbaa05唯一合成直接消费；Windows CRLF源摘要差异用固定Git blob身份解决，6份源/网格摘要逐一与C一致。三体各自双站点互斥，10811实际路线/POI地形采样。D侧未保留竞争环带算法。
- cd8625007 D19：单一六站点真实图，32433时空转换最大0.1571mm，旧图和旧域保持；联合回归12/12。
- 9f85006f0 D18：真实GLB中心2×2m×35m点航柱、486顶面射线及六处30m悬停末段降落/捕获/走/登舰/起飞，4398段检查含12主动拒绝、48步。两份实物回执。不是完整跨星航程或舰体/多人验收。

尚未收工：D02旋转踏步公共控制器；D03–D13实际S/V、版本帧、气闸/占用/权威入口；D18陡坡合法路线、桥/设施/舰体/水；D19完整六区点航程、24实际kit、闭合舰体30m末段已验，仍需全局舰体包络、gear真实收放/乘员、D19/22唯一host联接。最终受影响回归18/18；AB实测最新compiler与24kit互斥清单通过。D23–D27需总控准入及实际双访客/PC/手机性能与旧功能回归。另一D流程未跟踪的梯口variant不碰；禁止自行挂载、改权、改存档、合主干或部署。

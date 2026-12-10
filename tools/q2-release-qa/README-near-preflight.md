在隔离 Docker context 里用已缓存的同一 immutable image ID 创建**专用的一次性**普通发布模式候选容器；不要指向已有服务。要求 network=none、根只读、唯一挂载为 /tmp 的 tmpfs，不映射端口，不带密钥、用户数据、宿主挂载或 Docker socket。配置从真实待发布清单的非敏感字段取得：不要为使测试通过而另填 tiers。若正式启动清单没设置 PRESENCE_TIERS，本门故意报错。准入沿用已测 0 人 10Hz／25 人 5Hz／49 人 2.5Hz 及半径 80／64／48；更换配置须重新评测。等该隔离容器 healthy，再执行：

    UW4_ISOLATED_DOCKER_CONTEXT=本机已核对的隔离上下文 bash tools/q2-release-qa/preflight-v4-near.sh 容器ID 完整SHA

这个脚本不建、删、拉取或部署容器，不改 Node 默认。它会向这个一次性容器发行 49 个临时身份，协商 near，实测来自其他玩家的交付和本人的脚位回显。运行后由创建人删除对应测试容器。它不证明多人 100 ms 门、公网延时、玩家屏幕或手机。64 人 60 秒同档位完整验收仍必须另过。没有 Docker 的环境不能签这道门。

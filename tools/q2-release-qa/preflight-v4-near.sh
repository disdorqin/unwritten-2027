#!/usr/bin/env bash
# Run on an *already-created disposable rehearsal*, not on a live service.
# Its exact image, production-mode args, and non-secret tier configuration must
# be those proposed for release. This check creates temporary guests only.
set -euo pipefail
c=${1:?isolated rehearsal container ID}; sha=${2:?full candidate SHA}
[[ $c =~ ^[a-f0-9]{12,64}$ && $sha =~ ^[a-f0-9]{40}$ ]]
[[ $(docker context show) == "${UW4_ISOLATED_DOCKER_CONTEXT:?select isolated validation context}" ]]
get(){ docker inspect --type container -f "$1" "$c"; }
[[ $(get '{{.State.Health.Status}} {{.HostConfig.NetworkMode}} {{.HostConfig.ReadonlyRootfs}} {{.HostConfig.Privileged}}') == 'healthy none true false' ]]
mounts=$(get '{{range .Mounts}}{{println .Type .Destination}}{{end}}')
[[ -z $mounts || $mounts == 'tmpfs /tmp' ]]
[[ $(get '{{range $dir,$opts := .HostConfig.Tmpfs}}{{println $dir}}{{end}}') == /tmp ]]
[[ $(get '{{join .Config.Cmd " "}}') == 'node --import tsx tools/start-j-a02-v4-slice.ts' ]]
iid=$(get '{{.Image}}'); [[ $iid =~ ^sha256:[a-f0-9]{64}$ ]]
[[ $(get '{{json .Config.Entrypoint}}') == "$(docker image inspect -f '{{json .Config.Entrypoint}}' "$iid")" ]]
[[ $(docker image inspect -f '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$iid") == "$sha" ]]
# No network setup, image pull, host mount, service reconfiguration or public endpoint.
docker exec -i -w /app "$c" node --import tsx --input-type=module - "$sha" < "$(dirname "$0")/probe-v4-near.mjs"
printf 'Exact local-image near preflight passed SHA=%s image=%s (not latency acceptance)\n' "$sha" "$iid"

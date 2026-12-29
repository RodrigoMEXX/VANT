#!/usr/bin/env bash
# The actual release images, with an empty temporary volume and loopback-only
# HTTP proxy. Never mount an existing VANT volume or load real credentials.
set -Eeuo pipefail
sha="${GITHUB_SHA:?candidate SHA required}"
[[ "$sha" =~ ^[0-9a-f]{40}$ ]]
output="${RUNNER_TEMP:?runner temp required}/vant-release-image-smoke.json"
work="$(mktemp -d "$RUNNER_TEMP/vant-image-smoke.XXXXXX")"
suffix="${GITHUB_RUN_ID:-local}-${GITHUB_RUN_ATTEMPT:-1}-$$"
network="vant-release-$suffix"
volume="vant-release-data-$suffix"
api="vant-release-api-$suffix"
web="vant-release-web-$suffix"
api_image='vant-release-api:ci'
web_image='vant-release-web:ci'
origin='http://localhost:8080'
cleanup() {
  status=$?
  if [ "$status" -ne 0 ]; then
    docker logs "$api" 2>&1 || true
    docker logs "$web" 2>&1 || true
  fi
  docker rm -f "$web" "$api" >/dev/null 2>&1 || true
  docker volume rm "$volume" >/dev/null 2>&1 || true
  docker network rm "$network" >/dev/null 2>&1 || true
  rm -rf -- "$work"
  exit "$status"
}
trap cleanup EXIT

# Labels and embedded revision identify both built artifacts, not just the checkout.
for image in "$api_image" "$web_image"; do
  actual="$(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$image")"
  test "$actual" = "$sha"
done
api_id="$(docker image inspect --format '{{.Id}}' "$api_image")"
web_id="$(docker image inspect --format '{{.Id}}' "$web_image")"
# Match the default runtime-free target used by the existing Tests image workflow.
docker run --rm --network none "$api_image" node -e \
  'import("@anthropic-ai/claude-agent-sdk").then(()=>{console.error("AI runtime present in default release image");process.exit(1)},e=>{if(e.code!=="ERR_MODULE_NOT_FOUND"||!e.message.includes("@anthropic-ai/claude-agent-sdk"))throw e})'

docker network create "$network" >/dev/null
docker volume create "$volume" >/dev/null
# These are synthetic launch-policy settings documented by VANT_MANAGED_ACCESS.md
# and api/server.js. No production variable set, feature secrets, or health data.
docker run -d --name "$api" --network "$network" --network-alias api \
  --mount "type=volume,source=$volume,target=/data" \
  -e DATA_DIR=/data -e ORIGIN="$origin" -e RP_ID=localhost \
  -e VANT_MANAGED_ACCESS=1 -e VANT_ACCOUNT_POLICY=1 -e VANT_PUBLIC_SIGNUP=1 \
  -e VANT_PROFILE_SETUP=1 -e TRAINERS=on -e PASSWORD_LOGIN=1 \
  -e ALLOW_GUEST=0 -e FIRST_USER_ADMIN=0 -e ADMIN_DATA_VIEW=0 -e INVITE_ONLY=0 \
  -e DEFAULT_LANG=es -e TZ=America/Mexico_City "$api_image" >/dev/null
# Docker's embedded DNS and nginx defaults are the same proxy wiring as docker-compose.yml.
# API is never published to the host; only the app's loopback test port is reachable.
docker run -d --name "$web" --network "$network" -p 127.0.0.1:8080:80 "$web_image" >/dev/null
for i in $(seq 1 60); do
  curl -fsS --max-time 3 "$origin/api/health" > "$work/health.json" 2>/dev/null && break
  sleep 1
done
curl -fsS --max-time 10 "$origin/api/health" > "$work/health.json"
curl -fsS --max-time 10 "$origin/api/config" > "$work/config.json"
curl -fsS --max-time 10 -D "$work/index.headers" "$origin/" > "$work/index.html"
curl -fsS --max-time 10 "$origin/manifest.json" > "$work/manifest.json"
curl -fsS --max-time 10 -D "$work/sw.headers" "$origin/sw.js" > "$work/sw.js"
# Ensure a compiled web asset carries the exact VCS_REF, not only the OCI label.
docker exec "$web" sh -ec 'grep -R -F -l "$1" /usr/share/nginx/html/assets >/dev/null' sh "$sha"

# Managed, unauthenticated clients cannot read private account, training, or export data.
for path in /api/me /api/data /api/managed/export; do
  code="$(curl -sS --max-time 10 -o /dev/null -w '%{http_code}' "$origin$path")"
  printf '%s %s\n' "$path" "$code"
  test "$code" = 401
done
# The web release does not require the optional MCP service or its image.
test "$(curl -sS --max-time 10 -o "$work/mcp.json" -w '%{http_code}' -X POST "$origin/mcp")" = 503
grep -q 'MCP is not running' "$work/mcp.json"

python3 - "$work" "$sha" "$api_id" "$web_id" "$output" <<'PY'
import base64, hashlib, json, pathlib, re, sys
p, sha, api, web, output = pathlib.Path(sys.argv[1]), *sys.argv[2:]
health = json.loads((p / 'health.json').read_text())
config = json.loads((p / 'config.json').read_text())
manifest = json.loads((p / 'manifest.json').read_text())
assert health.get('ok') is True and health.get('writable') is True and health.get('users') == 0, health
for key in ('managed_access', 'account_policy', 'registration_open', 'password_login'):
    assert config.get(key) is True, f'{key} not enabled'
for key in ('allow_guest', 'invite_only', 'signed_in'):
    assert config.get(key) is False, f'{key} not false'
assert config.get('source_commit') == sha, 'API revision mismatch'
assert config.get('default_lang') == 'es', 'Managed default language mismatch'
index = (p / 'index.html').read_bytes().decode('utf-8')
assert 'id="root"' in index, 'App shell missing'
assert manifest.get('name') == 'VANT' and manifest.get('display') == 'standalone', 'Invalid PWA manifest'
assert '192x192' in {icon.get('sizes') for icon in manifest.get('icons', [])}, 'PWA icon missing'
headers = (p / 'index.headers').read_text()
policy = re.search(r'^Content-Security-Policy:\s*(.+)$', headers, re.M | re.I).group(1)
scripts = re.search(r'(?:^|;\s*)script-src\s+([^;]+)', policy).group(1).split()
inline = re.findall(r'<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)</script>', index)
assert inline, 'Boot script missing'
expected = {"'self'", *("'sha256-" + base64.b64encode(hashlib.sha256(s.encode()).digest()).decode() + "'" for s in inline)}
assert set(scripts) == expected, 'Delivered CSP does not match exact served inline scripts'
worker_headers = (p / 'sw.headers').read_text()
assert re.search(r'^content-type:\s*(?:application|text)/javascript', worker_headers, re.M | re.I), 'Service worker MIME'
assert re.search(r'^cache-control:.*\bno-cache\b', worker_headers, re.M | re.I), 'Service worker must revalidate'
assert 'self.addEventListener' in (p / 'sw.js').read_text(), 'Service worker missing'
report = {'sha': sha, 'apiImageId': api, 'webImageId': web, 'health': 'writable, empty synthetic volume', 'managedPublicConfig': 'verified', 'anonymousPrivateRoutes': '401', 'manifestServiceWorker': 'verified', 'servedExactCsp': 'verified', 'mcpAbsent': '503'}
pathlib.Path(output).write_text(json.dumps(report, indent=2) + '\n')
print(json.dumps(report, indent=2))
PY

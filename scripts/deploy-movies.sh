#!/usr/bin/env bash
#
# Deploy only the movie lookup API (Lambda + Function URL) and print the URL
# to set in the frontend build.
#
# Usage:
#   ./scripts/deploy-movies.sh [--stack NAME] [--region REGION] [--email EMAIL]
#
# Environment overrides:
#   STACK_NAME, AWS_REGION, PROJECT_NAME, ALLOWED_ORIGINS,
#   ALERT_EMAIL, OMDB_API_KEY, MOVIE_PATH_TOKEN
#
# OMDB_API_KEY is read from the shell, .env.local or .env. MOVIE_PATH_TOKEN
# is reused from those files when present, otherwise generated and written to
# .env.local so redeploys keep the same URL.
#
set -euo pipefail

STACK_NAME="${STACK_NAME:-lonoto-movies}"
REGION="${AWS_REGION:-us-east-2}"
PROJECT_NAME="${PROJECT_NAME:-lonoto}"
AWS_PROFILE="${AWS_PROFILE:-lonoto}"
ALERT_EMAIL="${ALERT_EMAIL:-}"

usage() {
  cat <<'EOF'
Deploy the movie lookup Lambda + Function URL.

Usage:
  ./scripts/deploy-movies.sh [--stack NAME] [--region REGION] [--email EMAIL]

Environment overrides:
  STACK_NAME, AWS_REGION, AWS_PROFILE, PROJECT_NAME, ALLOWED_ORIGINS,
  ALERT_EMAIL, OMDB_API_KEY, MOVIE_PATH_TOKEN
EOF
  exit 0
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --stack) STACK_NAME="$2"; shift 2 ;;
    --region) REGION="$2"; shift 2 ;;
    --project) PROJECT_NAME="$2"; shift 2 ;;
    --email) ALERT_EMAIL="$2"; shift 2 ;;
    -h|--help) usage ;;
    *) echo "Unknown option: $1" >&2; usage ;;
  esac
done

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TEMPLATE="$ROOT_DIR/infra/movies.yaml"
TEMP_TEMPLATE=""
export AWS_PROFILE

load_env_file() {
  local file="$1"
  [[ -f "$file" ]] || return 0
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%$'\r'}"
    [[ -z "$line" || "$line" == \#* ]] && continue
    [[ "$line" == export\ * ]] && line="${line#export }"
    local key="${line%%=*}"
    [[ "$key" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || continue
    local value="${line#*=}"
    if [[ "$value" == \"*\" ]]; then value="${value#\"}"; fi
    if [[ "$value" == *\" ]]; then value="${value%\"}"; fi
    if [[ "$value" == \'*\' ]]; then value="${value#\'}"; fi
    if [[ "$value" == *\' ]]; then value="${value%\'}"; fi
    if [[ -z "${!key:-}" ]]; then export "$key=$value"; fi
  done < "$file"
}

load_env_file "$ROOT_DIR/.env.local"
load_env_file "$ROOT_DIR/.env"

OMDB_API_KEY="${OMDB_API_KEY:-}"
MOVIE_PATH_TOKEN="${MOVIE_PATH_TOKEN:-}"
ALLOWED_ORIGINS="${ALLOWED_ORIGINS:-https://devvences.github.io,http://localhost:5173}"

cleanup() { [[ -n "$TEMP_TEMPLATE" ]] && rm -f "$TEMP_TEMPLATE"; }
trap cleanup EXIT

command -v aws >/dev/null 2>&1 || { echo "AWS CLI not found." >&2; exit 1; }
command -v node >/dev/null 2>&1 || { echo "node not found." >&2; exit 1; }

aws sts get-caller-identity >/dev/null 2>&1 || {
  echo "No valid AWS credentials for profile '$AWS_PROFILE'." >&2
  exit 1
}

if [[ -z "$MOVIE_PATH_TOKEN" ]]; then
  MOVIE_PATH_TOKEN="$(node -e "console.log(require('node:crypto').randomBytes(16).toString('hex'))")"
  printf '\n# Secret path segment for the movie Lambda Function URL.\nMOVIE_PATH_TOKEN=%s\n' \
    "$MOVIE_PATH_TOKEN" >> "$ROOT_DIR/.env.local"
  echo "==> Generated MOVIE_PATH_TOKEN and saved it to .env.local"
fi

if [[ -z "$OMDB_API_KEY" ]]; then
  echo "==> OMDB_API_KEY is not set. Movie lookup will return 503."
fi

echo "==> Rendering the Lambda handler into the template"
TEMP_TEMPLATE="$(mktemp)"
node "$ROOT_DIR/scripts/render-template.mjs" "$TEMPLATE" "$TEMP_TEMPLATE"

PARAMETERS=(
  "ProjectName=$PROJECT_NAME"
  "MoviePathToken=$MOVIE_PATH_TOKEN"
  "AllowedOrigins=$ALLOWED_ORIGINS"
)
[[ -n "$OMDB_API_KEY" ]] && PARAMETERS+=("OmdbApiKey=$OMDB_API_KEY")
[[ -n "$ALERT_EMAIL" ]] && PARAMETERS+=("AlertEmail=$ALERT_EMAIL")

echo "==> Deploying stack '$STACK_NAME' in $REGION"
aws cloudformation deploy \
  --region "$REGION" \
  --stack-name "$STACK_NAME" \
  --template-file "$TEMP_TEMPLATE" \
  --capabilities CAPABILITY_IAM \
  --no-fail-on-empty-changeset \
  --parameter-overrides "${PARAMETERS[@]}"

read_output() {
  aws cloudformation describe-stacks \
    --region "$REGION" \
    --stack-name "$STACK_NAME" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" \
    --output text
}

ENDPOINT="$(read_output MovieApiEndpoint)"
API_BASE="$(read_output MovieApiBase)"

echo
echo "Movie API:        $ENDPOINT"
echo
echo "Wire the GitHub Pages build:"
echo "  Set repository variable MOVIE_API_BASE = $API_BASE"
echo "  (Settings -> Secrets and variables -> Actions -> Variables)"
echo
echo "Test:"
echo "  curl '$ENDPOINT?query=Inception'"

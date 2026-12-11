#!/usr/bin/env bash
# Deploy blog-app dist/ to a site bucket with safe cache headers, then invalidate CloudFront.
#
# Usage:
#   scripts/deploy-frontend.sh coolconfessions
#   scripts/deploy-frontend.sh loganborn
#
# Expects:
#   - dist/ already built with the right environment.prod.ts
#   - .secrets/<site>-web.json  { "bucket", "distributionId", "prefix"? }
#   - AWS_PROFILE set for that account (dad-aws / default)
set -euo pipefail

SITE="${1:-}"
if [[ -z "$SITE" ]]; then
  echo "Usage: $0 <coolconfessions|loganborn>" >&2
  exit 1
fi

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DIST="$ROOT/dist"
SECRETS="$ROOT/.secrets/${SITE}-web.json"

if [[ ! -d "$DIST" ]]; then
  echo "Missing $DIST — build first (ng build --configuration production)" >&2
  exit 1
fi
if [[ ! -f "$SECRETS" ]]; then
  echo "Missing $SECRETS" >&2
  exit 1
fi

BUCKET=$(python3 -c "import json; print(json.load(open('$SECRETS'))['bucket'])")
DIST_ID=$(python3 -c "import json; print(json.load(open('$SECRETS'))['distributionId'])")
# Cool Confessions serves under /blog/ in the bucket; loganborn blog bucket is root.
PREFIX=$(python3 -c "import json; print(json.load(open('$SECRETS')).get('prefix',''))")
S3_URI="s3://${BUCKET}/${PREFIX}"
S3_URI="${S3_URI%/}/"

echo "Deploying $DIST → $S3_URI (distribution $DIST_ID)"

# Hashed assets: long-cache immutable
aws s3 sync "$DIST/" "$S3_URI" \
  --delete \
  --cache-control "public,max-age=31536000,immutable" \
  --exclude "*.html" \
  --exclude "*.json"

# HTML/JSON: do not store shells in browser or CloudFront
aws s3 sync "$DIST/" "$S3_URI" \
  --delete \
  --cache-control "no-cache, no-store, must-revalidate" \
  --exclude "*" \
  --include "*.html" \
  --include "*.json"

if [[ -n "$PREFIX" ]]; then
  PATHS=("/${PREFIX%/}" "/${PREFIX%/}/" "/${PREFIX%/}/*")
else
  PATHS=("/*")
fi

aws cloudfront create-invalidation \
  --distribution-id "$DIST_ID" \
  --paths "${PATHS[@]}" \
  --query 'Invalidation.Id' \
  --output text

echo "Done. HTML Cache-Control is max-age=0,must-revalidate,s-maxage=0"

#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# deploy_frontend.sh
# Builds the React app and deploys it to S3 + CloudFront.
#
# Prerequisites:
#   - AWS CLI v2 configured with credentials (aws configure)
#   - Node 18+
#   - An S3 bucket created for static hosting (FRONTEND_BUCKET below)
#   - A CloudFront distribution (CLOUDFRONT_DIST_ID below) — optional
#
# Usage:
#   chmod +x deploy/deploy_frontend.sh
#   ./deploy/deploy_frontend.sh
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

REGION="${AWS_DEFAULT_REGION:-ap-south-1}"
FRONTEND_BUCKET="${FRONTEND_BUCKET:-vidoraa-frontend}"
CLOUDFRONT_DIST_ID="${CLOUDFRONT_DIST_ID:-}"   # optional — set to trigger cache invalidation
VITE_COGNITO_CLIENT_ID="${VITE_COGNITO_CLIENT_ID:-}"

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
FRONTEND_DIR="$SCRIPT_DIR/../frontend"

echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo " Vidoraa Frontend Deploy"
echo " Bucket : s3://$FRONTEND_BUCKET"
echo " Region : $REGION"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

# 1. Install deps
echo "▶ Installing dependencies…"
(cd "$FRONTEND_DIR" && npm ci --silent)

# 2. Write .env for the build
echo "▶ Writing .env…"
cat > "$FRONTEND_DIR/.env" <<EOF
VITE_COGNITO_CLIENT_ID=$VITE_COGNITO_CLIENT_ID
EOF

# 3. Build
echo "▶ Building React app…"
(cd "$FRONTEND_DIR" && npm run build)

# 4. Create the S3 bucket if it doesn't exist
if ! aws s3api head-bucket --bucket "$FRONTEND_BUCKET" --region "$REGION" 2>/dev/null; then
  echo "▶ Creating S3 bucket $FRONTEND_BUCKET…"
  if [[ "$REGION" == "us-east-1" ]]; then
    aws s3api create-bucket --bucket "$FRONTEND_BUCKET" --region "$REGION"
  else
    aws s3api create-bucket \
      --bucket "$FRONTEND_BUCKET" \
      --region "$REGION" \
      --create-bucket-configuration LocationConstraint="$REGION"
  fi

  # Enable static website hosting
  aws s3 website "s3://$FRONTEND_BUCKET" \
    --index-document index.html \
    --error-document index.html

  # Public read bucket policy
  aws s3api put-bucket-policy --bucket "$FRONTEND_BUCKET" --policy "{
    \"Version\": \"2012-10-17\",
    \"Statement\": [{
      \"Sid\": \"PublicRead\",
      \"Effect\": \"Allow\",
      \"Principal\": \"*\",
      \"Action\": \"s3:GetObject\",
      \"Resource\": \"arn:aws:s3:::$FRONTEND_BUCKET/*\"
    }]
  }"

  # Disable block-public-access (needed for static website policy)
  aws s3api put-public-access-block \
    --bucket "$FRONTEND_BUCKET" \
    --public-access-block-configuration \
      "BlockPublicAcls=false,IgnorePublicAcls=false,BlockPublicPolicy=false,RestrictPublicBuckets=false"
fi

# 5. Sync build output to S3
echo "▶ Uploading build to s3://$FRONTEND_BUCKET…"
aws s3 sync "$FRONTEND_DIR/dist/" "s3://$FRONTEND_BUCKET/" \
  --region "$REGION" \
  --delete \
  --cache-control "max-age=31536000" \
  --exclude "*.html"

# HTML files — no cache so deploys take effect immediately
aws s3 sync "$FRONTEND_DIR/dist/" "s3://$FRONTEND_BUCKET/" \
  --region "$REGION" \
  --include "*.html" \
  --cache-control "no-cache, no-store, must-revalidate"

# 6. CloudFront invalidation (optional)
if [[ -n "$CLOUDFRONT_DIST_ID" ]]; then
  echo "▶ Invalidating CloudFront cache…"
  aws cloudfront create-invalidation \
    --distribution-id "$CLOUDFRONT_DIST_ID" \
    --paths "/*"
fi

echo ""
echo "✅  Deploy complete!"
echo ""
WEBSITE_URL="http://$FRONTEND_BUCKET.s3-website.$REGION.amazonaws.com"
echo "   Static website URL : $WEBSITE_URL"
[[ -n "$CLOUDFRONT_DIST_ID" ]] && echo "   CloudFront dist   : $CLOUDFRONT_DIST_ID"
echo ""

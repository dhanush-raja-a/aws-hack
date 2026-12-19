#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# deploy_chatbot_lambda.sh
# Packages and deploys the chatbot Lambda function.
#
# Prerequisites:
#   - AWS CLI v2 configured
#   - Python 3.12 (or set PYTHON_VERSION)
#   - The Lambda execution role ARN (LAMBDA_ROLE_ARN)
#
# Usage:
#   LAMBDA_ROLE_ARN=arn:aws:iam::520519513578:role/vidoraa-lambda-role \
#   ./deploy/deploy_chatbot_lambda.sh
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

REGION="${AWS_DEFAULT_REGION:-ap-south-1}"
FUNCTION_NAME="${LAMBDA_FUNCTION_NAME:-vidoraa-chatbot}"
PYTHON_VERSION="${PYTHON_VERSION:-3.12}"
LAMBDA_ROLE_ARN="${LAMBDA_ROLE_ARN:-}"
GEMINI_API_KEY="${GEMINI_API_KEY:-}"
S3_BUCKET="${S3_BUCKET_NAME:-vidoraa}"
CHAT_TABLE="${DYNAMODB_TABLE_NAME:-chat_table}"
JOBS_TABLE="${JOBS_TABLE_NAME:-vidoraa-jobs}"

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
LAMBDA_DIR="$SCRIPT_DIR/../lambda_chatbot"
BUILD_DIR="/tmp/vidoraa_chatbot_build"
ZIP_FILE="/tmp/vidoraa_chatbot.zip"

echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo " Vidoraa Chatbot Lambda Deploy"
echo " Function : $FUNCTION_NAME"
echo " Region   : $REGION"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

if [[ -z "$LAMBDA_ROLE_ARN" ]]; then
  echo "❌  LAMBDA_ROLE_ARN is required."
  echo "    Export it: export LAMBDA_ROLE_ARN=arn:aws:iam::ACCOUNT:role/ROLE_NAME"
  exit 1
fi

# 1. Build package
echo "▶ Building Lambda package…"
rm -rf "$BUILD_DIR" "$ZIP_FILE"
mkdir -p "$BUILD_DIR"

pip install \
  --target "$BUILD_DIR" \
  --platform manylinux2014_x86_64 \
  --implementation cp \
  --python-version "$PYTHON_VERSION" \
  --only-binary=:all: \
  --quiet \
  boto3

cp "$LAMBDA_DIR/lambda_function.py" "$BUILD_DIR/lambda_function.py"

# Strip cache dirs
find "$BUILD_DIR" -type d \( -name "__pycache__" -o -name "*.dist-info" -o -name "tests" \) \
  -exec rm -rf {} + 2>/dev/null || true

(cd "$BUILD_DIR" && zip -r9 -q "$ZIP_FILE" .)
echo "   Package size: $(du -sh "$ZIP_FILE" | cut -f1)"

# 2. Create or update the function
FUNCTION_EXISTS=$(aws lambda get-function --function-name "$FUNCTION_NAME" --region "$REGION" 2>&1 || true)

if echo "$FUNCTION_EXISTS" | grep -q "ResourceNotFoundException"; then
  echo "▶ Creating Lambda function $FUNCTION_NAME…"
  aws lambda create-function \
    --function-name  "$FUNCTION_NAME" \
    --runtime        "python${PYTHON_VERSION}" \
    --role           "$LAMBDA_ROLE_ARN" \
    --handler        "lambda_function.lambda_handler" \
    --zip-file       "fileb://$ZIP_FILE" \
    --timeout        30 \
    --memory-size    256 \
    --region         "$REGION" \
    --environment    "Variables={
      AWS_REGION=$REGION,
      S3_BUCKET_NAME=$S3_BUCKET,
      DYNAMODB_TABLE_NAME=$CHAT_TABLE,
      JOBS_TABLE_NAME=$JOBS_TABLE,
      LLM_PROVIDER=gemini,
      GEMINI_API_KEY=$GEMINI_API_KEY,
      GEMINI_MODEL_ID=gemini-2.0-flash-lite,
      REQUIRE_AUTH=false
    }" \
    --description "Vidoraa AI chatbot — Gemini + DynamoDB + S3"
else
  echo "▶ Updating Lambda function code…"
  aws lambda update-function-code \
    --function-name "$FUNCTION_NAME" \
    --zip-file "fileb://$ZIP_FILE" \
    --region "$REGION"

  echo "▶ Updating environment variables…"
  aws lambda update-function-configuration \
    --function-name "$FUNCTION_NAME" \
    --region "$REGION" \
    --environment "Variables={
      AWS_REGION=$REGION,
      S3_BUCKET_NAME=$S3_BUCKET,
      DYNAMODB_TABLE_NAME=$CHAT_TABLE,
      JOBS_TABLE_NAME=$JOBS_TABLE,
      LLM_PROVIDER=gemini,
      GEMINI_API_KEY=$GEMINI_API_KEY,
      GEMINI_MODEL_ID=gemini-2.0-flash-lite,
      REQUIRE_AUTH=false
    }"
fi

echo ""
echo "✅  Lambda deploy complete!"
echo "   Function ARN: $(aws lambda get-function-configuration --function-name $FUNCTION_NAME --region $REGION --query FunctionArn --output text)"
echo ""
echo "   Next: wire this function to API Gateway route POST /chat"
echo "         (Add a Lambda integration in the chatbot-API or create a new HTTP API)"
echo ""

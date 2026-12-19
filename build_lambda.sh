#!/usr/bin/env bash
set -euo pipefail

PYTHON_VERSION="${PYTHON_VERSION:-3.12}"
PLATFORM="${PLATFORM:-manylinux2014_x86_64}"
BUILD_DIR="lambda_build"
ZIP_FILE="lambda_package.zip"

rm -rf "$BUILD_DIR" "$ZIP_FILE"
mkdir -p "$BUILD_DIR"

.venv/bin/pip install \
  -r requirements-lambda.txt \
  --target "$BUILD_DIR" \
  --platform "$PLATFORM" \
  --implementation cp \
  --python-version "$PYTHON_VERSION" \
  --only-binary=:all: \
  --no-compile \
  --upgrade

# Copy application code (never bundle .env or local credentials!)
cp app.py "$BUILD_DIR/app.py"

# Remove bulky metadata/caches that are not needed at runtime
find "$BUILD_DIR" -type d \( -name "__pycache__" -o -name "tests" -o -name "test" \) -exec rm -rf {} + 2>/dev/null || true

(cd "$BUILD_DIR" && zip -r9 -q "../$ZIP_FILE" .)

echo "Built $ZIP_FILE"
du -sh "$BUILD_DIR" "$ZIP_FILE"

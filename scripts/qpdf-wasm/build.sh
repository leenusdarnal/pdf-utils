#!/usr/bin/env bash
set -euo pipefail

QPDF_VERSION="12.4.4"
QPDF_COMMIT="007cd91a12f33407b403da68f8610afaf9eefca5"
EMSDK_VERSION="4.0.15"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
WORK_DIR="${RUNNER_TEMP:-/tmp}/pdf-utils-qpdf-wasm"
SOURCE_DIR="$WORK_DIR/qpdf"
BUILD_DIR="$WORK_DIR/build"
OUTPUT_DIR="$ROOT/artifacts/qpdf-wasm-$QPDF_VERSION"

command -v emcc >/dev/null || { echo "emcc not found"; exit 1; }
command -v emcmake >/dev/null || { echo "emcmake not found"; exit 1; }
command -v embuilder >/dev/null || { echo "embuilder not found"; exit 1; }

EMCC_VERSION="$(emcc --version | head -n 1)"
grep -F "$EMSDK_VERSION" <<< "$EMCC_VERSION" >/dev/null || {
  echo "Expected Emscripten $EMSDK_VERSION, found: $EMCC_VERSION"
  exit 1
}

mkdir -p "$WORK_DIR" "$OUTPUT_DIR"
VERIFY_JSON="$WORK_DIR/qpdf-commit-verification.json"
curl --fail --location --silent --show-error --retry 3 \
  "https://api.github.com/repos/qpdf/qpdf/commits/$QPDF_COMMIT" \
  -o "$VERIFY_JSON"
python3 - "$VERIFY_JSON" "$QPDF_COMMIT" <<'PY'
import json
import sys

with open(sys.argv[1], encoding="utf-8") as handle:
    payload = json.load(handle)
if payload.get("sha") != sys.argv[2]:
    raise SystemExit("qpdf source commit SHA did not match the pinned commit")
verification = payload.get("commit", {}).get("verification", {})
if verification.get("verified") is not True:
    raise SystemExit("Pinned qpdf source commit is not GitHub-verified")
print("Verified signed qpdf source commit:", payload["sha"])
PY

SOURCE_ARCHIVE="$WORK_DIR/qpdf-$QPDF_VERSION-$QPDF_COMMIT.tar.gz"
curl --fail --location --silent --show-error --retry 3 \
  "https://github.com/qpdf/qpdf/archive/$QPDF_COMMIT.tar.gz" \
  -o "$SOURCE_ARCHIVE"
SOURCE_SHA256="$(sha256sum "$SOURCE_ARCHIVE" | awk '{print $1}')"
mkdir -p "$SOURCE_DIR"
tar -xzf "$SOURCE_ARCHIVE" --strip-components=1 -C "$SOURCE_DIR"
test -f "$SOURCE_DIR/CMakeLists.txt"

# qpdf's C++ error handling requires wasm exception support at compile and link.
# Keep the flags aligned with the upstream pdfstudio build, changing only the
# pinned qpdf source version and Emscripten toolchain.
embuilder build zlib libjpeg
SYSROOT="$(em-config CACHE)/sysroot"
LIBDIR="$SYSROOT/lib/wasm32-emscripten"
test -f "$LIBDIR/libz.a"
test -f "$LIBDIR/libjpeg.a"

COMMON_FLAGS="-fwasm-exceptions -O3"
LINK_FLAGS="-fwasm-exceptions -O3"
LINK_FLAGS+=" -sMODULARIZE=1"
LINK_FLAGS+=" -sEXPORT_ES6=1"
LINK_FLAGS+=" -sEXPORT_NAME=createQpdfModule"
LINK_FLAGS+=" -sENVIRONMENT=web,worker,node"
LINK_FLAGS+=" -sALLOW_MEMORY_GROWTH=1"
LINK_FLAGS+=" -sSTACK_SIZE=2097152"
LINK_FLAGS+=" -sINVOKE_RUN=0"
LINK_FLAGS+=" -sEXIT_RUNTIME=0"
LINK_FLAGS+=" -sEXPORTED_RUNTIME_METHODS=FS,callMain"

export SOURCE_DATE_EPOCH="1797805551"
emcmake cmake -S "$SOURCE_DIR" -B "$BUILD_DIR" \
  -DCMAKE_BUILD_TYPE=Release \
  -DBUILD_SHARED_LIBS=OFF \
  -DBUILD_STATIC_LIBS=ON \
  -DBUILD_DOC=OFF \
  -DINSTALL_EXAMPLES=OFF \
  -DUSE_IMPLICIT_CRYPTO=OFF \
  -DREQUIRE_CRYPTO_NATIVE=ON \
  -DPKG_CONFIG_EXECUTABLE=/usr/bin/false \
  -DZLIB_H_PATH="$SYSROOT/include" \
  -DZLIB_LIB_PATH="$LIBDIR/libz.a" \
  -DLIBJPEG_H_PATH="$SYSROOT/include" \
  -DLIBJPEG_LIB_PATH="$LIBDIR/libjpeg.a" \
  -DCMAKE_C_FLAGS="$COMMON_FLAGS" \
  -DCMAKE_CXX_FLAGS="$COMMON_FLAGS" \
  -DCMAKE_EXE_LINKER_FLAGS="$LINK_FLAGS"

cmake --build "$BUILD_DIR" --target qpdf --parallel "$(nproc)"
cp "$BUILD_DIR/qpdf/qpdf.js" "$BUILD_DIR/qpdf/qpdf.wasm" "$OUTPUT_DIR/"

node "$ROOT/scripts/qpdf-wasm/verify.mjs" \
  "$OUTPUT_DIR/qpdf.js" "$OUTPUT_DIR/qpdf.wasm"

cat > "$OUTPUT_DIR/BUILDINFO.txt" <<EOF
qpdf_version=$QPDF_VERSION
qpdf_commit=$QPDF_COMMIT
qpdf_commit_signature=github_verified
qpdf_source_archive_sha256=$SOURCE_SHA256
emscripten_version=$EMSDK_VERSION
emscripten_compiler=$EMCC_VERSION
source_date_epoch=$SOURCE_DATE_EPOCH
build_flags=wasm-exceptions,O3,modularize,ES6,web-worker-node,allow-memory-growth,2MiB-stack,FS-callMain
EOF
(
  cd "$OUTPUT_DIR"
  sha256sum qpdf.js qpdf.wasm > SHA256SUMS
)
cat "$OUTPUT_DIR/BUILDINFO.txt"
cat "$OUTPUT_DIR/SHA256SUMS"

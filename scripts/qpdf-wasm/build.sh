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
GITHUB_API_AUTH=()
if [ -n "${GITHUB_TOKEN:-}" ]; then
  GITHUB_API_AUTH=(-H "Authorization: Bearer $GITHUB_TOKEN" -H "Accept: application/vnd.github+json")
fi
curl --fail --location --silent --show-error --retry 3 \
  "${GITHUB_API_AUTH[@]}" \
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

# Preserve the exact notices for the compiled qpdf, Emscripten JS glue and
# the Emscripten zlib/libjpeg ports shipped in this binary.
EMSCRIPTEN_ROOT="$(dirname "$(command -v emcc)")"
LICENSE_SOURCE_DIR="$WORK_DIR/license-sources"
mkdir -p "$LICENSE_SOURCE_DIR/zlib" "$LICENSE_SOURCE_DIR/jpeg"

ZLIB_SHA512="8c9642495bafd6fad4ab9fb67f09b268c69ff9af0f4f20cf15dfc18852ff1f312bd8ca41de761b3f8d8e90e77d79f2ccacd3d4c5b19e475ecf09d021fdfe9088"
JPEG_SHA512="7f733d79cf176c690dcf127352f9aa7ec48000455944f286faae606cdeada6f6865b4a3f9f01bda8947b5b1089bb3e52d2b56879b6e871279ec5cbd1829304dc"
ZLIB_ARCHIVE="$LICENSE_SOURCE_DIR/zlib-1.3.1.tar.gz"
JPEG_ARCHIVE="$LICENSE_SOURCE_DIR/jpegsrc.v9f.tar.gz"
curl --fail --location --silent --show-error --retry 3 \
  "https://github.com/madler/zlib/archive/refs/tags/v1.3.1.tar.gz" \
  -o "$ZLIB_ARCHIVE"
printf '%s  %s\n' "$ZLIB_SHA512" "$ZLIB_ARCHIVE" | sha512sum --check
curl --fail --location --silent --show-error --retry 3 \
  "https://storage.googleapis.com/webassembly/emscripten-ports/jpegsrc.v9f.tar.gz" \
  -o "$JPEG_ARCHIVE"
printf '%s  %s\n' "$JPEG_SHA512" "$JPEG_ARCHIVE" | sha512sum --check
tar -xzf "$ZLIB_ARCHIVE" --strip-components=1 -C "$LICENSE_SOURCE_DIR/zlib"
tar -xzf "$JPEG_ARCHIVE" --strip-components=1 -C "$LICENSE_SOURCE_DIR/jpeg"

require_file() {
  if [ ! -f "$1" ]; then
    echo "Missing required qpdf WASM licence/build file: $1" >&2
    exit 1
  fi
}
require_file "$SOURCE_DIR/LICENSE.txt"
require_file "$SOURCE_DIR/NOTICE.md"
require_file "$EMSCRIPTEN_ROOT/LICENSE"
require_file "$LICENSE_SOURCE_DIR/zlib/LICENSE"
require_file "$LICENSE_SOURCE_DIR/jpeg/README"
mkdir -p "$OUTPUT_DIR/licenses"
cp "$SOURCE_DIR/LICENSE.txt" "$OUTPUT_DIR/licenses/QPDF-LICENSE.txt"
cp "$SOURCE_DIR/NOTICE.md" "$OUTPUT_DIR/licenses/QPDF-NOTICE.md"
cp "$EMSCRIPTEN_ROOT/LICENSE" "$OUTPUT_DIR/licenses/EMSCRIPTEN-LICENSE.txt"
cp "$LICENSE_SOURCE_DIR/zlib/LICENSE" "$OUTPUT_DIR/licenses/ZLIB-LICENSE.txt"
cp "$LICENSE_SOURCE_DIR/jpeg/README" "$OUTPUT_DIR/licenses/IJG-README.txt"
cat > "$OUTPUT_DIR/THIRD_PARTY_NOTICES.md" <<'EOF'
# qpdf WebAssembly build notices

This artifact contains qpdf 12.4.4 and generated Emscripten JavaScript/WASM.
The source, toolchain and artifact hashes are recorded in BUILDINFO.txt and
SHA256SUMS.

- qpdf is licensed under Apache-2.0. See licenses/QPDF-LICENSE.txt and
  licenses/QPDF-NOTICE.md.
- Emscripten-generated glue is covered by the MIT and University of
  Illinois/NCSA licenses. See licenses/EMSCRIPTEN-LICENSE.txt.
- The zlib 1.3.1 port is covered by the zlib license. See
  licenses/ZLIB-LICENSE.txt.
- The libjpeg 9f port is covered by the Independent JPEG Group license.
  See licenses/IJG-README.txt.

This software is based in part on the work of the Independent JPEG Group.
EOF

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
zlib_port=1.3.1
zlib_source_sha512=$ZLIB_SHA512
libjpeg_port=9f
libjpeg_source_sha512=$JPEG_SHA512
build_flags=wasm-exceptions,O3,modularize,ES6,web-worker-node,allow-memory-growth,2MiB-stack,FS-callMain
EOF
(
  cd "$OUTPUT_DIR"
  sha256sum qpdf.js qpdf.wasm > SHA256SUMS
)
cat "$OUTPUT_DIR/BUILDINFO.txt"
cat "$OUTPUT_DIR/SHA256SUMS"

#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
: "${SDK_DIR:?directory containing android.jar, ecj.jar and android-15 build tools}"
: "${OUT:?output folder outside the repository}"
umask 077
mkdir -p "$OUT"
target="$(mktemp -d "$SDK_DIR"/build.XXXXXXXX)"
tools="${TOOLS:-$SDK_DIR/android-15}"
platform="${PLATFORM_JAR:-$SDK_DIR/android-35/android.jar}"
export LD_LIBRARY_PATH="$tools/lib64:${LD_LIBRARY_PATH:-}"
mkdir "$target/classes" "$target/dex"
java -jar "$SDK_DIR/ecj.jar" -proc:none -1.8 -encoding UTF-8 -bootclasspath "$platform:$tools/core-lambda-stubs.jar" -d "$target/classes" src/*.java
(cd "$target/classes" && zip -qr "$target/classes.jar" .)
java -cp "$tools/lib/d8.jar" com.android.tools.r8.D8 --lib "$platform" --min-api 26 --output "$target/dex" "$target/classes.jar"
"$tools/aapt" package -f -M AndroidManifest.xml -A assets -S res -I "$platform" -F "$target/raw.apk"
(cd "$target/dex" && zip -q "$target/raw.apk" classes.dex)
"$tools/zipalign" -f -p 4 "$target/raw.apk" "$target/aligned.apk"
if [[ ! -f "$OUT/auto.p12" && ! -e "$OUT/signing-password.txt" ]]; then
  openssl rand -hex 24 > "$OUT/signing-password.txt"
  keytool -genkeypair -keystore "$OUT/auto.p12" -storetype PKCS12 -storepass:file "$OUT/signing-password.txt" -keyalg RSA -keysize 3072 -alias team -validity 10000 -dname 'CN=BT5AB Auto 2027, O=BT5AB'
fi
java -jar "$tools/lib/apksigner.jar" sign --ks "$OUT/auto.p12" --ks-pass "file:$OUT/signing-password.txt" --out "$OUT/BT5AB-Auto-2027.apk" "$target/aligned.apk"
java -jar "$tools/lib/apksigner.jar" verify --verbose --print-certs "$OUT/BT5AB-Auto-2027.apk"
"$tools/aapt" dump badging "$OUT/BT5AB-Auto-2027.apk" | sed -n "1,12p"
(cd "$OUT" && sha256sum BT5AB-Auto-2027.apk > BT5AB-Auto-2027.apk.sha256)

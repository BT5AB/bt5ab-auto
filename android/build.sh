#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
: "${SDK_DIR:?directory containing android.jar, ecj.jar and android-15 build tools}"
: "${OUT:?output folder outside the repository}"
umask 077
mkdir -p "$OUT"
target="$(mktemp -d "$SDK_DIR"/build.XXXXXXXX)"
tools="$SDK_DIR/android-15"
export LD_LIBRARY_PATH="$tools/lib64:${LD_LIBRARY_PATH:-}"
mkdir "$target/classes" "$target/dex"
java -jar "$SDK_DIR/ecj.jar" -proc:none -1.8 -encoding UTF-8 -bootclasspath "$SDK_DIR/android.jar:$tools/core-lambda-stubs.jar" -d "$target/classes" src/Main.java
(cd "$target/classes" && zip -qr "$target/classes.jar" .)
java -cp "$tools/lib/d8.jar" com.android.tools.r8.D8 --lib "$SDK_DIR/android.jar" --min-api 26 --output "$target/dex" "$target/classes.jar"
"$tools/aapt" package -f -M AndroidManifest.xml -A assets -S res -I "$SDK_DIR/android.jar" -F "$target/raw.apk"
(cd "$target/dex" && zip -q "$target/raw.apk" classes.dex)
"$tools/zipalign" -f -p 4 "$target/raw.apk" "$target/aligned.apk"
if [[ ! -f "$OUT/team.p12" && ! -e "$OUT/signing-password.txt" ]]; then
  openssl rand -hex 24 > "$OUT/signing-password.txt"
  keytool -genkeypair -keystore "$OUT/team.p12" -storetype PKCS12 -storepass:file "$OUT/signing-password.txt" -keyalg RSA -keysize 3072 -alias team -validity 10000 -dname 'CN=BT5AB Team, O=BT5AB'
fi
java -jar "$tools/lib/apksigner.jar" sign --ks "$OUT/team.p12" --ks-pass "file:$OUT/signing-password.txt" --out "$OUT/BT5AB-Team.apk" "$target/aligned.apk"
java -jar "$tools/lib/apksigner.jar" verify --verbose --print-certs "$OUT/BT5AB-Team.apk"
"$tools/aapt" dump badging "$OUT/BT5AB-Team.apk" | head -12
(cd "$OUT" && sha256sum BT5AB-Team.apk > BT5AB-Team.apk.sha256)

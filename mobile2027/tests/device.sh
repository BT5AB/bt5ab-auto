#!/bin/bash
# Isolated launch smoke test. No credentials, registration or orders.
set -euo pipefail
export PATH="$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
image='system-images;android-35;google_apis;x86_64'
sdkmanager "$image" 'emulator' 'platform-tools' >/dev/null
export ANDROID_AVD_HOME="$HOME/.android/avd"
mkdir -p "$ANDROID_AVD_HOME"
avdmanager create avd --name auto2027 --package "$image" --device pixel_5 --force </dev/null
ini=$(find "$HOME" "$RUNNER_TEMP" -name auto2027.ini -print -quit 2>/dev/null || true)
if [[ -n "$ini" ]]; then export ANDROID_AVD_HOME="$(dirname "$ini")"; fi
emulator -list-avds
emulator -avd auto2027 -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect -accel on >"$RUNNER_TEMP/emulator.log" 2>&1 &
pid=$!
trap 'adb emu kill || true' EXIT
for i in {1..120}; do
    if ! kill -0 "$pid"; then tail -35 "$RUNNER_TEMP/emulator.log";exit 1;fi
    if [[ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" == 1 ]];then break;fi
    sleep 2
done
adb shell input keyevent 82
adb install mobile2027/build/apk/BT5AB-Auto-2027.apk
adb shell am start -W -n com.bt5ab.auto2027/.Main
sleep 5
adb shell pidof com.bt5ab.auto2027 || { adb logcat -d -b crash;exit 1; }
adb shell uiautomator dump /sdcard/view.xml
adb exec-out cat /sdcard/view.xml > "$RUNNER_TEMP/view.xml"
python3 - "$RUNNER_TEMP/view.xml" <<'PY'
import sys,xml.etree.ElementTree as xml
nodes=list(xml.parse(sys.argv[1]).iter('node'))
for label in ['رقم العضو','دخول','طلب عضوية جديدة','لوحة الإدارة']:
    assert any(n.get('text')==label for n in nodes),label
print('Android 15 launch and Arabic member controls verified')
PY

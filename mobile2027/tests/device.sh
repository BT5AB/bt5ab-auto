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
adb shell wm dismiss-keyguard
adb shell input keyevent 82
adb shell settings put secure show_ime_with_hard_keyboard 0
adb shell settings put global heads_up_notifications_enabled 0
adb shell settings put secure immersive_mode_confirmations confirmed
adb shell settings put secure user_setup_complete 1
adb shell settings put global device_provisioned 1
adb shell wm size 720x1536
adb shell wm density 250
sleep 8
python3 -c "import PIL" || python3 -m pip install Pillow
adb install mobile2027/build/apk/BT5AB-Auto-2027.apk
adb shell settings put global animator_duration_scale 1
if adb shell dumpsys window | grep "mCurrentFocus=.*Application Not Responding: com.google.android.apps.nexuslauncher" >/dev/null; then
    adb shell am force-stop com.google.android.apps.nexuslauncher
fi
adb shell input keyevent KEYCODE_WAKEUP
adb shell wm dismiss-keyguard
adb shell am start -W -n com.bt5ab.auto2027/.Main
sleep 6
adb shell dumpsys window | grep -E "mCurrentFocus|mFocusedApp" || true
adb logcat -d -b crash | tail -35
adb shell input keyevent BACK
adb shell wm dismiss-keyguard
adb shell am force-stop com.bt5ab.auto2027
adb shell cmd statusbar collapse
sleep 1
adb shell settings put global animator_duration_scale 1.0
adb shell am start -n com.bt5ab.auto2027/.Main
# Capture multiple frames because emulator launch and rendering latency vary.
sleep 0.8
for frame in {1..10}; do
    adb exec-out screencap -p > "$RUNNER_TEMP/intro-$frame.png"
    sleep 0.32
done
adb shell dumpsys window | grep -E "mCurrentFocus|mFocusedApp" || true
adb logcat -d -b crash | tail -35
intro_result=0
python3 - "$RUNNER_TEMP"/intro-*.png <<'INTRO' || intro_result=$?
from PIL import Image
import sys
for path in sys.argv[1:]:
    im=Image.open(path).convert('RGBA')
    w,h=im.size
    rgba=im.tobytes()
    print(im.getpixel((w//2,int(.40*h))))
    def mint(y0,y1):
        area=rgba[int(w*h*y0)*4:int(w*h*y1)*4]
        return sum(r<100 and g>160 and b>120 for r,g,b in zip(area[::4],area[1::4],area[2::4]))
    emblem,chart=mint(.29,.5),mint(.62,.84)
    print(path,w,h,emblem,chart)
    if emblem>w*h*.005 and chart>100:
        break
else:
    raise AssertionError("opening emblem and chart missing from captured frames")
print("Verified opening emblem and illuminated chart on Android 15")
INTRO
sleep 4
adb shell pidof com.bt5ab.auto2027 || { adb logcat -d -b crash;exit 1; }
for attempt in 1 2 3 4; do
    adb shell dumpsys window | grep -E 'mCurrentFocus|mFocusedApp' || true
    adb shell uiautomator dump /sdcard/view.xml || continue
    adb exec-out cat /sdcard/view.xml > "$RUNNER_TEMP/view.xml"
    if python3 - "$RUNNER_TEMP/view.xml" <<'PYTEST'
import sys,xml.etree.ElementTree as xml
nodes=list(xml.parse(sys.argv[1]).iter('node'))
print([(n.get('class'), n.get('text')) for n in nodes][:45])
for label in ['رقم العضو','دخول','طلب عضوية جديدة','لوحة الإدارة']:
    assert any(n.get('package')=='com.bt5ab.auto2027' and label in n.get('text','') for n in nodes),label
print('Android 15 launch and Arabic member controls verified')
PYTEST
    then
        adb exec-out screencap > "$RUNNER_TEMP/screen.raw"
        python3 - "$RUNNER_TEMP/screen.raw" <<'SCREEN'
import struct, sys
data=open(sys.argv[1],"rb").read()
w,h,fmt=struct.unpack_from("<III",data)
assert w>0 and h>0 and len(data)>=w*h*4
pixels=data[-w*h*4:]
region=pixels[w*h:3*w*h]
assert sum(c>120 for c in region[::4])>500, "screenshot is blank"
print("Non-blank Android screenshot verified",w,h)
SCREEN
        exit "$intro_result"
    fi
    adb shell input keyevent BACK
    adb shell wm dismiss-keyguard
    adb shell am start -W -n com.bt5ab.auto2027/.Main
    sleep 6
done
exit 1

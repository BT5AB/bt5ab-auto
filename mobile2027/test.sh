#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
dir=$(mktemp -d)
java -jar "$SDK_DIR/ecj.jar" -proc:none -17 -d "$dir" src/Engine.java src/Five.java tests/FiveTest.java tests/EngineTest.java
java -cp "$dir" com.bt5ab.auto2027.FiveTest
java -cp "$dir" com.bt5ab.auto2027.EngineTest "$@"

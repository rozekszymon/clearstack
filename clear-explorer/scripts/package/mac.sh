#!/usr/bin/env bash
# Builds ClearExplorer.app for Apple Silicon (osx-arm64) or Intel (osx-x64). Run on a Mac: the app must be
# signed there; without a Developer ID it gets an ad-hoc signature, enough to run on the machine that built it.
set -euo pipefail
RUNTIME="${1:-osx-arm64}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
PROJECT="$ROOT/src/ClearExplorer.Desktop"
OUT="$ROOT/artifacts"
VERSION="$(sed -n 's:.*<Version>\(.*\)</Version>.*:\1:p' "$PROJECT/ClearExplorer.Desktop.csproj" | head -1)"
APP="$OUT/$RUNTIME/ClearExplorer.app"

rm -rf "$OUT/$RUNTIME"
dotnet publish "$PROJECT" -c Release -r "$RUNTIME" --self-contained -p:UseAppHost=true -p:DebugType=none -o "$OUT/$RUNTIME/publish"

mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp -R "$OUT/$RUNTIME/publish/." "$APP/Contents/MacOS/"
cp "$PROJECT/assets/clear-explorer.icns" "$APP/Contents/Resources/ClearExplorer.icns"
cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>ClearExplorer</string>
  <key>CFBundleDisplayName</key><string>ClearExplorer</string>
  <key>CFBundleIdentifier</key><string>com.szymonrozek.clearexplorer</string>
  <key>CFBundleVersion</key><string>$VERSION</string>
  <key>CFBundleShortVersionString</key><string>$VERSION</string>
  <key>CFBundleExecutable</key><string>ClearExplorer.Desktop</string>
  <key>CFBundleIconFile</key><string>ClearExplorer</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>LSMinimumSystemVersion</key><string>12.0</string>
  <key>NSHighResolutionCapable</key><true/>
</dict></plist>
PLIST
chmod +x "$APP/Contents/MacOS/ClearExplorer.Desktop"

# Ad-hoc signature (or a Developer ID: CODESIGN_IDENTITY="Developer ID Application: ...").
codesign --force --deep --sign "${CODESIGN_IDENTITY:--}" "$APP"
ditto -c -k --keepParent "$APP" "$OUT/ClearExplorer-$VERSION-$RUNTIME.zip"
echo "Built $OUT/ClearExplorer-$VERSION-$RUNTIME.zip"

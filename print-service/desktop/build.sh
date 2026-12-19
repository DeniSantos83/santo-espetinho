#!/bin/sh
set -eu
cd "$(dirname "$0")"
. ../../.env
out=../../public/downloads
tmp=$(mktemp -d)
trap 'rm -f "$tmp/Build.cs" "$tmp/Central-Espetaria-2.exe" "$tmp/logo.png" "$tmp/logo.ico"; rmdir "$tmp"' EXIT
printf 'static class Build {public const string Url="%s",PublicKey="%s";}\n' "${VITE_SUPABASE_URL%/}" "$VITE_SUPABASE_ANON_KEY" > "$tmp/Build.cs"
convert ../../src/assets/espetariabar.png -resize 300x220 "$tmp/logo.png"
convert "$tmp/logo.png" -gravity center -background '#131a24' -extent 310x310 -flatten -define icon:auto-resize=128,64,48,32,16 "$tmp/logo.ico"
mcs -target:winexe -platform:x64 -optimize+ -r:System.Management -r:System.Web.Extensions -r:System.Windows.Forms -r:System.Drawing -r:System.Security \
 -resource:"$tmp/logo.png",logo.png -win32icon:"$tmp/logo.ico" -out:"$tmp/Central-Espetaria-2.exe" "$tmp/Build.cs" Central.cs Api.cs Printer.cs
zip -j "$out/Central-2-Windows.zip" "$tmp/Central-Espetaria-2.exe" LEIA-ME.txt

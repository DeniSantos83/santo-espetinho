#!/bin/sh
set -eu
cd "$(dirname "$0")"
tmp=$(mktemp -d)
trap 'rm -f "$tmp/Test.exe" "$tmp/Build.cs"' EXIT
echo 'static class Build {public const string Url="",PublicKey="";}' > "$tmp/Build.cs"
export HOME="$tmp"
mcs -main:TestDesktop -r:System.Management -r:System.Web.Extensions -r:System.Windows.Forms -r:System.Drawing -r:System.Security \
 -out:"$tmp/Test.exe" "$tmp/Build.cs" Test.cs Printer.cs Api.cs Central.cs
mono "$tmp/Test.exe"

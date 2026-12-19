#!/bin/sh
set -eu
cd "$(dirname "$0")"
. ../../.env
GOOS=windows GOARCH=amd64 go build -trimpath -ldflags "-s -w -X main.endpoint=${VITE_SUPABASE_URL%/} -X main.anon=$VITE_SUPABASE_ANON_KEY" -o Central-Espetaria.exe .

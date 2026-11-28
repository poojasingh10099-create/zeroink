#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"

LAN_IP="$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || ifconfig | awk '/inet / && $2 != "127.0.0.1" {print $2; exit}')"
LAN_IP="${LAN_IP:-127.0.0.1}"

clear
echo "=========================================="
echo "   ZeroInk iPhone & Mobile Server"
echo "=========================================="
echo ""
echo "1. Connect your iPhone & Mac to the SAME Wi-Fi (or iPhone Hotspot)."
echo "2. Open Safari on iPhone and type this link:"
echo ""
echo "   http://${LAN_IP}:8788"
echo ""
echo "3. In iPhone Safari, tap Share (⬆️) -> 'Add to Home Screen'."
echo "   Keep this window open while using ZeroInk on iPhone."
echo "=========================================="
echo ""

PORT=8788 exec python3 server.py

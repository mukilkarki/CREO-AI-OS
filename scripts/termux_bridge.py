#!/usr/bin/env python3
"""
CREO AI OS - Localhost Termux Android Bridge
--------------------------------------------
Binds strictly to 127.0.0.1:8787 (never 0.0.0.0).
Requires CREO_BRIDGE_TOKEN Bearer auth on every command request.
Uses strict allowlisted commands with subprocess.run(..., shell=False).

Setup in Termux:
  pkg update && pkg install python termux-api
  (Also install the "Termux:API" Android companion app from F-Droid)
  export CREO_BRIDGE_TOKEN="pick-a-long-random-secret"
  export CREO_ALLOWED_ORIGIN="https://your-creo-app-url"   # optional
  python termux_bridge.py
"""

import hmac
import json
import os
import re
import subprocess
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import urlparse

HOST = "127.0.0.1"
PORT = int(os.environ.get("CREO_BRIDGE_PORT", "8787"))
TOKEN = os.environ.get("CREO_BRIDGE_TOKEN", "").strip()
ALLOWED_ORIGIN = os.environ.get("CREO_ALLOWED_ORIGIN", "").strip().rstrip("/")

PACKAGE_RE = re.compile(r"^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z0-9_]+)+$")
PHONE_RE = re.compile(r"^\+?[0-9*#]{3,20}$")

# Safe Android settings panels for non-rooted devices
SETTINGS_ACTIONS = {
    "wifi": "android.settings.WIFI_SETTINGS",
    "mobile_data": "android.settings.DATA_USAGE_SETTINGS",
    "network": "android.settings.WIRELESS_SETTINGS",
    "bluetooth": "android.settings.BLUETOOTH_SETTINGS",
    "airplane": "android.settings.AIRPLANE_MODE_SETTINGS",
    "hotspot": "android.settings.TETHER_SETTINGS",
    "display": "android.settings.DISPLAY_SETTINGS",
    "sound": "android.settings.SOUND_SETTINGS",
    "apps": "android.settings.APPLICATION_SETTINGS",
}


def run_cmd(args, timeout=8):
    try:
        proc = subprocess.run(
            args,
            shell=False,
            capture_output=True,
            text=True,
            timeout=timeout,
            check=False,
        )
        return proc.returncode, (proc.stdout or "").strip(), (proc.stderr or "").strip()
    except FileNotFoundError:
        return 127, "", f"Command not found: {args[0]}"
    except subprocess.TimeoutExpired:
        return 124, "", f"Command timed out: {args[0]}"


def is_origin_allowed(origin: str) -> bool:
    if not origin:
        return True
    origin = origin.rstrip("/")
    if ALLOWED_ORIGIN and origin == ALLOWED_ORIGIN:
        return True
    parsed = urlparse(origin)
    return parsed.scheme in ("http", "https") and parsed.hostname in ("localhost", "127.0.0.1")


def open_settings_panel(panel_key: str):
    action = SETTINGS_ACTIONS.get(panel_key)
    if not action:
        return False, f"Unknown settings panel: {panel_key}"
    code, _, err = run_cmd(["am", "start", "-a", action])
    if code == 0:
        return True, f"Opened Android {panel_key.replace('_', ' ')} settings panel."
    return False, err or "Failed to open Android settings."


def toggle_radio(radio: str, state: str):
    """
    On standard unrooted Android, silent toggling of Wi-Fi or Mobile Data is
    restricted by Android OS. This tries `svc` first (works on root / Shizuku)
    and otherwise cleanly opens the native Android Settings panel.
    """
    if state == "panel":
        ok, msg = open_settings_panel(radio)
        return {"ok": ok, "message": msg, "method": "settings_panel"}

    svc_name = "wifi" if radio == "wifi" else "data"
    svc_arg = "enable" if state == "on" else "disable"
    code, _, _ = run_cmd(["svc", svc_name, svc_arg])
    if code == 0:
        return {
            "ok": True,
            "message": f"{radio.replace('_', ' ').title()} turned {state}.",
            "method": "svc",
        }

    ok, msg = open_settings_panel(radio)
    return {
        "ok": ok,
        "message": (
            f"Android blocks silent {radio.replace('_', ' ')} toggle without root/Shizuku. {msg}"
        ),
        "method": "settings_panel_fallback",
    }


def get_status():
    battery = None
    code, out, _ = run_cmd(["termux-battery-status"])
    if code == 0 and out:
        try:
            battery = json.loads(out)
        except json.JSONDecodeError:
            battery = None

    wifi = None
    wcode, wout, _ = run_cmd(["termux-wifi-connectioninfo"])
    if wcode == 0 and wout:
        try:
            wifi = json.loads(wout)
        except json.JSONDecodeError:
            wifi = None

    return {
        "ok": True,
        "service": "creo-termux-bridge",
        "battery": battery,
        "wifi": {
            "ssid": wifi.get("ssid") if isinstance(wifi, dict) else None,
            "ip": wifi.get("ip") if isinstance(wifi, dict) else None,
            "supplicant_state": wifi.get("supplicant_state") if isinstance(wifi, dict) else None,
        }
        if isinstance(wifi, dict)
        else None,
    }


def handle_action(action: str, payload: dict):
    if action == "status":
        return get_status()

    if action == "open_app":
        pkg = str(payload.get("package", "")).strip()
        if not PACKAGE_RE.match(pkg):
            return {"ok": False, "error": "Invalid Android package name."}
        code, _, err = run_cmd(
            ["monkey", "-p", pkg, "-c", "android.intent.category.LAUNCHER", "1"]
        )
        if code == 0:
            return {"ok": True, "message": f"Launched {pkg}"}
        return {"ok": False, "error": err or f"Could not launch {pkg}. Is it installed?"}

    if action == "wifi":
        state = str(payload.get("state", "panel")).strip().lower()
        if state not in ("on", "off", "panel"):
            return {"ok": False, "error": "state must be on, off, or panel"}
        return toggle_radio("wifi", state)

    if action == "mobile_data":
        state = str(payload.get("state", "panel")).strip().lower()
        if state not in ("on", "off", "panel"):
            return {"ok": False, "error": "state must be on, off, or panel"}
        return toggle_radio("mobile_data", state)

    if action == "settings":
        panel = str(payload.get("panel", "")).strip().lower()
        ok, msg = open_settings_panel(panel)
        return {"ok": ok, "message": msg if ok else None, "error": None if ok else msg}

    if action == "torch":
        state = str(payload.get("state", "off")).strip().lower()
        if state not in ("on", "off"):
            return {"ok": False, "error": "state must be on or off"}
        code, _, err = run_cmd(["termux-torch", state])
        return {"ok": code == 0, "message": f"Flashlight {state}.", "error": err or None}

    if action == "volume":
        stream = str(payload.get("stream", "music")).strip().lower()
        if stream not in ("music", "ring", "notification", "alarm", "call", "system"):
            return {"ok": False, "error": "Invalid volume stream."}
        try:
            level = max(0, min(15, int(payload.get("level", 7))))
        except (TypeError, ValueError):
            return {"ok": False, "error": "level must be an integer 0..15"}
        code, _, err = run_cmd(["termux-volume", stream, str(level)])
        return {"ok": code == 0, "message": f"{stream} volume set to {level}.", "error": err or None}

    if action == "brightness":
        try:
            level = max(0, min(255, int(payload.get("level", 128))))
        except (TypeError, ValueError):
            return {"ok": False, "error": "level must be an integer 0..255"}
        code, _, err = run_cmd(["termux-brightness", str(level)])
        return {"ok": code == 0, "message": f"Brightness set to {level}.", "error": err or None}

    if action == "vibrate":
        try:
            duration = max(50, min(2000, int(payload.get("durationMs", 250))))
        except (TypeError, ValueError):
            duration = 250
        code, _, err = run_cmd(["termux-vibrate", "-d", str(duration)])
        return {"ok": code == 0, "message": f"Vibrated {duration}ms.", "error": err or None}

    if action == "speak":
        text = str(payload.get("text", "")).strip()[:400]
        if not text:
            return {"ok": False, "error": "text is required"}
        code, _, err = run_cmd(["termux-tts-speak", text], timeout=20)
        return {"ok": code == 0, "message": "Spoke message on device.", "error": err or None}

    if action == "notify":
        title = str(payload.get("title", "CREO AI OS")).strip()[:80]
        content = str(payload.get("content", "")).strip()[:300]
        if not content:
            return {"ok": False, "error": "content is required"}
        code, _, err = run_cmd(
            ["termux-notification", "--title", title, "--content", content]
        )
        return {"ok": code == 0, "message": "Notification sent.", "error": err or None}

    if action == "open_url":
        url = str(payload.get("url", "")).strip()
        parsed = urlparse(url)
        if parsed.scheme not in ("http", "https") or not parsed.netloc:
            return {"ok": False, "error": "Only http:// and https:// URLs are allowed."}
        code, _, err = run_cmd(["termux-open-url", url])
        return {"ok": code == 0, "message": f"Opened {url}", "error": err or None}

    if action == "call":
        number = str(payload.get("number", "")).strip()
        if not PHONE_RE.match(number):
            return {"ok": False, "error": "Invalid phone number format."}
        code, _, err = run_cmd(["termux-telephony-call", number])
        return {"ok": code == 0, "message": f"Dialing {number}", "error": err or None}

    return {"ok": False, "error": f"Action '{action}' is not in the allowlist."}


class BridgeHandler(BaseHTTPRequestHandler):
    def _send_json(self, code: int, body: dict):
        origin = self.headers.get("Origin", "")
        raw = json.dumps(body).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        if origin and is_origin_allowed(origin):
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.end_headers()
        self.wfile.write(raw)

    def _authorized(self) -> bool:
        auth = self.headers.get("Authorization", "")
        if not auth.startswith("Bearer "):
            return False
        provided = auth[7:].strip()
        return hmac.compare_digest(provided, TOKEN)

    def do_OPTIONS(self):
        origin = self.headers.get("Origin", "")
        if origin and not is_origin_allowed(origin):
            self._send_json(403, {"ok": False, "error": "Origin not allowed."})
            return
        self._send_json(200, {"ok": True})

    def do_GET(self):
        if not is_origin_allowed(self.headers.get("Origin", "")):
            self._send_json(403, {"ok": False, "error": "Origin not allowed."})
            return
        if self.path == "/health":
            self._send_json(200, {"ok": True, "service": "creo-termux-bridge", "authRequired": True})
            return
        if self.path == "/status":
            if not self._authorized():
                self._send_json(401, {"ok": False, "error": "Missing or invalid bearer token."})
                return
            self._send_json(200, get_status())
            return
        self._send_json(404, {"ok": False, "error": "Not found."})

    def do_POST(self):
        if not is_origin_allowed(self.headers.get("Origin", "")):
            self._send_json(403, {"ok": False, "error": "Origin not allowed."})
            return
        if self.path != "/action":
            self._send_json(404, {"ok": False, "error": "Not found."})
            return
        if not self._authorized():
            self._send_json(401, {"ok": False, "error": "Missing or invalid bearer token."})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length > 16384:
                self._send_json(413, {"ok": False, "error": "Payload too large."})
                return
            data = json.loads(self.rfile.read(length).decode("utf-8")) if length > 0 else {}
        except (ValueError, json.JSONDecodeError):
            self._send_json(400, {"ok": False, "error": "Invalid JSON body."})
            return

        action = str(data.get("action", "")).strip()
        payload = data.get("payload") if isinstance(data.get("payload"), dict) else {}
        result = handle_action(action, payload)
        status_code = 200 if result.get("ok") else 400
        self._send_json(status_code, result)

    def log_message(self, format, *args):
        sys.stdout.write(f"[CREO-Termux] {self.address_string()} - {format % args}\n")


def main():
    if not TOKEN or len(TOKEN) < 12:
        sys.stderr.write(
            "ERROR: Set CREO_BRIDGE_TOKEN (minimum 12 characters) before starting.\n"
            'Example: export CREO_BRIDGE_TOKEN="$(python -c \'import secrets; print(secrets.token_urlsafe(24))\')"\n'
        )
        sys.exit(1)

    server = HTTPServer((HOST, PORT), BridgeHandler)
    print(f"CREO AI OS Termux bridge listening on http://{HOST}:{PORT} (localhost only)")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nBridge stopped.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()

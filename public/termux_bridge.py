#!/usr/bin/env python3
"""
CREO AI OS - Localhost Termux Android Bridge
--------------------------------------------
Binds strictly to 127.0.0.1:8787 (never 0.0.0.0).
Requires CREO_BRIDGE_TOKEN Bearer auth on every command request.
Uses strict allowlisted commands with subprocess.run(..., shell=False).
Supports Chrome Private Network Access (HTTPS -> 127.0.0.1) preflights cleanly.

Setup in Termux:
  pkg update && pkg install python termux-api
  (Also install the "Termux:API" Android companion app from F-Droid)
  export CREO_BRIDGE_TOKEN="pick-a-long-random-secret"
  export CREO_ALLOWED_ORIGIN="https://your-creo-app-url"   # optional
  python termux_bridge.py
"""

from concurrent.futures import ThreadPoolExecutor
import hmac
import json
import os
import re
import subprocess
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

HOST = "127.0.0.1"
PORT = int(os.environ.get("CREO_BRIDGE_PORT", "8787"))
TOKEN = os.environ.get("CREO_BRIDGE_TOKEN", "").strip()
ALLOWED_ORIGIN = os.environ.get("CREO_ALLOWED_ORIGIN", "").strip().rstrip("/")
IGNORED_PLACEHOLDER_ORIGIN = "YOUR-CREO-DOMAIN" in ALLOWED_ORIGIN

PACKAGE_RE = re.compile(r"^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z0-9_]+)+$")
PHONE_RE = re.compile(r"^\+?[0-9*#]{3,20}$")
DISCONNECT_ERRORS = (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, TimeoutError)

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
    cleaned = origin.strip().rstrip("/")
    if ALLOWED_ORIGIN and not IGNORED_PLACEHOLDER_ORIGIN and cleaned == ALLOWED_ORIGIN:
        return True
    parsed = urlparse(cleaned)
    hostname = (parsed.hostname or "").lower()
    if parsed.scheme in ("http", "https") and hostname in ("localhost", "127.0.0.1"):
        return True
    # Allow HTTPS Cloud Run / AI Studio app origins when paired with strict Bearer token auth.
    if parsed.scheme == "https" and hostname.endswith(".run.app") and len(hostname) > len(".run.app"):
        return True
    return False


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


def _read_termux_json(command: str, timeout: int = 3):
    code, out, _ = run_cmd([command], timeout=timeout)
    if code == 0 and out:
        try:
            data = json.loads(out)
            return data if isinstance(data, dict) else None
        except json.JSONDecodeError:
            return None
    return None


def get_status():
    # Run both queries concurrently with a short timeout so a missing or stalled
    # Termux:API companion app never blocks /status from connecting quickly.
    with ThreadPoolExecutor(max_workers=2) as pool:
        battery_future = pool.submit(_read_termux_json, "termux-battery-status", 3)
        wifi_future = pool.submit(_read_termux_json, "termux-wifi-connectioninfo", 3)
        battery = battery_future.result()
        wifi = wifi_future.result()

    return {
        "ok": True,
        "service": "creo-termux-bridge",
        "battery": battery,
        "wifi": {
            "ssid": wifi.get("ssid"),
            "ip": wifi.get("ip"),
            "supplicant_state": wifi.get("supplicant_state"),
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


class BridgeServer(ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True


class BridgeHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def _request_path(self) -> str:
        return urlparse(self.path).path

    def _send_cors_headers(self, origin: str):
        if origin and is_origin_allowed(origin):
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        # Required by Chrome / Android WebView when an HTTPS page calls http://127.0.0.1
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header(
            "Access-Control-Allow-Headers",
            "Authorization, Content-Type, Access-Control-Request-Private-Network",
        )
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Max-Age", "600")
        self.send_header("Connection", "close")
        self.close_connection = True

    def _send_json(self, code: int, body: dict):
        origin = self.headers.get("Origin", "")
        raw = json.dumps(body).encode("utf-8")
        try:
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(raw)))
            self._send_cors_headers(origin)
            self.end_headers()
            self.wfile.write(raw)
        except DISCONNECT_ERRORS:
            # Browser cancelled or reset the socket (common during preflight/retry).
            return

    def _authorized(self) -> bool:
        auth = self.headers.get("Authorization", "")
        if not auth.startswith("Bearer "):
            return False
        provided = auth[7:].strip()
        return hmac.compare_digest(provided, TOKEN)

    def do_OPTIONS(self):
        origin = self.headers.get("Origin", "")
        if origin and not is_origin_allowed(origin):
            sys.stdout.write(f"[CREO-Termux] Blocked OPTIONS origin: {origin}\n")
            self._send_json(
                403,
                {"ok": False, "error": f"Origin not allowed: {origin}. Set CREO_ALLOWED_ORIGIN."},
            )
            return
        try:
            self.send_response(204)
            self._send_cors_headers(origin)
            self.end_headers()
        except DISCONNECT_ERRORS:
            return

    def do_GET(self):
        origin = self.headers.get("Origin", "")
        if origin and not is_origin_allowed(origin):
            sys.stdout.write(f"[CREO-Termux] Blocked GET origin: {origin}\n")
            self._send_json(
                403,
                {"ok": False, "error": f"Origin not allowed: {origin}. Set CREO_ALLOWED_ORIGIN."},
            )
            return
        path = self._request_path()
        if path == "/health":
            self._send_json(200, {"ok": True, "service": "creo-termux-bridge", "authRequired": True})
            return
        if path == "/status":
            if not self._authorized():
                self._send_json(401, {"ok": False, "error": "Missing or invalid bearer token."})
                return
            self._send_json(200, get_status())
            return
        self._send_json(404, {"ok": False, "error": "Not found."})

    def do_POST(self):
        origin = self.headers.get("Origin", "")
        if origin and not is_origin_allowed(origin):
            sys.stdout.write(f"[CREO-Termux] Blocked POST origin: {origin}\n")
            self._send_json(
                403,
                {"ok": False, "error": f"Origin not allowed: {origin}. Set CREO_ALLOWED_ORIGIN."},
            )
            return
        if self._request_path() != "/action":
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
        except DISCONNECT_ERRORS:
            return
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

    server = BridgeServer((HOST, PORT), BridgeHandler)
    print(f"CREO AI OS Termux bridge listening on http://{HOST}:{PORT} (localhost only, threaded, PNA enabled)")
    if IGNORED_PLACEHOLDER_ORIGIN:
        print("Note: Ignoring placeholder CREO_ALLOWED_ORIGIN value; allowing localhost and https://*.run.app.")
    elif ALLOWED_ORIGIN:
        print(f"Allowed custom origin: {ALLOWED_ORIGIN} (plus localhost and https://*.run.app)")
    else:
        print("Allowed origins: localhost, 127.0.0.1, and https://*.run.app (Bearer token required)")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nBridge stopped.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()

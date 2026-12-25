"""Read-only online smoke test (only login creates a session).
Run with: python tools/smoke.py https://YOUR-DOMAIN
"""
import getpass
import http.cookiejar
import json
import sys
import urllib.error
import urllib.request
from urllib.parse import urlencode

base = sys.argv[1].rstrip("/") if len(sys.argv) > 1 else input("Railway URL: ").strip().rstrip("/")
assert base.startswith("https://"), "Gunakan HTTPS"
browser = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
csrf = ""

def call(action, body=None, expected=200):
    global csrf
    req = urllib.request.Request(base + "/api/index.php?" + urlencode({"action": action}), 
        data=None if body is None else json.dumps(body).encode(),
        headers={"Content-Type": "application/json", "X-CSRF-Token": csrf})
    try:
        with browser.open(req, timeout=45) as res:
            status, payload = res.status, json.load(res)
    except urllib.error.HTTPError as res:
        status, payload = res.code, json.load(res)
    assert status == expected and payload["ok"] == (expected == 200), (action, status)
    result = payload.get("data")
    if isinstance(result, dict):
        csrf = result.get("csrf", csrf)
    return result

with browser.open(base+"/api/health.php", timeout=45) as res:
    assert json.load(res)["ok"]
print("PASS: database readiness")
assert call("session")["user"] is None
call("dashboard", expected=401)
print("PASS: dashboard requires login")
nik = input("NIK akun pengujian: ")
pw = getpass.getpass("Password: ")
user = call("login", {"nik":nik, "password":pw})["user"]
assert "password" not in user
assert call("dashboard")["user"]["id"] == user["id"]
print("PASS: login, dashboard, password field excluded")
call("logout", {})
call("dashboard", expected=401)
print("PASS: logout")

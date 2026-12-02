#!/usr/bin/env python3
"""GitHub OAuth device flow (no secrets through chat).

Modes:
  start   -> asks GitHub for a device/user code, prints it, saves state
  poll    -> checks ONCE whether the user approved; on success stores the
             token in /home/z/my-project/.github-token (chmod 600, gitignored)

Uses the GitHub CLI's public OAuth client_id, scope "repo" (read/write the
account's repositories) — the minimum that lets `git push` work over HTTPS.
"""
import json
import os
import sys
import urllib.parse
import urllib.request

ROOT = "/home/z/my-project"
STATE = os.path.join(ROOT, "scripts", "github-device-state.json")
TOKEN = os.path.join(ROOT, ".github-token")
CLIENT_ID = "178c6fc778ccc68e1d6a"  # GitHub CLI's public client id
SCOPE = "repo"

HEADERS = {
    "Accept": "application/json",
    "Content-Type": "application/x-www-form-urlencoded",
    "User-Agent": "shopflow-vps-sync",
}


def post(url, params):
    data = urllib.parse.urlencode(params).encode()
    req = urllib.request.Request(url, data=data, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode())


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else ""

    if mode == "start":
        d = post("https://github.com/login/device/code",
                 {"client_id": CLIENT_ID, "scope": SCOPE})
        json.dump({"device_code": d["device_code"],
                   "user_code": d["user_code"],
                   "interval": d.get("interval", 5),
                   "expires_in": d.get("expires_in", 900)},
                  open(STATE, "w"))
        print(f"USER_CODE: {d['user_code']}")
        print(f"VERIFY_AT: {d['verification_uri']}")
        print(f"EXPIRES_IN: {d.get('expires_in', 900)}s")
        return

    if mode == "poll":
        st = json.load(open(STATE))
        try:
            d = post("https://github.com/login/oauth/access_token",
                     {"client_id": CLIENT_ID,
                      "device_code": st["device_code"],
                      "grant_type": "urn:ietf:params:oauth:grant-type:device_code"})
        except Exception as e:
            print(f"PENDING_OR_ERROR: {e}")
            sys.exit(2)
        if "access_token" in d:
            with open(TOKEN, "w") as f:
                f.write(d["access_token"])
            os.chmod(TOKEN, 0o600)
            os.remove(STATE)
            print("SUCCESS: token stored")
            return
        err = d.get("error", "unknown")
        print(f"STATUS: {err}")  # authorization_pending / slow_down / expired_token
        sys.exit(0 if err == "authorization_pending" else 3)

    print("usage: github-device-flow.py start|poll")
    sys.exit(1)


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""SSH helper for working on the user's VPS via paramiko.

Credentials are read from /home/z/my-project/.vps_creds.json (chmod 600):
    {"host": "...", "port": 22, "user": "...", "password": "...", "key_file": null}

Usage:
    python3 scripts/vps.py run "command"            # run a shell command, print output
    python3 scripts/vps.py put <local> <remote>     # upload a file
    python3 scripts/vps.py get <remote> <local>     # download a file
Exit code = remote command's exit code (run) or 0/1.
"""
import json
import os
import sys

sys.path.insert(0, "/home/z/my-project/.pylibs")

import paramiko

CREDS = "/home/z/my-project/.vps_creds.json"


def load_creds():
    with open(CREDS) as f:
        c = json.load(f)
    return c


def connect():
    c = load_creds()
    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    kwargs = dict(
        hostname=c["host"],
        port=int(c.get("port", 22)),
        username=c["user"],
        timeout=20,
        banner_timeout=20,
        auth_timeout=20,
    )
    if c.get("key_file"):
        kwargs["key_filename"] = c["key_file"]
    elif c.get("password"):
        kwargs["password"] = c["password"]
        kwargs["look_for_keys"] = False
        kwargs["allow_agent"] = False
    client.connect(**kwargs)
    return client, c


def main():
    if not os.path.exists(CREDS):
        print(f"No creds file at {CREDS} yet.", file=sys.stderr)
        return 2
    mode = sys.argv[1]
    client, c = connect()
    try:
        if mode == "run":
            cmd = sys.argv[2]
            stdin, stdout, stderr = client.exec_command(cmd, timeout=120)
            out = stdout.read().decode(errors="replace")
            err = stderr.read().decode(errors="replace")
            rc = stdout.channel.recv_exit_status()
            if out:
                print(out, end="" if out.endswith("\n") else "\n")
            if err:
                print("[stderr]", err, end="" if err.endswith("\n") else "\n", file=sys.stderr)
            return rc
        elif mode == "put":
            local, remote = sys.argv[2], sys.argv[3]
            sftp = client.open_sftp()
            sftp.put(local, remote)
            st = sftp.stat(remote)
            print(f"Uploaded {local} -> {remote} ({st.st_size} bytes)")
            return 0
        elif mode == "get":
            remote, local = sys.argv[2], sys.argv[3]
            sftp = client.open_sftp()
            os.makedirs(os.path.dirname(local) or ".", exist_ok=True)
            sftp.get(remote, local)
            print(f"Downloaded {remote} -> {local} ({os.path.getsize(local)} bytes)")
            return 0
        else:
            print(f"Unknown mode: {mode}", file=sys.stderr)
            return 2
    finally:
        client.close()


if __name__ == "__main__":
    sys.exit(main())

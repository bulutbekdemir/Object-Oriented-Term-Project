#!/usr/bin/env python3
"""Provision and back up the CAPR Droplet from the operator's machine."""

import argparse
import gzip
import hashlib
import io
import ipaddress
import json
import os
from pathlib import Path, PurePosixPath
import re
import secrets
import shlex
import sqlite3
import subprocess
import tarfile
import tempfile
import time
from datetime import datetime, timezone
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen


DO_API = "https://api.digitalocean.com/v2"
CF_API = "https://api.cloudflare.com/client/v4"
TAG = "capr-managed"
SCRIPT_DIR = Path(__file__).resolve().parent
RECORDS = ("sincap.dev", "dev.sincap.dev", "sms.sincap.dev", "mqtt.sincap.dev")
CLOUD_INIT = """#cloud-config
package_update: true
packages:
  - ca-certificates
  - caddy
  - certbot
  - curl
  - mosquitto
  - unzip
ssh_pwauth: false
"""
DO_SETTINGS = {
    "name": "debian-s-1vcpu-512mb-10gb-ams3",
    "region": "ams3",
    "size": "s-1vcpu-512mb-10gb",
    "image": "debian-13-x64",
    "backups": False,
    "ipv6": False,
    "monitoring": True,
    "tags": [TAG],
    "user_data": CLOUD_INIT,
}

SNAPSHOT = r"""
set -euo pipefail
umask 077
work=$(mktemp -d)
active=()
for service in capr-worker.service capr-notify.service; do
    if systemctl is-active --quiet "$service"; then active+=("$service"); fi
done
cleanup() {
    local status=$?
    rm -f -- "$work/snapshot.tar.gz"
    rmdir -- "$work"
    if [[ "$1" = restart || "$status" != 0 ]]; then
        systemctl start pocketbase.service || status=1
        if ((${#active[@]})); then systemctl start "${active[@]}" || status=1; fi
    fi
    exit "$status"
}
trap 'cleanup "$1"' EXIT
if ((${#active[@]})); then systemctl stop "${active[@]}"; fi
systemctl stop pocketbase.service
tar -C /var/lib/capr -czf "$work/snapshot.tar.gz" pb_data
sha256sum "$work/snapshot.tar.gz"
cat -- "$work/snapshot.tar.gz"
"""

RESTORE = r"""
set -euo pipefail
umask 077
install -d -m 0750 /var/lib/capr
test ! -e /var/lib/capr/pb_data
staging=$(mktemp -d /var/lib/capr/restore.XXXXXXXX)
tar --extract --gzip --file=- --directory="$staging" --no-same-owner
test -s "$staging/pb_data/data.db"
mv -T -- "$staging/pb_data" /var/lib/capr/pb_data
rmdir -- "$staging"
"""


def load_config(path):
    config = {}
    if path.is_file():
        for number, line in enumerate(path.read_text().splitlines(), 1):
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            key, separator, value = line.removeprefix("export ").partition("=")
            if not separator or not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", key.strip()):
                raise ValueError(f"{path}:{number}: expected KEY=value")
            value = value.strip()
            if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
                value = value[1:-1]
            config[key.strip()] = value
    return config | dict(os.environ)


def required(config, key):
    value = config.get(key)
    if not value:
        raise ValueError(f"Set {key} in the environment or the selected .env file.")
    return value


def ssh_key_references(value):
    keys = value.replace(",", " ").split()
    references = []
    for key in keys:
        if re.fullmatch(r"[1-9][0-9]*", key):
            references.append(int(key))
        elif re.fullmatch(r"(?:[0-9a-fA-F]{2}:){15}[0-9a-fA-F]{2}", key):
            references.append(key.lower())
        else:
            raise ValueError("DO_SSH_KEYS needs DigitalOcean key IDs or fingerprints, not the public key text. "
                             "Upload the .pub key in DigitalOcean, then run droplet.py ssh-keys.")
    if not references:
        raise ValueError("DO_SSH_KEYS must contain at least one DigitalOcean SSH key ID or fingerprint.")
    return references


def api_error_detail(base, problem, token):
    if not isinstance(problem, dict):
        return ""
    if base == CF_API:
        messages = [
            f"{error['code']}: {error['message']}" if isinstance(error.get("code"), int) else error["message"]
            for error in problem.get("errors") or []
            if isinstance(error, dict) and isinstance(error.get("message"), str)
        ]
    else:
        message = problem.get("message")
        messages = [message] if isinstance(message, str) else []
    detail = " ".join("; ".join(messages).replace(token, "[redacted]").split())
    return f" — {detail[:400]}" if detail else ""


def api(base, token, path, method="GET", payload=None):
    data = json.dumps(payload).encode() if payload is not None else None
    request = Request(
        base + path,
        data=data,
        method=method,
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
    )
    try:
        with urlopen(request, timeout=30) as response:
            body = response.read()
    except HTTPError as error:
        try:
            detail = api_error_detail(base, json.loads(error.read(8192)), token)
        except (OSError, ValueError):
            detail = ""
        raise RuntimeError(f"{method} {request.full_url}: HTTP {error.code}{detail}") from error
    result = json.loads(body) if body else {}
    if result.get("success") is False:
        raise RuntimeError(f"{method} {request.full_url}: API request failed{api_error_detail(base, result, token)}")
    return result


def managed_droplet(token, allow_missing=False):
    query = urlencode({"tag_name": TAG, "per_page": 2})
    result = api(DO_API, token, f"/droplets?{query}")
    droplets = result["droplets"]
    if len(droplets) > 1 or result.get("links", {}).get("pages", {}).get("next"):
        raise RuntimeError(f"Multiple Droplets carry the {TAG} tag; resolve that before continuing.")
    if droplets:
        return droplets[0]
    if not allow_missing:
        raise RuntimeError(f"No Droplet with the {TAG} tag exists.")
    return None


def public_ip(droplet):
    for network in droplet.get("networks", {}).get("v4", []):
        if network["type"] == "public":
            return str(ipaddress.IPv4Address(network["ip_address"]))
    raise RuntimeError("The Droplet does not have a public IPv4 address yet.")


def wait_for_active(token, droplet_id):
    deadline = time.monotonic() + 300
    while time.monotonic() < deadline:
        droplet = api(DO_API, token, f"/droplets/{droplet_id}")["droplet"]
        if droplet["status"] == "active" and droplet.get("networks", {}).get("v4"):
            return public_ip(droplet)
        time.sleep(3)
    raise RuntimeError(f"Droplet {droplet_id} did not become active in five minutes.")


def power(token, droplet_id, action):
    result = api(DO_API, token, f"/droplets/{droplet_id}/actions", "POST", {"type": action})
    action_id = result["action"]["id"]
    deadline = time.monotonic() + 180
    while time.monotonic() < deadline:
        status = api(DO_API, token, f"/actions/{action_id}")["action"]["status"]
        if status == "completed":
            return
        if status == "errored":
            break
        time.sleep(3)
    raise RuntimeError(f"DigitalOcean action {action_id} did not complete successfully.")


def dns_changes(config, address, *, remove=False):
    token = required(config, "CLOUDFLARE_DNS_API_TOKEN")
    zone = required(config, "CLOUDFLARE_ZONE_ID")
    if not re.fullmatch(r"[0-9a-fA-F]{32}", zone):
        raise ValueError("CLOUDFLARE_ZONE_ID must be the Cloudflare zone's 32-character ID.")
    base_path = f"/zones/{zone}/dns_records"
    changes = []
    for hostname in RECORDS:
        records = []
        page = 1
        while True:
            query = urlencode({"name": hostname, "page": page})
            response = api(CF_API, token, f"{base_path}?{query}")
            records.extend(record for record in response["result"]
                           if record["name"].rstrip(".").lower() == hostname)
            if page >= response.get("result_info", {}).get("total_pages", 1):
                break
            page += 1
        addresses = [record for record in records if record["type"] in {"A", "AAAA", "CNAME"}]
        if len(addresses) > 1 or (addresses and addresses[0]["type"] != "A"):
            found = ", ".join(f"{record['type']} {record['content']}" for record in addresses)
            raise RuntimeError(
                f"Ambiguous address records for {hostname}: {found}. "
                f"For this IPv4-only Droplet, leave one A record pointing to {address} "
                "and no AAAA or CNAME records for this hostname. No DNS records were changed."
            )
        existing = addresses[0] if addresses else None
        marker = "Managed by CAPR droplet.py"
        if remove:
            if existing and existing["content"] == address and existing.get("comment") == marker:
                changes.append((existing, None))
            continue
        payload = {"type": "A", "name": hostname, "content": address, "ttl": 1, "comment": marker}
        if hostname == "mqtt.sincap.dev" or existing is None:
            payload["proxied"] = False
        changes.append((existing, payload))
    for existing, payload in changes:
        if payload is None:
            api(CF_API, token, f"{base_path}/{existing['id']}", "DELETE")
        elif existing:
            api(CF_API, token, f"{base_path}/{existing['id']}", "PATCH", payload)
        else:
            api(CF_API, token, base_path, "POST", payload)


def ssh_args(config, address, remote_command):
    args = [
        "ssh", "-o", "BatchMode=yes", "-o", "ConnectTimeout=5",
        "-o", "ServerAliveInterval=15", "-o", "ServerAliveCountMax=3",
        "-o", "StrictHostKeyChecking=accept-new",
    ]
    if config.get("SSH_IDENTITY_FILE"):
        args += ["-i", str(Path(config["SSH_IDENTITY_FILE"]).expanduser())]
    return args + [f"root@{address}", remote_command]


def wait_for_cloud_init(config, address):
    deadline = time.monotonic() + 180
    while time.monotonic() < deadline:
        if subprocess.run(ssh_args(config, address, "true"), stderr=subprocess.DEVNULL).returncode == 0:
            subprocess.run(ssh_args(config, address, "cloud-init status --wait"), check=True, timeout=900)
            return
        time.sleep(3)
    raise RuntimeError(f"SSH unavailable on {address}; check SSH access and retry setup.")


def setup_settings(config):
    keys = ("POCKETBASE_VERSION", "POCKETBASE_SHA256", "ACME_EMAIL", "MQTT_USERNAME")
    version, checksum, email, username = (required(config, key) for key in keys)
    if not re.fullmatch(r"\d+\.\d+\.\d+", version) or not re.fullmatch(r"[a-fA-F0-9]{64}", checksum):
        raise ValueError("Use a PocketBase release version (no v prefix) and its Linux amd64 ZIP SHA-256.")
    if not re.fullmatch(r"[A-Za-z0-9_.-]+", username):
        raise ValueError("MQTT_USERNAME must contain only letters, digits, dots, underscores, or dashes.")
    if username == "capr-telemetry-worker":
        raise ValueError("MQTT_USERNAME is for the publishing device; capr-telemetry-worker is reserved.")
    password = required(config, "MQTT_PASSWORD")
    if any(character in password for character in ":\r\n\0"):
        raise ValueError("MQTT_PASSWORD cannot contain colons, newlines, or null bytes.")
    return (version, checksum.lower(), email, username), password


def configure(config, address, settings, archive=None):
    wait_for_cloud_init(config, address)
    dns_changes(config, address)
    if archive is not None:
        with archive.open("rb") as stream:
            subprocess.run(ssh_args(config, address, shlex.join(["bash", "-c", RESTORE])), stdin=stream, check=True)
    for directory, pattern in (("pb_migrations", "*.js"), ("pb_hooks", "*.js"), ("pb_public", "*")):
        files = sorted(path for path in (SCRIPT_DIR.parent / directory).glob(pattern)
                       if path.is_file() and not path.name.startswith("."))
        if not files:
            continue
        bundle = io.BytesIO()
        with tarfile.open(fileobj=bundle, mode="w") as package:
            for path in files:
                package.add(path, arcname=path.name, recursive=False)
        destination = f"/opt/capr/{directory}"
        install = f"install -d -m 0755 {destination} && tar --no-same-owner -xf - -C {destination}"
        subprocess.run(ssh_args(config, address, install), input=bundle.getvalue(), check=True)
    arguments, password = settings
    script = (SCRIPT_DIR / "bootstrap-droplet.sh").read_text()
    command = shlex.join(["bash", "-c", script, "capr-bootstrap", *arguments])
    subprocess.run(ssh_args(config, address, command), input=password + "\n", text=True, check=True, timeout=900)


def mqtt_reader_password(config):
    mqtt_password = required(config, "WORKER_MQTT_PASSWORD")
    if any(character in mqtt_password for character in ":\r\n\0"):
        raise ValueError("WORKER_MQTT_PASSWORD cannot contain colons, newlines, or null bytes.")
    return mqtt_password


def install_mqtt_reader(config, address, password):
    script = (SCRIPT_DIR / "install-mqtt-reader.sh").read_text()
    command = shlex.join(["bash", "-c", script])
    subprocess.run(ssh_args(config, address, command), input=password + "\n", text=True, check=True)


def deploy_worker(config, address):
    mqtt_password = mqtt_reader_password(config)
    settings = {
        "MQTT": "127.0.0.1", "MQTT_PORT": "1883", "MQTT_USERNAME": "capr-telemetry-worker",
        "MQTT_PASSWORD": mqtt_password, "MQTT_CLIENT_ID": "capr-droplet-telemetry-worker",
        "PB_URL": "http://127.0.0.1:8090",
        "PB_ACCOUNT_EMAIL": required(config, "PB_ACCOUNT_EMAIL"),
        "PB_PASSWORD": required(config, "PB_PASSWORD"),
    }
    email = ("CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN", "CLOUDFLARE_EMAIL_FROM")
    sms = ("CAPR_SMS_SENDER_EMAIL", "CAPR_SMS_SENDER_PASSWORD")
    for group in (email, sms):
        if any(config.get(key) for key in group):
            settings.update({key: required(config, key) for key in group})

    lines = []
    for key, value in settings.items():
        if any(character in value for character in "\r\n\0"):
            raise ValueError(f"{key} cannot contain newlines or null bytes.")
        escaped = value.replace("\\", "\\\\").replace('"', '\\"')
        lines.append(f'{key}="{escaped}"')

    project = SCRIPT_DIR.parent / "src/Capr.Runtimes/Capr.Runtimes.TelemetryWorker/Capr.Runtimes.TelemetryWorker.csproj"
    release = f"/opt/capr/releases/{secrets.token_hex(8)}"
    with tempfile.TemporaryDirectory(prefix="capr-publish-") as temporary:
        directory = Path(temporary)
        output = directory / "worker"
        subprocess.run(["dotnet", "publish", str(project), "-c", "Release", "-r", "linux-x64",
                        "--self-contained", "true", "-o", str(output)], check=True)
        archive = directory / "worker.tar.gz"
        with tarfile.open(archive, "w:gz") as bundle:
            for path in output.iterdir():
                bundle.add(path, arcname=path.name)
        stage = f"install -d -m 0755 {release} && tar --no-same-owner -xzf - -C {release}"
        with archive.open("rb") as data:
            subprocess.run(ssh_args(config, address, stage), stdin=data, check=True)

    script = (SCRIPT_DIR / "install-worker.sh").read_text()
    dispatch = "true" if email[0] in settings or sms[0] in settings else "false"
    command = shlex.join(["bash", "-c", script, "capr-worker", dispatch, release])
    install_mqtt_reader(config, address, mqtt_password)
    subprocess.run(ssh_args(config, address, command), input="\n".join([*lines, ""]),
                   text=True, check=True)


def verify_archive(path):
    digest = hashlib.sha256()
    with path.open("rb") as raw:
        for block in iter(lambda: raw.read(1024 * 1024), b""):
            digest.update(block)
    # Read the whole gzip stream, including the trailer's integrity check.
    with gzip.open(path, "rb") as compressed:
        while compressed.read(1024 * 1024):
            pass
    with tempfile.TemporaryDirectory() as directory:
        database = Path(directory) / "data.db"
        with tarfile.open(path, mode="r:gz") as archive:
            seen = set()
            for member in archive:
                name = PurePosixPath(member.name)
                if (
                    name.parts[:1] != ("pb_data",)
                    or ".." in name.parts
                    or not (member.isdir() or member.isfile())
                    or name in seen
                ):
                    raise ValueError(f"Unexpected path or entry type in backup: {member.name}")
                seen.add(name)
                if name.as_posix() in {"pb_data/data.db", "pb_data/data.db-wal"}:
                    with archive.extractfile(member) as source, (Path(directory) / name.name).open("xb") as output:
                        while block := source.read(1024 * 1024):
                            output.write(block)
        if not database.is_file() or database.stat().st_size == 0:
            raise ValueError("Backup does not contain PocketBase data.db.")
        with sqlite3.connect(database) as connection:
            if connection.execute("PRAGMA quick_check").fetchall() != [("ok",)]:
                raise ValueError("PocketBase data.db did not pass SQLite integrity checking.")
    return digest.hexdigest()


def backup(config, address, droplet_id, keep_stopped):
    directory = Path.cwd() / "backup_pocketbase"
    directory.mkdir(mode=0o700, exist_ok=True)
    timestamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    name = f"pocketbase-{droplet_id}-{timestamp}-{secrets.token_hex(3)}.tar.gz"
    path = directory / name
    command = shlex.join(["bash", "-c", SNAPSHOT, "capr-snapshot", "stop" if keep_stopped else "restart"])
    with tempfile.NamedTemporaryFile(dir=directory, prefix=".pocketbase-", suffix=".partial") as archive:
        with subprocess.Popen(ssh_args(config, address, command), stdout=subprocess.PIPE) as transfer:
            remote_digest = transfer.stdout.readline(1024).split(maxsplit=1)
            if not remote_digest:
                raise RuntimeError("Droplet did not produce a PocketBase backup.")
            while block := transfer.stdout.read(1024 * 1024):
                archive.write(block)
            if transfer.wait() != 0:
                raise RuntimeError("PocketBase backup transfer failed.")
        archive.flush()
        os.fsync(archive.fileno())
        digest = verify_archive(Path(archive.name))
        if digest.encode() != remote_digest[0]:
            raise RuntimeError("Local PocketBase backup does not match the remote SHA-256.")
        os.link(archive.name, path)
        directory_fd = os.open(directory, os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.fsync(directory_fd)
        finally:
            os.close(directory_fd)
    print(f"Verified backup: {path}\nSHA-256: {digest}", flush=True)


def main():
    config_options = argparse.ArgumentParser(add_help=False)
    config_options.add_argument(
        "--env-file", type=Path, default=argparse.SUPPRESS,
        help="configuration file (default: ./.env, then Scripts/.env)",
    )
    parser = argparse.ArgumentParser(description=__doc__, parents=[config_options])
    commands = parser.add_subparsers(dest="command", required=True)
    for name in ("create", "status", "start", "stop", "backup", "deploy-worker"):
        commands.add_parser(name, parents=[config_options])
    commands.add_parser("mqtt-reader", parents=[config_options], help="set the read-only MQTT worker password")
    commands.add_parser("ssh-keys", parents=[config_options], help="list DigitalOcean SSH key IDs")
    setup = commands.add_parser("setup", parents=[config_options], help="retry setup on the existing Droplet")
    setup.add_argument("--archive", type=Path, help="retry a restore if the remote data directory does not exist")
    restore = commands.add_parser("restore", parents=[config_options], help="create a fresh Droplet from a local backup")
    restore.add_argument("archive", type=Path)
    delete = commands.add_parser("delete", parents=[config_options], help="back up and delete the matching Droplet")
    delete.add_argument("id", type=int, help="explicit Droplet ID from status")
    args = parser.parse_args()

    config_path = getattr(args, "env_file", None)
    if config_path is not None:
        config_path = config_path.expanduser()
        if not config_path.is_file():
            parser.error(f"--env-file expects a file: {config_path} (for example, Scripts/.env)")
    else:
        config_path = Path(".env")
        if not config_path.is_file():
            config_path = SCRIPT_DIR / ".env"
    config = load_config(config_path)
    token = required(config, "DIGITALOCEAN_TOKEN")

    if args.command == "ssh-keys":
        page = 1
        while True:
            response = api(DO_API, token, f"/account/keys?per_page=200&page={page}")
            for key in response["ssh_keys"]:
                print(f"{key['id']}\t{key['name']}\t{key['fingerprint']}")
            if not response.get("links", {}).get("pages", {}).get("next"):
                if page == 1 and not response["ssh_keys"]:
                    print("No SSH keys registered in this DigitalOcean team.")
                return
            page += 1

    if args.command in {"create", "restore"}:
        settings = setup_settings(config)
        keys = ssh_key_references(required(config, "DO_SSH_KEYS"))
        required(config, "CLOUDFLARE_DNS_API_TOKEN")
        required(config, "CLOUDFLARE_ZONE_ID")
        archive = args.archive.resolve() if args.command == "restore" else None
        if archive is not None:
            verify_archive(archive)
        if managed_droplet(token, allow_missing=True):
            raise RuntimeError("A managed Droplet already exists. Use status or retry setup; no new Droplet was created.")
        payload = DO_SETTINGS | {"ssh_keys": keys}
        droplet_id = api(DO_API, token, "/droplets", "POST", payload)["droplet"]["id"]
        print(f"Created Droplet {droplet_id}; waiting for first boot.", flush=True)
        configure(config, wait_for_active(token, droplet_id), settings, archive)
        print("Ready: https://sincap.dev and https://dev.sincap.dev")
        return

    droplet = managed_droplet(token)
    droplet_id = droplet["id"]
    if args.command == "status":
        print(f"{droplet_id} {droplet['name']} {droplet['status']}")
        if droplet.get("networks", {}).get("v4"):
            print(public_ip(droplet))
    elif args.command in {"start", "stop"}:
        expected = "active" if args.command == "start" else "off"
        if droplet["status"] != expected:
            power(token, droplet_id, "power_on" if args.command == "start" else "shutdown")
        print(f"Droplet {droplet_id}: {args.command} complete.")
    elif args.command == "setup":
        archive = args.archive.resolve() if args.archive else None
        if archive is not None:
            verify_archive(archive)
        configure(config, wait_for_active(token, droplet_id), setup_settings(config), archive)
    elif args.command == "deploy-worker":
        deploy_worker(config, wait_for_active(token, droplet_id))
    elif args.command == "mqtt-reader":
        install_mqtt_reader(config, wait_for_active(token, droplet_id), mqtt_reader_password(config))
        print("Configured the capr-telemetry-worker MQTT account.")
    else:
        if args.command == "delete" and args.id != droplet_id:
            raise ValueError(f"Requested ID {args.id} does not match managed Droplet {droplet_id}.")
        if droplet["status"] == "off":
            if args.command == "backup":
                raise RuntimeError("Start the Droplet before taking a standalone backup.")
            power(token, droplet_id, "power_on")
        address = wait_for_active(token, droplet_id)
        if args.command == "delete":
            backup(config, address, droplet_id, keep_stopped=True)
            dns_changes(config, address, remove=True)
            api(DO_API, token, f"/droplets/{droplet_id}", "DELETE")
            print(f"DigitalOcean accepted deletion of Droplet {droplet_id}.")
        else:
            backup(config, address, droplet_id, keep_stopped=False)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, RuntimeError, KeyError, tarfile.TarError, sqlite3.Error, subprocess.SubprocessError) as error:
        raise SystemExit(f"CAPR: {error}") from None

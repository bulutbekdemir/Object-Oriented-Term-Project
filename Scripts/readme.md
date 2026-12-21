# CAPR Droplet

Use Python 3.10+ and OpenSSH. Put these settings in your local, untracked `.env` (or use `--env-file /path/to/file` before the command):

```dotenv
DIGITALOCEAN_TOKEN=
DO_SSH_KEYS=
CLOUDFLARE_DNS_API_TOKEN=
CLOUDFLARE_ZONE_ID=
POCKETBASE_VERSION=
POCKETBASE_SHA256=
ACME_EMAIL=
MQTT_USERNAME=
MQTT_PASSWORD=
MQTT_PUBLISH_TOPIC=capr/v1/classrooms/CLASSROOM_ID/devices/DEVICE_ID/telemetry
```

Use a DigitalOcean SSH key ID or fingerprint, a Cloudflare token with DNS Edit access to `sincap.dev`, and the official SHA-256 for the selected PocketBase Linux amd64 ZIP. Set `SSH_IDENTITY_FILE` only if you need to select a specific private key. The first MQTT account can publish only its configured topic.

```bash
python3 Scripts/droplet.py create
python3 Scripts/droplet.py status
python3 Scripts/droplet.py backup
python3 Scripts/droplet.py stop             # still billed
python3 Scripts/droplet.py start
python3 Scripts/droplet.py delete DROPLET_ID
python3 Scripts/droplet.py restore ./backup_pocketbase/pocketbase-….tar.gz
```

`delete` starts a stopped Droplet if necessary, saves a verified backup in `./backup_pocketbase/` relative to your current directory, and removes its managed DNS records before deletion. Keep backups out of version control. `restore` provisions a new Droplet; use the PocketBase version that produced the archive.

If first-boot setup fails, run `setup` to retry on the same Droplet. If a restore failed before the data directory was installed, use `setup --archive FILE`. If deletion fails after the backup, check `status`; if the Droplet still exists, `setup` restores DNS and starts PocketBase. Resume the CAPR worker separately after checking SMS job state.

PocketBase is at `https://dev.sincap.dev/_/`. For the initial superuser, use the setup link in `journalctl -u pocketbase` through an SSH tunnel to `127.0.0.1:8090`. Provisioning installs infrastructure, applies `pb_migrations/`, installs `pb_hooks/`, and serves a placeholder dashboard. Deploy the UI, .NET worker, and device credentials separately. See [`sms-gw/README.md`](../sms-gw/README.md) for the SMS identities and gateway settings.

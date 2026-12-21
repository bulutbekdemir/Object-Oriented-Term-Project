# CAPR Droplet

Use Python 3.10+ and OpenSSH. Put these settings in an untracked `.env`. The script checks the current directory first, then `Scripts/.env`. To choose a file explicitly, run `python3 Scripts/droplet.py create --env-file Scripts/.env`.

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
```

Upload your SSH public key to DigitalOcean, then use `python3 Scripts/droplet.py ssh-keys --env-file Scripts/.env` to find its numeric ID. Set `DO_SSH_KEYS` to that ID or the listed fingerprint; do not paste the `ssh-ed25519 ...` line there. For creation a scoped token needs `droplet:read`, `droplet:create`, `tag:read`, `tag:create`, `image:read`, and `ssh_key:read`.

Use a Cloudflare token with DNS Edit access to `sincap.dev` and the official SHA-256 for the selected PocketBase Linux amd64 ZIP. Set `SSH_IDENTITY_FILE` only if you need to select a specific private key. The shared MQTT publisher can write to any application topic. To store readings, register each device in CAPR and publish on its classroom/device telemetry topic.

```bash
python3 Scripts/droplet.py create
python3 Scripts/droplet.py deploy-worker    # after creating the worker account below
python3 Scripts/droplet.py status
python3 Scripts/droplet.py backup
python3 Scripts/droplet.py stop             # still billed
python3 Scripts/droplet.py start
python3 Scripts/droplet.py delete DROPLET_ID
python3 Scripts/droplet.py restore ./backup_pocketbase/pocketbase-….tar.gz
```

`delete` starts a stopped Droplet if necessary, saves a verified backup in `./backup_pocketbase/` relative to your current directory, and removes its managed DNS records before deletion. Keep backups out of version control. `restore` provisions a new Droplet; use the PocketBase version that produced the archive.

If first-boot setup fails after printing a new Droplet ID, run `python3 Scripts/droplet.py setup --env-file Scripts/.env` to resume on the same Droplet. Do not run `create` again. For a Cloudflare DNS error, use the error details printed by the script; the token needs **Zone → DNS → Edit** for the `sincap.dev` zone. If a restore failed before the data directory was installed, use `setup --archive FILE`. If deletion fails after the backup, check `status`; if the Droplet still exists, `setup` restores DNS and starts PocketBase. Resume the CAPR worker separately after checking SMS job state.

If setup reports ambiguous address records, check only the named hostname in **Cloudflare → DNS → Records**. The IPv4-only Droplet needs one A record; replace conflicting A, AAAA, or CNAME records only if that hostname is switching to CAPR. Leave MX, TXT, CAA, and other non-address records alone.

PocketBase is at `https://dev.sincap.dev/_/`; the app is at `https://sincap.dev`. For the initial superuser, use the setup link in `journalctl -u pocketbase` through an SSH tunnel to `127.0.0.1:8090`. In the admin UI, create an `engineer` in `users` and an account in `telemetry_workers`.

Add `PB_ACCOUNT_EMAIL`, `PB_PASSWORD`, and a separate `WORKER_MQTT_PASSWORD` to the local deployment settings, then run `deploy-worker`. It publishes a self-contained Linux x64 build and installs a read-only Mosquitto identity. Configure each mock sensor with its registered classroom and device GUIDs, `MQTT=mqtt.sincap.dev`, `MQTT_TLS=true`, and the shared publisher credentials.

To run the worker locally against the Droplet broker, run `python3 Scripts/droplet.py mqtt-reader --env-file Scripts/.env` with `WORKER_MQTT_PASSWORD` set. This updates the broker login without starting the Droplet worker. Configure your local worker with `MQTT=mqtt.sincap.dev`, `MQTT_TLS=true`, `MQTT_USERNAME=capr-telemetry-worker`, and that password as `MQTT_PASSWORD`. Keep the publisher account only on the mock sensor.

To enable email, set `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, and `CLOUDFLARE_EMAIL_FROM`. To enable SMS, create the PocketBase `sms_devices` and `sms_senders` accounts and set `CAPR_SMS_SENDER_EMAIL` and `CAPR_SMS_SENDER_PASSWORD`. In CAPR, use **Setup → SMS delivery** to assign a gateway and an international-format phone number to each recipient. A gateway can serve multiple recipients. New jobs with a destination require the updated gateway; a legacy gateway will skip them. `sent` in the CAPR outbox means the provider or SMS queue accepted the notification. The separate SMS job tracks modem status. See [`sms-gw/README.md`](../sms-gw/README.md) for gateway settings.

Teachers and students created in CAPR receive a one-time setup link that staff share privately. They set their own password; staff do not set or see it. If a setup link expires, issue a new link from the existing account instead of recreating it.

## Local development

From the repository root, choose a directory for your local data:

```bash
TZ=Europe/Istanbul pocketbase serve --dir=/path/to/local/capr-data \
  --migrationsDir="$PWD/pb_migrations" --hooksDir="$PWD/pb_hooks" \
  --publicDir="$PWD/pb_public" --dev=false
```

The worker accepts a topic and JSON as arguments, or `--mqtt` to listen on the configured broker.

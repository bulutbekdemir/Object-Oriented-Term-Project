#!/bin/bash
# Run by droplet.py after the PocketBase telemetry worker account has been created.
set -euo pipefail
umask 077
dispatch=$1
release=$2

work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
cat > "$work/capr.env"
id capr-worker >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin capr-worker
install -m 0600 "$work/capr.env" /etc/capr-worker.env

for service in capr-worker capr-notify; do
    mode=--mqtt
    if [[ "$service" == capr-notify ]]; then mode=--notify; fi
    cat > "/etc/systemd/system/$service.service" <<EOF
[Unit]
Description=CAPR $service
After=pocketbase.service mosquitto.service
Wants=pocketbase.service

[Service]
User=capr-worker
WorkingDirectory=/opt/capr/worker
EnvironmentFile=/etc/capr-worker.env
ExecStart=/opt/capr/worker/Capr.Runtimes.TelemetryWorker $mode
Restart=on-failure
RestartSec=5
KillSignal=SIGINT
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
EOF
done

systemctl daemon-reload
test -x "$release/Capr.Runtimes.TelemetryWorker"
previous=$(readlink /opt/capr/worker || true)
ln -s "$release" /opt/capr/worker.next
mv -Tf /opt/capr/worker.next /opt/capr/worker
systemctl enable capr-worker.service
if ! systemctl restart capr-worker.service; then
    if [[ -n "$previous" ]]; then
        ln -s "$previous" /opt/capr/worker.next
        mv -Tf /opt/capr/worker.next /opt/capr/worker
        systemctl restart capr-worker.service
    fi
    exit 1
fi
if [[ "$dispatch" == true ]]; then
    systemctl enable capr-notify.service
    systemctl restart capr-notify.service
else
    systemctl disable --now capr-notify.service
fi

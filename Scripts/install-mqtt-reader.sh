#!/bin/bash
set -euo pipefail
umask 077

IFS= read -r mqtt_password
work=$(mktemp -d)
trap 'rm -f -- "$work/password" "$work/passwords"; rmdir -- "$work"' EXIT

printf 'capr-telemetry-worker:%s\n' "$mqtt_password" > "$work/password"
mosquitto_passwd -U "$work/password"
awk -F: '$1 != "capr-telemetry-worker"' /etc/mosquitto/capr-passwords > "$work/passwords"
cat "$work/password" >> "$work/passwords"
install -m 0640 -o root -g mosquitto "$work/passwords" /etc/mosquitto/capr-passwords
if ! grep -qx 'user capr-telemetry-worker' /etc/mosquitto/capr-acl; then
    printf '\nuser capr-telemetry-worker\ntopic read capr/v1/classrooms/+/devices/+/telemetry\n' >> /etc/mosquitto/capr-acl
fi
systemctl reload-or-restart mosquitto

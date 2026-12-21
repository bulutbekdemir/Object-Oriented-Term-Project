#!/bin/bash
# Run by droplet.py over SSH after the first-boot package installation.
set -euo pipefail
umask 077

version=$1 checksum=$2 email=$3 mqtt_user=$4
IFS= read -r mqtt_password

work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
curl --fail --silent --show-error --location \
    "https://ganigeorgiev.com/meta/pocketbase/pocketbase/download/v${version}/pocketbase_${version}_linux_amd64.zip" \
    -o "$work/pocketbase.zip"
printf '%s  %s\n' "$checksum" "$work/pocketbase.zip" | sha256sum --check --status
unzip -q "$work/pocketbase.zip" pocketbase -d "$work"
id pocketbase >/dev/null 2>&1 || useradd --system --home-dir /var/lib/capr --shell /usr/sbin/nologin pocketbase
install -d -m 0750 -o pocketbase -g pocketbase /var/lib/capr /var/lib/capr/pb_data
chown -R pocketbase:pocketbase /var/lib/capr/pb_data
install -d -m 0755 /opt/capr /opt/capr/pb_public /opt/capr/pb_migrations /opt/capr/pb_hooks /var/www/acme

install -m 0755 "$work/pocketbase" /usr/local/bin/pocketbase
cat > /etc/systemd/system/pocketbase.service <<'EOF'
[Unit]
Description=CAPR PocketBase
After=network.target

[Service]
User=pocketbase
Group=pocketbase
WorkingDirectory=/opt/capr
Environment=TZ=Europe/Istanbul
ExecStart=/usr/local/bin/pocketbase serve --http=127.0.0.1:8090 --dir=/var/lib/capr/pb_data --hooksDir=/opt/capr/pb_hooks --migrationsDir=/opt/capr/pb_migrations --dev=false --automigrate=false --hooksWatch=false --hooksPool=4
Restart=on-failure
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
EOF

if [[ ! -e /opt/capr/pb_public/index.html ]]; then
    printf '%s\n' '<!doctype html><title>CAPR</title><h1>CAPR</h1><p>The dashboard has not been deployed yet.</p>' \
        > /opt/capr/pb_public/index.html
    chmod 0644 /opt/capr/pb_public/index.html
fi

cat > /etc/caddy/Caddyfile <<'EOF'
sincap.dev {
    handle /api/* {
        reverse_proxy 127.0.0.1:8090
    }
    handle {
        root * /opt/capr/pb_public
        file_server
    }
}

dev.sincap.dev {
    reverse_proxy 127.0.0.1:8090
}

sms.sincap.dev {
    @sms path /send /status /pending /claim /api/realtime /api/collections/sms_devices/auth-with-password /api/collections/sms_senders/auth-with-password
    handle @sms {
        reverse_proxy 127.0.0.1:8090
    }
    respond 404
}

http://mqtt.sincap.dev {
    handle /.well-known/acme-challenge/* {
        root * /var/www/acme
        file_server
    }
    respond 404
}
EOF
chmod 0644 /etc/caddy/Caddyfile
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
systemctl enable --now caddy
systemctl reload caddy

install -d -m 0750 -o root -g mosquitto /etc/mosquitto/capr-tls
install -d -m 0755 /etc/letsencrypt/renewal-hooks/deploy
cat > /etc/letsencrypt/renewal-hooks/deploy/capr-mqtt <<'EOF'
#!/bin/sh
set -eu
[ "$RENEWED_LINEAGE" = /etc/letsencrypt/live/mqtt.sincap.dev ] || exit 0
install -m 0644 "$RENEWED_LINEAGE/fullchain.pem" /etc/mosquitto/capr-tls/fullchain.pem
install -m 0640 -o root -g mosquitto "$RENEWED_LINEAGE/privkey.pem" /etc/mosquitto/capr-tls/privkey.pem
systemctl reload-or-restart mosquitto
EOF
chmod 0755 /etc/letsencrypt/renewal-hooks/deploy/capr-mqtt

certbot certonly --non-interactive --agree-tos --email "$email" \
    --webroot -w /var/www/acme --cert-name mqtt.sincap.dev -d mqtt.sincap.dev --keep-until-expiring
install -m 0644 /etc/letsencrypt/live/mqtt.sincap.dev/fullchain.pem /etc/mosquitto/capr-tls/fullchain.pem
install -m 0640 -o root -g mosquitto /etc/letsencrypt/live/mqtt.sincap.dev/privkey.pem /etc/mosquitto/capr-tls/privkey.pem

if [[ ! -e /etc/mosquitto/capr-passwords ]]; then
    printf '%s:%s\n' "$mqtt_user" "$mqtt_password" > "$work/passwords"
    mosquitto_passwd -U "$work/passwords"
    install -m 0640 -o root -g mosquitto "$work/passwords" /etc/mosquitto/capr-passwords
fi
acl=/etc/mosquitto/capr-acl
[[ -e "$acl" ]] || acl=/dev/null
awk -v publisher="$mqtt_user" '
    $1 == "user" {
        shared = ($2 == publisher)
        if (shared && !found) {
            found = 1
            print
            print "topic write #"
            next
        }
    }
    shared && $1 == "topic" && $2 == "write" { next }
    { print }
    END {
        if (!found) {
            print "user " publisher
            print "topic write #"
        }
    }
' "$acl" > "$work/acl"
install -m 0640 -o root -g mosquitto "$work/acl" /etc/mosquitto/capr-acl

cat > /etc/mosquitto/conf.d/capr.conf <<'EOF'
allow_anonymous false
password_file /etc/mosquitto/capr-passwords
acl_file /etc/mosquitto/capr-acl

listener 1883 127.0.0.1

listener 8883
certfile /etc/mosquitto/capr-tls/fullchain.pem
keyfile /etc/mosquitto/capr-tls/privkey.pem
EOF
chmod 0644 /etc/mosquitto/conf.d/capr.conf

systemctl daemon-reload
systemctl enable --now certbot.timer mosquitto pocketbase
systemctl restart mosquitto pocketbase

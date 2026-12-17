#!/usr/bin/env bash
# Run on the approved Ubuntu VM, from a reviewed checkout. Creates no Azure resources.
set -euo pipefail
[[ $EUID == 0 ]] || { echo 'Run bootstrap as root.' >&2; exit 1; }
# Ubuntu supplies this file on the target host.
# shellcheck source=/dev/null
source /etc/os-release
[[ $ID == ubuntu && $VERSION_ID == 24.04 ]] || { echo 'Expected Ubuntu 24.04.' >&2; exit 1; }
source_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" >/dev/null && pwd)

apt-get update
apt-get install -y ca-certificates curl unattended-upgrades
cat > /etc/apt/apt.conf.d/20auto-upgrades <<'CONFIG'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
Unattended-Upgrade::Automatic-Reboot "false";
CONFIG
install -m 0755 -d /etc/apt/keyrings
curl --fail --silent --show-error --proto '=https' \
  https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
chmod 0644 /etc/apt/keyrings/docker.asc
architecture=$(dpkg --print-architecture)
printf 'deb [arch=%s signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu noble stable\n' "$architecture" > /etc/apt/sources.list.d/docker.list
apt-get update
apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
systemctl enable --now docker

install -d -m 0750 /srv/yume /srv/yume/bin /srv/yume/data
install -d -m 0700 /etc/yume
install -d -o 1000 -g 1000 -m 0750 /srv/yume/data/uploads
install -m 0644 "$source_dir/compose.yaml" /srv/yume/compose.yaml
install -m 0750 "$source_dir/deploy.sh" /srv/yume/bin/deploy
install -m 0750 "$source_dir/backup.sh" /srv/yume/bin/backup
install -m 0644 "$source_dir/yume-backup.service" "$source_dir/yume-backup.timer" /etc/systemd/system/
systemctl daemon-reload
# The backup timer remains disabled until storage, identity and restore testing
# are approved and configured; bootstrap never creates paid cloud resources.
# Never overwrite an existing runtime file or create placeholder credentials.
if [[ ! -e /etc/yume/api.env ]]; then
  install -m 0600 /dev/null /etc/yume/api.env
fi

# Buffer short spikes on a small VM. Swap is not additional physical RAM.
if [[ -z $(swapon --noheadings --show=NAME) && ! -e /swapfile-yume ]]; then
  fallocate -l 1G /swapfile-yume
  chmod 0600 /swapfile-yume
  mkswap /swapfile-yume
  swapon /swapfile-yume
  printf '/swapfile-yume none swap sw 0 0\n' >> /etc/fstab
fi
printf '%s\n' 'Bootstrap complete. Populate api.env and the tunnel token privately before deploying.'

#!/usr/bin/env bash
# Requires AzCopy and a VM managed identity scoped to the private backup container.
set -euo pipefail
umask 077
container=${BACKUP_CONTAINER_URL:?Set a private HTTPS Blob container URL}
[[ $container =~ ^https://[a-z0-9]+\.blob\.core\.windows\.net/[a-z0-9-]+$ ]] || {
  echo 'Use a container URL without a SAS token or query string.' >&2; exit 1;
}
command -v azcopy >/dev/null || { echo 'Install the reviewed AzCopy binary first.' >&2; exit 1; }
temporary=$(mktemp -d)
trap 'rm -rf -- "$temporary"' EXIT
stamp=$(date -u +%Y%m%dT%H%M%SZ)
archive=$temporary/uploads-$stamp.tar.gz
tar -C /srv/yume/data/uploads -czf "$archive" .
(cd "$temporary" && sha256sum "uploads-$stamp.tar.gz" > "uploads-$stamp.tar.gz.sha256")
export AZCOPY_AUTO_LOGIN_TYPE=MSI
export AZCOPY_CONCURRENCY_VALUE=1
export AZCOPY_BUFFER_GB=0.05
export AZCOPY_LOG_LOCATION=$temporary/logs
export AZCOPY_JOB_PLAN_LOCATION=$temporary/plans
azcopy copy "$archive" "$container/uploads-$stamp.tar.gz" --overwrite=false --output-level=essential
azcopy copy "$archive.sha256" "$container/uploads-$stamp.tar.gz.sha256" --overwrite=false --output-level=essential
echo 'Upload archive and checksum copied to the private backup container.'

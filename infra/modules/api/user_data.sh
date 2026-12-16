#!/bin/bash
set -euo pipefail

device=/dev/xvdf
until [ -e "$device" ]; do sleep 2; done
blkid "$device" >/dev/null || mkfs -t xfs "$device"

mkdir -p ${data_path}
echo "UUID=$(blkid -s UUID -o value "$device") ${data_path} xfs defaults,nofail 0 2" >>/etc/fstab
mount ${data_path}
chown ${uid}:${uid} ${data_path}

mkdir -p /etc/systemd/system/ecs.service.d
printf '[Unit]\nRequiresMountsFor=${data_path}\n' >/etc/systemd/system/ecs.service.d/data.conf
systemctl daemon-reload

echo "ECS_CLUSTER=${cluster}" >>/etc/ecs/ecs.config

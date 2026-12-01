#!/bin/bash
# Probe authenticated routes one by one; after each, check if the error log grew.
VPS_SCRIPT=/home/z/my-project/scripts/vps.py
probe() {
  python3 $VPS_SCRIPT run "
L1=\$(wc -l < /root/.pm2/logs/shopflow-error.log)
curl -s -b /tmp/probe.jar -o /dev/null -w '%{http_code}' \"$1\"
sleep 1
L2=\$(wc -l < /root/.pm2/logs/shopflow-error.log)
echo \" -> $2 http=\$?logdelta=\$((L2-L1))\"
"
}
python3 $VPS_SCRIPT run "curl -s -c /tmp/probe.jar -X POST http://127.0.0.1:3002/api/auth/admin/login -H 'Content-Type: application/json' -d '{\"email\":\"boss@shopflow.dev\",\"password\":\"FlowBoss#2026-vR7\"}' -o /dev/null; echo admin-login:\$?"
for u in /api/admin/overview /api/admin/users /api/admin/shops /api/admin/gateways /api/admin/payouts /api/admin/events /api/admin/data /api/admin/orders; do
  probe "http://127.0.0.1:3002$u" "$u"
done
python3 $VPS_SCRIPT run "curl -s -c /tmp/probe2.jar -X POST http://127.0.0.1:3002/api/auth/login -H 'Content-Type: application/json' -d '{\"email\":\"owner@shopflow.demo\",\"password\":\"demo1234\"}' -o /dev/null; echo owner-login:\$?"
for u in /api/shop/earnings /api/shop/payment-methods /api/shop/gateways /api/shop/payout-methods; do
  probe "http://127.0.0.1:3002$u" "$u"
done

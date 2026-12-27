#!/bin/bash
# Players on networks of their own, on one Linux machine, as root:
#   tools/apart.sh [guests] [computers] [minutes] [speed]
# The host sits at home behind a router that lets nobody in until the game asks it to (miniupnpd).
# The guests are out on "the internet". One in fifty packets is lost. On the way the cable of one guest is
# pulled out, another's computer goes to sleep, and the last one's needs a quarter more time than there is.
# Needs: iproute2 iptables nftables miniupnpd python3. With the kernel's netem, packets also take 60 to 100 ms.
set -e
cd "$(dirname "$0")/.."
GUESTS=${1:-3} COMPUTERS=${2:-4} MINUTES=${3:-60} SPEED=${4:-10}
DIR=$(mktemp -d); LOG=${LOG:-shots/apart}; mkdir -p "$LOG"
NAMES=(Bo Cy Di Ed Flo Gus Hal)
clean() { kill $(jobs -p) 2>/dev/null || true; kill "$(cat "$DIR/upnpd.pid" 2>/dev/null)" 2>/dev/null || true; for n in og-host og-router og-net $(seq -f 'og-g%g' 1 7); do ip netns del $n 2>/dev/null || true; done; rm -rf "$DIR"; }
trap clean EXIT
in_() { local n=$1; shift; ip netns exec "og-$n" "$@"; }
for n in host router net $(seq -f 'g%g' 1 "$GUESTS"); do ip netns add "og-$n"; in_ $n ip link set lo up; done
in_ net ip link add name hub type bridge; in_ net ip addr add 5.5.5.9/24 dev hub; in_ net ip link set hub up
# wire <a> <card> <address> <b> <card>
wire() { ip link add name "$2" netns "og-$1" type veth peer name "$5" netns "og-$4"; in_ "$1" ip addr add "$3" dev "$2"; in_ "$1" ip link set "$2" up; in_ "$4" ip link set "$5" up; }
wire host home 192.168.7.20/24 router lan; in_ router ip addr add 192.168.7.1/24 dev lan
in_ host ip route add default via 192.168.7.1
wire router wan 5.5.5.1/24 net r0; in_ net ip link set r0 master hub
in_ router sysctl -qw net.ipv4.ip_forward=1
for i in $(seq 1 "$GUESTS"); do
  wire "g$i" card "5.5.5.$((10 + i))/24" net "p$i"; in_ net ip link set "p$i" master hub
  in_ "g$i" iptables -A INPUT -i card -m statistic --mode random --probability 0.02 -j DROP
  in_ "g$i" tc qdisc add dev card root netem delay 80ms 20ms 2>/dev/null && in_ net tc qdisc add dev "p$i" root netem delay 80ms 20ms || NETEM=no
done
echo "Extra delay: ${NETEM:-yes}"
in_ router nft -f - <<X
table inet filter {
  chain forward { type filter hook forward priority 0; policy drop; ct state established,related accept; iifname lan accept; jump miniupnpd; }
  chain miniupnpd {}
  chain prerouting { type nat hook prerouting priority -100; jump prerouting_miniupnpd; }
  chain postrouting { type nat hook postrouting priority 100; oifname wan masquerade; }
  chain prerouting_miniupnpd {}
  chain postrouting_miniupnpd {}
}
X
cat > "$DIR/upnpd.conf" <<X
ext_ifname=wan
listening_ip=lan
port=0
enable_natpmp=${PMP:-no}
enable_upnp=yes
min_lifetime=120
max_lifetime=86400
secure_mode=yes
upnp_table_name=filter
upnp_nat_table_name=filter
upnp_forward_chain=miniupnpd
upnp_nat_chain=prerouting_miniupnpd
upnp_nat_postrouting_chain=postrouting_miniupnpd
uuid=00000000-0000-0000-0000-000000000001
allow 1024-65535 192.168.7.0/24 1024-65535
deny 0-65535 0.0.0.0/0 0-65535
X
in_ router miniupnpd -f "$DIR/upnpd.conf" -P "$DIR/upnpd.pid"
curl_() { in_ g1 curl -s -o /dev/null -m 2 http://5.5.5.1:47624/; }
curl_ && { echo 'The router lets people in before it was asked'; exit 1; }

TSX=node_modules/.bin/tsx
WAY=1 in_ host $TSX tools/apart.ts host "$GUESTS" "$COMPUTERS" "$MINUTES" "$SPEED" > "$LOG/host.txt" 2>&1 & HOST=$!
for _ in $(seq 60); do grep -q 'way in' "$LOG/host.txt" && break; sleep 0.5; done
for i in $(seq 1 "$GUESTS"); do
  WORK=0; [ "$i" = "$GUESTS" ] && WORK=$((125 / SPEED))
  in_ "g$i" node --import tsx tools/apart.ts join 5.5.5.1 "${NAMES[$((i - 1))]}" $WORK > "$LOG/${NAMES[$((i - 1))]}.txt" 2>&1 & PID[$i]=$!
done
PART=$((MINUTES * 60 / SPEED / 8 + 2))
sleep $PART
# Longer than the fifteen seconds (of the match's own clock) after which a silent guest is given to a computer.
echo "Pulling the cable of ${NAMES[0]}"; in_ g1 ip link set card down; sleep $((25 / SPEED + 2)); in_ g1 ip link set card up
if [ "$GUESTS" -gt 2 ]; then sleep $PART; echo "${NAMES[1]} goes to sleep"; P=$(ip netns pids og-g2); kill -STOP $P; in_ g2 ip link set card down; sleep $((240 / SPEED + 2)); in_ g2 ip link set card up; kill -CONT $P; fi
CODE=0; wait $HOST || CODE=$?
cat "$LOG"/*.txt
sleep 1; curl_ && { echo 'The router still lets people in afterwards'; CODE=1; }
exit $CODE

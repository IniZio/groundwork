### Slow network

**Read the route before naming a cause.** One slow `curl` does not show that the service is slow. A default route through a slow VPN exit node gives the same symptom, and `ip route get` shows it.

1. Resolve the slow host (`getent hosts <host>`) and run `ip route get <ip>`. Note the interface and gateway. A `tun`, `wg` or other VPN interface on the default route is the first suspect.
2. Time the slow destination and one unrelated destination, three samples each: `curl -o /dev/null -s -w '%{time_connect} %{time_total}\n' <url>`. One sample proves nothing.
3. If both are slow, the cause is on this host or its route, not the service. If only one is slow, compare their routes before blaming the service.
4. Check the service's status page only after steps 1 to 3.

**Reply:** the route for each destination, the timings, and the cause named with that evidence, or "unconfirmed" and the check still to run.

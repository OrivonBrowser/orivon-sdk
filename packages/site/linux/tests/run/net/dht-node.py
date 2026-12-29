#!/usr/bin/env python3
# dht-node.py boot|seed|fetch <address> <port> [torrent folder boot_port]: a libtorrent node of this computer for dht.mjs.
# `boot` is the DHT node the others start from; `seed` and `fetch` share a torrent found through it, with no tracker.
# Every line it prints starts with the time in milliseconds. It ends by itself after ten minutes.
import hashlib, os, sys, time
import libtorrent as lt

role, address, port = sys.argv[1], sys.argv[2], int(sys.argv[3])
settings = {
    'listen_interfaces': f'{address}:{port}', 'enable_lsd': False, 'enable_upnp': False, 'enable_natpmp': False,
    'dht_restrict_routing_ips': False, 'dht_restrict_search_ips': False, 'dht_ignore_dark_internet': False,
    'dht_bootstrap_nodes': '' if role == 'boot' else f'{address}:{sys.argv[6]}',
    'alert_mask': lt.alert.category_t.dht_notification | lt.alert.category_t.status_notification |
                  lt.alert.category_t.peer_notification,
}
session = lt.session(settings)


def say(text):
    print(int(time.time() * 1000), text, flush=True)


torrent = None
if role != 'boot':
    info = lt.torrent_info(sys.argv[4])
    params = lt.add_torrent_params()
    params.ti, params.save_path = info, sys.argv[5]
    torrent = session.add_torrent(params)
say('up')
done = connected = False
for _ in range(12000):
    for alert in session.pop_alerts():
        name = type(alert).__name__
        if name in ('dht_announce_alert', 'dht_get_peers_alert', 'peer_connect_alert', 'incoming_connection_alert'):
            say(f'{name}: {alert.message()}')
    if torrent is not None:
        status = torrent.status()
        if status.num_peers > 0 and not connected:
            connected = True
            say('peer')
        if role == 'fetch' and status.is_seeding and not done:
            done = True
            session.pause()
            time.sleep(1)
            with open(os.path.join(sys.argv[5], 'data.bin'), 'rb') as whole:
                say('whole ' + hashlib.sha256(whole.read()).hexdigest())
    time.sleep(0.05)

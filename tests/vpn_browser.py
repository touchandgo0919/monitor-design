"""Local integration test, run with Playwright for Node available and OpenSSL on PATH."""
import os
from pathlib import Path
import random
import ssl
import subprocess
import sys
import tempfile
import threading
import time

ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / 'monitor-backend'


def run(folder):
    sys.path.insert(0, str(BACKEND))
    os.environ.update(VPS_MONITOR_CONFIG=str(BACKEND / 'examples/config.example.json'),
                      VPS_PROBE_CONFIG=str(folder / 'absent.json'),
                      VPS_MONITOR_STATIC_DIR=str(ROOT / 'monitor-frontend/static'),
                      VPS_MONITOR_DB=str(folder / 'metrics.db'),
                      VPS_MONITOR_GEO_DIR=str(folder))
    (folder / 'networks.csv').write_text('network,province,city,isp,asn\n'
                                         '192.0.2.0/24,浙江,杭州,示例,AS64500\n'
                                         '198.51.100.0/24,上海,上海,示例,AS64501\n', encoding='utf-8')
    import server
    from test_vpn import event, batch, MB
    from vpn import record, init, STREAM

    server.home_admin = lambda token: 'ok' if token == 'local-fixture' else 'denied'
    now = int(time.time()) - 5
    db = server.db()
    with db:
        server.history.init(db)
        init(db)
        rows = [event(now, '198.51.100.44', 'zz', up=8192),
                event(now, '198.51.100.45', 'zz', kind='failed')]
        # Exercise non-empty chart buckets as well as gaps and page boundaries.
        rng = random.Random(42)
        buckets = list(range(1, 144)) + rng.sample(range(1, 144), 19)
        rng.shuffle(buckets)
        for i in range(1, 55):
            address = '192.0.2.%d' % i
            rows.append(event(now, address, up=1024*i, down=128*1024))
            for _ in range(3):
                minutes = 10 * buckets.pop()
                rows.append(event(now-minutes*60, address, up=i*MB//24, down=i*MB//4))
            if i % 3 == 0:
                rows.append(event(now-86400, address, up=i*MB, down=MB))
        rows.extend(event(now-i*600, '198.51.100.9', 'zz', up=16384,
                          down=1024*rng.randint(24, 380)) for i in range(144))
        for i in range(30):
            address = '192.0.2.11' if i >= 12 else '192.0.2.54'
            t = now-60*i
            rows.extend(event(t, address, line, 0, 0, 'probe') for line in ('tt', 'zz'))
            db.execute('INSERT INTO vpn_egress VALUES(?,?,?)', (t//60*60, 'macbook', address))
            if i < 12:
                db.execute('INSERT INTO vpn_egress VALUES(?,?,?)', (t//60*60, 'mac-mini', address))
        for i in range(0, len(rows), 200):
            record(db, STREAM, batch(now, rows[i:i+200], ident=i+1), now)
        record(db, 'oracle-amd-1', batch(now, rows=[
            event(now, '2001:db8::12', 'tt', 0, 0, 'auth', 'tcp')]), now)
        record(db, 'bandwagon', batch(now-60, counters=[['hy2', 1, 100, 200]]), now)
        gateway = batch(now, counters=[['hy2', 1, 200, 500]], ident=2)
        gateway['flags'] = ['xray_off']
        record(db, 'bandwagon', gateway, now)
    db.close()
    key, cert = folder / 'key.pem', folder / 'cert.pem'
    subprocess.run(['openssl', 'req', '-newkey', 'rsa:2048', '-nodes', '-x509', '-days', '1',
                    '-subj', '/CN=localhost', '-keyout', key, '-out', cert],
                   check=True, capture_output=True)
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(cert, key)
    with server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler) as httpd:
        httpd.socket = context.wrap_socket(httpd.socket, server_side=True)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        try:
            subprocess.run(['node', Path(__file__).with_suffix('.cjs'),
                            str(httpd.server_address[1])], check=True, timeout=100)
        finally:
            httpd.shutdown()


if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as tmp:
        run(Path(tmp))

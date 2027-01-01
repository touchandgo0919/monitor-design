"""Exercise the pre-egress SQLite schema with two lines and 30 days of synthetic samples."""
import sqlite3
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'monitor-backend'))
import vpn
from vpn_geo import Geography

END = 1798801200
ADDRESS = '192.0.2.11'
MINUTES = 30 * 1440


def check(con, folder):
    con.execute('PRAGMA journal_mode=WAL')
    con.executescript("""
        CREATE TABLE vpn_use(
            t INTEGER, line TEXT, ip TEXT, entry TEXT, kind TEXT, first INTEGER, last INTEGER,
            up INTEGER, down INTEGER, n INTEGER,
            PRIMARY KEY(t,line,ip,entry,kind)) WITHOUT ROWID;
        CREATE TABLE vpn_notes(ip TEXT PRIMARY KEY, known INTEGER, note TEXT, updated INTEGER);
    """)
    with con:
        con.execute("INSERT INTO vpn_notes VALUES(?,1,'fixture',?)", (ADDRESS, END))
        for line in ('tt', 'zz'):
            con.executemany('INSERT INTO vpn_use VALUES(?,?,?,?,?,?,?,?,?,?)',
                            ((t, line, ADDRESS, 'ali', kind, t-1, t, up, 0, 1)
                             for t in range(END, END-60*MINUTES, -60)
                             for kind, up in [('probe', 0), ('observed', 4096)]))

    vpn.init(con)
    vpn.init(con)
    assert con.execute('SELECT count(*),sum(up) FROM vpn_use').fetchone() == (
        4*MINUTES, 2*MINUTES*4096)
    assert con.execute('SELECT known,note FROM vpn_notes').fetchone() == (1, 'fixture')
    assert con.execute('SELECT count(*) FROM vpn_egress').fetchone()[0] == 0
    with con:
        con.executemany('INSERT INTO vpn_egress VALUES(?,?,?)',
                        ((END-i*60, node, ADDRESS) for node in ('macbook', 'mac-mini')
                         for i in range(MINUTES)))
    geo = Geography(folder)
    print('Migration OK. SQLite', sqlite3.sqlite_version)
    for window, n in [('1h', 60), ('24h', 1440), ('7d', 10080), ('30d', MINUTES)]:
        start = time.monotonic()
        info = vpn.report(con, window, END, geo)
        elapsed = time.monotonic()-start
        print('%s report %.3fs' % (window, elapsed))
        assert len(info['devices']) == 2
        for device in info['devices'].values():
            assert device['addresses'][0]['minutes'] == n
            assert device['comparisons'] == n-1 and not device['changes']
        assert len(info['rows']) == 4
        assert all(row['known'] and row['note'] == 'fixture' and len(row['peers']) == 2
                   for row in info['rows'])
        assert all(line['ali']['up'] == 4096*n for line in info['lines'].values())


if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as root:
        db = sqlite3.connect(Path(root) / 'old.db')
        try:
            check(db, root)
        finally:
            db.close()

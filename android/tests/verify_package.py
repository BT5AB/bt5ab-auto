"""Verify that the signed APK contains the tested modules, and no private inputs."""
from pathlib import Path
from zipfile import ZipFile
import sys
root=Path(__file__).resolve().parents[1]
out=Path(sys.argv[1])
with ZipFile(out/'BT5AB-Team.apk') as z:
    assert z.testzip() is None
    blobs=[z.read(i) for i in z.namelist()]
    assert all(x in z.namelist() for x in ['classes.dex','AndroidManifest.xml','assets/index.html'])
    assert set(i for i in z.namelist() if i.startswith('assets/'))=={'assets/'+p.name for p in (root/'assets').iterdir()}
    for keyfile in ['BT5AB-owner.txt','signing-password.txt','team.p12']:
        path=out/keyfile
        if path.exists():
            assert not any(path.read_bytes().strip() in data for data in blobs)
    for p in (root/'assets').iterdir():assert z.read('assets/'+p.name)==p.read_bytes()
    print('Verified package contents and excluded local credentials')

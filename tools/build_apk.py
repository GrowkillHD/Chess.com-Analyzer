#!/usr/bin/env python3
"""
build_apk.py - package the web app (web/) into an installable, signed Android APK.

Chess.com Game Analyzer - Copyright (c) 2026 GrowkillHD - GPL-3.0 (see LICENSE / NOTICE.md)

What it does (pure Python, no Android SDK needed):
  1. takes the prebuilt WebView shell from android-shell/ (manifest, dex, resources)
  2. patches the binary manifest: versionName / versionCode / app label / debuggable=false
  3. puts everything in web/ (plus NOTICE.md) into the APK as assets/
  4. writes a 4-byte aligned ZIP (resources.arsc stored + aligned, required for Android 11+)
  5. signs it with APK signature scheme v1 (JAR) AND v2, using YOUR keystore

Why it matters for updates: Android only installs a new APK over an installed one when
  - the package name is identical,
  - versionCode is HIGHER than the installed one (derived from versionName here), and
  - it is signed with the SAME key.  -> always reuse the same keystore for every release.

Usage:
  pip install cryptography
  keytool -genkeypair -v -storetype PKCS12 -keystore release.p12 -alias release \
          -keyalg RSA -keysize 2048 -validity 36500 -dname "CN=Your Name"
  KEYSTORE_PASSWORD=secret python3 tools/build_apk.py --keystore release.p12 --alias release
  python3 tools/build_apk.py --verify dist/Chess.com_game_analyzer_v.1.0.0.apk
"""
import argparse
import base64
import hashlib
import io
import os
import re
import struct
import sys
import zipfile
from pathlib import Path

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding
from cryptography.hazmat.primitives.serialization import pkcs7, pkcs12

ROOT = Path(__file__).resolve().parent.parent
FIXED_TIME = (1981, 1, 1, 0, 0, 0)          # fixed timestamps -> reproducible builds
APP_LABEL = "Chess.com Game Analyzer"
DEFAULT_OUT_NAME = "Chess.com_game_analyzer_v.{ver}.apk"


# ----------------------------------------------------------------------------------------------
# Binary AndroidManifest.xml patching
# ----------------------------------------------------------------------------------------------
def patch_manifest(data, version_name, version_code, label, debuggable=False):
    assert struct.unpack_from("<H", data, 0)[0] == 0x0003, "not a binary XML file"
    sp = 8
    ctype, _hs, csize = struct.unpack_from("<HHI", data, sp)
    assert ctype == 0x0001, "string pool expected"
    sc, stc, flags, sstart, _ = struct.unpack_from("<IIIII", data, sp + 8)
    assert not (flags & 0x100) and stc == 0, "unsupported string pool"
    offs = struct.unpack_from("<%dI" % sc, data, sp + 28)
    strs = []
    for o in offs:
        p = sp + sstart + o
        n = struct.unpack_from("<H", data, p)[0]
        strs.append(data[p + 2:p + 2 + n * 2].decode("utf-16le"))

    # locate attributes by walking the chunks that follow the string pool
    rest_start = sp + csize
    targets = {}
    p = rest_start
    while p < len(data):
        t, _h, sz = struct.unpack_from("<HHI", data, p)
        if t == 0x0102:
            name = strs[struct.unpack_from("<i", data, p + 20)[0]]
            ac = struct.unpack_from("<H", data, p + 28)[0]
            ap = p + 36
            for _ in range(ac):
                _ns, an, _raw, _sz, _r0, _typ, _val = struct.unpack_from("<iiiHBBI", data, ap)
                targets[(name, strs[an])] = ap
                ap += 20
        p += sz

    buf = bytearray(data[rest_start:])
    shift = rest_start

    def at(key):
        return targets[key] - shift

    # string attributes -> edit the referenced pool string
    for key, value in ((("manifest", "versionName"), version_name), (("application", "label"), label)):
        idx = struct.unpack_from("<i", buf, at(key) + 8)[0]
        strs[idx] = value
    # integer attributes
    struct.pack_into("<I", buf, at(("manifest", "versionCode")) + 16, version_code)
    struct.pack_into("<I", buf, at(("application", "debuggable")) + 16, 0xFFFFFFFF if debuggable else 0)

    # rebuild the string pool
    blob = b""
    new_offs = []
    for s in strs:
        new_offs.append(len(blob))
        assert len(s) < 0x7FFF
        blob += struct.pack("<H", len(s)) + s.encode("utf-16le") + b"\x00\x00"
    blob += b"\x00" * (-len(blob) % 4)
    hdr_len = 28 + 4 * sc
    pool = struct.pack("<HHI", 0x0001, 28, hdr_len + len(blob))
    pool += struct.pack("<IIIII", sc, 0, 0, hdr_len, 0)
    pool += struct.pack("<%dI" % sc, *new_offs) + blob
    body = pool + bytes(buf)
    return struct.pack("<HHI", 0x0003, 8, 8 + len(body)) + body


# ----------------------------------------------------------------------------------------------
# JAR (v1) signature
# ----------------------------------------------------------------------------------------------
def _wrap(line):
    """Manifest lines are limited to 72 bytes; continuation lines start with one space."""
    raw = line.encode("utf-8")
    out, first = [], True
    while raw:
        n = 72 if first else 71
        out.append((b"" if first else b" ") + raw[:n])
        raw, first = raw[n:], False
    return b"\r\n".join(out) + b"\r\n"


def _b64sha256(b):
    return base64.b64encode(hashlib.sha256(b).digest()).decode()


def v1_files(entries, key, cert):
    sections, order = {}, []
    for name, data in entries:
        sections[name] = _wrap("Name: " + name) + _wrap("SHA-256-Digest: " + _b64sha256(data)) + b"\r\n"
        order.append(name)
    mf = _wrap("Manifest-Version: 1.0") + _wrap("Created-By: Chess.com Game Analyzer build_apk.py") + b"\r\n"
    mf += b"".join(sections[n] for n in order)
    sf = (_wrap("Signature-Version: 1.0") + _wrap("Created-By: Chess.com Game Analyzer build_apk.py")
          + _wrap("SHA-256-Digest-Manifest: " + _b64sha256(mf)) + _wrap("X-Android-APK-Signed: 2") + b"\r\n")
    for n in order:
        sf += _wrap("Name: " + n) + _wrap("SHA-256-Digest: " + _b64sha256(sections[n])) + b"\r\n"
    rsa = (pkcs7.PKCS7SignatureBuilder().set_data(sf)
           .add_signer(cert, key, hashes.SHA256())
           .sign(serialization.Encoding.DER, [pkcs7.PKCS7Options.DetachedSignature, pkcs7.PKCS7Options.Binary]))
    return mf, sf, rsa


# ----------------------------------------------------------------------------------------------
# ZIP writing with 4-byte alignment
# ----------------------------------------------------------------------------------------------
def write_zip(entries):
    """entries: list of (name, bytes, stored: bool)."""
    bio = io.BytesIO()
    with zipfile.ZipFile(bio, "w") as zf:
        for name, data, stored in entries:
            zi = zipfile.ZipInfo(name, FIXED_TIME)
            zi.external_attr = 0o644 << 16
            if stored:
                zi.compress_type = zipfile.ZIP_STORED
                need = -(bio.tell() + 30 + len(name.encode())) % 4
                if need:
                    pad = need + 4
                    zi.extra = struct.pack("<HH", 0xD935, pad - 4) + b"\x00" * (pad - 4)
                zf.writestr(zi, data, compress_type=zipfile.ZIP_STORED)
            else:
                zi.compress_type = zipfile.ZIP_DEFLATED
                zf.writestr(zi, data, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
    return bio.getvalue()


# ----------------------------------------------------------------------------------------------
# APK Signature Scheme v2
# ----------------------------------------------------------------------------------------------
V2_ID = 0x7109871A
PAD_ID = 0x42726577
ALGO_RSA_PKCS1_SHA256 = 0x0103


def lp(b):
    return struct.pack("<I", len(b)) + b


def split_zip(z):
    eocd = z.rfind(b"PK\x05\x06")
    assert eocd >= 0
    cd_size, cd_off = struct.unpack_from("<II", z, eocd + 12)
    return z[:cd_off], z[cd_off:eocd], z[eocd:], cd_off


def content_digest(entries_part, cd_part, eocd_part):
    digests = []
    for sec in (entries_part, cd_part, eocd_part):
        for i in range(0, len(sec), 1 << 20):
            chunk = sec[i:i + (1 << 20)]
            digests.append(hashlib.sha256(b"\xa5" + struct.pack("<I", len(chunk)) + chunk).digest())
    return hashlib.sha256(b"\x5a" + struct.pack("<I", len(digests)) + b"".join(digests)).digest()


def v2_sign(zip_bytes, key, cert):
    entries_part, cd_part, eocd_part, cd_off = split_zip(zip_bytes)
    digest = content_digest(entries_part, cd_part, eocd_part)
    cert_der = cert.public_bytes(serialization.Encoding.DER)
    pub_der = cert.public_key().public_bytes(serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo)
    signed_data = (lp(lp(struct.pack("<I", ALGO_RSA_PKCS1_SHA256) + lp(digest)))
                   + lp(lp(cert_der)) + lp(b""))
    sig = key.sign(signed_data, padding.PKCS1v15(), hashes.SHA256())
    signer = lp(signed_data) + lp(lp(struct.pack("<I", ALGO_RSA_PKCS1_SHA256) + lp(sig))) + lp(pub_der)
    v2_value = lp(lp(signer))
    pairs = struct.pack("<QI", 4 + len(v2_value), V2_ID) + v2_value
    base = 8 + len(pairs) + 8 + 16
    if base % 4096:
        pad_len = (-(base + 12)) % 4096
        pairs += struct.pack("<QI", 4 + pad_len, PAD_ID) + b"\x00" * pad_len
    size = len(pairs) + 8 + 16
    block = struct.pack("<Q", size) + pairs + struct.pack("<Q", size) + b"APK Sig Block 42"
    new_eocd = bytearray(eocd_part)
    struct.pack_into("<I", new_eocd, 16, cd_off + len(block))
    return entries_part + block + cd_part + bytes(new_eocd)


def v2_verify(apk_bytes):
    """Independent check of the v2 block: structure, content digest and RSA signature."""
    eocd = apk_bytes.rfind(b"PK\x05\x06")
    cd_off = struct.unpack_from("<I", apk_bytes, eocd + 16)[0]
    assert apk_bytes[cd_off - 16:cd_off] == b"APK Sig Block 42", "no signing block"
    size2 = struct.unpack_from("<Q", apk_bytes, cd_off - 24)[0]
    block_start = cd_off - size2 - 8
    assert struct.unpack_from("<Q", apk_bytes, block_start)[0] == size2, "block size mismatch"
    p, end, v2 = block_start + 8, cd_off - 24, None
    while p < end:
        ln, pid = struct.unpack_from("<QI", apk_bytes, p)
        if pid == V2_ID:
            v2 = apk_bytes[p + 12:p + 8 + ln]
        p += 8 + ln
    assert v2 is not None, "no v2 pair"
    r = lambda b, o: (struct.unpack_from("<I", b, o)[0], o + 4)
    n, o = r(v2, 0)                           # signers
    sl, o = r(v2, o)                          # signer
    signer = v2[o:o + sl]
    n, o = r(signer, 0); signed_data = signer[o:o + n]; o += n
    n, o2 = r(signer, o); sigs = signer[o2:o2 + n]; o = o2 + n
    n, o2 = r(signer, o); pub = signer[o2:o2 + n]
    # signature
    _, q = r(sigs, 0); algo, q = r(sigs, q); sn, q = r(sigs, q); sig = sigs[q:q + sn]
    assert algo == ALGO_RSA_PKCS1_SHA256
    serialization.load_der_public_key(pub).verify(sig, signed_data, padding.PKCS1v15(), hashes.SHA256())
    # digest
    n, q = r(signed_data, 0); dig = signed_data[q:q + n]
    _, a = r(dig, 0); _, a = r(dig, a); dl, a = r(dig, a); claimed = dig[a:a + dl]
    entries_part = apk_bytes[:block_start]
    cd_part = apk_bytes[cd_off:eocd]
    eocd_part = bytearray(apk_bytes[eocd:])
    struct.pack_into("<I", eocd_part, 16, block_start)
    assert content_digest(entries_part, cd_part, bytes(eocd_part)) == claimed, "v2 digest mismatch"
    return True


# ----------------------------------------------------------------------------------------------
def version_code_from(name):
    m = re.match(r"^(\d+)\.(\d+)\.(\d+)", name)
    if not m:
        sys.exit("version must look like 1.2.3")
    a, b, c = map(int, m.groups())
    return a * 10000 + b * 100 + c


def read_web_version():
    html = (ROOT / "web" / "index.html").read_text(encoding="utf-8")
    return re.search(r'<meta name="app-version" content="([^"]+)"', html).group(1)


def collect_assets():
    files = []
    web = ROOT / "web"
    for p in sorted(web.rglob("*")):
        if p.is_file():
            files.append(("assets/" + p.relative_to(web).as_posix(), p.read_bytes()))
    files.append(("assets/NOTICE.md", (ROOT / "NOTICE.md").read_bytes()))
    return files


def build(args):
    version = args.version_name or read_web_version()
    vcode = args.version_code or version_code_from(version)
    pw = (args.storepass or os.environ.get("KEYSTORE_PASSWORD", "")).encode()
    key, cert, _ = pkcs12.load_key_and_certificates(Path(args.keystore).read_bytes(), pw)
    if key is None:
        sys.exit("keystore has no private key (use a PKCS12 file; see usage)")

    shell = ROOT / "android-shell"
    manifest = patch_manifest((shell / "AndroidManifest.xml").read_bytes(), version, vcode, APP_LABEL, False)
    plain = [  # (name, data, stored)
        ("AndroidManifest.xml", manifest, False),
        ("META-INF/com/android/build/gradle/app-metadata.properties",
         (shell / "META-INF/com/android/build/gradle/app-metadata.properties").read_bytes(), False),
        ("classes.dex", (shell / "classes.dex").read_bytes(), True),
        ("classes2.dex", (shell / "classes2.dex").read_bytes(), True),
        ("resources.arsc", (shell / "resources.arsc").read_bytes(), True),   # must be stored + aligned (Android 11+)
        ("res/drawable/ic_app_icon.xml", (shell / "res/drawable/ic_app_icon.xml").read_bytes(), False),
    ] + [(n, d, False) for n, d in collect_assets()]

    mf, sf, rsa = v1_files([(n, d) for n, d, _ in plain], key, cert)
    signed = [("META-INF/MANIFEST.MF", mf, False), ("META-INF/CERT.SF", sf, False), ("META-INF/CERT.RSA", rsa, False)] + plain
    apk = v2_sign(write_zip(signed), key, cert)

    out = Path(args.out) if args.out else ROOT / "dist" / DEFAULT_OUT_NAME.format(ver=version)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_bytes(apk)
    verify(out)
    fp = hashlib.sha256(cert.public_bytes(serialization.Encoding.DER)).hexdigest()
    print("built %s  (versionName %s, versionCode %d, %d bytes)" % (out, version, vcode, len(apk)))
    print("signing certificate SHA-256: " + fp)
    print("sha256 of apk: " + hashlib.sha256(apk).hexdigest())


def verify(path):
    data = Path(path).read_bytes()
    zf = zipfile.ZipFile(io.BytesIO(data))
    for zi in zf.infolist():
        if zi.compress_type == zipfile.ZIP_STORED:
            assert (zi.header_offset + 30 + len(zi.filename.encode()) + len(zi.extra)) % 4 == 0, "unaligned " + zi.filename
    assert zf.testzip() is None
    v2_verify(data)
    print("verify OK: zip aligned, v2 signature + digest valid")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--keystore", help="PKCS12 keystore (.p12) holding your signing key")
    ap.add_argument("--alias", help="(unused for PKCS12 with a single key; kept for clarity)")
    ap.add_argument("--storepass", help="keystore password (or set env KEYSTORE_PASSWORD)")
    ap.add_argument("--version-name", help="default: <meta name=app-version> in web/index.html")
    ap.add_argument("--version-code", type=int, help="default: major*10000 + minor*100 + patch")
    ap.add_argument("--out", help="output .apk path")
    ap.add_argument("--verify", metavar="APK", help="only verify alignment + v2 signature of an APK")
    a = ap.parse_args()
    if a.verify:
        verify(a.verify)
    elif a.keystore:
        build(a)
    else:
        ap.error("--keystore is required (or use --verify)")

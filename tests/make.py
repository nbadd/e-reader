# Builds small test books in each format from one made-up story.
import os, struct, zipfile
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'books')
os.makedirs(OUT, exist_ok=True)

STORY = [
 ("The Tenth Light", ["The hangar lights came up one row at a time. Ilse Marrow counted them out of habit, and stopped at nine, because the tenth had a man standing under it.",
   "“You’re early,” said Captain Voss. He had not shaved, and he was holding her brother’s coat.",
   "Port Cinder was quiet at that hour. <i>Too quiet</i>, thought Ilse, and signed where Voss pointed. She was crew."]),
 ("Over the Pale", ["By midnight they were over the Pale, which lies south of Port Cinder. The salt ran white to every edge of the world.",
   "Juno Adair read the headings aloud. “Every pilot has a hushline story,” she told Ilse. “The good ones keep it to themselves.”"]),
 ("Old Lantern", ["Old Lantern stood east of Port Cinder, on a rock with iron bands around its waist.",
   "“Who keeps it lit?” Ilse asked. “Nobody,” said Juno. “Past the hushline, no radio works.”",
   "Voss said nothing. Juno had been married to Voss once, and he still wore the ring."]),
]
FILL = "The wind went on across the salt, and Ilse listened to it, and nobody spoke for a long while. "
def paras(i): return STORY[i][1] + [FILL * 3] * 14

PNG = bytes.fromhex('89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c4944415408d763f8cfc0000003010100c9fe92ef0000000049454e44ae426082')

import io
from PIL import Image
def art(c):
    b = io.BytesIO(); Image.new('RGB', (200, 300), c).save(b, 'PNG'); return b.getvalue()
def epub(name, ncx=False, drm=False, deflate=True):
    z = zipfile.ZipFile(f'{OUT}/{name}', 'w', zipfile.ZIP_DEFLATED if deflate else zipfile.ZIP_STORED)
    z.writestr('mimetype', 'application/epub+zip', zipfile.ZIP_STORED)
    z.writestr('META-INF/container.xml', '<?xml version="1.0"?><container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/book.opf"/></rootfiles></container>')
    if drm: z.writestr('META-INF/encryption.xml', '<encryption><EncryptedData><EncryptionMethod Algorithm="http://www.w3.org/2001/04/xmlenc#aes128-cbc"/></EncryptedData></encryption>')
    toc = ('<item id="n" href="toc.ncx" media-type="application/x-dtbncx+xml"/>' if ncx else '<item id="n" href="nav.xhtml" properties="nav" media-type="application/xhtml+xml"/>')
    z.writestr('OEBPS/book.opf', '<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:title>The Salt Road</dc:title><dc:creator>Test Author</dc:creator>' + ('<meta name="cover" content="cv"/>' if ncx else '') + '</metadata><manifest><item id="cv" href="img/front.png" media-type="image/png"' + ('' if ncx else ' properties="cover-image"') + '/>' + toc + ''.join(f'<item id="c{i}" href="text/ch%20{i}.xhtml" media-type="application/xhtml+xml"/>' for i in range(4)) + '</manifest><spine>' + ''.join(f'<itemref idref="c{i}"/>' for i in range(4)) + '</spine></package>')
    if ncx: z.writestr('OEBPS/toc.ncx', '<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/"><navMap>' + ''.join(f'<navPoint><navLabel><text>{STORY[i][0]}</text></navLabel><content src="text/ch%20{i}.xhtml#top"/></navPoint>' for i in range(3)) + '</navMap></ncx>')
    else: z.writestr('OEBPS/nav.xhtml', '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><ol>' + ''.join(f'<li><a href="text/ch%20{i}.xhtml">{STORY[i][0]}</a></li>' for i in range(3)) + '</ol></nav></body></html>')
    for i in range(3):
        pic = '<img src="../img/a.png" alt="map"/>' if i == 1 else ''
        ent = '&nbsp;' if i == 2 else ''   # breaks strict XML, as many real books do
        z.writestr(f'OEBPS/text/ch {i}.xhtml', f'<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title/></head><body><a id="top"/><h2>{STORY[i][0]}{ent}</h2>{pic}' + ''.join(f'<p>{p}</p>' for p in paras(i)) + '</body></html>')
    z.writestr('OEBPS/text/ch 3.xhtml', '<html xmlns="http://www.w3.org/1999/xhtml"><body><p>And that was the end of the night.</p></body></html>')
    z.writestr('OEBPS/img/a.png', PNG); z.writestr('OEBPS/img/front.png', art('teal' if ncx else 'orange'))
    z.close()

def pack_palmdoc(d):
    out, i = bytearray(), 0
    while i < len(d):
        best = 0
        for n in range(min(10, len(d) - i), 2, -1):
            at = d.rfind(d[i:i+n], max(0, i - 2047), i)
            if at >= 0: best, dist = n, i - at; break
        if best: out += struct.pack('>H', 0x8000 | dist << 3 | best - 3); i += best; continue
        c = d[i]
        if c == 32 and i + 1 < len(d) and 0x40 <= d[i+1] < 0x80: out.append(d[i+1] ^ 0x80); i += 2
        elif c == 0 or 9 <= c < 0x80: out.append(c); i += 1
        else:
            j = i
            while j < len(d) and j - i < 8 and not (9 <= d[j] < 0x80): j += 1
            out.append(j - i); out += d[i:j]; i = j
    return bytes(out)

def huff_tables():
    # 256 one-byte entries plus one nested entry, codes of 9 bits so both lookup tables are used.
    q = b''.join(struct.pack('>I', 0 << 8 | 9) for _ in range(256))
    lim = b''.join(struct.pack('>II', *( (0, 511) if n == 9 else (2**n - 1 if n < 9 else 0, 0))) for n in range(1, 33))
    huff = b'HUFF' + struct.pack('>III', 24, 24, 24 + 1024) + b'\0' * 8 + q + lim
    ents = [bytes([i]) for i in range(256)]
    body, offs = b'', []
    allents = [(e, 0x8000) for e in ents]
    def enc(bs):
        bits = ''.join(format(511 - b, '09b') for b in bs); bits += '1' * 0
        bits += '0' * (-len(bits) % 8); return int(bits, 2).to_bytes(len(bits) // 8, 'big') if bits else b''
    allents.append((enc(b'Ilse'), 0))
    for e, f in allents: offs.append(len(allents) * 2 + len(body)); body += struct.pack('>H', len(e) | f) + e
    cdic = b'CDIC' + struct.pack('>III', 16, len(allents), 9) + b''.join(struct.pack('>H', o) for o in offs) + body
    def pack(d):
        bits, i = [], 0
        while i < len(d):
            if d[i:i+4] == b'Ilse': bits.append(format(511 - 256, '09b')); i += 4
            else: bits.append(format(511 - d[i], '09b')); i += 1
        b = ''.join(bits); b += '0' * (-len(b) % 8)
        return int(b, 2).to_bytes(len(b) // 8, 'big')
    return huff, cdic, pack

def mobi(name, method=2, version=6, drm=0):
    if version == 8:
        text = ''.join(f'<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE html><html><head><title>x</title></head><body class="a"></body></html><h2>{STORY[i][0]}</h2>' + ('<img src="kindle:embed:0001?mime=image/png"/>' if i == 1 else '') + ''.join(f'<p class="b">{p}</p>' for p in paras(i)) for i in range(3))
    else:
        text = '<html><head><guide></guide></head><body>' + '<mbp:pagebreak/>'.join(f'<h2>{STORY[i][0]}</h2>' + ('<img recindex="00001"/>' if i == 1 else '') + ''.join(f'<p>{p}</p>' for p in paras(i)) for i in range(3)) + '</body></html>'
    body = text.encode(); flow = len(body)
    if version == 8: body += b'p{color:red}'
    chunks = [body[i:i+4096] for i in range(0, len(body), 4096)]
    extra = []
    if method == 17480: huff, cdic, pack = huff_tables()
    else: pack = pack_palmdoc if method == 2 else (lambda d: d)
    recs = [pack(c) + b'\x00' + b'\x01\x82' for c in chunks]  # flags 3: overlap byte, then one 2-byte index entry
    n = len(recs); at_huff = n + 1
    tail = [huff, cdic] if method == 17480 else []
    at_img = n + 1 + len(tail); tail.append(PNG); tail.append(art('purple'))
    at_fdst = n + 1 + len(tail)
    if version == 8: tail.append(b'FDST' + struct.pack('>IIIIII', 12, 2, 0, flow, flow, len(body)))
    h = bytearray(248)
    struct.pack_into('>HHIHHHH', h, 0, method, 0, len(body), n, 4096, drm, 0)
    h[16:20] = b'MOBI'; struct.pack_into('>IIII', h, 20, 232, 2, 65001, 1); struct.pack_into('>I', h, 36, version)
    struct.pack_into('>I', h, 108, at_img); struct.pack_into('>II', h, 112, at_huff, 2); struct.pack_into('>I', h, 128, 0x40)
    struct.pack_into('>I', h, 192, at_fdst if version == 8 else 0xffffffff); struct.pack_into('>H', h, 242, 3)
    a = b'Test Author'; exth = b'EXTH' + struct.pack('>II', 12 + 8 + len(a) + (12 if method != 1 else 0), 2 if method != 1 else 1) + (struct.pack('>III', 201, 12, 1) if method != 1 else b'') + struct.pack('>II', 100, 8 + len(a)) + a
    t = b'The Salt Road'; struct.pack_into('>II', h, 84, len(h) + len(exth), len(t))
    all_ = [bytes(h) + exth + t] + recs + tail
    head = b'The_Salt_Road'.ljust(32, b'\0') + b'\0' * 28 + b'BOOKMOBI' + b'\0' * 8 + struct.pack('>H', len(all_))
    pos = len(head) + 8 * len(all_) + 2; idx = b''
    for i, r in enumerate(all_): idx += struct.pack('>II', pos, i); pos += len(r)
    open(f'{OUT}/{name}', 'wb').write(head + idx + b'\0\0' + b''.join(all_))

epub('nav.epub'); epub('ncx.epub', ncx=True, deflate=False); epub('locked.epub', drm=True)
mobi('palmdoc.mobi'); mobi('plain.mobi', method=1); mobi('huff.mobi', method=17480); mobi('new.azw3', version=8); mobi('locked.mobi', drm=2)
open(f'{OUT}/fake.epub', 'wb').write(b'hello, not a book at all' * 10)

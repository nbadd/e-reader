// Turns an EPUB, MOBI or AZW3 file into { title, author, chapters: [{ title, blocks }], images }.
// A block is { k: 'p' | 'h' | 'img' | 'hr', s: [[text, style]], id }, where style is '', 'i', 'b' or 'bi'.
const BookFile = (() => {
  class BookError extends Error {}
  const LOCKED = 'This book is copy-protected, so only the shop’s own app can open it. Try a DRM-free copy.';
  const BROKEN = 'This file looks damaged or incomplete. Try downloading it again.';

  const decode = (bytes, enc = 'utf-8') => new TextDecoder(enc).decode(bytes);

  // ---------- Text extraction shared by every format ----------
  const BLOCKS = new Set('p div section article aside header footer main body blockquote li ul ol dl dt dd h1 h2 h3 h4 h5 h6 table tr figure figcaption pre center address nav'.split(' '));
  const SKIP = new Set('head script style title meta link guide'.split(' '));

  function parseMarkup(text, preferXml) {
    if (preferXml) {
      const doc = new DOMParser().parseFromString(text, 'application/xhtml+xml');
      if (!doc.getElementsByTagName('parsererror').length) return doc;
    }
    // Empty XML-style tags such as <a id="x"/> would stay open in HTML.
    const voids = /^(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr|image)$/i;
    const html = text.replace(/<\?xml[^>]*\?>/g, '').replace(/<([a-z][\w:-]*)((?:\s[^<>]*?)?)\/>/gi, (m, tag, attrs) => voids.test(tag) ? m : `<${tag}${attrs}></${tag}>`);
    return new DOMParser().parseFromString(html, 'text/html');
  }

  function flatten(root, imageId) {
    const out = [], ids = new Map();
    let runs = [];
    const flush = (k) => {
      while (runs.length && !runs[0][0].trim()) runs.shift();
      while (runs.length && !runs[runs.length - 1][0].trim()) runs.pop();
      if (runs.length) {
        runs[0][0] = runs[0][0].trimStart();
        runs[runs.length - 1][0] = runs[runs.length - 1][0].trimEnd();
        out.push({ k, s: runs });
      }
      runs = [];
    };
    const add = (text, style) => {
      const last = runs[runs.length - 1];
      if (last && /\s$/.test(last[0])) text = text.replace(/^[ \t]+/, '');
      if (!text) return;
      if (last && last[1] === style) last[0] += text; else runs.push([text, style]);
    };
    const walk = (node, style, kind) => {
      if (node.nodeType === 3 || node.nodeType === 4) { add(node.data.replace(/[ \t\r\n]+/g, ' '), style); return; }
      if (node.nodeType !== 1) return;
      const tag = node.localName.toLowerCase();
      if (SKIP.has(tag)) return;
      const isBlock = BLOCKS.has(tag);
      if (isBlock) flush(kind);
      for (const a of ['id', 'name']) { const v = node.getAttribute(a); if (v && !ids.has(v)) ids.set(v, out.length); }
      if (tag === 'br') { add('\n', style); return; }
      if (tag === 'hr') { flush(kind); out.push({ k: 'hr', s: [], pb: node.className === 'pb' }); return; }
      if (tag === 'img' || tag === 'image') {
        const id = imageId(node);
        if (id != null) { flush(kind); out.push({ k: 'img', s: [], id, alt: node.getAttribute('alt') || '' }); }
        return;
      }
      if (tag === 'td' || tag === 'th') add(' ', style);
      let st = style;
      if (/^(i|em|cite|dfn)$/.test(tag) && !st.includes('i')) st = st + 'i';
      if (/^(b|strong)$/.test(tag) && !st.includes('b')) st = 'b' + st;
      const kd = /^h[1-6]$/.test(tag) ? 'h' : kind;
      for (const child of node.childNodes) walk(child, st, kd);
      if (isBlock) flush(kd);
    };
    walk(root, '', 'p');
    flush('p');
    return { blocks: out, ids };
  }

  const textOf = (b) => b.s.map((r) => r[0]).join('');
  const sizeOf = (blocks) => blocks.reduce((n, b) => n + b.s.reduce((m, r) => m + r[0].length, 0), 0);

  function guessTitle(blocks) {
    const first = blocks.filter((b) => b.k === 'h' || b.k === 'p').slice(0, 3);
    const h = first.find((b) => b.k === 'h') || first[0];
    const t = h ? textOf(h).replace(/\s+/g, ' ').trim() : '';
    return t && t.length <= 70 ? t : '';
  }

  // Splits books that arrive as one enormous chapter, so the reader stays quick.
  function tidy(chapters) {
    const out = [];
    for (const ch of chapters) {
      if (!ch.blocks.some((b) => b.k === 'img' || textOf(b).trim())) continue;
      if (sizeOf(ch.blocks) < 120000) { out.push(ch); continue; }
      let part = [], size = 0, n = 1;
      for (const b of ch.blocks) {
        part.push(b); size += textOf(b).length;
        if (size > 30000) { out.push({ title: `${ch.title || 'Part'} (${n++})`, blocks: part }); part = []; size = 0; }
      }
      if (part.length) out.push({ title: `${ch.title || 'Part'} (${n})`, blocks: part });
    }
    return out;
  }

  // ---------- EPUB ----------
  async function unzip(buf) {
    const v = new DataView(buf), u = new Uint8Array(buf);
    let e = u.length - 22;
    const stop = Math.max(0, e - 65557);
    while (e >= stop && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < stop) throw new BookError(BROKEN);
    const files = new Map();
    let p = v.getUint32(e + 16, true);
    for (let i = v.getUint16(e + 10, true); i > 0 && v.getUint32(p, true) === 0x02014b50; i--) {
      const nameLen = v.getUint16(p + 28, true);
      files.set(decode(u.subarray(p + 46, p + 46 + nameLen)), { method: v.getUint16(p + 10, true), size: v.getUint32(p + 20, true), at: v.getUint32(p + 42, true) });
      p += 46 + nameLen + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
    const lower = new Map([...files.keys()].map((k) => [k.toLowerCase(), k]));
    return {
      has: (name) => lower.has(name.toLowerCase()),
      async get(name) {
        const f = files.get(name) || files.get(lower.get(name.toLowerCase()));
        if (!f) return null;
        const start = f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true);
        const raw = u.subarray(start, start + f.size);
        if (f.method === 0) return raw;
        if (f.method !== 8) throw new BookError(BROKEN);
        const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        return new Uint8Array(await new Response(stream).arrayBuffer());
      },
    };
  }

  const resolve = (base, href) => {
    const clean = href.split('#')[0];
    let path;
    try { path = decodeURIComponent(clean); } catch { path = clean; }
    const parts = path.startsWith('/') ? [] : base.split('/').slice(0, -1);
    for (const s of path.split('/')) { if (s === '..') parts.pop(); else if (s && s !== '.') parts.push(s); }
    return parts.join('/');
  };
  const byName = (node, name) => [...node.getElementsByTagName('*')].filter((n) => n.localName === name);

  async function readEpub(buf) {
    const zip = await unzip(buf);
    const readText = async (path) => { const b = await zip.get(path); return b && decode(b); };
    const locks = await readText('META-INF/encryption.xml');
    if (locks) {
      // Font scrambling is harmless; anything else means the text itself is locked.
      const algorithms = [...locks.matchAll(/EncryptionMethod[^>]*Algorithm\s*=\s*["']([^"']+)/g)].map((m) => m[1]);
      if (algorithms.some((a) => !/idpf\.org\/2008\/embedding|ns\.adobe\.com\/pdf\/enc#RC/.test(a))) throw new BookError(LOCKED);
    }
    const container = await readText('META-INF/container.xml');
    const opfPath = container && (container.match(/full-path\s*=\s*["']([^"']+)/) || [])[1];
    const opfText = opfPath && await readText(opfPath);
    if (!opfText) throw new BookError(BROKEN);
    const opf = new DOMParser().parseFromString(opfText, 'application/xml');
    const meta = (n) => (byName(opf, n)[0]?.textContent || '').trim();
    const items = new Map(byName(opf, 'item').map((n) => [n.getAttribute('id'), { path: resolve(opfPath, n.getAttribute('href') || ''), type: n.getAttribute('media-type') || '', props: n.getAttribute('properties') || '' }]));
    const spine = byName(opf, 'itemref').filter((n) => n.getAttribute('linear') !== 'no').map((n) => items.get(n.getAttribute('idref'))).filter(Boolean);

    // Contents list: EPUB 3 nav first, then the older NCX.
    let toc = [];
    const nav = [...items.values()].find((i) => /\bnav\b/.test(i.props));
    if (nav) {
      const doc = parseMarkup((await readText(nav.path)) || '', true);
      const lists = byName(doc, 'nav');
      const list = lists.find((n) => /toc/.test(n.getAttribute('epub:type') || n.getAttribute('role') || '')) || lists[0];
      if (list) toc = byName(list, 'a').filter((a) => a.getAttribute('href')).map((a) => ({ href: a.getAttribute('href'), base: nav.path, title: a.textContent.replace(/\s+/g, ' ').trim() }));
    }
    if (!toc.length) {
      const ncx = [...items.values()].find((i) => i.type === 'application/x-dtbncx+xml');
      const text = ncx && await readText(ncx.path);
      if (text) toc = byName(new DOMParser().parseFromString(text, 'application/xml'), 'navPoint').map((n) => ({ href: byName(n, 'content')[0]?.getAttribute('src') || '', base: ncx.path, title: (byName(n, 'text')[0]?.textContent || '').replace(/\s+/g, ' ').trim() }));
    }
    toc = toc.map((t) => ({ path: resolve(t.base, t.href), frag: t.href.split('#')[1] || '', title: t.title }));

    const images = {}, chapters = [];
    for (const item of spine) {
      if (nav && item.path === nav.path) continue;
      const text = await readText(item.path);
      if (text == null) continue;
      const doc = parseMarkup(text, true);
      const wanted = [];
      const { blocks, ids } = flatten(doc.body || byName(doc, 'body')[0] || doc.documentElement, (n) => {
        const src = n.getAttribute('src') || n.getAttribute('href') || n.getAttribute('xlink:href') || n.getAttributeNS('http://www.w3.org/1999/xlink', 'href');
        if (!src || /^(data|https?):/.test(src)) return null;
        const path = resolve(item.path, src);
        wanted.push(path);
        return path;
      });
      for (const path of wanted) {
        if (images[path]) continue;
        const bytes = await zip.get(path);
        if (bytes) images[path] = picture(bytes, imageType(bytes, path));
      }
      const marks = [];
      for (const t of toc) {
        if (t.path !== item.path) continue;
        const at = t.frag ? ids.get(t.frag) ?? ids.get(decodeURIComponent(t.frag)) ?? 0 : 0;
        if (!marks.some((m) => m.at === at)) marks.push({ at, title: t.title });
      }
      marks.sort((a, b) => a.at - b.at);
      if (!marks.length) {
        // Not in the contents list: a continuation of the chapter before it.
        if (toc.length && chapters.length) chapters[chapters.length - 1].blocks.push(...blocks);
        else chapters.push({ title: guessTitle(blocks), blocks });
        continue;
      }
      if (marks[0].at > 0) {
        const before = blocks.slice(0, marks[0].at);
        if (chapters.length) chapters[chapters.length - 1].blocks.push(...before); else chapters.push({ title: guessTitle(before), blocks: before });
      }
      marks.forEach((m, i) => chapters.push({ title: m.title, blocks: blocks.slice(m.at, marks[i + 1]?.at) }));
    }
    // The cover the publisher named: EPUB 3 marks the item, EPUB 2 points to it from a meta tag.
    const named = byName(opf, 'meta').find((n) => n.getAttribute('name') === 'cover')?.getAttribute('content');
    const art = [...items.values()].find((i) => /\bcover-image\b/.test(i.props)) || items.get(named) || [...items.entries()].find(([id, i]) => /^image\//.test(i.type) && /cover/i.test(id + i.path))?.[1];
    const bytes = art && /^image\//.test(art.type) && await zip.get(art.path);
    return { title: meta('title'), author: meta('creator'), chapters: tidy(chapters), images, cover: bytes ? picture(bytes, imageType(bytes, art.path)) : null };
  }

  // Pictures are kept as plain bytes, because iPhones can lose saved Blobs. The copy keeps the rest of the file out of storage.
  const picture = (bytes, type) => ({ type: type || 'image/jpeg', bytes: bytes.slice() });
  function imageType(b, name = '') {
    if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
    if (b[0] === 0x89 && b[1] === 0x50) return 'image/png';
    if (b[0] === 0x47 && b[1] === 0x49) return 'image/gif';
    if (b[8] === 0x57 && b[9] === 0x45) return 'image/webp';
    if (/\.svg$/i.test(name)) return 'image/svg+xml';
    return '';
  }

  // ---------- MOBI and AZW3 ----------
  function palmdoc(d) {
    let out = new Uint8Array(8192), o = 0;
    const room = (n) => { if (o + n > out.length) { const next = new Uint8Array((o + n) * 2); next.set(out); out = next; } };
    for (let i = 0; i < d.length;) {
      let c = d[i++];
      if (c >= 1 && c <= 8) { room(c); while (c-- && i < d.length) out[o++] = d[i++]; }
      else if (c < 0x80) { room(1); out[o++] = c; }
      else if (c >= 0xc0) { room(2); out[o++] = 32; out[o++] = c ^ 0x80; }
      else {
        c = (c << 8) | d[i++];
        const dist = (c >> 3) & 0x7ff, len = (c & 7) + 3;
        room(len);
        for (let j = 0; j < len; j++, o++) out[o] = out[o - dist];
      }
    }
    return out.slice(0, o);
  }

  function huffReader(records) {
    const h = new DataView(records[0].buffer, records[0].byteOffset, records[0].byteLength);
    if (h.getUint32(0) !== 0x48554646) throw new BookError(BROKEN);
    const o1 = h.getUint32(8), o2 = h.getUint32(12), top = (v, len) => (v + 1) * 2 ** (32 - len) - 1;
    const quick = Array.from({ length: 256 }, (_, i) => { const v = h.getUint32(o1 + i * 4), len = v & 31; return { len, done: v & 0x80, max: top(v >>> 8, len) }; });
    const min = [0], max = [0];
    for (let i = 0; i < 32; i++) { min.push(h.getUint32(o2 + i * 8) * 2 ** (31 - i)); max.push(top(h.getUint32(o2 + i * 8 + 4), i + 1)); }
    const words = [];
    for (const r of records.slice(1)) {
      const c = new DataView(r.buffer, r.byteOffset, r.byteLength);
      const total = c.getUint32(8), n = Math.min(2 ** c.getUint32(12), total - words.length);
      for (let i = 0; i < n; i++) {
        const at = 16 + c.getUint16(16 + i * 2), len = c.getUint16(at);
        words.push({ data: r.subarray(at + 2, at + 2 + (len & 0x7fff)), ready: !!(len & 0x8000) });
      }
    }
    const unpack = (d, depth = 0) => {
      if (depth > 32) throw new BookError(BROKEN);
      const parts = [], bits = d.length * 8;
      let at = 0;
      while (at < bits) {
        const b = at >> 3, s = at & 7;
        const hi = ((d[b] || 0) * 2 ** 32 + (d[b + 1] || 0) * 2 ** 24 + (d[b + 2] || 0) * 65536 + (d[b + 3] || 0) * 256 + (d[b + 4] || 0));
        const code = Math.floor(hi / 2 ** (8 - s)) % 2 ** 32;
        const q = quick[Math.floor(code / 2 ** 24)];
        let len = q.len, m = q.max;
        if (!len) throw new BookError(BROKEN);
        if (!q.done) { while (len < 32 && code < min[len]) len++; m = max[len]; }
        at += len;
        if (at > bits) break;
        const w = words[Math.floor((m - code) / 2 ** (32 - len))];
        if (!w) throw new BookError(BROKEN);
        if (!w.ready) { w.data = unpack(w.data, depth + 1); w.ready = true; }
        parts.push(w.data);
      }
      return join(parts);
    };
    return unpack;
  }

  function join(parts) {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  }

  // Each text record can end with index bytes that are not part of the book.
  function trimmed(d, flags) {
    let end = d.length;
    for (let f = flags >> 1; f; f >>= 1) {
      if (!(f & 1)) continue;
      let size = 0, shift = 0, p = end;
      while (p > 0) { const v = d[--p]; size |= (v & 0x7f) << shift; shift += 7; if (v & 0x80 || shift >= 28) break; }
      end -= size;
    }
    if (flags & 1) end -= (d[end - 1] & 3) + 1;
    return d.subarray(0, Math.max(0, end));
  }

  function readMobi(buf) {
    const v = new DataView(buf), u = new Uint8Array(buf), count = v.getUint16(76);
    const starts = Array.from({ length: count }, (_, i) => v.getUint32(78 + i * 8));
    starts.push(u.length);
    const rec = (i) => { if (i < 0 || i >= count) throw new BookError(BROKEN); return u.subarray(starts[i], starts[i + 1]); };
    const r0 = rec(0), h = new DataView(r0.buffer, r0.byteOffset, r0.byteLength);
    const u32 = (at) => at + 4 <= h.byteLength ? h.getUint32(at) : 0xffffffff;
    if (h.getUint16(12)) throw new BookError(LOCKED);
    const isMobi = r0.length > 20 && decode(r0.subarray(16, 20), 'windows-1252') === 'MOBI';
    const headLen = isMobi ? u32(20) : 0, version = isMobi ? u32(36) : 1;
    const enc = isMobi && u32(28) === 65001 ? 'utf-8' : 'windows-1252';
    let title = isMobi ? decode(r0.subarray(u32(84), u32(84) + u32(88)), enc) : decode(u.subarray(0, 32), 'windows-1252').replace(/\0.*$/s, ''), author = '', coverAt = -1;
    if (isMobi && u32(128) & 0x40) {
      let p = 16 + headLen;
      if (u32(p) === 0x45585448) {
        const n = u32(p + 8); p += 12;
        for (let i = 0; i < n && p + 8 <= r0.length; i++) {
          const type = u32(p), len = u32(p + 4);
          if (len < 8) break;
          const val = r0.subarray(p + 8, p + len);
          if (type === 100) author = author ? `${author}, ${decode(val, enc)}` : decode(val, enc);
          if (type === 503) title = decode(val, enc);
          if (type === 201 && val.length === 4) coverAt = u32(p + 8);
          p += len;
        }
      }
    }
    const method = h.getUint16(0);
    let expand;
    if (method === 1) expand = (d) => d;
    else if (method === 2) expand = palmdoc;
    else if (method === 17480) { const at = u32(112), n = u32(116); expand = huffReader(Array.from({ length: n }, (_, i) => rec(at + i))); }
    else throw new BookError(BROKEN);
    const flags = headLen >= 228 && r0.length >= 244 ? h.getUint16(242) : 0;
    const parts = [];
    for (let i = 1; i <= h.getUint16(8); i++) parts.push(expand(trimmed(rec(i), flags)));
    let raw = join(parts);
    if (version >= 8) {
      // Newer files keep styles after the text. The FDST record says where the text ends.
      const at = u32(192);
      if (at < count) { const f = rec(at); if (decode(f.subarray(0, 4), 'windows-1252') === 'FDST') { const d = new DataView(f.buffer, f.byteOffset, f.byteLength); raw = raw.subarray(0, d.getUint32(16)); } }
    }
    const text = decode(raw, enc), firstImage = isMobi ? u32(108) : 0xffffffff, images = {};
    const imageId = (n) => {
      const r = n.getAttribute('recindex'), k = (n.getAttribute('src') || n.getAttribute('href') || n.getAttribute('xlink:href') || '').match(/kindle:embed:([0-9A-V]+)/i);
      const i = r ? parseInt(r, 10) : k ? parseInt(k[1], 32) : 0;
      if (!i || firstImage + i - 1 >= count) return null;
      const bytes = rec(firstImage + i - 1), type = imageType(bytes);
      if (!type) return null;
      images[i] = images[i] || picture(bytes, type);
      return String(i);
    };

    let chapters = [];
    if (version >= 8) {
      for (const piece of text.split(/(?=<\?xml|<!DOCTYPE)/i).reduce((a, s) => { /<html/i.test(s) || !a.length ? a.push(s) : a[a.length - 1] += s; return a; }, [])) {
        const { blocks } = flatten(parseMarkup(piece, false).body, imageId);
        chapters.push({ title: guessTitle(blocks), blocks });
      }
    } else if (!/<\w+[^>]*>/.test(text.slice(0, 4000))) {
      chapters = [{ title: '', blocks: text.split(/\r?\n\s*\r?\n|\r?\n(?=\s{2,})/).filter((s) => s.trim()).map((s) => ({ k: 'p', s: [[s.replace(/\s+/g, ' ').trim(), '']] })) }];
    } else {
      const { blocks } = flatten(parseMarkup(text.replace(/<\/?mbp:pagebreak[^>]*>/gi, (m) => m[1] === '/' ? '' : '<hr class="pb">'), false).body, imageId);
      let cur = [];
      const done = () => { if (cur.length) chapters.push({ title: guessTitle(cur), blocks: cur }); cur = []; };
      for (const b of blocks) {
        if (b.pb) { done(); continue; }
        if (b.k === 'h' && sizeOf(cur) > 1500) done();
        cur.push(b);
      }
      done();
    }
    let cover = null;
    if (coverAt >= 0 && coverAt !== 0xffffffff && firstImage + coverAt < count) { const bytes = rec(firstImage + coverAt), type = imageType(bytes); if (type) cover = picture(bytes, type); }
    return { title, author, chapters: tidy(chapters), images, cover };
  }

  async function read(file) {
    const buf = await file.arrayBuffer(), head = new Uint8Array(buf, 0, Math.min(80, buf.byteLength));
    const kind = head.length >= 68 ? decode(head.subarray(60, 68), 'windows-1252') : '';
    let book;
    try {
      if (head[0] === 0x50 && head[1] === 0x4b) book = await readEpub(buf);
      else if (kind === 'BOOKMOBI' || kind === 'TEXtREAd') book = readMobi(buf);
      else if (decode(head.subarray(0, 5), 'windows-1252') === '%PDF-') throw new BookError('PDF isn’t ready in this version. Try an EPUB or MOBI file.');
      else if (/CONT|DRMION/.test(decode(head.subarray(0, 12), 'windows-1252'))) throw new BookError('This is Amazon’s KFX format, which this app can’t open. Try an EPUB or MOBI copy.');
      else throw new BookError('This doesn’t look like an EPUB or MOBI book.');
    } catch (e) {
      if (e instanceof BookError) throw e;
      console.error(e);
      throw new BookError(BROKEN);
    }
    if (!book.chapters.length) throw new BookError('This file opened, but there was no text inside it.');
    book.title = book.title || file.name.replace(/\.\w+$/, '');
    return book;
  }

  return { read, textOf, BookError };
})();

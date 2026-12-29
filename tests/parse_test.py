import base64, glob, os
from playwright.sync_api import sync_playwright
here = os.path.dirname(os.path.abspath(__file__))
with sync_playwright() as p:
    b = p.chromium.launch(); g = b.new_page(); g.on('console', lambda m: print('  console', m.text[:300]))
    g.set_content('<p>x</p>'); g.add_script_tag(path=here + '/../web/parse.js')
    for f in sorted(glob.glob(here + '/books/*')):
        r = g.evaluate('''async ([n, d]) => { const u = Uint8Array.from(atob(d), c => c.charCodeAt(0));
          try { const k = await BookFile.read(new File([u], n)); const all = k.chapters.flatMap(c => c.blocks).map(BookFile.textOf).join('\\n');
            return [k.title, k.author, k.chapters.map(c => [c.title, c.blocks.length]), Object.values(k.images).map(i => i.type), all.length, (all.match(/Ilse/g)||[]).length, /“You’re early,” said Captain Voss/.test(all), k.chapters[0].blocks[3].s.length, /color:red|\\uFFFD/.test(all)] } catch (e) { return e.message } }''',
          [os.path.basename(f), base64.b64encode(open(f, 'rb').read()).decode()])
        print(os.path.basename(f), r)
    b.close()

// Finds a novel's characters, and who shares scenes with whom, without any AI service.
// It is only ever given text that has been read, so nothing it returns can be a spoiler.
const NameFinder = (() => {
  const set = (s) => new Set(s.split(' '));
  const RANK = set('captain major colonel general sergeant lieutenant commander admiral corporal private professor doctor dr detective inspector officer agent father brother sister mother uncle aunt auntie cousin king queen prince princess emperor empress duke duchess count countess baron baroness master mistress madam madame monsieur mademoiselle reverend rev bishop senator president judge');
  const SOCIAL = set('mr mrs ms miss sir lady lord');
  // Titles a person carries around with their surname, unlike Mr, Mrs, Aunt or Father, which may mean a relative.
  const JOB = set('captain major colonel general sergeant lieutenant commander admiral corporal private professor doctor dr detective inspector officer agent count master bishop senator president judge reverend rev');
  const WOMAN = set('mrs miss ms lady madam madame mademoiselle queen princess empress duchess countess baroness mistress sister mother aunt auntie'), KIN = set('father brother uncle cousin king prince emperor');
  const titleWord = (w) => RANK.has(w) || SOCIAL.has(w);
  const PLACE = set('street road avenue lane square park river lake sea ocean bay harbour harbor port mount mountain mountains hill hills valley island islands isle castle palace tower hall house inn hotel university college school academy church abbey cathedral station city town village county kingdom empire republic province forest wood woods desert bridge gate north south east west northern southern eastern western new saint st company corporation inc press books publishing yard court lodge farm farmhouse manor estate terrace crescent wells library museum hospital war battle treaty act age day');
  const NEVER = set('i i’m i’ll i’d i’ve ok okay mr mrs ms god lord lady sir christ jesus heaven hell monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december christmas easter english french german spanish italian russian american british european african asian indian chinese japanese latin greek roman irish scottish welsh dutch jewish christian muslim catholic england france germany spain italy russia america britain europe africa asia india china japan london paris rome york chapter part book prologue epilogue yes no oh ah well hey hello please thanks thank damn shit fuck mom mum mama dad daddy papa mother father grandma grandpa earth sun moon mars project gutenberg illustration majesty ladyship lordship highness excellency grace honour honor aha ha sirs gentlemen ladies sire monsieur witch wizard');
  const STARTS = set('the a an and but or so if then than that this these those he she it they we you his her its their our your my him them who whom whose what when where why how there here not as at by for from in into of on to up with was is are were be had has have did do does all one some any after before because while though although once since until unless now just still even only maybe perhaps every each both another other others no nothing everyone someone nobody somebody anyone everything something against behind between beyond under over through during without within like let come go look wait stop take get give see tell say think know good great little old young poor dear first second third last next two three four five six');
  const SAY = 'said|says|say|asked|asks|replied|replies|answered|answers|whispered|whispers|murmured|murmurs|muttered|mutters|shouted|shouts|yelled|yells|cried|cries|called|exclaimed|snapped|snaps|growled|growls|hissed|hisses|added|adds|agreed|admitted|explained|continued|began|demanded|observed|remarked|returned|repeated|insisted|protested|laughed|laughs|chuckled|chuckles|sighed|sighs|grinned|grins|smiled|smiles|nodded|nods|frowned|frowns|shrugged|shrugs|snorted|snorts|groaned|winced|blinked|blinks|scoffed|scoffs|smirked|smirks|swallowed|hesitated|paused|glanced|glances|stared|stares|gasped|thought|thinks|knew|knows|wondered|felt|feels|looked|looks|stood|sat|walked|walks|leaned|leans|turned|turns|reached|reaches|stepped|steps|rose|told|tells|wanted|wants|shook|shakes';
  const AFTER = new RegExp(`^,?\\s+(?:(?:had|has|slowly|quickly|quietly|softly|only|just|then|finally|simply)\\s+)?(?:${SAY})(?![\\p{L}])`, 'u');
  const BEFORE = /(?:^|[^\p{L}])(?:said|says|asked|asks|replied|answered|whispered|murmured|muttered|shouted|yelled|cried|exclaimed|snapped|growled|hissed|added|agreed|admitted|demanded|observed|remarked|returned|continued|told|named|called|dear|poor)\s+$/iu;
  const BODY = /^[’']s?\s+(?:\p{Ll}+\s+)?(?:eyes?|face|hands?|voice|mouth|lips|hair|arms?|shoulders?|gaze|smile|head|fingers|brows?|eyebrows?|jaw|chest|heart|mother|father|sister|brother|wife|husband|son|daughter|friend|expression|side|back)(?!\p{L})/u;
  const SPOT = /(?:^|[^\p{L}])(?:in|into|inside|near|across|throughout|outside|toward|towards|through|leaving|reached|north of|south of|east of|west of|city of|town of|streets of|people of|kingdom of|the)\s+$/iu;
  const CAP = "\\p{Lu}[\\p{L}\\p{M}]*(?:[’'\\-][\\p{L}\\p{M}]+)*";
  const RUN = new RegExp(`(?<![\\p{L}\\p{N}’'])${CAP}(?:(?:(?<=(?<![\\p{L}])(?:Mr|Mrs|Ms|Dr|St|Rev))\\.)?[ \\u00a0]+(?:(?:de|da|del|della|di|du|la|le|van|von|der|den|al|bin|ibn)[ \\u00a0]+)?${CAP})*`, 'gu');
  const LOWER = /(?<![\p{L}’'])\p{Ll}[\p{L}\p{M}]*(?:[’'-][\p{L}\p{M}]+)*/gu;
  const FRONT = /^(cover|title page|copyright|dedication|(table of )?contents|acknowledg|about (the )?author|also by|by the same|other books|praise|notes|index|glossary|bibliography|dramatis|cast of|newsletter|colophon)/i;
  const own = (w) => w.replace(/[’']s?$/, '');
  const low = (w) => w.toLowerCase().replace(/'/g, '’');

  // blocks: [{ g, c, x, k }], text read so far. heard: { name: [person, place, organisation] }, what the phone's own name finder said.
  // fixes: { not: [name], same: { name: name } }, corrections made by the reader.
  function find(blocks, heard = {}, fixes = {}) {
    const text = blocks.filter((b) => b.k === 'p' && b.x && !b.front), lower = new Map(), mid = new Map(), add = (m, k, n = 1) => m.set(k, (m.get(k) || 0) + n);
    const runs = [];
    for (const b of text) {
      for (const m of b.x.matchAll(LOWER)) add(lower, low(own(m[0])));
      for (const m of b.x.matchAll(RUN)) {
        const before = b.x.slice(Math.max(0, m.index - 24), m.index), opens = /(?:^|[.!?:;…—][”"’')\]]*\s*|[“"‘(\[]\s*|\n)$/.test(before);
        const words = m[0].split(/[ \u00a0]+/);
        words.forEach((w, i) => { if (i || !opens) add(mid, low(own(w.replace(/\.$/, '')))); });
        runs.push({ b, at: m.index, words, opens });
      }
    }
    // Everyday words are ones the book mostly writes without a capital. "Rose" and "Will" pass only if the book uses them as names.
    const everyday = (w) => { const k = low(own(w)); return NEVER.has(k) || STARTS.has(k) || w.length < 2 || (lower.get(k) || 0) > (mid.get(k) || 0) * 0.5 && !titleWord(k); };

    // ---------- Every place a possible name appears ----------
    const forms = new Map();
    const form = (n) => { let f = forms.get(n); if (!f) forms.set(n, f = { n, at: [], yes: 0, no: 0, he: 0, she: 0 }); return f; };
    for (const r of runs) {
      const whole = r.words.map((w) => low(own(w.replace(/\.$/, ''))));
      const spot = whole.length > 1 && whole.some((w) => PLACE.has(w));
      let pos = r.at, part = [];
      const flush = () => {
        while (part.length && titleWord(low(part[part.length - 1].w))) part.pop();
        if (part.length && part.length < 5 && part.some((p) => !titleWord(low(p.w)))) {
          const s = part[0].at, last = part[part.length - 1], e = last.at + last.w.length, x = r.b.x, tail = x.slice(e, e + 60), lead = x.slice(Math.max(0, s - 24), s);
          const n = part.map((p) => p.w).join(' ').replace(/'/g, '’'), f = form(n), title = titleWord(low(part[0].w));
          f.at.push(r.b);
          const near = x.slice(e, e + 90).match(/(?<!\p{L})(he|him|his|himself|she|her|hers|herself)(?!\p{L})/iu); if (near) f[/^h(e|im|is|imself)$/i.test(near[0]) ? 'he' : 'she']++;
          if (spot) f.no += 3;
          else {
            if (title && part.length > 1) f.yes += 2;
            if (AFTER.test(tail) || BEFORE.test(lead)) f.yes += 2;
            if (BODY.test(tail)) f.yes += 1;
            if (/(?:^|[,“"‘])\s*$/.test(lead) && /^[,.!?…—]+[”"’]/.test(tail)) f.yes += 1;
            if (SPOT.test(lead)) f.no += 1.5;
          }
        }
        part = [];
      };
      for (const raw of r.words) {
        const at = r.b.x.indexOf(raw, pos), dot = raw.endsWith('.'), w = own(raw.replace(/\.$/, '')); pos = at + raw.length;
        if (/^\p{Ll}/u.test(w)) { if (part.length) part.push({ w, at }); continue; }
        const k = low(w), shout = w.length > 1 && w === w.toUpperCase();
        if (!titleWord(k) && (everyday(w) || shout)) { while (part.length && /^\p{Ll}/u.test(part[part.length - 1].w)) part.pop(); flush(); continue; }
        if (titleWord(k) && part.length) flush();
        part.push({ w: dot ? raw : w, at });
        if (raw !== w && !dot) flush();
      }
      flush();
    }
    for (const [n, v] of Object.entries(heard)) { const f = forms.get(n.replace(/'/g, '’')); if (f) { if (f.yes) f.yes += Math.min(v[0], 12) * 0.6; f.no += Math.min((v[1] || 0) + (v[2] || 0) * 0.5, 12) * 0.7; } }

    // ---------- Which forms are the same person ----------
    const parse = (n) => { const w = n.split(' '), t = titleWord(low(w[0].replace(/\.$/, ''))) ? low(w[0].replace(/\.$/, '')) : ''; return { t, rest: t ? w.slice(1) : w }; };
    const list = [...forms.values()].map((f) => ({ ...f, ...parse(f.n) }));
    const parent = new Map(list.map((f) => [f.n, f.n])), top = (n) => { while (parent.get(n) !== n) n = parent.get(n); return n; }, join = (a, b) => { parent.set(top(b), top(a)); };
    const only = (arr) => { const r = new Set(arr.map((f) => top(f.n))); return r.size === 1 ? arr[0] : null; };
    const key = (f) => f.rest.join(' '), sum = (n, k) => list.filter((f) => top(f.n) === top(n)).reduce((t, f) => t + f[k], 0);
    // A long name used once can be two names that happened to meet, or the only time someone is properly introduced. Two words get the benefit of the doubt.
    const uses = new Map(list.map((f) => [f.n, f.at.length])), used = (n) => uses.get(n) || 0, turned = (f) => used(f.rest.slice().reverse().join(' '));
    // "Grants Dorothy" is a stray word beside a name everyone uses alone, not a first name and surname.
    const stray = (f) => f.rest.length === 2 && f.at.length < 3 && !used(f.rest[0]) && used(f.rest[1]) > 7;
    const full = list.filter((f) => !f.t && f.rest.length > 1 && f.no <= f.yes + 1 && (f.at.length > 1 || f.rest.length === 2) && turned(f) < f.at.length && !stray(f));
    for (const f of list) if (f.rest.length === 1 && f.n.endsWith('s') && used(f.n.slice(0, -1)) > f.at.length) f.shared = true; // the Bennets
    const titled = list.filter((f) => f.t && !f.shared), alone = titled.filter((f) => f.rest.length === 1), holds = (f, w) => f.rest.includes(w);
    const woman = (f) => WOMAN.has(f.t) || titled.some((q) => WOMAN.has(q.t) && key(q) === key(f)) || !f.t && sum(f.n, 'she') > 1 && sum(f.n, 'she') > sum(f.n, 'he') * 1.5;
    const man = (f) => !woman(f) && sum(f.n, 'he') > 1 && sum(f.n, 'he') > sum(f.n, 'she') * 1.5;
    // First names go with the one full name that starts with them.
    for (const f of list) if (!f.t && f.rest.length === 1) { const hit = only(full.filter((q) => q.rest[0] === key(f))); if (hit) join(hit.n, f.n); }
    // "Miss Elizabeth Bennet", "Miss Lucy", "Lady Catherine" and "Lady Catherine de Bourgh".
    for (const f of titled) { const hit = f.rest.length > 1 ? only(full.filter((q) => key(q) === key(f))) : only(full.filter((q) => q.rest[0] === key(f))) || only(titled.filter((q) => q.rest.length > 1 && q.t === f.t && q.rest[0] === key(f))); if (hit) join(hit.n, f.n); }
    for (const w of new Set(list.filter((f) => f.rest.length === 1 && !f.shared).map(key))) {
      const mine = alone.filter((f) => key(f) === w && !full.some((q) => q.rest[0] === w)), wives = mine.some((f) => WOMAN.has(f.t)), jobs = mine.filter((f) => JOB.has(f.t)), sirs = mine.filter((f) => f.t === 'mr');
      const family = full.filter((q) => q.rest[q.rest.length - 1] === w && q.rest[0] !== w);
      // Captain Voss, Dr. Voss and Mr. Voss are one person unless a Mrs or Miss Voss says it's a family.
      for (const f of jobs) join(jobs[0].n, f.n);
      if (jobs[0] && sirs[0] && !wives) join(jobs[0].n, sirs[0].n);
      const lead = jobs[0] || !wives && sirs[0], one = only(family);
      if (lead && one && (jobs[0] || man(one))) join(one.n, lead.n);
      // A bare surname usually means the one man who has it.
      const f = list.find((q) => !q.t && q.rest.length === 1 && key(q) === w);
      if (!f || top(f.n) !== f.n || full.some((q) => q.rest[0] === w)) continue;
      const all = [...full.filter((q) => holds(q, w)), ...mine], hit = only(all) || only(all.filter((q) => !woman(q))) || only(mine.filter((q) => !WOMAN.has(q.t) && !KIN.has(q.t)));
      if (hit) join(hit.n, f.n); else if (all.length > 1) f.shared = true;
    }

    const groups = new Map();
    for (const f of list) { const k = top(f.n); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(f); }

    // ---------- Keep the ones the text treats as people ----------
    const people = [];
    for (const fs of groups.values()) {
      const at = [...new Set(fs.flatMap((f) => f.at))].sort((a, b) => a.g - b.g), yes = fs.reduce((n, f) => n + f.yes, 0), no = fs.reduce((n, f) => n + f.no, 0);
      if (fs.every((f) => f.shared) || at.length < 2 || yes < 2 || yes < no * 1.2 || yes < at.length * 0.06) continue;
      // Shown under the fullest name that is really used, not one odd pairing.
      const good = fs.filter((f) => f.at.length > 1 || f.rest.length < 3), best = [...(good.length ? good : fs)].sort((a, b) => b.rest.length - a.rest.length || (a.rest.length > 1 ? !!a.t - !!b.t : !!b.t - !!a.t) || b.at.length - a.at.length)[0];
      people.push({ name: best.n, also: fs.filter((f) => f !== best).map((f) => f.n), at });
    }

    // ---------- The reader's own corrections ----------
    const called = (p, n) => p.name === n || p.also.includes(n), at = (n) => people.findIndex((p) => called(p, n));
    for (const [from, to] of Object.entries(fixes.same || {})) {
      const a = at(from), b = at(to); if (a < 0 || b < 0 || a === b) continue;
      const p = people[a], q = people[b]; q.also.push(p.name, ...p.also); q.at = [...new Set([...q.at, ...p.at])].sort((x, y) => x.g - y.g); people.splice(a, 1);
    }
    for (const n of fixes.not || []) { const i = at(n); if (i >= 0) people.splice(i, 1); }

    // ---------- Who shares scenes: named within two paragraphs of each other ----------
    const here = new Map(); for (const p of people) for (const b of p.at) { if (!here.has(b.g)) here.set(b.g, []); here.get(b.g).push(p); }
    const pairs = new Map(), last = new Map(); let chapter;
    text.forEach((b, i) => {
      if (b.c !== chapter) { chapter = b.c; last.clear(); }
      const now = here.get(b.g); if (!now) return;
      for (const p of now) last.set(p, i);
      const seen = new Set();
      for (const p of now) for (const [q, j] of last) if (q !== p && i - j <= 2) {
        const [a, z] = people.indexOf(p) < people.indexOf(q) ? [p, q] : [q, p], k = a.name + '\n' + z.name;
        if (seen.has(k)) continue; seen.add(k);
        let l = pairs.get(k); if (!l) pairs.set(k, l = { a: a.name, b: z.name, n: 0, g: b.g, both: false });
        l.n++; if (!l.both && j === i) { l.both = true; l.g = b.g; }
      }
    });
    // Each person keeps their closest few, or every main character would be joined to every other.
    const all = [...pairs.values()].filter((l) => l.n > 1), keep = new Set();
    for (const p of people) all.filter((l) => l.a === p.name || l.b === p.name).sort((x, y) => y.n - x.n).slice(0, 4).forEach((l) => keep.add(l));
    return { people: people.map((p) => ({ name: p.name, also: p.also, g: p.at[0].g, n: p.at.length })), links: [...keep].map(({ both, ...l }) => l) };
  }
  return { find, FRONT };
})();
if (typeof module !== 'undefined') module.exports = NameFinder;

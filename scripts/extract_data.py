"""
Extract monster stat blocks and spells from the Basic Fantasy RPG .odt books
into JSON files the app loads.

Usage (from the project root):
    python scripts/extract_data.py [path/to/odt/folder]

Default folder: reference/odt
Outputs:        src/data/generated/monsters.json
                src/data/generated/spells.json

Books it looks for (any release number works):
    Basic-Fantasy-RPG-Rules-r*.odt         -> core monsters + spells
    Field-Guide-Omnibus-r*.odt             -> Field Guide monsters
    BF-Druid-Supplement-r*.odt             -> druid spells
    BF-Illusionist-Supplement-r*.odt       -> illusionist spells
    BF-Necromancer-Supplement-r*.odt       -> necromancer spells
    BF-Spellcrafters-Supplement-r*.odt     -> spellcrafter spells

All Basic Fantasy text is CC BY-SA 4.0 (see ATTRIBUTION.md).
"""
import glob
import json
import os
import re
import sys
import zipfile
import xml.etree.ElementTree as ET

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TEXT_NS = 'urn:oasis:names:tc:opendocument:xmlns:text:1.0'
TABLE_NS = 'urn:oasis:names:tc:opendocument:xmlns:table:1.0'
T = '{%s}' % TEXT_NS
TB = '{%s}' % TABLE_NS


# ---------------------------------------------------------------- ODT -> lines
def inline_text(el):
    out = []

    def rec(e):
        if e.tag == T + 's':
            out.append(' ' * int(e.get(T + 'c', '1')))
        elif e.tag == T + 'tab':
            out.append('\t')
        elif e.tag == T + 'line-break':
            out.append('\n')
        elif e.tag == T + 'note' or e.tag.endswith('}annotation') or e.tag.endswith('}annotation-end'):
            pass
        else:
            if e.text:
                out.append(e.text)
            for c in e:
                rec(c)
                if c.tail:
                    out.append(c.tail)

    if el.text:
        out.append(el.text)
    for c in el:
        rec(c)
        if c.tail:
            out.append(c.tail)
    return ''.join(out)


OFFICE_ANNOTATION = '{urn:oasis:names:tc:opendocument:xmlns:office:1.0}annotation'


def paragraphs(el):
    for c in el:
        if c.tag == OFFICE_ANNOTATION:
            continue
        if c.tag in (T + 'p', T + 'h'):
            yield c
        else:
            yield from paragraphs(c)


def walk(el, lines):
    for c in el:
        if c.tag in (T + 'p', T + 'h'):
            s = inline_text(c).strip()
            if s:
                lines.append(('h' if c.tag == T + 'h' else 'p', s))
        elif c.tag == TB + 'table':
            rows = []
            for row in c.iter(TB + 'table-row'):
                cells = []
                for cell in row:
                    if cell.tag not in (TB + 'table-cell', TB + 'covered-table-cell'):
                        continue
                    parts = [inline_text(p).strip() for p in paragraphs(cell)]
                    rep = int(cell.get(TB + 'number-columns-repeated', '1'))
                    if rep > 20:
                        rep = 1
                    cells.extend([' '.join(x for x in parts if x)] * rep)
                while cells and not cells[-1]:
                    cells.pop()
                if any(cells):
                    rows.append(cells)
            lines.append(('table', rows))
        elif c.tag != OFFICE_ANNOTATION:
            walk(c, lines)


def read_odt(path):
    with zipfile.ZipFile(path) as z:
        root = ET.fromstring(z.read('content.xml'))
    lines = []
    walk(root, lines)
    return lines


def find_book(folder, pattern):
    hits = sorted(glob.glob(os.path.join(folder, pattern)))
    return hits[-1] if hits else None


def clean(s):
    s = s.replace(' ', ' ').replace('\t', ' ')
    return re.sub(r'\s+', ' ', s).strip()


# ---------------------------------------------------------------- monsters
STAT_KEYS = {
    'armor class': 'ac',
    'hit dice': 'hd',
    'no. of attacks': 'attacks',
    'attacks': 'attacks',
    'damage': 'damage',
    'movement': 'movement',
    'no. appearing': 'appearing',
    'save as': 'saveAs',
    'morale': 'morale',
    'treasure type': 'treasure',
    'xp': 'xp',
}
DASHES = '–—-'


def stat_key(cell):
    k = clean(cell).rstrip(':').strip().lower()
    return STAT_KEYS.get(k)


def is_stat_table(rows):
    keys = {stat_key(r[0]) for r in rows if r}
    return 'ac' in keys and len(keys - {None}) >= 5


def strip_span(v):
    v = clean(v)
    if len(v) > 2 and v[0] in DASHES and v[-1] in DASHES:
        v = v.strip(DASHES + ' ')
    return v


def parse_stat_table(rows):
    """Returns list of (variant_name or None, stats dict)."""
    first_stat = next(i for i, r in enumerate(rows) if r and stat_key(r[0]) == 'ac')
    header_rows = [r for r in rows[:first_stat] if len(r) > 1]
    ncols = max(len(r) for r in rows[first_stat:]) - 1
    if header_rows:
        ncols = max(ncols, max(len(r) for r in header_rows) - 1)
    ncols = max(ncols, 1)
    variants = []
    for j in range(ncols):
        name = ' '.join(clean(r[j + 1]) for r in header_rows if len(r) > j + 1 and clean(r[j + 1]))
        variants.append(name or None)
    results = [dict() for _ in range(ncols)]
    for r in rows[first_stat:]:
        if not r:
            continue
        key = stat_key(r[0])
        if not key:
            continue
        vals = [strip_span(c) for c in r[1:]] + [''] * ncols
        vals = vals[:ncols]
        last = ''
        for j in range(ncols):
            if vals[j]:
                last = vals[j]
            results[j][key] = vals[j] or last
    out = []
    for j in range(ncols):
        if not results[j].get('ac') and not results[j].get('hd'):
            continue
        out.append((variants[j], results[j]))
    return out


def slug(s):
    return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')


def extract_monsters(lines, source, start_marker):
    # skip front matter up to the monster section
    start = 0
    for i, (kind, val) in enumerate(lines):
        if kind == 'h' and start_marker.lower() in val.lower():
            start = i
            break
    monsters = []
    families = {}
    heading = None
    current = []  # monsters created under current heading (to attach text)
    desc = []
    seen_table = False

    def flush():
        if heading is None:
            return
        if current:
            for m in current:
                m['description'] = list(desc)
        elif desc:
            families[heading] = list(desc)

    for kind, val in lines[start:]:
        if kind == 'h':
            flush()
            heading = clean(val)
            current, desc, seen_table = [], [], False
            continue
        if heading is None:
            continue
        if kind == 'table':
            if is_stat_table(val):
                parsed = parse_stat_table(val)
                base = heading
                multi = len(parsed) > 1
                if multi:
                    base = re.sub(r'\s*\((and|or|including)[^)]*\)', '', heading).strip()
                for variant, stats in parsed:
                    name = base if not (multi and variant) else '%s — %s' % (base, variant)
                    m = {
                        'id': slug(source + '-' + name),
                        'name': name,
                        'source': source,
                        'group': heading,
                        **{k: stats.get(k, '') for k in STAT_KEYS.values()},
                    }
                    monsters.append(m)
                    current.append(m)
                seen_table = True
            else:
                rows = [[clean(c) for c in r] for r in val]
                rows = [r for r in rows if any(r)]
                if rows:
                    desc.append({'type': 'table', 'rows': rows})
        else:
            text = clean(val)
            if text:
                desc.append({'type': 'p', 'text': text})
    flush()

    # attach family text (e.g. "Bear" intro to "Bear, Black")
    for m in monsters:
        fam = m['group'].split(',')[0].strip()
        if fam != m['group'] and fam in families:
            m['familyText'] = families[fam]
    # de-duplicate ids
    seen = {}
    for m in monsters:
        if m['id'] in seen:
            seen[m['id']] += 1
            m['id'] = '%s-%d' % (m['id'], seen[m['id']])
        else:
            seen[m['id']] = 1
    return monsters


# ---------------------------------------------------------------- spells
LEVEL_WORDS = {'first': 1, 'second': 2, 'third': 3, 'fourth': 4, 'fifth': 5, 'sixth': 6, 'seventh': 7, 'eighth': 8, 'ninth': 9}
CLASS_NAMES = {
    'clerical': 'cleric', 'cleric': 'cleric', 'magic-user': 'magic-user', 'druid': 'druid',
    'illusionist': 'illusionist', 'necromancer': 'necromancer', 'spellcrafter': 'spellcrafter',
}
NEW_LIST_RE = re.compile(r'^New (Cleric|Druid|Magic-User|Illusionist|Necromancer|Spellcrafter) Spells$', re.I)
LIST_RE = re.compile(r'^(\w+) Level (Clerical|Cleric|Magic-User|Druid|Illusionist|Necromancer|Spellcrafter) Spells$', re.I)
CLASS_LEVEL_RE = re.compile(r'\b(Cleric|Magic-User|Druid|Illusionist|Necromancer|Spellcrafter)\s+(\d)', re.I)


def spell_key(name):
    name = re.sub(r'\(NS\)', '', name)
    return re.sub(r'[^a-z0-9]+', ' ', name.replace('*', '').lower()).strip()


def extract_spells(lines, source, spells):
    pending_list = None
    for kind, val in lines:
        if kind != 'table':
            t = clean(val)
            pending_list = LIST_RE.match(t) or NEW_LIST_RE.match(t)
            continue
        if pending_list:
            new_style = pending_list.re is NEW_LIST_RE
            lvl = None if new_style else LEVEL_WORDS.get(pending_list.group(1).lower())
            cls = CLASS_NAMES[pending_list.group(1 if new_style else 2).lower()]
            for r in val:
                if len(r) < 2 or not clean(r[1]):
                    continue
                if new_style:
                    if not clean(r[0]).isdigit():
                        continue
                    lvl = int(clean(r[0]))
                raw = clean(r[1])
                key = spell_key(raw)
                s = spells.setdefault(key, {'name': raw.replace('*', '').replace('(NS)', '').strip(),
                                            'reversible': False, 'levels': {}, 'range': '', 'duration': '',
                                            'description': [], 'source': source})
                s['reversible'] = s['reversible'] or '*' in raw
                s['levels'][cls] = lvl
            pending_list = None

    # descriptions: a short "Name  Range: x" line (heading or paragraph) followed by
    # a line that starts with "Class N", with "Duration:" somewhere in those lines.
    texts = [clean(v) if k != 'table' else '' for k, v in lines]

    def is_spell_head(i):
        if lines[i][0] == 'table' or i + 1 >= len(lines) or lines[i + 1][0] == 'table':
            return False
        t = texts[i]
        if not t or len(t) > 100 or CLASS_LEVEL_RE.match(t):
            return False
        if not CLASS_LEVEL_RE.match(texts[i + 1]):
            return False
        return 'Duration:' in ' '.join(texts[i:i + 3])

    heads = [i for i in range(len(lines)) if is_spell_head(i)]
    head_set = set(heads)
    for i in heads:
        name = re.split(r'\s+Range:', texts[i])[0].strip()
        j = i + 1
        header = []
        while j < len(lines) and lines[j][0] != 'table' and (
                (CLASS_LEVEL_RE.match(texts[j]) and len(texts[j]) < 80) or texts[j].startswith(('Duration:', 'Range:'))):
            header.append(texts[j])
            j += 1
        rng = dur = None
        stop = r'(?:\s+Duration:|\s+Range:|\s+(?:Cleric|Magic-User|Druid|Illusionist|Necromancer|Spellcrafter)\s+\d|$)'
        for line in [texts[i]] + header:
            rng = rng or re.search(r'Range:\s*(.+?)' + stop, line)
            dur = dur or re.search(r'Duration:\s*(.+?)' + stop, line)
        body = []
        while j < len(lines) and j not in head_set and lines[j][0] != 'h':
            k2, v2 = lines[j]
            if k2 == 'table':
                rows = [[clean(c) for c in r] for r in v2]
                body.append({'type': 'table', 'rows': [r for r in rows if any(r)]})
            else:
                t = texts[j]
                if len(t) > 3 and t.isupper():
                    break
                body.append({'type': 'p', 'text': t})
            j += 1
        window = header
        key = spell_key(name)
        s = spells.setdefault(key, {'name': name.replace('*', '').strip(), 'reversible': '*' in name,
                                    'levels': {}, 'range': '', 'duration': '', 'description': [],
                                    'source': source})
        if not s['description']:
            s['description'] = body
            s['range'] = clean(rng.group(1)) if rng else s['range']
            s['duration'] = clean(dur.group(1)) if dur else s['duration']
        for cm in CLASS_LEVEL_RE.finditer(' '.join(window)):
            cls = CLASS_NAMES[cm.group(1).lower()]
            s['levels'].setdefault(cls, int(cm.group(2)))
        s['reversible'] = s['reversible'] or '*' in name


ZERO_SECTIONS = {
    'clerical orisons': ['cleric', 'druid'],
    'magic-user cantrips': ['magic-user', 'illusionist', 'necromancer', 'spellcrafter'],
    'necromancer cantrips': ['necromancer'],
}
ZERO_RE = re.compile(r"^([A-Z][A-Za-z' /-]{1,30}\*?):\s+(.+)$")


def extract_zero_level(lines, source, spells):
    classes = None
    for kind, val in lines:
        if kind == 'table':
            continue
        t = clean(val)
        if t.lower() in ZERO_SECTIONS:
            classes = ZERO_SECTIONS[t.lower()]
            continue
        m = ZERO_RE.match(t)
        if classes and m:
            raw = m.group(1)
            key = spell_key(raw)
            s = spells.setdefault(key, {'name': raw.replace('*', '').strip(), 'reversible': '*' in raw, 'levels': {},
                                        'range': "10'", 'duration': 'instantaneous',
                                        'description': [{'type': 'p', 'text': m.group(2)}], 'source': source})
            for c in classes:
                s['levels'].setdefault(c, 0)
        elif t in ('0 Level Spells',):
            classes = None


def main():
    folder = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'reference', 'odt')
    out_dir = os.path.join(ROOT, 'src', 'data', 'generated')
    os.makedirs(out_dir, exist_ok=True)

    monsters = []
    core = find_book(folder, 'Basic-Fantasy-RPG-Rules-r*.odt')
    fg = find_book(folder, 'Field-Guide-Omnibus-r*.odt')
    core_lines = read_odt(core) if core else None
    if core_lines:
        monsters += extract_monsters(core_lines, 'Core Rules', 'PART 6')
    else:
        print('WARNING: core rules .odt not found in', folder)
    if fg:
        monsters += extract_monsters(read_odt(fg), 'Field Guide Omnibus', 'MONSTERS')
    else:
        print('WARNING: Field Guide Omnibus .odt not found in', folder)

    spells = {}
    if core_lines:
        extract_spells(core_lines, 'Core Rules', spells)
    for pattern, src in [('BF-Druid-Supplement-r*.odt', 'Druid Supplement'),
                         ('BF-Illusionist-Supplement-r*.odt', 'Illusionist Supplement'),
                         ('BF-Necromancer-Supplement-r*.odt', 'Necromancer Supplement'),
                         ('BF-Spellcrafters-Supplement-r*.odt', 'Spellcrafter Supplement'),
                         ('BF-New-Spells-Supplement-r*.odt', 'New Spells Supplement')]:
        p = find_book(folder, pattern)
        if p:
            extract_spells(read_odt(p), src, spells)

    p = find_book(folder, 'BF-0-Level-Spells-Supplement-r*.odt')
    if p:
        extract_zero_level(read_odt(p), '0 Level Spells Supplement', spells)

    # Same spell under different names in different books.
    aliases = {'esp': 'mind reading', 'regeneration': 'regenerate', 'detect invisibility': 'detect invisible'}
    for alias, target in aliases.items():
        if alias in spells and target in spells:
            for c, lvl in spells.pop(alias)['levels'].items():
                spells[target]['levels'].setdefault(c, lvl)

    spell_list = sorted((s for s in spells.values() if s['levels']), key=lambda s: s['name'].lower())
    with open(os.path.join(out_dir, 'monsters.json'), 'w', encoding='utf-8') as f:
        json.dump(monsters, f, ensure_ascii=False, separators=(',', ':'))
    with open(os.path.join(out_dir, 'spells.json'), 'w', encoding='utf-8') as f:
        json.dump(spell_list, f, ensure_ascii=False, separators=(',', ':'))
    by_src = {}
    for m in monsters:
        by_src[m['source']] = by_src.get(m['source'], 0) + 1
    print('monsters:', len(monsters), by_src)
    print('spells:', len(spell_list), 'without description:',
          [s['name'] for s in spell_list if not s['description']][:40])


if __name__ == '__main__':
    main()

"""Read a player-supplied Windows build. Only derived local files go to the cache."""
import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from filecmp import cmp
from hashlib import sha256
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys
import time

import UnityPy
from UnityPy.helpers.TypeTreeGenerator import TypeTreeGenerator
from story import read_assembly
from journey import components, journeys, stream_keys, texture_key

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'local-content' / 'game'
TABLES = ('Act', 'Cmd', 'Egosa', 'Ending', 'KRep', 'Kitune', 'KusoComment',
          'Line', 'MobComment', 'SystemText', 'TenComment', 'Tooltip', 'Tweet', 'yakujo')
OTHER_LOCALES = re.compile(r'(Jp|En|Tw|Ko|Vn|Fr|It|Ge|Sp|Ru)$')
SOUNDS = set("""
BIOS_piko BIOS_HDD Boot Boot_Caution Log_In mainloop_normal mainloop_yami
mainloop_middle mainloop_happyarranged mainloop_emoarranged mainloop_shuban
game_start gamePlay Click click_error window_close pop_tooltip pop_tutorial
Notification jine_recieve jine_send_stamp tweet_change_top tweet_load twitter Train
command_execute status_down status_up status_showdiff stress_down stress_up_lv1
renewal purudown result_start endHaishin haisin_superchat day_start InternetOverdose8bit
event_happy event_emo event_yami event_kincho chime charin kakiin piporo piyo pien
kirarin InternetOverdose internetoverdose_offvocal internetoverdose_offvocal_sabi
ending_grand endng_normal ending_dead Mail LINE_Call Error Trash bank bluescreen
zugyaaaann gosogoso takepill_lv1 takepill_lv2 takepill_lv3 takepill_lv4 heartbeat tweet_kusorep
nadenade_1 nadenade_2 kari ideonSound ending_ginga ending_ideon ending_kenjo wind horrornoise_A horrornoise_B zarazaranoise_lv2
Odekake_zazaza mainloop_kenjo mainloop_gedarranged mainloop_normaledarranged
zubasi dosa chime_horror Tetehen gagagagaga yokan kuraiSelect
""".split())
END_LABELS = {'Staffroll': 'credits', 'Summary (1)': 'title', 'Thanks': 'thanks', 'EndingAchievementLabel': 'label'}


def publish(temp, path):
    try:
        if path.exists() and cmp(temp, path, shallow=False):
            return
        for delay in (0.05, 0.1, 0.25, 0.5, 1):
            try:
                temp.replace(path)
                return
            except PermissionError:
                time.sleep(delay)
        temp.replace(path)
    finally:
        temp.unlink(missing_ok=True)


def write_json(name, data):
    file = OUT / (name + '.json')
    temp = file.with_suffix('.tmp')
    temp.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':'), sort_keys=name == 'catalog'), 'utf-8')
    publish(temp, file)


def safe(name):
    return re.fullmatch(r'[a-zA-Z0-9_@ -]+', name) and len(name) < 110


def locale(row):
    return {k: v for k, v in row.items() if not OTHER_LOCALES.search(k)}


def ending_threads(asset, root):
    """Record the replies assigned to each static post, including untagged rows."""
    def walk(game_object):
        parts = dict(components(asset, game_object))
        if 'PoketterCellStatic2D' in parts:
            yield 'post', parts['PoketterCellStatic2D']['tweetType']
        elif 'KusoRepViewStatic2D' in parts:
            yield 'reply', parts['KusoRepViewStatic2D']['kRepType']
            return
        for ptr in parts.get('RectTransform', {}).get('m_Children', []):
            child = asset.objects[ptr['m_PathID']].read_typetree()
            yield from walk(asset.objects[child['m_GameObject']['m_PathID']].read_typetree())

    items = list(walk(root.read_typetree()))
    # NetShut stacks all replies above its one post. Grand nests each group.
    if items and items[0][0] == 'reply':
        items.reverse()
    threads = []
    for kind, value in items:
        if kind == 'post':
            threads.append({'post': value, 'replies': []})
        else:
            threads[-1]['replies'].append(value)
    return sorted(threads, key=lambda row: row['post'])


def map_places(asset, root):
    def lookup(ptr):
        return asset.objects[ptr['m_PathID']]

    def children(transform):
        for ptr in transform['m_Children']:
            rect = lookup(ptr).read_typetree()
            yield lookup(rect['m_GameObject']).read_typetree(), rect

    parts = dict(components(asset, root.read_typetree()))
    if 'Image' not in parts or not parts['Image']['m_Sprite']['m_PathID']:
        return []
    if lookup(parts['Image']['m_Sprite']).peek_name() != 'odekake_map_base':
        return []
    result = []
    for node, rect in children(parts['RectTransform']):
        button = dict(components(asset, node)).get('ActionButton')
        if not button:
            continue
        pos = rect['m_AnchoredPosition']
        size = rect['m_SizeDelta']
        place = {'action': button['actionType'], 'active': bool(node['m_IsActive']),
                 'x': round(pos['x']), 'y': -round(pos['y']),
                 'width': round(size['x']), 'height': round(size['y'])}
        # Pins, landmarks and captions use different anchors, including top-right
        # on the crowded eastern side. Resolve their centres relative to the button.
        for child, sub in children(rect):
            name = child['m_Name'].split(' ')[0].lower()
            if name not in ('symbol', 'pin', 'hint', 'text'):
                continue
            offsets = []
            for axis, sign in [('x', 1), ('y', -1)]:
                origin = (sub['m_AnchorMin'][axis] - .5) * size[axis]
                extent = sub['m_SizeDelta'][axis] or (24 if axis == 'y' and name == 'text' else 0)
                centre = (0.5 - sub['m_Pivot'][axis]) * extent
                offsets.append(round(sign * (origin + sub['m_AnchoredPosition'][axis] + centre)))
            if name == 'text':
                align = dict(components(asset, child))['TextMeshProUGUI']['m_HorizontalAlignment']
                place['align'] = {1: 'left', 4: 'right'}.get(align, 'center')
                offsets[0] += round(sub['m_SizeDelta']['x'] * {1: -.5, 4: .5}.get(align, 0))
            elif name == 'symbol':
                image = dict(components(asset, child))['Image']
                place['icon'] = lookup(image['m_Sprite']).peek_name()
            place[name] = offsets
        result.append(place)
    return result


def title_font(asset, font, text):
    # There is no TTF in this build. Read the static pixel font at its native
    # size, using the SDF contour for each printable cell in the credits title.
    atlas = asset.objects[font['m_AtlasTextures'][0]['m_PathID']].read().image
    indices = {chr(c['m_Unicode']): c['m_GlyphIndex'] for c in font['m_CharacterTable']}
    glyphs = {g['m_Index']: g for g in font['m_GlyphTable']}
    size = font['m_FaceInfo']['m_PointSize']
    rows = [''] * size
    for letter in text:
        glyph = glyphs[indices[letter]]
        r, metrics = glyph['m_GlyphRect'], glyph['m_Metrics']
        width = round(metrics['m_HorizontalAdvance'])
        x0 = r['m_X']
        y0 = atlas.height - r['m_Y'] - r['m_Height']
        for y in range(min(size, r['m_Height'])):
            bits = ''.join('1' if atlas.getpixel((x0 + x, y0 + y))[3] >= 128 else '0'
                           for x in range(r['m_Width']))
            rows[y] += bits.ljust(width, '0')
        for y in range(r['m_Height'], size):
            rows[y] += '0' * width
    return rows


def decode_tables(env):
    bundle = next(a for a in env.assets if a.name.startswith('CAB-'))
    data = {'EndScreen': {}, 'Journeys': journeys(bundle), 'Threads': {}}
    title = None
    for a in env.assets:
        for obj in a.objects.values():
            if obj.type.name == 'GameObject' and a.name == 'sharedassets1.assets' and obj.peek_name() in END_LABELS:
                for ref in obj.read_typetree()['m_Component']:
                    part = a.objects[ref['component']['m_PathID']]
                    if part.type.name == 'MonoBehaviour' and (text := part.read_typetree().get('m_text')):
                        data['EndScreen'][END_LABELS[obj.peek_name()]] = text
            if obj.type.name == 'GameObject' and a is bundle and obj.peek_name() in ('App_Poketter2D_Grand', 'App_Poketter2D_NetShut'):
                data['Threads'][obj.peek_name().split('_')[-1]] = ending_threads(a, obj)
            if obj.type.name == 'GameObject' and a.name.startswith('CAB-') and obj.peek_name() == 'Map':
                places = map_places(a, obj)
                if places:
                    data['Places'] = places
            if obj.type.name != 'MonoBehaviour':
                continue
            name = obj.peek_name()
            if name == 'PressStart2P SDF' and a.name == 'sharedassets0.assets':
                title = (a, obj.read_typetree())
            if name in TABLES and a.name == 'resources.assets':
                data[name] = [locale(row) for row in obj.read_typetree()['param']]
            elif name == 'ResourceLocalMaster' and a.name == 'resources.assets':
                # Folder numbers depend on the original order, including missing entries.
                data['Album'] = [{'title': row['Id'], 'file': row['FileName'].replace(' ', '')}
                                 for row in obj.read_typetree()['ResourceList']]
            elif name == 'Apps':
                rows = obj.read_typetree()['AppList']
                data['Apps'] = [{k: v for k, v in row.items() if not isinstance(v, dict)} for row in rows]
            elif name in ('AlphaNetas', 'BetaNetas'):
                data[name] = obj.read_typetree()['NetaList']
            elif name == 'SoundMaster':
                data['sounds'] = {s['Id']: a.objects[s['Clip']['m_PathID']].peek_name()
                                  for s in obj.read_typetree()['SoundList'] if s['Clip']['m_PathID']}
    missing = set((*TABLES, 'Apps', 'Places', 'AlphaNetas', 'Album')) - data.keys()
    if missing:
        raise ValueError(f'该版本缺少数据表 {missing}')
    if not all(data['Threads'].get(key) for key in ('Grand', 'NetShut')):
        raise ValueError('找不到结局推博布局')
    if not title or len(data['EndScreen']) != len(END_LABELS):
        raise ValueError('找不到完整的片尾界面')
    data['EndScreen']['bitmap'] = title_font(*title, data['EndScreen']['title'])
    data['Numbers'] = {ch: title_font(*title, ch) for ch in '0123456789/,+-↑↓→▶'}
    write_json('tables', data)
    return {k: len(v) for k, v in data.items()}


def export_ui(env):
    result = {}
    # UnityPy may enumerate files in a different order on a clean install.
    # Always take the original RGBA pointer over its compressed UI duplicate.
    for a in sorted(env.assets, key=lambda asset: asset.name):
        chinese_stamps = {}
        if a.name == 'resources.assets':
            stamps = next(obj for obj in a.objects.values() if obj.peek_name() == 'StampTypeToData')
            for row in stamps.read_typetree()['stampTypeToData']:
                sprite = a.objects[row['CnImage']['m_PathID']]
                chinese_stamps[sprite.read().m_RD.texture.path_id] = 'stamp_cn_' + sprite.peek_name()
        for obj in a.objects.values():
            if obj.type.name == 'Font' and ((a.name == 'sharedassets0.assets' and
                    obj.peek_name() in ('zpix', 'DinkieBitmap-9px', 'PixelMplus10-Regular')) or
                    (a.name.startswith('CAB-') and obj.peek_name() == 'DinkieBitmap-7px')):
                (OUT / (obj.peek_name() + '.ttf')).write_bytes(bytes(obj.read().m_FontData))
            if obj.type.name != 'Texture2D':
                continue
            name = texture_key(obj)
            if name.startswith('stream_') and name not in ('stream_cho_body', 'stream_cho_meta', 'stream_cho_end'):
                continue
            if not safe(name) or name.startswith(('bank_', 'sactx-', 'firework_', 'LDR_', 'Medium', 'kyouizon_')):
                continue
            if 'Atlas' in name or name in ('Font Texture', 'EmojiOne'):
                continue
            if name == 'cursor' and name in result:
                continue
            # Windows treats the small icon and the chat sticker as the same filename.
            if name == 'Pien':
                name = 'Pien_icon'
            if a.name == 'resources.assets' and name in result:
                name += '_' + str(obj.path_id)
            if name in result and a.name == 'sharedassets0.assets' and name == 'login':
                name = 'login_desktop'
            texture = obj.read()
            if texture.m_Width < 1 or texture.m_Height < 1:
                continue
            path = OUT / 'ui' / (name + '.png')
            texture.image.save(path, compress_level=3)
            result[name] = [texture.m_Width, texture.m_Height]
            if obj.path_id in chinese_stamps:
                sticker = chinese_stamps[obj.path_id]
                shutil.copyfile(path, OUT / 'ui' / (sticker + '.png'))
                result[sticker] = result[name]
    write_json('ui', result)
    return len(result)


def pictures(bundles):
    tables = json.loads((OUT / 'tables.json').read_text('utf-8'))
    refs = {r['ImageId'] for r in tables['Line']}
    refs.update(row['file'] for row in tables['Album'])
    for row in tables['Tweet']:
        refs.update((row['UraImageId'], row['OmoteImageId']))
    assets = {p.stem.rsplit('_', 1)[0].removeprefix('picturetextures_assets_'): p
              for p in bundles if p.name.startswith('picturetextures_assets_')}
    def picture(ref):
        bundle = assets.get(ref.lower())
        if not bundle or not safe(ref) or ref.startswith('tweet_selfie_cho_av'):
            return None
        env = UnityPy.load(str(bundle))
        texture = next((o for o in env.objects if o.type.name == 'Texture2D'), None)
        if texture is None:
            return None
        image = texture.read().image
        path = OUT / 'pictures' / (ref + '.png')
        temp = path.with_suffix('.tmp')
        image.save(temp, format='PNG', compress_level=3)
        publish(temp, path)
        return ref, image.size

    with ThreadPoolExecutor(max_workers=4) as pool:
        result = dict(filter(None, pool.map(picture, sorted(refs))))
    # Some album entries are embedded textures, not picturetextures bundles.
    # Point at the already exported image instead of storing a second copy.
    ui = json.loads((OUT / 'ui.json').read_text('utf-8'))
    for item in tables['Album']:
        name = item['file']
        if name not in result and name in ui and not name.startswith('tweet_selfie_cho_av'):
            result[name] = [*ui[name], 'ui']
    write_json('pictures', result)
    return len(result)


def audio(env):
    clips = {o.peek_name(): o for a in env.assets if a.name == 'sharedassets0.assets'
             for o in a.objects.values() if o.type.name == 'AudioClip' and o.peek_name() in SOUNDS}
    for name, obj in clips.items():
        path = OUT / 'sound' / (name + '.ogg')
        wav = next(iter(obj.read().samples.values()))
        temp = path.with_suffix('.tmp')
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', 'pipe:0', '-c:a', 'libvorbis',
                        '-q:a', '5', '-fflags', '+bitexact', '-f', 'ogg', '-y', str(temp)], input=wav, check=True)
        publish(temp, path)
    return len(clips)


def keyframes(words, sprite_curve):
    for time, curve, values in stream_keys(words):
        if curve == sprite_curve:
            yield round(time * 1000), round(values[-1])


def clip(file):
    env = UnityPy.load(str(file))
    clips = {}
    for a in env.assets:
        for obj in a.objects.values():
            if obj.type.name != 'AnimationClip':
                continue
            t = obj.read_typetree()
            name = t['m_Name']
            if not safe(name):
                continue
            if file.name.startswith('defaultlocalgroup') and name != 'BankAnimation_Chn' and not re.fullmatch(r'stream_ame_drag_[abcdg]', name):
                continue
            m = t['m_MuscleClip']
            mapping = t['m_ClipBindingConstant']['pptrCurveMapping']
            frames = []
            sprites = {}
            stream = m['m_Clip']['data']['m_StreamedClip']
            for at, index in keyframes(stream['data'], stream['curveCount']):
                if not 0 <= index < len(mapping) or not mapping[index]['m_PathID']:
                    continue
                pid = mapping[index]['m_PathID']
                if pid not in sprites:
                    sprite = a.objects[pid].read()
                    target = f'{name}-{len(sprites)}'
                    sprite.image.save(OUT / 'frames' / (target + '.png'), compress_level=2)
                    sprites[pid] = target
                if not frames or frames[-1][1] != sprites[pid]:
                    frames.append((at, sprites[pid]))
            if frames:
                clips[name] = dict(duration=round(m['m_StopTime'] * 1000), loop=m['m_LoopTime'], frames=frames)
    return clips


def animations(files):
    result = {}
    with ThreadPoolExecutor(max_workers=4) as pool:
        for data in pool.map(clip, files):
            result.update(data)
    write_json('animations', result)
    return len(result)


def medicine_movies(data):
    """Read only the named, silent MP4 clips from the player's local resource stream."""
    env = UnityPy.load(str(data / 'resources.assets'))
    exported = set()
    with (data / 'resources.resource').open('rb') as stream:
        for obj in env.objects:
            if obj.type.name != 'VideoClip':
                continue
            clip = obj.read_typetree()
            name = clip['m_Name'].lower()
            if not re.fullmatch(r'psyche([1-9]|[12][0-9]|3[0-2])', name):
                continue
            ref = clip['m_ExternalResources']
            if ref['m_Source'] != 'resources.resource' or not 0 < ref['m_Size'] <= 32 * 1024 * 1024:
                raise ValueError(f'无法读取本地过场 {name}')
            stream.seek(ref['m_Offset'])
            movie = stream.read(ref['m_Size'])
            if len(movie) != ref['m_Size'] or movie[4:8] != b'ftyp':
                raise ValueError(f'过场数据不完整 {name}')
            path = OUT / 'video' / (name + '.mp4')
            temp = path.with_suffix('.tmp')
            temp.write_bytes(movie)
            publish(temp, path)
            exported.add(name)
    if len(exported) != 32:
        raise ValueError(f'过场片段不完整，已找到 {len(exported)} / 32')
    return len(exported)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', nargs='?', type=Path, default=ROOT.parent / 'NEEDY GIRL OVERDOSE')
    parser.add_argument('--only', choices=['data', 'audio', 'ui', 'animation', 'story', 'pictures'])
    args = parser.parse_args()
    d = args.source.resolve()
    if d.name != 'Windose_Data':
        d = d / 'Windose_Data'
    aa = d / 'StreamingAssets' / 'aa'
    win = aa / 'StandaloneWindows64'
    if not (d / 'resources.assets').is_file() or not win.is_dir():
        sys.exit('找不到原游戏数据目录，请指定包含 Windose_Data 的 Windows 安装目录')
    if args.only in ('story', 'pictures') and not (OUT / 'tables.json').is_file():
        sys.exit('缺少本地数据表，请先运行 npm run import:local 完整导入。')
    if args.only == 'pictures' and not (OUT / 'ui.json').is_file():
        sys.exit('缺少本地界面图片，请先运行 npm run import:local 完整导入。')
    if args.only in (None, 'story') and not (ROOT / 'local-content/bin/ilspycmd.exe').is_file() and not shutil.which('dotnet'):
        sys.exit('第一次导入需要 .NET SDK，请先安装再重试。')
    if args.only in (None, 'audio') and not shutil.which('ffmpeg'):
        sys.exit('未找到 ffmpeg，请先将其加入 PATH。')
    for folder in ('frames', 'ui', 'sound', 'pictures', 'video'):
        (OUT / folder).mkdir(parents=True, exist_ok=True)
    report_file = OUT / 'catalog.json'
    fingerprint = sha256((aa / 'catalog.json').read_bytes()).hexdigest()
    info = json.loads(report_file.read_text('utf-8')) if report_file.exists() else {}
    if not args.only or info.get('source') != fingerprint:
        info = {'source': fingerprint}
    bundles = sorted(win.glob('*.bundle'))
    info['bundles'] = dict(Counter(p.stem.split('_')[0] for p in bundles))
    if args.only not in ('animation', 'story', 'pictures'):
        env = UnityPy.load(str(next(win.glob('defaultlocalgroup*.bundle'))),
                           *[str(d / n) for n in ('globalgamemanagers.assets', 'resources.assets',
                                                'sharedassets0.assets', 'sharedassets1.assets')])
        generator = TypeTreeGenerator('2022.3.22f1')
        generator.load_local_dll_folder(str(d / 'Managed'))
        env.typetree_generator = generator
        for key, fn in [('data', decode_tables), ('ui', export_ui), ('audio', audio)]:
            if not args.only or args.only == key:
                # Standalone resource streams can share a filename with a bundle stream.
                info[key] = fn(UnityPy.load(str(d / 'sharedassets0.assets')) if key == 'audio' else env)
                print(key, info[key], flush=True)
                write_json('catalog', info)
    if not args.only or args.only == 'pictures':
        info['pictures'] = pictures(bundles)
        print('pictures', info['pictures'], flush=True)
    if not args.only or args.only == 'story':
        tables = json.loads((OUT / 'tables.json').read_text('utf-8'))
        story = read_assembly(d, ROOT, tables)
        info['streams'] = len(story['streams'])
        info['events'] = len(story['events'])
        write_json('story', story)
        print('streams', info['streams'], 'events', info['events'], flush=True)
    if not args.only or args.only == 'animation':
        info['animation'] = animations([p for p in bundles if p.name.startswith(('streamameanimation_', 'streamchoanimation_', 'defaultlocalgroup_'))])
        info['medicineMovies'] = medicine_movies(d)
        print('animation', info['animation'], 'medicineMovies', info['medicineMovies'])
    write_json('catalog', info)


if __name__ == '__main__':
    main()


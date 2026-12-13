"""Derive table references and clip cues locally, without running game code."""
from pathlib import Path
import json
import re
import subprocess


def enum(source, name):
    block = re.search(r'public enum ' + name + r'\s*{([^}]+)}', source)[1]
    values, index = {}, 0
    for line in block.split(','):
        field = line.strip().split('=')
        if not field[0]:
            continue
        if len(field) > 1:
            index = int(field[1].strip())
        values[index] = field[0].strip()
        index += 1
    return values


def media(body):
    info = {}
    bgm = re.search(r'\.PlayBgmByType\(SoundType\.BGM_(\w+)', body)
    if bgm:
        info['music'] = bgm[1]
    camera = re.search(r'\.(?:PlayAnim|SetBaseAnim)\("(stream_ame_\w+)"', body)
    if camera:
        info['camera'] = camera[1]
    return info


def timeline(source):
    result = {}
    for match in re.finditer(r'public class (\w+) : LiveScenario\b(.*?)\n\t}', source, re.S):
        name, body = match.groups()
        name = re.sub(r'Netatip_(\w+)_Level(\d+)', r'\1_\2', name)
        title = re.search(r'title = NgoEx.TenTalk\("([^"]+)"', body)
        sequence = []
        for entry in re.findall(r'playing.Add\(new Playing\((.+?)\)\);', body):
            ids = re.findall(r'NgoEx\.(TenTalk|Kome)\("([^"]+)"', entry)
            clip = re.search(r'"(stream_\w+)"', entry)
            if not ids:
                if 'startRead: true' in entry:
                    sequence.append({'type': 'read', 'id': 'read'})
                elif entry in ('"first"', '"middle"', '"last"', '"rainbow"'):
                    sequence.append({'type': 'crowd', 'id': entry.strip('"')})
                elif entry.startswith('SoundType.SE_'):
                    sequence.append({'type': 'sound', 'id': entry[13:].split(',')[0], 'once': 'isloop: true' not in entry})
                elif entry.startswith('isJimaku: true, ""'):
                    sequence.append({'type': 'silent', 'id': clip[1] if clip else '',
                                     'animation': clip[1] if clip else '', 'once': 'isLoopAnim: false' in entry})
                continue
            kind, key = ids[0]
            action = {'type': 'speak' if kind == 'TenTalk' else 'comment', 'id': key}
            if clip:
                action['animation'] = clip[1]
            if 'showAnti: true' in entry:
                action['anti'] = True
            if kind == 'Kome' and len(ids) > 1:
                action['reply'] = ids[1][1]
                action['replies'] = [key for _, key in ids[1:]]
            if 'isBadComment: true' in entry:
                action['bad'] = True
            if 'isLoopAnim: false' in entry:
                action['once'] = True
            sequence.append(action)
        if sequence and not name.startswith('TestScenario'):
            result[name] = {'title': title[1] if title else '', 'cues': sequence, **media(body)}
    # The private stream has interactive prompts outside the normal Playing list.
    meta = re.search(r'public class Ending_Meta : NgoEvent\b(.*?)\n\t}', source, re.S)
    if meta and 'Ending_Meta_haishin' in result:
        sequence = []
        for kind, line in re.findall(r'(Speak|ShowButton[12])\(NgoEx\.TenTalk\("(\w+)"', meta[1]):
            if kind == 'Speak':
                sequence.append({'type': 'speak', 'id': line})
            else:
                sequence[-1].setdefault('choices', []).append(line)
        result['Ending_Meta_haishin'].update(cues=sequence, **media(meta[1]))
    return result


def scene_part(body, lines, posts):
    # The cache contains only data IDs and numeric deltas. No event code is run in the player.
    messages = re.findall(r'\.AddJineHistory\(JineType\.(\w+)', body)
    tweets = re.findall(r'\.(?:AddQueueWithKusoreps|AddTweet|AddQueue)\(TweetType\.(\w+)', body)
    stats = {'Love': 'love', 'Yami': 'dark', 'Stress': 'stress', 'Follower': 'followers'}
    changes = {}
    for name, value in re.findall(r'\.UpdateStatus\(StatusType\.(\w+), (-?\d+)\)', body):
        if name in stats:
            key = stats[name]
            changes[key] = changes.get(key, 0) + int(value)
    result = {'lines': [m for m in messages if m in lines], 'posts': [t for t in tweets if t in posts], **media(body)}
    if changes:
        result['changes'] = changes
    return result


def scene(body, lines, posts, continuations=None):
    # Limit the automatic path to a linear scene or a single set of alternatives.
    # Nested event callbacks must be handled explicitly, never flattened into one dialogue.
    if body.count('.StartOption(') > 1:
        return
    question = re.search(r'\.StartOption\(new List<JineType>\s*{([^}]+)}\)', body)
    if not question:
        if '.StartOption(' in body or '.OnChangeHistory.Where' in body:
            return
        return scene_part(body, lines, posts)
    answers = re.findall(r'JineType\.(\w+)', question[1])
    if not answers or any(key not in lines for key in answers):
        return
    result = scene_part(body[:question.start()], lines, posts)
    result['choices'] = {}
    for key in answers:
        arm = re.search(r'x\.Value\.id == JineType\.' + key +
                        r'\)\.Subscribe\((?:async )?delegate\s*\n([ \t]*)\{(.*?)\n\1\}', body, re.S)
        if not arm:
            return
        result['choices'][key] = scene_part(arm[2], lines, posts)
        if continuations:
            jump = re.search(r'\b(eventContinue\d+)\(\);', arm[2])
            if jump:
                result['choices'][key]['next'] = continuations[jump[1]]
    return result


def freeform(name, body, lines, posts):
    # The console fallback substitutes fixed options for the PC text box.
    pc = re.split(r'\n\t\tprivate async (?:void|UniTask) Consumer', body)[0]
    *prompts, response = pc.split('.StartMessage();')
    events = {}
    key = name
    for prompt in prompts:
        events[key] = {**scene_part(prompt, lines, posts), 'input': True}
        key += '/sent'
    if name == 'YamiHi_SukiHi_4' or name.endswith('/eventContinue3'):
        response, other = re.split(r'if \(!henjied\)|\belse\b', response, 1)
        events[name + '/other'] = scene_part(other, lines, posts)
    answer = scene(response, lines, posts) if '.StartOption(' in response else scene_part(response, lines, posts)
    if not prompts or answer is None:
        raise ValueError(f'无法解析自由回复 {name}')
    answer['lines'].extend(m for m in re.findall(r'JineType\.(\w+), ResponseType.IdMessage', response) if m in lines)
    events[key] = answer
    return events


def dialogue_chain(name, body, lines, posts):
    sections = re.split(r'\n\t\tprivate async (?:void|UniTask) (eventContinue\d+)\(\)', body)
    parts = {name: sections[0]}
    follows = {key: name + '/' + key for key in sections[1::2]}
    parts.update(zip(follows.values(), sections[2::2]))
    events = {}
    for key, text in parts.items():
        if '.StartMessage();' in text:
            events.update(freeform(key, text, lines, posts))
        elif key == 'Event_Yutabon/eventContinue3':
            # Three identical buttons lead to the same callback.
            options = re.findall(r'JineType\.(\w+_Option\d+)', text)
            events[key] = {**scene_part(text, lines, posts), 'repeat': len(options),
                           'choices': {options[0]: {'lines': [], 'posts': []}}}
        else:
            events[key] = scene(text, lines, posts, follows)
    if any(value is None for value in events.values()):
        raise ValueError(f'无法解析多轮对话 {name}')
    return events


def normal_ending(body, lines, posts):
    # The quiz is conditional on a message from day 15. Keep the correct
    # answer separate so the browser can match it to the player's own history.
    intro, rest = body.split('public async UniTask OnLonglineAsync()')
    quiz, success = rest.split('private async UniTask Seikai()')
    options = re.findall(r'JineType\.(Ending_Normal_JINE004_Option\d+)', intro)
    if len(options) != 5 or any(key not in lines for key in options):
        raise ValueError('无法识别结局选项')
    question = scene_part(quiz, lines, posts)
    question['choices'] = {key: {'lines': [], 'posts': []} for key in options}
    return {'Ending_Normal': scene_part(intro, lines, posts),
            'Ending_Normal/quiz': question, 'Ending_Normal/success': scene_part(success, lines, posts)}


def completed_days(bodies, lines, posts):
    """Data0 uses a fixed sequence of days, including a jump at the end."""
    days = {}
    for day in range(1, 31):
        key = 'Ending_Completed' if day == 1 else f'Ending_Completed_Day{day}'
        body = bodies[key]
        data = scene_part(body, lines, posts)
        data['actions'] = re.findall(r'\.ApplyStatus\(CmdType\.(\w+)\)', body)
        stream = re.search(r'\.alpha = AlphaType\.(\w+);.*?\.alphaLevel = (\d+);', body, re.S)
        if stream:
            data['stream'] = f'{stream[1]}_{stream[2]}'
        for field, value in re.findall(r'\.UpdateStatusToNumber\(StatusType\.(Follower|DayIndex), (\d+)\)', body):
            data['nextDay' if field == 'DayIndex' else 'followers'] = int(value)
        days[day] = data
    return days


def extract_events(source, tables):
    bodies = dict(re.findall(r'public class (\w+) : NgoEvent\b(.*?)\n\t}', source, re.S))
    messages = {r['Id'] for r in tables['Line'] if r['BodyCn'] not in ('', 'N/A', 'None')}
    posts = {r['Id'] for r in tables['Tweet']}
    pools = {}
    for pool, text in re.findall(r'List<string> (\w+) = new List<string>\s*{([^}]+)};',
                                 bodies.get('Event_Uzagarami_Kaiwa', '')):
        pools[pool] = re.findall(r'"(\w+)"', text)
    events = {}
    for name, body in bodies.items():
        if not name.startswith(('ChipGet_', 'Event_', 'Scenario_', 'Status_', 'Ending_', 'Kenjo_', 'StressHi_',
                                'YamiHi_', 'Action_OdekakeZikka', 'Action_Needy')):
            continue
        if name.startswith(('Ending_Completed', 'Scenario_loop', 'Event_Uzagarami')):
            continue
        if name == 'Ending_Normal':
            events.update(normal_ending(body, messages, posts))
            continue
        if name in ('Ending_Work', 'Ending_Yarisute', 'Event_Dialog', 'Event_NextDate', 'Event_MailInterview',
                    'Scenario_horror_day1_day', 'Scenario_horror_day4_day',
                    'Scenario_horror_day4_day_hakkyoed', 'Scenario_horror_day5_day', 'Event_Yutabon', 'Event_Yandeiru'):
            events.update(dialogue_chain(name, body, messages, posts))
            continue
        if name == 'Ending_Needy':
            events[name] = scene_part(body.split('.StartOption(')[0], messages, posts)
            continue
        if '.StartMessage();' in body:
            events.update(freeform(name, body, messages, posts))
            continue
        data = scene(body, messages, posts)
        if name == 'Ending_Av' and data:
            data['posts'] = [key for key in data['posts'] if key.endswith('_cn')] or data['posts'][:1]
        if data and (data['lines'] or data['posts'] or data.get('choices')):
            events[name] = data
    for name in pools:
        pools[name] = [key for key in pools[name] if key in events and events[key]['lines']]
    return {'events': events, 'pools': pools, 'completed': completed_days(bodies, messages, posts)}


def parse(source, tables):
    actions, genres = enum(source, 'ActionType'), enum(source, 'AlphaType')
    titles = enum(source, 'TenCommentType')
    unlocks = {}
    streams = timeline(source)
    for topic in sorted(tables['AlphaNetas'], key=lambda row: row['NetaType']):
        key = f"{genres[topic['NetaType']]}_{topic['level']}"
        # Some special broadcasts have no corresponding desktop action.
        if topic['level'] > 0:
            unlocks[key] = actions.get(topic['getJouken'], 'None')
            title = titles.get(topic['netaName'])
            if key in streams and title:
                streams[key]['title'] = title
            elif key == 'Hnahaisin_5' and title:
                # The original has just a start marker followed by an immediate cut.
                streams[key] = {'title': title, 'cues': [{'type': 'speak', 'id': title}]}
    if 'Haishin_Day0' not in streams:
        raise RuntimeError('未能识别此游戏版本的首次直播时间轴')
    places = [{'id': actions[p['action']], **{k: v for k, v in p.items() if k != 'action'}}
              for p in tables['Places']]
    excluded = {'Ending_None', 'Ending_Completed', 'Ending_NetShut'}
    ending_order = [key for key in enum(source, 'EndingType').values() if key not in excluded]
    draft = re.search(r'input\.text = NgoEx\.KituneFromType\("Kitune_Ending_Charisma_12".*?\)\s*\+\s*("(?:\\.|[^"\\])*")', source)
    tweet_ids, reply_ids = enum(source, 'TweetType'), enum(source, 'KusoRepType')
    threads = {key: [{'post': tweet_ids[row['post']], 'replies': [reply_ids[i] for i in row['replies']]}
                     for row in group] for key, group in tables['Threads'].items()}
    replies = {}
    for group in ['small', 'middle', 'large', 'Angel']:
        block = re.search(r'List<KusoRepType> ' + group + r'Kusoreps.*?{(.*?)};', source, re.S)
        if not block:
            raise RuntimeError(f'未能读取 {group} 回复列表')
        replies[group] = re.findall(r'KusoRepType\.(\w+)', block[1])
    return {'streams': streams, 'unlocks': unlocks, 'places': places, 'endingOrder': ending_order,
            'forumArt': json.loads(draft[1]) if draft else '', 'replies': replies, 'threads': threads,
            **extract_events(source, tables)}


def read_assembly(data: Path, root: Path, tables):
    exe = root / 'local-content' / 'bin' / 'ilspycmd.exe'
    if not exe.exists():
        subprocess.run(['dotnet', 'tool', 'install', 'ilspycmd', '--tool-path', str(exe.parent),
                        '--version', '9.1.0.7988'], check=True)
    source = subprocess.check_output([str(exe), '--disable-updatecheck',
                                      str(data / 'Managed' / 'Assembly-CSharp.dll')])
    return parse(source.decode('utf-8-sig', errors='replace'), tables)


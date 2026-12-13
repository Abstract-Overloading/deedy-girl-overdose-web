"""Resolve the four local train scenes and their keyframes."""
import struct
from zlib import crc32


def components(asset, game_object):
    for entry in game_object['m_Component']:
        comp = asset.objects[entry['component']['m_PathID']]
        name = comp.type.name
        if name == 'MonoBehaviour':
            _, script = struct.unpack_from('<iq', comp.get_raw_data(), 16)
            name = asset.objects[script].peek_name() if script in asset.objects else ''
        if name in ('RectTransform', 'Image', 'ActionButton', 'TextMeshProUGUI',
                    'PoketterCellStatic2D', 'KusoRepViewStatic2D'):
            yield name, comp.read_typetree()


def stream_keys(words):
    # A frame contains the time, number of keys and cubic coefficients per curve.
    buf = struct.pack('<%dI' % len(words), *words)
    offset = 0
    while offset < len(buf):
        time, count = struct.unpack_from('<fI', buf, offset)
        offset += 8
        for _ in range(count):
            curve, *values = struct.unpack_from('<I4f', buf, offset)
            offset += 20
            yield max(0, time), curve, values


def texture_key(obj):
    # Several train palettes share their texture names within the same bundle.
    name = obj.peek_name() or ''
    if name.startswith('odekake_') and not name.startswith('odekake_map_'):
        return name + '_' + str(obj.path_id)
    return name


def journeys(asset):
    variants = ['OdekakeAnimation' + suffix for suffix in ('', '_evening', '_night', '_galaxy')]
    objects = {(o.type.name, o.peek_name()): o for o in asset.objects.values()
               if o.type.name in ('GameObject', 'AnimationClip') and o.peek_name() in variants}
    fields = {crc32(attr.encode()): name for attr, name in (
        ('m_AnchoredPosition.x', 'x'), ('m_AnchoredPosition.y', 'y'), ('m_IsActive', 'visible'), ('m_Sprite', 'image'))}

    def sprite(ptr):
        if not ptr['m_PathID']:
            return ''
        item = asset.objects[ptr['m_PathID']].read()
        return texture_key(asset.objects[item.m_RD.texture.path_id])

    def build(name):
        layers = []
        by_path = {}

        def visit(node, path, parent):
            parts = dict(components(asset, node))
            rect, image = parts['RectTransform'], parts['Image']
            pos, size = rect['m_AnchoredPosition'], rect['m_SizeDelta']
            anchor, pivot = rect['m_AnchorMin'], rect['m_Pivot']
            pw, ph = (layers[parent]['width'], layers[parent]['height']) if parent >= 0 else (524, 356)
            layer = {
                'parent': parent, 'width': round(size['x']), 'height': round(size['y']),
                'left': round(anchor['x'] * pw - pivot['x'] * size['x']),
                'top': round((1 - anchor['y']) * ph - (1 - pivot['y']) * size['y']),
                'x': pos['x'], 'y': pos['y'], 'visible': node['m_IsActive'],
                'image': sprite(image['m_Sprite']),
                'color': '#' + ''.join('%02x' % round(image['m_Color'][k] * 255) for k in 'rgba'),
                'tracks': {},
            }
            by_path[crc32(path.encode())] = layer
            index = len(layers)
            layers.append(layer)
            for child in rect['m_Children']:
                tr = asset.objects[child['m_PathID']].read_typetree()
                go = asset.objects[tr['m_GameObject']['m_PathID']].read_typetree()
                visit(go, path + ('/' if path else '') + go['m_Name'], index)

        visit(objects['GameObject', name].read_typetree(), '', -1)
        clip = objects['AnimationClip', name].read_typetree()
        bindings = clip['m_ClipBindingConstant']
        tracks = bindings['genericBindings']
        stream = clip['m_MuscleClip']['m_Clip']['data']['m_StreamedClip']
        for at, curve, values in stream_keys(stream['data']):
            track = tracks[curve]
            field = fields[track['attribute']]
            layer = by_path[track['path']]
            if field == 'image':
                values = [sprite(bindings['pptrCurveMapping'][round(values[-1])])]
            layer['tracks'].setdefault(field, []).append([round(at, 6), *values])
        return layers

    return [build(name) for name in variants]


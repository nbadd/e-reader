"""Draws the same five out-of-copyright scenes with several fal models, to compare them side by side.
Needs FAL_KEY in the environment. Saves pictures and results.json in the folder given."""
import concurrent.futures, json, os, sys, time, urllib.error, urllib.request

OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
KEY = os.environ.get('FAL_KEY', '').strip()
LOOK = 'Photorealistic film still, natural light, real skin and fabric texture, 35mm lens, shallow depth of field. No text, no captions, no borders. '
COUNT = 'Count Dracula, a tall old man, clean shaven except for a long white moustache, high aquiline nose, massive eyebrows almost meeting, very pale skin, dressed head to foot in black'
SCENES = {
    'door': f'Night. The great wooden door of a ruined Transylvanian castle stands open. In the doorway is {COUNT}. He holds an antique silver lamp whose bare flame throws long quivering shadows on the stone.',
    'fire': f'{COUNT}, leaning against a carved stone mantel beside a blazing log fire in a castle dining room, a supper table laid behind him. Warm firelight on his face.',
    'tripod': 'A violent thunderstorm at night over the Surrey countryside in 1898. A monstrous metal tripod taller than the houses strides over young pine trees, steel ropes dangling from it, lit by a flash of lightning. A small horse cart lies overturned on the road below.',
    'dragon': 'An enormous ancient dragon with dark scales coils out of a stone barrow on a sea cliff at dusk, breathing fire. A grey-haired warrior king in mail stands before it behind a tall iron shield, sparks blowing past him.',
    'ice': 'A vast plain of broken Arctic sea ice under a pale sky. In the distance a gigantic figure in ragged furs drives a low sledge pulled by dogs. In the foreground, the frosted wooden rail of an 18th century sailing ship trapped in the ice.',
}
MODELS = {
    'z-image-turbo': ('fal-ai/z-image/turbo', 0.005, {'image_size': 'square_hd', 'output_format': 'jpeg'}),
    'seedream-4.5': ('fal-ai/bytedance/seedream/v4.5/text-to-image', 0.04, {'image_size': {'width': 2048, 'height': 2048}}),
    'flux-3': ('blackforestlabs/flux-3/text-to-image', 0.048, {'aspect_ratio': '1:1', 'output_format': 'jpeg'}),
    'nano-banana-2.1': ('google/nano-banana-2.1', 0.047, {'aspect_ratio': '1:1', 'output_format': 'jpeg'}),
}

def draw(model, scene):
    path, price, extra = MODELS[model]; row = {'model': model, 'scene': scene, 'listed_price': price}; start = time.time()
    try:
        # One try only, so a slow answer is never paid for twice.
        req = urllib.request.Request('https://fal.run/' + path, json.dumps({'prompt': LOOK + SCENES[scene], **extra}).encode(), {'Authorization': 'Key ' + KEY, 'Content-Type': 'application/json'})
        got = json.load(urllib.request.urlopen(req, timeout=180)); row['seconds'] = round(time.time() - start, 1)
        row['flagged'] = any(got.get('has_nsfw_concepts') or [])
        with urllib.request.urlopen(got['images'][0]['url'], timeout=60) as r, open(f'{OUT}/{model}_{scene}.img', 'wb') as f: f.write(r.read())
        row['ok'] = True
    except urllib.error.HTTPError as e: row.update(ok=False, error=f'{e.code} ' + e.read().decode(errors='replace')[:300])
    except Exception as e: row.update(ok=False, error=repr(e)[:300])
    print(json.dumps(row), flush=True); return row

with concurrent.futures.ThreadPoolExecutor(2) as pool:
    rows = list(pool.map(lambda a: draw(*a), [(m, s) for m in MODELS for s in SCENES]))
json.dump(rows, open(f'{OUT}/results.json', 'w'), indent=1)

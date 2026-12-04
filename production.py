"""Install and identify the selected local WanGP finetune."""
import json
import threading
from pathlib import Path

from engine import atomic_json
from setup_engine import download, fetch

MODEL_ID = 'webstudio_ltx23_uncensored_q4'
REPO = 'ChrisColeTech/LTX-2.3-uncensored-v1.4-FP8'
REVISION = '481bed5fe0ffa9def880c69afbf207a0099cb676'
WEIGHT = 'ltxv23_uncensored_v1.4_Q4_K_M.gguf'


def install(engine, update):
    dest = engine/'ckpts'/WEIGHT
    receipt = engine/'finetunes'/(MODEL_ID+'.receipt')
    profile = receipt.with_suffix('.json')
    if receipt.is_file() and profile.is_file() and dest.is_file():
        saved = json.loads(receipt.read_text(encoding='utf-8'))
        if dest.stat().st_size==saved['size'] and dest.stat().st_mtime_ns==saved['mtime']:
            return
    update('Hugging Face · Dateigröße und Prüfsumme abrufen',None)
    with fetch(f'https://huggingface.co/api/models/{REPO}/revision/{REVISION}?blobs=true') as response:
        info=json.load(response)
    revision=info['sha']
    if revision!=REVISION:
        raise ValueError('Ungültige Modellrevision.')
    weight=next((x for x in info['siblings'] if Path(x['rfilename']).name==WEIGHT),None)
    if not weight:
        raise ValueError('Der Q4_K_M-Checkpoint fehlt in der Modellrevision.')
    url=f"https://huggingface.co/{REPO}/resolve/{revision}/{weight['rfilename']}"
    lfs=weight['lfs']
    item={'url':url,'size':lfs['size'],'sha256':lfs['sha256']}
    download(item,dest,update)
    base=json.loads((engine/'defaults/ltx2_22B_distilled_gguf_q4_k_m.json').read_text(encoding='utf-8'))
    base['model'].update(name='LTX 2.3 Uncensored v1.4 Q4_K_M',URLs=[url],description='ChrisColeTech LTX 2.3 Uncensored v1.4 · GGUF Q4_K_M')
    profile.parent.mkdir(exist_ok=True)
    atomic_json(profile,base)
    atomic_json(receipt,{**item,'mtime':dest.stat().st_mtime_ns})


def start_production(studio):
    from resident import Resident
    runner=studio.runner
    if getattr(runner,'resident',None) is None:
        runner.resident=Resident(studio.engine,studio.data)
    with studio.setup_lock:
        if getattr(studio,'production',{}).get('state') in ('running','ready'):
            return
        studio.production={'state':'running','message':'Videomodell wird vorbereitet.'}
    def update(message,percent=None):
        studio.production={'state':'running','message':message,'percent':percent}
    def prepare():
        try:
            install(studio.engine,update)
            update('WanGP-Sitzung starten')
            runner.resident.start(update)
            studio.production={'state':'ready','message':'LTX 2.3 Uncensored Q4_K_M geladen · WanGP bereit'}
        except Exception as exc:
            studio.production={'state':'error','message':str(exc)}
    threading.Thread(target=prepare,daemon=True).start()

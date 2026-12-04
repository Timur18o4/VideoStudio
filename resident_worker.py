"""Executed with the engine's isolated Python interpreter."""
import json
import os
import sys
from pathlib import Path

def main():
    root,output=map(Path,sys.argv[1:3])
    model_id=sys.argv[3]
    output.mkdir(exist_ok=True,parents=True)
    sys.path.insert(0,str(root))
    os.chdir(root)
    from shared.api import init
    protocol=sys.stdout.buffer
    def emit(event):
        protocol.write(b'\n@WEBSTUDIO '+json.dumps(event).encode()+b'\n')
        protocol.flush()
    session=init(root=root,output_dir=output,cli_args=['--profile','4','--attention','sdpa','--no-mcp-webui'],console_output=False)
    # Same preload path as preload_model_when_switching in the pinned WanGP.
    # Keep these tensors in the exact runtime instance used by submit_task.
    wgp=session._ensure_runtime().module
    if not session.get_model_def(model_id):
        raise RuntimeError('WanGP erkennt das installierte Uncensored-Profil nicht.')
    def loading(phase,completed,total,component):
        emit({'loading':str(phase)+' · '+str(component),'step':completed,'total':total})
    wgp.wan_model,wgp.offloadobj=wgp.load_models(model_id,output_type=wgp.get_profile_type_for_model(model_id,0),
        loading_callback=wgp.offload.LoadingCallback(lambda:False,loading))
    wgp.reload_needed=False
    protocol.write(b'\n@WEBSTUDIO READY\n');protocol.flush()
    for msg in sys.stdin:
        try:
            folder=Path(json.loads(msg))
            settings=json.loads((folder/'settings.json').read_text(encoding='utf-8'))
            if settings.get('model_type')!=model_id:
                raise ValueError('Der Auftrag verwendet nicht das ausgewählte Uncensored-Modell.')
            job=session.submit_task(settings)
            for event in job.events.iter(timeout=.2):
                p=event.data
                if event.kind=='progress':
                    emit(dict(progress=p.progress,label=p.status or p.phase,step=p.current_step,total=p.total_steps))
                elif event.kind=='preview' and p.image is not None:
                    temp=folder/'live-preview.tmp'
                    try:
                        image=p.image.convert('RGB');image.thumbnail((960,720));image.save(temp,'JPEG')
                        temp.replace(folder/'live-preview.jpg');emit({'preview':True})
                    except OSError:
                        pass
                elif event.kind=='stream':
                    # Preserve diagnostics while keeping the protocol on separate lines.
                    for line in str(p.text).splitlines():
                        if line.strip():
                            protocol.write(('WanGP '+line+'\n').encode('utf-8','replace'))
                    protocol.flush()
            result=job.result()
            if not result.success:
                raise RuntimeError(' · '.join(e.message for e in result.errors) or 'WanGP-Auftrag fehlgeschlagen.')
            source=next((Path(f) for f in reversed(result.generated_files) if Path(f).suffix.lower()=='.mp4'),None)
            if source is None or not source.is_file():
                raise RuntimeError('WanGP lieferte keine MP4-Datei.')
            target=folder/'render';target.mkdir(exist_ok=True)
            import shutil
            path=Path(shutil.move(str(source),str(target/source.name)))
            emit({'file':str(path)})
        except Exception as exc:
            emit({'error':str(exc)})

if __name__=='__main__':
    main()

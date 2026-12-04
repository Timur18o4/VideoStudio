"""Private stdin/stdout connection to one local WanGP engine process."""
import json
import sys
import threading
import time
from pathlib import Path

from engine import engine_python, popen_engine, Runner

MARK=b'@WEBSTUDIO '

class Resident:
    def __init__(self,engine,data):
        self.engine,self.data=engine,data
        self.process=None
        self.start_lock=threading.Lock()
        self.closed=False

    def start(self,report=None):
        with self.start_lock:
            if self.closed:
                raise RuntimeError('Webstudio wird beendet.')
            if self.process and self.process.poll() is None:
                return self.process
            worker=Path(__file__).with_name('resident_worker.py')
            from production import MODEL_ID
            cmd=[str(engine_python(self.engine)),'-I','-X','utf8','-u',str(worker),str(self.engine),str(self.data/'wan-ausgabe'),MODEL_ID]
            process=popen_engine(cmd,self.engine,interactive=True)
            self.process=process
            with (self.data/'wan-start.log').open('ab') as log:
                for line in process.stdout:
                    if line.strip()==MARK+b'READY':
                        return process
                    if report and line.startswith(MARK):
                        event=json.loads(line[len(MARK):])
                        if 'loading' in event:
                            report(f"Videomodell laden · {event['loading']} · {event['step']}/{event['total']}")
                    log.write(line); log.flush()
            with (self.data/'wan-start.log').open('rb') as recent:
                recent.seek(max(0,recent.seek(0,2)-2048))
                lines=recent.read().decode('utf-8','replace').strip().splitlines()
            raise RuntimeError('WanGP-Start fehlgeschlagen. '+(lines[-1][:400] if lines else '')+' · Daten/wan-start.log')

    def close(self):
        self.closed=True
        process=self.process
        if process and process.poll() is None:
            Runner.stop_process(process)

    def render(self,runner,folder):
        process=self.start()
        with runner.lock:
            runner.cancelled()
            runner.proc=process
        try:
            process.stdin.write((json.dumps(str(folder.resolve()))+'\n').encode())
            process.stdin.flush()
            with (folder.parents[1]/'diagnose.log').open('ab') as log:
                for raw in process.stdout:
                    if not raw.startswith(MARK):
                        if not raw.strip(): continue
                        log.write(raw);log.flush()
                        runner.parse_progress(raw.decode('utf-8','replace'))
                        continue
                    event=json.loads(raw[len(MARK):])
                    if 'error' in event:
                        raise RuntimeError(event['error'])
                    if 'file' in event:
                        return Path(event['file'])
                    if 'progress' in event:
                        step,total=event.get('step'),event.get('total')
                        label=event.get('label') or 'Berechnung'
                        runner.render_activity(label,step,total)
                        log.write((f'[{step}/{total}] {label}\n').encode());log.flush()
                    if 'preview' in event:
                        runner.update(live_preview=f'/media/{folder.parents[1].name}/shots/{folder.name}/live-preview.jpg?v={time.time_ns()}')
            raise RuntimeError('WanGP wurde während der Berechnung beendet. Siehe Diagnoseprotokoll.')
        finally:
            with runner.lock:
                if runner.proc is process:
                    runner.proc=None

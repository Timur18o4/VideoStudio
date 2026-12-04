import subprocess
import zipfile
from pathlib import Path
import os

work = Path(__file__).resolve().parent
root = work.parent
source = root
out = root / "dist"
out.mkdir(parents=True, exist_ok=True)
files = ["app.py", "director.py", "engine.py", "episodes.py", "media.py", "setup_engine.py",
         "preview_worker.py", "updater.py", "version.py", "models.lock.json", "requirements-engine.lock",
         "update-trust.json", "LICENSE.md", "THIRD_PARTY_NOTICES.md", "web/favicon.svg", "web/emberhouse.json",
         "web/regie.js", "web/regie.css", "web/regie.html", "web/emberhouse.jpg","production.py","resident.py","resident_worker.py","requirements-frontend.txt"]
files.extend(p.relative_to(source).as_posix() for p in (source / "licenses").rglob("*") if p.is_file())
payload = out / "Webstudio-Regie.zip"
with zipfile.ZipFile(payload, "w", zipfile.ZIP_DEFLATED) as archive:
    for name in sorted(files):
        archive.write(source / name, name)
csc = Path(os.environ["WINDIR"]) / "Microsoft.NET/Framework64/v4.0.30319/csc.exe"
subprocess.run([str(csc), "/nologo", "/target:winexe", "/platform:x64", "/optimize+", "/utf8output",
                "/codepage:65001", "/reference:System.IO.Compression.dll",
                "/reference:System.IO.Compression.FileSystem.dll", "/reference:System.Windows.Forms.dll",
                f"/resource:{payload},Webstudio.zip", f"/win32icon:{work/'Webstudio.ico'}",
                f"/out:{out/'Webstudio.exe'}", str(work/"WebstudioLauncher.cs")], check=True)
print(out / "Webstudio.exe")

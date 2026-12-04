[CmdletBinding()]
param([string]$Ziel = 'E:\Scripte\VideoStudio', [switch]$OhneStart, [switch]$Emberhouse)
$ErrorActionPreference = 'Stop'
$source = Join-Path $PSScriptRoot 'Programm'
$starter = Join-Path $PSScriptRoot 'VideoStudio.cmd'
if (!(Test-Path -LiteralPath (Join-Path $source 'app.py'))) { throw 'Bitte zuerst das gesamte ZIP entpacken.' }

[IO.Directory]::CreateDirectory($Ziel) | Out-Null
$program = Join-Path $Ziel 'Programm'
$inPlace = (Resolve-Path -LiteralPath $source).Path -eq [IO.Path]::GetFullPath($program)
$marker = Join-Path $Ziel 'videostudio-prompt-installation.txt'
if (!(Test-Path -LiteralPath $marker)) {
    foreach ($name in 'Programm','.venv','VideoStudio.cmd') {
        if ((Test-Path -LiteralPath (Join-Path $Ziel $name)) -and !($inPlace -and $name -in 'Programm','VideoStudio.cmd')) {
            throw "In $Ziel besteht bereits eine andere Installation. Bitte einen eigenen Zielordner verwenden."
        }
    }
    Set-Content -LiteralPath $marker -Value 'VideoStudio Prompt-Installation' -Encoding ASCII
}
$python = Join-Path $Ziel '.venv\Scripts\python.exe'
if (!(Test-Path -LiteralPath $python)) {
    $venv = Join-Path $Ziel '.venv'
    $localPython = Join-Path $env:LOCALAPPDATA 'Programs\Python\Python312\python.exe'
    if (Test-Path -LiteralPath $localPython) {
        & $localPython -m venv $venv
    } elseif (Get-Command uv -ErrorAction SilentlyContinue) {
        $env:UV_PYTHON_INSTALL_DIR = Join-Path $Ziel 'Python'
        & uv venv --seed --python 3.12 $venv
    } elseif (Get-Command py -ErrorAction SilentlyContinue) {
        & py -3.12 -m venv $venv
    } else {
        throw 'Fuer die Oberflaeche bitte Python 3.12 oder uv installieren.'
    }
    if ($LASTEXITCODE -ne 0) { throw 'Die Python-Umgebung konnte nicht erstellt werden.' }
}
& $python -m pip install --disable-pip-version-check -r (Join-Path $source 'requirements-frontend.txt')
if ($LASTEXITCODE -ne 0) { throw 'Die Python-Pakete konnten nicht installiert werden. Nach Pruefung der Verbindung erneut starten.' }
if (!$inPlace) {
    [IO.Directory]::CreateDirectory($program) | Out-Null
    Get-ChildItem -LiteralPath $source | ForEach-Object { Copy-Item -LiteralPath $_.FullName -Destination $program -Recurse -Force }
}
$targetStarter = Join-Path $Ziel 'VideoStudio.cmd'
if ([IO.Path]::GetFullPath($starter) -ne [IO.Path]::GetFullPath($targetStarter)) {
    Copy-Item -LiteralPath $starter -Destination $targetStarter -Force
}
Write-Host "VideoStudio ist eingerichtet. Startdatei: $targetStarter"
if ($Emberhouse) {
    & $python -u (Join-Path $program 'app.py') --data (Join-Path $Ziel 'Daten') --emberhouse
    if ($LASTEXITCODE -ne 0) { throw 'Der Filmauftrag wurde nicht abgeschlossen. Die Diagnose steht oben im Fenster.' }
} elseif (!$OhneStart) {
    & $targetStarter
}

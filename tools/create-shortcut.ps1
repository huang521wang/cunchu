# Creates a desktop shortcut pointing at the launcher .bat in the project root.
# All paths are derived at runtime; no non-ASCII literals in this script.
$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$bat = Get-ChildItem -Path $root -Filter *.bat | Select-Object -First 1
if (-not $bat) { throw 'No .bat launcher found in project root.' }

$desktop = [Environment]::GetFolderPath('Desktop')
$lnk = Join-Path $desktop ($bat.BaseName + '.lnk')

$ws = New-Object -ComObject WScript.Shell
$sc = $ws.CreateShortcut($lnk)
$sc.TargetPath = $bat.FullName
$sc.WorkingDirectory = $root
$sc.Description = 'My Workbench'
$sc.Save()

Write-Output $lnk

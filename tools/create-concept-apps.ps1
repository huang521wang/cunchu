# Creates desktop shortcuts that open the concept pages as standalone app windows
# (browser --app mode = own window + own taskbar entry), with generated icons.
# All paths are derived at runtime; no non-ASCII literals in this script.
$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
# locate the concept folder at runtime (it is the one containing style.css)
$conceptDir = Get-ChildItem $root -Directory | Where-Object { Test-Path (Join-Path $_.FullName 'style.css') } | Select-Object -First 1
if (-not $conceptDir) { throw 'concept folder not found under project root.' }
$dir = $conceptDir.FullName
$iconsDir = Join-Path $dir 'icons'
$desktop = [Environment]::GetFolderPath('Desktop')

# pick a browser that supports --app mode
$candidates = @(
  (Join-Path ${env:ProgramFiles(x86)} 'Google\Chrome\Application\chrome.exe'),
  (Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe'),
  (Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe'),
  (Join-Path $env:ProgramFiles 'Microsoft\Edge\Application\msedge.exe')
)
$browser = $candidates | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if (-not $browser) { throw 'No Chrome/Edge found for app mode.' }
Write-Output ('BROWSER: ' + $browser)

# png -> ico
Add-Type -AssemblyName System.Drawing
Get-ChildItem $iconsDir -Filter *.png | ForEach-Object {
  $icoPath = [IO.Path]::ChangeExtension($_.FullName, '.ico')
  if (Test-Path $icoPath) { Remove-Item $icoPath -Force }
  $img = [System.Drawing.Image]::FromFile($_.FullName)
  $bmp = New-Object System.Drawing.Bitmap($img, 256, 256)
  $icon = [System.Drawing.Icon]::FromHandle($bmp.GetHicon())
  $fs = [System.IO.File]::Create($icoPath)
  $icon.Save($fs)
  $fs.Close()
  $img.Dispose()
  $bmp.Dispose()
  Write-Output ('ICO: ' + [IO.Path]::GetFileName($icoPath))
}

# desktop shortcuts for each concept page (skip index)
$ws = New-Object -ComObject WScript.Shell
$created = @()
[IO.Directory]::GetFiles($dir, '*.html') | ForEach-Object {
  $base = [IO.Path]::GetFileNameWithoutExtension($_)
  if ($base -eq 'index') { return }
  $lnk = Join-Path $desktop ($base + '.lnk')
  $sc = $ws.CreateShortcut($lnk)
  $sc.TargetPath = $browser
  $sc.Arguments = '--app="' + ([Uri]$_).AbsoluteUri + '" --window-size=1360,900'
  $sc.Description = 'Local concept draft (offline)'
  $ico = Join-Path $iconsDir (($base -split '-')[0] + '.ico')
  if (Test-Path $ico) { $sc.IconLocation = $ico }
  $sc.Save()
  $created += $lnk
  Write-Output ('LNK: ' + $base)
}

# report target/args back for verification
foreach ($lnk in $created) {
  $sc = $ws.CreateShortcut($lnk)
  Write-Output ('CHECK: ' + [IO.Path]::GetFileName($lnk) + ' | ' + $sc.TargetPath + ' | ' + $sc.Arguments)
}

# ============================================================================
# [桌宠升级·常驻前台观察器] fg-helper.ps1（v1.76）
# 1. 彻底取代旧版每 45 秒启一次 PowerShell + csc.exe 在 C 盘 %TEMP% 反复编译的做法。
# 2. 仅启动时编译一次 FG 类，临时目录强制落 D/E 盘（绝不写 C 盘）。
# 3. 常驻循环每 $IntervalSec 秒输出一行 "ProcessName|Title"（标题即读即弃，主进程不落盘）。
# ============================================================================
param(
  [int]$IntervalSec = 45
)

$ErrorActionPreference = 'SilentlyContinue'
# [Ch2 UTF-8 Fix] Force stdout UTF-8 without BOM so Chinese titles never garble on PowerShell 5.1
try {
  $utf8NoBom = New-Object System.Text.UTF8Encoding $false
  [Console]::OutputEncoding = $utf8NoBom
  $OutputEncoding = $utf8NoBom
} catch {}
try {
  $tmpDir = Join-Path (Split-Path -Parent $PSScriptRoot) 'habits\.tmp'
  if (-not (Test-Path $tmpDir)) { New-Item -ItemType Directory -Path $tmpDir -Force | Out-Null }
  $env:TEMP = $tmpDir
  $env:TMP  = $tmpDir
} catch {}

Add-Type -TypeDefinition @"
using System;
using System.Text;
using System.Runtime.InteropServices;
using System.Diagnostics;
public class FG {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet=CharSet.Auto)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  public static string Get() {
    IntPtr h = GetForegroundWindow();
    uint pid;
    GetWindowThreadProcessId(h, out pid);
    string name = "";
    try { name = Process.GetProcessById((int)pid).ProcessName; } catch {}
    StringBuilder t = new StringBuilder(200);
    GetWindowText(h, t, 200);
    string title = t.ToString();
    if (title.Length > 80) title = title.Substring(0, 80);
    return name + "|" + title.Replace("\r", " ").Replace("\n", " ");
  }
}
"@ -ErrorAction Stop

if ($IntervalSec -lt 10) { $IntervalSec = 10 }
while ($true) {
  try {
    $line = [FG]::Get()
    if ($line) {
      [Console]::Out.WriteLine($line)
      [Console]::Out.Flush()
    }
  } catch {}
  Start-Sleep -Seconds $IntervalSec
}

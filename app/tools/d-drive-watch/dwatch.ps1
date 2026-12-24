# D 盘掉线监测报警（USB 事故后续 · 2026-12-24）
# 背景：2026-12-19 00:20 USB 控制器被静默禁用导致 D 盘掉线、工作台全瘫（实录见 桌宠与外联-明日接续.md 第八节）
# 原理：计划任务每分钟跑一次本脚本；状态存在 C:\Users\Public（D 掉线时仍可用）
#       掉线瞬间（OK→DOWN）弹一次 toast + 记日志；恢复（DOWN→OK）再报一次，不刷屏
$flag = Join-Path $env:PUBLIC 'dwatch.state'
$log  = Join-Path $env:PUBLIC 'dwatch-alerts.log'
$prev = if (Test-Path $flag) { (Get-Content $flag -First 1) } else { 'OK' }
$ts   = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'

function Show-Toast($title, $text) {
  try {
    [void][Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
    [void][Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom, ContentType = WindowsRuntime]
    $xml = New-Object Windows.Data.Xml.Dom.XmlDocument
    $xml.LoadXml("<toast><visual><binding template='ToastGeneric'><text>$title</text><text>$text</text></binding></visual></toast>")
    $tn = New-Object Windows.UI.Notifications.ToastNotification($xml)
    [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('DWatch').Show($tn)
  } catch {
    # toast 失败退回气泡式输出，保证至少日志有记录
  }
}

$dOk = Test-Path 'D:\'
if (-not $dOk -and ($prev -ne 'DOWN')) {
  Set-Content $flag -Encoding ascii 'DOWN'
  Add-Content $log -Encoding utf8 "$ts ALERT D盘掉线：外置爱国者失联（工作台/模型/知识库都在上面）"
  Show-Toast '⚠ D 盘掉线' '工作台所在的外置盘不见了。先查 USB 线/接口；设备管理器里控制器若显示代码22，按事故手册提权跑 Enable-PnpDevice + pnputil /restart-device。'
} elseif ($dOk -and ($prev -eq 'DOWN')) {
  Set-Content $flag -Encoding ascii 'OK'
  Add-Content $log -Encoding utf8 "$ts RESUME D盘已恢复"
  Show-Toast 'D 盘回来了' '外置盘重新挂上。若工作台/桌宠没自启，双击「启动工作台」或跑 autostart 脚本。'
}
# D 在位时把公共日志镜像进 .shots（有差异才追，防重复）
if ($dOk -and (Test-Path $log)) {
  $mirror = 'D:\long.app\app\.shots\dwatch-alerts.log'
  try {
    $src = Get-Item $log
    $dst = if (Test-Path $mirror) { Get-Item $mirror } else { $null }
    if (-not $dst -or $src.LastWriteTime -gt $dst.LastWriteTime) { Copy-Item $log $mirror -Force }
  } catch {}
}

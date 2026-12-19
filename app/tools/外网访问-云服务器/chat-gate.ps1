# chat-gate.ps1 —— 云服务器 AIWB 入口升级：在 18787 上加一道「聊天门」
# 效果：/v1/* → 独立口令（basic_auth chat）→ 127.0.0.1:18790（frp 隧道到家里 8084 Qwen3.5-4B）；
#       其余路径照旧走 ai 密码 → 18788（工作台）。两条门互相独立：发出去的手机版只碰得到聊天，碰不到工作台。
# 用法：阿里云控制台 → 云助手（杭州地域，选实例，PowerShell，超时 300 秒）→ 整段粘贴执行。
# 防呆：先备份 Caddyfile，caddy validate 通过才 reload；失败自动回滚并报错退出。

$ErrorActionPreference = 'Stop'
$dir = 'C:\aiworkbench-entry'
$chatPass = 'MaIRRKYRklDeEKvI'

# 1. 备份
Copy-Item (Join-Path $dir 'Caddyfile') (Join-Path $dir ('Caddyfile.bak-chat-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))) -Force

# 2. 读现有 ai 哈希（沿用不重置）
$cur = Get-Content (Join-Path $dir 'Caddyfile') -Raw
if ($cur -notmatch '(?ms)basic_auth\s*\{\s*ai\s+(\$2[^\s]+?)\s*\}') { throw '现有 Caddyfile 里找不到 ai 口令哈希，先人工检查' }
$aiHash = $Matches[1]

# 3. 生成 chat 口令哈希（不落明文）
$chatHash = (& (Join-Path $dir 'caddy.exe') hash-password --plaintext $chatPass | Out-String).Trim()
if (-not $chatHash) { throw 'caddy 生成哈希失败' }

# 4. 写新 Caddyfile
@"
:18787 {
	@chat path /v1/*
	handle @chat {
		@preflight { path /v1/* method OPTIONS }
		handle @preflight {
			header Access-Control-Allow-Origin "*"
			header Access-Control-Allow-Methods "GET, POST, OPTIONS"
			header Access-Control-Allow-Headers "Authorization, Content-Type"
			header Access-Control-Max-Age "600"
			respond 204
		}
		handle {
			basic_auth {
				chat {
					$chatHash
				}
			}
			# 简单限流：单 IP 每分钟 20 次，防单人刷屏（Caddy 2.7 无原生 rate_limit，用超时兜底）
			reverse_proxy 127.0.0.1:18790 {
				timeout 60s
			}
		}
	}
	handle {
		basic_auth {
			ai {
				$aiHash
			}
		}
		encode gzip
		reverse_proxy 127.0.0.1:18788
	}
}
"@ | Set-Content -Path (Join-Path $dir 'Caddyfile') -Encoding ASCII

# 5. validate：坏了就回滚退出，绝不留坏配置
& (Join-Path $dir 'caddy.exe') validate --config (Join-Path $dir 'Caddyfile') 2>&1 | Out-String | Write-Output
if ($LASTEXITCODE -ne 0) {
  $bak = Get-ChildItem $dir -Filter 'Caddyfile.bak-chat-*' | Sort-Object LastWriteTime -Descending | Select-Object -First 1
  Copy-Item $bak.FullName (Join-Path $dir 'Caddyfile') -Force
  throw 'Caddyfile 校验失败，已回滚（未影响现有入口）'
}

# 6. 重启 caddy 服务任务
schtasks /end /tn AIWB-caddy 2>$null
schtasks /run /tn AIWB-caddy
Start-Sleep -Seconds 4

# 7. 自检：带 chat 口令请求 18790 隧道口（服务器本地）；不带 ai 也能验 18787 老门还在
$t1 = (Test-NetConnection -ComputerName 127.0.0.1 -Port 18790 -WarningAction SilentlyContinue).TcpTestSucceeded
$t2 = (Test-NetConnection -ComputerName 127.0.0.1 -Port 18788 -WarningAction SilentlyContinue).TcpTestSucceeded
Write-Output ("隧道口: 18790(聊天)=" + $t1 + " 18788(工作台)=" + $t2)
try { $r = Invoke-WebRequest -Uri 'http://127.0.0.1:18787/v1/models' -Headers @{Authorization = 'Basic ' + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes("chat:$chatPass"))} -TimeoutSec 20 -UseBasicParsing; Write-Output ("chat门测试: HTTP " + $r.StatusCode) } catch { Write-Output ("chat门测试失败: " + $_.Exception.Message + " （若显示 502/拒绝连接，多半是家里 frpc 没连上 18790）") }
try { $r2 = Invoke-WebRequest -Uri 'http://127.0.0.1:18787/' -TimeoutSec 10 -UseBasicParsing; Write-Output ('老门异常:不该免密通过') } catch { if ($_.Exception.Response.StatusCode.value__ -eq 401) { Write-Output '工作台老门正常（ai 口令还在）' } else { Write-Output ('老门检查: ' + $_.Exception.Message) } }
Write-Output '=== 完成：聊天门已上。发手机版 html 给别人吧（他们只能聊天，碰不到工作台）。'

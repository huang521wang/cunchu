# chat-gate v7 FINAL（含浏览器 CORS，14:29 实测生效） (2026-11-08 上线成功)：:18787 上开 /v1 聊天门（chat 口令+CORS）→127.0.0.1:18790→家里8084 Qwen3.5-4B
# kb(/kb/*) 与工作台(其余) 维持 ai 口令原样。validate 失败自动回滚（本仓 .bak-chat6 为上线前原文件）。
# 注意：AIWB-caddy 计划任务负责开机自启；本次上线后 caddy 经 WMI 拉起常驻（rc=0 pid 见任务记录），重启机器后由任务按新配置自起。
# 若云助手 /run 拉活失效（现象：listen=0），补救一条命令：
#   Invoke-WmiMethod -Class Win32_Process -Name Create -ArgumentList 'cmd /c cd /d C:\aiworkbench-entry && C:\aiworkbench-entry\caddy.exe run --config C:\aiworkbench-entry\Caddyfile >> C:\aiworkbench-entry\caddy-run.log 2>&1'
$ErrorActionPreference = 'Stop'
$dir = 'C:/aiworkbench-entry'
$chatPass = 'MaIRRKYRklDeEKvI'
Copy-Item "$dir/Caddyfile" "$dir/Caddyfile.bak-chat6" -Force
$cur = Get-Content "$dir/Caddyfile" -Raw
if ($cur -notmatch 'ai\s+(\$2[^\s]+)') { throw 'no ai hash' }
$aiHash = $Matches[1]
$chatHash = (& "$dir/caddy.exe" hash-password --plaintext $chatPass | Out-String).Trim()
if (-not $chatHash) { throw 'hash fail' }
$cfg = @"
:18787 {
	@pre method OPTIONS
	@chat path /v1/*
	@kb path /kb/* /mirror/* /deploy/*
	handle @pre {
		header Access-Control-Allow-Origin "*"
		header Access-Control-Allow-Methods "GET, POST, OPTIONS"
		header Access-Control-Allow-Headers "Authorization, Content-Type"
		header Access-Control-Max-Age "600"
		respond "" 204
	}
	handle @chat {
		header Access-Control-Allow-Origin "*"
		header Access-Control-Allow-Methods "GET, POST, OPTIONS"
		header Access-Control-Allow-Headers "Authorization, Content-Type"
		basic_auth {
			chat $chatHash
		}
		reverse_proxy 127.0.0.1:18790
	}
	handle @kb {
		basic_auth {
			ai $aiHash
		}
		encode gzip
		reverse_proxy 127.0.0.1:18789
	}
	handle {
		basic_auth {
			ai $aiHash
		}
		encode gzip
		reverse_proxy 127.0.0.1:18788
	}
}
"@
Set-Content -Path "$dir/Caddyfile" -Value $cfg -Encoding ASCII
& "$dir/caddy.exe" validate --config "$dir/Caddyfile" | Out-String | Write-Output
if ($LASTEXITCODE -ne 0) {
  Copy-Item "$dir/Caddyfile.bak-chat6" "$dir/Caddyfile" -Force
  throw 'validate failed rolled back'
}
schtasks /end /tn AIWB-caddy 2>$null | Out-Null
$r = Invoke-WmiMethod -Class Win32_Process -Name Create -ArgumentList 'cmd /c cd /d C:\aiworkbench-entry && C:\aiworkbench-entry\caddy.exe run --config C:\aiworkbench-entry\Caddyfile >> C:\aiworkbench-entry\caddy-run.log 2>&1'
Write-Output ('caddy rc=' + $r.ReturnValue + ' pid=' + $r.ProcessId)
Start-Sleep -Seconds 6
Write-Output ('listen=' + (Get-NetTCPConnection -LocalPort 18787 -State Listen -ErrorAction SilentlyContinue | Measure-Object).Count)

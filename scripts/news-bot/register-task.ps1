<#
 ニュース自動投稿を Windows タスクスケジューラーへ毎日 1 回で登録する。
 使い方: powershell -ExecutionPolicy Bypass -File register-task.ps1 -Time 08:00 [-EnvFile <bot.env のパス>] [-Count 5]
 実行ユーザーはこのスクリプトを実行したユーザー（ログオン中のみ動く）。
#>
param(
  [string]$Time = "08:00",
  [string]$EnvFile = (Join-Path $env:USERPROFILE ".config\hacker-noroshi\bot.env"),
  [int]$Count = 5,
  [string]$TaskName = "hacker-noroshi-news-bot"
)
$ErrorActionPreference = "Stop"
$run = Join-Path $PSScriptRoot "run.cmd"
$taskArgs = "/c `"`"$run`" --env-file `"$EnvFile`" --count $Count`""
$action = New-ScheduledTaskAction -Execute "cmd.exe" -Argument $taskArgs -WorkingDirectory $PSScriptRoot
$trigger = New-ScheduledTaskTrigger -Daily -At $Time
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 3)
$principal = New-ScheduledTaskPrincipal -UserId ([System.Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive
Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force | Out-Null
Write-Host "登録しました: $TaskName (毎日 $Time)"

# Registers the Detective Club Online server as a Windows scheduled task: starts at boot (no login needed) and,
# as a watchdog, every minute starts it again if it is not running (a second copy is never started).
# Separate from the TenetaSliv task: own name, own port (8788), own data folder.
# Run from an elevated PowerShell in the repository folder.
$repo = (Resolve-Path "$PSScriptRoot\..\..").Path
$node = (Get-Command node.exe).Source
$action = New-ScheduledTaskAction -Execute $node -WorkingDirectory $repo `
  -Argument "server\server.js --host 127.0.0.1 --port 8788 --data server\data --log server\data\server.log"
$boot = New-ScheduledTaskTrigger -AtStartup
$watchdog = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 1)
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
  -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew
$principal = New-ScheduledTaskPrincipal -UserId "SYSTEM" -LogonType ServiceAccount -RunLevel Highest
Register-ScheduledTask -TaskName "DetectiveClubOnline" -Action $action -Trigger @($boot, $watchdog) -Settings $settings -Principal $principal -Force | Out-Null
if ((Get-ScheduledTask -TaskName "DetectiveClubOnline").State -ne "Running") { Start-ScheduledTask -TaskName "DetectiveClubOnline" }
Write-Output "DetectiveClubOnline task registered ($repo)."

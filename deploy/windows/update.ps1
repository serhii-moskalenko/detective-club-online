# Pulls the latest code and restarts the server task. Games in progress are kept (server\data\rooms.json).
$repo = (Resolve-Path "$PSScriptRoot\..\..").Path
git -C $repo pull --ff-only
Stop-ScheduledTask -TaskName "DetectiveClubOnline" -ErrorAction SilentlyContinue
Start-Sleep -Seconds 2
Start-ScheduledTask -TaskName "DetectiveClubOnline"
Write-Output "Updated and restarted."

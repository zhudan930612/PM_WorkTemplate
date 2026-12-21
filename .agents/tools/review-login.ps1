$ErrorActionPreference='Stop'
$directory=[Environment]::GetFolderPath('Startup')
$watcher=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot 'review-watch.cjs')).Path
$name=Split-Path (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent) -Leaf
$linkPath=Join-Path $directory ($name+' - Prototype Review.lnk')
$shortcut=(New-Object -ComObject WScript.Shell).CreateShortcut($linkPath)
$shortcut.TargetPath=(Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
$shortcut.Arguments='"'+$watcher+'" --start'
$shortcut.WorkingDirectory=$PSScriptRoot
$shortcut.WindowStyle=7
$shortcut.Description='Local prototype review - 127.0.0.1'
$shortcut.Save()
Write-Output $linkPath

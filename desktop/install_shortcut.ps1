# Creates "LIRES" shortcuts on the Desktop and in the Start menu that start desktop\launcher.py without a console.
$root = Split-Path -Parent $PSScriptRoot
$pythonw = Join-Path $root 'backend\.venv\Scripts\pythonw.exe'
if (-not (Test-Path $pythonw)) { Write-Host "Not found: $pythonw"; exit 1 }
$shell = New-Object -ComObject WScript.Shell
$folders = @([Environment]::GetFolderPath('Desktop'), (Join-Path ([Environment]::GetFolderPath('StartMenu')) 'Programs'))
foreach ($folder in $folders) {
    $link = $shell.CreateShortcut((Join-Path $folder 'LIRES.lnk'))
    $link.TargetPath = $pythonw
    $link.Arguments = '"' + (Join-Path $root 'desktop\launcher.py') + '"'
    $link.WorkingDirectory = $root
    $link.IconLocation = (Join-Path $root 'desktop\lires.ico')
    $link.Description = 'LIRES - AI-assisted recruitment'
    $link.Save()
    Write-Host "Created $(Join-Path $folder 'LIRES.lnk')"
}

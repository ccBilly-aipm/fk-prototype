$ErrorActionPreference = 'Stop'

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$rootDir = Split-Path -Parent $scriptDir
$vbsPath = Join-Path $scriptDir 'launch-hidden.vbs'
$iconPath = Join-Path $scriptDir 'fk-prototype.ico'
$desktopDir = [Environment]::GetFolderPath('Desktop')

# Use explicit Unicode codepoints so PowerShell 5.1 reads the name identically regardless of file BOM/codepage
$cnName = -join ([char]0x539F, [char]0x578B, [char]0x5DE5, [char]0x4F5C, [char]0x53F0)
$shortcutPath = Join-Path $desktopDir "fk-prototype $cnName.lnk"

$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($shortcutPath)
$shortcut.TargetPath = Join-Path $env:WINDIR 'System32\wscript.exe'
$shortcut.Arguments = "//nologo `"$vbsPath`""
$shortcut.WorkingDirectory = $rootDir
$shortcut.Description = "Launch fk-prototype local workbench (http://localhost:4174)"
if (Test-Path $iconPath) {
  $shortcut.IconLocation = "$iconPath,0"
}
$shortcut.Save()

Write-Output "Created shortcut: $shortcutPath"

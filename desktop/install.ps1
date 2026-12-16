[CmdletBinding()]
param(
    [Alias('BridgeStartup')]
    [switch]$CompanionStartup,
    [switch]$AllowUsageDowngrade,
    [switch]$AllowModelsDowngrade
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'package-info.ps1')
& (Join-Path $PSScriptRoot 'build.ps1') -Publish
$desktopSource = Join-Path $PSScriptRoot 'output\app'
$desktopDestination = Join-Path $env:LOCALAPPDATA 'Programs\WebToolsDesktop'
$desktopPackage = Assert-WebToolsInstall -CandidateRoot $desktopSource -InstalledRoot $desktopDestination -AllowUsageDowngrade:$AllowUsageDowngrade -AllowModelsDowngrade:$AllowModelsDowngrade
if (Get-Process -Name 'WebTools.Desktop' -ErrorAction SilentlyContinue) {
    throw 'Close Web Tools Studio before installing the new build.'
}
if (Get-Process -Name 'WebTools.Companion' -ErrorAction SilentlyContinue) {
    throw 'Close Web Tools Bridge (WebTools.Companion) before installing the new build.'
}
New-Item -ItemType Directory -Path $desktopDestination -Force | Out-Null
Get-ChildItem -LiteralPath $desktopSource | Copy-Item -Destination $desktopDestination -Recurse -Force
$desktopExe = Join-Path $desktopDestination 'WebTools.Desktop.exe'
$desktopShell = New-Object -ComObject WScript.Shell
foreach ($desktopShortcutFolder in @([Environment]::GetFolderPath('Desktop'), (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'))) {
    $legacyDesktopShortcut = Join-Path $desktopShortcutFolder 'Web Tools Desktop.lnk'
    if (Test-Path -LiteralPath $legacyDesktopShortcut -PathType Leaf) { Remove-Item -LiteralPath $legacyDesktopShortcut -Force }
    $desktopShortcut = $desktopShell.CreateShortcut((Join-Path $desktopShortcutFolder 'Web Tools Studio.lnk'))
    $desktopShortcut.TargetPath = $desktopExe
    $desktopShortcut.IconLocation = "$desktopExe,0"
    $desktopShortcut.WorkingDirectory = $desktopDestination
    $desktopShortcut.Description = 'Web Tools Studio and activity on the Lenovo'
    $desktopShortcut.Save()
}
Write-Output "Installed Web Tools Studio: $desktopExe"
Write-Output "Source $($desktopPackage.SourceCommit); interface $($desktopPackage.InterfaceVersion); local source changes: $($desktopPackage.SourceDirty)"
if ($CompanionStartup) {
    $startupFolder = [Environment]::GetFolderPath('Startup')
    $legacyCompanionShortcut = Join-Path $startupFolder 'Web Tools Companion.lnk'
    if (Test-Path -LiteralPath $legacyCompanionShortcut -PathType Leaf) { Remove-Item -LiteralPath $legacyCompanionShortcut -Force }
    $companionShortcut = $desktopShell.CreateShortcut((Join-Path $startupFolder 'Web Tools Bridge.lnk'))
    $companionShortcut.TargetPath = Join-Path $desktopDestination 'companion\WebTools.Companion.exe'
    $companionShortcut.WorkingDirectory = Join-Path $desktopDestination 'companion'
    $companionShortcut.WindowStyle = 7
    $companionShortcut.Description = 'Web Tools Bridge background service for Web Tools Studio and the private phone view'
    $companionShortcut.Save()
}

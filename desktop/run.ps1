[CmdletBinding()]
param(
    [Alias('Laptop')]
    [switch]$Lenovo,
    [Alias('Companion')]
    [switch]$Bridge
)
$ErrorActionPreference = 'Stop'
if ($Lenovo -and $Bridge) { throw 'Choose either -Lenovo or -Bridge.' }
& (Join-Path $PSScriptRoot 'build.ps1')
$desktopExe = Join-Path $PSScriptRoot 'App\bin\Release\net8.0-windows\WebTools.Desktop.exe'
$desktopArguments = if ($Bridge) { @('--bridge') } elseif ($Lenovo) { @('--lenovo') } else { @() }
if ($desktopArguments.Count) { Start-Process -FilePath $desktopExe -ArgumentList $desktopArguments }
else { Start-Process -FilePath $desktopExe }

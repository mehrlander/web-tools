[CmdletBinding()]
param(
    [Alias('Laptop')]
    [switch]$Lenovo,
    [switch]$Companion
)
$ErrorActionPreference = 'Stop'
if ($Lenovo -and $Companion) { throw 'Choose either -Lenovo or -Companion.' }
& (Join-Path $PSScriptRoot 'build.ps1')
$desktopExe = Join-Path $PSScriptRoot 'App\bin\Release\net8.0-windows\WebTools.Desktop.exe'
$desktopArguments = if ($Companion) { @('--companion') } elseif ($Lenovo) { @('--lenovo') } else { @() }
if ($desktopArguments.Count) { Start-Process -FilePath $desktopExe -ArgumentList $desktopArguments }
else { Start-Process -FilePath $desktopExe }

---
class: readme
---

# batch

Windows `.bat` files meant to be dropped into `%USERPROFILE%\Downloads\` and run
from the **Batch Bridge**, the local page the PC serves on the home network, which
lists that folder's batch files with a Run button. So the phone taps a link and
the PC does the work, which is the same division of labor as
[`shortcut-tools`](https://github.com/mehrlander/shortcut-tools): the device is
the expensive resource, and anything a real computer can do belongs on the real
computer.

Each file here is self-contained. Most are a two-line `.bat` header that hands
the rest of the file to PowerShell, so one file downloads, one file runs, and
there is nothing to unzip or install.

| File | Does |
| --- | --- |
| [`whats-listening.bat`](whats-listening.bat) | Lists every TCP port the PC is listening on, says which ones a phone on the same Wi-Fi can reach and which are loopback-only, asks each one whether it speaks HTTP, and writes `whats-listening.html` beside itself with the reachable ones as tappable links. |

## The header

```bat
@echo off
powershell -NoProfile -ExecutionPolicy Bypass -Command "$self='%~f0'; $s=[IO.File]::ReadAllText($self); iex $s.Substring($s.IndexOf('#PS'+'START'))"
exit /b

#PSSTART
```

`cmd` reads a batch file line by line as it runs it, so `exit /b` stops it before
it ever parses the PowerShell below. The marker is written as `'#PS'+'START'` in
the header for one reason: spelled out, `IndexOf` would find the copy on the
header line itself and hand PowerShell the `powershell` invocation as its first
statement.

Write for **Windows PowerShell 5.1**, the version that ships with Windows: no
ternary, no `??`, no `&&`, no `ForEach-Object -Parallel`. Details in the
[`windows-powershell`](../../skills/windows-powershell/SKILL.md)
skill.

@echo off
powershell -NoProfile -ExecutionPolicy Bypass -Command "$self='%~f0'; $s=[IO.File]::ReadAllText($self); iex $s.Substring($s.IndexOf('#PS'+'START'))"
exit /b

#PSSTART
# whats-listening: inventory every TCP port this PC is listening on, say which
# ones a phone on the same Wi-Fi can actually reach, and ask each one whether it
# speaks HTTP. Writes a tappable HTML report next to this .bat and prints the
# same table to stdout.

$here  = Split-Path -Parent $self
$out   = Join-Path $here 'whats-listening.html'
$stamp = Get-Date -Format 'yyyy-MM-dd HH:mm'

# --- the PC's own LAN address, the one a phone would type -------------------
$lan = (Get-NetIPConfiguration |
        Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq 'Up' } |
        Select-Object -First 1).IPv4Address.IPAddress
if (-not $lan) {
  $lan = (Get-NetIPAddress -AddressFamily IPv4 |
          Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } |
          Select-Object -First 1).IPAddress
}

# --- every listening TCP port, folded together by port ---------------------
$ports = @{}
foreach ($c in (Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue)) {
  $p = [int]$c.LocalPort
  if (-not $ports.ContainsKey($p)) {
    $ports[$p] = [PSCustomObject]@{
      Port   = $p
      Addrs  = (New-Object 'System.Collections.Generic.List[string]')
      ProcId = [int]$c.OwningProcess
      Proc   = ''
      Reach  = ''
      IsHttp = $false
      Status = ''
      Title  = ''
    }
  }
  $ports[$p].Addrs.Add([string]$c.LocalAddress)
}

# --- does anything answer HTTP there ---------------------------------------
function Probe([int]$port) {
  $r = [PSCustomObject]@{ IsHttp = $false; Status = ''; Title = '' }
  $resp = $null
  try {
    $req = [System.Net.HttpWebRequest]::Create("http://127.0.0.1:$port/")
    $req.Timeout = 1200
    $req.ReadWriteTimeout = 1200
    $req.AllowAutoRedirect = $false
    $req.UserAgent = 'whats-listening'
    $resp = $req.GetResponse()
  } catch [System.Net.WebException] {
    # a 401 or 404 is still an HTTP server, and often the interesting one
    $resp = $_.Exception.Response
  } catch { }

  if ($resp) {
    $r.IsHttp = $true
    $r.Status = [string][int]$resp.StatusCode + ' ' + [string]$resp.StatusDescription
    try {
      $sr  = New-Object System.IO.StreamReader($resp.GetResponseStream())
      $buf = New-Object char[] 8192
      $n   = $sr.Read($buf, 0, 8192)
      if ($n -gt 0) {
        $body = -join $buf[0..($n - 1)]
        $m = [regex]::Match($body, '(?is)<title[^>]*>(.*?)</title>')
        if ($m.Success) { $r.Title = $m.Groups[1].Value.Trim() }
      }
      $sr.Close()
    } catch { }
    $resp.Close()
  }
  $r
}

$rows = foreach ($k in ($ports.Keys | Sort-Object)) {
  $e  = $ports[$k]
  $pr = Get-Process -Id $e.ProcId -ErrorAction SilentlyContinue
  if ($pr) { $e.Proc = $pr.ProcessName } else { $e.Proc = 'pid ' + $e.ProcId }

  $anywhere = $e.Addrs | Where-Object { $_ -eq '0.0.0.0' -or $_ -eq '::' -or $_ -eq $lan }
  if ($anywhere) { $e.Reach = 'phone' } else { $e.Reach = 'PC only' }

  $p = Probe $e.Port
  $e.IsHttp = $p.IsHttp
  $e.Status = $p.Status
  $e.Title  = $p.Title
  $e
}

# HTTP first, phone-reachable first inside that, then by port
$rows = $rows | Sort-Object @{ Expression = { -not $_.IsHttp } },
                           @{ Expression = { $_.Reach -ne 'phone' } },
                           Port

# --- stdout, so this is useful even with no way to open the HTML -----------
''
'LAN address: ' + $lan + '   scanned: ' + $stamp
''
'{0,-7} {1,-8} {2,-20} {3}' -f 'PORT', 'REACH', 'PROCESS', 'ANSWERED'
'-' * 78
foreach ($r in $rows) {
  if ($r.IsHttp) {
    $what = 'HTTP ' + $r.Status
    if ($r.Title) { $what = $what + ' - ' + $r.Title }
  } else {
    $what = 'not HTTP'
  }
  '{0,-7} {1,-8} {2,-20} {3}' -f $r.Port, $r.Reach, $r.Proc, $what
  if ($r.IsHttp -and $r.Reach -eq 'phone') { '        http://' + $lan + ':' + $r.Port + '/' }
}
''

# --- the report ------------------------------------------------------------
$tr = foreach ($r in $rows) {
  $url = 'http://' + $lan + ':' + $r.Port + '/'

  if ($r.IsHttp -and $r.Reach -eq 'phone') {
    $link = '<a class="link link-primary font-mono" href="' + $url + '">' + $url + '</a>'
  } elseif ($r.IsHttp) {
    $link = '<span class="font-mono opacity-40">http://127.0.0.1:' + $r.Port + '/ &middot; loopback only</span>'
  } else {
    $link = '<span class="opacity-30">-</span>'
  }

  if ($r.Reach -eq 'phone') {
    $badge = '<span class="badge badge-success badge-sm">phone</span>'
  } else {
    $badge = '<span class="badge badge-ghost badge-sm">PC only</span>'
  }

  if ($r.IsHttp) {
    $what = $r.Status
    if ($r.Title) { $what = $what + ' &middot; ' + [Net.WebUtility]::HtmlEncode($r.Title) }
    $dim = ''
  } else {
    $what = '<span class="opacity-30">not HTTP</span>'
    $dim  = ' class="opacity-50"'
  }

  '<tr' + $dim + '><td class="font-mono">' + $r.Port + '</td><td>' + $badge +
  '</td><td>' + $r.Proc + '</td><td>' + $what + '</td><td>' + $link + '</td></tr>'
}
$tbody = $tr -join "`n"

$html = @"
<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>What is listening on $lan</title>
<script src="https://cdn.jsdelivr.net/combine/npm/@tailwindcss/browser@4"></script>
<link href="https://cdn.jsdelivr.net/combine/npm/daisyui@5/themes.css,npm/daisyui@5" rel="stylesheet">
</head><body class="p-4 sm:p-8">
<div class="max-w-3xl mx-auto space-y-4">
  <div>
    <div class="text-xs uppercase tracking-widest opacity-60">Local automation</div>
    <h1 class="text-3xl font-bold">What is listening</h1>
    <p class="opacity-70">$lan &middot; scanned $stamp</p>
  </div>
  <div class="overflow-x-auto">
    <table class="table table-sm">
      <thead><tr><th>Port</th><th>Reach</th><th>Process</th><th>Answered</th><th>Address</th></tr></thead>
      <tbody>
$tbody
      </tbody>
    </table>
  </div>
  <div class="alert alert-info text-sm">
    <span><b>Reach</b> is about binding, not the firewall. A port bound to 127.0.0.1 answers on this PC only, so no phone reaches it whatever the Wi-Fi says. A token in the query string is the app's own secret, invisible from out here: copy it from wherever the app printed it.</span>
  </div>
</div></body></html>
"@

[IO.File]::WriteAllText($out, $html, [Text.Encoding]::UTF8)
'report written: ' + $out

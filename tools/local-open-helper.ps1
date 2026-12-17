# 思图思维导图 · 本机打开助手
# 可选组件：在 127.0.0.1:18765 提供本地接口，让网页可以调用电脑默认软件打开附件，或弹出「打开方式」让用户选择程序。
# 只接受本机 file:// 页面（Origin: null）的请求；只把附件写入临时目录后打开，不读取任意本地路径。
$ErrorActionPreference = 'Stop'
$Port = 18765
$TempDir = Join-Path $env:TEMP 'situ-mindmap-open'
if (-not (Test-Path $TempDir)) { New-Item -ItemType Directory -Path $TempDir -Force | Out-Null }

try {
  $listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $Port)
  $listener.Start()
} catch {
  Write-Host ("[错误] 端口 " + $Port + " 启动失败（可能助手已在运行）：" + $_.Exception.Message)
  Read-Host '按回车退出'
  exit 1
}

Write-Host '============================================================'
Write-Host '  思图思维导图 · 本机打开助手 已启动'
Write-Host ("  监听地址：http://127.0.0.1:" + $Port)
Write-Host '  现在可以在软件里用「默认软件打开」或「选择打开方式」打开附件。'
Write-Host '  保持本窗口开启；关闭本窗口即停止助手。'
Write-Host '============================================================'

function Get-HeaderValue($headers, $name) {
  foreach ($k in $headers.Keys) {
    if ($k.ToLowerInvariant() -eq $name.ToLowerInvariant()) { return [string]$headers[$k] }
  }
  return ''
}

function Send-Response($stream, [int]$status, [string]$statusText, [string]$origin, [byte[]]$body, [string]$contentType) {
  if ($null -eq $body) { $body = New-Object byte[] 0 }
  if (-not $contentType) { $contentType = 'application/json; charset=utf-8' }
  $sb = New-Object System.Text.StringBuilder
  [void]$sb.Append("HTTP/1.1 " + $status + " " + $statusText + "`r`n")
  [void]$sb.Append("Content-Type: " + $contentType + "`r`n")
  [void]$sb.Append("Content-Length: " + $body.Length + "`r`n")
  [void]$sb.Append("Access-Control-Allow-Origin: " + $(if ($origin) { $origin } else { 'null' }) + "`r`n")
  [void]$sb.Append("Access-Control-Allow-Methods: GET, POST, OPTIONS`r`n")
  [void]$sb.Append("Access-Control-Allow-Headers: X-Situ-Helper, Content-Type`r`n")
  [void]$sb.Append("Access-Control-Max-Age: 600`r`n")
  [void]$sb.Append("Cache-Control: no-store`r`n")
  [void]$sb.Append("Connection: close`r`n`r`n")
  $head = [System.Text.Encoding]::ASCII.GetBytes($sb.ToString())
  $stream.Write($head, 0, $head.Length)
  if ($body.Length -gt 0) { $stream.Write($body, 0, $body.Length) }
  $stream.Flush()
}

function Send-Json($stream, [int]$status, [string]$statusText, [string]$origin, $obj) {
  $json = $obj | ConvertTo-Json -Compress -Depth 4
  $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
  Send-Response $stream $status $statusText $origin $bytes 'application/json; charset=utf-8'
}

function Test-OriginAllowed([string]$origin) {
  if ([string]::IsNullOrWhiteSpace($origin)) { return $true }
  $o = $origin.Trim()
  if ($o -eq 'null') { return $true }
  if ($o -like 'file://*') { return $true }
  return $false
}

function Sanitize-FileName([string]$name) {
  if ([string]::IsNullOrWhiteSpace($name)) { return 'attachment.bin' }
  $n = [System.IO.Path]::GetFileName($name)
  $invalid = [System.IO.Path]::GetInvalidFileNameChars()
  $chars = $n.ToCharArray()
  for ($i = 0; $i -lt $chars.Length; $i++) {
    if ($invalid -contains $chars[$i]) { $chars[$i] = '_' }
  }
  $n = (-join $chars).Trim().TrimEnd('.')
  if ([string]::IsNullOrWhiteSpace($n)) { $n = 'attachment.bin' }
  if ($n.Length -gt 120) {
    $ext = [System.IO.Path]::GetExtension($n)
    if ($ext.Length -gt 20) { $ext = '' }
    $n = $n.Substring(0, 120 - $ext.Length) + $ext
  }
  return $n
}

try {
  while ($true) {
    $client = $listener.AcceptTcpClient()
    try {
      $client.ReceiveTimeout = 15000
      $client.SendTimeout = 15000
      $stream = $client.GetStream()
      $stream.ReadTimeout = 15000
      $ms = New-Object System.IO.MemoryStream
      $buf = New-Object byte[] 65536
      $headerEnd = -1
      while ($headerEnd -lt 0) {
        $n = $stream.Read($buf, 0, $buf.Length)
        if ($n -le 0) { break }
        $ms.Write($buf, 0, $n)
        $arr = $ms.ToArray()
        for ($i = 0; $i -le $arr.Length - 4; $i++) {
          if ($arr[$i] -eq 13 -and $arr[$i + 1] -eq 10 -and $arr[$i + 2] -eq 13 -and $arr[$i + 3] -eq 10) { $headerEnd = $i; break }
        }
        if ($ms.Length -gt 1048576) { break }
      }
      if ($headerEnd -lt 0) { $client.Close(); continue }
      $all = $ms.ToArray()
      $headText = [System.Text.Encoding]::ASCII.GetString($all, 0, $headerEnd)
      $lines = $headText -split "`r`n"
      $reqParts = $lines[0] -split ' '
      $method = if ($reqParts.Length -gt 0) { $reqParts[0].ToUpperInvariant() } else { '' }
      $path = if ($reqParts.Length -gt 1) { ($reqParts[1] -split '\?')[0] } else { '/' }
      $headers = @{}
      for ($li = 1; $li -lt $lines.Length; $li++) {
        $idx = $lines[$li].IndexOf(':')
        if ($idx -gt 0) { $headers[$lines[$li].Substring(0, $idx).Trim()] = $lines[$li].Substring($idx + 1).Trim() }
      }
      $contentLength = 0
      $cl = Get-HeaderValue $headers 'Content-Length'
      if ($cl) { [void][int]::TryParse($cl, [ref]$contentLength) }
      $bodyStart = $headerEnd + 4
      $need = $bodyStart + $contentLength
      while ($all.Length -lt $need) {
        $n = $stream.Read($buf, 0, $buf.Length)
        if ($n -le 0) { break }
        $ms.Write($buf, 0, $n)
        $all = $ms.ToArray()
      }
      $body = New-Object byte[] $contentLength
      if ($contentLength -gt 0 -and $all.Length -ge $bodyStart) {
        $avail = [Math]::Min($contentLength, $all.Length - $bodyStart)
        [Array]::Copy($all, $bodyStart, $body, 0, $avail)
      }
      $origin = Get-HeaderValue $headers 'Origin'
      $originOut = if ($origin -eq 'null' -or [string]::IsNullOrWhiteSpace($origin)) { 'null' } else { $origin }

      if (-not (Test-OriginAllowed $origin)) {
        Send-Json $stream 403 'Forbidden' $originOut @{ ok = $false; error = 'origin not allowed' }
        continue
      }
      if ($method -eq 'OPTIONS') {
        Send-Response $stream 204 'No Content' $originOut (New-Object byte[] 0) 'text/plain; charset=utf-8'
        continue
      }
      if ($method -eq 'GET' -and $path -eq '/ping') {
        Send-Json $stream 200 'OK' $originOut @{ ok = $true; app = 'situ-open-helper'; version = 1; temp = $TempDir }
        continue
      }
      if ($method -eq 'POST' -and $path -eq '/open') {
        try {
          $jsonText = [System.Text.Encoding]::UTF8.GetString($body)
          $req = $jsonText | ConvertFrom-Json
          if (-not $req.name -or -not $req.data) { throw '缺少文件名或文件内容' }
          $safeName = Sanitize-FileName ([string]$req.name)
          $bytes = [Convert]::FromBase64String([string]$req.data)
          $filePath = Join-Path $TempDir $safeName
          [System.IO.File]::WriteAllBytes($filePath, $bytes)
          $action = if ($req.action) { [string]$req.action } else { 'default' }
          if ($action -eq 'choose') {
            Start-Process -FilePath 'rundll32.exe' -ArgumentList ('shell32.dll,OpenAs_RunDLL "' + $filePath + '"')
          } else {
            Start-Process -FilePath $filePath
          }
          Write-Host ((Get-Date -Format 'HH:mm:ss') + '  打开 ' + $safeName + ' (' + $action + ', ' + $bytes.Length + ' 字节)')
          Send-Json $stream 200 'OK' $originOut @{ ok = $true; path = $filePath; action = $action }
        } catch {
          Write-Host ((Get-Date -Format 'HH:mm:ss') + '  打开失败：' + $_.Exception.Message)
          Send-Json $stream 500 'Error' $originOut @{ ok = $false; error = $_.Exception.Message }
        }
        continue
      }
      Send-Json $stream 404 'Not Found' $originOut @{ ok = $false; error = 'not found' }
    } catch {
      try { Write-Host ((Get-Date -Format 'HH:mm:ss') + '  请求异常：' + $_.Exception.Message) } catch { }
    } finally {
      try { $client.Close() } catch { }
    }
  }
} finally {
  try { $listener.Stop() } catch { }
}

#requires -Version 5.1
# Static loopback fixture. Never resolves a requested URL to a filesystem path.
$ErrorActionPreference = 'Stop'
$port = 18763
$pagePath = Join-Path (Split-Path -Parent $PSScriptRoot) 'lab/index.html'
$page = [System.IO.File]::ReadAllBytes($pagePath)
$ascii = [System.Text.Encoding]::ASCII
$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $port)
$clients = [System.Collections.Generic.List[object]]::new()
$chunk = [byte[]]::new(8192)

function Send-LabReply {
    param([System.Net.Sockets.NetworkStream] $Stream, [string] $Status)
    $type = 'text/plain; charset=utf-8'
    $body = $ascii.GetBytes($Status)
    if ($Status -eq '200 OK') {
        $type = 'text/html; charset=utf-8'
        $body = $page
    }
    $headers = @(
        "HTTP/1.1 $Status"
        "Content-Type: $type"
        "Content-Length: $($body.Length)"
        'Connection: close'
        'Cache-Control: no-store'
        'X-Content-Type-Options: nosniff'
        'X-Frame-Options: SAMEORIGIN'
        'Allow: GET'
    )
    $head = $ascii.GetBytes(($headers -join "`r`n") + "`r`n`r`n")
    $Stream.Write($head, 0, $head.Length)
    $Stream.Write($body, 0, $body.Length)
}

try {
    $listener.ExclusiveAddressUse = $true
    $listener.Start(64)
} catch {
    $listener.Stop()
    [Console]::Error.WriteLine("Cannot bind 127.0.0.1:$port. Check whether another process is using the port. $($_.Exception.Message)")
    exit 1
}

try {
    Write-Host "SelectorProbe Lab is ready at http://127.0.0.1:$port/"
    Write-Host 'Keep this window open. Press Ctrl+C to stop.'
    while ($true) {
        # Edge can preconnect without sending data. Poll each pending socket so
        # a speculative connection never blocks another request or the iframe.
        while ($clients.Count -lt 64 -and $listener.Pending()) {
            $peer = $listener.AcceptTcpClient()
            $peer.ReceiveTimeout = 1000
            $peer.SendTimeout = 1000
            $clients.Add(@{
                Peer = $peer
                Expires = [DateTime]::UtcNow.AddSeconds(5)
                Header = ''
            })
        }
        for ($i = $clients.Count - 1; $i -ge 0; $i--) {
            $item = $clients[$i]
            $peer = $item.Peer
            try {
                if ([DateTime]::UtcNow -lt $item.Expires) {
                    if ($peer.Available -eq 0) {
                        if (-not $peer.Client.Poll(0, [System.Net.Sockets.SelectMode]::SelectRead)) { continue }
                    }
                    $stream = $peer.GetStream()
                    $n = $stream.Read($chunk, 0, $chunk.Length)
                    if ($n -gt 0) {
                        $item.Header += $ascii.GetString($chunk, 0, $n)
                        if ($item.Header.Length -gt 16384) {
                            Send-LabReply $stream '431 Request Header Fields Too Large'
                        } elseif (-not $item.Header.Contains("`r`n`r`n")) {
                            continue
                        } else {
                            $line = $item.Header.Substring(0, $item.Header.IndexOf("`r`n"))
                            if ($line -cnotmatch '^([^ ]+) ([^ ]+) HTTP/1\.[01]$') {
                                Send-LabReply $stream '400 Bad Request'
                            } elseif ($Matches[1] -cne 'GET') {
                                Send-LabReply $stream '405 Method Not Allowed'
                            } elseif ($Matches[2] -cnotmatch '^/(?:index\.html)?(?:\?.*)?$') {
                                Send-LabReply $stream '404 Not Found'
                            } else {
                                Send-LabReply $stream '200 OK'
                            }
                        }
                    }
                }
            } catch [System.IO.IOException] {
                # A browser cancelled the request.
            } catch [System.Net.Sockets.SocketException] {
                # A browser disconnected early.
            }
            $peer.Close()
            $clients.RemoveAt($i)
        }
        Start-Sleep -Milliseconds 15
    }
} finally {
    foreach ($item in $clients) { $item.Peer.Close() }
    $listener.Stop()
}

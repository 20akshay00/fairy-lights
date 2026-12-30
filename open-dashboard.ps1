# Opens the dashboard in Chrome. It is served to this computer only; press Ctrl+C to stop.
$port = 8080
$folder = Join-Path $PSScriptRoot 'dashboard'
Start-Process chrome "http://localhost:$port"
python -m http.server $port --bind 127.0.0.1 --directory $folder

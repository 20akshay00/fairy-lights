$cli = 'C:\Program Files\Arduino CLI\arduino-cli.exe'
Get-CimInstance Win32_PnPEntity | Where-Object Name -match 'CH340' | Select-Object Name
& $cli compile --upload --verify --fqbn esp32:esp32:esp32 --port COM6 "$PSScriptRoot\firmware"
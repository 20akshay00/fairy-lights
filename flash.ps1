# Compiles the firmware and uploads it to the ESP32.
# Finds the port by itself. To choose one: .\flash.ps1 COM6
param([string]$Port)

$cli = 'C:\Program Files\Arduino CLI\arduino-cli.exe'
$board = 'esp32:esp32:esp32'

if (-not $Port) {
    $found = @(Get-CimInstance Win32_PnPEntity | ForEach-Object { [regex]::Match($_.Name, 'CH340.*\((COM\d+)\)') } | Where-Object Success)
    if ($found.Count -ne 1) {
        Write-Host "Found $($found.Count) boards. Connect one ESP32, or give its port: .\flash.ps1 COM6"
        exit 1
    }
    $Port = $found[0].Groups[1].Value
}

Write-Host "Flashing the board on $Port"
& $cli compile --upload --verify --fqbn $board --port $Port "$PSScriptRoot\firmware"
exit $LASTEXITCODE

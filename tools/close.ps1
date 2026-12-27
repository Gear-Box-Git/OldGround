# Opens the packaged game on Windows as a player does, closes its window, and says how long both took.
# pwsh tools/close.ps1 "release/win-unpacked/Old Ground.exe" -open <seconds it stays open> -limit <most seconds to close>
param([Parameter(Mandatory)] [string] $exe, [int] $open = 15, [int] $limit = 0)
$ErrorActionPreference = 'Stop'
$before = @(Get-Process 'Old Ground' -ErrorAction SilentlyContinue).Count
if ($before) { throw 'The game is already open' }
# Without a graphics card, ask for the software one at once, as the start-up test does.
$clock = [Diagnostics.Stopwatch]::StartNew()
$start = Start-Process -FilePath $exe -ArgumentList '--use-angle=swiftshader', '--enable-unsafe-swiftshader' -PassThru
$window = $null
while (-not $window) {
  if ($clock.Elapsed.TotalSeconds -gt 90) { throw 'No window after 90 seconds' }
  Start-Sleep -Milliseconds 100
  $window = Get-Process 'Old Ground' -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
}
'Window after {0:n1} s' -f $clock.Elapsed.TotalSeconds
Start-Sleep -Seconds $open
$clock.Restart(); $said = @{}
[void] $window.CloseMainWindow()
while ($true) {
  $left = @(Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Id -eq $start.Id -or $_.ProcessName -eq 'Old Ground' })
  if (-not $said.window -and -not ($left | Where-Object { $_.MainWindowHandle -ne 0 })) { $said.window = 1; 'Window gone after {0:n1} s' -f $clock.Elapsed.TotalSeconds }
  if (-not $said.game -and -not ($left | Where-Object { $_.Id -ne $start.Id -or $start.Id -eq $window.Id })) { $said.game = 1; 'Game gone after {0:n1} s' -f $clock.Elapsed.TotalSeconds }
  if (-not $left) { break }
  if ($clock.Elapsed.TotalSeconds -gt 60) { $left | Format-Table Id, ProcessName, CPU | Out-String; throw 'Still running after 60 seconds' }
  Start-Sleep -Milliseconds 50
}
$took = $clock.Elapsed.TotalSeconds
'All gone after {0:n1} s' -f $took
if ($limit -and $took -gt $limit) { throw "Closing took longer than $limit seconds" }

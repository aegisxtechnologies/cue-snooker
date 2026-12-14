# Evidence helper: screenshot the running emulator and size it like the mockups (390 x 844).
#   powershell -File design/tools/droid-shot.ps1 <out.png> [adb-serial]
# The phone is 1080 x 2400, so the picture is scaled to 390 wide (867 high) and the top 844 rows are kept.
param([Parameter(Mandatory)][string]$Out, [string]$Serial = 'emulator-5554')
Add-Type -AssemblyName System.Drawing
$raw = [System.IO.Path]::GetTempFileName()
cmd /c "adb -s $Serial exec-out screencap -p > `"$raw`""
$src = [System.Drawing.Image]::FromFile($raw)
$h = [int][math]::Round($src.Height * 390 / $src.Width)
$scaled = New-Object System.Drawing.Bitmap 390, $h
$g = [System.Drawing.Graphics]::FromImage($scaled)
$g.InterpolationMode = 'HighQualityBicubic'; $g.DrawImage($src, 0, 0, 390, $h); $g.Dispose(); $src.Dispose()
$crop = $scaled.Clone([System.Drawing.Rectangle]::new(0, 0, 390, [math]::Min(844, $h)), $scaled.PixelFormat)
$full = [System.IO.Path]::GetFullPath($Out)
$crop.Save($full, [System.Drawing.Imaging.ImageFormat]::Png)
$crop.Dispose(); $scaled.Dispose(); Remove-Item $raw
"wrote $Out"

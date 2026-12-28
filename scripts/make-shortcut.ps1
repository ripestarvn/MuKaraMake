# (Re)create the "MuKaraMake Dev.lnk" shortcut in the project folder and the
# app icon it uses. The shortcut runs MuKaraMake Dev.vbs, which starts the app
# from source (scripts/dev.mjs) without a build.
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$png = Join-Path $root 'public\brand\cover-dark.png'
$ico = Join-Path $root 'public\brand\app.ico'

if ((Test-Path $png) -and -not (Test-Path $ico)) {
  Add-Type -AssemblyName System.Drawing
  $src = [System.Drawing.Image]::FromFile($png)
  $bmp = New-Object System.Drawing.Bitmap 256, 256
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.DrawImage($src, 0, 0, 256, 256)
  $g.Dispose()
  $src.Dispose()
  $ms = New-Object System.IO.MemoryStream
  $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
  $pngBytes = $ms.ToArray()
  $ms.Dispose()
  $fs = [System.IO.File]::Create($ico)
  $bw = New-Object System.IO.BinaryWriter($fs)
  $bw.Write([UInt16]0); $bw.Write([UInt16]1); $bw.Write([UInt16]1)
  $bw.Write([Byte]0); $bw.Write([Byte]0); $bw.Write([Byte]0); $bw.Write([Byte]0)
  $bw.Write([UInt16]1); $bw.Write([UInt16]32)
  $bw.Write([UInt32]$pngBytes.Length); $bw.Write([UInt32]22)
  $bw.Write($pngBytes)
  $bw.Dispose(); $fs.Dispose()
}

$ws = New-Object -ComObject WScript.Shell
$lnk = $ws.CreateShortcut((Join-Path $root 'MuKaraMake Dev.lnk'))
$lnk.TargetPath = Join-Path $env:SystemRoot 'System32\wscript.exe'
$lnk.Arguments = '"' + (Join-Path $root 'MuKaraMake Dev.vbs') + '"'
$lnk.WorkingDirectory = $root
if (Test-Path $ico) { $lnk.IconLocation = $ico + ',0' }
elseif (Test-Path (Join-Path $root 'release\win-unpacked\MuKaraMake.exe')) {
  $lnk.IconLocation = (Join-Path $root 'release\win-unpacked\MuKaraMake.exe') + ',0'
}
$lnk.Description = 'MuKaraMake - opens straight from the source, no build'
$lnk.Save()
Write-Output "Shortcut: $(Join-Path $root 'MuKaraMake Dev.lnk')"

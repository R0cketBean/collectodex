$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics, ContentType = WindowsRuntime]
$null = [Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime]
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | ? { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Await($op, $type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); $t.Wait(); $t.Result }
[Console]::WriteLine((([Windows.Media.Ocr.OcrEngine]::AvailableRecognizerLanguages | % { $_.LanguageTag }) -join ','))
$eng = @{}
foreach ($l in @(@('de','de-DE'), @('en','en-US'), @('ja','ja'))) { $eng[$l[0]] = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage((New-Object Windows.Globalization.Language $l[1])) }
if (-not $eng['de']) { $eng['de'] = $eng['en'] }
while ($null -ne ($line = [Console]::In.ReadLine())) {
  try {
    $lang, $file = $line.Split('|', 2); $e = $eng[$lang]
    if (-not $e) { [Console]::WriteLine('{"lines":[]}'); continue }
    $f = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($file)) ([Windows.Storage.StorageFile])
    $s = Await ($f.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
    $d = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($s)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $b = Await ($d.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $r = Await ($e.RecognizeAsync($b)) ([Windows.Media.Ocr.OcrResult]); $s.Dispose()
    $out = @($r.Lines | % { $w = $_.Words; $x0 = ($w | % { $_.BoundingRect.X } | measure -Min).Minimum; $y0 = ($w | % { $_.BoundingRect.Y } | measure -Min).Minimum
      $x1 = ($w | % { $_.BoundingRect.Right } | measure -Max).Maximum; $y1 = ($w | % { $_.BoundingRect.Bottom } | measure -Max).Maximum
      @{ text = $_.Text; x = $x0; y = $y0; w = $x1 - $x0; h = $y1 - $y0 } })
    [Console]::WriteLine((ConvertTo-Json -Compress -Depth 4 @{ lines = $out }))
  } catch { [Console]::WriteLine((ConvertTo-Json -Compress @{ error = "$_" })) }
}

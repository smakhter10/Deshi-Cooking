param([string]$Filter = '*.png')

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$actorFolder = Join-Path $PSScriptRoot '../public/assets/actors'
$maskFolder = Join-Path $actorFolder 'masks'
New-Item -ItemType Directory -Path $maskFolder -Force | Out-Null

function Get-GarmentWeight([Drawing.Color]$pixel, [bool]$sageApron) {
    if ($pixel.A -lt 32) { return 0 }

    $hue = $pixel.GetHue()
    $saturation = $pixel.GetSaturation()
    if ($sageApron) {
        # Keep the cool trim and pocket on Mili's sage apron.
        $colorWeight = [Math]::Min(($hue - 42) / 13, (126 - $hue) / 25)
        $saturationWeight = ($saturation - 0.035) / 0.07
    } else {
        # Skin runs warmer than the gold fabric. Feather the transition at the seams.
        $colorWeight = [Math]::Min(($hue - 27.5) / 4, (67 - $hue) / 12)
        $saturationWeight = ($saturation - 0.22) / 0.21
    }
    $weight = [Math]::Clamp([Math]::Min($colorWeight, $saturationWeight), 0.0, 1.0)
    return [int](255 * $weight)
}

$frames = Get-ChildItem -LiteralPath $actorFolder -Filter $Filter | Where-Object {
    $_.BaseName -match '^(ratan|mili|guest-ochre)-(seated(-rear)?(-(reach|sip))?|(front|rear|straight-front|profile|straight-rear)-(idle|carry|carry-step|stride-a|passing|stride-b))$'
}
foreach ($frame in $frames) {
    $sprite = [Drawing.Bitmap]::new($frame.FullName)
    $mask = [Drawing.Bitmap]::new($sprite.Width, $sprite.Height, [Drawing.Imaging.PixelFormat]::Format24bppRgb)
    try {
        $sageApron = $frame.Name.StartsWith('mili-')
        $seated = $frame.BaseName -match '-seated(-rear)?(-(reach|sip))?$'
        # Keep the head and trousers outside the search area, including the checked lungi.
        $top = if ($seated) { 75 } elseif ($sageApron) { 70 } else { 59 }
        $hem = if ($seated) { 173 } else { 201 }
        for ($y = $top; $y -lt $hem; $y++) {
            for ($x = 0; $x -lt $sprite.Width; $x++) {
                $weight = Get-GarmentWeight ($sprite.GetPixel($x, $y)) $sageApron
                if ($weight -gt 0) {
                    $mask.SetPixel($x, $y, [Drawing.Color]::FromArgb($weight, $weight, $weight))
                }
            }
        }
        $mask.Save((Join-Path $maskFolder $frame.Name), [Drawing.Imaging.ImageFormat]::Png)
    } finally {
        $mask.Dispose()
        $sprite.Dispose()
    }
}

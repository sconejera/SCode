[CmdletBinding(SupportsShouldProcess)]
param(
  [string]$Binary = ".\dist\scode.exe",
  [string]$Directory = (Join-Path $env:LOCALAPPDATA "SCode\bin"),
  [string]$Sha256,
  [switch]$AddToPath,
  [switch]$Uninstall
)

$ErrorActionPreference = "Stop"
$directoryPath = [System.IO.Path]::GetFullPath($Directory)
$target = Join-Path $directoryPath "scode.exe"
if ($Uninstall) {
  if ((Test-Path -LiteralPath $target -PathType Leaf) -and $PSCmdlet.ShouldProcess($target, "Desinstalar SCode")) {
    Remove-Item -LiteralPath $target
  }
  return
}

$source = (Resolve-Path -LiteralPath $Binary).Path
if ($Sha256 -and ((Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash -ne $Sha256)) {
  throw "La huella SHA-256 del binario no coincide."
}
if ($source -ne $target -and $PSCmdlet.ShouldProcess($target, "Instalar o actualizar SCode")) {
  New-Item -ItemType Directory -Path $directoryPath -Force | Out-Null
  $temp = Join-Path $directoryPath (".scode." + [guid]::NewGuid() + ".exe")
  try {
    Copy-Item -LiteralPath $source -Destination $temp
    if (Test-Path -LiteralPath $target -PathType Leaf) {
      [System.IO.File]::Replace($temp, $target, $null)
    } else {
      [System.IO.File]::Move($temp, $target)
    }
  } finally {
    if (Test-Path -LiteralPath $temp -PathType Leaf) { Remove-Item -LiteralPath $temp }
  }
}
if ($AddToPath -and $PSCmdlet.ShouldProcess($directoryPath, "Añadir al PATH del usuario")) {
  $userPath = [Environment]::GetEnvironmentVariable("Path", "User")
  $entries = @($userPath -split ";" | Where-Object { $_ })
  if ($directoryPath -notin $entries) {
    [Environment]::SetEnvironmentVariable("Path", (($entries + $directoryPath) -join ";"), "User")
  }
}
Write-Output $target

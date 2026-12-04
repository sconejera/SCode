$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$required = @('README.md','INSTRUCCIONES.md','replica/recon.md','replica/features.csv','replica/architecture.md','replica/design/components.md','replica/test-cases.csv','replica/parity.md','replica/build-log.md','scripts/verify-package.ps1')
foreach ($file in $required) {
    $item = Get-Item -LiteralPath (Join-Path $root $file)
    if ($item.Length -lt 40) { throw "Empty or incomplete file: $file" }
}
$features = @(Import-Csv -Encoding UTF8 -LiteralPath (Join-Path $root 'replica/features.csv'))
$cases = @(Import-Csv -Encoding UTF8 -LiteralPath (Join-Path $root 'replica/test-cases.csv'))
$byFeature = @{}
$byCase = @{}
foreach ($feature in $features) {
    if ($feature.id -notmatch '^F\d{3,}$' -or $byFeature.ContainsKey($feature.id)) { throw "Invalid or duplicate feature: $($feature.id)" }
    if ($feature.original -ne 'extension' -and $feature.doc -notmatch '^https://code\.claude\.com/docs/en/') { throw "No official reference for $($feature.id)" }
    if ($feature.clone -notin @('no','yes','partial','blocked')) { throw "Invalid status: $($feature.id)" }
    $byFeature.Add($feature.id,$feature)
}
foreach ($case in $cases) {
    if ($case.case_id -notmatch '^T\d{3,}$' -or $byCase.ContainsKey($case.case_id)) { throw "Invalid or duplicate case: $($case.case_id)" }
    if (-not $byFeature.ContainsKey($case.feature_id) -or [string]::IsNullOrWhiteSpace($case.resultado_esperado)) { throw "Missing feature or acceptance check: $($case.case_id)" }
    $byCase.Add($case.case_id,$case)
}
foreach ($feature in $features) {
    if (-not $byCase.ContainsKey($feature.case_id) -or $byCase[$feature.case_id].feature_id -ne $feature.id) { throw "Broken feature/case link: $($feature.id)" }
}
if ($features.Count -lt 1 -or $cases.Count -lt 1) { throw 'Empty matrix' }
$reference = @($features | Where-Object original -ne 'extension').Count
$extensions = $features.Count - $reference
$pending = @($cases | Where-Object estado -eq 'pendiente').Count
"OK | $($required.Count) files | $reference reference requirements | $extensions own requirements | $($cases.Count) linked cases | $pending cases pending"

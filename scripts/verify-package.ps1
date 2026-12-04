$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
function Require($condition, $message) { if (-not $condition) { throw $message } }
function Read-Csv($path) { Import-Csv -LiteralPath (Join-Path $root $path) -Encoding UTF8 }
function Index-Unique($rows,$key,$label) {
    $map=@{}
    foreach($row in $rows) {
        $id=[string]$row.$key
        Require ($id -and -not $map.ContainsKey($id)) ("Missing or duplicate {0}: {1}" -f $label,$id)
        $map.Add($id,$row)
    }
    return $map
}
$research='replica/investigacion-cue'
$docs=@('AGENTS.md','README.md','CHECKLIST.md','INSTRUCCIONES.md','replica/recon.md','replica/architecture.md','replica/build-log.md','replica/parity.md','replica/design/components.md','replica/skills-compat.md','replica/model-capabilities.md','replica/technical-contracts.md','replica/multiagent-contract.md','replica/baseline-status.md','replica/requirements-breakdown.md','replica/IMPLEMENTATION-QUEUE.md','replica/features.csv','replica/test-cases.csv','scripts/verify-package.ps1')
$docs+=@('README.md','RECON-CUE.md','DELTA-PARIDAD.csv','CASOS-REFERENCIA.md','HANDOFF-CODIGO.md','GAUNTLET-LOG.md','FUENTES.csv','AUDITORIA-ESTATICA-CLAUDESETUP.md') | ForEach-Object {"$research/$_"}
$docs+=@('recon','architect','design','build','test','diff') | ForEach-Object {".agents/skills/replica-$_/SKILL.md"}
$docs+=@('.agents/skills/LICENSE-Replica.txt','.agents/skills/README.md')
foreach($p in $docs){ $file=Get-Item -LiteralPath (Join-Path $root $p); Require ($file.Length -gt 40) "Empty file: $p" }
$f=@(Read-Csv 'replica/features.csv'); $t=@(Read-Csv 'replica/test-cases.csv')
$d=@(Read-Csv "$research/DELTA-PARIDAD.csv"); $s=@(Read-Csv "$research/FUENTES.csv")
Require ($f.Count -eq 117 -and $t.Count -eq 117 -and $d.Count -eq 117) 'Expected 117 baseline features, tests and delta rows'
Require ($s.Count -ge 122) 'Missing baseline sources'
$fm=Index-Unique $f id feature; $tm=Index-Unique $t case_id test
$dm=Index-Unique $d feature_id delta; $sm=Index-Unique $s source_id source
Require (@($f|Where-Object original -eq 'extension').Count -eq 9) 'Expected nine own extensions'
for($i=1;$i -le 117;$i++){
    $id=('F{0:D3}' -f $i)
    Require ($fm.ContainsKey($id) -and $dm.ContainsKey($id)) "Missing feature $id"
    $fr=$fm[$id]; $dr=$dm[$id]; $case=[string]$fr.case_id
    Require ($tm.ContainsKey($case) -and $tm[$case].feature_id -eq $id -and $dr.case_id -eq $case) "Invalid mapping $id"
    Require ($dr.requisito_original -ceq $fr.feature -and $dr.original_escenario -ceq $tm[$case].escenario -and $dr.original_resultado_esperado -ceq $tm[$case].resultado_esperado) "Changed original requirement/test $id"
    Require ($fr.clone -in @('no','yes','partial','blocked')) "Invalid implementation status $id"
    $parts=@($dr.fuentes.Split(';') | ForEach-Object {$_.Trim()} | Where-Object {$_})
    Require ($parts.Count -gt 0) "Missing sources $id"
    foreach($part in $parts) {
       if ($part -match '^S(\d{3})(?:-S(\d{3}))?$') {
         $a=[int]$Matches[1]; $b=if($Matches.ContainsKey(2)){[int]$Matches[2]}else{$a}
         Require ($b -ge $a) "Invalid source interval $part"
         for($j=$a;$j -le $b;$j++){Require ($sm.ContainsKey(('S{0:D3}' -f $j))) "Missing source $part for $id"}
       } else { throw "Invalid source reference '$part' for $id" }
    }
    if($dr.observacion_api -and $dr.resultado_replica -eq 'PENDIENTE_SEBASTIAN') {
      Require ($dr.dictamen_paridad -eq 'ABIERTO') "API observation promoted to parity: $id"
    }
}
for($i=1;$i -le 117;$i++){Require ($tm.ContainsKey(('T{0:D3}' -f $i))) 'Missing baseline test ID'}
for($i=1;$i -le 122;$i++){Require ($sm.ContainsKey(('S{0:D3}' -f $i))) 'Missing baseline source ID'}
$md=[IO.File]::ReadAllText((Join-Path $root "$research/CASOS-REFERENCIA.md"))
$derived=@([regex]::Matches($md,'(?m)^\|\s*(D-[A-Z]+-\d+)\s*\|\s*([^|]+)\|'))
Require ($derived.Count -eq 41) 'Expected 41 baseline derived rows'
$seen=@{}
foreach($m in $derived){
    $id=$m.Groups[1].Value
    Require (-not $seen.ContainsKey($id)) "Duplicate derived test $id"
    $seen[$id]=$true
    $refs=@([regex]::Matches($m.Groups[2].Value,'\b[FT]\d{3}\b')|ForEach-Object Value)
    Require ($refs.Count -ge 2) "Missing parent links for $id"
    foreach($ref in $refs){Require ($fm.ContainsKey($ref) -or $tm.ContainsKey($ref)) "Orphan parent $ref for $id"}
}
"OK | $($docs.Count) required files | 117 linked original requirements and tests | 41 derived cases | $($s.Count) sources | $(@($d|Where-Object dictamen_paridad -eq 'ABIERTO').Count) open verdicts"

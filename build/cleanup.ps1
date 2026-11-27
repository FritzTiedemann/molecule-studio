param([Parameter(Mandatory=$true)][string]$InstallRoot,[Parameter(Mandatory=$true)][string]$DataRoot,[Parameter(Mandatory=$true)][string]$Manifest,[ValidateSet('full','update','backup','restore','complete-upgrade','prepare-install')][string]$Mode='full',[string]$BackupRoot,[string]$InstallerCache,[string]$PreviousInventory,[string]$InstallerCacheName='molecule-studio-updater')
$ErrorActionPreference='Stop'
$product='org.moleculestudio.desktop'
function FileHash([string]$p){
 $sha=[Security.Cryptography.SHA256]::Create()
 $stream=[IO.File]::OpenRead($p)
 try{[Convert]::ToBase64String($sha.ComputeHash($stream))}finally{$stream.Dispose();$sha.Dispose()}
}
function Canon([string]$p){return [IO.Path]::GetFullPath($p).TrimEnd('\')}
function Child([string]$root,[string]$p){return $p.StartsWith($root+'\',[StringComparison]::OrdinalIgnoreCase)}
function SafeRoot([string]$p){$v=Canon $p;if($v -eq [IO.Path]::GetPathRoot($v).TrimEnd('\') -or $v -in @((Canon $env:USERPROFILE),(Canon $env:WINDIR),(Canon $env:APPDATA))){throw 'Unzulaessiger Zielordner.'};$q=$v;while($q){if(Test-Path -LiteralPath $q){if((Get-Item -LiteralPath $q -Force).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Zielordner liegt in einer Verknuepfung.'}};$parent=[IO.Path]::GetDirectoryName($q);if($parent -eq $q){break};$q=$parent};return $v}
function Attributes([string]$p){
 try { [IO.File]::GetAttributes($p) }
 catch [IO.FileNotFoundException] {}
 catch [IO.DirectoryNotFoundException] {}
}
function LinkedParent([string]$root,[string]$p){
 $q=[IO.Path]::GetDirectoryName($p)
 while($q -and (Child $root $q)){
  if((Attributes $q) -band [IO.FileAttributes]::ReparsePoint){return $true}
  $q=[IO.Path]::GetDirectoryName($q)
 }
 return $false
}
function ReadManifest([string]$path,[string]$root){
 $manifest=Get-Content -LiteralPath $path -Raw | ConvertFrom-Json
 if($manifest.product -ne $product -or -not $manifest.files -or $manifest.files.Count -gt 200000){throw 'Ungueltiges Dateimanifest.'}
 $files=New-Object 'Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
 foreach($rel in $manifest.files){
  if([IO.Path]::IsPathRooted($rel) -or $rel -match '(^|[\\/])\.\.([\\/]|$)|:'){throw 'Ungueltiger Manifestpfad.'}
  $file=Canon ([IO.Path]::Combine($root,$rel))
  if(-not(Child $root $file)){throw 'Manifest ausserhalb des Programmordners.'}
  [void]$files.Add($file)
 }
 return ,$files
}
try{
 $install=SafeRoot $InstallRoot;$data=SafeRoot $DataRoot
 $cacheFile=$null;if($Mode -eq 'full' -and $InstallerCache){$cacheFile=Canon $InstallerCache;$cacheRoot=SafeRoot ([IO.Path]::GetDirectoryName($cacheFile));if([IO.Path]::GetFileName($cacheFile) -ne 'installer.exe' -or [IO.Path]::GetFileName($cacheRoot) -ne $InstallerCacheName){throw 'Ungueltiger Installer-Cache.'}}
 if($install -eq $data -or (Child $install $data) -or (Child $data $install)){throw 'Programm und Datenordner muessen getrennt sein.'}
 $installedManifest=Join-Path $install 'resources/install-manifest.json'
 $backupManifest=$Manifest
 if($Mode -eq 'backup' -and -not(LinkedParent $install $installedManifest)){
  $attrs=Attributes $installedManifest
  if($null -ne $attrs -and -not($attrs -band ([IO.FileAttributes]::ReparsePoint -bor [IO.FileAttributes]::Directory))){$backupManifest=$installedManifest}
 }
 if($Mode -eq 'complete-upgrade'){
  if($PreviousInventory -and [IO.File]::Exists($PreviousInventory)){
   $backupManifest=$PreviousInventory
  }else{
   foreach($rel in @('Molecule Studio.exe','resources/app.asar','Uninstall Molecule Studio.exe')){
    if($null -ne (Attributes (Join-Path $install $rel))){throw 'Alte Programmdateien sind noch vorhanden. Bitte den alten Deinstallationsassistenten ausfuehren.'}
   }
   @{ok=$true;mode=$Mode;removed=0;preserved=0}|ConvertTo-Json -Compress
   exit 0
  }
 }
 if($Mode -eq 'prepare-install'){
  $planned=ReadManifest $Manifest $install
  $parents=[Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
  foreach($file in $planned){
   if($parents.Add([IO.Path]::GetDirectoryName($file)) -and (LinkedParent $install $file)){throw 'Der Installationsordner enthaelt eine Verknuepfung an einer Programmposition.'}
   if([IO.File]::Exists($file) -or [IO.Directory]::Exists($file)){throw "Eine Datei ist am vorgesehenen Programmplatz bereits vorhanden: $file"}
  }
  @{ok=$true;mode=$Mode}|ConvertTo-Json -Compress
  exit 0
 }
 if($Mode -ne 'restore'){$owned=ReadManifest $backupManifest $install}
 if($Mode -eq 'backup' -and $PreviousInventory -and $backupManifest -eq $installedManifest){
  [IO.File]::Copy($installedManifest,$PreviousInventory,$true)
 }
 $protected=New-Object 'Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
 $ledger=Join-Path $data 'user-files.json'
 if(Test-Path -LiteralPath $ledger){if((Get-Item -LiteralPath $ledger -Force).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Dateiverzeichnis ist verknuepft.'};$l=Get-Content -LiteralPath $ledger -Raw|ConvertFrom-Json;if($l.product -ne $product -or $null -eq $l.paths){throw 'Besitzverzeichnis beschaedigt. Nutzerdaten bleiben erhalten.'};foreach($p in $l.paths){[void]$protected.Add((Canon $p))}}
 function UserDocument([string]$p){if($protected.Contains($p)){return $true};$ext=[IO.Path]::GetExtension($p);if($ext -match '^\.(molstudio|mol|sdf|smi|smiles|rxn|svg|pdf|png|jpe?g|docx|pptx|xlsx|csv)$'){return $true};if($ext -eq '.json' -and $p -notmatch '[\\/]history[\\/]'){try{$j=Get-Content -LiteralPath $p -Raw|ConvertFrom-Json;if($j.projects -or $j.project -or ($j.atoms -and $j.bonds)){return $true}}catch{}};return $false}
 $removed=0;$kept=0
 function RemoveSafe([string]$root,[string]$p,[bool]$program){
  if(-not (Child $root $p)){throw 'Bereinigung ausserhalb des Zielordners.'}
  if(-not (Test-Path -LiteralPath $p)){return}
  if(LinkedParent $root $p){return}
  $e=Get-Item -LiteralPath $p -Force
  if($protected.Contains($p) -or (-not $program -and (UserDocument $p))){$script:kept++;return}
  if($e.Attributes -band [IO.FileAttributes]::ReparsePoint){$contains=$false;foreach($u in $protected){if(Child $p $u){$contains=$true;break}};if($contains){$script:kept++;return};if($e.PSIsContainer){[IO.Directory]::Delete($p)}else{Remove-Item -LiteralPath $p -Force};$script:removed++;return}
  if($e.PSIsContainer){foreach($c in Get-ChildItem -LiteralPath $p -Force){RemoveSafe $root $c.FullName $program};if(@(Get-ChildItem -LiteralPath $p -Force).Count -eq 0){[IO.Directory]::Delete($p)}}else{Remove-Item -LiteralPath $p -Force;$script:removed++}
 }
 # Retain directories containing unknown files. Links are never traversed.
  function EmptyDirs([IO.DirectoryInfo]$dir){
   if(-not $dir.Exists -or ($dir.Attributes -band [IO.FileAttributes]::ReparsePoint)){return}
   foreach($sub in $dir.EnumerateDirectories()){EmptyDirs $sub}
   $remaining=$dir.EnumerateFileSystemInfos().GetEnumerator()
   try{$empty=-not $remaining.MoveNext()}finally{$remaining.Dispose()}
   if($empty){$dir.Delete()}
  }
 if($Mode -in @('backup','restore')){
  $backup=SafeRoot $BackupRoot
  $recoveryRoot=Join-Path $data 'upgrade-recovery'
  $managedBackup=(Child $recoveryRoot $backup)
  if($backup -in @($install,$data) -or (Child $install $backup) -or ((Child $data $backup) -and -not $managedBackup) -or (Child $backup $install) -or (Child $backup $data)){throw 'Ungueltiger Sicherungsort.'}
  if($Mode -eq 'backup'){
   function CopyUsers([IO.DirectoryInfo]$dir){
    foreach($e in $dir.EnumerateFileSystemInfos()){
     $attrs=$e.Attributes
     if($attrs -band [IO.FileAttributes]::ReparsePoint){continue}
     if($attrs -band [IO.FileAttributes]::Directory){CopyUsers $e;continue}
     $file=$e.FullName
     if($owned.Contains($file) -and -not $protected.Contains($file)){continue}
     if((UserDocument $file) -or ($dir.FullName -eq $install -and $e.Extension -notin @('.exe','.dll','.bin','.pak','.dat'))){
      $dest=Join-Path $backup $file.Substring($install.Length+1)
      if((LinkedParent $backup $dest) -or ((Attributes $dest) -band [IO.FileAttributes]::ReparsePoint)){throw 'Unsicheres Sicherungsziel.'}
      [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($dest))
      [IO.File]::Copy($file,$dest,$true)
     }
    }
   }
   if([IO.Directory]::Exists($install)){CopyUsers ([IO.DirectoryInfo]::new($install))}
  }elseif(Test-Path -LiteralPath $backup){
   $recovered=Join-Path $install ('Wiederhergestellte Dateien '+[Guid]::NewGuid().ToString('n').Substring(0,8))
   $restored=[Collections.Generic.List[string]]::new()
   function RestoreUsers([string]$dir){
    foreach($e in Get-ChildItem -LiteralPath $dir -Force){
     if($e.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Verknuepfte Sicherung.'}
     if($e.PSIsContainer){RestoreUsers $e.FullName;continue}
     $rel=$e.FullName.Substring($backup.Length+1)
     $dest=Canon (Join-Path $install $rel)
     if(-not(Child $install $dest) -or (LinkedParent $install $dest) -or ((Attributes $dest) -band [IO.FileAttributes]::ReparsePoint)){throw 'Unsicheres Wiederherstellungsziel.'}
     if([IO.File]::Exists($dest)){
      if((FileHash $e.FullName) -eq (FileHash $dest)){$restored.Add($e.FullName);continue}
      $dest=Join-Path $recovered $rel
     }elseif([IO.Directory]::Exists($dest)){$dest=Join-Path $recovered $rel}
     [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($dest))
     [IO.File]::Copy($e.FullName,$dest)
     $restored.Add($e.FullName)
    }
   }
   RestoreUsers $backup
   if($managedBackup){
    foreach($file in $restored){[IO.File]::Delete($file)}
    EmptyDirs ([IO.DirectoryInfo]::new($backup))
    $remaining=[IO.Directory]::EnumerateFileSystemEntries($recoveryRoot).GetEnumerator()
    try{$empty=-not $remaining.MoveNext()}finally{$remaining.Dispose()}
    if($empty){[IO.Directory]::Delete($recoveryRoot)}
   }
  }
 }else{
  # Validate the ownership marker before removing any file.
  $marker=Join-Path $data '.molecule-studio-owner.json'
  if($Mode -eq 'full' -and (Test-Path -LiteralPath $data)){if(-not(Test-Path -LiteralPath $marker) -or ((Get-Item -LiteralPath $marker -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) -or (Get-Content -LiteralPath $marker -Raw|ConvertFrom-Json).product -ne $product){throw 'Datenordner ohne gueltigen Besitznachweis. Keine Daten entfernt.'}}
  # Preflight existing, owned files. Check directory ancestry once per directory per pass.
  $parentChecks=[Collections.Generic.Dictionary[string,bool]]::new([StringComparer]::OrdinalIgnoreCase)
  function SafeParent([string]$p){
   $parent=[IO.Path]::GetDirectoryName($p)
   $ok=$false
   if($parentChecks.TryGetValue($parent,[ref]$ok)){return $ok}
   $ok=[IO.Directory]::Exists($parent) -and -not(LinkedParent $install $p)
   $parentChecks.Add($parent,$ok)
   return $ok
  }
  $candidates=[Collections.Generic.List[string]]::new()
  $uninstaller=Join-Path $install 'Uninstall Molecule Studio.exe'
  foreach($p in $owned){
   if($protected.Contains($p) -or -not(SafeParent $p)){continue}
   $attrs=Attributes $p
   if($null -eq $attrs -or ($attrs -band [IO.FileAttributes]::Directory)){continue}
   if(-not($attrs -band [IO.FileAttributes]::ReparsePoint)){
    $handle=[IO.File]::Open($p,'Open','Read','ReadWrite')
    $handle.Dispose()
   }
   if($p -ne $uninstaller){$candidates.Add($p)}
  }
  function RemoveProgramFile([string]$p){
   if(-not(SafeParent $p) -or $protected.Contains($p)){return}
   $attrs=Attributes $p
   if($null -eq $attrs -or ($attrs -band [IO.FileAttributes]::Directory)){return}
   if(($attrs -band [IO.FileAttributes]::ReadOnly) -and -not($attrs -band [IO.FileAttributes]::ReparsePoint)){
    [IO.File]::SetAttributes($p,$attrs -band (-bnot [IO.FileAttributes]::ReadOnly))
   }
   [IO.File]::Delete($p)
   $script:removed++
  }
  $parentChecks.Clear()
  foreach($p in $candidates){RemoveProgramFile $p}
  if($Mode -eq 'full' -and (Test-Path -LiteralPath $data)){
   $dirs=@('reaction-local','cache','work','history','Cache','Code Cache','GPUCache','DawnGraphiteCache','DawnWebGPUCache','ShaderCache','Crashpad','CrashDumps','logs','Network','Local Storage','Session Storage','Partitions','blob_storage','IndexedDB','Dictionaries','Service Worker','WebStorage','shared_proto_db','GPUPersistentCache','Shared Dictionary')
   $names=@('session.json','session.json.pending','reaction-assistant.json','reaction-rxno.obo','reaction-rxno.obo.new','reaction-assistant.json.new','Preferences','Local State','Secure Preferences','Cookies','Cookies-journal','Network Persistent State','TransportSecurity','Trust Tokens','Trust Tokens-journal','QuotaManager','QuotaManager-journal','Visited Links','DIPS','DIPS-wal','DIPS-shm','lockfile','SingletonLock','SingletonCookie','SingletonSocket','first-run','declarative_performance_observer.db','declarative_performance_observer.db-journal','DevToolsActivePort','debug.log')
   foreach($e in Get-ChildItem -LiteralPath $data -Force){if($e.Name -in $dirs -or $e.Name -in $names){RemoveSafe $data $e.FullName $false}}
   # Ownership records are removed last, so a failed cleanup can be retried.
   foreach($n in @('user-files.json.pending','user-files.json','.molecule-studio-owner.json')){RemoveSafe $data (Join-Path $data $n) $true}
   EmptyDirs ([IO.DirectoryInfo]::new($data))
  }
  if($cacheFile){RemoveSafe $cacheRoot $cacheFile $true;EmptyDirs ([IO.DirectoryInfo]::new($cacheRoot))}
  if($owned.Contains($uninstaller) -or $Mode -eq 'complete-upgrade'){RemoveProgramFile $uninstaller}
  if($Mode -eq 'complete-upgrade'){
   foreach($rel in @('Molecule Studio.exe','resources/app.asar','Uninstall Molecule Studio.exe')){
    if($null -ne (Attributes (Join-Path $install $rel))){throw 'Alte Programmdateien konnten nicht vollstaendig entfernt werden.'}
   }
  }
  EmptyDirs ([IO.DirectoryInfo]::new($install))
 }
 @{ok=$true;mode=$Mode;removed=$removed;preserved=$kept}|ConvertTo-Json -Compress
 exit 0
}catch{[Console]::Error.WriteLine($_.Exception.Message);exit 1}

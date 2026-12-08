param([ValidateSet('Audit','Provision','Launch','Layout','Focus','Health','Dashboard','CloseDashboard','Unpin')][string]$Action='Audit',[int]$Count=3,[int]$FocusIndex=0)
$ErrorActionPreference='Stop'
Add-Type @'
using System;using System.Runtime.InteropServices;
public static class PresentationDpi {
 [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
}
'@
[PresentationDpi]::SetProcessDPIAware() | Out-Null
$projectRoot=Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$outputDir=Join-Path $projectRoot $(if($env:DEMO_DATASET -eq 'DEMO_RICH'){'artifacts/demo-rich/presentation'}else{'artifacts/demo-presentation'})
New-Item -ItemType Directory -Force -Path $outputDir | Out-Null
$ldHome=if($env:LDPLAYER_HOME){$env:LDPLAYER_HOME}else{'C:\LDPlayer\LDPlayer9'}
$ld=Join-Path $ldHome 'ldconsole.exe'; $adb=Join-Path $ldHome 'adb.exe'
function Instances {
 @(& $ld list2 | Where-Object {$_ -match '^\d+,'} | ForEach-Object {
  $v=$_ -split ','; [pscustomobject]@{index=[int]$v[0];name=$v[1];hwnd=[long]$v[2];running=$v[4] -eq '1';pid=[int]$v[5]}
 })
}
function PresentationGate {
 $flags=Join-Path $outputDir 'automation-control.json'
 while(Test-Path -LiteralPath $flags){
  $control=Get-Content -LiteralPath $flags -Raw -Encoding UTF8 | ConvertFrom-Json
  if($control.stopped){throw 'Preparation stopped; no further device actions dispatched.'}
  if(!$control.paused){return}
  Start-Sleep -Milliseconds 200
 }
}
$names=@('DiChung-01-Owner','DiChung-02-Member-A','DiChung-03-Member-B')
if($Count -ne 3){throw 'This presentation requires exactly three devices.'}
$guestMemory=1024
$resolution=if($Count -eq 3){'480,854,160'}else{'540,960,180'}
if($Action -eq 'Audit'){
 Add-Type -AssemblyName System.Windows.Forms
 $os=Get-CimInstance Win32_OperatingSystem
 $audit=[ordered]@{at=(Get-Date).ToString('o');cpu=@(Get-CimInstance Win32_Processor | Select-Object Name,NumberOfCores,NumberOfLogicalProcessors,VirtualizationFirmwareEnabled,SecondLevelAddressTranslationExtensions);memory=@{totalMB=[math]::Round($os.TotalVisibleMemorySize/1024);availableMB=[math]::Round($os.FreePhysicalMemory/1024)};gpu=@(Get-CimInstance Win32_VideoController | Select-Object Name,AdapterRAM,DriverVersion);pageFile=@(Get-CimInstance Win32_PageFileUsage | Select-Object Name,AllocatedBaseSize,CurrentUsage);disks=@(Get-Volume -DriveLetter C,D | Select-Object DriveLetter,Size,SizeRemaining);displays=@([System.Windows.Forms.Screen]::AllScreens | ForEach-Object {@{name=$_.DeviceName;primary=$_.Primary;x=$_.WorkingArea.X;y=$_.WorkingArea.Y;width=$_.WorkingArea.Width;height=$_.WorkingArea.Height}});ldVersion=(Get-Item (Join-Path $ldHome 'dnplayer.exe')).VersionInfo.FileVersion;instances=@(Instances);adb=(& $adb devices -l);recommended=@{cpu=2;memoryMB=1024;resolution='480,854,160';fps=12;mode='Exactly three devices; native rehearsal required'}}
 $audit | ConvertTo-Json -Depth 8 | Set-Content -Encoding UTF8 (Join-Path $outputDir 'hardware.json')
 $audit | ConvertTo-Json -Depth 8
 exit
}
if($Action -eq 'Provision'){
 foreach($name in $names[0..($Count-1)]){
  PresentationGate
  $instance=Instances | Where-Object name -eq $name
  if(!$instance){
   $free=(Get-Volume -DriveLetter ([IO.Path]::GetPathRoot($ldHome).Substring(0,1))).SizeRemaining
   if($free -lt 5GB){throw 'Insufficient disk headroom for another dedicated instance.'}
   & $ld add --name $name | Out-Null
   $instance=Instances | Where-Object name -eq $name
   if(!$instance){throw "LDConsole did not create $name"}
  }
  if(!$instance.running){
   $beforeFile=Join-Path $ldHome "vms/config/leidian$($instance.index).config"
   Copy-Item -LiteralPath $beforeFile -Destination (Join-Path $outputDir "before-provision-$($instance.index)-$((Get-Date).ToString('yyyyMMdd-HHmmss')).json") -ErrorAction Stop
   & $ld modify --index $instance.index --cpu $(if($Count -eq 3){2}else{1}) --memory $guestMemory --resolution $resolution --autorotate 0 --lockwindow 0 | Out-Null
   $file=Join-Path $ldHome "vms/config/leidian$($instance.index).config"
   Copy-Item -LiteralPath $file -Destination (Join-Path $outputDir "original-config-$($instance.index).json") -ErrorAction Stop
   $config=Get-Content -Raw -LiteralPath $file | ConvertFrom-Json
   $config | Add-Member -Force -NotePropertyName 'basicSettings.fps' -NotePropertyValue $(if($Count -eq 3){12}else{15})
   $config | Add-Member -Force -NotePropertyName 'basicSettings.adbDebug' -NotePropertyValue 1
   [IO.File]::WriteAllText($file,($config | ConvertTo-Json -Depth 10),[Text.UTF8Encoding]::new($false))
  }
  Write-Output "PREPARED $name index=$($instance.index)"
 }
}
if($Action -in @('Launch','Health')){
 $devices=@()
 foreach($name in $names[0..($Count-1)]){
  $instance=Instances | Where-Object name -eq $name
  if(!$instance){throw "Missing dedicated instance $name; run Provision first."}
  if(!$instance.running -and $Action -eq 'Launch'){
   PresentationGate
   $available=(Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1024
   if($available -lt 500){throw "Memory headroom too low ($([int]$available) MB); previous instances preserved. Close unused applications before retry."}
   & $ld launch --index $instance.index | Out-Null
  }
  $until=(Get-Date).AddSeconds($(if($Action -eq 'Launch'){240}else{20}));$serial='';$booted=$false;$stable=0
  do{
   $lines=& $ld adb --index $instance.index --command 'get-serialno' 2>$null
   $serial=@($lines | Where-Object {$_ -match '^(emulator-\d+|127\.0\.0\.1:\d+)$'}) | Select-Object -First 1
   if($serial){
    $booted=((& $adb -s $serial shell getprop sys.boot_completed 2>$null) -join '').Trim() -eq '1'
    $package=((& $adb -s $serial shell service check package 2>$null) -join '').Trim()
    $activity=((& $adb -s $serial shell service check activity 2>$null) -join '').Trim()
    $booted=$booted -and $package -match '^Service package: found' -and $activity -match '^Service activity: found'
   }
   if($booted){$stable++}else{$stable=0}
   $booted=$stable -ge 2
   if(!$booted){Start-Sleep -Milliseconds 1200}
  }until($booted -or (Get-Date) -gt $until)
  if(!$booted){throw "Device did not boot: $name (serial not assumed)"}
  PresentationGate
  foreach($port in @(4020,19420)){PresentationGate; & $adb -s $serial reverse "tcp:$port" "tcp:$port" | Out-Null}
  & $adb -s $serial shell settings put system accelerometer_rotation 0 | Out-Null
  & $adb -s $serial shell settings put system user_rotation 0 | Out-Null
  $actual=Get-Content -Raw -LiteralPath (Join-Path $ldHome "vms/config/leidian$($instance.index).config") | ConvertFrom-Json
  $devices+=@{name=$name;index=$instance.index;serial=$serial;android=((& $adb -s $serial shell getprop ro.build.version.release) -join '').Trim();status='CONNECTED';cpu=$actual.'advancedSettings.cpuCount';memoryMB=$actual.'advancedSettings.memorySize';fps=$actual.'basicSettings.fps';resolution=$actual.'advancedSettings.resolution'}
  ConvertTo-Json -InputObject @($devices) -Depth 5 | Set-Content -Encoding UTF8 (Join-Path $outputDir 'devices.json')
  Write-Output "CONNECTED $name index=$($instance.index) serial=$serial"
 }
 ConvertTo-Json -InputObject @($devices) -Depth 5 | Set-Content -Encoding UTF8 (Join-Path $outputDir 'devices.json')
}
if($Action -in @('Layout','Focus','Dashboard','CloseDashboard','Unpin')){
 Add-Type -AssemblyName System.Windows.Forms
 Add-Type @'
using System;using System.Runtime.InteropServices;
public static class DemoWindows {
 public delegate bool EnumProc(IntPtr h,IntPtr l);
 [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc callback,IntPtr l);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h,System.Text.StringBuilder text,int max);
 [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h,out uint pid);
 public static IntPtr[] DashboardFrames(){var found=new System.Collections.Generic.List<IntPtr>();EnumWindows((h,l)=>{var title=new System.Text.StringBuilder(512);GetWindowText(h,title,512);if(title.ToString().Contains("Demo Studio")){uint pid;GetWindowThreadProcessId(h,out pid);try{if(System.Diagnostics.Process.GetProcessById((int)pid).ProcessName=="msedge")found.Add(h);}catch{}}return true;},IntPtr.Zero);return found.ToArray();}
 [StructLayout(LayoutKind.Sequential)] public struct Rect { public int Left,Top,Right,Bottom; }
 [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr h,int x,int y,int w,int z,bool repaint);
 [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h,int c);
 [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h,IntPtr after,int x,int y,int w,int z,uint flags);
 [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h,out Rect r);
 [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
 [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h,uint msg,IntPtr w,IntPtr l);
}
'@
 $screen=[System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
 if($Action -eq 'CloseDashboard'){
  foreach($handle in [DemoWindows]::DashboardFrames()){[DemoWindows]::PostMessage($handle,0x0010,[IntPtr]::Zero,[IntPtr]::Zero) | Out-Null}
  Write-Output 'ONLY_DEMO_STUDIO_FRAMES_CLOSED';exit
 }
 if($Action -eq 'Unpin'){
  foreach($instance in @(Instances | Where-Object {$_.name -in $names -and $_.hwnd -gt 0})){[DemoWindows]::SetWindowPos([IntPtr]$instance.hwnd,[IntPtr](-2),0,0,0,0,0x0013) | Out-Null}
  foreach($handle in [DemoWindows]::DashboardFrames()){[DemoWindows]::SetWindowPos($handle,[IntPtr](-2),0,0,0,0,0x0013) | Out-Null}
  Write-Output 'PRESENTATION_WINDOWS_UNPINNED';exit
 }
 if($Action -eq 'Dashboard'){
  $secondary=[System.Windows.Forms.Screen]::AllScreens | Where-Object {!$_.Primary} | Select-Object -First 1
  if($secondary){$screen=$secondary.WorkingArea}
  $dashboard=[DemoWindows]::DashboardFrames()
  if(!$dashboard){throw 'Demo Studio Edge app window not found; launch dashboard first.'}
  foreach($handle in $dashboard){
   [DemoWindows]::ShowWindow($handle,9) | Out-Null
   Start-Sleep -Milliseconds 150
   $height=if($secondary){$screen.Height}else{230}
   if(![DemoWindows]::SetWindowPos($handle,[IntPtr](-1),$screen.X,$screen.Y,$screen.Width,$height,0x0050)){throw 'Dashboard resize failed'}
   $rect=New-Object DemoWindows+Rect
   [DemoWindows]::GetWindowRect($handle,[ref]$rect) | Out-Null
   if(!$secondary -and $rect.Bottom -gt $screen.Y+230){throw 'Dashboard exceeds reserved top bar; layout needs attention'}
  }
  Write-Output 'DASHBOARD_WINDOW_POSITIONED';exit
 }
 $cellWidth=[int][math]::Floor($screen.Width/$Count);$height=[math]::Min($screen.Height-260,[int]($cellWidth/.57));$width=[math]::Min($cellWidth,[int]($height*.57))
 if($FocusIndex -lt 0 -or $FocusIndex -ge $Count){throw 'Focus index outside selected device count.'}
 $i=0;$placed=@();$focusWidth=[int](($screen.Height-260)*.57);$otherIndex=0
 # One snapshot avoids transient LDConsole IPC reads between MoveWindow calls.
 $layoutInstances=@(Instances)
 foreach($name in $names[0..($Count-1)]){
  $instance=$layoutInstances | Where-Object name -eq $name
  if($instance -and $instance.hwnd -gt 0){
   [DemoWindows]::ShowWindow([IntPtr]$instance.hwnd,9) | Out-Null
   $x=$screen.X+$cellWidth*$i+[int](($cellWidth-$width)/2);$w=$width;$h=$height
   if($Action -eq 'Focus'){
    if($i -eq $FocusIndex){$x=$screen.X;$w=$focusWidth;$h=$screen.Height-260}
    else{
     $otherCell=[int][math]::Floor(($screen.Width-$focusWidth)/($Count-1))
     $h=[math]::Min($screen.Height-260,[int]($otherCell*1.75));$w=[int]($h*.57)
     $x=$screen.X+$focusWidth+$otherCell*$otherIndex+[int](($otherCell-$w)/2);$otherIndex++
    }
   }
   if(![DemoWindows]::MoveWindow([IntPtr]$instance.hwnd,$x,$screen.Y+230,$w,$h,$true)){throw "MoveWindow failed for $name"}
   [DemoWindows]::SetWindowPos([IntPtr]$instance.hwnd,[IntPtr](-1),0,0,0,0,0x0053) | Out-Null
   $rect=New-Object DemoWindows+Rect
   if(![DemoWindows]::GetWindowRect([IntPtr]$instance.hwnd,[ref]$rect) -or ![DemoWindows]::IsWindowVisible([IntPtr]$instance.hwnd)){throw "Window not visible: $name"}
   $placed+=@{name=$name;left=$rect.Left;top=$rect.Top;right=$rect.Right;bottom=$rect.Bottom}
   $i++
  }
 }
 if($i -ne $Count){throw "Only $i of $Count windows available; layout is not verified"}
 foreach($a in $placed){
  if($a.left -lt $screen.Left -or $a.top -lt $screen.Top -or $a.right -gt $screen.Right -or $a.bottom -gt $screen.Bottom){throw "Window outside working area: $($a.name)"}
  foreach($b in $placed){if($a.name -ne $b.name -and $a.left -lt $b.right -and $b.left -lt $a.right -and $a.top -lt $b.bottom -and $b.top -lt $a.bottom){throw 'Window overlap detected; layout is not verified'}}
 }
 @{action=$Action;count=$i;windows=$placed;geometryVerified=$true;occlusionByOtherApps='UNVERIFIED'} | ConvertTo-Json -Depth 5 | Set-Content -Encoding UTF8 (Join-Path $outputDir 'layout.json')
 Write-Output "LAYOUT_GEOMETRY_VERIFIED $i windows on $($screen.Width)x$($screen.Height); other application occlusion requires visual check"
}

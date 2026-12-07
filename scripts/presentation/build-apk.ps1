$ErrorActionPreference='Stop'
$projectRoot=Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$outputDir=Join-Path $projectRoot 'artifacts/demo-presentation'
New-Item -ItemType Directory -Force -Path $outputDir | Out-Null
$env:EXPO_PUBLIC_APP_ENV='preview';$env:EXPO_PUBLIC_PRESENTATION_DEMO='true'
$env:NODE_ENV='production'
$env:EXPO_PUBLIC_DATA_SOURCE='api';$env:EXPO_PUBLIC_API_URL='http://127.0.0.1:4020'
$env:EXPO_PUBLIC_FIREBASE_PROJECT_ID='demo-di-chung-ldplayer'
$env:EXPO_PUBLIC_FIREBASE_API_KEY='emulator-only-placeholder'
$env:EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL='http://127.0.0.1:19420'
$env:ALLOW_HTTP_DEMO='true';$env:JAVA_HOME='C:/Program Files/Java/jdk-21';$env:Path="$env:JAVA_HOME/bin;$env:Path"
Push-Location (Join-Path $projectRoot 'apps/mobile/android')
try{
 $buildLog=Join-Path $outputDir 'android-build.log'
 $buildCommand='gradlew.bat :app:assembleRelease --no-daemon --max-workers=1 "-Dorg.gradle.jvmargs=-Xmx1024m" > "'+$buildLog+'" 2>&1'
 & $env:ComSpec /d /s /c $buildCommand
 if($LASTEXITCODE -ne 0){throw 'APK build failed; inspect android-build.log'}
}finally{Pop-Location}
$apk=Join-Path $projectRoot 'apps/mobile/android/app/build/outputs/apk/release/app-release.apk'
$sources=@('apps/mobile/App.tsx','apps/mobile/src/ui.tsx','apps/mobile/android/app/src/main/AndroidManifest.xml')
$sources+=@(Get-ChildItem -LiteralPath (Join-Path $projectRoot 'apps/mobile/src') -Recurse -File | ForEach-Object {$_.FullName.Substring($projectRoot.Length+1).Replace('\','/')})
$sources=@($sources | Sort-Object -Unique)
$hashes=@{};foreach($file in $sources){$hashes[$file]=(Get-FileHash -LiteralPath (Join-Path $projectRoot $file) -Algorithm SHA256).Hash.ToLower()}
$info=@{profile='preview-local-presentation';fingerprintVersion=2;presentationNavigation=$true;sha256=(Get-FileHash -LiteralPath $apk -Algorithm SHA256).Hash.ToLower();sourceHashes=$hashes;builtAt=(Get-Date).ToString('o')}
$info | ConvertTo-Json -Depth 4 | Set-Content -Encoding UTF8 (Join-Path $outputDir 'build-info.json')
Copy-Item -LiteralPath $apk -Destination (Join-Path $outputDir 'DiChung-Presentation.apk') -Force
Write-Output 'Presentation APK built and fingerprinted; no production credentials required.'

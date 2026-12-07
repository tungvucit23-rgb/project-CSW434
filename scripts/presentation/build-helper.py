"""Build a tiny local Unicode UI input helper using the installed SDK, without downloading APKs."""
import os,subprocess,zipfile,shutil
from pathlib import Path
root=Path(__file__).resolve().parents[2]
sdk=Path(os.environ.get('ANDROID_HOME',str(Path(os.environ['LOCALAPPDATA'])/'Android/Sdk')))
tools=sdk/'build-tools/36.0.0';platform=sdk/'platforms/android-36/android.jar'
java=Path(os.environ.get('DEMO_JAVA_HOME','C:/Program Files/Java/jdk-21'))/'bin'
src=root/'scripts/presentation/helper';out=root/'artifacts/demo-presentation/helper'
out.mkdir(parents=True,exist_ok=True)
for folder in ['classes','dex']:(out/folder).mkdir(exist_ok=True)
def run(*args):subprocess.run([str(a) for a in args],check=True,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
run(java/'javac.exe','--release','8','-classpath',platform,'-d',out/'classes',src/'UnicodeInput.java')
run(tools/'d8.bat','--lib',platform,'--output',out/'dex',*list((out/'classes').rglob('*.class')))
run(tools/'aapt.exe','package','-f','-M',src/'AndroidManifest.xml','-I',platform,'-F',out/'unsigned.apk')
with zipfile.ZipFile(out/'unsigned.apk','a')as z:z.write(out/'dex/classes.dex','classes.dex')
run(tools/'zipalign.exe','-f','4',out/'unsigned.apk',out/'aligned.apk')
key=Path(os.environ['USERPROFILE'])/'.android/debug.keystore'
if not key.exists():raise RuntimeError('Use the existing development keystore; private distribution credentials are not needed')
run(tools/'apksigner.bat','sign','--ks',key,'--ks-pass','pass:android','--key-pass','pass:android','--out',out/'DiChung-Unicode-Helper.apk',out/'aligned.apk')
print('PASS: local Unicode input helper built')

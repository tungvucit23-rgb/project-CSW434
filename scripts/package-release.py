"""Build audited preview packages from a clean commit (Windows, Python 3.10+)."""
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import zipfile

ROOT = Path(__file__).resolve().parents[1]


def run(args, **kwargs):
    return subprocess.run(args, cwd=ROOT, check=True, **kwargs)


def git(*args):
    return subprocess.check_output(['git', *args], cwd=ROOT).decode('utf-8').strip()


def scan(data, label, known):
    patterns = [
        rb'-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----',
        rb'\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{25,}',
        rb'\b(?:gh[pousr]_[A-Za-z0-9]{25,}|github_pat_[A-Za-z0-9_]{30,})',
        rb'\bAIza[0-9A-Za-z_-]{30,}',
        rb'\b(?:AKIA|ASIA)[A-Z0-9]{16}\b',
        rb'\beyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}',
    ]
    if any(re.search(pattern, data) for pattern in patterns):
        raise RuntimeError(f'Credential pattern in {label}; value redacted')
    if any(secret.encode(enc) in data for secret in known for enc in ('utf-8', 'utf-16-le')):
        raise RuntimeError(f'Local backend secret in {label}; value redacted')


def main():
    if os.name != 'nt':
        raise RuntimeError('This packaging command targets Windows. See docs/ANDROID.md for other systems.')
    if git('status', '--porcelain'):
        raise RuntimeError('Commit reviewed source first; working tree must be clean.')
    run(['node', 'scripts/validate-source-publication.mjs', '--tracked'], stdout=subprocess.DEVNULL)
    commit = git('rev-parse', 'HEAD')
    version = json.loads((ROOT / 'package.json').read_text(encoding='utf-8'))['version']
    output = ROOT / 'artifacts/packages' / commit[:12]
    output.mkdir(parents=True, exist_ok=False)
    # Discard inherited public config and disable dotenv to avoid embedding a
    # developer's client identifiers, URLs or mistakenly configured secrets.
    env = {k: v for k, v in os.environ.items() if not k.startswith('EXPO_PUBLIC_')}
    env.update(EXPO_NO_DOTENV='1', CI='1', NODE_ENV='production',
               EXPO_PUBLIC_APP_ENV='preview', EXPO_PUBLIC_DATA_SOURCE='mock',
               EXPO_PUBLIC_API_URL='http://10.0.2.2:4000', ALLOW_HTTP_DEMO='true')
    env.pop('GOOGLE_MAPS_API_KEY', None)
    env.pop('ORG_GRADLE_PROJECT_googleMapsApiKey', None)
    npm = shutil.which('npm.cmd')
    if not npm:
        raise RuntimeError('Install Node/npm first.')
    android = ROOT / 'apps/mobile/android'
    if not (android / 'app/debug.keystore').exists():
        run(['keytool', '-genkeypair', '-keystore', str(android / 'app/debug.keystore'),
             '-storepass', 'android', '-alias', 'androiddebugkey', '-keypass', 'android',
             '-dname', 'CN=Android Debug,O=Android,C=US', '-keyalg', 'RSA',
             '-keysize', '2048', '-validity', '10000'], env=env)
    with (output / 'web-build.log').open('w', encoding='utf-8') as log:
        run([npm, 'run', 'build:web'], env=env, stdout=log, stderr=subprocess.STDOUT)
    print('Web build passed.', flush=True)
    # Standalone release builds hide developer mode switches. Ship Android in
    # API mode so it can use the local backend via the normal connection screen.
    env['EXPO_PUBLIC_DATA_SOURCE'] = 'api'
    with (output / 'android-build.log').open('w', encoding='utf-8') as log:
        subprocess.run([str(android / 'gradlew.bat'), ':app:assembleRelease',
                        '-PreactNativeArchitectures=arm64-v8a,x86_64', '--no-daemon',
                        '--max-workers=2', '--console=plain'], cwd=android, env=env,
                       check=True, stdout=log, stderr=subprocess.STDOUT)
    print('Android build passed.', flush=True)
    source = output / f'DiChung-{version}-source.zip'
    run(['git', 'archive', '--format=zip', f'--output={source}', 'HEAD'])
    web = output / f'DiChung-{version}-web.zip'
    dist = ROOT / 'apps/mobile/dist'
    with zipfile.ZipFile(web, 'w', zipfile.ZIP_DEFLATED) as archive:
        for path in sorted(dist.rglob('*')):
            if path.is_file():
                archive.write(path, path.relative_to(dist).as_posix())
    apk = output / f'DiChung-{version}-preview.apk'
    shutil.copyfile(android / 'app/build/outputs/apk/release/app-release.apk', apk)
    # Only compare local secret values; never print or save them.
    known = set()
    candidates = dict(os.environ)
    for path in (ROOT / 'apps/server').glob('.env*'):
        if path.name.endswith('.example') or not path.is_file():
            continue
        for line in path.read_text(encoding='utf-8-sig').splitlines():
            match = re.match(r'(?:export\s+)?([A-Z][A-Z0-9_]*)\s*=\s*(.*)', line)
            if match:
                value = match[2].strip()
                if value[:1] in ('"', "'"):
                    value = value[1:].split(value[0], 1)[0]
                else:
                    value = value.split(' #', 1)[0].strip()
                candidates[match[1]] = value
    for key, value in candidates.items():
        if re.search(r'(?:API_KEY|SECRET|TOKEN|PASSWORD|DATABASE_URL|PRIVATE_KEY)$', key) and len(value) >= 16:
            if not any(marker in value.lower() for marker in ('placeholder', 'example', 'local-development-only')):
                known.add(value)
    packages = [source, web, apk]
    entries = 0
    for package in packages:
        with zipfile.ZipFile(package) as archive:
            for info in archive.infolist():
                if not info.is_dir():
                    scan(archive.read(info), f'{package.name}:{info.filename}', known)
                    entries += 1
    if git('rev-parse', 'HEAD') != commit or git('status', '--porcelain'):
        raise RuntimeError('Source changed during packaging; do not distribute outputs.')
    hashes = {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in packages}
    (output / 'SHA256SUMS.txt').write_text(''.join(f'{digest}  {name}\n' for name, digest in hashes.items()), encoding='utf-8')
    metadata = dict(commit=commit, version=version, profile='preview',
                    dataSource=dict(web='mock', android='api'),
                    androidAbis=['arm64-v8a', 'x86_64'], signing='local-debug',
                    apiUrl='http://10.0.2.2:4000', dotenv=False,
                    credentialScan=dict(status='PASS', archiveEntries=entries), sha256=hashes)
    (output / 'RELEASE.json').write_text(json.dumps(metadata, indent=2) + '\n', encoding='utf-8')
    (output / 'INSTALL.txt').write_text(
        'Di Chung preview: Android API Mode / web Mock Mode\n'
        'Install APK: adb install -r DiChung-' + version + '-preview.apk\n'
        'Android ABIs: arm64-v8a, x86_64. Debug signing; not a Play Store release.\n'
        'Android needs the backend: extract source ZIP, npm ci, follow README.\n'
        'Web Mock Mode works without backend. Map tiles require Internet.\n'
        'Emulator API: http://10.0.2.2:4000. Physical device: reachable LAN host.\n'
        'Web ZIP: extract and serve with an HTTP server. Backend not included.\n'
        'Source ZIP: extract, npm ci, then follow README. No private config included.\n'
        'Verify SHA256SUMS.txt before installing. Share only packages and metadata.\n'
        'Build logs and other local artifacts are excluded from distribution.\n', encoding='utf-8')
    print(f'PACKAGING PASS: {output}', flush=True)


if __name__ == '__main__':
    main()

import sys,time,json,hashlib
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'scripts/demo'))
from android_check import tap,dump,command,fill
root=Path(__file__).resolve().parent
out=root/'assets/screenshots';out.mkdir(parents=True,exist_ok=True)
records=[]
def capture(route,label):
    time.sleep(2)
    tree=dump('report-'+route)
    texts=' '.join(n.get('text','') for n in tree.iter('node'))
    if not texts.strip():raise RuntimeError('Empty native UI')
    file=f'{len(records)+1:02d}_{route}.png'
    command('shell','screencap','-p','/sdcard/report.png')
    command('pull','/sdcard/report.png',out/file)
    records.append(dict(file=file,route=route,label=label,device='LDPlayer 9 / emulator-5554',apk='1.0.0 (1)',method='ADB screencap; native UI navigation',status='Captured; visual review pending',text=texts))
    (root/'capture_manifest.json').write_text(json.dumps(records,ensure_ascii=False,indent=2),encoding='utf8')
    print('CAPTURE '+route,flush=True)
def dashboard():
    tap('Chuyến đi của tôi');tap('Demo Vũng Tàu',4);time.sleep(2)
    tap('Chuyến đi của tôi');tap('Một ngày Đà Lạt',4)
    for _ in range(30):
        t=dump('report-wait')
        if any('Mời bạn bè'==n.get('content-desc') for n in t.iter('node')):return
        time.sleep(1)
    raise RuntimeError('Group did not finish loading')
dashboard();capture('dashboard','Group dashboard')
for label,route,english in [('Những người đồng hành','members','Group members'),('Mời bạn bè','invite','Invite a member'),('Sở thích của nhóm','groupPreferences','Member preferences'),('Danh sách muốn đi','wishlist','Collaborative wishlist'),('Ngân sách chung','budget','Group budget'),('Nhật ký thay đổi','activity','Activity history'),('Trợ lý lập lịch','aiSetup','Itinerary planner setup'),('Xem lịch trình','timeline','Approved group timeline')]:
    try:
        dashboard();tap(label,7);capture(route,english)
    except Exception as e:print('SKIP '+route+' '+str(e),flush=True)
dashboard();tap('Xem và biểu quyết',4);capture('proposal','Itinerary proposal')
tap('Tổng quan');capture('home','Home overview')
tap('Chuyến đi của tôi');capture('groups','My travel groups')
tap('Tổng quan');tap('Hồ sơ');capture('profile','User profile')
tap('Chỉnh sửa hồ sơ');capture('editProfile','Edit profile')
tap('Hồ sơ');tap('Đổi mật khẩu',4);capture('changePassword','Change password')
tap('Hồ sơ');tap('Cài đặt & tài khoản demo',4);capture('settings','Application settings')
tap('Hồ sơ');tap('Trợ giúp & nguyên tắc AI',4);capture('help','Help and AI principles')
tap('Tổng quan');tap('Thông báo');capture('notifications','Notification centre')
tap('Tổng quan');tap('Lịch trình cá nhân');capture('personal','Personal itineraries')
tap('Tổng quan');tap('Khám phá địa điểm');capture('discover','Destination discovery')
tap('Khám phá Đà Lạt trên bản đồ');capture('map','Interactive destination map')
tap('Find My Perfect Trip');capture('recommendationsSetup','Destination recommendation setup')
tap('Tìm gợi ý phù hợp',18);capture('recommendationsResult','Rule-based destination recommendations')
tap('Đóng gợi ý');tap('Quay lại');tap('Tổng quan');tap('Hồ sơ');tap('Đăng xuất',5);capture('login','Login')
tap('Chưa có tài khoản? Đăng ký');capture('register','Registration')
tap('Đã có tài khoản? Đăng nhập');tap('Quên mật khẩu?');capture('forgotPassword','Password recovery request')
tap('Quay lại');fill('Email','leader@dichung.demo');fill('Mật khẩu','DemoOnly!437');tap('Đăng nhập')
print('DONE '+str(len(records)),flush=True)

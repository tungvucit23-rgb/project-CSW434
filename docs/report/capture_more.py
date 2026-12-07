from pathlib import Path
exec((Path(__file__).parent/'capture_android.py').read_text(encoding='utf8').split("dashboard();capture('dashboard'")[0])
records=json.loads((root/'capture_manifest.json').read_text(encoding='utf8'))
for label,route,en in [('Tạo chuyến đi','createGroup','Create a travel group'),('Nhập mã mời','joinGroup','Join by invitation code')]:
    tap('Chuyến đi của tôi');tap(label);capture(route,en)
dashboard();tap('Xem lịch trình');tap('Các phiên bản');capture('history','Itinerary version history')
dashboard();tap('Xem lịch trình');tap('Xem tuyến lịch trình trên bản đồ');capture('itineraryMap','Approved itinerary map')
tap('Quay lại');tap('Tổng quan')
for label,route,en in [(None,'weather','Weather overview'),('Các nguồn dự báo','providers','Forecast providers'),('Cảnh báo thời tiết','alerts','Weather alerts'),('Đang mưa ở chỗ mình','rainReport','Location-based rain report'),('Đối chiếu với thực tế','verification','Forecast verification')]:
    try:
        tap('Thời tiết & radar');time.sleep(3)
        if label:tap(label,12)
        capture(route,en)
    except Exception as e:print('SKIP '+route+' '+str(e),flush=True)
tap('Tổng quan');tap('Khám phá địa điểm');tap('Bộ lọc',4);capture('filters','Destination filter controls')
tap('Tổng quan');tap('Lịch trình cá nhân');tap('LDPlayer Demo · 2026-12-08',5);capture('personalEditor','Saved personal itinerary editor')
tap('Tổng quan')

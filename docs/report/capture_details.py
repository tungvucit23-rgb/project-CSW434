from pathlib import Path
exec((Path(__file__).parent/'capture_android.py').read_text(encoding='utf8').split("dashboard();capture('dashboard'")[0])
records=json.loads((root/'capture_manifest.json').read_text(encoding='utf8'))
dashboard();tap('Xem lịch trình');tap('Hồ Xuân Hương',4);capture('planItem','Itinerary stop details')
tap('Xem thông tin địa điểm',5);capture('placeDetail','Destination details and provenance')
dashboard();tap('Xem và biểu quyết',4);tap('Xem phiếu và biểu quyết',14);capture('vote','Proposal voting view')
tap('Tổng quan')

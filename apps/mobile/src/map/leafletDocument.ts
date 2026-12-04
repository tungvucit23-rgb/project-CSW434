import { leafletJs, leafletCss, clusterJs, clusterCss } from "./vendor/bundled";
import { basemapImageOrigin, basemapLayerJs } from './basemap';

// Bundled scripts only; the WebView/iframe loads remote raster tiles as images.
export const documentHtml = `<!doctype html><html lang="vi"><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: ${basemapImageOrigin} https://*.rainviewer.com;"><style>${leafletCss}</style><style>${clusterCss}</style><style>html,body,#map{height:100%;margin:0;background:#e8efe6;font:13px system-ui}.pin{display:flex;align-items:center;justify-content:center;background:#18735c;border:2px solid white;border-radius:50%;color:white;width:30px;height:30px;box-shadow:0 2px 7px #173d3540;font-size:16px}.ranked{background:#3E7D9D}.selected{background:#173d35;border:3px solid #e9b86c;transform:scale(1.2)}.cluster{background:#fff;border:3px solid #18735c;color:#173d35;border-radius:50%;display:flex;align-items:center;justify-content:center;width:36px;height:36px;font-weight:700;box-shadow:0 2px 8px #173d3530}.pin.popular:not(.selected){border-color:#e9b86c;box-shadow:0 3px 12px #173d3560}.pin-caption{position:absolute;top:calc(100% + 3px);left:50%;transform:translateX(-50%);max-width:130px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;background:#fff;color:#173d35;border-radius:9px;padding:3px 7px;font-weight:700;font-size:11px;box-shadow:0 2px 6px #173d3530}.leaflet-control-zoom{margin-top:280px!important}.leaflet-control-attribution{font-size:10px}</style></head><body><div id="map" role="application" aria-label="Bản đồ điểm du lịch"></div><script>${leafletJs}</script><script>${clusterJs}</script><script>
const map=L.map('map',{zoomControl:true}).setView([11.9404,108.4583],12);
map.zoomControl.setPosition('topright');const base=${basemapLayerJs(19)}.addTo(map);
const nativeBridge=!!window.ReactNativeWebView;
const send=(type,extra={})=>{const message={channel:'di-chung-map',type,...extra};if(nativeBridge)window.ReactNativeWebView.postMessage(JSON.stringify(message));else parent.postMessage(message,'*');};
base.on('tileload',()=>send('tileloaded'));base.on('tileerror',()=>send('tileerror'));base.on('load',()=>send('tilesloaded'));
const clusters=L.markerClusterGroup({showCoverageOnHover:false,maxClusterRadius:48,disableClusteringAtZoom:17,iconCreateFunction:c=>L.divIcon({html:'<span class="cluster">'+c.getChildCount()+'</span>',className:'',iconSize:[42,42]})}).addTo(map);
const selectedLayer=L.layerGroup().addTo(map);const markers=new Map();const routeLayer=L.layerGroup().addTo(map);let routeSignature='';let cityId='',lastSelected='',lastFit=-1,lastFocus=-1,radar=null,radarUrl='';
const symbol=p=>/bảo tàng/i.test(p.name)?'▣':/cafe|cà phê|ẩm thực/i.test(p.category)?'☕':/văn hóa/i.test(p.category)?'⌂':/hồ |thác|biển/i.test(p.name)?'≈':/núi|đồi/i.test(p.name)?'△':/giải trí|tham quan/i.test(p.category)?'◇':'♧';
let cameraUpdate, cameraRetry;
function applyCamera(){
  const d=cameraUpdate, container=map.getContainer();
  const width=container.clientWidth, height=container.clientHeight;
  if(!d)return;
  clearTimeout(cameraRetry);
  if(width<2 || height<2){
    // Restoring a hidden iframe to the same dimensions can skip ResizeObserver.
    cameraRetry=setTimeout(applyCamera,200);
    return;
  }
  map.invalidateSize({animate:false,pan:false});
  if(cityId!==d.city.id || lastFit!==d.fitKey){
    cityId=d.city.id;lastFit=d.fitKey;lastSelected='';
    if(d.places.length>1){
      const x=Math.min(45,width/4);
      map.fitBounds(d.places.map(p=>[p.latitude,p.longitude]),{paddingTopLeft:[x,Math.min(150,height/4)],paddingBottomRight:[x,Math.min(220,height/3)],maxZoom:14});
    }else map.setView([d.city.latitude,d.city.longitude],d.initialZoom||12);
  }
  const focus=d.places.find(p=>p.id===d.selectedId);
  if(focus && (lastSelected!==d.selectedId || lastFocus!==d.focusKey)){
    lastSelected=d.selectedId;lastFocus=d.focusKey;
    map.stop();
    const point=[focus.latitude,focus.longitude];
    if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)map.setView(point,16,{animate:false});
    else map.flyTo(point,16,{duration:.65});
  }
  if(!d.selectedId)lastSelected='';
}
window.addEventListener('message',e=>{if((!nativeBridge&&e.source!==parent)||e.data?.channel!=='di-chung-map'||e.data.type!=='update')return;const d=e.data;const featured=new Set([...d.places].filter(p=>p.priority>=.55).sort((a,b)=>b.priority-a.priority).slice(0,3).map(p=>p.id));const wanted=new Set(d.places.map(p=>p.id));
for(const [id,entry] of markers){if(!wanted.has(id)){(entry.standalone?selectedLayer:clusters).removeLayer(entry.marker);markers.delete(id);}}
for(const p of d.places){const selected=p.id===d.selectedId;const label=Number(d.markerLabels?.[p.id])||0;const popular=featured.has(p.id);const size=Math.max(36,Math.min(56,Number(p.size)||36));const standalone=selected||!!label||popular;const signature=JSON.stringify([selected,label,p.name,p.category,p.latitude,p.longitude,size,popular,p.ratingAverage,p.commentCount]);const old=markers.get(p.id);if(old&&old.signature===signature)continue;
const wrap=document.createElement('div');wrap.style.position='relative';const pin=document.createElement('span');pin.className='pin '+(popular?'popular ':'')+(selected?'selected':label?'ranked':'');pin.style.width=size+'px';pin.style.height=size+'px';pin.style.boxSizing='border-box';pin.style.fontSize=(size>=48?21:16)+'px';pin.textContent=String(label||symbol(p));wrap.appendChild(pin);
if(popular){const caption=document.createElement('span');caption.className='pin-caption';caption.textContent=p.name;wrap.appendChild(caption);}
const icon=L.divIcon({html:wrap,className:'place-marker',iconSize:[size,size],iconAnchor:[size/2,size/2]});const tooltip=document.createElement('span');tooltip.textContent=p.name+(p.ratingAverage!=null?' | '+p.ratingAverage+'/5':'')+(p.commentCount?' | '+p.commentCount+' comments':'');const z=selected?2000:popular?1100:Math.round((Number(p.priority)||0)*500);let m;
if(old){m=old.marker;m.options.title=p.name;m.setLatLng([p.latitude,p.longitude]);(old.standalone?selectedLayer:clusters).removeLayer(m);m.setIcon(icon);m.setZIndexOffset(z);m.setTooltipContent(tooltip);}else{m=L.marker([p.latitude,p.longitude],{icon,title:p.name,alt:p.name,zIndexOffset:z});m.bindTooltip(tooltip);m.on('click',()=>send('select',{id:p.id}));}
(standalone?selectedLayer:clusters).addLayer(m);markers.set(p.id,{marker:m,selected,signature,standalone,popular,size});}
const routeKey=JSON.stringify(d.routeSegments||[]);if(routeKey!==routeSignature){routeSignature=routeKey;routeLayer.clearLayers();if(d.routeSegments?.length)L.polyline(d.routeSegments.map(segment=>segment.map(p=>[p.latitude,p.longitude])),{color:'#3E7D9D',weight:3,dashArray:'8 6',opacity:.85}).addTo(routeLayer);}
cameraUpdate=d;applyCamera();
if(d.radarUrl!==radarUrl){if(radar)map.removeLayer(radar);radarUrl=d.radarUrl;if(radarUrl){radar=L.tileLayer(radarUrl,{opacity:.6,maxNativeZoom:7,maxZoom:19,attribution:'RainViewer · radar quá khứ'}).addTo(map);radar.on('tileerror',()=>send('radarerror'));}else radar=null;}
});const resizeObserver=new ResizeObserver(applyCamera);resizeObserver.observe(document.body);window.addEventListener('pagehide',()=>{resizeObserver.disconnect();clearTimeout(cameraRetry);map.stop();map.remove();},{once:true});send('ready');
</script></body></html>`;

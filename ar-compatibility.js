// Capability checks stay local. Platform signals do not certify ARCore installation.
export function platformSignals({userAgent='',platform='',maxTouchPoints=0,secure=false,quickLook=false}={}){
 const ios=/iPhone|iPad|iPod/i.test(userAgent)||(platform==='MacIntel'&&maxTouchPoints>1),android=/Android/i.test(userAgent)||platform==='Android';
 const embedded=/Instagram|FBAN|FBAV|WhatsApp/i.test(userAgent)||android&&/;\s*wv\)|Version\/4\.0/i.test(userAgent)||ios&&!/Safari|CriOS|EdgiOS|FxiOS/i.test(userAgent);
 return {os:ios?'ios':android?'android':'other',embedded:Boolean(embedded),secure:Boolean(secure),quickLook:Boolean(ios&&quickLook),webxr:null,webxrEvidence:'not-probed',nativeSupport:'not-verifiable-before-handoff'};
}
export function currentSignals(){let quickLook=false;try{quickLook=document.createElement('a').relList.supports('ar');}catch{}
 return platformSignals({userAgent:navigator.userAgent,platform:navigator.userAgentData?.platform||navigator.platform,maxTouchPoints:navigator.maxTouchPoints,secure:window.isSecureContext,quickLook});
}
export async function probeWebXR(signals,xr=navigator.xr,timeoutMs=1200){
 if(!signals.secure||!xr?.isSessionSupported)return {...signals,webxr:false,webxrEvidence:signals.secure?'api-absent':'insecure-context'};
 let timer;try{const supported=await Promise.race([Promise.resolve().then(()=>xr.isSessionSupported('immersive-ar')),new Promise(resolve=>{timer=setTimeout(()=>resolve(null),timeoutMs);})]);return {...signals,webxr:supported===null?null:supported===true,webxrEvidence:supported===null?'probe-timeout':supported?'isSessionSupported-true':'isSessionSupported-false'};}
 catch{return {...signals,webxr:false,webxrEvidence:'probe-rejected'};}finally{clearTimeout(timer);}
}
export function chooseAR(signals,requested='auto',scale='real'){
 if(!['auto','webxr','scene-viewer','quick-look'].includes(requested)||!['real','free','plate'].includes(scale))throw Error('Configuração de AR inválida');
 if(!signals.secure)return {mode:'3d',reason:'insecure-context'};
 if(signals.embedded)return {mode:'external-browser',reason:'embedded-browser-signal'};
 const probePending=signals.webxr===null&&signals.webxrEvidence==='not-probed';
 if(scale==='plate'||requested==='webxr'){
  if(signals.webxr===true)return {mode:'webxr',reason:'webxr-confirmed'};
  if(probePending)return {mode:'checking',reason:'webxr-probe-pending'};
  return {mode:'3d',reason:signals.webxr===null?'webxr-probe-timeout':'webxr-unavailable'};
 }
 if(requested==='quick-look')return {mode:signals.quickLook?'quick-look':'3d',reason:signals.quickLook?'rel-ar-supported':'quick-look-unavailable'};
 if(requested==='scene-viewer')return {mode:signals.os==='android'?'scene-viewer':'3d',reason:signals.os==='android'?'android-native-candidate':'not-android'};
 if(signals.os==='ios'&&signals.quickLook)return {mode:'quick-look',reason:'ios-rel-ar-supported'};
 if(signals.os==='android'){
  if(signals.webxr===true)return {mode:'webxr',reason:'android-webxr-confirmed-first'};
  if(probePending)return {mode:'checking',reason:'android-webxr-probe-pending'};
  return {mode:'scene-viewer',reason:'android-native-fallback-candidate'};
 }
 if(signals.webxr===true)return {mode:'webxr',reason:'webxr-confirmed'};
 return {mode:'3d',reason:'no-confirmed-ar'};
}
export function fallbackURL(id,base=document.baseURI,scale='real'){
 if(!['real','free'].includes(scale))throw Error('Escala inválida');
 if(!/^[a-z][a-z0-9-]{0,63}$/.test(id))throw Error('Produto inválido');const url=new URL('./',base);url.hash=new URLSearchParams({'ar-fallback':id,scale}).toString();return url.href;
}
export function sceneViewerURL(product,glb,scale='real',base=document.baseURI){
 const source=new URL(glb,base),origin=new URL(base).origin;if(!['https:','http:'].includes(source.protocol)||source.origin!==origin||source.username||source.password||source.hash||source.search||!source.pathname.endsWith('.glb')||!['real','free'].includes(scale))throw Error('Recurso nativo inválido');
 const params=new URLSearchParams({file:source.href,mode:'ar_preferred',title:product.name,enable_vertical_placement:'false'});if(scale==='real')params.set('resizable','false');
 return 'intent://arvr.google.com/scene-viewer/1.0?'+params.toString()+'#Intent;scheme=https;package=com.google.android.googlequicksearchbox;action=android.intent.action.VIEW;S.browser_fallback_url='+encodeURIComponent(fallbackURL(product.id,base,scale))+';end;';
}
export function quickLookURL(usdz,scale='real',base=document.baseURI){const url=new URL(usdz,base);if(!['https:','http:'].includes(url.protocol)||url.origin!==new URL(base).origin||url.username||url.password||url.hash||url.search||!url.pathname.endsWith('.usdz')||!['real','free'].includes(scale))throw Error('USDZ inválido');url.hash=scale==='real'?'allowsContentScaling=0':'';return url.href;}

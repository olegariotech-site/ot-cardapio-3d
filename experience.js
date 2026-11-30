import {ARRouter} from './ar-router.js?v=0.4.0-alpha.1';
import {currentSignals,probeWebXR,chooseAR,sceneViewerURL,quickLookURL} from './ar-compatibility.js?v=0.4.0-alpha.1';
import {arWatchdog} from './ar-watchdog.js?v=0.4.0-alpha.1';
import {plateScale} from './ar-spatial.js?v=0.4.0-alpha.1';
import {installSpatialUI} from './spatial-ui.js?v=0.4.0-alpha.1';
import {CAMERA,cameraFor,A11Y_PT,applyARMode,restoreCamera,localDiagnostics} from './viewer-policy.js?v=0.4.0-alpha.1';
import {assetPath} from './asset-policy.js?v=0.4.0-alpha.1';
export function createExperience(onLock=()=>{}){
const $=id=>document.getElementById(id);
const stage=$('stage'),loadButton=$('load-model'),arButton=$('launch-ar'),status=$('status'),progress=$('download-progress');
const diagnostics=localDiagnostics();
let scaleMode='real',spatial,platePreviousARMode='auto',capability=currentSignals(),modelBlobURL,sessionStartedAt=null,launchStartedAt=null,rescueMessage='',permissionNotice;
diagnostics.data.compatibility={...capability};
let autoWebXRFailed=false;
const decision=()=>{
 const selected=chooseAR(capability,$('ar-mode').value,scaleMode);
 if(selected.mode==='webxr'&&capability.os==='android'&&$('ar-mode').value==='auto'&&scaleMode!=='plate'&&autoWebXRFailed)return {mode:'scene-viewer',reason:'webxr-preparation-or-session-failed'};
 return selected;
};
function validPlate(){return $('plate-diameter').checkValidity()&&$('plate-diameter').value!==''&&$('plate-coverage').checkValidity();}
function scaleGeometry(){const measured=ready&&viewer?.getDimensions();return {...product.physical,depthM:measured?.z??product.physical.depthM};}
function scaleFactor(){return scaleMode==='plate'&&validPlate()?plateScale(scaleGeometry(),$('plate-diameter').value,$('plate-coverage').value):1;}
let viewer,ready=false,loading=false,enginePromise,engineFailed=false,generation=0,attempts=0,timeout,controller,product,loadStarted=0,arActive=false,nativePending=false,launchBusy=false,arHint,keyboardInitiated=false;
let xrToken=null,xrSession=null,xrRequestPending=false,probeSequence=0,watchdogToken=null;
const router=new ARRouter({onChange({state,evidence,attempt}){
 arActive=router.locked;nativePending=router.pending&&attempt?.route!=='webxr';launchBusy=router.pending&&attempt?.route==='webxr';
 diagnostics.data.router={state,evidence,attempt,availability:router.availability};diagnostics.event('router-state',{state,evidence,token:attempt?.token});
 if(state==='native-unconfirmed')showRescue('A abertura ainda não foi confirmada. Você pode tentar novamente, escolher outra rota ou explorar em 3D.');
 else if(state==='recoverable'){
 if(attempt?.route==='webxr'&&evidence!=='permission-still-pending'&&capability.os==='android'&&$('ar-mode').value==='auto'&&scaleMode!=='plate')autoWebXRFailed=true;
 showRescue(evidence==='permission-still-pending'?'A permissão ainda está pendente no navegador. Cancele a solicitação ou volte à foto; uma autorização tardia será encerrada se você cancelar.':'A tentativa não iniciou. A foto, o 3D e uma nova tentativa continuam disponíveis.');
 }else updateAR();
}});
const say=(message,state='normal')=>{status.textContent=message;status.dataset.state=state;};
const pauseRotation=()=>{if(viewer)viewer.autoRotate=false;$('spin').setAttribute('aria-pressed','false');};

function engine(){
  if(!enginePromise){
    const probe=document.createElement('canvas'),gl=probe.getContext('webgl2');
    if(!gl)throw Error('webgl-unavailable');gl.getExtension('WEBGL_lose_context')?.loseContext();
    enginePromise=import('./vendor/model-viewer-ot-v034.min.js').then(async()=>{await customElements.whenDefined('model-viewer');customElements.get('model-viewer').modelCacheSize=0;});
    enginePromise.catch(()=>{engineFailed=true;});
  }return enginePromise;
}
function configureViewer(){if(!viewer||!product)return;applyARMode(viewer,'webxr',assetPath(product.assets.usdz,'.usdz'),scaleMode);}
function updateAR(){
  const locked=router.locked;onLock(locked);
  $('scale-controls').disabled=locked||!product;$('ar-mode').disabled=locked;
  document.querySelector('[name=scale-mode][value=plate]').disabled=locked||!ready||capability.webxr!==true;
  const choice=decision(),native=['scene-viewer','quick-look'].includes(choice.mode),checking=choice.mode==='checking',sceneSelected=choice.mode==='scene-viewer';
  const preparing=choice.mode==='webxr'&&(!ready||!viewer?.canActivateAR)&&!locked&&!router.pending;
  $('ar-cta-label').textContent=preparing?'Preparando realidade aumentada…':'Ver na minha mesa';
  $('ar-native-alternative').hidden=!(product&&capability.secure&&!capability.embedded&&capability.os==='android'&&choice.mode==='webxr'&&scaleMode!=='plate'&&!locked&&!router.pending);
  $('ar-webxr-alternative').hidden=!(product&&capability.secure&&!capability.embedded&&capability.os==='android'&&choice.mode==='scene-viewer'&&capability.webxr===true&&!locked&&!router.pending);
  const nativeLinkElement=$('launch-native-ar');
  arButton.hidden=native;nativeLinkElement.hidden=!native;
  if(sceneSelected&&product&&scaleMode!=='plate'){
    nativeLinkElement.removeAttribute('rel');
    nativeLinkElement.href=sceneViewerURL(product,assetPath(product.assets.glb,'.glb'),scaleMode);
  }else if(choice.mode==='quick-look'&&product&&scaleMode!=='plate'){
    nativeLinkElement.rel='ar';
    nativeLinkElement.href=quickLookURL(assetPath(product.assets.usdz,'.usdz'),scaleMode);
  }else{
    nativeLinkElement.removeAttribute('rel');nativeLinkElement.removeAttribute('href');
  }
  if(product)$('launch-native-poster').src=assetPath(product.assets.poster,'.webp');
  const disabled=!product||locked||router.pending||!capability.secure||checking||(!native&&!(choice.mode==='webxr'&&ready&&viewer?.canActivateAR&&!xrRequestPending&&!spatial?.renderer))||(scaleMode==='plate'&&!validPlate());
  arButton.disabled=disabled;
  nativeLinkElement.setAttribute('aria-disabled',String(!native||locked||router.pending||!product||!capability.secure));
  nativeLinkElement.tabIndex=native&&!locked&&!router.pending?0:-1;
  $('browser-guide').hidden=!capability.embedded;
  $('compatibility-status').textContent=capability.embedded?'Navegador interno provável. Abra este link no Chrome ou Edge (Android), ou no Safari (iPhone). O 3D continua disponível.':checking?'Verificando a melhor opção de realidade aumentada. O 3D já está disponível.':choice.mode==='scene-viewer'?'Android: visualizador nativo recomendado; disponibilidade confirmada no aparelho.':choice.mode==='quick-look'?'iPhone/iPad: visualizador nativo disponível neste navegador.':choice.mode==='webxr'?'AR no navegador disponível. Posicione primeiro; a estabilização vem em seguida.':capability.webxr===null?(capability.webxrEvidence==='probe-timeout'?'Não foi possível confirmar a AR a tempo. Continue no 3D ou tente o visualizador Android.':'Verificando a opção de AR. Você já pode explorar em 3D.'):'AR não confirmada neste navegador. Explore o alimento em 3D.';
  $('ar-help').textContent=!capability.secure?'A AR precisa de HTTPS. O 3D continua disponível.':arActive?'Aponte para uma mesa iluminada e com textura. Use Voltar ao 3D se o alimento não aparecer.':nativePending?'Visualizador chamado. Se não aparecer, volte e continue no 3D.':checking?'Aguarde um instante enquanto verificamos a melhor opção.':sceneSelected?'Toque para abrir o visualizador do Android. Se não iniciar, volte e escolha AR no navegador.':choice.mode==='quick-look'?'Toque para abrir a visualização em realidade aumentada da Apple.':capability.embedded?'Use o menu do aplicativo para abrir no navegador; você pode copiar o link abaixo.':choice.mode==='webxr'?(preparing?'Preparando automaticamente o alimento para abrir a câmera. Aguarde o botão ficar disponível.':'Permita a câmera e aponte para uma mesa fosca.'):'O 3D interativo permanece disponível, mesmo sem AR.';
  $('try-native').hidden=capability.os!=='android'||capability.embedded||scaleMode==='plate'||sceneSelected;
  $('try-webxr').hidden=capability.webxr!==true||capability.embedded||choice.mode==='webxr';
  $('cancel-ar').hidden=!router.pending&&router.state!=='native-unconfirmed'&&router.state!=='recoverable';
  $('diag-compatibility').textContent=`${capability.os}; WebXR ${capability.webxr===null?'não confirmado':capability.webxr?'confirmado pela API':'indisponível'}; nativo: confirmação no aparelho`;
  diagnostics.data.compatibility={...capability};diagnostics.data.recommendedMode=choice.mode;diagnostics.data.selectionReason=choice.reason;
}
function showRescue(message){rescueMessage=message;$('ar-rescue').hidden=false;$('ar-rescue-message').textContent=message;updateAR();}
async function exitTo3D(message='Você voltou à foto. Explore em 3D ou tente outra rota.'){
 watchdog.stop();clearTimeout(permissionNotice);rescueMessage=message;
 if(xrSession&&router.locked){const token=xrToken;router.closing(token);let endTimer;try{const ended=await Promise.race([spatial.endSession(),new Promise((_,reject)=>{endTimer=setTimeout(()=>reject(Error('end-pending')),3000);})]);if(!ended)throw Error('session-not-found');}catch{router.endFailed(token);showRescue('Use Sair da AR no navegador para fechar a câmera.');return false;}finally{clearTimeout(endTimer);}}
 else router.cancel('return-to-product');
 restoreView();showRescue(message);say(message);return true;
}
const watchdog=arWatchdog({onSlow(){if(!router.isCurrent(watchdogToken))return;diagnostics.event('ar-placement-over-5s');spatial?.emit({placementDelayed:true});showRescue('Ainda procurando a mesa. Enquadre também a área ao redor do prato, afaste um pouco o celular e mova devagar. Evite reflexos.');},onTimeout(){if(router.isCurrent(watchdogToken))exitTo3D('Sem posição confiável em 15 segundos. Explore em 3D ou tente outra rota.');}});
function refreshAR(current,remaining=16){
  if(current!==generation||!ready)return;updateAR();
  if(decision().mode!=='webxr'||!arButton.disabled||arActive||nativePending||router.pending||xrRequestPending||spatial?.renderer)return;
  if(remaining>0)setTimeout(()=>refreshAR(current,remaining-1),400);
  else if(capability.os==='android'&&$('ar-mode').value==='auto'&&scaleMode!=='plate'){
   autoWebXRFailed=true;diagnostics.event('webxr-activation-unavailable');showRescue('A câmera no navegador não ficou disponível. Toque em Ver na minha mesa para tentar o visualizador Android.');
  }
}
function prepareWebXR(){
 if(!product||product.status!=='ready'||router.locked||router.pending||loading||ready||engineFailed||autoWebXRFailed&&$('ar-mode').value==='auto')return;
 if(decision().mode==='webxr'&&(capability.os==='android'||$('ar-mode').value==='webxr'))loadModel();
}
function restoreView(){if(!viewer||!ready||arActive||nativePending||launchBusy)return;pauseRotation();restoreCamera(viewer,cameraFor(product));diagnostics.event('3d-view-restored');}
function fail(message){
  if(decision().mode==='webxr'&&capability.os==='android'&&$('ar-mode').value==='auto'&&scaleMode!=='plate')autoWebXRFailed=true;
  if(router.attempt?.route==='webxr')router.cancel('3d-failed');
  generation++;clearTimeout(timeout);controller?.abort();pauseRotation();if(viewer){viewer.src=null;viewer.remove();}releaseModelURL();viewer=undefined;ready=false;loading=false;
  stage.setAttribute('aria-busy','false');stage.classList.remove('viewer-ready');$('viewer-controls').hidden=true;$('start-panel').hidden=false;progress.hidden=true;
  loadButton.disabled=false;loadButton.textContent=engineFailed?'Recarregar a experiência':'Tentar novamente';arButton.disabled=true;$('download-label').textContent='A fotografia continua disponível.';
  updateAR();say(message,'error');diagnostics.event('3d-load-failed',{message});
}
function releaseModelURL(){if(modelBlobURL){URL.revokeObjectURL(modelBlobURL);modelBlobURL=null;}}
async function download(url,signal,current){
 const response=await fetch(url,{signal,cache:'force-cache'});if(!response.ok)throw Error('model-download');
 const total=Number(response.headers.get('Content-Length')),hasTotal=total>0&&!response.headers.get('Content-Encoding'),chunks=[];let bytes=0;
 progress.hidden=false;if(hasTotal){progress.max=total;progress.value=0;}else progress.removeAttribute('value');
 const show=()=>{if(current!==generation)return;$('download-label').textContent=`Baixando ${(bytes/1e6).toLocaleString('pt-BR',{maximumFractionDigits:2})} MB`;if(hasTotal)progress.value=Math.min(bytes,total);};
 if(response.body?.getReader){const reader=response.body.getReader();try{for(;;){const {done,value}=await reader.read();if(done)break;chunks.push(value);bytes+=value.byteLength;show();}}finally{reader.releaseLock();}}
 else{const buffer=await response.arrayBuffer();chunks.push(buffer);bytes=buffer.byteLength;show();}
 diagnostics.event('model-download-complete',{bytes});return new Blob(chunks,{type:'model/gltf-binary'});
}
function armLoadTimeout(current){clearTimeout(timeout);timeout=setTimeout(()=>{if(current===generation)fail('O 3D demorou mais que o esperado. A foto e as opções disponíveis de AR continuam acessíveis. Tente novamente.');},20000);}
function localizeShadow(v){
  const s=v.shadowRoot;if(!s)return;
  s.querySelector('[role="region"]')?.setAttribute('aria-label','Atualizações da visualização');
  for(const [id,label] of [['default-poster','Carregando alimento em 3D'],['default-ar-button','Ver na minha mesa'],['default-exit-webxr-ar-button','Sair da realidade aumentada']])s.getElementById(id)?.setAttribute('aria-label',label);
}
function attachAR(v,current){
 v.addEventListener('ot-ar-opened',e=>{
  const session=e.detail?.session||v.otSpatialController.preparedSession;
  if(current!==generation||!router.granted(xrToken)){session?.end().catch(()=>{});return;}
  xrSession=session;sessionStartedAt=performance.now();
  if(diagnostics.data.placementTiming?.token===xrToken)diagnostics.data.placementTiming.clickToSessionMs=Math.round(sessionStartedAt-launchStartedAt);
  watchdogToken=xrToken;pauseRotation();watchdog.start();diagnostics.observed('webxr','xr-session-granted');updateAR();
 });
 v.addEventListener('ot-ar-ended',e=>{
  if(current!==generation||e.detail?.session&&e.detail.session!==xrSession)return;
  watchdog.stop();xrSession=null;router.ended(xrToken);requestAnimationFrame(()=>{if(current===generation){restoreView();updateAR();}});
 });
 v.addEventListener('ar-status',e=>{
  if(current!==generation)return;const value=e.detail.status;diagnostics.event('ar-status',{status:value});
  if(value==='object-placed'&&router.state==='xr-active'){watchdog.visible();
   if(diagnostics.data.firstPlacementHitMs===null)diagnostics.data.firstPlacementHitMs=Math.round(performance.now()-sessionStartedAt);
   $('diag-placement').textContent=diagnostics.data.firstPlacementHitMs+' ms sessão → hit (não mede deriva ou primeiro pixel físico)';
   say('Alimento posicionado. Confira a referência física com uma régua.');}
  else if(value==='failed'&&router.isCurrent(xrToken)&&!xrSession)router.failure(xrToken,'session-request-failed');
 });
 v.addEventListener('ot-ar-milestone',e=>{
  if(current!==generation||router.state!=='xr-active'||!router.isCurrent(xrToken))return;
  const timing=diagnostics.data.placementTiming;if(!timing||timing.token!==xrToken)return;
  const detail={...e.detail,sessionElapsedMs:Math.round(performance.now()-sessionStartedAt),clickElapsedMs:Math.round(performance.now()-launchStartedAt)};
  diagnostics.event('xr-placement-milestone',detail);
  // Bound the local report; the initial search is always retained.
  let search=timing.searches.find(s=>s.cycle===detail.cycle);
  if(!search&&timing.searches.length<20){search={cycle:detail.cycle,milestones:[]};timing.searches.push(search);}
  if(search)search.milestones.push(detail);
  if(detail.stage==='scene-visible'&&detail.cycle===1)timing.clickToSceneVisibleMs=detail.clickElapsedMs;
 });
 v.addEventListener('ot-ar-spatial',e=>{if(current!==generation||router.state!=='xr-active')return;if(['lost','anchor-lost','hit-test-unavailable','searching'].includes(e.detail.state))watchdog.start();else if(spatial.placed&&spatial.scene?.visible&&['locked','moving'].includes(e.detail.state))watchdog.visible();});
 v.addEventListener('ar-tracking',e=>{if(current===generation)diagnostics.setTracking(e.detail.status);});
}
async function loadModel(event){
  if(!product||product.status!=='ready'||router.locked)return;if(loading)return;if(router.attempt?.route!=='webxr'&&router.attempt)router.cancel('user-selected-3d');if(engineFailed){location.reload();return;}
  const current=++generation;attempts++;keyboardInitiated=event?.detail===0;loading=true;ready=false;loadStarted=performance.now();controller?.abort();controller=new AbortController();
  stage.setAttribute('aria-busy','true');loadButton.disabled=true;loadButton.textContent='Carregando o alimento…';$('download-label').textContent='Preparando a experiência';progress.hidden=false;progress.removeAttribute('value');say('Carregando o alimento e preparando o 3D.');
  diagnostics.event('3d-load-started',{attempt:attempts});
  armLoadTimeout(current);
  try{
    const engineResult=engine();
    const modelURL=new URL(assetPath(product.assets.glb,'.glb'));if(attempts>1)modelURL.searchParams.set('ot-retry',String(attempts));
    const [,blob]=await Promise.all([engineResult,download(modelURL.href,controller.signal,current)]);if(current!==generation)return;
    releaseModelURL();modelBlobURL=URL.createObjectURL(blob);
    $('download-label').textContent='Preparando textura e primeira imagem';progress.removeAttribute('value');
    viewer?.remove();viewer=document.createElement('model-viewer');const v=viewer;v.id='food-viewer';
    const attributes={alt:`${product.name} em três dimensões.`, 'camera-controls':'',ar:'','ar-scale':'fixed','ar-placement':'floor','camera-orbit':CAMERA.orbit,'camera-target':CAMERA.target,'min-camera-orbit':cameraFor(product).min,'max-camera-orbit':cameraFor(product).max,'field-of-view':CAMERA.fov,'min-field-of-view':CAMERA.fov,'max-field-of-view':CAMERA.fov,'disable-pan':'','disable-tap':'','interpolation-decay':'30','orbit-sensitivity':'1.1','zoom-sensitivity':'0.6','shadow-intensity':'0.65','shadow-softness':'0.6',exposure:'1','interaction-prompt':'none','touch-action':'pan-y',loading:'eager',reveal:'auto','rotation-per-second':'25deg','auto-rotate-delay':'600','environment-image':'neutral'};
    for(const [k,value] of Object.entries(attributes))v.setAttribute(k,value);
    v.a11y=A11Y_PT;const choice=decision();applyARMode(v,'webxr',assetPath(product.assets.usdz,'.usdz'),scaleMode);localizeShadow(v);
    for(const slot of ['ar-button','poster','progress-bar']){const el=document.createElement('span');el.slot=slot;el.hidden=true;el.setAttribute('aria-hidden','true');v.append(el);}
    arHint=document.createElement('div');arHint.className='xr-hint';arHint.setAttribute('role','status');arHint.setAttribute('aria-live','polite');setHint('Mova o celular devagar e procure a mesa.');v.append(arHint);
    spatial=installSpatialUI(v,product,{mode:scaleMode,factor:scaleFactor(),hint:arHint,diagnostics,onExit:()=>exitTo3D(),onNative:()=>exitTo3D('Visualizador Android: toque em Ver na minha mesa após voltar ao produto.').then(ok=>{if(ok)selectMode('scene-viewer');}),nativeAvailable:()=>capability.os==='android'&&!capability.embedded});
    const exit=document.createElement('button');exit.type='button';exit.slot='exit-webxr-ar-button';exit.className='exit-ar';exit.textContent='Sair da AR';exit.setAttribute('aria-label','Sair da realidade aumentada');v.append(exit);
    v.addEventListener('pointerdown',pauseRotation);
    v.addEventListener('progress',e=>{if(current!==generation||ready)return;const value=e.detail.totalProgress;if(Number.isFinite(value)){progress.max=1;progress.value=value;}else progress.removeAttribute('value');$('download-label').textContent='Preparando o alimento em 3D';});
    v.addEventListener('render-scale',e=>{if(current===generation)diagnostics.setRender(e.detail);});
    v.addEventListener('error',()=>{if(current!==generation)return;const message='Não foi possível exibir o 3D. A fotografia continua disponível. Tente novamente.';if(router.locked)exitTo3D(message).then(ok=>{if(ok&&current===generation)fail(message);});else fail(message);});
    v.addEventListener('load',()=>{
      if(current!==generation)return;const dimensions=v.getDimensions();
      if(!Number.isFinite(dimensions.x)||Math.abs(dimensions.x-product.physical.widthM)>.00001||dimensions.y<=0||dimensions.z<=0){fail('O modelo não pôde ser exibido corretamente. Tente novamente.');return;}
      requestAnimationFrame(()=>requestAnimationFrame(()=>{if(current!==generation)return;clearTimeout(timeout);loading=false;ready=true;stage.setAttribute('aria-busy','false');stage.classList.add('viewer-ready');$('start-panel').hidden=true;progress.hidden=true;$('viewer-controls').hidden=false;
      diagnostics.setLoad(performance.now()-loadStarted);$('interaction-hint').textContent='Arraste para girar · pinça para aproximar';say('Pronto. Explore o alimento ou veja na sua mesa.');localizeShadow(v);refreshAR(current);
      if(keyboardInitiated)v.focus({preventScroll:true});}));
    });
    attachAR(v,current);$('viewer-host').replaceChildren(v);
    // The browser reuses the bytes already downloaded; native viewers use separate static HTTP URLs.
    v.src=modelBlobURL;
  }catch(error){if(current!==generation)return;fail(error.message==='webgl-unavailable'?'Este navegador não disponibilizou os recursos para exibir o 3D. A fotografia continua disponível.':'Não foi possível preparar a experiência. Confira a conexão e tente novamente.');}
}
loadButton.addEventListener('click',loadModel);
function launchAR(event){
 event?.preventDefault();const choice=decision();
 if(choice.mode!=='webxr'||!ready||!viewer?.canActivateAR||xrRequestPending||spatial?.renderer||router.locked){prepareWebXR();showRescue('A experiência ainda está sendo preparada. Tente novamente quando o botão estiver disponível.');return;}
 const token=router.begin({product:product.id,route:'webxr',scale:scaleMode});if(token===null)return;
 xrToken=token;watchdogToken=token;launchStartedAt=performance.now();
 diagnostics.data.firstPlacementHitMs=null;
 diagnostics.data.placementTiming={token,productId:product.id,clickToSessionMs:null,clickToSceneVisibleMs:null,searches:[]};
 $('diag-placement').textContent='Aguardando superfície';
 // Keep setup and invocation within the trusted click; report synchronous failures too.
 let request;
 try{
  watchdog.stop();spatial.configure(scaleMode,scaleFactor());pauseRotation();rescueMessage='';$('ar-rescue').hidden=true;router.opening(token);xrRequestPending=true;
  diagnostics.event('webxr-activate-called',{token});
  request=viewer.activateAR();
 }catch(error){
  xrRequestPending=false;diagnostics.event('webxr-activation-error',{token,name:error?.name||'Error',message:String(error?.message||'').slice(0,200)});
  if(router.isCurrent(token))router.failure(token,error?.name||'session-request-failed');return;
 }
 Promise.resolve(request).then(()=>diagnostics.event('webxr-activate-settled',{token})).catch(error=>{diagnostics.event('webxr-activation-error',{token,name:error?.name||'Error',message:String(error?.message||'').slice(0,200)});if(router.isCurrent(token))router.failure(token,error?.name||'session-request-failed');}).finally(()=>{xrRequestPending=false;updateAR();});
}
arButton.addEventListener('click',launchAR);
$('launch-native-ar').addEventListener('click',event=>{
 const choice=decision(),link=event.currentTarget;
 if(router.locked||router.pending||!['scene-viewer','quick-look'].includes(choice.mode)){event.preventDefault();return;}
 // Freeze product, href and scale for this actual trusted anchor navigation.
 const token=router.begin({product:product.id,route:choice.mode,scale:scaleMode});if(token===null){event.preventDefault();return;}
 watchdog.stop();pauseRotation();controller?.abort();clearTimeout(timeout);
 if(loading){generation++;loading=false;ready=false;viewer?.remove();viewer=undefined;releaseModelURL();stage.setAttribute('aria-busy','false');loadButton.disabled=false;loadButton.textContent='Explorar em 3D';progress.hidden=true;}
 diagnostics.nativeAnchor(link);diagnostics.event('native-direct-user-link',{threeDReady:ready,token});router.opening(token);
 // Do not preventDefault, replace href, or trigger another route here.
});
function selectMode(mode){if(router.locked)return;router.cancel('route-changed');watchdog.stop();autoWebXRFailed=false;$('ar-mode').value=mode;diagnostics.data.requestedMode=mode;configureViewer();updateAR();prepareWebXR();if(ready)refreshAR(generation);}
$('ar-native-alternative').addEventListener('click',()=>{selectMode('scene-viewer');say('Visualizador Android selecionado. Toque em Ver na minha mesa.');});
$('ar-webxr-alternative').addEventListener('click',()=>{selectMode('webxr');say('Preparando a realidade aumentada no navegador.');});
$('cancel-ar').addEventListener('click',()=>exitTo3D('Tentativa cancelada. A foto e as opções de 3D/AR continuam disponíveis.'));
$('continue-3d').addEventListener('click',async()=>{if(await exitTo3D()&&!ready)loadModel();});
$('try-native').addEventListener('click',()=>{if(router.locked)return;if(scaleMode==='plate')setScale('real');selectMode('scene-viewer');showRescue('Visualizador Android selecionado. Toque em Ver na minha mesa para abrir.');});
$('try-webxr').addEventListener('click',()=>{if(router.locked)return;selectMode('webxr');showRescue('Preparando a realidade aumentada no navegador. Toque em Ver na minha mesa quando estiver disponível.');});
$('copy-browser-link').addEventListener('click',async()=>{const url=new URL('./',document.baseURI);if(product)url.hash=new URLSearchParams({product:product.id,scale:scaleMode==='free'?'free':'real'}).toString();const field=$('browser-link');field.value=url.href;field.hidden=false;try{await navigator.clipboard.writeText(url.href);$('copy-link-status').textContent='Link copiado. Cole no Chrome/Edge/Samsung Internet ou Safari.';}catch{field.focus();field.select();$('copy-link-status').textContent='Link selecionado. Copie e cole no navegador do aparelho.';}});
$('rotate').addEventListener('click',()=>{if(!ready||arActive)return;pauseRotation();const orbit=viewer.getCameraOrbit();viewer.cameraOrbit=`${orbit.theta+Math.PI/2}rad ${orbit.phi}rad ${orbit.radius}m`;});
$('spin').addEventListener('click',()=>{if(!ready||arActive)return;viewer.autoRotate=!viewer.autoRotate;$('spin').setAttribute('aria-pressed',String(viewer.autoRotate));});
$('reset').addEventListener('click',restoreView);
$('ar-mode').addEventListener('change',()=>selectMode($('ar-mode').value));
$('copy-diagnostics').addEventListener('click',()=>{const field=$('diagnostic-report');field.value=diagnostics.export();field.hidden=false;field.focus({preventScroll:true});field.select();$('copy-diagnostics').textContent='Relatório pronto para copiar';});
function restoreAfterNative(){if(!document.hidden&&router.nativeReturn()){restoreView();say('Você voltou ao mesmo produto. A abertura nativa não confirma posicionamento.');}}
document.addEventListener('visibilitychange',()=>{if(document.hidden)pauseRotation();else restoreAfterNative();});
window.addEventListener('focus',restoreAfterNative);window.addEventListener('pageshow',restoreAfterNative);
function setHint(text){if(arHint&&!spatial?.active)arHint.textContent=(scaleMode==='free'?'Exploração livre: tamanho ilustrativo. ':'')+text;}
function updateScaleText(){
 const width=Math.round((product?.physical.widthM??.2)*100);
 $('scale-help').textContent=scaleMode==='real'?`Escala bloqueada em AR. Referência de ${width} cm.`:'O tamanho pode ser ampliado ou reduzido quando o visualizador permitir. Não representa necessariamente o tamanho real.';
 $('plate-controls').hidden=scaleMode!=='plate';
 for(const option of $('ar-mode').options)option.disabled=scaleMode==='plate'&&option.value!=='webxr';
 if(scaleMode==='plate'){const f=scaleFactor();$('plate-result').textContent=`Conjunto virtual: ${(product.physical.widthM*f*100).toLocaleString('pt-BR',{maximumFractionDigits:1})} × ${((scaleGeometry().depthM||product.physical.widthM)*f*100).toLocaleString('pt-BR',{maximumFractionDigits:1})} cm. Escala ilustrativa; não há reconhecimento automático do prato.`;$('scale-help').textContent='Ajuste assistido pela medida informada. Requer WebXR; use Tamanho real ou Exploração livre nos visualizadores nativos.';}
 if(scaleMode==='plate'&&!validPlate())$('plate-result').textContent='Informe um diâmetro entre 10 e 50 cm, em passos de 0,5 cm.';
 $('return-real').hidden=scaleMode==='real';
 for(const radio of document.querySelectorAll('[name=scale-mode]'))radio.checked=radio.value===scaleMode;
}
function setScale(mode){
 if(router.locked){updateScaleText();return;}router.cancel('scale-changed');watchdog.stop();
 if(!['real','free','plate'].includes(mode))return;
 if(mode==='plate'&&scaleMode!=='plate'){platePreviousARMode=$('ar-mode').value;$('ar-mode').value='webxr';}
 if(mode!=='plate'&&scaleMode==='plate')$('ar-mode').value=platePreviousARMode;
 scaleMode=mode;diagnostics.data.scaleMode=mode;diagnostics.event('scale-selected',{mode});updateScaleText();
 if(spatial&&!spatial.renderer)spatial.configure(scaleMode,scaleFactor());
 configureViewer();updateAR();
}
for(const input of [$('plate-diameter'),$('plate-coverage')])input.addEventListener('input',()=>{if(router.locked)return;if(!validPlate()){$('plate-result').textContent='Informe um diâmetro entre 10 e 50 cm, em passos de 0,5 cm.';updateAR();return;}setScale(scaleMode);});
for(const radio of document.querySelectorAll('[name=scale-mode]'))radio.addEventListener('change',()=>setScale(radio.value));
$('return-real').addEventListener('click',()=>{setScale('real');restoreView();say('Tamanho real selecionado. Inicie uma nova sessão e posicione o alimento novamente.');});
function dispose(){
 router.cancel('product-disposed');watchdog.stop();clearTimeout(permissionNotice);spatial=undefined;
 generation++;controller?.abort();clearTimeout(timeout);pauseRotation();if(viewer){viewer.src=null;viewer.remove();viewer=undefined;}releaseModelURL();
 ready=false;loading=false;arActive=false;nativePending=false;launchBusy=false;onLock(false);diagnostics.event('viewer-released',{modelCacheSize:0});
}
function selectProduct(p,event){
 if(router.locked)return false;const wasPlate=scaleMode==='plate';dispose();product=p;autoWebXRFailed=false;attempts=0;scaleMode='real';diagnostics.data.productId=p.id;diagnostics.data.scaleMode='real';diagnostics.data.observedMode=null;diagnostics.data.modeEvidence=null;diagnostics.data.firstRenderMs=null;diagnostics.data.tracking='not-measured';diagnostics.data.spatial=null;for(const id of ['diag-spatial','diag-anchor','diag-cadence'])$(id).textContent='Não medido';
 $('diag-load').textContent='Ainda não carregado';$('diag-mode').textContent='Nenhuma sessão iniciada';$('diag-tracking').textContent='Não medido';$('diagnostic-report').hidden=true;
 diagnostics.event('product-selected',{id:p.id});stage.classList.remove('viewer-ready');stage.setAttribute('aria-busy','false');$('viewer-controls').hidden=true;$('start-panel').hidden=false;progress.hidden=true;
 loadButton.hidden=p.status!=='ready';loadButton.disabled=false;loadButton.textContent='Explorar em 3D';$('download-label').textContent=p.status==='ready'?'Escolha como explorar':'Fotografia disponível. Modelo 3D pendente de digitalização.';
 for(const option of $('ar-mode').options)option.disabled=false;
 if(wasPlate)$('ar-mode').value=platePreviousARMode;
 rescueMessage='';$('ar-rescue').hidden=true;sessionStartedAt=null;launchStartedAt=null;diagnostics.data.firstPlacementHitMs=null;diagnostics.data.placementTiming=null;$('diag-placement').textContent='Não medido';
 updateScaleText();updateAR();
 if(p.status==='ready'){say('Fotografia disponível. Escolha Explorar em 3D ou Ver na minha mesa.');$('interaction-hint').textContent='3D interativo · realidade aumentada automática';}else{say('Veja a fotografia. A realidade aumentada ainda não está disponível para este produto.');$('interaction-hint').textContent='Fotografia ilustrativa · 3D ainda indisponível';$('scale-help').textContent='Dimensão planejada; modelo ainda não calibrado.';}
 prepareWebXR();
 return true;
}
function verifyCompatibility(){router.setAvailability('checking','probe-requested');const token=++probeSequence;capability=currentSignals();updateAR();return probeWebXR(capability).then(result=>{if(token!==probeSequence)return;capability=result;router.setAvailability(decision().mode==='scene-viewer'?'native-candidate':decision().mode,result.webxrEvidence);configureViewer();updateAR();prepareWebXR();if(ready)refreshAR(generation);});}
$('recheck-ar').addEventListener('click',verifyCompatibility);verifyCompatibility();
return {selectProduct,dispose,canLeave:()=>!router.locked,restoreSelection(scale='real',fallback=false){setScale(scale==='free'?'free':'real');if(fallback)showRescue('O visualizador retornou ao cardápio. A foto permanece disponível; explore em 3D ou tente outra rota.');}};
}

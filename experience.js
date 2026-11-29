import {currentSignals,probeWebXR,chooseAR,sceneViewerURL,quickLookURL} from './ar-compatibility.js?v=0.3.4';
import {arWatchdog} from './ar-watchdog.js?v=0.3.4';
import {plateScale} from './ar-spatial.js?v=0.3.4';
import {installSpatialUI} from './spatial-ui.js?v=0.3.4';
import {CAMERA,cameraFor,A11Y_PT,applyARMode,restoreCamera,localDiagnostics,observeNativeLaunch} from './viewer-policy.js?v=0.3.4';
import {assetPath} from './asset-policy.js?v=0.3.4';
export function createExperience(onLock=()=>{}){
const $=id=>document.getElementById(id);
const stage=$('stage'),loadButton=$('load-model'),arButton=$('launch-ar'),status=$('status'),progress=$('download-progress');
const diagnostics=localDiagnostics();
let scaleMode='real',spatial,platePreviousARMode='auto',capability=currentSignals(),nativeLink,modelBlobURL,sessionStartedAt=null,rescueMessage='',permissionNotice;
diagnostics.data.compatibility={...capability};
const decision=()=>{
 const selected=chooseAR(capability,$('ar-mode').value,scaleMode);
 if(selected.mode==='webxr'&&$('ar-mode').value==='auto'&&capability.os==='android'&&ready&&viewer&&!viewer.canActivateAR&&!capability.nativeFailed)return {mode:'scene-viewer',reason:'webxr-not-activatable-native-fallback'};
 return selected;
};
function validPlate(){return $('plate-diameter').checkValidity()&&$('plate-diameter').value!==''&&$('plate-coverage').checkValidity();}
function scaleGeometry(){const measured=ready&&viewer?.getDimensions();return {...product.physical,depthM:measured?.z??product.physical.depthM};}
function scaleFactor(){return scaleMode==='plate'&&validPlate()?plateScale(scaleGeometry(),$('plate-diameter').value,$('plate-coverage').value):1;}
let viewer,ready=false,loading=false,enginePromise,engineFailed=false,generation=0,attempts=0,timeout,controller,product,loadStarted=0,arActive=false,nativePending=false,launchBusy=false,arHint,keyboardInitiated=false;
const say=(message,state='normal')=>{status.textContent=message;status.dataset.state=state;};
const pauseRotation=()=>{if(viewer)viewer.autoRotate=false;$('spin').setAttribute('aria-pressed','false');};

function engine(){
  if(!enginePromise){
    const probe=document.createElement('canvas'),gl=probe.getContext('webgl2');
    if(!gl)throw Error('webgl-unavailable');gl.getExtension('WEBGL_lose_context')?.loseContext();
    enginePromise=import('./vendor/model-viewer-ot-v033.min.js').then(async()=>{await customElements.whenDefined('model-viewer');customElements.get('model-viewer').modelCacheSize=0;});
    enginePromise.catch(()=>{engineFailed=true;});
  }return enginePromise;
}
function configureViewer(){if(!viewer||!product)return;applyARMode(viewer,'webxr',assetPath(product.assets.usdz,'.usdz'),scaleMode);}
function updateAR(){
  const locked=arActive||nativePending||launchBusy;onLock(locked);
  $('scale-controls').disabled=locked||!product;$('ar-mode').disabled=locked;
  document.querySelector('[name=scale-mode][value=plate]').disabled=locked||!ready||capability.webxr!==true;
  const choice=decision(),native=['scene-viewer','quick-look'].includes(choice.mode),checking=choice.mode==='checking',sceneSelected=choice.mode==='scene-viewer';
  const sceneLink=$('launch-scene-viewer');
  arButton.hidden=sceneSelected;sceneLink.hidden=!sceneSelected;
  if(sceneSelected&&product&&scaleMode!=='plate')sceneLink.href=sceneViewerURL(product,assetPath(product.assets.glb,'.glb'),scaleMode);
  else sceneLink.removeAttribute('href');
  const disabled=!product||locked||!capability.secure||checking||(!native&&!(choice.mode==='webxr'&&ready&&viewer?.canActivateAR))||(scaleMode==='plate'&&!validPlate());
  arButton.disabled=disabled;
  sceneLink.setAttribute('aria-disabled',String(!sceneSelected||locked||!product||!capability.secure));
  sceneLink.tabIndex=sceneSelected&&!locked?0:-1;
  $('browser-guide').hidden=!capability.embedded;
  $('compatibility-status').textContent=capability.embedded?'Navegador interno provável. Abra este link no Chrome ou Edge (Android), ou no Safari (iPhone). O 3D continua disponível.':checking?'Verificando a melhor opção de realidade aumentada. O 3D já está disponível.':choice.mode==='scene-viewer'?'Android: visualizador nativo pronto para abrir.':choice.mode==='quick-look'?'iPhone/iPad: visualizador nativo disponível neste navegador.':choice.mode==='webxr'?'AR no navegador disponível. Posicione primeiro; a estabilização vem em seguida.':capability.webxr===null?(capability.webxrEvidence==='probe-timeout'?'Não foi possível confirmar a AR a tempo. Continue no 3D ou tente o visualizador Android.':'Verificando a opção de AR. Você já pode explorar em 3D.'):'AR não confirmada neste navegador. Explore o alimento em 3D.';
  $('ar-help').textContent=!capability.secure?'A AR precisa de HTTPS. O 3D continua disponível.':arActive?'Aponte para uma mesa iluminada e com textura. Use Voltar ao 3D se o alimento não aparecer.':nativePending?'Visualizador chamado. Se não aparecer, volte e continue no 3D.':checking?'Aguarde um instante enquanto verificamos a melhor opção.':sceneSelected?'Toque para abrir o visualizador do Android. Se não iniciar, volte e escolha AR no navegador.':choice.mode==='quick-look'?'Toque para abrir a visualização em realidade aumentada da Apple.':capability.embedded?'Use o menu do aplicativo para abrir no navegador; você pode copiar o link abaixo.':choice.mode==='webxr'?'Permita a câmera e aponte para uma mesa fosca.':'O 3D interativo permanece disponível, mesmo sem AR.';
  $('try-native').hidden=capability.os!=='android'||capability.embedded||scaleMode==='plate'||sceneSelected;
  $('try-webxr').hidden=capability.webxr!==true||capability.embedded||choice.mode==='webxr';
  $('diag-compatibility').textContent=`${capability.os}; WebXR ${capability.webxr===null?'não confirmado':capability.webxr?'confirmado pela API':'indisponível'}; nativo: confirmação no aparelho`;
  diagnostics.data.compatibility={...capability};diagnostics.data.recommendedMode=choice.mode;diagnostics.data.selectionReason=choice.reason;
}
function showRescue(message){rescueMessage=message;$('ar-rescue').hidden=false;$('ar-rescue-message').textContent=message;updateAR();}
async function exitTo3D(message='Você voltou ao 3D. Pode tentar outra opção de AR.'){
  watchdog.stop();clearTimeout(permissionNotice);rescueMessage=message;
  if(arActive||spatial?.preparedSession){try{const ended=await spatial?.endSession();if(ended===false&&arActive){showRescue('Use Sair da AR para fechar a câmera e voltar ao 3D.');return;}}catch{showRescue('Não foi possível encerrar automaticamente. Toque em Sair da AR.');return;}}
  arActive=false;nativePending=false;launchBusy=false;restoreView();showRescue(message);say(message);if(!ready&&!loading)loadModel();
}
const watchdog=arWatchdog({onSlow(){diagnostics.event('ar-placement-over-5s');spatial?.emit({placementDelayed:true});showRescue('Ainda procurando a mesa. Aponte ao lado do prato, evite reflexos ou volte ao 3D para tentar outro visualizador.');},onTimeout(){diagnostics.event('ar-placement-timeout');exitTo3D('A AR não encontrou uma posição confiável em 15 segundos. Continue no 3D ou selecione outro visualizador.');}});
function refreshAR(current,remaining=16){
  if(current!==generation||!ready)return;updateAR();
  if(arButton.disabled&&!arActive&&!nativePending&&remaining>0)setTimeout(()=>refreshAR(current,remaining-1),400);
}
function restoreView(){if(!viewer||!ready||arActive||nativePending||launchBusy)return;pauseRotation();restoreCamera(viewer,cameraFor(product));diagnostics.event('3d-view-restored');}
function fail(message){
  launchBusy=false;
  generation++;clearTimeout(timeout);controller?.abort();pauseRotation();if(viewer){viewer.src=null;viewer.remove();}releaseModelURL();viewer=undefined;ready=false;loading=false;arActive=false;nativePending=false;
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
  v.addEventListener('ar-status',e=>{
    if(current!==generation)return;
    const value=e.detail.status;diagnostics.event('ar-status',{status:value});
    if(value==='session-started'){
      if(spatial?.sessionEnded)return;arActive=true;nativePending=false;pauseRotation();watchdog.start();diagnostics.observed('webxr','model-viewer-session-started');
      setHint('Mova o celular devagar e procure a mesa.');say('Sessão WebXR iniciada. Procure uma superfície horizontal.');
    }else if(value==='object-placed'){watchdog.visible();diagnostics.data.firstPlacementHitMs=sessionStartedAt===null?null:Math.round(performance.now()-sessionStartedAt);$('diag-placement').textContent=diagnostics.data.firstPlacementHitMs===null?'Hit reportado; início não medido':`${diagnostics.data.firstPlacementHitMs} ms até o hit (não mede deriva)`;setHint('Alimento posicionado. Observe a estabilidade sem arrastar o objeto.');say(`Alimento posicionado. Referência: ${Math.round(product.physical.widthM*100)} cm. Confira com uma régua no modo Tamanho real.`);}
    else if(value==='not-presenting'){watchdog.stop();clearTimeout(permissionNotice);arActive=false;nativePending=false;requestAnimationFrame(()=>{if(current!==generation)return;restoreView();updateAR();});say('Você voltou ao 3D. A vista inicial foi restaurada.');}
    else if(value==='failed'){watchdog.stop();clearTimeout(permissionNotice);arActive=false;nativePending=false;updateAR();showRescue('A AR não iniciou. Continue no 3D ou selecione outro visualizador.');say('A realidade aumentada não iniciou. Continue no 3D ou teste outro modo.','error');}
    updateAR();
  });
  v.addEventListener('ot-ar-opened',()=>{if(current!==generation)return;sessionStartedAt=performance.now();clearTimeout(permissionNotice);arActive=true;watchdog.start();diagnostics.observed('webxr','xr-session-granted');updateAR();});
  v.addEventListener('ot-ar-ended',()=>{if(current!==generation)return;watchdog.stop();clearTimeout(permissionNotice);arActive=false;nativePending=false;launchBusy=false;updateAR();if(rescueMessage)showRescue(rescueMessage);});
  v.addEventListener('ot-ar-spatial',e=>{if(current!==generation||!arActive)return;if(['lost','anchor-lost','hit-test-unavailable'].includes(e.detail.state))watchdog.start();else if(spatial?.placed&&spatial?.scene?.visible&&['locked','moving'].includes(e.detail.state))watchdog.visible();});
  v.addEventListener('ar-tracking',e=>{
    if(current!==generation)return;diagnostics.setTracking(e.detail.status);
    if(!spatial?.active)setHint(e.detail.status==='not-tracking'?'Rastreamento instável. Pare e aponte para uma superfície iluminada e com textura.':'Rastreamento recuperado. Confira a posição antes de medir.');
  });
}
async function loadModel(event){
  if(!product||product.status!=='ready')return;if(loading)return;if(engineFailed){location.reload();return;}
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
    spatial=installSpatialUI(v,product,{mode:scaleMode,factor:scaleFactor(),hint:arHint,diagnostics,onExit:()=>exitTo3D(),onNative:()=>exitTo3D('Selecione o visualizador do Android abaixo e toque em Ver na minha mesa. A abertura precisa de um novo toque.').then(()=>selectMode('scene-viewer')),nativeAvailable:()=>capability.os==='android'&&!capability.embedded});
    const exit=document.createElement('button');exit.type='button';exit.slot='exit-webxr-ar-button';exit.className='exit-ar';exit.textContent='Sair da AR';exit.setAttribute('aria-label','Sair da realidade aumentada');v.append(exit);
    v.addEventListener('pointerdown',pauseRotation);
    v.addEventListener('progress',e=>{if(current!==generation||ready)return;const value=e.detail.totalProgress;if(Number.isFinite(value)){progress.max=1;progress.value=value;}else progress.removeAttribute('value');$('download-label').textContent='Preparando o alimento em 3D';});
    v.addEventListener('render-scale',e=>{if(current===generation)diagnostics.setRender(e.detail);});
    v.addEventListener('error',()=>{if(current===generation)fail('Não foi possível exibir o 3D. A fotografia continua disponível. Tente novamente.');});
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
 const choice=decision();if(!product||!capability.secure||arActive||nativePending||launchBusy)return;
 if(choice.mode==='scene-viewer'){event?.preventDefault();showRescue('Visualizador Android selecionado. Use o botão Ver na minha mesa para abrir.');return;}
 if(choice.mode==='quick-look'){
  nativeLink?.remove();nativeLink=document.createElement('a');nativeLink.hidden=true;nativeLink.rel='ar';nativeLink.href=quickLookURL(assetPath(product.assets.usdz,'.usdz'),scaleMode);
  const image=document.createElement('img');image.src=assetPath(product.assets.poster,'.webp');nativeLink.append(image);
  document.body.append(nativeLink);pauseRotation();nativePending=true;diagnostics.nativeAnchor(nativeLink);diagnostics.event('quick-look-launch',{threeDReady:ready});updateAR();
  try{nativeLink.click();}catch{nativePending=false;showRescue('O visualizador não abriu. Continue no 3D.');}
  const current=generation;setTimeout(()=>{if(current===generation&&nativePending&&!document.hidden){nativePending=false;showRescue('Não recebemos confirmação de abertura. Continue no 3D e tente novamente.');diagnostics.event('quick-look-handoff-not-confirmed');}},6000);return;
 }
 if(choice.mode!=='webxr'||!ready||!viewer?.canActivateAR){event?.preventDefault();updateAR();showRescue('Continue no 3D ou abra o link em um navegador compatível.');return;}
 event?.preventDefault();spatial?.configure(scaleMode,scaleFactor());pauseRotation();launchBusy=true;rescueMessage='';$('ar-rescue').hidden=true;updateAR();const current=generation;
 permissionNotice=setTimeout(()=>{if(current===generation&&launchBusy&&!arActive)showRescue('Confira a permissão de câmera. Você pode cancelar a solicitação e continuar no 3D.');},10000);
 observeNativeLaunch(()=>viewer.activateAR(),a=>diagnostics.nativeAnchor(a)).catch(()=>{watchdog.stop();clearTimeout(permissionNotice);nativePending=false;arActive=false;showRescue('A sessão de AR não iniciou. O 3D continua disponível.');}).finally(()=>{launchBusy=false;updateAR();});
}
arButton.addEventListener('click',launchAR);
$('launch-scene-viewer').addEventListener('click',event=>{
 const link=event.currentTarget;
 if(!product||!capability.secure||arActive||nativePending||launchBusy||decision().mode!=='scene-viewer'){event.preventDefault();return;}
 pauseRotation();nativePending=true;diagnostics.nativeAnchor(link);diagnostics.event('scene-viewer-direct-user-link',{threeDReady:ready});updateAR();
 const current=generation;
 setTimeout(()=>{if(current===generation&&nativePending&&!document.hidden){nativePending=false;capability.nativeFailed=true;configureViewer();showRescue('O visualizador Android não abriu. Tente AR no navegador ou continue no 3D.');diagnostics.event('scene-viewer-handoff-not-confirmed');}},6500);
});
function selectMode(mode){if(arActive||nativePending||launchBusy)return;$('ar-mode').value=mode;diagnostics.data.requestedMode=mode;diagnostics.event('ar-mode-selected',{mode});configureViewer();refreshAR(generation);}
$('continue-3d').addEventListener('click',()=>exitTo3D('Continue no 3D. Use Girar, Giro automático e Restaurar.'));
$('try-native').addEventListener('click',()=>{if(arActive)return;if(scaleMode==='plate')setScale('real');selectMode('scene-viewer');showRescue('Visualizador Android selecionado. Toque em Ver na minha mesa para abrir.');});
$('try-webxr').addEventListener('click',()=>{if(arActive)return;selectMode('webxr');say('AR no navegador selecionada. Toque em Ver na minha mesa quando estiver disponível.');});
$('copy-browser-link').addEventListener('click',async()=>{const url=new URL('./',document.baseURI).href;const field=$('browser-link');field.value=url;field.hidden=false;try{await navigator.clipboard.writeText(url);$('copy-link-status').textContent='Link copiado. Cole no Chrome/Edge ou no Safari.';}catch{field.focus();field.select();$('copy-link-status').textContent='Link selecionado. Copie e cole no navegador do aparelho.';}});
$('rotate').addEventListener('click',()=>{if(!ready||arActive)return;pauseRotation();const orbit=viewer.getCameraOrbit();viewer.cameraOrbit=`${orbit.theta+Math.PI/2}rad ${orbit.phi}rad ${orbit.radius}m`;});
$('spin').addEventListener('click',()=>{if(!ready||arActive)return;viewer.autoRotate=!viewer.autoRotate;$('spin').setAttribute('aria-pressed',String(viewer.autoRotate));});
$('reset').addEventListener('click',restoreView);
$('ar-mode').addEventListener('change',()=>selectMode($('ar-mode').value));
$('copy-diagnostics').addEventListener('click',()=>{const field=$('diagnostic-report');field.value=diagnostics.export();field.hidden=false;field.focus({preventScroll:true});field.select();$('copy-diagnostics').textContent='Relatório pronto para copiar';});
function restoreAfterNative(){if(!document.hidden&&nativePending){nativePending=false;restoreView();updateAR();diagnostics.event('returned-from-native-handoff');}}
document.addEventListener('visibilitychange',()=>{if(document.hidden){pauseRotation();if(nativePending)clearTimeout(timeout);}else{restoreAfterNative();if(loading)armLoadTimeout(generation);}});
window.addEventListener('focus',restoreAfterNative);
window.addEventListener('pageshow',()=>{if(ready&&!arActive){restoreView();updateAR();}});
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
 if(arActive||nativePending||launchBusy){updateScaleText();return;}
 if(!['real','free','plate'].includes(mode))return;
 if(mode==='plate'&&scaleMode!=='plate'){platePreviousARMode=$('ar-mode').value;$('ar-mode').value='webxr';}
 if(mode!=='plate'&&scaleMode==='plate')$('ar-mode').value=platePreviousARMode;
 scaleMode=mode;diagnostics.data.scaleMode=mode;diagnostics.event('scale-selected',{mode});updateScaleText();
 if(spatial&&!spatial.renderer)spatial.configure(scaleMode,scaleFactor());
 if(viewer&&product?.status==='ready'){configureViewer();arButton.disabled=true;setTimeout(()=>refreshAR(generation),150);}
}
for(const input of [$('plate-diameter'),$('plate-coverage')])input.addEventListener('input',()=>{if(arActive||nativePending||launchBusy)return;if(!validPlate()){$('plate-result').textContent='Informe um diâmetro entre 10 e 50 cm, em passos de 0,5 cm.';updateAR();return;}setScale(scaleMode);});
for(const radio of document.querySelectorAll('[name=scale-mode]'))radio.addEventListener('change',()=>setScale(radio.value));
$('return-real').addEventListener('click',()=>{setScale('real');restoreView();say('Tamanho real selecionado. Inicie uma nova sessão e posicione o alimento novamente.');});
function dispose(){
 watchdog.stop();clearTimeout(permissionNotice);nativeLink?.remove();spatial?.disconnect();spatial=undefined;
 generation++;controller?.abort();clearTimeout(timeout);pauseRotation();if(viewer){viewer.src=null;viewer.remove();viewer=undefined;}releaseModelURL();
 ready=false;loading=false;arActive=false;nativePending=false;launchBusy=false;onLock(false);diagnostics.event('viewer-released',{modelCacheSize:0});
}
function selectProduct(p,event){
 if(arActive||nativePending||launchBusy)return false;const wasPlate=scaleMode==='plate';dispose();product=p;attempts=0;scaleMode='real';diagnostics.data.productId=p.id;diagnostics.data.scaleMode='real';diagnostics.data.observedMode=null;diagnostics.data.modeEvidence=null;diagnostics.data.firstRenderMs=null;diagnostics.data.tracking='not-measured';diagnostics.data.spatial=null;for(const id of ['diag-spatial','diag-anchor','diag-cadence'])$(id).textContent='Não medido';
 $('diag-load').textContent='Ainda não carregado';$('diag-mode').textContent='Nenhuma sessão iniciada';$('diag-tracking').textContent='Não medido';$('diagnostic-report').hidden=true;
 diagnostics.event('product-selected',{id:p.id});stage.classList.remove('viewer-ready');stage.setAttribute('aria-busy','false');$('viewer-controls').hidden=true;$('start-panel').hidden=false;progress.hidden=true;
 loadButton.hidden=p.status!=='ready';loadButton.disabled=false;loadButton.textContent='Explorar em 3D';$('download-label').textContent=p.status==='ready'?'Preparando a experiência':'Fotografia disponível. Modelo 3D pendente de digitalização.';
 for(const option of $('ar-mode').options)option.disabled=false;
 if(wasPlate)$('ar-mode').value=platePreviousARMode;
 rescueMessage='';$('ar-rescue').hidden=true;sessionStartedAt=null;$('diag-placement').textContent='Não medido';
 updateScaleText();updateAR();
 if(p.status==='ready')loadModel(event);else{say('Veja a fotografia. A realidade aumentada ainda não está disponível para este produto.');$('interaction-hint').textContent='Fotografia ilustrativa · 3D ainda indisponível';$('scale-help').textContent='Dimensão planejada; modelo ainda não calibrado.';}
 return true;
}
function verifyCompatibility(){const initial=currentSignals();capability={...initial,nativeFailed:capability.nativeFailed};updateAR();return probeWebXR(capability).then(result=>{capability={...result,nativeFailed:capability.nativeFailed};configureViewer();updateAR();if(ready)refreshAR(generation);});}
$('recheck-ar').addEventListener('click',verifyCompatibility);verifyCompatibility();
return {selectProduct,dispose,canLeave:()=>!arActive&&!nativePending&&!launchBusy,nativeFallback(){capability.nativeFailed=true;configureViewer();showRescue('A AR nativa não ficou disponível. Continue neste 3D ou selecione AR no navegador.');}};
}

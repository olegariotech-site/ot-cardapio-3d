import {SpatialSession} from './ar-spatial.js?v=0.4.0-alpha.1';
export function installSpatialUI(viewer,product,{mode,factor,hint,diagnostics,onExit,onNative,nativeAvailable=()=>false}){
 const controller=new SpatialSession(viewer,{mode,factor});viewer.otSpatialController=controller;
 const panel=document.createElement('section');panel.className='xr-panel';panel.hidden=true;panel.setAttribute('aria-label','Controles espaciais da realidade aumentada');const header=document.createElement('div');header.className='xr-header';header.setAttribute('role','status');header.textContent='Preparando · '+Math.round(product.physical.widthM*100)+' cm';panel.append(header);const body=document.createElement('div');body.className='xr-body';body.append(hint);panel.append(body);
 const actions=document.createElement('div');actions.className='xr-actions';
 const button=(id,text,fn)=>{const b=document.createElement('button');b.type='button';b.id=id;b.textContent=text;b.addEventListener('click',fn);actions.append(b);return b;};
 const lock=button('xr-lock','Desbloquear gestos',()=>controller.setLocked(!controller.locked));
 const reposition=button('xr-reposition','Reposicionar',()=>controller.beginPlacement());
 const reset=button('xr-reset-scale','Restaurar dimensões',()=>controller.restoreDimensions());
 const exit3D=button('xr-back-3d','Voltar ao 3D',()=>onExit?.());
 const native=button('xr-use-native','Usar visualizador do Android',()=>onNative?.());native.hidden=!nativeAvailable();
 const extra=document.createElement('details');extra.className='xr-extra';const summary=document.createElement('summary');summary.textContent='Mais opções';extra.append(summary);const extraActions=document.createElement('div');extraActions.className='xr-actions';extraActions.append(reset,exit3D,native);extra.append(extraActions);reset.hidden=mode==='real';body.append(actions,extra);
 const label=document.createElement('label');label.className='xr-scale';label.hidden=mode==='real';label.textContent='Escala ilustrativa';
 const range=document.createElement('input');range.id='xr-scale';range.type='range';range.min='.25';range.max='4';range.step='.01';range.value=String(factor);range.setAttribute('aria-label','Ajustar escala ilustrativa em AR');range.addEventListener('input',()=>controller.setFactor(range.value));
 const output=document.createElement('output');label.append(range,output);extra.append(label);viewer.append(panel);
 function update(detail){
  header.textContent=({searching:'Procurando mesa',locked:'Posicionado',moving:'Gestos livres',lost:'Recuperando posição','anchor-lost':'Recuperando posição','hit-test-unavailable':'Tente outra rota',idle:'Preparando'})[detail.state]+' · '+Math.round(product.physical.widthM*detail.factor*100)+' cm';
  native.hidden=!nativeAvailable();
  reset.hidden=detail.mode==='real';label.hidden=detail.mode==='real';
  diagnostics.data.spatial={...detail};diagnostics.event('spatial-status',detail);
  document.getElementById('diag-spatial').textContent=detail.state;
  document.getElementById('diag-anchor').textContent=({tracked:'Âncora XR acompanhada',created:'Âncora XR criada; aguardando pose',unavailable:'Indisponível nesta sessão',released:'Liberada para movimentar',pending:'Solicitando âncora','not-requested':'Ainda não solicitada','pose-unavailable':'Âncora sem pose válida no momento',ended:'Sessão encerrada; âncora liberada'})[detail.anchor]||detail.anchor;
  if(detail.xrCallbackHz!==undefined)document.getElementById('diag-cadence').textContent=`${detail.xrCallbackHz} callbacks XR/s; não equivale a FPS da GPU`;
  const problem=['lost','anchor-lost'].includes(detail.state),placed=controller.placed&&detail.state!=='searching';
  lock.disabled=!placed||problem||detail.gestures!=='available';reposition.disabled=!controller.active;reset.disabled=!placed||problem;range.disabled=!placed||problem;
  lock.textContent=detail.locked?'Desbloquear gestos':'Fixar posição';lock.setAttribute('aria-pressed',String(detail.locked));
  if(detail.gestures==='unavailable')lock.textContent='Gestos indisponíveis';
  range.value=String(detail.factor);output.textContent=`${Math.round(product.physical.widthM*detail.factor*1000)/10} cm de largura · ${Math.round(detail.factor*100)}%`;
  const prefix=detail.mode==='real'?'':detail.mode==='plate'?'Ajuste ao prato: escala ilustrativa. ':'Exploração livre: escala ilustrativa. ';
  const messages={
   searching:detail.placementDelayed?'Afaste um pouco o celular e enquadre a mesa ao redor do prato. Mova devagar para os lados.':'Enquadre a mesa ao redor do prato e mova o celular devagar.',
   locked:detail.anchor==='tracked'?'Alimento posicionado. Gestos bloqueados para manter a posição.':detail.anchor==='unavailable'?'Alimento posicionado. O rastreamento auxiliar não está disponível; use Reposicionar se necessário.':'Alimento posicionado. Aguarde a estabilização ou use Reposicionar.',
   moving:'Gestos liberados. Arraste para mover ou gire; depois toque em Fixar posição.',
   lost:'Posição ocultada por perda de rastreamento. Pare e aponte para uma área iluminada e com textura. Sem âncora, use Reposicionar.',
   'anchor-lost':'Âncora temporariamente não localizada. O alimento ficará oculto até a recuperação ou um novo posicionamento.',
   'hit-test-unavailable':'O hit test não ficou disponível. Saia da AR e tente novamente ou compare com Scene Viewer.',
   'unsupported-interaction':'Controles espaciais OT indisponíveis neste tipo de sessão.'
  };
  if(detail.placementDelayed&&!messages[detail.state])hint.textContent='A mesa ainda não foi encontrada. Use Voltar ao 3D e tente outro visualizador.';
  if(messages[detail.state])hint.textContent=prefix+messages[detail.state]+(detail.recovered?' Rastreamento recuperado: confira a posição antes de medir.':'');
 }
 viewer.addEventListener('ot-ar-spatial',event=>update(event.detail));
 viewer.addEventListener('ot-ar-opened',()=>{viewer.dataset.otSession='open';panel.hidden=false;hint.textContent='Enquadre a mesa e as bordas do prato. Mova o celular devagar.';lock.disabled=true;reposition.disabled=true;range.disabled=true;reset.disabled=true;});
 viewer.addEventListener('ot-ar-ended',()=>{delete viewer.dataset.otSession;panel.hidden=true;});
 viewer.addEventListener('ar-status',event=>{panel.hidden=!controller.active||!['session-started','object-placed'].includes(event.detail.status);});
 return controller;
}

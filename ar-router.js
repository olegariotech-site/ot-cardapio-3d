// Session orchestration only. Native handoff is never proof of AR success.
export class ARRouter {
  // Browser timers require the Window receiver. Do not store bare native functions as methods.
  constructor({onChange=()=>{},schedule=(fn,ms)=>globalThis.setTimeout(fn,ms),cancel=id=>globalThis.clearTimeout(id)}={}) {
    this.onChange=onChange;this.schedule=schedule;this.cancelTimer=cancel;
    this.availability={state:'checking',evidence:'not-probed'};this.sequence=0;this.state='available';this.attempt=null;this.timers=new Set();
  }
  setAvailability(state,evidence){this.availability={state,evidence};this.onChange({state:this.state,evidence:'capability-update',attempt:this.attempt});}
  clearTimers(){for(const id of this.timers)this.cancelTimer(id);this.timers.clear();}
  emit(state,evidence){this.state=state;this.onChange({state,evidence,attempt:this.attempt});}
  isCurrent(token){return this.attempt?.token===token;}
  later(token,ms,fn){const id=this.schedule(()=>{this.timers.delete(id);if(this.isCurrent(token))fn();},ms);this.timers.add(id);}
  begin({product,route,scale}){
    if(['opening','preparing','xr-active','closing'].includes(this.state))return null;
    if(!product||!['scene-viewer','quick-look','webxr'].includes(route)||!['real','free','plate'].includes(scale))throw Error('Tentativa inválida');
    this.clearTimers();this.attempt=Object.freeze({token:++this.sequence,product,route,scale});
    this.emit('preparing','user-gesture');return this.attempt.token;
  }
  opening(token){if(!this.isCurrent(token))return false;this.emit('opening','request-issued');
    this.later(token,this.attempt.route==='webxr'?10000:6500,()=>this.emit(this.attempt.route==='webxr'?'recoverable':'native-unconfirmed',this.attempt.route==='webxr'?'permission-still-pending':'handoff-unconfirmed'));
    return true;
  }
  granted(token){if(!this.isCurrent(token)||this.attempt.route!=='webxr'||!['opening','recoverable'].includes(this.state))return false;this.clearTimers();this.emit('xr-active','xr-session-granted');return true;}
  closing(token){if(!this.isCurrent(token))return false;this.clearTimers();this.emit('closing','end-requested');return true;}
  endFailed(token){if(!this.isCurrent(token)||this.state!=='closing')return false;this.emit('xr-active','end-not-confirmed-use-exit');return true;}
  ended(token){if(!this.isCurrent(token))return false;this.clearTimers();this.emit('returned','xr-session-ended');return true;}
  failure(token,evidence){if(!this.isCurrent(token))return false;this.clearTimers();this.emit('recoverable',evidence);return true;}
  nativeReturn(){if(this.attempt?.route==='webxr'||!['opening','native-unconfirmed'].includes(this.state))return false;this.clearTimers();this.emit('returned','focus-or-visibility-return-not-ar-proof');return true;}
  cancel(reason='user-cancelled'){this.clearTimers();this.attempt=null;this.sequence++;this.emit('cancelled',reason);}
  get locked(){return ['xr-active','closing'].includes(this.state);}
  get pending(){return ['preparing','opening'].includes(this.state);}
}

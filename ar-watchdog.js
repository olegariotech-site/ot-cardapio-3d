// Wall-clock deadlines work even when no XR pose/hit/frame is delivered.
export function arWatchdog({onSlow,onTimeout,slowMs=5000,timeoutMs=15000,schedule=setTimeout,cancel=clearTimeout}={}){
 let slow,deadline,waiting=false;
 const stop=()=>{cancel(slow);cancel(deadline);waiting=false;};
 return {start(){if(waiting)return;waiting=true;slow=schedule(()=>{if(waiting)onSlow?.();},slowMs);deadline=schedule(()=>{if(waiting){stop();onTimeout?.();}},timeoutMs);},visible:stop,stop,get waiting(){return waiting;}};
}

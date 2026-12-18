(() => {
    const endpoint="/analytics/tool/",token=document.querySelector('meta[name="csrf-token"]')?.content||"";
    let activeVisit=null,heartbeatTimer=0,requestQueue=Promise.resolve();
    const makeId=()=>{
        if(window.crypto?.randomUUID)return window.crypto.randomUUID();
        const bytes=window.crypto.getRandomValues(new Uint8Array(16));
        bytes[6]=(bytes[6]&0x0f)|0x40;bytes[8]=(bytes[8]&0x3f)|0x80;
        const hex=Array.from(bytes,(value)=>value.toString(16).padStart(2,"0")).join("");
        return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
    };
    const send=(action,visit=activeVisit)=>{
        if(!visit)return Promise.resolve();
        const body=JSON.stringify({action,tool:visit.tool,session_id:visit.sessionId});
        requestQueue=requestQueue.catch(()=>{}).then(()=>fetch(endpoint,{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json","X-CSRFToken":token},body,keepalive:action==="leave"})).catch(()=>{});
        return requestQueue;
    };
    const endVisit=(beacon=false)=>{
        if(!activeVisit)return;
        const visit=activeVisit;activeVisit=null;window.clearInterval(heartbeatTimer);heartbeatTimer=0;
        if(beacon&&navigator.sendBeacon){
            const payload=new URLSearchParams({action:"leave",tool:visit.tool,session_id:visit.sessionId,csrfmiddlewaretoken:token});
            navigator.sendBeacon(endpoint,payload);
        }else send("leave",visit);
    };
    const startVisit=()=>{
        const root=document.querySelector("main[data-tool-analytics]"),tool=root?.dataset.toolAnalytics;
        if(!tool){endVisit();return;}
        if(activeVisit?.tool===tool)return;
        endVisit();
        activeVisit={tool,sessionId:makeId()};
        send("start");
        if(document.visibilityState==="visible")heartbeatTimer=window.setInterval(()=>send("heartbeat"),30000);
    };
    window.pixaToolAnalytics={download:()=>send("download")};
    document.addEventListener("pixashare:pagechange",startVisit);
    document.addEventListener("visibilitychange",()=>{
        if(document.visibilityState==="hidden"){
            window.clearInterval(heartbeatTimer);heartbeatTimer=0;send("pause");
        }else if(activeVisit){
            send("resume");heartbeatTimer=window.setInterval(()=>send("heartbeat"),30000);
        }
    });
    window.addEventListener("pagehide",()=>endVisit(true));
    startVisit();
})();

let db;
export async function store(method,...args){
    try{
        db??=new Promise((ok,fail)=>{
            const req=indexedDB.open('christmas:'+location.pathname.replace(/index\.html$/,''),1);
            req.onupgradeneeded=()=>req.result.createObjectStore('data');
            req.onsuccess=()=>ok(req.result);req.onerror=()=>fail(req.error);
        });
        const conn=await db;
        return await new Promise((ok,fail)=>{
            const tx=conn.transaction('data',method.startsWith('get')?'readonly':'readwrite');
            const req=tx.objectStore('data')[method](...args);
            tx.oncomplete=()=>ok(req.result);tx.onabort=()=>fail(tx.error);
        });
    }catch(e){
        console.warn(e);window.dispatchEvent(new Event('tree:storage-error'));
    }
}

/* Tepi · service worker sederhana: biar bisa dipasang di layar HP & tetap terbuka saat sinyal jelek */
const V="tepi-staf-v3";const SHELL=["./","./index.html","../config.js","../supabase.js","../tepi-cloud.js","./manifest.webmanifest","./icon-192.png","./icon-512.png"];
self.addEventListener("install",e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()))});
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener("fetch",e=>{const u=new URL(e.request.url);if(e.request.method!=="GET"||u.origin!==location.origin)return;
  e.respondWith(fetch(e.request).then(r=>{const c=r.clone();caches.open(V).then(x=>x.put(e.request,c));return r}).catch(()=>caches.match(e.request).then(r=>r||caches.match("./index.html"))))});
/* Notifikasi pesanan untuk HP staf */
self.addEventListener("push",e=>{let d={};try{d=e.data?e.data.json():{}}catch(_){d={title:"Tepi",body:e.data?e.data.text():""}}
  e.waitUntil(self.registration.showNotification(d.title||"🔔 Pesanan baru",{body:d.body||"",tag:d.tag||"tepi",renotify:true,requireInteraction:true,silent:false,vibrate:[500,200,500,200,900],icon:"icon-192.png",badge:"icon-192.png",data:{url:d.url||"./#admin"}}))});
self.addEventListener("notificationclick",e=>{e.notification.close();const url=new URL((e.notification.data&&e.notification.data.url)||"./#admin",self.registration.scope).href;
  e.waitUntil(clients.matchAll({type:"window",includeUncontrolled:true}).then(async cs=>{
    const c=cs.find(x=>x.url.startsWith(self.registration.scope));
    if(c){try{c.postMessage({tepiGo:url})}catch(_){}try{return await c.focus()}catch(_){}}
    return clients.openWindow(url)}))});

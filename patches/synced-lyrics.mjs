export function transformRendererSyncedLyricsCode(originalCode) {
  let patched = originalCode.replace(/\r\n/g, "\n");

  // 1. Fix YTMusic provider CORS preflight failure (ytmbrowseproxy.zvz.be returns HTTP 525 on OPTIONS)
  //    Route fetchBrowse through synced-lyrics' main-process IPC net.fetch (no CORS preflight + follows 307),
  //    falling back to b-ytmbrowseproxy.zvz.be if IPC isn't bound yet.
  const ytmTarget =
    "PROXIED_ENDPOINT=`https://ytmbrowseproxy.zvz.be/`;fetchNext(e){let t=document.querySelector(`ytmusic-app`);return t?t.networkManager.fetch(`/next?prettyPrint=false`,{videoId:e}):null}fetchBrowse(e){return fetch(this.PROXIED_ENDPOINT+`browse?prettyPrint=false`,{headers:cge,method:`POST`,body:JSON.stringify({browseId:e,context:{client:lge}})}).then(e=>e.json())}";
  const ytmIdx = patched.indexOf(ytmTarget);
  if (ytmIdx === -1) {
    throw new Error(
      "未能定位 renderer 中的 synced-lyrics YTMusic fetchBrowse 注入点（仅保证支持 Pear Desktop 3.12.1）"
    );
  }
  if (patched.indexOf(ytmTarget, ytmIdx + 1) !== -1) {
    throw new Error("renderer 中 synced-lyrics YTMusic fetchBrowse 注入点不唯一");
  }
  const ytmReplacement =
    "PROXIED_ENDPOINT=`https://ytmbrowseproxy.zvz.be/`;fetchNext(e){let t=document.querySelector(`ytmusic-app`);return t?t.networkManager.fetch(`/next?prettyPrint=false`,{videoId:e}):null}async fetchBrowse(e){let t=JSON.stringify({browseId:e,context:{client:lge}}),n={headers:cge,method:`POST`,body:t};if(typeof gNs==`function`){let[r,i]=await gNs(this.PROXIED_ENDPOINT+`browse?prettyPrint=false`,n);if(r>=200&&r<300)return JSON.parse(i);throw Error(`YTMusic browse HTTP ${r}`)}return fetch(`https://b-ytmbrowseproxy.zvz.be/browse?prettyPrint=false`,n).then(r=>r.json())}";
  patched = patched.slice(0, ytmIdx) + ytmReplacement + patched.slice(ytmIdx + ytmTarget.length);

  // 2. Fix LRCLib CJK Traditional/Simplified mismatch (e.g. 周杰倫 vs 周杰伦 scored 0.822 <= 0.9),
  //    parenthesized/feat artist aliases (e.g. "Jay Chou (周杰倫)"), and prefer non-instrumental synced lyrics.
  const lrcTarget =
    "if(l.length===0){if(!y7()?.showLyricsEvenIfInexact)return null;if(o=new URLSearchParams({q:`${t||e}`}),s=`${this.baseUrl}/api/search?${o.toString()}`,c=await fetch(s),!c.ok)throw Error(`bad HTTPStatus(${c.statusText})`);if(l=await c.json(),!Array.isArray(l))throw Error(`Expected an array, instead got ${typeof l}`);if(l.length===0&&t){if(o=new URLSearchParams({q:e}),s=`${this.baseUrl}/api/search?${o.toString()}`,c=await fetch(s),!c.ok)throw Error(`bad HTTPStatus(${c.statusText})`);if(l=await c.json(),!Array.isArray(l))throw Error(`Expected an array, instead got ${typeof l}`)}}let u=[];for(let e of l){let{artistName:t}=e,r=n.split(/[&,]/g).map(e=>e.trim()),i=t.split(/[&,]/g).map(e=>e.trim()),o=[];for(let e of r)for(let t of i)o.push([e.toLowerCase(),t.toLowerCase()]);for(let e of i)for(let t of r)o.push([e.toLowerCase(),t.toLowerCase()]);let s=Math.max(...o.map(([e,t])=>Yp(e,t)));if(s<=.9&&a&&a.length>0){let e=a.filter(e=>e.toLowerCase()!==n.toLowerCase()),t=[];for(let n of e)for(let e of i)t.push([n.toLowerCase(),e.toLowerCase()]);for(let n of i)for(let r of e)t.push([n.toLowerCase(),r.toLowerCase()]);if(t.length>0){let e=Math.max(...t.map(([e,t])=>Yp(e,t)));s=Math.max(s,e)}}s<=.9||u.push(e)}u.sort(({duration:e},{duration:t})=>Math.abs(e-i)-Math.abs(t-i));let d=u[0];if(!d||Math.abs(d.duration-i)>15||d.instrumental)return null;";
  const lrcIdx = patched.indexOf(lrcTarget);
  if (lrcIdx === -1) {
    throw new Error(
      "未能定位 renderer 中的 synced-lyrics LRCLib 匹配注入点（仅保证支持 Pear Desktop 3.12.1）"
    );
  }
  if (patched.indexOf(lrcTarget, lrcIdx + 1) !== -1) {
    throw new Error("renderer 中 synced-lyrics LRCLib 匹配注入点不唯一");
  }
  const lrcReplacement = [
    "let __t2s=e=>{try{return typeof l_e==`function`?l_e(String(e||``)):String(e||``)}catch{return String(e||``)}},",
    "__splitA=e=>{let t=[];for(let r of String(e||``).split(/[&,、/]|(?:\\s+(?:feat\\.?|ft\\.?|x|×|with)\\s+)/gi)){let i=r.trim();if(!i)continue;t.push(i);let a=i.replace(/[（(][^）)]*[）)]/g,` `).trim();a&&a!==i&&t.push(a);for(let o of i.matchAll(/[（(]([^）)]+)[）)]/g)){let s=o[1].trim();s&&t.push(s)}}return[...new Set(t)]},",
    "__maxSim=(e,t)=>{let r=0;for(let i of e)for(let a of t){let o=i.toLowerCase(),s=a.toLowerCase(),c=__t2s(i).toLowerCase(),d=__t2s(a).toLowerCase();r=Math.max(r,Yp(o,s),Yp(s,o),Yp(c,d),Yp(d,c))}return r};",
    "if(l.length===0){let __sn=__t2s(n),__se=__t2s(e);if(__sn!==n||__se!==e){o=new URLSearchParams({artist_name:__sn,track_name:__se}),s=`${this.baseUrl}/api/search?${o.toString()}`,c=await fetch(s);if(!c.ok)throw Error(`bad HTTPStatus(${c.statusText})`);if(l=await c.json(),!Array.isArray(l))throw Error(`Expected an array, instead got ${typeof l}`)}}",
    "if(l.length===0){if(!y7()?.showLyricsEvenIfInexact)return null;if(o=new URLSearchParams({q:`${t||e}`}),s=`${this.baseUrl}/api/search?${o.toString()}`,c=await fetch(s),!c.ok)throw Error(`bad HTTPStatus(${c.statusText})`);if(l=await c.json(),!Array.isArray(l))throw Error(`Expected an array, instead got ${typeof l}`);if(l.length===0&&t){if(o=new URLSearchParams({q:e}),s=`${this.baseUrl}/api/search?${o.toString()}`,c=await fetch(s),!c.ok)throw Error(`bad HTTPStatus(${c.statusText})`);if(l=await c.json(),!Array.isArray(l))throw Error(`Expected an array, instead got ${typeof l}`)}}",
    "let u=[];for(let e of l){let{artistName:t}=e,r=__splitA(n),i=__splitA(t),s=__maxSim(r,i);if(s<=.9&&a&&a.length>0){let e=a.filter(e=>e&&e.toLowerCase()!==n.toLowerCase());e.length>0&&(s=Math.max(s,__maxSim(e.flatMap(__splitA),i)))}s<=.9||u.push(e)}",
    "let __ok=u.filter(e=>Math.abs(e.duration-i)<=15),__nonInst=__ok.filter(e=>!e.instrumental);__nonInst.sort((e,t)=>{let r=(t.syncedLyrics?1:0)-(e.syncedLyrics?1:0);return r!==0?r:Math.abs(e.duration-i)-Math.abs(t.duration-i)});let d=__nonInst[0];if(!d)return null;",
  ].join("");
  patched = patched.slice(0, lrcIdx) + lrcReplacement + patched.slice(lrcIdx + lrcTarget.length);

  // 3. Expose diagnostic marker when synced-lyrics starts
  const startTarget = "gNs=e.ipc.invoke.bind(e.ipc,`synced-lyrics:fetch`),";
  const startIdx = patched.indexOf(startTarget);
  if (startIdx !== -1 && patched.indexOf(startTarget, startIdx + 1) === -1) {
    patched =
      patched.slice(0, startIdx) +
      "gNs=e.ipc.invoke.bind(e.ipc,`synced-lyrics:fetch`),window.__ytmSyncedLyricsPatch={patched:!0,ytmProxyViaIpc:!0,lrcLibT2S:typeof l_e==`function`}," +
      patched.slice(startIdx + startTarget.length);
  }

  return patched;
}

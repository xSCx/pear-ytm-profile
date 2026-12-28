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

  // 3. Fix YTMusic intro placeholder duration (0 -> first line timeInMs, matching LRCLib)
  //    Original sets duration:0 on the synthetic 00:00.00 line, so it can never be "current" during the intro,
  //    causing d (currentLineIndex) to stay stuck on the previous song's line index.
  const ytmIntroTarget =
    "c?.length&&c[0].timeInMs>300&&c.unshift({duration:0,text:``,time:`00:00.00`,timeInMs:0,status:`upcoming`})";
  const ytmIntroIdx = patched.indexOf(ytmIntroTarget);
  if (ytmIntroIdx === -1) {
    throw new Error(
      "未能定位 renderer 中的 synced-lyrics YTMusic 首句占位行注入点（仅保证支持 Pear Desktop 3.12.1）"
    );
  }
  if (patched.indexOf(ytmIntroTarget, ytmIntroIdx + 1) !== -1) {
    throw new Error("renderer 中 synced-lyrics YTMusic 首句占位行注入点不唯一");
  }
  const ytmIntroReplacement =
    "c?.length&&c[0].timeInMs>300&&c.unshift({duration:c[0].timeInMs,text:``,time:`00:00.00`,timeInMs:0,status:`upcoming`})";
  patched =
    patched.slice(0, ytmIntroIdx) +
    ytmIntroReplacement +
    patched.slice(ytmIntroIdx + ytmIntroTarget.length);

  // 4. Fix upstream virtua (_de / bde) permanent scroll-offset drift (`g` leak):
  //    - During smooth scrollToIndex (`b && y === vf`), item-size changes accumulate into `g`,
  //      and `$getItemOffset(i)` returns `n(i) - g`.
  //    - Because `case 1` never sets `v` while `y === vf`, `case 2` (`scrollEnd`) previously checked `v !== hf`
  //      and skipped flushing `g`, permanently leaking `g` across songs (pushing row 0/1 down into middle/bottom).
  //    - Worse, when smooth scrollToIndex is called while already clamped at maxScroll (end of song) or 0,
  //      no DOM `scroll` event fires so `case 2` never runs, leaving `b` & `y === vf` stuck until next track load.
  //    Fix:
  //    (a) Flush `g` whenever `g !== 0` in `case 2` (not only `v !== hf`).
  //    (b) On instant scroll (`!smooth`), clear stale `b` and zero pending `g`/`h` in `case 8`.
  //    (c) Always arm `bde`'s `scrollEnd` timer `b()` in `_scroll` so clamped scrolls still clean up `y`/`b`/`g`.
  const virtuaCase2Target = "case 2:x=8,v!==hf&&(h+=g,g=0,x+=1),v=hf,y=_f,b=null;break;";
  const virtuaCase2Idx = patched.indexOf(virtuaCase2Target);
  if (virtuaCase2Idx === -1) {
    throw new Error(
      "未能定位 renderer 中的 virtua scrollEnd (case 2) 注入点（仅保证支持 Pear Desktop 3.12.1）"
    );
  }
  if (patched.indexOf(virtuaCase2Target, virtuaCase2Idx + 1) !== -1) {
    throw new Error("renderer 中 virtua scrollEnd (case 2) 注入点不唯一");
  }
  const virtuaCase2Replacement = "case 2:x=8,g&&(h+=g,g=0,x+=1),v=hf,y=_f,b=null;break;";
  patched =
    patched.slice(0, virtuaCase2Idx) +
    virtuaCase2Replacement +
    patched.slice(virtuaCase2Idx + virtuaCase2Target.length);

  const virtuaCase8Target = "case 8:y=vf;break;case 9:b=e(r,r+f),x=1";
  const virtuaCase8Idx = patched.indexOf(virtuaCase8Target);
  if (virtuaCase8Idx === -1) {
    throw new Error(
      "未能定位 renderer 中的 virtua manual-scroll (case 8) 注入点（仅保证支持 Pear Desktop 3.12.1）"
    );
  }
  if (patched.indexOf(virtuaCase8Target, virtuaCase8Idx + 1) !== -1) {
    throw new Error("renderer 中 virtua manual-scroll (case 8) 注入点不唯一");
  }
  const virtuaCase8Replacement =
    "case 8:y=vf,r&&(b=null,(g||h)&&(g=0,h=0,x+=1));break;case 9:b=e(r,r+f),x=1";
  patched =
    patched.slice(0, virtuaCase8Idx) +
    virtuaCase8Replacement +
    patched.slice(virtuaCase8Idx + virtuaCase8Target.length);

  const virtuaScrollTarget = "e.$update(8),i(g(n()),r)";
  const virtuaScrollIdx = patched.indexOf(virtuaScrollTarget);
  if (virtuaScrollIdx === -1) {
    throw new Error(
      "未能定位 renderer 中的 virtua _scroll 注入点（仅保证支持 Pear Desktop 3.12.1）"
    );
  }
  if (patched.indexOf(virtuaScrollTarget, virtuaScrollIdx + 1) !== -1) {
    throw new Error("renderer 中 virtua _scroll 注入点不唯一");
  }
  const virtuaScrollReplacement = "e.$update(8,!r),i(g(n()),r),b()";
  patched =
    patched.slice(0, virtuaScrollIdx) +
    virtuaScrollReplacement +
    patched.slice(virtuaScrollIdx + virtuaScrollTarget.length);

  // 5. Fix intermittent initial scroll drift / missed first line on open, tab switch, song change, and async translation resize:
  //    - Never call scrollToIndex(..., { align: 'center' }) while VList viewportSize === 0 (avoids positive +60/+140px offset before ResizeObserver).
  //    - Defer scroll sync via setTimeout(..., 0) so VList commits new data.length and flushes _fixScrollJump first (and never stalls when window is occluded/backgrounded unlike rAF).
  //    - Reset/recompute current line index d cleanly on song change, at 0:00 (t.timeInMs > e), and during gaps without a "current" line.
  //    - Fix off-by-one max index (lines.length instead of sd(l).length - 1), reset #tab-renderer.scrollTop and PlainLine scrollTop to 0.
  //    - Re-settle via VList onResize for 1.5s after initial open / lyrics load (e.g. while Google Translate expands line heights),
  //      cancelled immediately if the user manually scrolls.
  const vlistTarget =
    "hNs=()=>{let[e,t]=q(),[n,r]=q(null),i=document.querySelector(kMs.body.tabRenderer),a=0,o=t=>{`clientY`in t&&(a=t.clientY);let{top:r}=i.getBoundingClientRect(),{clientHeight:o}=n(),s=(e()?.scrollOffset??-1)<=o,c=a-r-5<=o;s||c?n().style.setProperty(`--lyrics-picker-top`,`0`):n().style.setProperty(`--lyrics-picker-top`,`-${o}px`)};cd(()=>{let e=document.querySelector(`.synced-lyrics-vlist`);i.addEventListener(`mousemove`,o),e?.addEventListener(`scroll`,o),e?.addEventListener(`scrollend`,o),ld(()=>{i.removeEventListener(`mousemove`,o),e?.removeEventListener(`scroll`,o),e?.removeEventListener(`scrollend`,o)})});let[s,c]=q([{kind:`LoadingKaomoji`}]);id(()=>{let e=Qp();if(!e){c(()=>[{kind:`NotFoundKaomoji`}]);return}let{state:t,data:n,error:r}=e;c(()=>t===`fetching`?[{kind:`LoadingKaomoji`}]:t===`error`?[{kind:`Error`,error:r}]:n?.lines?n.lines.map(e=>({kind:`SyncedLine`,line:e})):n?.lyrics?n.lyrics.split(`\n`).filter(e=>e.trim()).map(e=>({kind:`PlainLine`,line:e})):[{kind:`NotFoundKaomoji`}])});let[l,u]=q([]);id(()=>{let e=pNs(),t=Qp()?.data;if(!t||!t.lines)return u([]);let n=sd(l),r=t.lines.map(t=>t.timeInMs>=e?`upcoming`:e-t.timeInMs>=t.duration?`previous`:`current`);if(n.length!==r.length)return u(r);n.every((e,t)=>e===r[t])||u(r)});let[d,f]=q(0);return id(()=>{let e=l().findIndex(e=>e===`current`);e!==-1&&f(e)}),id(()=>{let t=Qp(),n=d(),r=sd(l).length-1;if(!e()||!t.data?.lines)return;let i=Math.min(n+1,r);e().scrollToIndex(i,{smooth:!0,align:`center`})}),J(Fd,{get when(){return lNs()},get children(){return J(Tde,jd({ref:t,style:{\"scrollbar-width\":`none`},class:`synced-lyrics-vlist`,keepMounted:[0],overscan:4},{get data(){return[fNs,...s()]},children:(t,n)=>{if(t===void 0)return null;switch(t.kind){case`LyricsPicker`:return J(e_e,{setStickRef:r});case`Error`:return J(gge,t);case`LoadingKaomoji`:return J(yge,{});case`NotFoundKaomoji`:return J(xge,{});case`SyncedLine`:return J(iNs,jd(t,{get index(){return n()},get scroller(){return e()},get status(){return l()[n()-1]}}));case`PlainLine`:return J(cNs,t)}}}))}})}";
  const vlistIdx = patched.indexOf(vlistTarget);
  if (vlistIdx === -1) {
    throw new Error(
      "未能定位 renderer 中的 synced-lyrics hNs 滚动列表注入点（仅保证支持 Pear Desktop 3.12.1）"
    );
  }
  if (patched.indexOf(vlistTarget, vlistIdx + 1) !== -1) {
    throw new Error("renderer 中 synced-lyrics hNs 滚动列表注入点不唯一");
  }
  const vlistReplacement = [
    "hNs=()=>{let[e,t]=q(),[n,r]=q(null),i=document.querySelector(kMs.body.tabRenderer),a=0,",
    "o=t=>{if(!n())return;let __tab=i?.isConnected?i:document.querySelector(kMs.body.tabRenderer);if(!__tab)return;`clientY`in t&&(a=t.clientY);let{top:r}=__tab.getBoundingClientRect(),{clientHeight:o}=n(),s=(e()?.scrollOffset??-1)<=o,c=a-r-5<=o;s||c?n().style.setProperty(`--lyrics-picker-top`,`0`):n().style.setProperty(`--lyrics-picker-top`,`-${o}px`)},",
    "__lastLines=null,__lastScroller=null,__settleUntil=0,__syncedOnce=!1,__userScrolled=!1,__syncTimer=0,__pendingSmooth=!1,__lastTarget=-1,",
    "__markUserScroll=()=>{__userScrolled=!0,__settleUntil=0},",
    "__syncScroll=smooth=>{let scroller=e(),cur=Qp();if(!scroller)return;let tabEl=i?.isConnected?i:document.querySelector(kMs.body.tabRenderer);tabEl&&tabEl.scrollTop&&(tabEl.scrollTop=0);let dom=document.querySelector(`#synced-lyrics-container .synced-lyrics-vlist`),lines=cur?.data?.lines;if(!lines?.length){let needZero=scroller.scrollOffset>0||(dom&&dom.scrollTop>0)||__lastTarget>0||scroller.getItemOffset(0)!==0;__lastTarget=0,needZero&&scroller.scrollTo(0);return}let vp=scroller.viewportSize;if(!vp||vp<=0)return;let firstSync=!__syncedOnce;__syncedOnce=!0,firstSync&&(__settleUntil=Date.now()+1500);let lineIdx=d(),vIdx=Math.min(Math.max(lineIdx,0)+1,lines.length),off=scroller.getItemOffset(vIdx),sz=scroller.getItemSize(vIdx),ideal=off+(sz-vp)/2;if(lineIdx<=0||ideal<=0){let needZero=scroller.scrollOffset>0||(dom&&dom.scrollTop>0)||__lastTarget>0||scroller.getItemOffset(0)!==0;__lastTarget=0,needZero&&(smooth&&scroller.getItemOffset(0)===0?scroller.scrollToIndex(0,{smooth:!0,align:`start`}):scroller.scrollTo(0));return}__lastTarget=vIdx,scroller.scrollToIndex(vIdx,{smooth:!!smooth,align:`center`})},",
    "__scheduleSync=smooth=>{smooth?__syncTimer||(__pendingSmooth=!0):__pendingSmooth=!1;if(__syncTimer)return;__syncTimer=setTimeout(()=>{let useSmooth=__pendingSmooth;__syncTimer=0,__pendingSmooth=!1,__syncScroll(useSmooth)},0)},",
    "__onVListResize=()=>{__userScrolled||(!__syncedOnce||Date.now()<__settleUntil)&&__scheduleSync(!1)};",
    "id(()=>{let scroller=e(),tabEl=i?.isConnected?i:document.querySelector(kMs.body.tabRenderer),dom=scroller?document.querySelector(`#synced-lyrics-container .synced-lyrics-vlist`):null;tabEl?.addEventListener(`mousemove`,o),dom?.addEventListener(`scroll`,o),dom?.addEventListener(`scrollend`,o),dom?.addEventListener(`wheel`,__markUserScroll,{passive:!0}),dom?.addEventListener(`touchstart`,__markUserScroll,{passive:!0}),dom?.addEventListener(`pointerdown`,__markUserScroll,{passive:!0}),ld(()=>{tabEl?.removeEventListener(`mousemove`,o),dom?.removeEventListener(`scroll`,o),dom?.removeEventListener(`scrollend`,o),dom?.removeEventListener(`wheel`,__markUserScroll),dom?.removeEventListener(`touchstart`,__markUserScroll),dom?.removeEventListener(`pointerdown`,__markUserScroll)})}),",
    "ld(()=>{__syncTimer&&clearTimeout(__syncTimer)});",
    "let[s,c]=q([{kind:`LoadingKaomoji`}]);",
    "id(()=>{let e=Qp();if(!e){c(()=>[{kind:`NotFoundKaomoji`}]);return}let{state:t,data:n,error:r}=e;c(()=>t===`fetching`?[{kind:`LoadingKaomoji`}]:t===`error`?[{kind:`Error`,error:r}]:n?.lines?n.lines.map(e=>({kind:`SyncedLine`,line:e})):n?.lyrics?n.lyrics.split(`\n`).filter(e=>e.trim()).map(e=>({kind:`PlainLine`,line:e})):[{kind:`NotFoundKaomoji`}])});",
    "let[l,u]=q([]);",
    "id(()=>{let e=pNs(),t=Qp()?.data;if(!t||!t.lines)return u([]);let n=sd(l),r=t.lines.map(t=>e<0||t.timeInMs>e?`upcoming`:e-t.timeInMs>=t.duration?`previous`:`current`);if(n.length!==r.length)return u(r);n.every((e,t)=>e===r[t])||u(r)});",
    "let[d,f]=q(0);",
    "return id(()=>{let arr=l(),cur=arr.findIndex(e=>e===`current`);if(cur!==-1)f(cur);else if(arr.length===0)f(0);else{let prev=arr.lastIndexOf(`previous`);f(prev===-1?0:prev)}}),",
    "id(()=>{let scroller=e(),cur=Qp(),lineIdx=d(),lines=cur?.data?.lines??null,plain=cur?.data?.lyrics??null;if(!scroller){__lastScroller=null,__syncedOnce=!1,__lastTarget=-1;return}let key=lines||plain,isReset=scroller!==__lastScroller||key!==__lastLines;if(isReset){__lastScroller=scroller,__lastLines=key,__syncedOnce=!1,__userScrolled=!1,__lastTarget=-1,__settleUntil=Date.now()+1500,__scheduleSync(!1);return}if(!lines?.length)return;void lineIdx,__userScrolled=!1,__scheduleSync(!0)}),",
    "J(Fd,{get when(){return lNs()},get children(){return J(Tde,jd({ref:t,onResize:__onVListResize,style:{\"scrollbar-width\":`none`},class:`synced-lyrics-vlist`,keepMounted:[0],overscan:4},{get data(){return[fNs,...s()]},children:(t,n)=>{if(t===void 0)return null;switch(t.kind){case`LyricsPicker`:return J(e_e,{setStickRef:r});case`Error`:return J(gge,t);case`LoadingKaomoji`:return J(yge,{});case`NotFoundKaomoji`:return J(xge,{});case`SyncedLine`:return J(iNs,jd(t,{get index(){return n()},get scroller(){return e()},get status(){return l()[n()-1]}}));case`PlainLine`:return J(cNs,t)}}}))}})}",
  ].join("");
  patched = patched.slice(0, vlistIdx) + vlistReplacement + patched.slice(vlistIdx + vlistTarget.length);

  // 5. Sync playback timestamp immediately on videoDataChange (eliminates up to 100ms stale timestamp on song switch / startup)
  const vdcTarget =
    "async videoDataChange(){this.updateTimestampInterval||=setInterval(()=>mNs((b7?.getCurrentTime()??0)*1e3),100),";
  const vdcIdx = patched.indexOf(vdcTarget);
  if (vdcIdx === -1) {
    throw new Error(
      "未能定位 renderer 中的 synced-lyrics videoDataChange 注入点（仅保证支持 Pear Desktop 3.12.1）"
    );
  }
  if (patched.indexOf(vdcTarget, vdcIdx + 1) !== -1) {
    throw new Error("renderer 中 synced-lyrics videoDataChange 注入点不唯一");
  }
  const vdcReplacement =
    "async videoDataChange(){mNs((b7?.getCurrentTime()??0)*1e3),this.updateTimestampInterval||=setInterval(()=>mNs((b7?.getCurrentTime()??0)*1e3),100),";
  patched = patched.slice(0, vdcIdx) + vdcReplacement + patched.slice(vdcIdx + vdcTarget.length);

  // 6. Expose diagnostic marker when synced-lyrics starts + sync timestamp on song info update
  const startTarget =
    "gNs=e.ipc.invoke.bind(e.ipc,`synced-lyrics:fetch`),dNs(await e.getConfig()),e.ipc.on(`peard:update-song-info`,e=>{pge(e)})";
  const startIdx = patched.indexOf(startTarget);
  if (startIdx !== -1 && patched.indexOf(startTarget, startIdx + 1) === -1) {
    patched =
      patched.slice(0, startIdx) +
      "gNs=e.ipc.invoke.bind(e.ipc,`synced-lyrics:fetch`),window.__ytmSyncedLyricsPatch={patched:!0,ytmProxyViaIpc:!0,lrcLibT2S:typeof l_e==`function`,initialScrollFix:!0,virtuaOffsetLeakFix:!0},dNs(await e.getConfig()),e.ipc.on(`peard:update-song-info`,e=>{b7&&mNs((b7.getCurrentTime?.()??0)*1e3),pge(e)})" +
      patched.slice(startIdx + startTarget.length);
  }

  return patched;
}

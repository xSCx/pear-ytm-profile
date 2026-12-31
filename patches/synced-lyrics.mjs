import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_CUSTOM_TRANSLATIONS_PATH = path.resolve(
  __dirname,
  "..",
  "profile",
  "custom-translations.json"
);

export function loadCustomTranslations(filePath = DEFAULT_CUSTOM_TRANSLATIONS_PATH) {
  if (!filePath || !fs.existsSync(filePath)) return {};
  const raw = JSON.parse(fs.readFileSync(filePath, "utf8"));
  return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
}

export function buildCustomTranslationEntries(customTranslations = {}) {
  const entries = [];
  for (const [lang, table] of Object.entries(customTranslations || {})) {
    if (!table || typeof table !== "object" || Array.isArray(table)) continue;
    for (const [src, dst] of Object.entries(table)) {
      if (typeof dst !== "string") continue;
      const norm = String(src).replaceAll(/\s*\n\s*/g, " ").trim();
      if (!norm) continue;
      entries.push([`${lang}\u0000${norm}`, dst]);
    }
  }
  return entries;
}

export function buildTranslateModuleReplacement(customTranslations = {}) {
  const overrideLiteral = JSON.stringify(buildCustomTranslationEntries(customTranslations));
  return [
    "Sge=`https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&dt=t&dt=rm`,",
    "Cge=3e3,wge=150,Tge=3e4,Ege=9e5,Dge=`synced-lyrics:google-translate-cache`,Oge=5e3,",
    "[kge,Age]=q(!1),[sm,jge]=q(0),Mge=0,cm=Tge,lm=new Map,um=new Map,Nge=null,dm=new Map,",
    `__txOverride=new Map(${overrideLiteral}),`,
    "__cloudKey=`synced-lyrics:cloud-tx-cache-v1`,__cloudMax=300,__cloudTtl=6048e5,__cloudMissTtl=6e5,__cloudTo=2500,",
    "__cloudMem=new Map,__cloudMiss=new Map,__cloudInflight=new Map,__cloudSaveTimer=null;",
    "try{let e=localStorage.getItem(Dge);if(e)for(let[t,n]of JSON.parse(e))n&&(n.translation||n.transliteration)&&dm.set(t,n)}catch{}",
    "try{let e=localStorage.getItem(__cloudKey);if(e)for(let[t,n]of JSON.parse(e))n&&n.lines&&typeof n.lines==`object`&&__cloudMem.set(t,n)}catch{}",
    "var Pge=null,__txPauseTimer=null,__txErrN=0,__txQ=[],__txRun=!1,__songForeignCache=new WeakMap,",
    "Fge=()=>{Pge??=setTimeout(()=>{for(Pge=null;dm.size>Oge;)dm.delete(dm.keys().next().value);try{localStorage.setItem(Dge,JSON.stringify([...dm]))}catch{}},2e3)},",
    "__saveCloud=()=>{__cloudSaveTimer??=setTimeout(()=>{for(__cloudSaveTimer=null;__cloudMem.size>__cloudMax;)__cloudMem.delete(__cloudMem.keys().next().value);try{localStorage.setItem(__cloudKey,JSON.stringify([...__cloudMem]))}catch{}},2e3)},",
    "Ige=e=>e.replaceAll(/\\s*\\n\\s*/g,` `).trim(),",
    "__extractRawLines=data=>{if(!data)return[];let raw=data.lines?data.lines.map(x=>Ige(x?.text||``)):typeof data.lyrics==`string`?data.lyrics.split(`\\n`).map(x=>Ige(x)).filter(x=>x&&!/^\\[.+\\]$/.test(x)):[];return raw.filter(x=>x&&x!==`♪`)},",
    "__sha256Hex16=async str=>{try{if(!globalThis.crypto?.subtle)return``;let buf=await globalThis.crypto.subtle.digest(`SHA-256`,new TextEncoder().encode(str));return Array.from(new Uint8Array(buf),b=>b.toString(16).padStart(2,`0`)).join(``).slice(0,16)}catch{return``}},",
    "__fetchCloudDoc=async url=>{if(typeof gNs!=`function`)return null;let to=null;try{let res=await Promise.race([gNs(url,{method:`GET`,credentials:`omit`}),new Promise(r=>{to=setTimeout(()=>r(null),__cloudTo)})]);if(!Array.isArray(res)||res[0]!==200)return null;let doc=JSON.parse(res[1]);return doc&&doc.lines&&typeof doc.lines==`object`?doc:null}catch{return null}finally{to&&clearTimeout(to)}},",
    "__resolveCloud=async lang=>{let base=String(y7()?.cloudTranslationBaseUrl||``).replace(/\\/+$/,``);if(!base)return null;let vid=typeof Cf==`function`?Cf()?.videoId:``,data=(typeof sd==`function`?sd(Qp):Qp())?.data;if(!vid&&!data)return null;let now=Date.now(),vidKey=vid?`vid:${lang}\\u0000${vid}`:``;if(vidKey){let hit=__cloudMem.get(vidKey);if(hit&&now-hit.ts<__cloudTtl)return __cloudMem.delete(vidKey),__cloudMem.set(vidKey,hit),hit.lines;let missUntil=__cloudMiss.get(vidKey);if(missUntil&&now<missUntil)return null;let inf=__cloudInflight.get(vidKey);if(inf)return inf}let p=(async()=>{let doc=vid?await __fetchCloudDoc(`${base}/songs/${encodeURIComponent(vid)}.json`):null,hashKey=``;if(!doc&&data){let raw=__extractRawLines(data);if(raw.length>=2){let h=await __sha256Hex16(raw.join(`\\n`));if(h){hashKey=`hash:${lang}\\u0000${h}`;let hh=__cloudMem.get(hashKey);doc=hh&&Date.now()-hh.ts<__cloudTtl?hh:await __fetchCloudDoc(`${base}/hashes/${h}.json`)}}}if(doc&&doc.lines&&(!doc.lang||doc.lang===lang)){let entry={ts:Date.now(),lang,lines:doc.lines};vidKey&&(__cloudMem.delete(vidKey),__cloudMem.set(vidKey,entry),__cloudMiss.delete(vidKey)),hashKey&&(__cloudMem.delete(hashKey),__cloudMem.set(hashKey,entry)),__saveCloud();return doc.lines}return vidKey&&data&&__cloudMiss.set(vidKey,Date.now()+__cloudMissTtl),null})();return vidKey&&(__cloudInflight.set(vidKey,p),p.finally(()=>__cloudInflight.delete(vidKey))),p},",
    "__isCjkForeignSong=()=>{try{let data=(typeof sd==`function`?sd(Qp):Qp())?.data;if(!data)return!1;let c=__songForeignCache.get(data);if(c!==void 0)return c;let sample=data.lines?data.lines.map(x=>x?.text||``).join(`\\n`):typeof data.lyrics==`string`?data.lyrics:``;let has=/[\\u3040-\\u30FF\\u31F0-\\u31FF\\uFF66-\\uFF9F\\uAC00-\\uD7AF\\u1100-\\u11FF\\u3130-\\u318F]/.test(sample);return __songForeignCache.set(data,has),has}catch{return!1}},",
    "__shouldSkipTrans=(t,n)=>{if(!/\\p{L}/u.test(t))return!0;if(/^zh(?:-|$)/i.test(n)&&!__isCjkForeignSong()&&!/\\p{L}/u.test(t.replace(/\\p{Script=Han}+/gu,``)))return!0;return!1},",
    "Lge=isRateLimit=>{if(Date.now()<Mge)return;let base=isRateLimit?Tge:15e3,delay=Math.min(base*(2**__txErrN),Ege);__txErrN=Math.min(__txErrN+1,6),Mge=Date.now()+delay,__txPauseTimer&&clearTimeout(__txPauseTimer),__txPauseTimer=setTimeout(()=>{__txPauseTimer=null,Age(!1),jge(e=>e+1)},delay),cm=Math.min(delay*2,Ege),Age(!0)},",
    "Rge=async(e,t)=>{let[n,r]=await gNs(`${Sge}&tl=${encodeURIComponent(t)}`,{method:`POST`,headers:{\"Content-Type\":`application/x-www-form-urlencoded;charset=UTF-8`},body:`q=${encodeURIComponent(e)}`});if(n!==200){let err=Error(`Google Translate: HTTP ${n}`);throw err.status=n,err}let i=(JSON.parse(r)?.[0]??[]).filter(Array.isArray);return{translation:i.filter(e=>e[0]!==null).map(e=>e[0]).join(``),transliteration:i.find(e=>e[0]===null&&typeof e[3]==`string`)?.[3]??e}},",
    "__rgeRetry=async(e,t)=>{try{return await Rge(e,t)}catch(err){if(err?.status===429||err?.status===403)throw err;await new Promise(r=>setTimeout(r,1200));return await Rge(e,t)}},",
    "zge=async(e,t)=>{if(Date.now()<Mge){let err=Error(`Google Translate is paused`);for(let item of e)item.reject(err);return}let n;try{n=await __rgeRetry(e.map(e=>e.text).join(`\\n`),t)}catch(err){Lge(err?.status===429||err?.status===403);for(let item of e)item.reject(err);return}__txErrN=0,cm=Tge;if(e.length===1){e[0].resolve({translation:Ige(n.translation),transliteration:Ige(n.transliteration)});return}let r=n.translation.split(`\\n`).map(e=>e.trim()),i=n.transliteration.split(`\\n`).map(e=>e.trim());if(r.length!==e.length){let rNe=r.filter(Boolean);rNe.length===e.length&&(r=rNe)}if(r.length===e.length){e.forEach((item,idx)=>item.resolve({translation:r[idx],transliteration:i.length===e.length?i[idx]:``}));return}let mid=e.length>>1;await zge(e.slice(0,mid),t);if(Date.now()<Mge){let err=Error(`Google Translate is paused`);for(let item of e.slice(mid))item.reject(err);return}await new Promise(r=>setTimeout(r,250));await zge(e.slice(mid),t)},",
    "__drainTx=async()=>{if(__txRun)return;__txRun=!0;try{let first=!0;while(__txQ.length){let job=__txQ.shift();if(Date.now()<Mge){let err=Error(`Google Translate is paused`);for(let item of job.items)item.reject(err);continue}if(!first)await new Promise(r=>setTimeout(r,300));first=!1,await zge(job.items,job.tl).catch(()=>void 0)}}finally{__txRun=!1}},",
    "Bge=()=>{Nge=null;let e=[...um];um.clear();for(let[t,n]of e){let chunk=[],len=0;for(let item of n)chunk.length&&len+item.text.length>Cge&&(__txQ.push({tl:t,items:chunk}),chunk=[],len=0),chunk.push(item),len+=item.text.length+1;chunk.length&&__txQ.push({tl:t,items:chunk})}__txQ.length&&__drainTx()},",
    "Vge=async(e,langOpt,isTrans)=>{let t=Ige(e);if(!t)return{translation:``,transliteration:``};let n=langOpt||y7()?.translationLanguage||`en`,r=`${n}\\u0000${t}`;if(isTrans&&__txOverride.has(r))return{translation:__txOverride.get(r),transliteration:t};if(isTrans&&y7()?.cloudTranslationBaseUrl){let cmMap=await __resolveCloud(n);if(cmMap&&Object.prototype.hasOwnProperty.call(cmMap,t))return{translation:String(cmMap[t]??``),transliteration:t}}if(isTrans&&__shouldSkipTrans(t,n))return{translation:``,transliteration:t};let i=dm.get(r);if(i&&(!isTrans||i.translation))return dm.delete(r),dm.set(r,i),i;let a=lm.get(r);if(a)return a;if(Date.now()<Mge)throw Error(`Google Translate is paused`);let o=new Promise((resolve,reject)=>{let list=um.get(n)??[];list.push({text:t,resolve,reject}),um.set(n,list),Nge??=setTimeout(Bge,wge)});return lm.set(r,o),o.then(res=>{(res?.translation||(!y7()?.translationLanguage&&res?.transliteration))&&(dm.delete(r),dm.set(r,res),Fge())}).catch(()=>void 0).finally(()=>lm.delete(r)),o},",
    "Hge=async(e,t)=>t?(await Vge(e,t,!0)).translation:``,Uge=async e=>(await Vge(e,void 0,!1)).transliteration||e",
  ].join("");
}

export const YTM_BROWSE_REPLACEMENT =
  "PROXIED_ENDPOINT=`https://ytmbrowseproxy.zvz.be/`;fetchNext(e){let t=document.querySelector(`ytmusic-app`);return t?t.networkManager.fetch(`/next?prettyPrint=false`,{videoId:e}):null}async fetchBrowse(e){let t=JSON.stringify({browseId:e,context:{client:lge}}),n={headers:cge,method:`POST`,body:t,credentials:`omit`};if(typeof gNs==`function`){try{let[r,i]=await gNs(`https://music.youtube.com/youtubei/v1/browse?prettyPrint=false`,n);if(r>=200&&r<300)return JSON.parse(i)}catch{}let[r,i]=await gNs(this.PROXIED_ENDPOINT+`browse?prettyPrint=false`,n);if(r>=200&&r<300)return JSON.parse(i);throw Error(`YTMusic browse HTTP ${r}`)}return fetch(`https://b-ytmbrowseproxy.zvz.be/browse?prettyPrint=false`,n).then(r=>r.json())}";

export const LRCLIB_MATCH_REPLACEMENT = [
  "let __t2s=e=>{try{return typeof l_e==`function`?l_e(String(e||``)):String(e||``)}catch{return String(e||``)}},",
  "__cjkRe=/[\\u3040-\\u30FF\\u31F0-\\u31FF\\uFF66-\\uFF9F\\uAC00-\\uD7AF\\u1100-\\u11FF\\u3130-\\u318F\\u4E00-\\u9FFF]/,",
  "__cjkAllRe=/[\\u3040-\\u30FF\\u31F0-\\u31FF\\uFF66-\\uFF9F\\uAC00-\\uD7AF\\u1100-\\u11FF\\u3130-\\u318F\\u4E00-\\u9FFF]/g,",
  "__hasCjkLyrics=x=>{let txt=String(x?.syncedLyrics||x?.plainLyrics||``).replace(/^\\[[^\\]]*\\]/gm,``);return(txt.match(__cjkAllRe)?.length??0)>=6},",
  "__splitA=e=>{let t=[];for(let r of String(e||``).split(/[&,、/]|(?:\\s+(?:feat\\.?|ft\\.?|x|×|with)\\s+)/gi)){let i=r.trim();if(!i)continue;t.push(i);let a=i.replace(/[（(][^）)]*[）)]/g,` `).trim();a&&a!==i&&t.push(a);for(let o of i.matchAll(/[（(]([^）)]+)[）)]/g)){let s=o[1].trim();s&&t.push(s)}}return[...new Set(t)]},",
  "__maxSim=(e,t)=>{let r=0;for(let i of e)for(let a of t){let o=i.toLowerCase(),s=a.toLowerCase(),c=__t2s(i).toLowerCase(),d=__t2s(a).toLowerCase();r=Math.max(r,Yp(o,s),Yp(s,o),Yp(c,d),Yp(d,c))}return r},",
  "__isEngVer=/\\benglish\\s*(?:ver(?:sion)?|edit)\\b|\\beng\\.?\\s*ver\\b/i.test(`${e||``} ${t||``}`),",
  "__wantCjk=!__isEngVer&&(__cjkRe.test(e||``)||__cjkRe.test(t||``)||__cjkRe.test(n||``)||(Array.isArray(a)&&a.some(x=>__cjkRe.test(x||``)))),",
  "__extractAltCjk=(alt,art)=>{if(!alt||__isEngVer)return[];let stripped=String(alt).replace(/[【\\[][^】\\]]*[】\\]]|\\([^)]*\\)|（[^）]*）/g,` `),out=[],artParts=__splitA(art),titleLow=String(e||``).trim().toLowerCase(),push=raw=>{let s=String(raw||``).replace(/\\b(?:official\\s*)?(?:music\\s*video|lyric\\s*video|mv|pv|audio|live|short\\s*ver\\.?|full\\s*ver\\.?)\\b/gi,` `).replace(/^[「『《〈\"'\\s]+|[」』》〉\"'\\s]+$/g,``).replace(/\\s+/g,` `).trim();if(!s||s.length>60||!__cjkRe.test(s)||s.toLowerCase()===titleLow)return;if(/^(?:公式|歌唱曲|主題歌|挿入歌|公式MV|音楽)$/i.test(s))return;if(artParts.length&&__maxSim(__splitA(s),artParts)>.85)return;out.includes(s)||out.push(s)};for(let m of stripped.matchAll(/[「『《]([^」』》]+)[」』》]/g))push(m[1]);for(let seg of stripped.split(/[\\/／|｜：:]|\\s+[-–—]\\s+/g))push(seg);return out.slice(0,2)},",
  "__pick=list=>{let u=[];for(let item of list){let an=item?.artistName||``,r=__splitA(n),ia=__splitA(an),s=__maxSim(r,ia);if(s<=.9&&a&&a.length>0){let ex=a.filter(x=>x&&x.toLowerCase()!==n.toLowerCase());ex.length>0&&(s=Math.max(s,__maxSim(ex.flatMap(__splitA),ia)))}s<=.9||u.push(item)}let ok=u.filter(x=>typeof x.duration==`number`&&Math.abs(x.duration-i)<=15&&!x.instrumental);ok.sort((x,y)=>{let rs=(y.syncedLyrics?1:0)-(x.syncedLyrics?1:0);if(rs!==0)return rs;if(__wantCjk){let rc=(__hasCjkLyrics(y)?1:0)-(__hasCjkLyrics(x)?1:0);if(rc!==0)return rc}return Math.abs(x.duration-i)-Math.abs(y.duration-i)});return ok[0]||null};",
  "if(l.length===0){let __sn=__t2s(n),__se=__t2s(e);if(__sn!==n||__se!==e){o=new URLSearchParams({artist_name:__sn,track_name:__se}),s=`${this.baseUrl}/api/search?${o.toString()}`,c=await fetch(s);if(!c.ok)throw Error(`bad HTTPStatus(${c.statusText})`);if(l=await c.json(),!Array.isArray(l))throw Error(`Expected an array, instead got ${typeof l}`)}}",
  "if(l.length===0){if(!y7()?.showLyricsEvenIfInexact)return null;if(o=new URLSearchParams({q:`${t||e}`}),s=`${this.baseUrl}/api/search?${o.toString()}`,c=await fetch(s),!c.ok)throw Error(`bad HTTPStatus(${c.statusText})`);if(l=await c.json(),!Array.isArray(l))throw Error(`Expected an array, instead got ${typeof l}`);if(l.length===0&&t){if(o=new URLSearchParams({q:e}),s=`${this.baseUrl}/api/search?${o.toString()}`,c=await fetch(s),!c.ok)throw Error(`bad HTTPStatus(${c.statusText})`);if(l=await c.json(),!Array.isArray(l))throw Error(`Expected an array, instead got ${typeof l}`)}}",
  "let d=__pick(l);",
  "if(__wantCjk&&(!d||!d.syncedLyrics||!__hasCjkLyrics(d)||Math.abs(d.duration-i)>5)){let __alts=__extractAltCjk(t,n);if(__alts.length){let __seen=new Set(l.map(x=>x?.id).filter(Boolean)),__add=arr=>{if(Array.isArray(arr))for(let it of arr)if(!it?.id||!__seen.has(it.id))it?.id&&__seen.add(it.id),l.push(it)};for(let __at of __alts){try{let __p=new URLSearchParams({artist_name:n,track_name:__at}),__res=await fetch(`${this.baseUrl}/api/search?${__p.toString()}`),__arr=__res.ok?await __res.json():[];if(Array.isArray(__arr)&&__arr.length)__add(__arr);else if(y7()?.showLyricsEvenIfInexact){let __r2=await fetch(`${this.baseUrl}/api/search?${new URLSearchParams({q:__at}).toString()}`);__r2.ok&&__add(await __r2.json())}}catch{}}d=__pick(l)}}",
  "if(!d)return null;",
].join("");

export const PROVIDER_SCORE_REPLACEMENT =
  "fm=e=>{let s=Xp.lyrics[e],d=s?.data;if(!s||s.state!==`done`)return-3;let hasLines=Boolean(d?.lines?.length),hasLyrics=Boolean(d?.lyrics);if(!hasLines&&!hasLyrics)return-1;let isYtm=e===Gp.YTMusic,isVid=Boolean(Cf()?.mediaType&&Cf().mediaType!==`AUDIO`);if(hasLines)return isYtm?6:4;if(isYtm)return isVid?5:2;return 1}";

export const TRANSLATE_MODULE_REPLACEMENT = buildTranslateModuleReplacement();

export function transformRendererSyncedLyricsCode(originalCode, opts = {}) {
  const customTranslations = opts.customTranslations ?? loadCustomTranslations();
  let patched = originalCode.replace(/\r\n/g, "\n");

  // 1. Fix YTMusic provider fetchBrowse failures:
  //    Call music.youtube.com/youtubei/v1/browse directly via main-process IPC net.fetch (credentials:"omit", no CORS
  //    preflight, unaffected by third-party ytmbrowseproxy.zvz.be HTTP 502/525 outages), falling back to the proxy if needed.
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
  patched = patched.slice(0, ytmIdx) + YTM_BROWSE_REPLACEMENT + patched.slice(ytmIdx + ytmTarget.length);

  // 2. Fix LRCLib CJK Traditional/Simplified mismatch, parenthesized/feat artist aliases,
  //    prefer native-script CJK synced lyrics over Romaji uploads, and rescue localized MV titles via alternativeTitle.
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
  patched = patched.slice(0, lrcIdx) + LRCLIB_MATCH_REPLACEMENT + patched.slice(lrcIdx + lrcTarget.length);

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

  // 4. Fix upstream virtua (_de / bde / wde) permanent scroll-offset drift (`g` leak) & post-scroll click lock:
  //    - During smooth scrollToIndex (`b && y === vf`), item-size changes accumulate into `g`,
  //      and `$getItemOffset(i)` returns `n(i) - g`.
  //    - Because `case 1` never sets `v` while `y === vf`, `case 2` (`scrollEnd`) previously checked `v !== hf`
  //      and skipped flushing `g`, permanently leaking `g` across songs (pushing row 0/1 down into middle/bottom).
  //    - Worse, when smooth scrollToIndex is called while already clamped at maxScroll (end of song) or 0,
  //      no DOM `scroll` event fires so `case 2` never runs, leaving `b` & `y === vf` stuck until next track load.
  //    - Conversely, `case 2` MUST still emit bit 1 (`x += 1`) when `v !== hf` (manual scroll end) or `b` is cleared,
  //      otherwise SolidJS `VList` never refreshes `$isScrolling()` / overscan range and stays permanently stuck
  //      with `pointer-events: none` after any manual scroll on macOS/Windows (where `g === 0`).
  //    - Also remove `"pointer-events": m() ? "none" : void 0` on `VList` inner container (`wde`) so clicking
  //      a lyric line to seek works immediately during/right after scrolling (no 150ms scrollEnd deadzone).
  //    Fix:
  //    (a) Flush `g` and notify subscribers (`x += 1`) whenever `v !== hf || g || b` in `case 2`.
  //    (b) On instant scroll (`!smooth`), clear stale `b` and zero pending `g`/`h` in `case 8`.
  //    (c) Always arm `bde`'s `scrollEnd` timer `b()` in `_scroll` so clamped scrolls still clean up `y`/`b`/`g`.
  //    (d) Drop `pointer-events: none` while scrolling in `wde`.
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
  const virtuaCase2Replacement =
    "case 2:x=8,(v!==hf||g||b)&&(h+=g,g=0,x+=1),v=hf,y=_f,b=null;break;";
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

  const virtuaPointerEventsTarget =
    'height:r?`100%`:h()+`px`,"pointer-events":m()?`none`:void 0';
  const virtuaPointerEventsIdx = patched.indexOf(virtuaPointerEventsTarget);
  if (virtuaPointerEventsIdx === -1) {
    throw new Error(
      "未能定位 renderer 中的 virtua pointer-events 注入点（仅保证支持 Pear Desktop 3.12.1）"
    );
  }
  if (patched.indexOf(virtuaPointerEventsTarget, virtuaPointerEventsIdx + 1) !== -1) {
    throw new Error("renderer 中 virtua pointer-events 注入点不唯一");
  }
  const virtuaPointerEventsReplacement = "height:r?`100%`:h()+`px`";
  patched =
    patched.slice(0, virtuaPointerEventsIdx) +
    virtuaPointerEventsReplacement +
    patched.slice(virtuaPointerEventsIdx + virtuaPointerEventsTarget.length);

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
    "id(()=>{sm();let vis=lNs(),cfg=y7(),lang=cfg?.translationLanguage,cur=Qp();if(!vis||!lang||!cur||cur.state===`fetching`||cur.state===`error`||!cur.data)return;let conv=cfg?.convertChineseCharacter,raw=cur.data.lines?cur.data.lines.map(x=>x?.text):typeof cur.data.lyrics==`string`?cur.data.lyrics.split(`\\n`).filter(x=>x.trim()&&!x.match(/^\\[.+\\]$/s)):[];for(let line of raw){let t=String(line||``);conv&&conv!==`disabled`&&(t=jMs(t,conv)),t=t.trim(),t&&Hge(t,lang).catch(()=>void 0)}});",
    "let[l,u]=q([]);",
    "id(()=>{let e=pNs(),t=Qp()?.data;if(!t||!t.lines)return u([]);let n=sd(l),r=t.lines.map(t=>e<0||t.timeInMs>e?`upcoming`:e-t.timeInMs>=t.duration?`previous`:`current`);if(n.length!==r.length)return u(r);n.every((e,t)=>e===r[t])||u(r)});",
    "let[d,f]=q(0);",
    "return id(()=>{let arr=l(),cur=arr.findIndex(e=>e===`current`);if(cur!==-1)f(cur);else if(arr.length===0)f(0);else{let prev=arr.lastIndexOf(`previous`);f(prev===-1?0:prev)}}),",
    "id(()=>{let scroller=e(),cur=Qp(),lineIdx=d(),lines=cur?.data?.lines??null,plain=cur?.data?.lyrics??null;if(!scroller){__lastScroller=null,__syncedOnce=!1,__lastTarget=-1;return}let key=lines||plain,isReset=scroller!==__lastScroller||key!==__lastLines;if(isReset){__lastScroller=scroller,__lastLines=key,__syncedOnce=!1,__userScrolled=!1,__lastTarget=-1,__settleUntil=Date.now()+1500,__scheduleSync(!1);return}if(!lines?.length)return;void lineIdx,__userScrolled=!1,__scheduleSync(!0)}),",
    "J(Fd,{get when(){return lNs()},get children(){return J(Tde,jd({ref:t,onResize:__onVListResize,style:{\"scrollbar-width\":`none`},class:`synced-lyrics-vlist`,keepMounted:[0],overscan:4},{get data(){return[fNs,...s()]},children:(t,n)=>{if(t===void 0)return null;switch(t.kind){case`LyricsPicker`:return J(e_e,{setStickRef:r});case`Error`:return J(gge,t);case`LoadingKaomoji`:return J(yge,{});case`NotFoundKaomoji`:return J(xge,{});case`SyncedLine`:return J(iNs,jd(t,{get index(){return n()},get scroller(){return e()},get status(){return l()[n()-1]}}));case`PlainLine`:return J(cNs,t)}}}))}})}",
  ].join("");
  patched = patched.slice(0, vlistIdx) + vlistReplacement + patched.slice(vlistIdx + vlistTarget.length);

  // 6. Harden Google Translate batching, skip Han-only Chinese lines for zh-* targets, serialize multi-chunk requests,
  //    add transient retry + gentler backoff (30s initial vs 5m), binary-split line mismatches, and prevent cache poisoning.
  const translateTarget =
    "Sge=`https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&dt=t&dt=rm`,Cge=3e3,wge=50,Tge=3e5,Ege=36e5,Dge=`synced-lyrics:google-translate-cache`,Oge=5e3,[kge,Age]=q(!1),[sm,jge]=q(0),Mge=0,cm=Tge,lm=new Map,um=new Map,Nge=null,dm=new Map;try{let e=localStorage.getItem(Dge);if(e)for(let[t,n]of JSON.parse(e))dm.set(t,n)}catch{}var Pge=null,Fge=()=>{Pge??=setTimeout(()=>{for(Pge=null;dm.size>Oge;)dm.delete(dm.keys().next().value);try{localStorage.setItem(Dge,JSON.stringify([...dm]))}catch{}},2e3)},Ige=e=>e.replaceAll(/\\s*\\n\\s*/g,` `).trim(),Lge=()=>{Mge=Date.now()+cm,setTimeout(()=>{Age(!1),jge(e=>e+1)},cm),cm=Math.min(cm*2,Ege),Age(!0)},Rge=async(e,t)=>{let[n,r]=await gNs(`${Sge}&tl=${encodeURIComponent(t)}`,{method:`POST`,headers:{\"Content-Type\":`application/x-www-form-urlencoded;charset=UTF-8`},body:`q=${encodeURIComponent(e)}`});if(n!==200)throw Error(`Google Translate: HTTP ${n}`);let i=(JSON.parse(r)?.[0]??[]).filter(Array.isArray);return{translation:i.filter(e=>e[0]!==null).map(e=>e[0]).join(``),transliteration:i.find(e=>e[0]===null&&typeof e[3]==`string`)?.[3]??e}},zge=async(e,t)=>{let n;try{n=await Rge(e.map(e=>e.text).join(`\n`),t)}catch(t){Lge();for(let n of e)n.reject(t);return}cm=Tge;let r=n.translation.split(`\n`).map(e=>e.trim()),i=n.transliteration.split(`\n`).map(e=>e.trim());e.forEach((t,n)=>t.resolve({translation:r.length===e.length?r[n]:``,transliteration:i.length===e.length?i[n]:``}))},Bge=()=>{Nge=null;let e=[...um];um.clear();for(let[t,n]of e){let e=[],r=0;for(let i of n)e.length&&r+i.text.length>Cge&&(zge(e,t).catch(()=>void 0),e=[],r=0),e.push(i),r+=i.text.length+1;e.length&&zge(e,t).catch(()=>void 0)}},Vge=e=>{let t=Ige(e);if(!t)return Promise.resolve({translation:``,transliteration:``});let n=y7()?.translationLanguage||`en`,r=`${n}\\u0000${t}`,i=dm.get(r);if(i)return Promise.resolve(i);let a=lm.get(r);if(a)return a;if(Date.now()<Mge)return Promise.reject(Error(`Google Translate is paused`));let o=new Promise((e,r)=>{let i=um.get(n)??[];i.push({text:t,resolve:e,reject:r}),um.set(n,i),Nge??=setTimeout(Bge,wge)});return lm.set(r,o),o.then(e=>{(e.translation||e.transliteration)&&(dm.set(r,e),Fge())}).catch(()=>void 0).finally(()=>lm.delete(r)),o},Hge=async(e,t)=>t?(await Vge(e)).translation:``,Uge=async e=>(await Vge(e)).transliteration||e";
  const translateIdx = patched.indexOf(translateTarget);
  if (translateIdx === -1) {
    throw new Error(
      "未能定位 renderer 中的 synced-lyrics 翻译模块注入点（仅保证支持 Pear Desktop 3.12.1）"
    );
  }
  if (patched.indexOf(translateTarget, translateIdx + 1) !== -1) {
    throw new Error("renderer 中 synced-lyrics 翻译模块注入点不唯一");
  }
  const translateReplacement = buildTranslateModuleReplacement(customTranslations);
  patched =
    patched.slice(0, translateIdx) +
    translateReplacement +
    patched.slice(translateIdx + translateTarget.length);

  // 6.5 Fix provider priority scoring (`fm`):
  //     - Upstream gave YTMusic timed lyrics score 3 (lines:+2, YTMusic:+1, no plain lyrics:-1) vs LRCLib score 4
  //       (lines:+2, plain lyrics:+1), unintentionally letting LRCLib beat YTMusic even on official Audio tracks.
  //     - On Video/MV playback (`mediaType !== "AUDIO"`), prefer YTMusic's official static lyrics (score 5) over
  //       LRCLib's audio-timed LRC (score 4) to avoid ~5-15s MV intro/outro sync drift and Romaji mismatches.
  const scoreTarget =
    "fm=e=>(Xp.lyrics[e].state===`done`?1:-1)+(Xp.lyrics[e].data?.lines?.length?2:-1)+(Xp.lyrics[e].data?.lines?.length&&e===Gp.YTMusic?1:0)+(Xp.lyrics[e].data?.lyrics?1:-1)";
  const scoreIdx = patched.indexOf(scoreTarget);
  if (scoreIdx === -1) {
    throw new Error(
      "未能定位 renderer 中的 synced-lyrics 选源打分 fm 注入点（仅保证支持 Pear Desktop 3.12.1）"
    );
  }
  if (patched.indexOf(scoreTarget, scoreIdx + 1) !== -1) {
    throw new Error("renderer 中 synced-lyrics 选源打分 fm 注入点不唯一");
  }
  patched =
    patched.slice(0, scoreIdx) +
    PROVIDER_SCORE_REPLACEMENT +
    patched.slice(scoreIdx + scoreTarget.length);

  // 7. Sync playback timestamp immediately on videoDataChange (eliminates up to 100ms stale timestamp on song switch / startup)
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

  // 8. Expose diagnostic marker when synced-lyrics starts + sync timestamp on song info update
  const startTarget =
    "gNs=e.ipc.invoke.bind(e.ipc,`synced-lyrics:fetch`),dNs(await e.getConfig()),e.ipc.on(`peard:update-song-info`,e=>{pge(e)})";
  const startIdx = patched.indexOf(startTarget);
  if (startIdx !== -1 && patched.indexOf(startTarget, startIdx + 1) === -1) {
    patched =
      patched.slice(0, startIdx) +
      `gNs=e.ipc.invoke.bind(e.ipc,\`synced-lyrics:fetch\`),window.__ytmSyncedLyricsPatch={patched:!0,ytmProxyViaIpc:!0,ytmDirectBrowse:!0,ytmStaticOnVideo:!0,lrcLibT2S:typeof l_e==\`function\`,lrcLibNativeScript:!0,cloudTranslations:!0,customTranslationsCount:${buildCustomTranslationEntries(customTranslations).length},initialScrollFix:!0,virtuaOffsetLeakFix:!0,virtuaClickSeekFix:!0,translateBatchResilienceFix:!0},dNs(await e.getConfig()),e.ipc.on(\`peard:update-song-info\`,e=>{b7&&mNs((b7.getCurrentTime?.()??0)*1e3),pge(e)})` +
      patched.slice(startIdx + startTarget.length);
  }

  return patched;
}

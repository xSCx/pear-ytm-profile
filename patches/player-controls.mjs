export const SINGLE_CLICK_PREVIOUS_INSTALLER = [
  "(()=>{",
  "if(window.__ytmPreviousTrackPatch?.patched)return;",
  "const __prevSel=`.previous-button.ytmusic-player-bar, .previous-button.ytmusic-player-controls`;",
  "const __findPrevBtn=ev=>{",
  "if(typeof ev?.composedPath===`function`){",
  "for(const el of ev.composedPath()){if(el&&typeof el.matches===`function`&&el.matches(__prevSel))return el;}",
  "}",
  "const t=ev?.target;",
  "return t&&typeof t.closest===`function`?t.closest(__prevSel):null;",
  "};",
  "const __getQueueState=()=>{",
  "try{",
  "const qEl=document.querySelector(`#queue`),bar=document.querySelector(`ytmusic-player-bar`),q=qEl?.queue||bar?.queue;",
  "let idx=-1;",
  "if(typeof q?.getCurrentItemIndex===`function`){const v=q.getCurrentItemIndex();if(typeof v===`number`&&v>=0)idx=v;}",
  "if(idx<0){",
  "const items=(typeof q?.getItems===`function`?q.getItems():null)||q?.store?.store?.getState?.()?.queue?.items||q?.store?.getState?.()?.queue?.items||bar?.getState?.()?.queue?.items;",
  "if(Array.isArray(items))idx=items.findIndex(it=>(it?.playlistPanelVideoRenderer||it?.playlistPanelVideoWrapperRenderer?.primaryRenderer?.playlistPanelVideoRenderer)?.selected);",
  "}",
  "return{qEl,q,idx};",
  "}catch{return{qEl:null,q:null,idx:-1};}",
  "};",
  "const __onPrevClick=ev=>{",
  "const btn=__findPrevBtn(ev);",
  "if(!btn||btn.hasAttribute(`disabled`)||btn.getAttribute(`aria-disabled`)===`true`)return;",
  "const{qEl,q,idx}=__getQueueState();",
  "if(idx<=0||typeof qEl?.dispatch!==`function`)return;",
  "ev.preventDefault();ev.stopPropagation();ev.stopImmediatePropagation();",
  "try{typeof q?.unblockPlaybackAutostart===`function`&&q.unblockPlaybackAutostart();q&&(q.autoPlaying=!1);}catch{}",
  "qEl.dispatch({type:`SET_INDEX`,payload:idx-1});",
  "};",
  "document.addEventListener(`click`,__onPrevClick,!0);",
  "window.__ytmPreviousTrackPatch={patched:!0,singleClickPrevious:!0};",
  "})();",
].join("");

export const SUPPRESS_LIKE_TOAST_INSTALLER = [
  "(()=>{",
  "if(window.__ytmLikeToastPatch?.patched)return;",
  "const __textOf=n=>{if(!n)return``;if(typeof n===`string`)return n;if(typeof n.simpleText===`string`)return n.simpleText;if(typeof n.content===`string`)return n.content;if(Array.isArray(n.runs))return n.runs.map(r=>r?.text||``).join(``);return``;};",
  "const __likeRe=/已(?:保存|添加)[到至].{0,8}(?:赞过|喜欢)的音乐|已(?:儲存|新增)[到至].{0,8}(?:喜歡|讚過)的音樂|已从.{0,8}(?:赞过|喜欢)的音乐.{0,4}移除|已從.{0,8}(?:喜歡|讚過)的音樂.{0,4}移除|(?:saved|added)\\s+to\\s+(?:your\\s+)?liked\\s+music|removed\\s+from\\s+(?:your\\s+)?liked\\s+music|高く評価した音楽(?:に(?:保存|追加)|から削除)/i;",
  "const __isLikedEp=ep=>{",
  "if(!ep||typeof ep!==`object`)return!1;",
  "const bid=String(ep?.browseEndpoint?.browseId||``).toUpperCase();",
  "if(bid===`VLLM`||bid===`LM`||bid===`FEMUSIC_LIKED_VIDEOS`)return!0;",
  "if(String(ep?.watchPlaylistEndpoint?.playlistId||``).toUpperCase()===`LM`)return!0;",
  "if(String(ep?.likeEndpoint?.status||``).toUpperCase()===`LIKE`)return!0;",
  "const url=String(ep?.commandMetadata?.webCommandMetadata?.url||ep?.urlEndpoint?.url||``);",
  "if(/(?:[?&]list=LM(?:&|$)|(?:^|\\/)library\\/songs(?:[\\/?#]|$))/i.test(url))return!0;",
  "const cmds=ep?.commandExecutorCommand?.commands;",
  "return Array.isArray(cmds)&&cmds.some(__isLikedEp);",
  "};",
  "const __isLikeToast=popup=>{",
  "if(!popup||typeof popup!==`object`)return!1;",
  "const nar=popup.notificationActionRenderer;",
  "if(nar&&typeof nar===`object`){",
  "const btn=nar.actionButton?.buttonRenderer||nar.actionButton?.buttonViewModel;",
  "const ep=btn?.navigationEndpoint||btn?.command||btn?.serviceEndpoint||btn?.onTap?.innertubeCommand;",
  "if(__isLikedEp(ep))return!0;",
  "if(__likeRe.test(__textOf(nar.responseText).trim()))return!0;",
  "}",
  "const ntr=popup.notificationTextRenderer;",
  "if(ntr&&typeof ntr===`object`&&__likeRe.test(__textOf(ntr.successResponseText||ntr.responseText).trim()))return!0;",
  "return!1;",
  "};",
  "let __popupPatched=!1,__obs=null;",
  "const __patchPopupContainer=()=>{",
  "if(__popupPatched)return!0;",
  "try{",
  "const el=document.querySelector(`ytmusic-popup-container`);",
  "const ctrl=el?.inst||el;",
  "if(!ctrl||typeof ctrl.ensurePopup_!==`function`)return!1;",
  "if(!ctrl.__ytmLikeToastWrapped){",
  "const orig=ctrl.ensurePopup_;",
  "ctrl.ensurePopup_=function(action){",
  "if((!action?.popupType||action.popupType===`TOAST`)&&__isLikeToast(action?.popup))return Promise.resolve(null);",
  "return orig.apply(this,arguments);",
  "};",
  "ctrl.__ytmLikeToastWrapped=!0;",
  "}",
  "__popupPatched=!0;",
  "if(__obs){__obs.disconnect();__obs=null;}",
  "return!0;",
  "}catch{return!1;}",
  "};",
  "document.addEventListener(`yt-action`,ev=>{",
  "try{",
  "if(!__popupPatched)__patchPopupContainer();",
  "const d=ev?.detail,name=d?.actionName,arg0=d?.args?.[0];",
  "let popup=null;",
  "if(name===`yt-add-to-toast-action`)popup=arg0?.addToToastAction?.item||arg0?.item;",
  "else if(name===`yt-open-popup-action`){const opa=arg0?.openPopupAction||arg0;if(!opa?.popupType||opa.popupType===`TOAST`)popup=opa?.popup;}",
  "if(popup&&__isLikeToast(popup)){",
  "ev.stopImmediatePropagation();",
  "if(Array.isArray(d.returnValue)&&d.returnValue.length===0)d.returnValue.push(Promise.resolve());",
  "}",
  "}catch{}",
  "},!0);",
  "if(!__patchPopupContainer()){",
  "try{typeof customElements?.whenDefined===`function`&&customElements.whenDefined(`ytmusic-popup-container`).then(()=>{__patchPopupContainer()||setTimeout(__patchPopupContainer,0);});}catch{}",
  "try{document.addEventListener(`DOMContentLoaded`,__patchPopupContainer,{once:!0});}catch{}",
  "try{if(typeof MutationObserver===`function`&&document.documentElement){__obs=new MutationObserver(()=>{__patchPopupContainer();});__obs.observe(document.documentElement,{childList:!0,subtree:!0});}}catch{}",
  "}",
  "window.__ytmLikeToastPatch={patched:!0,suppressLikeSavedToast:!0,suppressUnlikeToast:!0};",
  "})();",
].join("");

export function transformRendererPlayerControlsCode(originalCode, opts = {}) {
  const singleClickPrevious = opts.singleClickPrevious !== false;
  const suppressLikeToast = opts.suppressLikeToast !== false;
  const snippets = [
    singleClickPrevious ? SINGLE_CLICK_PREVIOUS_INSTALLER : "",
    suppressLikeToast ? SUPPRESS_LIKE_TOAST_INSTALLER : "",
  ].filter(Boolean);
  if (snippets.length === 0) return originalCode;

  const patched = originalCode.replace(/\r\n/g, "\n");
  const target =
    "window.ipcRenderer.on(`peard:previous-video`,()=>{document.querySelector(`.previous-button.ytmusic-player-bar`)?.click()})";
  const idx = patched.indexOf(target);
  if (idx === -1) {
    throw new Error(
      "未能定位 renderer 中的 peard:previous-video 注入点（仅保证支持 Pear Desktop 3.12.1）"
    );
  }
  if (patched.indexOf(target, idx + 1) !== -1) {
    throw new Error("renderer 中 peard:previous-video 注入点不唯一");
  }
  return (
    patched.slice(0, idx) +
    `${snippets.join("")}${target}` +
    patched.slice(idx + target.length)
  );
}

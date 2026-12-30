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

export function transformRendererPlayerControlsCode(originalCode) {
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
    `${SINGLE_CLICK_PREVIOUS_INSTALLER}${target}` +
    patched.slice(idx + target.length)
  );
}

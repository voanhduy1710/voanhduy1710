/**
 * The site's own editor window inside the desk's left monitor: the 2D view in a frame of the desk page. There it opens no
 * desk of its own, saves no look, width or tabs, and puts nothing in the browser's history, so Back always leaves the monitor.
 */
export const EMBED_READY = 'desk-editor-ready'
export const EMBED_LEAVE = 'desk-editor-leave'

/** Inside the monitor? Only a page of this site can look at its parent's document: in a frame of another site nothing changes. */
export function isEmbedded(): boolean {
  try {
    return window.self !== window.top && !!window.parent.document
  } catch {
    return false
  }
}

/** The same question for the inline scripts that run before the first paint. */
export const IN_MONITOR = `function(){try{return self!==top&&!!parent.document}catch(e){return false}}()`

/**
 * Before the first paint, and before Next takes `history.pushState` over: opening files replaces the entry instead of adding one.
 */
export const EMBED_BOOT = `if(${IN_MONITOR}){document.documentElement.dataset.embed='on';history.pushState=function(s,t,u){return History.prototype.replaceState.call(history,s,t,u)}}`

/** Size of the window on the monitor in CSS pixels: the painted picture (1600 x 1000) is this window, 1.4 times larger. */
export const EMBED_ZOOM = 1.4

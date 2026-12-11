// Tiny scripts that run before the page paints, so saved display choices (theme, text
// size, contrast) apply with no flash. Plain module (not "use client") so the root layout
// can inline them as text.
export const THEME_KEY = "studynest-theme";
export const TEXT_KEY = "studynest-text";
export const CONTRAST_KEY = "studynest-contrast";

export const THEME_SCRIPT = `try{var t=localStorage.getItem("${THEME_KEY}");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;
export const DISPLAY_SCRIPT = `try{var d=document.documentElement,s=localStorage.getItem("${TEXT_KEY}"),c=localStorage.getItem("${CONTRAST_KEY}");if(s==="large"||s==="larger")d.dataset.text=s;if(c==="more"||(c!=="standard"&&matchMedia("(prefers-contrast: more)").matches))d.dataset.contrast="more"}catch(e){}`;

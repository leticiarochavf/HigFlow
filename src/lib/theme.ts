export type ThemePref = "light" | "dark" | "auto";

export const THEME_KEY = "higflow-theme";

/**
 * Script inline (roda antes da primeira pintura, sem flash): lê a preferência salva,
 * aplica data-theme no <html> e, no modo automático, acompanha o tema do sistema.
 * Também é a única implementação: o painel de Configurações chama window.__setTheme.
 */
export const THEME_SCRIPT = `(function(){var K=${JSON.stringify(THEME_KEY)},m=window.matchMedia("(prefers-color-scheme: dark)");
function pref(){try{var v=localStorage.getItem(K);return v==="light"||v==="dark"?v:"auto"}catch(e){return "auto"}}
function apply(){var p=pref();document.documentElement.setAttribute("data-theme",p==="auto"?(m.matches?"dark":"light"):p)}
window.__setTheme=function(p){try{p==="auto"?localStorage.removeItem(K):localStorage.setItem(K,p)}catch(e){}apply()};
window.__getTheme=pref;
m.addEventListener&&m.addEventListener("change",apply);apply()})();`;

declare global {
  interface Window { __setTheme?: (p: ThemePref) => void; __getTheme?: () => ThemePref }
}

export const getTheme = (): ThemePref => (typeof window !== "undefined" && window.__getTheme?.()) || "auto";
export const setTheme = (p: ThemePref) => window.__setTheme?.(p);

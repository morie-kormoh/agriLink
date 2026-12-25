/** Runs in the page before React: Chrome may offer to install before our code is ready. */
export const CATCH_INSTALL_PROMPT = `addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.agrilinkInstall=e})`;

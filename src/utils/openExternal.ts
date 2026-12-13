/** Link im Standardbrowser öffnen (Electron) bzw. in einem neuen Tab. */
export const openExternal = (url: string) => {
  if (window.electronAPI?.openExternalURL) {
    void window.electronAPI.openExternalURL(url);
  } else {
    window.open(url, '_blank', 'noopener');
  }
};

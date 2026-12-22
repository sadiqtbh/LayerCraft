// LayerCraft — preload bridge. The editor needs no Node access; this only
// exposes app identity for the About/status surfaces.
// Developer: Yeasin Arafat Sadiq — https://www.sadiqtbh.dev
const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('layercraft', {
  version: '1.2.2',
  developer: 'Yeasin Arafat Sadiq',
  website: 'https://www.layercraft.pics',
});

exports.attachWindowControls=(home,ipcMain)=>{
  const state=()=>({maximized:home.isMaximized(),version:require('./package.json').version});
  ipcMain.handle('dumble-window',(event,action)=>{
    if(event.sender!==home.webContents||event.senderFrame!==home.webContents.mainFrame)throw Error('Invalid sender');
    if(action==='minimize')home.minimize();
    else if(action==='maximize'){if(home.isMaximized())home.unmaximize();else home.maximize();}
    else if(action==='close'){home.close();return;}
    else if(action!=='state')throw Error('Invalid window action');
    return state();
  });
  const report=()=>home.webContents.send('dumble-window-state',state());
  home.on('maximize',report);home.on('unmaximize',report);
  home.once('closed',()=>ipcMain.removeHandler('dumble-window'));
};

const {app,BrowserWindow,shell}=require('electron');const path=require('path');
function crear(){const w=new BrowserWindow({width:1200,height:850,minWidth:380,minHeight:500,title:'Biblioteca Platario (prueba)',icon:path.join(__dirname,'icon.ico'),backgroundColor:'#f4f6f5',autoHideMenuBar:true,webPreferences:{contextIsolation:true,nodeIntegration:false}});
w.webContents.setWindowOpenHandler(({url})=>{if(url.startsWith('file://')||url.startsWith('blob:'))return{action:'allow'};shell.openExternal(url);return{action:'deny'}});
w.loadFile(path.join(__dirname,'www','index.html'));}
app.whenReady().then(crear);app.on('window-all-closed',()=>app.quit());

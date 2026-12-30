// The stock importer reads this path only after the first message arrives.
importScripts('/play/unzip.js')
const home=new URL(self.location.href).searchParams.get('home')
if(!/^home(-[0-9a-f-]{36})?$/.test(home))throw Error('Invalid driver folder')
INSTALLED[0]=home

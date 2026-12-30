// Read the driver's own loading screen directly from the browser's install.
export function pcx(bytes) {
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(bytes.length<128 || bytes[0]!==10 || bytes[2]!==1 || bytes[3]!==8)throw Error('PCX');
  const word=i=>v.getUint16(i,true);
  const w=1+word(8)-word(4), h=1+word(10)-word(6);
  const planes=bytes[65], stride=word(66);
  if(w<1||h<1||w>2048||h>2048||stride<w||stride>4096||![1,3].includes(planes))throw Error('Dimensiones');
  const palette=bytes.length-768;
  if(planes===1&&bytes[palette-1]!==12)throw Error('Paleta');
  const end=planes===3?bytes.length:palette-1;
  const pixels=new Uint8ClampedArray(w*h*4);
  let at=128;
  const scan=new Uint8Array(stride*planes);
  for(let y=0;y<h;y++){
    for(let offset=0;offset<scan.length;){
      let val=bytes[at++],n=1;
      if(val>=192){n=val&63;val=bytes[at++]}
      if(!n||at>end||offset+n>scan.length)throw Error('Fila incompleta');
      scan.fill(val,offset,offset+n);
      offset+=n;
    }
    for(let x=0;x<w;x++){
      const dest=(y*w+x)*4;
      for(let c=0;c<3;c++)pixels[dest+c]=planes===3?scan[c*stride+x]:bytes[palette+scan[x]*3+c];
      pixels[dest+3]=255;
    }
  }
  return {w,h,pixels};
}
async function part(dir,key,file=false){
  const lookup=file?'getFileHandle':'getDirectoryHandle';
  try{return await dir[lookup](key)}
  catch{
    for await(const [name,handle] of dir.entries())if(name.toLowerCase()===key)return handle;
    throw Error('Falta la imagen local');
  }
}
export async function showPicture(canvas,installed){
  let d=await navigator.storage.getDirectory();
  for(const key of [...installed,'files','g','graphics','screens']) d=await part(d,key);
  const file=await (await part(d,'loading.pcx',true)).getFile();
  if(file.size>8*1024*1024)throw Error('PCX demasiado grande');
  const {w,h,pixels}=pcx(new Uint8Array(await file.arrayBuffer()));
  canvas.width=w;canvas.height=h;
  canvas.getContext('2d').putImageData(new ImageData(pixels,w,h),0,0);
  canvas.hidden=false;
}

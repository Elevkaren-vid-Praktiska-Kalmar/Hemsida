'use strict';
// Accept only small JPEGs re-encoded in the browser. Reject metadata segments
// (EXIF, XMP, ICC etc.) before the scan; never serve SVG or arbitrary MIME.
function decodeAvatar(value){
  if(typeof value!=='string'||value.length>420000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value))return null;
  const b=Buffer.from(value.slice(23),'base64');
  if(b.length<20||b.length>300000||b[0]!==255||b[1]!==216||b[b.length-2]!==255||b[b.length-1]!==217)return null;
  let i=2,dimensions=false;
  while(i<b.length-2){
    if(b[i++]!==255)return null;
    while(b[i]===255)i++;
    const marker=b[i++];
    if(marker===0xda)return dimensions?b:null;
    if(marker===0xd9||marker===0||i+2>b.length)return null;
    const length=b.readUInt16BE(i);
    if(length<2||i+length>b.length)return null;
    if((marker>=0xe1&&marker<=0xef)||marker===0xfe)return null;
    if(marker===0xc0||marker===0xc2){
      if(length<8)return null;
      const h=b.readUInt16BE(i+3),w=b.readUInt16BE(i+5);
      if(!w||!h||w>512||h>512)return null;
      dimensions=true;
    }
    i+=length;
  }
  return null;
}
module.exports={decodeAvatar};

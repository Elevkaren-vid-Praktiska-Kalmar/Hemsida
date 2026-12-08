'use strict';
function decodeAvatar(value,{maxBytes=300000,maxDimension=512}={}){
  if(typeof value!=='string'||value.length>Math.ceil(maxBytes/3)*4+23||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value))return null;
  const b=Buffer.from(value.slice(23),'base64');
  if(b.length<20||b.length>maxBytes||b[0]!==255||b[1]!==216)return null;
  const chunks=[b.subarray(0,2)];let i=2,dimensions=false;
  while(i<b.length-2){
    const start=i;if(b[i++]!==255)return null;
    while(b[i]===255)i++;
    const marker=b[i++];
    if(marker===0xd9||marker===0||i+2>b.length)return null;
    const length=b.readUInt16BE(i),end=i+length;
    if(length<2||end>b.length)return null;
    if(marker===0xda){
      if(!dimensions||length<6)return null;
      // Baseline JPEG entropy scan: only stuffed bytes, restart markers and
      // the final EOI are permitted. No trailing or embedded metadata.
      for(let j=end;j<b.length-1;j++){
        if(b[j]!==255)continue;
        const next=b[++j];
        if(next===0||next>=0xd0&&next<=0xd7)continue;
        if(next===0xd9&&j===b.length-1){chunks.push(b.subarray(start));return Buffer.concat(chunks);}
        return null;
      }
      return null;
    }
    if(marker===0xc0){
      if(dimensions||length<8||b[i+2]!==8)return null;
      const h=b.readUInt16BE(i+3),w=b.readUInt16BE(i+5);
      if(!w||!h||w>maxDimension||h>maxDimension)return null;dimensions=true;
    }else if(![0xc4,0xdb,0xdd,0xfe].includes(marker)&&!(marker>=0xe0&&marker<=0xef))return null;
    // Keep only structural JPEG segments. Strip ALL APP/COM segments,
    // including EXIF/GPS, XMP, ICC and comments.
    if(marker<0xe0&&marker!==0xfe)chunks.push(b.subarray(start,end));
    i=end;
  }
  return null;
}
module.exports={decodeAvatar};

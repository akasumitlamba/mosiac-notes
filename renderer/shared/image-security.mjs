export function validImage(src,pngOnly=false){
 if(typeof src!=='string'||src.length>15*1024*1024||!(pngOnly?/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/:/^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/i).test(src))return false;
 try{const payload=src.slice(src.indexOf(',')+1),prefix=payload.slice(0,1400000);const b=Uint8Array.from(atob(prefix),c=>c.charCodeAt(0)),v=new DataView(b.buffer);b.readUInt32BE=i=>v.getUint32(i,false);b.readUInt16BE=i=>v.getUint16(i,false);b.readUInt16LE=i=>v.getUint16(i,true);b.readUIntLE=(i,n)=>{let x=0;for(let j=0;j<n;j++)x+=b[i+j]*2**(8*j);return x;};b.toString=(_encoding,start,end)=>String.fromCharCode(...b.subarray(start,end));let w=0,h=0;
 if(/^data:image\/png;/i.test(src)&&b.length>=24&&b.readUInt32BE(0)===0x89504e47&&b.readUInt32BE(4)===0x0d0a1a0a){w=b.readUInt32BE(16);h=b.readUInt32BE(20);}
 else if(/^data:image\/gif;/i.test(src)&&b.length>=10&&/^GIF8[79]a$/.test(b.toString('ascii',0,6))){w=b.readUInt16LE(6);h=b.readUInt16LE(8);}
 else if(/^data:image\/jpeg;/i.test(src)&&b[0]===255&&b[1]===216){for(let i=2;i+8<b.length&&i<1024*1024;){if(b[i++]!==255)return false;while(b[i]===255)i++;const marker=b[i++];if(marker===0xd9||marker===0xda)break;if(marker===1||marker>=0xd0&&marker<=0xd7)continue;const length=b.readUInt16BE(i);if(length<2||i+length>b.length)return false;if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)){h=b.readUInt16BE(i+3);w=b.readUInt16BE(i+5);break;}i+=length;}}
 else if(/^data:image\/webp;/i.test(src)&&b.length>=25&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP'){const type=b.toString('ascii',12,16);if(type==='VP8X'){w=1+b.readUIntLE(24,3);h=1+b.readUIntLE(27,3);}else if(type==='VP8 '){w=b.readUInt16LE(26)&0x3fff;h=b.readUInt16LE(28)&0x3fff;}else if(type==='VP8L'&&b[20]===0x2f){w=1+(b[21]|(b[22]&0x3f)<<8);h=1+(b[22]>>6|b[23]<<2|(b[24]&0x0f)<<10);}}
 return w>0&&h>0&&w<=32768&&h<=32768&&w*h<=64000000;
 }catch{return false;}
}

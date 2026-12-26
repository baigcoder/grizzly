// Joins screenshots into one picture.
// node scripts/qa/sheet.mjs <out.jpg> <columns> <tileWidth> <files...>
import sharp from 'sharp';
const [,, out, cols, width, ...files] = process.argv; const W=+width, C=+cols;
const t = await Promise.all(files.map(f => sharp(f).resize({width:W}).toBuffer({resolveWithObject:true})));
const H = Math.max(...t.map(x=>x.info.height)); const rows = Math.ceil(t.length/C);
await sharp({create:{width:C*W,height:rows*H,channels:3,background:'#444'}}).composite(t.map((x,i)=>({input:x.data,left:(i%C)*W,top:Math.floor(i/C)*H}))).jpeg({quality:88}).toFile(out);

async function pdfInflate(bytes){
  for(const fmt of ['deflate','deflate-raw']){
    try{
      const ds=new DecompressionStream(fmt);
      const buf=await new Response(new Blob([bytes]).stream().pipeThrough(ds)).arrayBuffer();
      if(buf.byteLength)return new Uint8Array(buf);
    }catch(e){}
  }
  return null;
}
const pdfL1=b=>{let s='';for(let i=0;i<b.length;i++)s+=String.fromCharCode(b[i]);return s;};
function pdfObjects(bytes){
  const s=pdfL1(bytes),objs=new Map(),re=/(\d+)\s+\d+\s+obj\b/g;let m;
  while((m=re.exec(s))){
    const num=+m[1],start=m.index+m[0].length,end=s.indexOf('endobj',start);
    if(end<0)continue;
    const body=s.slice(start,end),si=body.indexOf('stream');
    let dict=body,stream=null;
    if(si>=0){
      dict=body.slice(0,si);
      let p=start+si+6;if(s[p]==='\r')p++;if(s[p]==='\n')p++;
      let e=s.indexOf('endstream',p);if(e<0)e=end;
      let stop=e;while(stop>p&&(s[stop-1]==='\n'||s[stop-1]==='\r'))stop--;
      stream=bytes.slice(p,stop);
    }
    objs.set(num,{dict,stream});
  }
  return objs;
}
async function pdfStream(objs,num){
  const o=objs.get(num);if(!o||!o.stream)return '';
  if(/\/FlateDecode/.test(o.dict)){const out=await pdfInflate(o.stream);return out?pdfL1(out):'';}
  return pdfL1(o.stream);
}
function pdfCMap(txt){
  const map=new Map(),hex=h=>{let s='';for(let i=0;i<h.length;i+=4)s+=String.fromCharCode(parseInt(h.substr(i,4),16));return s;};
  let m;const bfc=/beginbfchar([\s\S]*?)endbfchar/g;
  while((m=bfc.exec(txt))){const pr=/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]*)>/g;let p;
    while((p=pr.exec(m[1])))map.set(parseInt(p[1],16),hex(p[2]));}
  const bfr=/beginbfrange([\s\S]*?)endbfrange/g;
  while((m=bfr.exec(txt))){
    const row=/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(?:<([0-9A-Fa-f]*)>|\[([\s\S]*?)\])/g;let r;
    while((r=row.exec(m[1]))){
      const lo=parseInt(r[1],16),hi=parseInt(r[2],16);
      if(r[3]!=null){const base=parseInt(r[3],16);for(let c=lo;c<=hi&&c-lo<65536;c++)map.set(c,String.fromCharCode(base+(c-lo)));}
      else if(r[4]!=null){const items=r[4].match(/<([0-9A-Fa-f]*)>/g)||[];items.forEach((it,k)=>map.set(lo+k,hex(it.slice(1,-1))));}
    }
  }
  return map;
}
function pdfLit(str){
  const out=[];
  for(let i=0;i<str.length;i++){
    let c=str[i];
    if(c==='\\'){
      const n=str[++i];
      if(n==='n')out.push(10);else if(n==='r')out.push(13);else if(n==='t')out.push(9);
      else if(n==='b')out.push(8);else if(n==='f')out.push(12);
      else if(n>='0'&&n<='7'){let o=n;while(o.length<3&&str[i+1]>='0'&&str[i+1]<='7')o+=str[++i];out.push(parseInt(o,8));}
      else if(n!=='\n')out.push(n.charCodeAt(0));
    }else out.push(c.charCodeAt(0));
  }
  return out;
}
const pdfHex=h=>{const c=h.replace(/[^0-9A-Fa-f]/g,''),out=[];for(let i=0;i<c.length;i+=2)out.push(parseInt((c.substr(i,2)+'0').slice(0,2),16));return out;};
function pdfDecode(bytes,font){
  const map=font&&font.map;let s='';
  if(font&&font.two){
    for(let i=0;i+1<bytes.length;i+=2){const code=(bytes[i]<<8)|bytes[i+1];s+=map&&map.has(code)?map.get(code):'';}
  }else{
    for(const b of bytes){
      if(map&&map.has(b)){s+=map.get(b);continue;}
      s+=INV_WINANSI[b]!==undefined?INV_WINANSI[b]:String.fromCharCode(b);
    }
  }
  return s;
}
function pdfLines(content,fonts){
  const lines=[];let cur='',curY=null,font=null,lastX=null;
  const flush=()=>{const t=cur.replace(/\s+/g,' ').trim();if(t)lines.push(t);cur='';};
  const re=/\/([A-Za-z0-9#.+-]+)\s+[\d.]+\s+Tf|\[((?:[^\[\]\\]|\\.)*)\]\s*TJ|\(((?:[^()\\]|\\.)*)\)\s*(Tj|')|<([0-9A-Fa-f\s]*)>\s*Tj|([-\d.]+)\s+([-\d.]+)\s+(?:Td|TD)|([-\d.]+\s+){4}([-\d.]+)\s+([-\d.]+)\s+Tm|(T\*)|(BT|ET)/g;
  let m;
  while((m=re.exec(content))){
    if(m[1]!==undefined){font=fonts[m[1]]||null;continue;}
    if(m[2]!==undefined){
      const parts=m[2].match(/\((?:[^()\\]|\\.)*\)|<[0-9A-Fa-f\s]*>|-?[\d.]+/g)||[];
      for(const p of parts){
        if(p[0]==='(')cur+=pdfDecode(pdfLit(p.slice(1,-1)),font);
        else if(p[0]==='<')cur+=pdfDecode(pdfHex(p.slice(1,-1)),font);
        else if(+p<-120){if(cur&&!/\s$/.test(cur))cur+=' ';}
      }
      continue;
    }
    if(m[3]!==undefined){cur+=pdfDecode(pdfLit(m[3]),font);if(m[4]==="'")flush();continue;}
    if(m[5]!==undefined){cur+=pdfDecode(pdfHex(m[5]),font);continue;}
    if(m[6]!==undefined){const y=+m[7];if(curY!==null&&Math.abs(y)>0.5)flush();curY=y;continue;}
    if(m[9]!==undefined){
      const x=+m[9],y=+m[10];
      if(curY!==null&&Math.abs(y-curY)>1.2)flush();
      else if(lastX!==null&&x-lastX>18&&cur&&!/\s$/.test(cur))cur+='  ';
      curY=y;lastX=x;continue;
    }
    if(m[11]!==undefined){flush();continue;}
    if(m[12]==='ET')flush();
  }
  flush();
  return lines;
}
async function pdfToText(buf){
  const bytes=new Uint8Array(buf);
  if(pdfL1(bytes.slice(0,5))!=='%PDF-')throw new Error('That file is not a PDF.');
  const objs=pdfObjects(bytes),fonts={},all=[...objs.entries()];
  for(const [,o] of all){
    const fd=/\/Font\s*<<([\s\S]*?)>>/.exec(o.dict);if(!fd)continue;
    const ref=/\/([A-Za-z0-9#.+-]+)\s+(\d+)\s+\d+\s+R/g;let r;
    while((r=ref.exec(fd[1]))){
      const name=r[1],fo=objs.get(+r[2]);
      if(!fo||fonts[name])continue;
      const tu=/\/ToUnicode\s+(\d+)\s+\d+\s+R/.exec(fo.dict);
      fonts[name]={two:/\/Type0|\/Identity-H|CIDFontType/.test(fo.dict),map:null,_tu:tu?+tu[1]:0};
    }
  }
  for(const n in fonts)if(fonts[n]._tu){const t=await pdfStream(objs,fonts[n]._tu);if(t)fonts[n].map=pdfCMap(t);}
  const out=[];
  for(const [num,o] of all){
    if(!o.stream)continue;
    if(/\/Type\s*\/(XObject|Font|Metadata|ObjStm|XRef)/.test(o.dict)&&!/\/Subtype\s*\/Form/.test(o.dict))continue;
    if(/\/ToUnicode|\/FontFile|\/Length1/.test(o.dict))continue;
    const txt=await pdfStream(objs,num);
    if(!txt||!/\bBT\b/.test(txt))continue;
    out.push(...pdfLines(txt,fonts));
  }
  return out.join('\n');
}

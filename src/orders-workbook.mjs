// A single worksheet with inline strings, preserving literal phone numbers and guest text.
const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const pkg = 'http://schemas.openxmlformats.org/package/2006/relationships';
const stringCell = value => {
  const text=String(value).replace(/_x([0-9A-Fa-f]{4})_/g,'_x005F_x$1_')
    .replace(/[\x00-\x08\x0B-\x1F\uFFFE\uFFFF]/g,c=>'_x'+c.charCodeAt(0).toString(16).padStart(4,'0')+'_')
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  if(String(value).length>32767)throw Error('A cell exceeds the Excel text limit.');
  return '<c t="inlineStr"><is><t xml:space="preserve">'+text+'</t></is></c>';
};
const crcTable = Array.from({length:256},(_,index)=>{
  let value=index;
  for(let bit=0;bit<8;bit++)value=(value>>>1)^((value&1)?0xedb88320:0);
  return value;
});
function header(size, fields) {
  const buf=new Uint8Array(size), view=new DataView(buf.buffer);
  for(const [at,bytes,value] of fields) {
    if(bytes===2)view.setUint16(at,value,true);
    else view.setUint32(at,value,true);
  }
  return buf;
}
function zip(parts) {
  const contents=[],directory=[],encoder=new TextEncoder();
  let position=0, directorySize=0;
  for(const [path,xml] of Object.entries(parts)){
    const name=encoder.encode(path), data=encoder.encode(xml);
    let crc=0xffffffff;
    for(const byte of data)crc=(crc>>>8)^crcTable[(crc^byte)&255];
    crc=(crc^0xffffffff)>>>0;
    contents.push(header(30,[[0,4,0x04034b50],[4,2,20],[12,2,33],[14,4,crc],[18,4,data.length],[22,4,data.length],[26,2,name.length]]),name,data);
    directory.push(header(46,[[0,4,0x02014b50],[4,2,20],[6,2,20],[14,2,33],[16,4,crc],[20,4,data.length],[24,4,data.length],[28,2,name.length],[42,4,position]]),name);
    directorySize+=46+name.length;
    position+=30+name.length+data.length;
    if(position>0xffffffff-directorySize-22)throw Error('The export exceeds the workbook size limit.');
  }
  const count=Object.keys(parts).length;
  return new Blob([...contents,...directory,header(22,[[0,4,0x06054b50],[8,2,count],[10,2,count],[12,4,directorySize],[16,4,position]])],{type:mime});
}
export function ordersWorkbook(columns,rows) {
  if(rows.length>1048575 || columns.length>16384)throw Error('The orders table exceeds the Excel worksheet limit.');
  const row=cells=>'<row>'+cells.join('')+'</row>';
  const data=[row(columns.map(c=>stringCell(c.name)))];
  for(const fields of rows)data.push(row(columns.map(c=>{
    const value=fields[c.id];
    if(value==null || value==='')return '<c/>';
    if(typeof value==='number' && Number.isFinite(value))return '<c><v>'+value+'</v></c>';
    return stringCell(typeof value==='object'?JSON.stringify(value):value);
  })));
  const relationships=(type,target)=>'<Relationships xmlns="'+pkg+'"><Relationship Id="rId1" Type="'+rel+'/'+type+'" Target="'+target+'"/></Relationships>';
  return zip({
    '[Content_Types].xml':'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    '_rels/.rels':relationships('officeDocument','xl/workbook.xml'),
    'xl/workbook.xml':'<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><sheets><sheet name="Orders" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels':relationships('worksheet','worksheets/sheet1.xml'),
    'xl/worksheets/sheet1.xml':'<worksheet xmlns="'+ns+'"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultColWidth="22" defaultRowHeight="15"/><sheetData>'+data.join('')+'</sheetData></worksheet>'
  });
}

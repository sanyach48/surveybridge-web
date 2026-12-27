const fs=require('fs'),vm=require('vm'),assert=require('assert');
const ctx={console,TextEncoder,TextDecoder,Blob,Uint8Array,ArrayBuffer,Date,atob,btoa,setTimeout,clearTimeout,setImmediate};ctx.window=ctx;ctx.self=ctx;vm.createContext(ctx);
for(const file of ['vendor/xlsx.full.min.js','vendor/export-libs.js','engine.js'])vm.runInContext(fs.readFileSync('dist/'+file,'utf8'),ctx);
const E=vm.runInContext('BrowserEngine',ctx),X=ctx.XLSX;
function load(text){return E.load({name:'test.md',data:Buffer.from(text).toString('base64')}).configs}
async function run(){
 function excel(rows,header=0){
  const b=X.utils.book_new(),sh=X.utils.aoa_to_sheet(rows);
  X.utils.book_append_sheet(b,sh,'Data');
  return E.load({data:X.write(b,{type:'base64',bookType:'xlsx'}),name:'audit.xlsx',header});
 }
 const data=excel([['Title'],[],['ID','Use / A','Use / B','Choice','Open','Excluded'],['001',0,1,'Yes','private text','secret 1'],[],['002',1,0,'No','other','secret 2']],2);
 assert.equal(data.rows,2);assert.equal(data.configs[0].source,'ID');
 const [,a,b,c,d,e]=data.configs;
 assert.equal(a.mode,'checkbox');assert.equal(b.mode,'checkbox');
 const pair=E.preview({...data,codes:true}).rows;
 assert.deepEqual(Array.from(pair[0].slice(0,3)),['001',0,1]);
 assert.equal(E.checks({...data,kind:'range',min:0,max:0,selected:['q2']}).rows[0][0],6);
 c.mapping.Yes=5;c.mapping.No=5;assert.throws(()=>E.transform(data),/совпадает/);c.mapping.No=2;
 e.include=false;d.mode='text';
 const archive=await ctx.ExportLib.JSZip.loadAsync(await (await E.exportData(data)).arrayBuffer());
 const settings=await archive.file('template.json').async('string');
 assert(!/private text|secret 1|secret 2|frequencies/.test(settings));
 assert(JSON.parse(settings).configs[3].mapping.Yes===5);
 const exclusive=X.read(await archive.file('survey.xlsx').async('uint8array'),{type:'array'});
 assert.equal(exclusive.Sheets.Data.F2,undefined);
 assert.equal(exclusive.Sheets.Data.A2.v,'001');assert.equal(exclusive.Sheets.Data.B2.v,0);
 assert.equal(E.preview(excel([['Use / Test'],[0],[0]])).rows[0][0],'Не выбрано');
 assert.equal(E.preview(excel([['Use / Test'],['Нет'],['Да']])).rows[0][0],'Не выбрано');
 assert.throws(()=>excel([['first'],[],['data']],1),/пуста/);
 console.log('PASS: Excel physical rows, zeros, checkbox flags, ID, duplicate codes and private template.');

 const whitespace=load('|Q|\n|---|\n|Yes |\n| Yes|\n|No|');
 assert.equal(whitespace[0].mapping['Yes '],whitespace[0].mapping[' Yes']);
 assert.doesNotThrow(()=>E.transform({configs:whitespace}));
 whitespace[0].mapping[' Yes']=99;
 assert.throws(()=>E.transform({configs:whitespace}),/«Yes» имеет разные коды/);
 assert.doesNotThrow(()=>E.transform({configs:whitespace,options:{trim:false}}));

 const series=load('|First|Second|Third|\n|---|---|---|\n|Agree| Agree |Disagree|\n|Neutral|Disagree|Disagree|');
 series[0].mapping.Agree=4;
 series[0].mapping.Neutral=3;
 series[1].mapping.Disagree=4;
 const mappings=E.seriesMappings(series[0],series.slice(1),true);
 assert.deepEqual(Array.from(mappings,m=>[m.Agree??m[' Agree '],m.Neutral,m.Disagree]),[[4,3,1],[4,3,1],[4,3,1]]);
 const transformed=E.transform({configs:series.map((c,i)=>({...c,mapping:mappings[i]}))});
 assert.equal(transformed.cols[0].labels[1],'Disagree');
 assert.deepEqual(Array.from(transformed.cols[0].values),[4,3]);
 assert.deepEqual(Array.from(transformed.cols[2].values),[1,1]);
 const cfg=load('|ID|Q1|Q2|Q3|Text|Date|Clock|Duration|\n|---|---|---|---|---|---|---|---|\n|a|1|1|1|  001  |29.02.2024|13:45|27:30:00|\n|b|2|1|2|002|01.03.2024|00:00|00:01:00|\n|c|999|2|2|hello|02.03.2024|23:59|00:00:00|\n|d||2|2||03.03.2024|12:00|01:00:00|');
 for(const i of [1,2,3])Object.assign(cfg[i],{mode:'number',missing_codes:[999]});
 Object.assign(cfg[4],{mode:'text',label:' Text ',value_labels:{'001':'WRONG'}});
 Object.assign(cfg[5],{mode:'date',input_format:'%d.%m.%Y',date_display:'EDATE10'});
 Object.assign(cfg[6],{mode:'time',input_format:'%H:%M',date_display:'TIME8'});
 Object.assign(cfg[7],{mode:'duration',date_display:'TIME8'});
 const p={configs:cfg,options:{trim:true},selected:['q2'],fields:['percent','valid','count']};
 assert.equal(E.transform(p).cols[4].values[0],'001');assert.equal(E.preview(p).rows[0][4],'001');
 assert.equal(E.transform({...p,options:{trim:false}}).cols[4].values[0],'  001  ');
 assert.equal(E.preview(p).rows[0][5],'29.02.2024');assert.equal(E.preview({...p,codes:true}).rows[0][6],49500);
 assert.equal(E.preview({...p,col:7,col_count:10}).columns.length,1);
 assert.equal(E.checks({...p,kind:'range',min:1,max:1}).count,1);
 assert.equal(E.checks({...p,kind:'uniform',selected:['q2','q3','q4'],threshold:90,minimum:2}).count,3);
 assert.equal(E.checks({...p,kind:'logic',rules:[{left:'q2',left_op:'missing',right:'q3',right_op:'eq',right_value:2}]}).count,2);
 const report=E.distributions(p),r=report.tables[0].rows.find(r=>r[0]==='1');assert.deepEqual(Array.from(r.slice(1)),[25,50,1]);
 assert.equal(E.distributions({...p,selected:['q2','q3'],two_way:true,basis:'count'}).tables[0].rows.at(-1).at(-1),2);
 const zipBlob=await E.exportData(p);const zip=await ctx.ExportLib.JSZip.loadAsync(await zipBlob.arrayBuffer());
 const book=X.read(await zip.file('survey.xlsx').async('uint8array'),{type:'array'});
 assert.equal(book.Sheets.Data.E2.v,'001');assert.equal(book.Sheets.Data.E2.t,'s');assert.equal(book.Sheets.SPSS_Import.E2.v,'~001');
 const syntax=await zip.file('import.sps').async('string');assert(syntax.includes('COMPUTE q5=SUBSTR(q5,2).'));assert(syntax.includes('MISSING VALUES q2 (999).'));assert(syntax.includes('EDATE10'));
 
 for(const fmt of ['xlsx','docx']){const blob=await E.reportFile(report,fmt);assert(blob.size>500);}
 assert.throws(()=>E.parseDate('31.02.2024',cfg[5]));
 const hostile=JSON.parse(JSON.stringify(p));hostile.configs[1].measure='scale). HOST COMMAND=[malicious]';assert.throws(()=>E.transform(hostile));
 const hostileDate=JSON.parse(JSON.stringify(p));hostileDate.configs[5].date_display='EDATE10). HOST COMMAND=[malicious]';assert.throws(()=>E.transform(hostileDate));
 const header=Array.from({length:151},(_,i)=>'Col'+i),synthetic=[header,header.map(()=>'---')];for(let i=0;i<666;i++)synthetic.push(header.map((_,j)=>j===0?String(i+1):String(i%5+1)));const markdown=synthetic.map(r=>'|'+r.join('|')+'|').join('\n');
 const full=E.load({name:'synthetic.md',data:Buffer.from(markdown).toString('base64')});assert.equal(full.rows,666);assert.equal(full.columns,151);const fullZip=await E.exportData({configs:full.configs});assert(fullZip.size>10000);


 const multiple=excel([['ID','Show','Why / A','Why / B','Why / Другое (укажи свой вариант)','Поле для ввода «Другое»','Why / C'],
 ['1',1,1,'','Другое','Свой ответ',''],['2',1,'',1,'','',''],['3',0,'','','','',''],['4',1,'','','','',''],['5',0,1,'','','','']]);
 const mc=multiple.configs;
 assert.equal(mc[4].mode,'checkbox');assert.equal(mc[5].mode,'text');assert.equal(mc[6].mode,'checkbox');
 for(const c of mc.filter(c=>c.mode==='checkbox')){c.blank='group';c.setName='$why'}
 let result=E.transform(multiple);
 assert.deepEqual(Array.from(result.cols[2].values),[1,0,null,null,1]);
 assert.deepEqual(Array.from(result.cols[6].values),[0,0,null,null,0]);
 const rule={join:'all',conditions:[{variable:'q2',op:'eq',value:'1'}],yes:'zero',no:'missing'};
 for(const c of mc.filter(c=>c.mode==='checkbox')){c.blank='conditional';c.blankRule=rule}
 result=E.transform(multiple);
 assert.deepEqual(Array.from(result.cols[2].values),[1,0,null,0,1]);
 assert.equal(result.warnings.length,1);assert.equal(E.checks({...multiple,kind:'quality'}).rows.some(x=>x[2]==='Фильтр'),true);
 assert(E.spss(multiple,result).includes('NAME=$why'));
 assert(E.spss(multiple,result).includes('VARIABLES=q3 q4 q5 q7'));
 assert.equal(E.template(multiple).version,6);
 assert.equal(E.template(multiple).configs[2].blankRule.conditions[0].variable,'q2');
 const grouped=E.distributions({...multiple,selected:['q3'],grouped:true,fields:['count','valid','percent']}).tables[0];
 assert.equal(grouped.rows.length,5);assert.deepEqual(Array.from(grouped.rows[0]),['A',2,50,50]);
 assert.deepEqual(Array.from(grouped.rows.at(-1)),['Всего',4,100,100]);
 mc[2].missing_codes=[0];assert.throws(()=>E.transform(multiple),/рабочие коды/);mc[2].missing_codes=[];
 console.log('PASS: Other and empty options, auto/conditional missingness, filter warnings, MRSETS and group distributions.');

 console.log('PASS: full 666x151, dates/times, missing codes, preview, range/logic/uniformity, frequencies/crosstabs, XLSX/DOCX/ZIP, String 001 and SPSS syntax.');
}
run().catch(e=>{console.error(e);process.exit(1)});

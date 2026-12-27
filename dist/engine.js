/* SurveyBridge browser engine. Does not send files or answers over the network. */
const BrowserEngine=(()=>{
 let raw=[],headers=[],lines=[];
 const dateModes=['date','datetime','time','duration'];
 const epoch=Date.UTC(1582,9,14);
 const text=x=>x===null||x===undefined||String(x).trim()===''?'':String(x);
 const num=x=>x===null||x===undefined||String(x).trim()===''?null:(Number.isFinite(Number(String(x).replace(',','.')))?Number(String(x).replace(',','.')):null);
 const norm=(x,trim)=>trim?text(x).trim():text(x);
 function defaultMapping(answers, rank=false){
  const codes=new Map();
  return Object.fromEntries(answers.map(answer=>{
   const key=norm(answer,true);
   if(!codes.has(key))codes.set(key,rank?parseInt(key,10):codes.size+1);
   return [answer,codes.get(key)];
  }));
 }
 function seriesMappings(source, targets, trim){
  const dictionary=new Map(), reserved=new Set();
  for(const [answer,value] of Object.entries(source.mapping)){
   const key=norm(answer,trim),code=num(value);
   if(!key||code===null)continue;
   if(dictionary.has(key)&&dictionary.get(key)!==code)throw Error(`Укажите один код для «${key}» в переменной ${source.name}.`);
   dictionary.set(key,code);
   reserved.add(code);
  }
  const candidates=new Map();
  for(const c of [source,...targets]){
   for(const value of c.missing_codes||[])if(num(value)!==null)reserved.add(num(value));
   const blank=num(c.blank==='zero'?0:c.blank);
   if(blank!==null)reserved.add(blank);
   for(const answer of new Set([...Object.keys(c.frequencies),...Object.keys(c.mapping)])){
    const key=norm(answer,trim);
    if(!key||dictionary.has(key))continue;
    if(!candidates.has(key))candidates.set(key,new Set());
    const code=Object.hasOwn(c.mapping,answer)?num(c.mapping[answer]):null;
    if(code!==null)candidates.get(key).add(code);
   }
  }
  // Keep the existing code when every available assignment agrees and it is free.
  for(const [key,codes] of candidates){
   const code=codes.values().next().value;
   if(codes.size===1&&!reserved.has(code)){
    dictionary.set(key,code);
    reserved.add(code);
   }
  }
  let next=1;
  for(const key of candidates.keys()){
   if(dictionary.has(key))continue;
   while(reserved.has(next))next++;
   dictionary.set(key,next++);
  }
  return [source,...targets].map(c=>{
   // Keep exact original spellings for compatibility with the trim toggle.
   const answers=new Set([...Object.keys(c.frequencies),...Object.keys(c.mapping)]);
   const entries=[...answers].filter(v=>norm(v,trim)).map(v=>[v,dictionary.get(norm(v,trim))]);
   const present=new Set(entries.map(([v])=>norm(v,trim)));
   for(const [v,code] of dictionary)if(!present.has(v))entries.push([v,code]);
   return Object.fromEntries(entries);
  });
 }
 function parseDate(s,c){
  if(c.mode==='duration'){
   const m=String(s).trim().match(/^(-?)(\d+):(\d{2})(?::(\d{2}))?$/);
   if(!m||+m[3]>59||+(m[4]||0)>59)throw Error('ожидается ЧЧ:ММ:СС');
   return (m[1]?-1:1)*(+m[2]*3600 + +m[3]*60 + +(m[4]||0));
  }
  const specs={'%Y':['(\\d{4})','year'],'%y':['(\\d{2})','shortyear'],'%m':['(\\d{1,2})','month'],'%d':['(\\d{1,2})','day'],'%H':['(\\d{1,2})','hour'],'%I':['(\\d{1,2})','hour12'],'%M':['(\\d{1,2})','minute'],'%S':['(\\d{1,2})','second'],'%p':['(AM|PM)','ampm']};
  let keys=[],pattern='',f=c.input_format||'%Y-%m-%d';
  for(let i=0;i<f.length;i++){const code=f.slice(i,i+2);if(specs[code]){pattern+=specs[code][0];keys.push(specs[code][1]);i++}else pattern+=f[i].replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}
  const m=String(s).trim().match(new RegExp('^'+pattern+'$','i'));if(!m)throw Error('не соответствует формату');
  const v={year:1900,month:1,day:1,hour:0,minute:0,second:0};keys.forEach((k,i)=>v[k]=k==='ampm'?m[i+1].toUpperCase():+m[i+1]);
  if(v.shortyear!==undefined)v.year=v.shortyear+(v.shortyear<=68?2000:1900);
  if(v.hour12!==undefined){if(v.hour12<1||v.hour12>12)throw Error('часы');v.hour=v.hour12%12+(v.ampm==='PM'?12:0)}
  if(v.month<1||v.month>12||v.day<1||v.day>31||v.hour<0||v.hour>23||v.minute>59||v.second>59)throw Error('недопустимая дата');
  const d=new Date(0);d.setUTCFullYear(v.year,v.month-1,v.day);d.setUTCHours(v.hour,v.minute,v.second,0);
  if(d.getUTCFullYear()!==v.year||d.getUTCMonth()!==v.month-1||d.getUTCDate()!==v.day)throw Error('недопустимая дата');
  return c.mode==='time'?v.hour*3600+v.minute*60+v.second:(d.getTime()-epoch)/1000;
 }
 function load(p){
  if(p.reference)throw Error('Образец SAV не поддерживается в браузерной версии. Используйте JSON-настройки.');
  const bytes=Uint8Array.from(atob(p.data),c=>c.charCodeAt(0));let rows,sheets=[],offset=p.header??0;
  if(!Number.isInteger(offset)||offset<0||!Number.isInteger(p.sheet??0)||(p.sheet??0)<0)throw Error("Проверьте номер листа и строки заголовков.");
  if(bytes.byteLength>20*1024*1024)throw Error('Размер файла превышает 20 МБ.');
  if(p.name.toLowerCase().endsWith('.md')){
   rows=new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/,'').split(/\r?\n/).map(l=>l.trim()).filter(l=>l.startsWith('|')).map(l=>l.slice(1,-1).split(/(?<!\\)\|/).map(v=>v.replace(/\\\|/g,'|')));
   if(rows.length<3||!rows[1].every(v=>/^:?-+:?$/.test(v.trim())))throw Error('Не найдена Markdown-таблица.');rows.splice(1,1);
  }else{
   const book=XLSX.read(bytes,{type:'array',cellDates:true,raw:true,UTC:true});sheets=book.SheetNames;
   const sh=book.Sheets[sheets[p.sheet||0]];if(!sh)throw Error('Нет листа с таким номером.');
   const range=XLSX.utils.decode_range(sh['!ref']||'A1');
   if(range.e.c>=2000||range.e.r>=50000||(range.e.c+1)*(range.e.r+1)>2000000)throw Error('Слишком большая таблица: максимум 50 000 строк, 2000 столбцов и 2 млн ячеек.');
   if(offset>range.e.r)throw Error('Строка заголовков за пределами листа.');
   for(const key of Object.keys(sh)){
    const cell=sh[key];
    if(cell?.t==='n' && /^0\d+$/.test(cell.w||'') && Number(cell.w)===cell.v)sh[key]={t:'s',v:cell.w};
   }
   range.s.r=offset;
   rows=XLSX.utils.sheet_to_json(sh,{header:1,range,raw:true,defval:'',blankrows:true});
   rows=rows.map(r=>r.map(v=>v instanceof Date?v.toISOString().slice(0,19).replace('T',' '):text(v)));
  }
  if(rows.length<2)throw Error('В таблице нет респондентов.');
  if(!rows[0].some(text))throw Error('Строка заголовков пуста. Проверьте её номер.');
  const positions=[];
  rows=rows.filter((r,i)=>{if(!i)return true;if(!r.some(text))return false;positions.push(offset+i+1);return true});
  if(rows.length<2)throw Error('Нет заполненных анкет.');
  const width=rows[0].length;if(rows.some(r=>r.length>width))throw Error('Есть данные за пределами заголовков. Проверьте строку заголовков.');
  if(width>2000||rows.length>50000||width*rows.length>2000000)throw Error('Таблица превышает допустимый объём.');
  lines=positions;headers=rows[0].map((v,i)=>text(v)||'Столбец '+(i+1));raw=rows.slice(1).map(r=>Array.from({length:width},(_,i)=>text(r[i])));
  const configs=headers.map((h,j)=>{
   const frequencies=Object.create(null);raw.forEach(r=>{const v=text(r[j]);frequencies[v]=(frequencies[v]||0)+1});const unique=Object.keys(frequencies).filter(Boolean).sort();
   const numeric=unique.length>0&&unique.every(v=>num(v)!==null);let mode=numeric?'number':unique.length>0&&unique.length<=30?'category':'text';
   if(unique.some(v=>/^0\d+$/.test(v.trim())||/^\d{16,}$/.test(v.trim()))||/^(id|ид|код респондента|идентификатор)(\s|_|$)/i.test(h.trim()))mode='text';
   let mapping=mode==='category'?defaultMapping(unique):Object.create(null);
   let group='',measure=mode==='number'?'scale':'nominal';
   const parts=h.split(' / '), option=parts.at(-1), other=/^(другое|other|иное)(?:\s|$|\()/i.test(option);
   const free=/поле для ввода|текст уточнения|уточнение ответа|свободный ответ|^комментарий|^уточните|^впишите|^specify/i.test(option);
   const marker=unique.length===1&&(flag(unique[0])!==null||unique[0].trim()===option.trim()||/^(другое|other|иное)$/i.test(unique[0].trim()));
   if(free){mode='text';measure='nominal'}
   else if(mode!=='text'&&parts.length>1&&unique.length&&(unique.every(x=>flag(x)!==null)||marker||(!other&&unique.length===1))){mode='checkbox';measure='nominal';group=parts[0]}
   else if(other&&parts.length>1&&unique.length){mode='text';measure='nominal'}
   else if(unique.length&&unique.every(v=>/^\d+\s+место$/.test(v.trim()))){mode='category';measure='ordinal';mapping=defaultMapping(unique,true)}
   return {index:j,source:h,name:'q'+(j+1),label:h,include:true,mode,measure,mapping,value_labels:{},blank:'missing',missing_tokens:[],missing_codes:[],reference_missing:[],group,present:1,absent:0,conflicts:[],reference:'',discrepancies:0,frequencies,input_format:'%Y-%m-%d',date_display:'EDATE10',decimals:mode==='number'?2:0};
  });
  const detected=new Set(configs.filter(c=>c.mode==='checkbox').map(c=>c.group));
  for(const c of configs){
   const parts=c.source.split(' / ');
   if(parts.length>1&&detected.has(parts[0])&&!Object.keys(c.frequencies).some(Boolean)&&!/поле для ввода|уточнение|свободный ответ|^комментарий|^уточните|^впишите/i.test(parts.at(-1))){
    c.mode='checkbox';c.group=parts[0];c.measure='nominal';
   }
  }
  return {rows:raw.length,columns:width,configs,notes:['Файл прочитан в браузере. После закрытия вкладки загрузите его снова.'],sheets,reference:false,positional:false};
 }
 function flag(v){
  const k=String(v).trim().toLowerCase();
  if(['0','нет','no','false','ложь','не выбрано','не выбран','off'].includes(k))return 0;
  if(['1','да','yes','true','истина','выбрано','выбран','on','x','✓','+'].includes(k))return 1;
  return null;
 }
 function template(p){
  const configs=p.configs.map(c=>{
   const keys=['source','index','include','name','label','measure','mode','decimals','group','input_format','date_display','blank','missing_codes','checkboxMode','setName','blankRule'];
   if(c.include)keys.push('missing_tokens');
   if(c.include&&c.mode==='category')keys.push('mapping');
   if(c.include&&c.mode!=='text')keys.push('value_labels');
   return Object.fromEntries(keys.map(k=>[k,c[k]]));
  });
  const active=new Set(configs.filter(c=>c.include).map(c=>c.name));
  return {version:6,configs,options:{trim:p.options?.trim!==false},rules:(p.rules||[]).filter(r=>active.has(r.left)&&active.has(r.right))};
 }
 function transform(p){
  const trim=p.options?.trim!==false,configs=p.configs.filter(c=>c.include),seen=new Set(),errors=[],cols=[],warnings=[];
  if(!raw.length)throw Error('Загрузите данные.');if(!configs.length)throw Error('Не выбраны переменные.');
  for(const c of configs){
   if(!['number','category','text','checkbox',...dateModes].includes(c.mode))throw Error('Недопустимый способ обработки.');
   if(!['nominal','ordinal','scale'].includes(c.measure))throw Error('Недопустимый уровень измерения.');
   const formats={date:['EDATE10','SDATE10','ADATE10','DATE11'],datetime:['DATETIME20','YMDHMS19'],time:['TIME8','TIME5'],duration:['TIME8','DTIME11']};
   if(dateModes.includes(c.mode)&&!formats[c.mode].includes(c.date_display))throw Error('Недопустимый формат даты/времени.');
   if(c.decimals!==undefined&&(!Number.isInteger(+c.decimals)||+c.decimals<0||+c.decimals>15))throw Error('Число десятичных знаков: от 0 до 15.');
   if(/^(all|and|by|eq|ge|gt|le|lt|ne|not|or|to|with)$/i.test(c.name))errors.push(c.name+': служебное слово SPSS. Измените имя.');
   if(!/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(c.name)||seen.has(c.name.toLowerCase()))errors.push(c.name+': имя должно быть уникальным и содержать латинские буквы, цифры или _.');seen.add(c.name.toLowerCase());
   if(!Number.isInteger(c.index)||c.index<0||c.index>=headers.length)throw Error('Некорректный столбец в настройках.');
   const mapping=new Map(),conflicts=new Set();
   for(const [v,code] of Object.entries(c.mapping||{})){
    const k=norm(v,trim);
    if(c.mode==='category'&&mapping.has(k)&&num(mapping.get(k))!==num(code))conflicts.add(k);
    mapping.set(k,code);
   }
   for(const answer of conflicts)errors.push(`${c.name}: «${answer.slice(0,100)}» имеет разные коды после удаления крайних пробелов. Укажите общий код в редакторе.`);
   const codes=c.missing_codes||[];if(codes.length>3||codes.some(x=>num(x)===null))errors.push(c.name+': укажите до трёх числовых кодов пропуска.');
   const tokens=new Set((c.missing_tokens||[]).map(v=>norm(v,trim)));
   if(c.mode==='category'){
    const reverse=new Map();
    for(const [k,value] of mapping){
     const n=num(value);if(!k||tokens.has(k)||n===null)continue;
     if(reverse.has(n)&&reverse.get(n)!==k)errors.push(c.name+': код '+n+' совпадает у «'+reverse.get(n)+'» и «'+k+'». Задайте разные коды.');
     reverse.set(n,k);
    }
   }
   if(c.mode==='checkbox'&&c.setName&&!/^\$[A-Za-z][A-Za-z0-9_]{0,62}$/.test(c.setName))errors.push(c.name+': проверьте имя набора SPSS ($ и латинские буквы).');
    if(c.mode==='checkbox'&&codes.some(x=>[0,1].includes(num(x))))errors.push(c.name+': 0 и 1 — рабочие коды множественного выбора.');
    if(c.mode==='checkbox'&&c.checkboxMode!=='filled'){
    const answers=Object.keys(c.frequencies).map(x=>norm(x,trim)).filter(x=>x&&!tokens.has(x));
    if(new Set(answers).size>1&&answers.some(x=>flag(x)===null))errors.push(c.name+': неоднозначные отметки. Уточните правило выбора.');
   }
   const values=raw.map((r,i)=>{
    const x=norm(r[c.index],trim);if(tokens.has(x))return c.mode==='text'?'':null;
    if(x===''){
     if(c.mode==='text')return '';
     if(c.blank==='reference'){errors.push(c.name+': правило «как в образце» недоступно. Выберите пустую ячейку явно.');return null}
     return c.blank==='zero'?0:['missing','group','conditional'].includes(c.blank)?null:num(c.blank);
    }
    if(c.mode==='text')return x;
    if(c.mode==='checkbox')return c.checkboxMode==='filled'?1:(flag(x)??1);
    if(dateModes.includes(c.mode)){try{return parseDate(x,c)}catch(e){errors.push(`${c.name}, строка ${lines[i]}: дата/время не соответствует формату`);return null}}
    const v=c.mode==='number'?num(x):num(mapping.get(x));if(v===null)errors.push(`${c.name}, строка ${lines[i]}: ${c.mode==='number'?'не число':'нет кода для «'+x.slice(0,40)+'»'}`);return v;
   });
   const labels=Object.create(null);if(c.mode!=='text')for(const [k,v] of Object.entries(c.value_labels||{}))if(num(k)!==null)labels[String(num(k))]=v;
   if(c.mode==='category')for(const [v,code] of mapping){if(!tokens.has(v)&&num(code)!==null&&labels[String(num(code))]===undefined)labels[String(num(code))]=norm(v,trim)}
   if(c.mode==='checkbox'){labels['0']='Не выбрано';labels['1']='Выбрано'}
   for(const k of Object.keys(labels))labels[k]=norm(labels[k],trim);
   cols.push({c,values,labels,label:norm(c.label,trim),missing:codes.map(num)});
  }
  if(errors.length)throw Error(errors.slice(0,25).join('\n')+(errors.length>25?'\nВсего ошибок: '+errors.length:''));
  if(!p.baseOnly){
   const context=p.context||p.configs;
   const byName=new Map(context.filter(c=>c.include).map(c=>[c.name,c]));
   const base=new Map(cols.map(col=>[col.c.name,{...col,values:col.values.slice()}]));
   function baseColumn(c){
    if(!base.has(c.name))base.set(c.name,transform({configs:[c],options:p.options,baseOnly:true}).cols[0]);
    return base.get(c.name);
   }
   const masks=new Map();
   function groupMask(group){
    if(!group)throw Error('Для автоматических нулей укажите группу.');
    if(!masks.has(group)){
     const members=context.filter(c=>c.include&&c.mode==='checkbox'&&c.group===group);
     const mask=new Uint8Array(raw.length);
     for(const c of members){const col=baseColumn(c);col.values.forEach((v,i)=>{if(v===1&&!missing(col,v))mask[i]=1;});}
     masks.set(group,mask);
    }
    return masks.get(group);
   }
   function condition(rule){
    const c=byName.get(rule.variable);
    if(!c||!['eq','ne','gt','ge','lt','le','in','missing','present'].includes(rule.op))throw Error('Некорректное условие: '+rule.variable);
    const col=baseColumn(c),convert=v=>c.mode==='text'?String(v).trim():num(v);
    const targets=String(rule.value??'').split(rule.op==='in'?'|':'\0').map(convert);
    if(!['missing','present'].includes(rule.op)&&(targets.some(v=>v===null||v==='')||(['gt','ge','lt','le'].includes(rule.op)&&c.mode==='text')))throw Error('Укажите допустимое значение условия: '+c.name);
    return i=>{
     const v=col.values[i],m=missing(col,v),t=targets[0];
     if(rule.op==='missing')return m;
     if(rule.op==='present')return !m;
     if(m)return false;
     return ({eq:()=>v===t,ne:()=>v!==t,gt:()=>v>t,ge:()=>v>=t,lt:()=>v<t,le:()=>v<=t,in:()=>targets.includes(v)})[rule.op]();
    };
   }
   for(const col of cols){
    const c=col.c;
    if(c.mode!=='checkbox'||!['group','conditional'].includes(c.blank))continue;
    let test,yes=0,no=null;
    if(c.blank==='group'){const mask=groupMask(c.group);test=i=>!!mask[i]}
    else{
     const rule=c.blankRule;
     if(!rule||!Array.isArray(rule.conditions)||!rule.conditions.length||!['all','any'].includes(rule.join)||rule.conditions.some(r=>!r||r.variable===c.name))throw Error(c.name+': настройте условия обработки пустых ячеек.');
     const tests=rule.conditions.map(condition);
     test=i=>rule.join==='any'?tests.some(f=>f(i)):tests.every(f=>f(i));
     yes=rule.yes==='missing'?null:0;no=rule.no==='zero'?0:null;
    }
    const tokens=new Set((c.missing_tokens||[]).map(v=>norm(v,trim)));
    col.values.forEach((v,i)=>{
     const x=norm(raw[i][c.index],trim),ok=test(i);
     if(x===''&&!tokens.has(x))col.values[i]=ok?yes:no;
     else if(c.blank==='conditional'&&v===1&&!ok)warnings.push({row:lines[i],id:text(raw[i][0]),name:c.name,reason:'Выбран вариант вне условия показа'});
    });
   }
  }
  return {cols,count:raw.length,warnings};
 }
 const missing=(col,v)=>v===null||v===''||col.missing.includes(v);
 function display(col,v,codes=false){
  if(v===null||v==='')return null;if(codes)return v;
  if(col.labels[String(v)]!==undefined)return col.labels[String(v)];
  const c=col.c;if(dateModes.includes(c.mode)){
   if(c.mode==='time'||c.mode==='duration'){const sec=Math.abs(Math.trunc(v));return (v<0?'-':'')+[Math.floor(sec/3600),Math.floor(sec/60)%60,sec%60].map(x=>String(x).padStart(2,'0')).join(':')}
   const d=new Date(epoch+v*1000),iso=d.toISOString(),y=iso.slice(0,4),m=iso.slice(5,7),day=iso.slice(8,10);
   if(c.mode==='datetime')return iso.slice(0,19).replace('T',' ');
   return c.date_display==='ADATE10'?`${m}/${day}/${y}`:c.date_display==='SDATE10'?`${y}/${m}/${day}`:c.date_display==='DATE11'?`${day}-${['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'][+m-1]}-${y}`:`${day}.${m}.${y}`;
  }return v;
 }
 function preview(p){const d=transform(p),row=Math.max(0,+p.row||0),col=Math.max(0,+p.col||0),rc=Math.max(1,Math.min(100,+p.row_count||10)),cc=Math.max(1,Math.min(150,+p.col_count||10)),cols=d.cols.slice(col,col+cc);return {columns:cols.map(x=>({name:x.c.name,label:x.label})),rows:Array.from({length:Math.max(0,Math.min(rc,d.count-row))},(_,i)=>cols.map(x=>display(x,x.values[row+i],p.codes))),row,col,total_rows:d.count,total_columns:d.cols.length}}
 function selection(p,d){if(!p.selected?.length)throw Error('Выберите переменные.');return p.selected.map(n=>{const c=d.cols.find(c=>c.c.name===n);if(!c)throw Error('Переменная исключена или переименована: '+n);return c})}
 function checks(p){
  const d=transform(p),rows=[];
  const issue=(i,kind,n,v,reason)=>rows.push([lines[i],text(raw[i][0]),kind,n,v,reason]);
  if(p.kind==='range'){
   const lo=num(p.min),hi=num(p.max);if(lo===null||hi===null||lo>hi)throw Error('Укажите корректный диапазон.');
   for(const col of selection(p,d)){if(col.c.mode==='text')throw Error('Для диапазона нужны числовые переменные.');col.values.forEach((v,i)=>{if(!missing(col,v)&&(v<lo||v>hi))issue(i,'Диапазон',col.c.name,v,`Вне [${lo}; ${hi}]`)})}
  }else if(p.kind==='uniform'){
   const cols=selection(p,d),minimum=+p.minimum,threshold=+p.threshold;
   if(!Number.isInteger(minimum)||minimum<2||cols.length<minimum||!(threshold>0&&threshold<=100))throw Error('Проверьте порог и минимум валидных ответов.');
   if(cols.some(c=>!['number','category','checkbox'].includes(c.c.mode)))throw Error('Выберите вопросы без текста и дат.');
   for(let i=0;i<d.count;i++){const values=cols.map(c=>c.values[i]).filter((v,j)=>!missing(cols[j],v));if(values.length<minimum)continue;const freq=new Map();values.forEach(v=>freq.set(v,(freq.get(v)||0)+1));const [v,n]=[...freq].sort((a,b)=>b[1]-a[1])[0];if(100*n/values.length>=threshold)issue(i,'Однообразие',cols.map(c=>c.c.name).join(', '),v,`${n} из ${values.length} валидных ответов (${(100*n/values.length).toFixed(1)}%) имеют один код`)}
  }else if(p.kind==='quality'){
   const ids=new Map();
   raw.forEach((r,i)=>{const id=text(r[0]);if(id){if(ids.has(id))issue(i,'ID','ID',id,'Повтор ID (первая строка '+lines[ids.get(id)]+')');else ids.set(id,i)}});
   for(const w of d.warnings)rows.push([w.row,w.id,'Фильтр',w.name,1,w.reason]);
   const groups=new Map();
   for(const col of d.cols)if(col.c.mode==='checkbox'&&col.c.group){if(!groups.has(col.c.group))groups.set(col.c.group,[]);groups.get(col.c.group).push(col)}
   for(const col of d.cols){
    if(col.c.mode!=='checkbox'||!/^(другое|other|иное)(?:\s|$|\()/i.test(col.c.source.split(' / ').at(-1)))continue;
    const field=d.cols.find(x=>x.c.index===col.c.index+1&&x.c.mode==='text'&&/поле для ввода|уточнение|свободный ответ|^комментарий|^уточните/i.test(x.c.source.split(' / ').at(-1)));
    if(!field)continue;
    for(let i=0;i<d.count;i++){
     if(col.values[i]===1&&missing(field,field.values[i]))issue(i,'Другое',col.c.name,1,'Нет текстового уточнения');
     if(col.values[i]!==1&&!missing(field,field.values[i]))issue(i,'Другое',field.c.name,'Заполнено','Уточнение без отметки Другое');
    }
   }
   for(const [group,cols] of groups){
    const exclusive=cols.filter(col=>/затрудняюсь ответить|ничего из перечисленного|^нет ответа|^ни один/i.test(col.c.source.split(' / ').at(-1)));
    for(let i=0;i<d.count;i++){
     const chosen=cols.filter(c=>c.values[i]===1);
     if(exclusive.some(c=>c.values[i]===1)&&chosen.length>1)issue(i,'Множественный выбор',group,chosen.length,'Взаимоисключающие ответы');
     if(+p.maximum>0&&chosen.length>+p.maximum)issue(i,'Множественный выбор',group,chosen.length,'Превышено число вариантов');
    }
   }
  }else if(p.kind==='logic'){
   if(!p.rules?.length)throw Error('Добавьте правило.');
   function condition(n,op,x,i){const col=d.cols.find(c=>c.c.name===n);if(!col)throw Error('Нет переменной '+n);const v=col.values[i],m=missing(col,v);if(op==='missing')return m;if(op==='present')return !m;if(m)return false;const target=col.c.mode==='text'?String(x):num(x);if(target===null)throw Error(n+': укажите числовой код.');return op==='eq'?v===target:op==='ne'?v!==target:op==='gt'?v>target:op==='lt'?v<target:false}
   p.rules.forEach((r,ri)=>{for(let i=0;i<d.count;i++)if(condition(r.left,r.left_op,r.left_value,i)&&condition(r.right,r.right_op,r.right_value,i))issue(i,'Логика',r.left+' → '+r.right,d.cols.find(c=>c.c.name===r.right).values[i],'Запрещённое сочетание, правило '+(ri+1))});
  }else throw Error('Неизвестная проверка.');
  return {columns:['Строка','ID из первого столбца','Проверка','Переменная','Значение / код','Причина'],rows,count:rows.length,note:'Результаты требуют проверки исследователем. Строки не удаляются; пропуски исключены из диапазона и однообразия. Однообразие сравнивает одинаковые числовые коды.'};
 }
 const ordered=values=>[...new Set(values)].sort((a,b)=>typeof a==='number'&&typeof b==='number'?a-b:String(a).localeCompare(String(b),'ru'));
 const pct=(n,d)=>d?Math.round(n/d*10000)/100:null;
 function distributions(p){
  const d=transform(p),cols=selection(p,d),tables=[];
  if(p.two_way){
   if(cols.length!==2||cols[0]===cols[1])throw Error('Выберите два разных вопроса.');let [a,b]=cols;if(p.transpose)[a,b]=[b,a];
   const valid=Array.from({length:d.count},(_,i)=>i).filter(i=>!missing(a,a.values[i])&&!missing(b,b.values[i]));const av=ordered(valid.map(i=>a.values[i])),bv=ordered(valid.map(i=>b.values[i]));
   if(av.length*bv.length>250000||bv.length>1000)throw Error('Слишком много сочетаний. Выберите вопросы с меньшим числом вариантов.');
   const xIndex=new Map(av.map((v,i)=>[v,i])),yIndex=new Map(bv.map((v,i)=>[v,i]));
   const matrix=av.map(()=>bv.map(()=>0));for(const i of valid)matrix[xIndex.get(a.values[i])][yIndex.get(b.values[i])]++;
   const rt=matrix.map(r=>r.reduce((a,b)=>a+b,0)),ct=bv.map((_,j)=>matrix.reduce((s,r)=>s+r[j],0)),basis=p.basis||'count';
   const cell=(n,den)=>basis==='count'?n:pct(n,den);
   const rows=av.map((x,i)=>[display(a,x),...bv.map((_,j)=>cell(matrix[i][j],basis==='row'?rt[i]:basis==='column'?ct[j]:valid.length)),cell(rt[i],basis==='row'?rt[i]:valid.length)]);
   rows.push(['Всего',...ct.map(n=>cell(n,basis==='column'?n:valid.length)),cell(valid.length,valid.length)]);
   tables.push({title:a.label+' × '+b.label,columns:[a.label,...bv.map(v=>String(display(b,v))),'Всего'],rows,note:`Строки: ${a.label}. Столбцы: ${b.label}. Полных пар: ${valid.length} из ${d.count}. Пропуски исключены. Показатель: ${{count:'количество людей',row:'% по строке',column:'% по столбцу',total:'% от всех полных пар'}[basis]}.`});
  }else{
   const fields=p.fields||['percent','valid','count'];if(!fields.length||fields.some(f=>!['percent','valid','count'].includes(f)))throw Error('Выберите столбцы распределения.');
   const done=new Set();
   for(const col of cols){
    if(p.grouped&&col.c.mode==='checkbox'&&col.c.group){
     const group=col.c.group;
     if(done.has(group))continue;done.add(group);
     const members=d.cols.filter(x=>x.c.mode==='checkbox'&&x.c.group===group);
     const valid=Array.from({length:d.count},(_,i)=>i).filter(i=>members.some(x=>!missing(x,x.values[i])));
     const counts=members.map(x=>x.values.filter(v=>v===1).length),total=counts.reduce((a,b)=>a+b,0);
     const row=(name,n)=>[name,...fields.map(f=>f==='count'?n:f==='valid'?pct(n,valid.length):pct(n,total))];
     const items=members.map((x,i)=>({label:x.label.split(' / ').at(-1),count:counts[i]}));
     if(p.sortGroup)items.sort((a,b)=>b.count-a.count);
     const rows=items.map(x=>row(x.label,x.count));
     rows.push(row('Всего',total));
     tables.push({title:group,columns:['Вариант ответа',...fields.map(f=>({percent:'% ответов',valid:'% респондентов',count:'Количество людей'}[f]))],rows,note:'База: '+valid.length+' респондентов с хотя бы одним валидным значением группы из '+d.count+'. Всего выборов: '+total+'. Без весов.'});
     continue;
    }
    const valid=col.values.filter(v=>!missing(col,v)).length;const values=ordered([...col.values.filter(v=>v!==null&&v!==''),...Object.keys(col.labels).map(v=>col.c.mode==='text'?v:num(v)).filter(v=>v!==null)]);
    function row(label,n,miss=false,total=false){const v={percent:pct(n,d.count),valid:miss?null:total?(valid?100:null):pct(n,valid),count:n};return [label,...fields.map(f=>v[f])]}
    const freq=new Map();for(const v of col.values)freq.set(v,(freq.get(v)||0)+1);
    const rows=values.map(v=>row(String(display(col,v))+(missing(col,v)?' [пропуск]':''),freq.get(v)||0,missing(col,v)));
    const empty=col.values.filter(v=>v===null||v==='').length;if(empty)rows.push(row('Системный пропуск / пусто',empty,true));rows.push(row('Всего',d.count,false,true));
    tables.push({title:col.label,columns:['Вопрос / вариант ответа',...fields.map(f=>({percent:'% ответов',valid:'% валидных ответов',count:'Количество людей'}[f]))],rows,note:`Всего респондентов: ${d.count}. Валидных: ${valid}. % ответов — от всех; % валидных — без пропусков. Без весов.`});
   }
  }return {tables};
 }
 function workbook(tables){const book=XLSX.utils.book_new();tables.forEach((tab,i)=>{const sheet=XLSX.utils.aoa_to_sheet([[tab.title],[tab.note],tab.columns,...tab.rows]);sheet['!cols']=tab.columns.map((_,j)=>({wch:j===0?65:22}));sheet['!rows']=[{hpt:36},{hpt:55},{hpt:34}];sheet['!merges']=[{s:{r:0,c:0},e:{r:0,c:tab.columns.length-1}},{s:{r:1,c:0},e:{r:1,c:tab.columns.length-1}}];XLSX.utils.book_append_sheet(book,sheet,'Распределение '+(i+1))});return XLSX.write(book,{bookType:'xlsx',type:'array',compression:true})}
 async function reportFile(report,format){
  if(format==='xlsx')return new Blob([workbook(report.tables)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  const D=ExportLib.Docx,children=[new D.Paragraph({text:'Распределения ответов',heading:D.HeadingLevel.TITLE})];
  for(const t of report.tables){children.push(new D.Paragraph({text:t.title,heading:D.HeadingLevel.HEADING_1}),new D.Paragraph(t.note));for(let start=1;start<t.columns.length;start+=7){const ids=[0,...Array.from({length:Math.min(7,t.columns.length-start)},(_,j)=>start+j)];children.push(new D.Table({width:{size:100,type:D.WidthType.PERCENTAGE},rows:[t.columns,...t.rows].map((r,i)=>new D.TableRow({tableHeader:i===0,children:ids.map(j=>new D.TableCell({children:[new D.Paragraph({children:[new D.TextRun({text:r[j]===null?'':String(r[j]),bold:i===0})]})]}))}))}))}}
  return D.Packer.toBlob(new D.Document({sections:[{properties:{page:{size:{orientation:D.PageOrientation.LANDSCAPE}}},children}]}));
 }
 const quote=s=>"'"+String(s).replace(/[\r\n\t]/g,' ').replace(/'/g,"''")+"'";
 function spss(p,d){
  const lines=["* SurveyBridge: распакуйте комплект в C:\\SurveyBridge или измените CD ниже.","SET UNICODE=ON.","SET DECIMAL=DOT.","CD 'C:\\SurveyBridge'.","GET DATA /TYPE=XLSX /FILE='survey.xlsx' /SHEET=NAME 'SPSS_Import' /CELLRANGE=FULL /READNAMES=ON /DATATYPEMIN PERCENTAGE=100 /LEADINGSPACES IGNORE=NO /TRAILINGSPACES IGNORE=NO."];
  const groups=new Map();
  for(const col of d.cols){const c=col.c,n=c.name;
   if(c.mode==='text'){
    const bytes=Math.max(1,...col.values.map(v=>new TextEncoder().encode(v||'').length));if(bytes>32766)throw Error(n+': текст длиннее допустимой строки импорта SPSS (32766 байт).');
    lines.push(`COMPUTE ${n}=SUBSTR(${n},2).`,`ALTER TYPE ${n} (A${bytes}).`);
   }else{
    lines.push(`ALTER TYPE ${n} (F40.12).`);
    const fmt=dateModes.includes(c.mode)?c.date_display:`F20.${Math.max(0,Math.min(15,+c.decimals||0))}`;
    lines.push(`FORMATS ${n} (${fmt}).`);
    if(col.missing.length)lines.push(`MISSING VALUES ${n} (${col.missing.join(', ')}).`);
    const labels=Object.entries(col.labels);if(labels.length)lines.push(`VALUE LABELS ${n}\n`+labels.map(([k,v])=>` ${num(k)} ${quote(v)}`).join('\n')+'.');
   }
   lines.push(`VARIABLE LABELS ${n} ${quote(col.label)}.`,`VARIABLE LEVEL ${n} (${c.mode==='text'?'NOMINAL':c.measure.toUpperCase()}).`);
   if(c.mode==='checkbox'&&c.group){if(!groups.has(c.group))groups.set(c.group,[]);groups.get(c.group).push(n)}
  }
  let i=0;const usedSets=new Set();
  for(const [label,names] of groups)if(names.length>1){
   const custom=[...new Set(d.cols.filter(x=>names.includes(x.c.name)).map(x=>x.c.setName).filter(Boolean))];
   if(custom.length>1||custom.some(n=>!/^\$[A-Za-z][A-Za-z0-9_]{0,62}$/.test(n)))throw Error('Проверьте имя набора SPSS: '+label);
   let name=custom[0];if(!name){do{name='$set'+(++i)}while(usedSets.has(name.toLowerCase())||d.cols.some(x=>x.c.setName?.toLowerCase()===name.toLowerCase()))}
   if(usedSets.has(name.toLowerCase()))throw Error('Имя набора SPSS повторяется: '+name);
   usedSets.add(name.toLowerCase());
   lines.push(`MRSETS /MDGROUP NAME=${name} LABEL=${quote(label)} VARIABLES=${names.join(' ')} VALUE=1.`);
  }
  lines.push('EXECUTE.',"SAVE OUTFILE='survey.sav' /COMPRESSED.");return '\ufeff'+lines.join('\r\n');
 }
 async function exportData(p){
  const d=transform(p),book=XLSX.utils.book_new(),names=d.cols.map(c=>c.c.name);
  const rows=Array.from({length:d.count},(_,i)=>d.cols.map(c=>c.values[i]));
  const sheet=XLSX.utils.aoa_to_sheet([names,...rows]);sheet['!cols']=names.map(()=>({wch:24}));XLSX.utils.book_append_sheet(book,sheet,'Data');
  const importRows=rows.map(r=>r.map((v,j)=>d.cols[j].c.mode==='text'?'~'+(v||''):v));
  XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([names,...importRows]),'SPSS_Import');
  const zip=new ExportLib.JSZip();zip.file('survey.xlsx',XLSX.write(book,{bookType:'xlsx',type:'array',compression:true}));zip.file('import.sps',spss(p,d));
  zip.file('template.json',JSON.stringify(template(p),null,2));
  zip.file('dictionary.json',JSON.stringify(d.cols.map(c=>({name:c.c.name,label:c.label,mode:c.c.mode,measure:c.c.measure,values:c.labels,missing:c.missing})),null,2));
  zip.file('ПРОЧИТАЙТЕ.txt','1. Распакуйте весь комплект в C:\\SurveyBridge. Или измените строку CD в import.sps на вашу папку.\r\n2. Откройте import.sps в SPSS с поддержкой Unicode и выполните все команды.\r\n3. Будет создан survey.sav.\r\n\r\nЛист Data в Excel содержит подготовленные значения. Служебный лист SPSS_Import содержит маркер ~ перед текстом; команды удаляют маркер. Это сохраняет String, ведущие нули и пустые текстовые ячейки при импорте. Не редактируйте служебный лист вручную. Даты хранятся числом секунд SPSS; формат задаётся командами.\r\nПрямой SAV в браузере не создаётся. Анкета обработана на вашем устройстве.\r\n');
  return zip.generateAsync({type:'blob',compression:'DEFLATE'});
 }
 async function route(path,p){
  let data;if(path==='/load')data=load(p);else if(path==='/preview')data=preview(p);else if(path==='/checks')data=checks(p);else if(path==='/distributions')data=distributions(p);else if(path==='/distributions-export')return {json:async()=>null,blob:async()=>reportFile(distributions(p),p.format)};else if(path==='/export')return {json:async()=>null,blob:async()=>exportData(p)};else throw Error('Неизвестная операция.');
  return {json:async()=>data,blob:async()=>new Blob([JSON.stringify(data)])};
 }
 return {template,route,load,transform,preview,checks,distributions,reportFile,exportData,parseDate,spss,defaultMapping,seriesMappings};
})();

/* Local batch operations. Matching is case-sensitive and order-independent. */
const SurveyBatch=(()=>{
 const key=(s,trim)=>trim?s.trim():s;
 const values=(c,trim)=>[...new Set(Object.keys(c.frequencies).map(s=>key(s,trim)).filter(Boolean))].sort();
 function classify(c,trim){
  const n=Object.keys(c.frequencies).length-(Object.hasOwn(c.frequencies,'')?1:0);
  const title=c.source.trim();
  const other=/(?:^|[\s/(])(друго[ейя]|иное|свой вариант|уточнит|комментар|впишите|other|specify|свободный ответ)/i.test(title);
  const id=/(?:^|[\s/_])(id|ид|идентификатор|e-?mail|телефон|фио|почта)(?:$|[\s/_])/i.test(title);
  const v=n<=60?values(c,trim):[];
  let reason='',group='',label='';
  if(c.mode==='checkbox'&&c.group?.trim()){group='check:'+c.group;label=c.group}
  else if(!n)reason='Пустой столбец';
  else if(other)reason='Другое или уточнение';
  else if(id)reason='Возможный идентификатор';
  else if(c.mode==='checkbox'){
   if(!c.group?.trim())reason='Без группы';
   else {group='check:'+c.group;label=c.group}
  }else if(c.mode==='category'||c.mode==='number'){
   if(v.length===1)reason='Один вариант';
   else if(v.length>=2&&v.length<=(c.mode==='number'?12:30)){
    group=c.mode+':'+JSON.stringify(v);label=v.slice(0,4).join(' · ')+(v.length>4?' …':'')
   }
  }
  return {group,label,reason,v,n,eligible:!other&&!id&&n>0&&n<=60&&c.mode==='category'}
 }
 function scan(configs,trim){
  const rows=configs.map(c=>classify(c,trim)),groups=new Map();
  const expected=new Map();
  configs.forEach(c=>{if(c.mode==='checkbox'&&c.source.includes(' / ')){const key=c.source.split(' / ')[0];if(!expected.has(key))expected.set(key,new Set());expected.get(key).add(c.group||'')}});
  configs.forEach((c,i)=>{if(c.mode==='checkbox'&&expected.get(c.source.split(' / ')[0])?.size>1&&!rows[i].reason)rows[i].reason='Разные группы одного вопроса'});
  rows.forEach((r,i)=>{
   if(!configs[i].include||!r.group)return;
   if(!groups.has(r.group))groups.set(r.group,{ids:[],label:r.label,type:configs[i].mode});
   groups.get(r.group).ids.push(i)
  });
  return {rows,groups:[...groups.values()].filter(g=>g.ids.length>1).sort((a,b)=>b.ids.length-a.ids.length)}
 }
 function validatePairs(pairs,trim){
  if(!Array.isArray(pairs)||pairs.length<2||pairs.length>100)throw Error('Для шкалы нужно от 2 до 100 вариантов.');
  const result=new Map(),used=new Set();
  for(const pair of pairs){
   if(!Array.isArray(pair)||pair.length!==2||typeof pair[0]!=='string'||!pair[0].trim())throw Error('Проверьте подписи шкалы.');
   const s=key(pair[0],trim),k=pair[1];
   if(typeof k!=='number'||!Number.isFinite(k))throw Error('Для каждого варианта укажите числовой код.');
   if(result.has(s)||used.has(k))throw Error('Подписи и коды в шкале должны быть уникальны.');
   result.set(s,k);used.add(k)
  }
  return result
 }
 function fromColumn(c,trim){
  if(!classify(c,trim).eligible||!c.include)throw Error('Выберите включённую категориальную переменную без уточнений и идентификаторов.');
  const pairs=new Map();
  for(const [s,k] of Object.entries(c.mapping)){
   if(!s.trim())continue;
   const v=key(s,trim);
   if(k==null||String(k).trim()===''||pairs.has(v)&&pairs.get(v)!==Number(k))throw Error('Проверьте коды ответов.');
   pairs.set(v,Number(k))
  }
  const dict=validatePairs([...pairs],trim);
  if(values(c,trim).some(v=>!dict.has(v)))throw Error('Сначала задайте коды всем ответам.');
  return [...dict]
 }
 function applyScale(c,pairs,trim){
  const r=classify(c,trim),dict=validatePairs(pairs,trim);
  if(!c.include||!r.eligible)throw Error('Для шкалы подходят только включённые категории без уточнений.');
  if(c.missing_codes.length||c.missing_tokens.length||c.blank!=='missing'||Object.keys(c.value_labels||{}).length)
   throw Error('Есть особые правила пропусков или собственные метки. Проверьте вручную.');
  const target=new Set([...r.v,...Object.keys(c.mapping).map(v=>key(v,trim)).filter(Boolean)]);
  if(target.size!==dict.size||[...target].some(s=>!dict.has(s)))throw Error('Список ответов отличается от шкалы.');
  const names=new Set([...Object.keys(c.frequencies),...Object.keys(c.mapping)]);
  return {...c,mapping:Object.fromEntries([...names].filter(s=>s.trim()).map(s=>[s,dict.get(key(s,trim))]))}
 }
 function align(t,configs){
  if(!Array.isArray(t)||t.length!==configs.length||t.some(c=>typeof c?.source!=='string'))throw Error('Набор столбцов не совпадает с шаблоном.');
  if(t.every((c,i)=>c.source===configs[i].source))return {list:t,moved:[]};
  const names=new Map(t.map((c,i)=>[c.source,i]));
  if(names.size!==t.length||new Set(configs.map(c=>c.source)).size!==t.length||configs.some(c=>!names.has(c.source)||!c.source.trim()||/^Столбец \d+$/.test(c.source)))
   throw Error('Для перестановки нужны одинаковые уникальные заголовки. Проверьте столбцы.');
  const list=configs.map(c=>t[names.get(c.source)]);
  return {list,moved:list.filter((c,i)=>c!==t[i]).map(c=>c.source)}
 }
 return {scan,validatePairs,fromColumn,applyScale,align}
})();
if(typeof module!=='undefined')module.exports=SurveyBatch;

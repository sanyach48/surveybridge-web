const $=id=>document.getElementById(id);
let configs=[],current=0,chosen=new Set(),needsConfirm=false,rules=[],page={row:0,col:0,total_rows:0,total_columns:0},lastCheck=null;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clone=x=>JSON.parse(JSON.stringify(x));
const modes=[['number','Число'],['category','Категория / бинарный ответ'],['text','Открытый ответ'],['checkbox','Вариант множественного выбора'],['date','Дата'],['datetime','Дата и время'],['time','Время'],['duration','Продолжительность']];
const dateModes=['date','datetime','time','duration'];
const inputFormats={date:[['%d.%m.%Y','ДД.ММ.ГГГГ'],['%Y-%m-%d','ГГГГ-ММ-ДД'],['%d/%m/%Y','ДД/ММ/ГГГГ'],['%m/%d/%Y','ММ/ДД/ГГГГ']],datetime:[['%Y-%m-%d %H:%M:%S','ГГГГ-ММ-ДД ЧЧ:ММ:СС'],['%d.%m.%Y %H:%M:%S','ДД.ММ.ГГГГ ЧЧ:ММ:СС'],['%d.%m.%Y %H:%M','ДД.ММ.ГГГГ ЧЧ:ММ'],['%Y-%m-%dT%H:%M:%S','ГГГГ-ММ-ДДTЧЧ:ММ:СС']],time:[['%H:%M:%S','ЧЧ:ММ:СС'],['%H:%M','ЧЧ:ММ'],['%I:%M %p','ЧЧ:ММ AM/PM']],duration:[['duration','ЧЧ:ММ:СС (часы могут быть больше 24)']]};
const outputFormats={date:[['EDATE10','ДД.ММ.ГГГГ'],['SDATE10','ГГГГ/ММ/ДД'],['ADATE10','ММ/ДД/ГГГГ'],['DATE11','ДД-МЕС-ГГГГ']],datetime:[['DATETIME20','Дата + время (DATETIME)'],['YMDHMS19','ГГГГ-ММ-ДД ЧЧ:ММ:СС']],time:[['TIME8','ЧЧ:ММ:СС'],['TIME5','ЧЧ:ММ']],duration:[['TIME8','Часы:минуты:секунды'],['DTIME11','Дни + время']]};
inputFormats.date.push(['%Y-%m-%d %H:%M:%S','ГГГГ-ММ-ДД ЧЧ:ММ:СС (дата Excel)'],['%d.%m.%y','ДД.ММ.ГГ (00–68 → 2000–2068; 69–99 → 1969–1999)']);
inputFormats.datetime.push(['%Y-%m-%d %H:%M','ГГГГ-ММ-ДД ЧЧ:ММ']);
async function api(path,p){return BrowserEngine.route(path,p)}
function payload(){if(!configs.length)throw Error('Загрузите данные.');return {configs,options:{trim:$('trim').checked}}}
function select(id,options,value,extra=''){return `<select id="${id}" ${extra}>${options.map(([v,t])=>`<option value="${esc(v)}" ${String(v)===String(value)?'selected':''}>${esc(t)}</option>`).join('')}</select>`}
function table(columns,rows){return `<table><thead><tr>${columns.map(c=>`<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(v=>`<td>${v===null||v===undefined?'—':esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>`}
function download(blob,name){let a=document.createElement('a');const url=URL.createObjectURL(blob);a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
async function b64(file){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.onerror=reject;r.readAsDataURL(file)})}
function answers(c){return Object.keys(c.frequencies).filter(v=>v.trim()!=='')}
function answerKey(v){return $('trim').checked?v.trim():v}
function codeRows(c){
 const rows=Object.entries(c.frequencies);
 if(c.mode==='category')for(const v of Object.keys(c.mapping))if(!Object.hasOwn(c.frequencies,v))rows.push([v,0]);
 return rows;
}
function setCode(c,answer,value){
 for(const [v] of codeRows(c))if(answerKey(v)===answerKey(answer))Object.defineProperty(c.mapping,v,{value,writable:true,enumerable:true,configurable:true});
 c.value_labels={};
}
function invalidate(all=false){dirty=true;validate(all);backupSettings();paging(true);lastCheck=null;$('checkResults').innerHTML='';$('checkSummary').textContent='';$('distTables').innerHTML='';$('previewTable').innerHTML='';$('pageInfo').textContent='Настройки изменены — обновите просмотр.'}
function refreshLists(){
 for(let id of ['checkVars','distVars']){const old=new Set([...$(id).selectedOptions].map(o=>o.value));$(id).innerHTML=configs.filter(c=>c.include).map(c=>`<option value="${esc(c.name)}" ${old.has(c.name)?'selected':''}>${esc(c.name)} — ${esc(c.label)}</option>`).join('')}
 renderRules();
}
function renderList(){const query=$('search').value.toLowerCase();$('variableList').innerHTML=configs.map((c,i)=>({c,i})).filter(({c,i})=>visible(c,i)).map(({c,i})=>`<div class="item ${issues.has(i)?'bad':''} ${i===current?'active':''}"><input type="checkbox" data-chosen="${i}" aria-label="Выбрать ${esc(c.name)}" ${chosen.has(i)?'checked':''}><button type="button" data-open="${i}"><b>${issues.has(i)?'Ошибка · ':''}${i+1}. ${esc(c.name)}</b>${c.include?'':' · исключена'}<br>${esc(c.source)}<br><small>${esc(modes.find(([v])=>v===c.mode)?.[1]||c.mode)}</small></button></div>`).join('');
 $('variableList').querySelectorAll('[data-open]').forEach(el=>el.onclick=()=>{current=+el.dataset.open;render();if(innerWidth<=940)$('editor').parentElement.scrollIntoView()});
 $('variableList').querySelectorAll('[data-chosen]').forEach(el=>el.onchange=()=>{el.checked?chosen.add(+el.dataset.chosen):chosen.delete(+el.dataset.chosen);renderTargets()});
}
const bulkOptions=[
 ['mode','Способ обработки'],['measure','Уровень измерения'],['include','Включение в экспорт'],
 ['decimals','Количество знаков после запятой'],['input_format','Формат входящей даты/времени'],['date_display','Формат отображения в SPSS'],
 ['missing_codes','Числовые коды пропусков'],['missing_tokens','Текстовые обозначения пропусков'],
 ['blank','Обработка пустых ячеек'],['blankRule','Условия обработки пропусков'],
 ['group','Группа множественного выбора'],['setName','Имя набора SPSS'],['checkboxMode','Правило выбора'],['mapping','Коды ответов']
];
const clearBulk=()=>bulkOptions.forEach(([v])=>$('bulk_'+v).checked=false);
$('clearBulk').onclick=clearBulk;
$('pickBulk').onclick=()=>bulkOptions.forEach(([v])=>{if(!$('bulk_'+v).disabled)$('bulk_'+v).checked=true});
$('clearTargets').onclick=()=>{chosen.clear();renderList();renderTargets()};
$('pickTargets').onclick=()=>{configs.forEach((c,i)=>{if(targetVisible(c,i))chosen.add(i)});renderList();renderTargets()};
$('resetBulk').onclick=()=>{clearBulk();$('targetSearch').value='';$('clearTargets').click()};
$('targetSearch').oninput=()=>renderTargets();
function targetVisible(c,i){return i!==current&&(c.name+' '+c.source).toLowerCase().includes($('targetSearch').value.toLowerCase())}
function canCopy(field,c){
 if(['group','setName','checkboxMode','blankRule'].includes(field))return c.mode==='checkbox';
 if(['input_format','date_display'].includes(field))return dateModes.includes(c.mode);
 if(field==='decimals')return c.mode==='number';
 if(field==='mapping')return c.mode==='category';
 if(['blank','missing_codes'].includes(field))return c.mode!=='text';
 return true;
}
function updateBulkFields(c){for(const [v] of bulkOptions){const el=$('bulk_'+v);el.disabled=!canCopy(v,c);if(el.disabled)el.checked=false;el.parentElement.hidden=el.disabled;}}
function info(text){return `<span class="info" tabindex="0" role="note" aria-label="${esc(text)}">i<span class="infoTip">${esc(text)}</span></span>`}
const conditionOps=[['eq','Равно'],['ne','Не равно'],['gt','Больше'],['ge','Больше или равно'],['lt','Меньше'],['le','Меньше или равно'],['in','В перечне (через |)'],['missing','Пропуск'],['present','Не пропуск']];
function defaultRule(c){return {join:'all',yes:'zero',no:'missing',conditions:[{variable:configs.find(x=>x.include&&x!==c)?.name||'',op:'eq',value:''}]}}
function conditionalEditor(c){
 const rule=c.blankRule||defaultRule(c),variables=configs.filter(x=>x.include&&x!==c).map(x=>[x.name,x.name+' — '+x.label]);
 return `<div class="conditionBox"><h3>Условия обработки пустых ячеек ${info('Используются коды ответов до автоматической обработки пустых ячеек. Заполненные ответы сохраняются.')}</h3>
 <label>Объединение${select('conditionJoin',[['all','И — все условия'],['any','ИЛИ — любое условие']],rule.join)}</label>
 ${rule.conditions.map((r,i)=>{
  const source=configs.find(x=>x.name===r.variable),choices=source?.mode==='category'?Object.entries(source.mapping).map(([v,k])=>[k,v]):source?.mode==='checkbox'?[[0,'Не выбрано'],[1,'Выбрано']]:[];
  return `<div class="conditionRow"><label>Переменная${select('condVar'+i,variables,r.variable)}</label><label>Оператор${select('condOp'+i,conditionOps,r.op)}</label><label>Код / текст<input id="condValue${i}" value="${esc(r.value)}" list="condList${i}" ${['missing','present'].includes(r.op)?'disabled':''}><datalist id="condList${i}">${choices.map(([v,t])=>`<option value="${esc(v)}">${esc(t)}</option>`).join('')}</datalist></label><button class="secondary" data-remove-condition="${i}" ${rule.conditions.length===1?'disabled':''}>Удалить</button></div>`
 }).join('')}
 <button id="addCondition" class="secondary">Добавить условие</button>
 <div class="row"><label>Если выполнено${select('conditionYes',[['zero','0 — не выбрано'],['missing','Системный пропуск']],rule.yes)}</label><label>В остальных случаях${select('conditionNo',[['missing','Системный пропуск'],['zero','0 — не выбрано']],rule.no)}</label></div>
 </div>`;
}
function bindConditions(c){
 if(c.mode!=='checkbox'||c.blank!=='conditional')return;
 function update(fn){remember();c.blankRule=c.blankRule||defaultRule(c);fn(c.blankRule);invalidate(true);render()}
 const rule=c.blankRule||defaultRule(c);
 for(const [id,k] of [['conditionJoin','join'],['conditionYes','yes'],['conditionNo','no']])$(id).onchange=e=>update(r=>r[k]=e.target.value);
 rule.conditions.forEach((r,i)=>{for(const [prefix,key] of [['condVar','variable'],['condOp','op'],['condValue','value']])$(prefix+i).onchange=e=>update(r=>r.conditions[i][key]=e.target.value)});
 $('addCondition').onclick=()=>update(r=>r.conditions.push(defaultRule(c).conditions[0]));
 $('editor').querySelectorAll('[data-remove-condition]').forEach(b=>b.onclick=()=>update(r=>r.conditions.splice(+b.dataset.removeCondition,1)));
}
function renameReferences(oldName,newName){
 for(const r of rules)for(const side of ['left','right'])if(r[side]===oldName)r[side]=newName;
 for(const c of configs)for(const r of c.blankRule?.conditions||[])if(r.variable===oldName)r.variable=newName;
}
function groupEditor(c){
 const groups=[...new Set(configs.filter(x=>x.mode==='checkbox'&&x.group).map(x=>x.group))];
 const members=configs.filter(x=>x.mode==='checkbox'&&x.group&&x.group===c.group);
 return `<label>Название группы множественного выбора ${info('Одинаковое название объединяет варианты в MRSETS при экспорте SPSS и в общих распределениях.')}<input id="group" list="groupNames" value="${esc(c.group)}"><datalist id="groupNames">${groups.map(g=>`<option value="${esc(g)}"></option>`).join('')}</datalist></label>
 <label>Имя набора в SPSS ${info('Например $reasons. Оставьте пустым для автоматического имени.')}<input id="setName" value="${esc(c.setName||'')}" placeholder="$set1"></label>
 <small>${members.length} переменных в группе · ${esc(members.map(x=>x.name).join(', '))}</small>
 <div class="toolbar"><button id="groupMembers" class="secondary">Состав группы</button><button id="groupApply" class="secondary" ${members.length<2?'disabled':''}>Применить правило пустых ячеек ко всей группе</button><button id="groupRename" class="secondary" ${!members.length?'disabled':''}>Переименовать группу</button></div>`;
}
function bindGroup(c){
 if(c.mode!=='checkbox')return;
 const members=()=>configs.filter(x=>x.mode==='checkbox'&&x.group&&x.group===c.group);
 $('groupApply').onclick=()=>dialog('Применить правило ко всей группе?',members().map(x=>x.name).join(', '),[action('Отмена'),action('Применить',()=>{remember();for(const x of members()){x.blank=c.blank;x.blankRule=clone(c.blankRule||null)}invalidate(true);render()},true)]);
 $('groupRename').onclick=()=>{dialog('Переименовать группу','',[action('Отмена'),action('Сохранить',()=>{const name=$('newGroupName').value.trim();if(!name)throw Error('Введите название.');remember();for(const x of members())x.group=name;invalidate(true);render()},true)]);$('message').innerHTML=`<label>Название<input id="newGroupName" value="${esc(c.group)}"></label>`};
 $('groupMembers').onclick=()=>{const choices=configs.map((x,i)=>({x,i})).filter(({x})=>x.mode==='checkbox');dialog('Состав группы','',[action('Отмена'),action('Сохранить',()=>{const name=$('memberGroupName').value.trim();if(!name)throw Error('Введите название группы.');remember();const ids=new Set([...$('message').querySelectorAll('[data-member]:checked')].map(e=>+e.dataset.member)),old=c.group;for(const {x,i} of choices){if(ids.has(i))x.group=name;else if(old&&x.group===old)x.group=''}invalidate(true);render()},true)]);$('message').innerHTML=`<label>Название<input id="memberGroupName" value="${esc(c.group)}"></label><div class="targets">${choices.map(({x,i})=>`<label><input type="checkbox" data-member="${i}" ${x===c||c.group&&x.group===c.group?'checked':''}>${esc(x.name+' — '+x.source)}</label>`).join('')}</div>`};
}

$('bulkFields').innerHTML=bulkOptions.map(([v,t])=>`<label><input type="checkbox" id="bulk_${v}" ${v==='measure'?'checked':''}> ${t}</label>`).join('');
function renderTargets(){$('bulkTargets').innerHTML=`<small>Выбрано получателей: ${[...chosen].filter(i=>i!==current).length}. Можно выбрать одну или несколько переменных здесь или слева.</small>`+configs.map((c,i)=>!targetVisible(c,i)?'':`<label><input type="checkbox" data-target="${i}" ${chosen.has(i)?'checked':''}>${esc(c.name)} — ${esc(c.source.slice(0,100))}</label>`).join('');$('bulkTargets').querySelectorAll('[data-target]').forEach(el=>el.onchange=()=>{el.checked?chosen.add(+el.dataset.target):chosen.delete(+el.dataset.target);renderList();renderTargets()})}
function changeMode(c){c.blank='missing';if(c.mode==='number'&&c.decimals===undefined)c.decimals=2;if(['text','checkbox'].includes(c.mode))c.measure='nominal';if(dateModes.includes(c.mode)){c.measure='scale';c.input_format=inputFormats[c.mode][0][0];c.date_display=outputFormats[c.mode][0][0]}
 if(c.mode==='category'&&!Object.keys(c.mapping).length)c.mapping=BrowserEngine.defaultMapping(answers(c));
}
function render(){
 if(Overview.compact()){Overview.refresh();return}
 renderList();renderTargets();const c=configs[current],rows=codeRows(c),isDate=dateModes.includes(c.mode),missing=c.missing_codes||[];updateBulkFields(c);
 $('editor').innerHTML=`<h2>${esc(c.source)}</h2><label><input id="include" type="checkbox" ${c.include?'checked':''}> Включить в экспорт</label><div class="row"><label>Имя SPSS<input id="name" value="${esc(c.name)}"></label><label>Уровень измерения ${info('Номинальный — категории без порядка, порядковый — упорядоченные категории, количественный — числовые показатели.')}${c.mode==='text'?'<input value="Номинальный" disabled>':select('measure',[['nominal','Номинальный'],['ordinal','Порядковый'],['scale','Количественный (Scale)']],c.measure)}</label></div><label>Подпись вопроса<input id="label" value="${esc(c.label)}"></label><label>Способ обработки${select('mode',modes,c.mode)}</label>
 ${isDate?`<div class="row"><label>Формат входящих значений${select('input_format',inputFormats[c.mode],c.input_format)}</label><label>Формат отображения в SPSS${select('date_display',outputFormats[c.mode],c.date_display)}</label></div>`:c.mode==='number'?`<label>Знаков после запятой в SPSS ${info('Меняется только формат отображения в SPSS. Значение сохраняется.')}<input id="decimals" type="number" min="0" max="15" value="${esc(c.decimals??2)}"></label>`:''}
 ${c.mode!=='text'?`<label>Выбрать пропущенные значения — числовые коды</label><div class="codes">${[0,1,2].map(i=>`<input type="number" step="any" data-missing="${i}" aria-label="Код пропуска ${i+1}" placeholder="Код ${i+1}" value="${esc(missing[i]??'')}">`).join('')}</div><label>Пустая ячейка ${info("Системный пропуск SPSS исключается из валидных процентов. Пользовательские коды сохраняются в данных и также исключаются.")}${select('blank',[['missing','Системный пропуск'],...(c.mode==='checkbox'?[['zero','0 — не выбрано'],['group','Автоматически по группе'],['conditional','По условию']]:[['0','0']]),...missing.map(v=>[String(v),String(v)+' — выбранный код']),...(needsConfirm?[['reference','Как в образце по ID']]:[]),...(!['missing','zero','group','conditional','0','reference',...missing.map(String)].includes(String(c.blank))?[[String(c.blank),String(c.blank)]]:[])],c.blank)}</label>`:'<p class="badge">String — исходный текст без числовых кодов</p>'}
 <details><summary>Дополнительно: текстовые обозначения пропусков</summary><label>Ответы, заменяемые системным пропуском (по одному на строку)<textarea id="missing_tokens" rows="2">${esc((c.missing_tokens||[]).join('\n'))}</textarea></label></details>
 ${c.mode==='checkbox'?`${groupEditor(c)}<label>Правило выбора ${info("0 и Нет означают отсутствие выбора. Для произвольных отметок можно использовать любое заполненное поле.")}${select('checkboxMode',[['auto','Распознать 0/1, Нет/Да или одиночную отметку'],['filled','Любое заполненное поле означает выбор']],c.checkboxMode||'auto')}</label>${c.blank==='conditional'?conditionalEditor(c):''}`:''}
 ${(c.conflicts||[]).length?'<div class="note">В образце есть неоднозначные соответствия. Проверьте коды и пропуски.</div>':''}
 <h3>${c.mode==='category'?'Ответы и коды':'Найденные ответы'}</h3>${c.mode==='category'?`<div class="toolbar"><button type="button" id="binary01">Два ответа: 0 / 1</button><button type="button" id="binary12">Два ответа: 1 / 2</button><button type="button" id="binaryCustom" class="secondary">Другое</button></div><div id="customCodes" class="${c.custom_binary?'':'hidden'}"><div class="row"><label>Код первого ответа<input type="number" step="any" id="customFirst" value="${esc(c.custom_first??0)}"></label><label>Код второго ответа<input type="number" step="any" id="customSecond" value="${esc(c.custom_second??1)}"></label></div><button type="button" id="applyBinary">Применить свою кодировку</button></div><p class="muted">Коды назначаются двум непустым ответам в порядке строк таблицы ниже. Проверьте направление кодировки.</p>`:''}
 <div class="scroll"><table><tr><th>Ответ</th><th>Частота</th>${c.mode==='category'?'<th>Код</th>':''}</tr>${rows.map(([v,n],i)=>`<tr><td>${esc(v||'(пусто)')}</td><td>${n}</td>${c.mode==='category'?`<td>${v.trim()?`<input type="number" step="any" aria-label="Код ответа ${esc(v)}" data-answer="${i}" value="${esc(Object.hasOwn(c.mapping,v)?c.mapping[v]:'')}">`:''}</td>`:''}</tr>`).join('')}</table></div>`;
 fieldError();for(const field of ['checkboxMode','include','name','measure','label','mode','blank','group','setName','missing_tokens','input_format','date_display','decimals']){const el=$(field);if(!el)continue;el.onchange=()=>{remember();if(field==='name')renameReferences(c.name,el.value);c[field]=field==='include'?el.checked:field==='missing_tokens'?el.value.split('\n').filter(Boolean):field==='decimals'?Math.max(0,Math.min(15,+el.value)):el.value;if(field==='mode')changeMode(c);if(field==='blank'&&c.blank==='conditional'&&!c.blankRule)c.blankRule=defaultRule(c);if(field==='group')c.setName=configs.find(x=>x!==c&&x.mode==='checkbox'&&x.group===c.group)?.setName||'';if(field==='setName')for(const x of configs)if(x.mode==='checkbox'&&x.group&&x.group===c.group)x.setName=c.setName;invalidate(true);refreshLists();if(['mode','blank','group','setName'].includes(field))render();else renderList()}}
 $('editor').querySelectorAll('[data-missing]').forEach(el=>el.onchange=()=>{remember();c.missing_codes=[...$('editor').querySelectorAll('[data-missing]')].map(e=>e.value).filter(v=>v!=='').map(Number);c.reference_missing=[];invalidate(true);render()});
 bindConditions(c);bindGroup(c);
 const inputs=[...$('editor').querySelectorAll('[data-answer]')];
 const answer=el=>rows[Number(el.dataset.answer)][0];
 for(const el of inputs){el.onchange=renderList;el.onfocus=()=>{el.saved=false};el.oninput=()=>{if(!el.saved){remember();el.saved=true}
  const key=answerKey(answer(el));
  setCode(c,answer(el),el.value);
  for(const other of inputs)if(other!==el&&answerKey(answer(other))===key)other.value=el.value;
  invalidate();
 };}
 if(c.mode==='category'){
  $('binary01').onclick=safe(()=>binary(c,0,1));$('binary12').onclick=safe(()=>binary(c,1,2));
  $('binaryCustom').onclick=()=>{c.custom_binary=!c.custom_binary;render()};
  $('applyBinary').onclick=safe(()=>{if($('customFirst').value===''||$('customSecond').value==='')throw Error('Укажите оба кода.');c.custom_first=+$('customFirst').value;c.custom_second=+$('customSecond').value;binary(c,c.custom_first,c.custom_second)});
 }
}
function binary(c,a,b){const keys=[...new Set(answers(c).map(answerKey))];if(keys.length!==2)throw Error(`Найдено ${keys.length} непустых вариантов. Для бинарной кодировки нужно ровно два; для остальных меняйте коды в таблице.`);if(!Number.isFinite(a)||!Number.isFinite(b)||a===b)throw Error('Коды должны быть разными числами.');remember();keys.forEach((v,i)=>setCode(c,v,[a,b][i]));invalidate();render();status(`Коды изменены: ${keys[0]} → ${a}; ${keys[1]} → ${b}`)}
function bulkPlan(all){
 const source=configs[current],fields=bulkOptions.filter(([v])=>$('bulk_'+v).checked&&!$('bulk_'+v).disabled).map(([v])=>v);
 const ids=(all?configs.map((_,i)=>i):[...chosen]).filter(i=>i!==current);
 if(!fields.length||!ids.length)throw Error('Выберите настройки и хотя бы один другой вопрос.');
 const next=configs.map(c=>({...clone(c),frequencies:c.frequencies})),skipped=[],changed=[];
 const series=fields.includes('mapping')&&$('mappingPolicy').value==='series';
 if(series){
  if(all||source.mode!=='category'||(!fields.includes('mode')&&ids.some(i=>configs[i].mode!=='category')))throw Error('Для общей шкалы выделите категориальные вопросы.');
  const mappings=BrowserEngine.seriesMappings(source,ids.map(i=>next[i]),$('trim').checked);
  [current,...ids].forEach((i,j)=>{next[i].mapping=mappings[j];next[i].value_labels={}});
 }
 for(const i of ids){
  const t=next[i],old=configs[i],notes=[];
  for(const field of fields){
   if(field==='mode'){if(t.mode!==source.mode){const blank=t.blank;t.mode=source.mode;changeMode(t);if(canCopy('blank',t)&&!['group','conditional'].includes(blank))t.blank=blank}continue;}
   if(!canCopy(field,t)||(['input_format','date_display'].includes(field)&&t.mode!==source.mode)){notes.push(field);continue}
   if(field==='mapping'){
    if(series)continue;
    const sk=answers(source),tk=answers(t),order=$('mappingPolicy').value==='order';
    if(order&&sk.length!==tk.length){notes.push('Коды: разное число ответов');continue}
    const m=new Map(Object.entries(t.mapping));
    tk.forEach((v,j)=>{const k=order?sk[j]:sk.find(x=>answerKey(x)===answerKey(v));if(k!==undefined&&Object.hasOwn(source.mapping,k))m.set(v,source.mapping[k]);else notes.push('Нет кода: '+v)});
    t.mapping=Object.fromEntries(m);t.value_labels={};continue;
   }
   if(field==='blank'&&['group','conditional'].includes(source.blank)&&t.mode!=='checkbox'){notes.push('Обработка пустых ячеек');continue}
   if(field==='blankRule'&&!source.blankRule){notes.push('Условия отсутствуют');continue}
   t[field]=source[field]===undefined?undefined:clone(source[field]);
   if(field==='group')t.setName=source.setName||'';
   if(field==='blank'&&source.blank==='conditional'&&fields.includes('blankRule'))t.blankRule=clone(source.blankRule||null);
  }
  if(JSON.stringify(old)!==JSON.stringify(t))changed.push(i);
  if(notes.length)skipped.push(t.name+': '+notes.map(v=>bulkOptions.find(x=>x[0]===v)?.[1]||v).join(', '));
 }
 if(series&&JSON.stringify(next[current])!==JSON.stringify(source))changed.unshift(current);
 let zeros=0,misses=0,warnings=0;
 for(const i of [...changed]){const v=next[i];if(!v.include)continue;
  try{const d=BrowserEngine.transform({configs:[v],context:next,options:{trim:$('trim').checked}});if(fields.includes('blank')||fields.includes('blankRule')){zeros+=d.cols[0].values.filter(x=>x===0).length;misses+=d.cols[0].values.filter(x=>x===null).length}warnings+=d.warnings.length}
  catch(e){skipped.push(v.name+': '+e.message);next[i]=configs[i];changed.splice(changed.indexOf(i),1)}
 }
 if(series&&skipped.length)throw Error('Общая шкала не применена: '+skipped.join('; '));
 return {next,changed,skipped,zeros,misses,warnings};
}
async function preview(){const r=await api('/preview',{...payload(),...page,row_count:+$('rowCount').value,col_count:+$('colCount').value,codes:$('showCodes').checked}),d=await r.json();page={...page,total_rows:d.total_rows,total_columns:d.total_columns};const headers=['№ респондента',...d.columns.map(c=>$('showCodes').checked?c.name:c.label+' ('+c.name+')')];$('previewTable').innerHTML=table(headers,d.rows.map((r,i)=>[d.row+i+1,...r]));$('pageInfo').textContent=`Респонденты ${d.row+1}–${d.row+d.rows.length} из ${d.total_rows}; переменные ${d.col+1}–${d.col+d.columns.length} из ${d.total_columns}`;paging();resizeColumns();}
$('preview').onclick=safe(()=>{page.row=page.col=0;return preview()});
for(const id of ['showCodes','colCount','rowCount'])$(id).onchange=safe(()=>{page.row=page.col=0;return preview()});
for(const [id,axis,delta,size] of [['prevCols','col',-1,'colCount'],['nextCols','col',1,'colCount'],['prevRows','row',-1,'rowCount'],['nextRows','row',1,'rowCount']])$(id).onclick=safe(()=>{const total=axis==='col'?page.total_columns:page.total_rows;page[axis]=Math.max(0,Math.min(Math.floor(Math.max(0,total-1)/+$(size).value)*+$(size).value,page[axis]+delta*+$(size).value));return preview()});
const operators=[['eq','равно'],['ne','не равно'],['gt','больше'],['lt','меньше'],['missing','пропуск'],['present','не пропуск']];
function renderRules(){const opts=configs.filter(c=>c.include).map(c=>[c.name,c.name+' — '+c.label]);$('rules').innerHTML=rules.map((r,i)=>`<div class="rule"><b>Если</b><div class="row">${select('left'+i,opts,r.left)}${select('left_op'+i,operators,r.left_op)}<input id="left_value${i}" aria-label="Условие ${i+1}" value="${esc(r.left_value)}"></div><b>то запрещено</b><div class="row">${select('right'+i,opts,r.right)}${select('right_op'+i,operators,r.right_op)}<input id="right_value${i}" aria-label="Запрещённое значение ${i+1}" value="${esc(r.right_value)}"></div><button class="secondary" data-delete-rule="${i}">Удалить правило</button></div>`).join('');rules.forEach((r,i)=>{for(const f of ['left','left_op','left_value','right','right_op','right_value'])$(f+i).onchange=()=>{remember();r[f]=$(f+i).value;dirty=true;backupSettings();lastCheck=null;$('checkSummary').textContent='';$('checkResults').innerHTML=''}});$('rules').querySelectorAll('[data-delete-rule]').forEach(el=>el.onclick=()=>{remember();invalidate();rules.splice(+el.dataset.deleteRule,1);backupSettings();renderRules()})}
$('addRule').onclick=()=>{const cs=configs.filter(c=>c.include);if(!cs.length)return;remember();invalidate();rules.push({left:cs[0].name,left_op:'eq',left_value:'',right:cs[1]?.name||cs[0].name,right_op:'eq',right_value:''});backupSettings();renderRules()};
const selectedValues=id=>[...$(id).selectedOptions].map(o=>o.value);
async function runCheck(kind){const r=await api('/checks',{...payload(),kind,selected:selectedValues('checkVars'),min:$('rangeMin').value,max:$('rangeMax').value,threshold:$('threshold').value,minimum:$('minimum').value,rules,maximum:$('maxChoices').value});lastCheck=await r.json();$('checkSummary').textContent=`Показаны первые 500 или меньше. Всего записей: ${lastCheck.count}. ${lastCheck.note}`;$('checkResults').innerHTML=table(lastCheck.columns,lastCheck.rows.slice(0,500));status('Проверка завершена. Результаты показаны в разделе «Проверить данные».');}
$('checkQuality').onclick=safe(()=>runCheck('quality'));$('checkRange').onclick=safe(()=>runCheck('range'));$('checkUniform').onclick=safe(()=>runCheck('uniform'));$('checkLogic').onclick=safe(()=>runCheck('logic'));
$('saveChecks').onclick=safe(()=>{if(!lastCheck)throw Error('Сначала выполните проверку.');const quote=x=>{const value=typeof x==='string'&&/^\s*[=+@-]/.test(x)?"'"+x:String(x??'');return '"'+value.replaceAll('"','""')+'"'};download(new Blob(['\ufeff'+[lastCheck.columns,...lastCheck.rows].map(r=>r.map(quote).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}),'data_checks.csv')});
function distPayload(){return {...payload(),selected:selectedValues('distVars'),grouped:$('groupedDist').checked,sortGroup:$('sortGroup').checked,two_way:$('twoWay').checked,transpose:$('transpose').checked,basis:$('basis').value,fields:[...($('distPercent').checked?['percent']:[]),...($('distValid').checked?['valid']:[]),...($('distCount').checked?['count']:[])]}}
$('codebook').onclick=safe(()=>{
 const d=BrowserEngine.transform(payload()),book=XLSX.utils.book_new();
 const rows=[['Имя','Подпись','Тип','Уровень измерения','Коды и подписи','Коды пропусков','Группа','Имя набора','Пустые ячейки','Условия','Валидных','Пропусков']];
 for(const col of d.cols){const c=col.c,missing=col.values.filter(v=>v===null||v===''||col.missing.includes(v)).length;rows.push([c.name,col.label,c.mode,c.measure,JSON.stringify(col.labels),col.missing.join(', '),c.group||'',c.setName||'',c.blank,JSON.stringify(c.blankRule||null),d.count-missing,missing]);}
 const sheet=XLSX.utils.aoa_to_sheet(rows);sheet['!cols']=rows[0].map((_,i)=>({wch:i===1?65:i===4||i===9?45:20}));XLSX.utils.book_append_sheet(book,sheet,'Кодировочная книга');
 download(new Blob([XLSX.write(book,{type:'array',bookType:'xlsx'})],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),'codebook.xlsx');
});
function drawDistributions(d){$('distTables').innerHTML=d.tables.map(t=>`<h3>${esc(t.title)}</h3><p class="muted">${esc(t.note)}</p><div class="scroll">${table(t.columns,t.rows)}</div>`).join('')}
$('distPreview').onclick=busy('Рассчитываем распределения',async()=>{const r=await api('/distributions',distPayload());drawDistributions(await r.json());status('Распределения рассчитаны.');});
for(const [id,format] of [['distXlsx','xlsx'],['distDocx','docx']])$(id).onclick=busy('Готовим файл распределений',async()=>{status('Готовлю файл распределений…');const p=distPayload();const d=BrowserEngine.distributions(p);drawDistributions(d);download(await BrowserEngine.reportFile(d,format),'distributions.'+format);status('Файл распределений готов.');});

let file,dirty=false,stage=0,issues=new Map(),historyStack=[],timer,respondents=0;
const modal=$('modal'),progress=$('progress'),steps=[...document.querySelectorAll('[data-step]')];
function status(message){
 clearTimeout(timer);$('status').hidden=false;$('status').textContent=message;
 timer=setTimeout(()=>$('status').hidden=true,3500);
}
function action(text,fn,primary=false){
 const b=document.createElement('button');b.textContent=text;b.className=primary?'':'secondary';
 b.onclick=safe(()=>{modal.close();return fn?.()});return b
}
function dialog(title,message,buttons=[],settings=false){
 if(modal.open)modal.close();
 $('modalTitle').textContent=title;$('message').textContent=message;$('preferences').hidden=!settings;
 $('actions').replaceChildren(...buttons);modal.showModal();$('close').focus()
}
$('close').onclick=()=>modal.close();
$('settings').onclick=()=>dialog('Настройки проекта','',[],true);
function safe(fn){return async(...args)=>{try{await fn(...args)}catch(e){dialog('Проверьте данные',e.message,[action('Понятно')])}}}
function busy(title,fn){return safe(async(...args)=>{
 $('task').textContent=title;progress.showModal();
 await new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,25)));
 try{return await fn(...args)}finally{progress.close()}
})}
progress.oncancel=e=>e.preventDefault();
function remember(trim=$('trim').checked){
 const state={configs:configs.map(({frequencies,...c})=>({...clone(c),frequencies})),current,rules:clone(rules),trim};
 historyStack.push(state);while(historyStack.length>20)historyStack.shift();$('undo').disabled=false
}
function undo(){
 const s=historyStack.pop();if(!s)return;
 configs=s.configs;rules=s.rules;current=s.current;$('trim').checked=s.trim;$('undo').disabled=!historyStack.length;
 invalidate(true);refreshLists();render();if(stage===3||stage===4)go(stage);status('Изменение отменено')
}
$('undo').onclick=undo;
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&$('dataView').classList.contains('wide')&&!modal.open)wide(false);
 if((e.ctrlKey||e.metaKey)&&e.code==='KeyZ'&&!e.shiftKey&&!modal.open&&!progress.open&&!e.target.matches('input:not([type=checkbox]),textarea')){
  e.preventDefault();undo()
 }
});
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});
function fieldError(){
 const msg=issues.get(current)||'';$('fieldErrors').textContent=msg;
 $('editor').querySelector('.error')?.remove();
 if(!msg)return;
 const target=msg.includes('имя')||msg.includes('слово')?$('name'):msg.includes('код ')?$('editor').querySelector('[data-answer]'):$('mode');
 if(target&&$('editor').querySelector('h2')?.textContent===configs[current]?.source){
  const alert=document.createElement('div');alert.className='error';alert.textContent=msg;
  target.after(alert);$('fieldErrors').textContent=''
 }
}
const faults=new Map();function validate(all=false){
 const names=new Map();issues.clear();if(all)faults.clear();
 for(const [i,c] of configs.entries()){
  if(!c.include)continue;
  const name=c.name.toLowerCase();
  if(names.has(name)){const msg=c.name+': имя уже используется.';issues.set(i,msg);issues.set(names.get(name),msg)}
  names.set(name,i);
  if(!all&&i!==current){if(faults.has(i))issues.set(i,faults.get(i));continue}faults.delete(i);try{BrowserEngine.transform({configs:[c],context:configs,options:{trim:$('trim').checked}})}
  catch(e){faults.set(i,e.message.split('\n').slice(0,3).join('\n'));issues.set(i,faults.get(i))}
 }
 const n=configs.filter(c=>c.include).length;
 $('counts').textContent='Готово к экспорту: '+(n-issues.size)+' из '+n;
 $('problems').textContent='С ошибками: '+issues.size;$('problems').disabled=!issues.size;
 $('problems').classList.toggle('bad',!!issues.size);
 $('preflight').textContent=issues.size?'Исправьте ошибки перед выгрузкой.':n?'Проверка пройдена. Анкет: '+respondents+'. Переменных: '+n+'.':'Включите хотя бы одну переменную.';
 $('export').disabled=!n||!!issues.size;
 fieldError();
}
function showIssues(){
 if(!issues.size)return dialog('Нет данных','Включите хотя бы одну переменную.',[action('К переменным',()=>go(1),true)]);
 dialog('Исправьте ошибки','Выберите переменную, чтобы открыть её настройки.\n',[action('Вернуться')]);
 for(const [i,msg] of issues){
  $('message').append(action(configs[i].source+' · '+msg,()=>{
   Overview.toggle(false);current=i;$('search').value='';$('only').checked=true;go(1);render();$('editor').parentElement.scrollIntoView()
  }))
 }
}
$('problems').onclick=showIssues;
function visible(c,i){
 return (!$('only').checked||issues.has(i))&&(c.name+' '+c.source+' '+c.label).toLowerCase().includes($('search').value.toLowerCase())
}
$('search').oninput=$('only').onchange=renderList;
$('selectAll').onclick=()=>{chosen.clear();configs.forEach((c,i)=>{if(visible(c,i))chosen.add(i)});renderList();renderTargets()};
$('selectNone').onclick=()=>{chosen.clear();renderList();renderTargets()};
function apply(all){
 const plan=bulkPlan(all),withBlank=$('bulk_blank').checked||$('bulk_blankRule').checked;
 const msg='Будет изменено: '+plan.changed.length+'\n'+plan.changed.map(i=>configs[i].name+' · '+configs[i].source).join('\n')+
 (withBlank?'\nНулей после обработки: '+plan.zeros+' · Системных пропусков: '+plan.misses:'')+
 '\nПротиворечий условиям: '+plan.warnings+
 (plan.skipped.length?'\n\nПропущенные параметры / переменные:\n'+plan.skipped.join('\n'):'');
 const actions=[action('Отмена')];
 if(plan.changed.length)actions.push(action('Применить',()=>{remember();configs=plan.next;invalidate(true);refreshLists();render();status('Изменено переменных: '+plan.changed.length)},true));
 dialog('Предпросмотр изменений',msg,actions);
}
$('applySelected').onclick=safe(()=>apply(false));$('applyAll').onclick=safe(()=>apply(true));
$('trim').onchange=()=>{remember(!$('trim').checked);invalidate(true);render()};
const backupKey='surveybridge.settings.v6',backupOpt='surveybridge.backup.enabled';
let restoring=false;
try{$('autoBackup').checked=localStorage.getItem(backupOpt)==='1'}catch{}
function backupSettings(){
 if(restoring||!configs.length||!$('autoBackup').checked)return;
 try{localStorage.setItem(backupKey,JSON.stringify(BrowserEngine.template({...payload(),rules})))}catch(e){status('Не удалось сохранить локальные настройки. Скачайте JSON.')}
}
$('autoBackup').onchange=()=>{
 try{localStorage.setItem(backupOpt,$('autoBackup').checked?'1':'0');if($('autoBackup').checked)backupSettings();else localStorage.removeItem(backupKey)}catch(e){$('autoBackup').checked=false;status('Локальное сохранение недоступно.')}
};
$('clearBackup').onclick=()=>{try{localStorage.removeItem(backupKey);localStorage.removeItem(backupOpt)}catch{}$('autoBackup').checked=false;status('Локальные настройки очищены')};
function save(){
 download(new Blob([JSON.stringify(BrowserEngine.template({...payload(),rules}),null,2)],{type:'application/json'}),'template.json');
 dirty=false;status('Настройки подготовлены')
}
$('saveTemplate').onclick=safe(save);
function replaceSession(next,details=''){
 if(!configs.length)return next();
 dialog('Заменить текущие настройки?','Текущая сессия будет заменена. Сохраните настройки, чтобы применить их снова.'+details,
 [action('Отмена'),action('Сохранить и продолжить',()=>{save();return next()}),action('Заменить',next,true)])
}
$('template').onchange=safe(async()=>{
 const f=$('template').files[0];if(!f)return;$('template').value='';
 const doc=JSON.parse(await f.text());applyTemplate(doc);
});
function templateConfigs(doc){
 const t=Array.isArray(doc)?doc:doc.configs;
 const {list,moved}=SurveyBatch.align(t,configs);
 const next=list.map((c,i)=>{
  const base=configs[i],v={...base,...c,index:i,frequencies:base.frequencies,conflicts:[],custom_binary:false};
  if(!modes.some(m=>m[0]===v.mode)||typeof v.name!=='string'||!Array.isArray(v.missing_codes)||!Array.isArray(v.missing_tokens)||!v.mapping||typeof v.mapping!=='object')throw Error('Некорректная настройка столбца '+(i+1));
  if(!v.include){v.mapping=v.mode==='category'?BrowserEngine.defaultMapping(answers(base)):{};v.value_labels={};v.missing_tokens=[]}
  return v
 });
 if(doc.rules&&(!Array.isArray(doc.rules)||doc.rules.some(r=>!r||typeof r.left!=='string'||typeof r.right!=='string')))throw Error('Проверьте правила в шаблоне.');
 return {next,moved};
}
function applyTemplate(doc){
 const {next,moved}=templateConfigs(doc);
 replaceSession(()=>{remember();configs=next;rules=doc.rules||[];$('trim').checked=doc.options?.trim!==false;invalidate(true);refreshLists();render();go(1);status('Настройки применены')},moved.length?'\n\nТочные совпадения по заголовкам. Изменили позицию: '+moved.length+'\n'+moved.join('\n'):'')
}
function restoreBackup(){
 if(!$('autoBackup').checked)return;
 let doc,match;try{doc=JSON.parse(localStorage.getItem(backupKey));if(!doc)return;match=templateConfigs(doc)}catch{return}
 dialog('Восстановить локальные настройки?','Заголовки загруженной таблицы совпадают с сохранёнными.',[action('Начать заново',()=>backupSettings()),action('Восстановить',()=>{remember();configs=match.next;rules=doc.rules||[];$('trim').checked=doc.options?.trim!==false;invalidate(true);refreshLists();render();status('Настройки восстановлены')},true)]);
}
function choose(f){
 if(!f)return;file=f;$('loadError').textContent='';$('fileName').textContent=f.name;
 $('fileInfo').textContent=Math.ceil(f.size/1024)+' КБ';$('pick').textContent='Другой файл';
 $('sheetLabel').hidden=!/\.xlsx$/i.test(f.name);$('headerLabel').hidden=/\.md$/i.test(f.name);
 $('sheet').value=$('header').value=1;
 $('load').disabled=!/\.(xlsx|md|csv)$/i.test(f.name)||f.size>20*1024*1024||!f.size;
 if($('load').disabled)$('loadError').textContent='Выберите непустой XLSX, CSV или MD до 20 МБ.'
}
$('pick').onclick=()=>$('source').click();
$('source').onchange=()=>{choose($('source').files[0]);$('source').value=''};
$('drop').ondragover=e=>{e.preventDefault();$('drop').classList.add('over')};
$('drop').ondragleave=()=>$('drop').classList.remove('over');
$('drop').ondrop=e=>{e.preventDefault();$('drop').classList.remove('over');choose(e.dataTransfer.files[0])};
const readFile=busy('Читаем таблицу',async()=>{
 let d;
 try{d=BrowserEngine.load({name:file.name,data:await b64(file),sheet:+$('sheet').value-1,header:+$('header').value-1})}
 catch(e){$('loadError').textContent=e.message;return}
 widths.clear();configs=d.configs;respondents=d.rows;chosen.clear();rules=[];historyStack=[];current=0;page.row=page.col=0;
 $('undo').disabled=true;$('settings').disabled=false;$('search').value='';$('only').checked=false;
 $('summary').textContent='Анкет: '+d.rows+' · Переменных: '+d.columns;
 $('summary').title=file.name;
 $('checkVars').innerHTML=$('distVars').innerHTML='';
 restoring=true;Overview.init();invalidate(true);restoring=false;dirty=false;refreshLists();render();go(1);status('Данные загружены');restoreBackup()
});
$('load').onclick=()=>{if($('sheet').reportValidity()&&$('header').reportValidity())replaceSession(readFile)};

function go(i){
 if(i&&!configs.length)return;
 if(i>=2){validate(true);if(issues.size||!configs.some(c=>c.include))return showIssues()}
 stage=i;wide(false);$('workspace').hidden=i===0;
 document.querySelectorAll('.stage').forEach((el,j)=>el.hidden=j!==i);
 steps.forEach((b,j)=>{b.disabled=!configs.length&&j>0;b.classList.toggle('active',j===i);if(j===i)b.setAttribute('aria-current','step');else b.removeAttribute('aria-current')});
 steps[i].scrollIntoView({block:'nearest',inline:'center'});window.scrollTo(0,0);
 if(i===3){page.row=page.col=0;safe(preview)()}
}
steps.forEach((b,i)=>b.onclick=()=>go(i));
document.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>go(+b.dataset.go));
function paging(reset=false){
 for(const [prev,next,x,n,size] of [['prevCols','nextCols',page.col,page.total_columns,'colCount'],['prevRows','nextRows',page.row,page.total_rows,'rowCount']]){
  $(prev).disabled=reset||x<=0;$(next).disabled=reset||x+ +$(size).value>=n
 }
}
function wide(on){
 $('dataView').classList.toggle('wide',on);$('full').textContent=on?'Свернуть':'На весь экран';
 $('full').setAttribute('aria-pressed',String(on))
}
$('full').onclick=()=>wide(!$('dataView').classList.contains('wide'));
const widths=new Map();
function resizeColumns(){
 $('previewTable').querySelectorAll('th').forEach((th,i)=>{
  const key=i?configs.filter(c=>c.include)[page.col+i-1].index:-1;
  function width(v){v=Math.max(110,Math.min(v,960));widths.set(key,v);th.style.minWidth=v+'px';th.style.width=v+'px'}
  if(widths.has(key))width(widths.get(key));
  const handle=document.createElement('span');handle.className='grip';handle.tabIndex=0;
  handle.title='Изменить ширину перетаскиванием или клавишами влево и вправо';handle.setAttribute('aria-label',handle.title);
  handle.onpointerdown=e=>{const x=e.clientX,w=th.offsetWidth;handle.setPointerCapture(e.pointerId);handle.onpointermove=m=>width(w+m.clientX-x);handle.onlostpointercapture=()=>handle.onpointermove=null};
  handle.onkeydown=e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();width(th.offsetWidth+(e.key==='ArrowRight'?20:-20))}};
  th.append(handle)
 })
}
$('export').onclick=busy('Проверяем данные и собираем ZIP',async()=>{
 validate(true);if(issues.size)return showIssues();
 const p={...payload(),rules};const blob=await BrowserEngine.exportData(p);
 download(blob,'survey_spss.zip');dirty=false;status('Комплект SPSS готов')
});
for(const id of ['checkVars','rangeMin','rangeMax','minimum','threshold'])$(id).onchange=()=>{
 lastCheck=null;$('checkSummary').textContent='';$('checkResults').replaceChildren()
};
for(const id of ['distVars','twoWay','transpose','basis','distPercent','distValid','distCount'])$(id).onchange=()=>$('distTables').replaceChildren();
go(0)

document.addEventListener('pointerover',event=>{const el=event.target.closest('.info');if(el)positionInfo(el)});
document.addEventListener('focusin',event=>{if(event.target.matches('.info'))positionInfo(event.target)});
function positionInfo(el){const tip=el.querySelector('.infoTip'),rect=el.getBoundingClientRect();const width=Math.min(280,innerWidth-24);tip.style.position='fixed';tip.style.width=width+'px';tip.style.transform='none';tip.style.left=Math.max(12,Math.min(innerWidth-width-12,rect.left+rect.width/2-width/2))+'px';tip.style.bottom='auto';tip.style.top=(rect.bottom+8)+'px';if(rect.bottom+tip.offsetHeight+12>innerHeight)tip.style.top=Math.max(8,rect.top-tip.offsetHeight-8)+'px';}

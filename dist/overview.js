/* Overview is separate from the selection for the detailed editor. */
const Overview=(()=>{
 const selected=chosen,library=new Map(),types=new Map(modes),collapsed=new Set();
 let data,visibleIds=[],anchor=null,compact=false;
 const trim=()=>$('trim').checked;
 const mode=c=>types.get(c.mode)||c.mode;
 const filterIds=['query','kind','state','cluster'];
 const options=items=>items.map(([v,t])=>'<option value="'+esc(v)+'">'+esc(t)+'</option>').join('');
 $('kind').innerHTML=options([['','Все типы'],...modes]);
 function toggle(on){
  compact=on;$('coding').hidden=on;$('batch').hidden=!on;
  for(const [id,active] of [['overview',on],['detail',!on]]){
   $(id).setAttribute('aria-pressed',String(active));$(id).classList.toggle('secondary',!active)
  }
 }
 function open(i){
  current=i;toggle(false);$('only').checked=false;$('search').value='';render();
  $('variableList').querySelector('.active')?.scrollIntoView({block:'nearest'});
  $('viewSwitch').scrollIntoView({block:'start'})
 }
 function reset(){filterIds.forEach(id=>$(id).value='');clear()}
 function init(){collapsed.clear();reset();toggle(configs.length>=20);$('sheetView').scrollTop=0}
 function clear(){selected.clear();anchor=null}
 function count(){
  $('selection').textContent='Показано '+visibleIds.length+' из '+configs.length+' · Выбрано '+selected.size;
  $('modify').disabled=$('unpick').disabled=!selected.size;
  $('pickAll').disabled=!visibleIds.length
 }
 function refresh(){
  if(!compact)return;
  data=SurveyBatch.scan(configs,trim());
  const prev=$('cluster').selectedOptions[0]?.dataset.key;
  $('cluster').innerHTML=options([['','Все группы'],...data.groups.map((g,i)=>[i,g.ids.length+' × '+g.label.slice(0,90)])]);
  data.groups.forEach((g,i)=>{
   const o=$('cluster').options[i+1];o.dataset.key=g.ids.join(',');if(o.dataset.key===prev)o.selected=true
  });
  $('analysis').textContent='Групп с общими вариантами или отметками: '+data.groups.length+'. Настройки меняются только после подтверждения.';
  $('findSet').disabled=!data.groups.length;
  draw()
 }
 function brief(c,r){
  if(c.mode==='text'||r.reason||!r.v.length)return 'Вариантов: '+r.n;
  if(c.mode==='checkbox')return c.checkboxMode==='filled'?'Заполнено = 1':'0 / 1';
  return r.v.slice(0,3).map(v=>{
   const label=v.length>38?v.slice(0,38)+'…':v;
   if(c.mode!=='category')return label;
   const ans=Object.keys(c.mapping).find(k=>(trim()?k.trim():k)===v);
   return label+' = '+(ans===undefined?'?':c.mapping[ans])
  }).join(' · ')+(r.v.length>3?' и ещё '+(r.v.length-3):'')
 }
 function draw(){
  const q=$('query').value.toLowerCase().trim(),kind=$('kind').value,state=$('state').value;
  const group=data.groups[$('cluster').value],members=group&&new Set(group.ids);
  visibleIds=[];
  configs.forEach((c,i)=>{
   const r=data.rows[i];
   if(members&&!members.has(i)||kind&&kind!==c.mode||q&&!(c.source+' '+c.label+' '+c.name).toLowerCase().includes(q))return;
   if(state==='error'&&!issues.has(i)||state==='warn'&&!issues.has(i)&&!r.reason||state==='in'&&!c.include||state==='out'&&c.include)return;
   visibleIds.push(i)
  });
  const here=new Set(visibleIds);for(const i of selected)if(!here.has(i))selected.delete(i);
  if(!here.has(anchor))anchor=null;
  const first=new Map(),groupRows=new Map();
  if($('foldGroups').checked)for(const i of visibleIds){const c=configs[i];if(c.mode!=='checkbox'||!c.group)continue;if(!first.has(c.group))first.set(c.group,i);if(!groupRows.has(c.group))groupRows.set(c.group,[]);groupRows.get(c.group).push(i)}
  const ordered=visibleIds.flatMap(i=>{const c=configs[i];return groupRows.has(c.group)&&c.mode==='checkbox'?(first.get(c.group)===i?groupRows.get(c.group):[]):[i]});
  visibleIds=ordered;
  $('matrix').innerHTML=visibleIds.map(i=>{
   const c=configs[i],r=data.rows[i],err=issues.get(i);
   const mark=!c.include?'Исключена':err?'Ошибка':r.reason||'Без ошибок';
   const grouped=c.mode==='checkbox'&&groupRows.has(c.group),head=grouped&&first.get(c.group)===i;
   const heading=head?`<tr class="groupHeading"><td colspan="6"><button class="secondary" data-collapse="${esc(c.group)}">${collapsed.has(c.group)?'▸':'▾'} ${esc(c.group)} · ${groupRows.get(c.group).length} вариантов</button> <button class="secondary" data-pick-group="${esc(c.group)}">Выделить группу</button></td></tr>`:'';
   if(grouped&&collapsed.has(c.group))return heading;
   return heading+'<tr data-row="'+i+'" class="'+(selected.has(i)?'marked':'')+'">'+
    '<td><label><input type="checkbox" aria-label="Строка '+(i+1)+'" '+(selected.has(i)?'checked':'')+'>'+(i+1)+'</label></td>'+
    '<td><input type="text" aria-label="Имя переменной '+(i+1)+'" value="'+esc(c.name)+'"></td>'+
    '<td><button type="button" class="question">'+esc(c.source)+'</button></td>'+
    '<td>'+esc(mode(c))+'<br><small>'+esc(({scale:'Количественная',ordinal:'Порядковая',nominal:'Номинальная'})[c.measure]||'')+'</small></td>'+
    '<td>'+esc(brief(c,r))+'</td><td class="'+(err?'bad':!c.include?'':r.reason?'warn':'good')+'" title="'+esc(err||mark)+'">'+esc(mark)+'</td></tr>'
  }).join('')||'<tr><td colspan="6">Ничего не найдено. Измените фильтр.</td></tr>';
  count()
 }
 function paint(){
  for(const tr of $('matrix').querySelectorAll('tr[data-row]')){
   const checked=selected.has(+tr.dataset.row);
   tr.classList.toggle('marked',checked);tr.querySelector('input').checked=checked
  }
  count()
 }
 $('matrix').onclick=e=>{
  if(e.target.dataset.collapse!==undefined){const g=e.target.dataset.collapse;collapsed.has(g)?collapsed.delete(g):collapsed.add(g);draw();return;}
  if(e.target.dataset.pickGroup!==undefined){const ids=visibleIds.filter(i=>configs[i].mode==='checkbox'&&configs[i].group===e.target.dataset.pickGroup);ids.forEach(i=>selected.add(i));paint();return;}
  const tr=e.target.closest('tr[data-row]');if(!tr)return;
  const i=+tr.dataset.row;
  if(e.target.matches('button'))return open(i);
  if(e.target.type!=='checkbox')return;
  const a=visibleIds.indexOf(e.shiftKey&&anchor!==null?anchor:i),b=visibleIds.indexOf(i);
  for(const n of visibleIds.slice(Math.min(a,b),Math.max(a,b)+1))e.target.checked?selected.add(n):selected.delete(n);
  anchor=i;paint()
 };
 $('matrix').onchange=e=>{
  if(e.target.type!=='text')return;
  const i=+e.target.closest('tr').dataset.row,c=configs[i],s=e.target.value.trim();
  if(s===c.name){e.target.value=s;return}
  if(!/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(s)||/^(all|and|by|eq|ge|gt|le|lt|ne|not|or|to|with)$/i.test(s)||configs.some((x,j)=>j!==i&&x.name.toLowerCase()===s.toLowerCase())){
   e.target.value=c.name;dialog('Проверьте имя','Имя должно быть уникальным и начинаться с латинской буквы. Допускаются до 64 латинских букв, цифр и знак подчёркивания. Служебные слова SPSS исключены.',[action('Понятно')]);return
  }
  remember();renameReferences(c.name,s);
  c.name=s;e.target.value=s;invalidate(true);refreshLists();
  if(issues.size||$('state').value==='error'||$('query').value||e.target.closest('tr').querySelector('.bad'))refresh()
 };
 $('matrix').onkeydown=e=>{
  if(e.key==='Enter'&&e.target.type==='text'){
   const next=e.target.closest('tr').nextElementSibling?.querySelector('input[type=text]');
   e.preventDefault();if(next)next.select();else e.target.blur()
  }
 };
 $('foldGroups').onchange=draw;
 $('copyFrom').onclick=()=>{const opts=configs.map(c=>[c.index,c.name+' — '+c.source]);dialog('Выберите источник настроек','',[action('Отмена'),action('Открыть карточку',()=>{open(+$('sourceForCopy').value);$('bulkFields').closest('details').open=true;$('bulkFields').scrollIntoView({block:'start'})},true)]);$('message').innerHTML=select('sourceForCopy',opts,current)};
 $('renameMany').onclick=()=>{const ids=[...selected].sort((a,b)=>a-b);if(!ids.length)return;dialog('Массовое переименование','',[action('Отмена'),action('Предпросмотр',()=>{
  const prefix=$('renamePrefix').value,start=+$('renameStart').value,names=ids.map((i,j)=>prefix+(start+j));
  if(!Number.isInteger(start)||start<0||names.some(n=>!/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(n))||configs.some((c,i)=>!selected.has(i)&&names.some(n=>n.toLowerCase()===c.name.toLowerCase())))throw Error('Проверьте префикс, номер и уникальность имён.');
  dialog('Предпросмотр переименования',ids.map((i,j)=>configs[i].name+' → '+names[j]).join('\n'),[action('Отмена'),action('Применить',()=>{remember();const map=new Map(ids.map((i,j)=>[configs[i].name,names[j]]));for(const r of rules)for(const side of ['left','right'])if(map.has(r[side]))r[side]=map.get(r[side]);for(const c of configs)for(const r of c.blankRule?.conditions||[])if(map.has(r.variable))r.variable=map.get(r.variable);ids.forEach((i,j)=>configs[i].name=names[j]);invalidate(true);refreshLists();refresh()},true)]);
 },true)]);$('message').innerHTML='<label>Префикс<input id="renamePrefix" value="q_"></label><label>Начальный номер<input id="renameStart" type="number" min="0" value="1"></label>'};
 $('pickAll').onclick=()=>{visibleIds.forEach(i=>selected.add(i));paint()};
 $('unpick').onclick=()=>{clear();paint()};
 $('overview').onclick=()=>{toggle(true);refresh()};
 $('detail').onclick=()=>open(selected.values().next().value??current);
 $('resetFilters').onclick=()=>{reset();draw()};
 filterIds.forEach(id=>$(id).oninput=()=>{clear();$('sheetView').scrollTop=0;draw()});
 $('findSet').onclick=()=>{
  dialog('Группы переменных','Сверьте смысл вопросов. У категорий и чисел совпадают наблюдаемые ответы, у отметок совпадает название группы.\n\n',[action('Назад')]);
  data.groups.forEach((g,k)=>{
   const b=action('',()=>{reset();$('cluster').value=String(k);g.ids.forEach(i=>selected.add(i));draw();$('sheetView').scrollTop=0});
   b.className='secondary groupPick';b.innerHTML='<div>'+esc(g.label.slice(0,135))+'<br><small>'+esc(types.get(g.type))+'</small></div><span>Выбрать '+g.ids.length+'</span>';
   $('message').append(b)
  })
 };
function info(text){
 const p=document.createElement('p');p.className='muted';p.textContent=text;$('message').append(p)
}
function libraryMenu(){
 dialog('Мои шкалы','', [action('Готово')]);
 info('Шкалы хранятся в этой вкладке. Для следующего опроса скачайте их в JSON. В файле будут названия шкал, варианты и коды. Проверьте текст перед передачей.');
 for(const [name,pairs] of library){
  const b=action(name+' · вариантов: '+pairs.length,()=>editScale(pairs,name));
  $('message').append(b)
 }
 const candidates=compact?[...selected].filter(i=>data.rows[i]?.eligible&&configs[i].include):[current];
 const c=configs[candidates[0]];
 if(c?.mode==='category'&&c.include&&SurveyBatch.scan([c],trim()).rows[0].eligible){
  $('message').append(action('Создать из '+c.name+' · '+c.source,()=>editScale(SurveyBatch.fromColumn(c,trim()),'')));
 }else info('Чтобы создать шкалу, отметьте в таблице категориальную переменную или откройте её в подробном редакторе.');
 if(library.size)$('message').append(action('Скачать все шкалы',()=>download(new Blob([JSON.stringify({surveybridgeScales:1,items:[...library]},null,2)],{type:'application/json'}),'scales.json'),true));
 const label=document.createElement('label');label.textContent='Загрузить шкалы из JSON';
 const input=document.createElement('input');input.type='file';input.accept='.json';label.append(input);$('message').append(label);
 input.onchange=safe(async()=>{
  const f=input.files[0];if(!f)return;
  const doc=JSON.parse(await f.text());
  if(doc.surveybridgeScales!==1||!Array.isArray(doc.items)||!doc.items.length)throw Error('Выберите файл шкал SurveyBridge.');
  const add=new Map();
  for(const [name,pairs] of doc.items){
   if(typeof name!=='string'||!name.trim()||add.has(name))throw Error('У шкал должны быть разные названия.');
   add.set(name,[...SurveyBatch.validatePairs(pairs,trim())])
  }
  const duplicates=[...add.keys()].filter(n=>library.has(n));
  dialog('Импорт шкал','Шкал в файле: '+add.size+(duplicates.length?'\nБудут заменены: '+duplicates.join(', '):'')+'\nБаза останется без изменений.',[action('Отмена',libraryMenu),action('Загрузить',()=>{add.forEach((v,k)=>library.set(k,v));libraryMenu()},true)])
 })
}
function editScale(pairs,original){
 const submit=()=>{
  const name=$('scaleName').value.trim();
  if(!name||name!==original&&library.has(name))throw Error('Укажите уникальное название шкалы.');
  const dict=SurveyBatch.validatePairs(pairs.map(([s],i)=>[s,$('scaleVal'+i).valueAsNumber]),trim());
  if(original)library.delete(original);
  library.set(name,[...dict]);libraryMenu()
 };
 const save=document.createElement('button');save.textContent='Сохранить шкалу';
 save.onclick=()=>{try{submit()}catch(e){$('scaleError').textContent=e.message}};
 const buttons=[action('Отмена',libraryMenu)];
 if(original)buttons.push(action('Удалить',()=>dialog('Удалить шкалу?',original,[action('Отмена',libraryMenu),action('Удалить',()=>{library.delete(original);libraryMenu()},true)])));
 dialog('Шкала ответов','',[...buttons,save]);
 $('message').innerHTML='<label>Название шкалы<input id="scaleName" maxlength="120" value="'+esc(original)+'"></label><p class="muted">Сохраняются только варианты и коды. Настройки пропусков остаются у каждого вопроса.</p>'+
 pairs.map(([s,k],i)=>'<div class="scaleLine"><label for="scaleVal'+i+'">'+esc(s)+'</label><input id="scaleVal'+i+'" type="number" step="any" value="'+esc(k)+'"></div>').join('')+'<div role="alert" id="scaleError"></div>';
 $('scaleName').focus()
}
$('library').onclick=libraryMenu;
function modify(){
 const ids=[...selected].sort((a,b)=>a-b);
 if(!ids.length)return;
 const eligible=ids.filter(i=>data.rows[i].eligible&&configs[i].include);
 const actions=[['measure','Уровень измерения'],['include','Включение в экспорт'],['blank','Пустые ячейки у отметок'],['type','Способ обработки']];
 if(eligible.length)actions.unshift(['scale','Коды по точному совпадению ответов']);
 const next=document.createElement('button');next.textContent='Предпросмотр';
 dialog('Настроить выбранные','',[action('Отмена'),next]);
 $('message').innerHTML='<p class="muted">Выбрано переменных: '+ids.length+'</p><label>Что изменить<select id="op">'+options(actions)+'</select></label><div id="parameters"></div><div role="alert" id="batchError"></div>';
 function fields(){
  const op=$('op').value;
  const variants={
   measure:[['nominal','Номинальный'],['ordinal','Порядковый'],['scale','Количественный']],
   blank:[['missing','Системный пропуск'],['zero','0 — не выбрано'],['group','Автоматически по группе']],
   include:[['exclude','Исключить'],['include','Включить']],
   type:modes.filter(([m])=>['category','text','number'].includes(m)),
   scale:[...[...library.keys()].map((n,i)=>['L'+i,'Мои шкалы · '+n]),...eligible.map(i=>['Q'+i,configs[i].name+' · '+configs[i].source])]
  };
  $('parameters').innerHTML='<label>'+(op==='scale'?'Образец шкалы':'Новое значение')+'<select id="param">'+options(variants[op])+'</select></label><div id="explain" class="muted"></div>';
  $('batchError').textContent='';
  function explain(){
   const p=$('param').value;
   if(op==='scale'){
    try{
     $('explain').textContent=source(p).map(([v,n])=>v+' = '+n).join('\n')+'\n\nПроверяется полный список вариантов, включая словарь. Различия и особые правила пропусков будут пропущены.';
    }catch(e){$('explain').textContent=e.message}
   }else $('explain').textContent=op==='blank'?'Только для множественного выбора. Если вопрос мог не показываться респонденту, оставьте пропуск.':op==='type'?'Доступно для обычных чисел, текста и категорий. Проверьте смысл и порядок кодов.':op==='include'?'Исходные столбцы останутся в проекте.':'Для текста сохраняется номинальный уровень.'
  }
  $('param').onchange=explain;explain()
 }
 function source(key){
  return key.startsWith('L')?[...library.values()][+key.slice(1)]:SurveyBatch.fromColumn(configs[+key.slice(1)],trim())
 }
 $('op').onchange=fields;fields();
 next.onclick=()=>{
  try{
   const op=$('op').value,param=$('param').value,pairs=op==='scale'?source(param):null;
   const rows=ids.map(i=>{
    const c=configs[i],r=data.rows[i];let v={...c},note='';
    try{
     if(!c.include&&op!=='include')throw Error('Исключена из экспорта');
     if(op==='include'){v.include=param==='include';note=v.include?'Включить в экспорт':'Исключить из экспорта'}
     if(op==='measure'){
      if(c.mode==='text'||dateModes.includes(c.mode))throw Error('Текст или дата');
      const names={scale:'Количественный',ordinal:'Порядковый',nominal:'Номинальный'};v.measure=param;note=names[c.measure]+' → '+names[param]
     }
     if(op==='blank'){
      if(c.mode!=='checkbox'||!['missing','zero','group','conditional'].includes(c.blank)||c.missing_codes.map(Number).includes(0))throw Error('Не отметка или есть особый код');
      v.blank=param;note=param==='zero'?'Пусто → 0':param==='group'?'Автоматически по группе':'Пусто → системный пропуск'
     }
     if(op==='type'){
      if(!['category','text','number'].includes(c.mode)||r.reason||!r.n||c.missing_codes.length||c.missing_tokens.length||c.blank!=='missing'||Object.keys(c.value_labels||{}).length)throw Error('Особый столбец или настройки пропусков');
      if(param==='category'&&r.n>60)throw Error('Более 60 вариантов');
      if(param==='number'&&answers(c).some(x=>/^0\d+$|^\d{16,}$/.test(x.trim())))throw Error('Риск потери цифр');
      if(param!==c.mode){v.mode=param;changeMode(v);if(param==='category')v.measure='nominal';note=mode(c)+' → '+mode(v);
       if(param==='category')note+=' · '+Object.entries(v.mapping).map(([s,k])=>s+' = '+k).join(', ')}
     }
     if(op==='scale'){
      v=SurveyBatch.applyScale(c,pairs,trim());
      note=Object.entries(v.mapping).filter(([s,k])=>Number(c.mapping[s])!==k||c.mapping[s]==='').map(([s,k])=>s+': '+(c.mapping[s]??'—')+' → '+k).join(', ');
      if(!note)throw Error('Коды уже совпадают')
     }
     if(v.mode===c.mode&&op!=='scale'&&v.include===c.include&&v.measure===c.measure&&v.blank===c.blank)throw Error('Уже настроено');
     if(v.include)BrowserEngine.transform({configs:[v],context:configs.map(x=>x===c?v:x),options:{trim:trim()}});
     return {i,v,note}
    }catch(e){return {i,note:e.message.split('\n')[0]}}
   });
   previewBatch(rows,pairs)
  }catch(e){$('batchError').textContent=e.message}
 }
}
function previewBatch(rows,pairs){
 const changed=rows.filter(r=>r.v),buttons=[action('Назад',modify),action('Отмена')];
 if(changed.length)buttons.push(action('Применить ('+changed.length+')',()=>{
  remember();for(const {i,v} of changed)configs[i]=v;
  invalidate(true);refreshLists();render();status('Изменено переменных: '+changed.length+'. Для отмены нажмите Ctrl+Z.')
 },true));
 dialog('Предпросмотр изменений','',buttons);
 info('Изменится: '+changed.length+' · Пропущено: '+(rows.length-changed.length)+'. Исходные ответы сохранятся.');
 if(pairs)info('Шкала: '+pairs.map(([s,k])=>s+' = '+k).join(' · '));
 $('message').insertAdjacentHTML('beforeend',rows.map(({i,v,note})=>'<div class="delta '+(v?'':'skip')+'">'+esc(configs[i].name+' · '+configs[i].source)+'<small>'+esc((v?'':'Пропуск · ')+note)+'</small></div>').join(''))
}
$('modify').onclick=safe(modify);
return {init,refresh,toggle,compact:()=>compact}
})();

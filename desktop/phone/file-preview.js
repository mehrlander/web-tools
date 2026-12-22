// Folder and result files use the shared swipe engine, with Bridge's native controls.
(() => {
  'use strict';
  const images=new Set(['image/png','image/jpeg','image/gif','image/webp']);
  const valid=value=>typeof value==='string'&&value.length<=1024&&!/[\\\u0000-\u001f\u007f:]/.test(value)&&value.split('/').every(part=>part&&part!=='.'&&part!=='..'&&part.toLowerCase()!=='.git');
  const safeUrl=value=>{if(typeof value!=='string'||!value||/[\\\u0000-\u0020\u007f]/.test(value))return '';try{const url=new URL(value,location.href);return ['http:','https:'].includes(url.protocol)&&url.origin===location.origin&&!url.username&&!url.password?url.href:'';}catch{return '';}};
  const bytesLabel=value=>value==null?'':value<1000?value+' B':value<1000000?(value/1000).toFixed(1)+' KB':(value/1000000).toFixed(1)+' MB';
  let current;
  const positions=new Map();
  const chevron=right=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" class="size-5" aria-hidden="true"><path d="${right?'m9 5 7 7-7 7':'m15 5-7 7 7 7'}"/></svg>`;
  const closeIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" class="size-5" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>';
  async function bounded(response,limit,signal){
    const reader=response.body?.getReader();if(!reader)throw new Error('File unavailable');
    const chunks=[];let length=0,done=false;
    try{while(true){const value=await reader.read();if(signal.aborted)throw new Error('Aborted');if(value.done){done=true;break;}length+=value.value.byteLength;if(length>limit)return null;chunks.push(value.value);}
      const bytes=new Uint8Array(length);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}return bytes;
    }finally{if(!done)await reader.cancel().catch(()=>{});reader.releaseLock();}
  }
  function displayText(path,state){
    if(!/\.json$/i.test(path)||!Number.isSafeInteger(state.bytes)||state.bytes>65536)return state.text;
    try{
      JSON.parse(state.text);
      // Keep the validated lexical values: reserializing parsed numbers can
      // round large integers and high-precision decimals in a source preview.
      const tokens=state.text.match(/"(?:\\.|[^"\\])*"|[{}\[\],:]|[^\s{}\[\],:]+/g)||[],parts=[];
      let depth=0,length=0;
      const append=value=>{if(length+value.length>1048576)return false;parts.push(value);length+=value.length;return true;};
      const line=()=>{const size=1+depth*2;if(length+size>1048576)return false;parts.push('\n','  '.repeat(depth));length+=size;return true;};
      for(let index=0;index<tokens.length;index++){
        const token=tokens[index];
        if(token==='}'||token===']'){
          depth--;if(tokens[index-1]!==('}'===token?'{':'[')&&!line())return state.text;
          if(!append(token))return state.text;
        }else if(token==='{'||token==='['){
          if(!append(token))return state.text;depth++;
          if(tokens[index+1]!==('{'===token?'}':']')&&!line())return state.text;
        }else if(token===','){
          if(!append(token)||!line())return state.text;
        }else if(!append(token===':'?': ':token))return state.text;
      }
      const formatted=parts.join('');
      if(new Blob([formatted]).size<=1048576)return formatted;
    }catch{}
    return state.text;
  }
  function open({root,path,files=[],paths:providedPaths,contentUrl,shareUrl,closeLabel='Back to folder',background,allowScript=true,onSelect,onClose,onDenied}){
    const explicit=providedPaths!==undefined,parent=valid(path)?path.split('/').slice(0,-1).join('/'):'';
    const listed=explicit?(Array.isArray(providedPaths)?providedPaths:[]):files.filter(entry=>entry.kind==='file').map(entry=>(parent?parent+'/':'')+entry.name);
    const paths=[...new Set(listed.filter(valid))];
    if(!explicit&&valid(path)&&!paths.includes(path))paths.push(path);
    const unavailable=!valid(path)||!paths.includes(path),label=typeof closeLabel==='string'&&closeLabel.trim()?closeLabel:'Back to folder';
    const surface=background===undefined?document.getElementById('overview'):background;
    const covered=surface?.nodeType===1&&surface.ownerDocument===document&&surface!==document.body&&surface!==document.documentElement?surface:null;
    const adapter={contentUrl,shareUrl,label,covered,allowScript,explicit};
    if(!unavailable&&current?.root===root&&current.paths.includes(path)&&Object.keys(adapter).every(key=>current.adapter[key]===adapter[key])&&(!explicit||paths.length===current.paths.length&&paths.every((value,index)=>value===current.paths[index]))){current.select(path);return current;}
    stop();
    const states=new Map();if(unavailable)paths.splice(0,paths.length,'');
    const host=document.createElement('section');host.setAttribute('role','dialog');host.setAttribute('aria-modal','true');host.setAttribute('aria-labelledby','file-preview-title');host.dataset.fileDeck='';
    host.className='fixed inset-0 z-50 flex min-h-0 flex-col bg-stone-50 text-stone-900';
    const button='inline-flex size-10 shrink-0 items-center justify-center rounded-lg text-emerald-800 focus-visible:outline-2 focus-visible:outline-sky-700 disabled:opacity-30';
    host.innerHTML=`<header class="flex-none border-b border-stone-200 bg-stone-100 px-3 py-1"><div class="flex min-w-0 items-center gap-1"><button data-preview-close aria-label="Back to folder" class="${button}">${closeIcon}</button><h2 id="file-preview-title" class="min-w-0 flex-1 truncate text-base font-semibold"></h2><span data-preview-position class="shrink-0 px-1 text-[13px] tabular-nums text-stone-600" aria-live="polite"></span><button data-preview-previous aria-label="Previous file" class="${button}">${chevron(false)}</button><button data-preview-next aria-label="Next file" class="${button}">${chevron(true)}</button></div><div data-preview-actions hidden class="flex min-h-9 min-w-0 items-center gap-3 text-sm text-emerald-800"><a data-preview-open target="_blank" rel="noopener noreferrer" class="inline-flex min-h-9 shrink-0 items-center">Open ↗</a><a data-preview-download class="inline-flex min-h-9 shrink-0 items-center">Download</a><button data-preview-copy class="min-h-9 shrink-0">Copy link</button><button data-preview-script hidden class="min-h-9 shrink-0 font-medium">Review and run</button><span data-preview-meta class="ml-auto shrink-0 text-xs tabular-nums text-stone-500"></span></div><p data-preview-status role="status" class="text-xs text-stone-500"></p></header><div data-preview-track class="min-h-0 min-w-0 flex-1"></div>`;
    const q=selector=>host.querySelector(selector),start=unavailable?0:paths.indexOf(path),priorInert=covered?.inert;
    q('[data-preview-close]').setAttribute('aria-label',label);
    let selected=start,dead=false,denied=false,deck;
    const customUrl=(callback,value,download)=>{try{return typeof callback==='function'?safeUrl(callback(value,download)):'';}catch{return '';}};
    const url=(index,download=false)=>{if(contentUrl!==undefined)return customUrl(contentUrl,paths[index],download);const params=new URLSearchParams({root,path:paths[index]});if(download)params.set('download','1');return '/api/v1/files/content?'+params;};
    const link=index=>{if(shareUrl!==undefined)return customUrl(shareUrl,paths[index]);const target=new URL(location.pathname,location.origin);target.hash=new URLSearchParams({view:'files',root,file:paths[index]});return safeUrl(target.href);};
    const href=(node,value)=>{if(value)node.href=value;else node.removeAttribute('href');};
    const selectedPath=()=>paths[selected];
    function chrome(){
      if(dead)return;
      const state=states.get(selected)||{},name=selectedPath().split('/').at(-1)||'File unavailable';
      q('#file-preview-title').textContent=name;q('#file-preview-title').title=name;document.title=name+' | Files | Bridge';
      q('[data-preview-position]').textContent=(selected+1)+' of '+paths.length;
      q('[data-preview-position]').hidden=paths.length===1;
      q('[data-preview-previous]').hidden=paths.length===1;q('[data-preview-next]').hidden=paths.length===1;
      q('[data-preview-previous]').disabled=denied||selected===0;q('[data-preview-next]').disabled=denied||selected===paths.length-1;
      const readingFocus=[...deck.track.children].some((slide,index)=>index!==selected&&slide.contains(document.activeElement));
      for(const [index,slide]of [...deck.track.children].entries()){
        const active=index===selected;slide.inert=!active;slide.setAttribute('aria-hidden',String(!active));slide.tabIndex=active?0:-1;
        for(const node of slide.querySelectorAll('pre,table,[data-preview-image]')){
          const scroller=node.localName==='table'?node.parentElement:node;
          scroller.dataset.fileHorizontal='';scroller.style.overscrollBehaviorX='contain';scroller.tabIndex=active?0:-1;
        }
        if(active&&readingFocus)slide.focus({preventScroll:true});
      }
      q('[data-preview-actions]').hidden=state.status!=='ready'||denied;
      q('[data-preview-meta]').textContent=state.status==='ready'?bytesLabel(state.bytes):'';
      q('[data-preview-meta]').title=state.mime||'';
      q('[data-preview-status]').textContent=state.message||(state.status==='loading'?'Reading file…':'');
      const markdown=/\.md$/i.test(name)&&state.text!==undefined;
      q('[data-preview-open]').textContent=markdown?'Source ↗':'Open ↗';href(q('[data-preview-open]'),state.urls?.source);
      href(q('[data-preview-download]'),state.urls?.download);q('[data-preview-download]').download=name;
      q('[data-preview-copy]').disabled=state.status!=='ready'||!state.share;
      const script=Boolean(allowScript===true&&window.NowScripts&&/\.ps1$/i.test(name)&&state.text!==undefined&&state.bytes<=65536);
      q('[data-preview-script]').hidden=!script;q('[data-preview-meta]').hidden=script;
    }
    function release(index){const state=states.get(index);if(!state)return;if(!denied){if(positions.size>=128)positions.delete(positions.keys().next().value);positions.set(root+'\0'+paths[index],state.slide.parentElement?.scrollTop||0);}state.request?.abort();if(state.imageUrl)URL.revokeObjectURL(state.imageUrl);states.delete(index);}
    function paint(index){
      const state=states.get(index);if(!state||dead)return;
      const {slide}=state;slide.replaceChildren();slide.style.height='';
      if(state.status==='ready'){
        if(state.imageUrl){
          slide.style.height='100%';
          const canvas=document.createElement('div');canvas.className='relative h-full min-h-0 bg-stone-100';
          const viewport=document.createElement('div');viewport.dataset.previewImage='';viewport.className='flex h-full w-full items-center justify-center overflow-auto overscroll-contain p-3';
          const image=document.createElement('img');image.src=state.imageUrl;image.alt=paths[index].split('/').at(-1);image.draggable=false;image.className='block max-h-full max-w-full object-contain';
          const zoom=document.createElement('button');zoom.dataset.previewZoom='';zoom.className='absolute right-3 top-3 inline-flex min-h-10 items-center gap-1.5 rounded-full border border-stone-200 bg-white px-3 text-sm font-medium text-emerald-800 shadow-sm focus-visible:outline-2 focus-visible:outline-sky-700';zoom.textContent='＋ Zoom';zoom.setAttribute('aria-label','Zoom into image');zoom.setAttribute('aria-pressed','false');
          let enlarged=false;
          const toggle=()=>{enlarged=!enlarged;viewport.classList.toggle('flex',!enlarged);image.style.maxHeight=enlarged?'none':'';image.style.maxWidth=enlarged?'none':'';image.style.width=enlarged?Math.max(image.naturalWidth,viewport.clientWidth*2)+'px':'';viewport.scrollLeft=0;viewport.scrollTop=0;zoom.textContent=enlarged?'Fit image':'＋ Zoom';zoom.setAttribute('aria-label',enlarged?'Fit image to screen':'Zoom into image');zoom.setAttribute('aria-pressed',String(enlarged));};
          zoom.addEventListener('click',toggle);image.addEventListener('dblclick',toggle);
          image.onload=()=>restore(true);image.onerror=()=>{if(states.get(index)===state){state.message='Image unavailable';if(index===selected)chrome();}};
          viewport.append(image);canvas.append(viewport,zoom);slide.append(canvas);
        }
        else if(state.text!==undefined){const markdown=/\.md$/i.test(paths[index])&&window.NowReading?.document;const node=document.createElement(markdown?'article':'pre');node.className=markdown?'mx-auto max-w-3xl min-w-0 break-words px-4 py-4 sm:px-8 sm:py-6 text-base leading-7':'mx-auto max-w-5xl m-0 whitespace-pre-wrap break-words p-4 text-base leading-7';if(markdown)node.innerHTML=window.NowReading.document(state.text);else node.textContent=displayText(paths[index],state);slide.append(node);}
        else{slide.style.height='100%';const note=document.createElement('div');note.className='flex h-full min-h-0 items-center justify-center px-6 py-8';note.innerHTML=`<div class="max-w-sm text-center"><svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1.5" class="mx-auto mb-4 size-12 text-stone-400" aria-hidden="true"><path d="M13 6h15l8 8v28H13zM28 6v9h8M19 24h11M19 30h11"/></svg><p class="text-base font-medium">Preview unavailable for this file.</p><p class="mt-2 text-sm leading-6 text-stone-500">Open it in another app, or download a copy.</p><a class="mt-5 inline-flex min-h-10 items-center rounded-lg border border-stone-300 bg-white px-4 text-sm font-medium text-emerald-800" download>Download</a></div>`;const link=note.querySelector('a');href(link,state.urls.download);link.download=paths[index].split('/').at(-1);slide.append(note);}
      }else{const note=document.createElement('p');note.className='p-6 text-sm text-stone-500';note.textContent=state.message||'Reading file…';slide.append(note);}
      const restore=force=>{if(states.get(index)!==state||state.status!=='ready'||state.restored)return;const scroller=slide.parentElement;if(!scroller)return;const top=positions.get(root+'\0'+paths[index])||0;scroller.scrollTop=top;if(force||!top||scroller.scrollTop===top)state.restored=true;};
      if(state.status==='ready')requestAnimationFrame(()=>restore(false));
      if(index===selected)chrome();
    }
    async function read(index,slide){
      release(index);const request=new AbortController(),state={slide,request,status:'loading'};states.set(index,state);paint(index);
      const timeout=setTimeout(()=>request.abort(),15000),alive=()=>!dead&&!denied&&states.get(index)===state&&!request.signal.aborted;
      const checked=response=>{if(!response.ok)throw Object.assign(new Error('File unavailable'),{status:response.status});return response;};
      const type=response=>(response.headers.get('Content-Type')||'').split(';')[0].trim().toLowerCase();
      try{
        if(unavailable)throw new Error('File unavailable');
        state.urls={source:url(index),download:url(index,true)};if(!state.urls.source||!state.urls.download)throw new Error('File unavailable');state.share=link(index);
        const head=checked(await fetch(state.urls.source,{method:'HEAD',cache:'no-store',signal:request.signal}));if(!alive())return;
        let mime=type(head),length=head.headers.get('Content-Length'),bytes=length!==null&&/^\d+$/.test(length)&&Number.isSafeInteger(Number(length))?Number(length):null;
        let body,limit=images.has(mime)?32*1024*1024:mime==='text/plain'?1024*1024:0;
        if(limit&&(bytes===null||bytes<=limit)){
          const response=checked(await fetch(state.urls.source,{cache:'no-store',signal:request.signal}));if(!alive()){await response.body?.cancel().catch(()=>{});return;}
          mime=type(response);limit=images.has(mime)?32*1024*1024:mime==='text/plain'?1024*1024:0;
          if(limit){body=await bounded(response,limit,request.signal);bytes=body?.byteLength??null;}else await response.body?.cancel();
        }
        if(!alive())return;Object.assign(state,{status:'ready',mime,bytes,request:null});
        if(body){if(images.has(mime))state.imageUrl=URL.createObjectURL(new Blob([body],{type:mime}));else{const script=/\.ps1$/i.test(paths[index]),encoding=script&&body[0]===255&&body[1]===254?'utf-16le':script&&body[0]===254&&body[1]===255?'utf-16be':'utf-8';state.text=new TextDecoder(encoding).decode(body);}}
        paint(index);
      }catch(error){
        if(dead||states.get(index)!==state)return;
        if(error.status===403){denied=true;for(const key of [...positions.keys()])if(key.startsWith(root+'\0'))positions.delete(key);for(const [i,value]of states){value.request?.abort();if(value.imageUrl)URL.revokeObjectURL(value.imageUrl);states.set(i,{slide:value.slide,status:'error',message:'Access unavailable'});paint(i);}onDenied?.();chrome();return;}
        if(request.signal.aborted&&states.get(index)!==state)return;
        Object.assign(state,{status:'error',request:null,urls:null,share:'',message:error.status===404?'File not found':'File unavailable'});paint(index);
      }finally{clearTimeout(timeout);}
    }
    function select(index,notify=true){
      if(dead||index<0||index>=paths.length)return;
      const changed=selected!==index;selected=index;chrome();
      if(changed&&notify)onSelect?.(selectedPath());
    }
    deck=window.swipeDeck.core(paths.length,(index,slide)=>{if(dead)return;if(denied){states.set(index,{slide,status:'error',message:'Access unavailable'});paint(index);}else read(index,slide);},{start,keep:1,slidePad:'p-0',innerClass:'min-h-full',snapStop:true,release});
    deck.track.setAttribute('aria-label',explicit?'Files in this result':'Files in this folder');
    deck.track.addEventListener('touchmove',event=>event.stopPropagation(),{passive:true});
    q('[data-preview-track]').append(deck.track);deck.onSlide(index=>select(index));
    const teardown=()=>{if(dead)return;dead=true;window.removeEventListener('keydown',key);if(deck.destroy)deck.destroy();else for(let i=0;i<paths.length;i++)deck.drop(i);for(const index of [...states.keys()])release(index);host.remove();if(covered)covered.inert=priorInert;if(current?.host===host)current=null;};
    const close=()=>{teardown();onClose?.();};
    const move=direction=>{if(!denied)deck.go(Math.max(0,Math.min(paths.length-1,selected+direction)));};
    const key=event=>{
      if(dead||event.defaultPrevented)return;
      if(event.key==='Tab'){
        const controls=[...host.querySelectorAll('button:not([disabled]),a[href],input:not([disabled]),textarea:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])')].filter(node=>!node.closest('[hidden],[inert],[aria-hidden="true"]'));
        const index=controls.indexOf(document.activeElement);
        if(controls.length&&(event.shiftKey?index<=0:index<0||index===controls.length-1)){event.preventDefault();controls[event.shiftKey?controls.length-1:0].focus();}
        return;
      }
      if(event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||event.target.closest?.('input,textarea,select,[contenteditable="true"]'))return;
      const horizontal=event.target.closest?.('[data-file-horizontal]');
      if(horizontal&&horizontal.scrollWidth>horizontal.clientWidth&&['ArrowLeft','ArrowRight'].includes(event.key))return;
      if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();close();}else if(event.key==='ArrowRight'||event.key==='ArrowLeft'){event.preventDefault();move(event.key==='ArrowRight'?1:-1);}
    };
    host.addEventListener('click',async event=>{
      if(event.target.closest('[data-preview-close]'))close();
      else if(event.target.closest('[data-preview-previous]'))move(-1);
      else if(event.target.closest('[data-preview-next]'))move(1);
      else if(event.target.closest('[data-preview-copy]')){const state=states.get(selected);let message='Copy unavailable';try{if(state?.status==='ready'&&state.share){await navigator.clipboard.writeText(state.share);message='Link copied';}}catch{}if(!dead)q('[data-preview-status]').textContent=message;}
      else if(event.target.closest('[data-preview-script]')){const state=states.get(selected);if(allowScript===true&&state?.status==='ready'&&state.text!==undefined&&state.bytes<=65536&&/\.ps1$/i.test(selectedPath()))window.NowScripts?.openFromFile(root,selectedPath(),selectedPath().split('/').at(-1));}
    });
    if(covered)covered.inert=true;document.body.append(host);window.addEventListener('keydown',key);chrome();
    current={root,paths,host,adapter,stop:teardown,select:value=>{const index=valid(value)?paths.indexOf(value):-1;if(index>=0&&index!==selected){select(index,false);deck.go(index,'instant');}},refresh:()=>{const state=states.get(selected);if(!denied&&state)read(selected,state.slide);}};
    requestAnimationFrame(()=>{if(!dead){deck.go(start,'instant');q('[data-preview-close]').focus({preventScroll:true});}});
    return current;
  }
  function stop(){current?.stop();}
  window.NowFilePreview={open,stop,active:()=>Boolean(current),refresh:()=>current?.refresh(),select:(root,path)=>{if(!valid(path)||current?.root!==root||!current.paths.includes(path))return false;current.select(path);return true;}};
})();

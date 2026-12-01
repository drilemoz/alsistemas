'use strict'
// Local, bounded VT-style screen. Never interprets terminal output as HTML or URLs.
;(() => {
  const colors=['#18212b','#ed7777','#79d89b','#f3cd77','#83aaff','#d69af6','#77d8df','#dbe4ee','#65758a','#ff9b9b','#a1f0b9','#ffe29e','#afc8ff','#e8b8ff','#a0f3f6','#ffffff']
  const palette=n=>n<16?colors[n]:n<232?`rgb(${[Math.floor((n-16)/36),Math.floor((n-16)/6)%6,(n-16)%6].map(v=>v?55+40*v:0).join(',')})`:`rgb(${Array(3).fill(8+10*(n-232)).join(',')})`
  const clamp=(n,min,max)=>Math.min(max,Math.max(min,n))
  const normal=()=>({fg:null,bg:null,bold:false,under:false,inverse:false,dim:false,italic:false})
  const width=c=>/\p{Mark}/u.test(c)?0:/[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\uff01-\uff60\u{1f300}-\u{1faff}\u{20000}-\u{3ffff}]/u.test(c)?2:1
  class TerminalScreen {
    constructor(cols=100,rows=30){this.cols=cols;this.rows=rows;this.reset()}
    blank(){return {ch:' ',...this.style}}
    line(){return Array.from({length:this.cols},()=>this.blank())}
    reset(){this.style=normal();this.grid=Array.from({length:this.rows},()=>this.line());this.history=[];this.x=0;this.y=0;this.top=0;this.bottom=this.rows-1;this.saved=null;this.primary=null;this.state='text';this.seq='';this.cursor=true;this.application=false;this.wrap=true;this.insert=false;this.origin=false;this.pasteMode=false;this.charset=false}
    resize(cols,rows){if(cols===this.cols&&rows===this.rows)return;this.cols=cols;this.rows=rows;this.reset()}
    scroll(n=1,down=false){n=clamp(n,1,this.bottom-this.top+1);for(let i=0;i<n;i++){if(down){this.grid.splice(this.bottom,1);this.grid.splice(this.top,0,this.line())}else{const [line]=this.grid.splice(this.top,1);if(!this.primary&&this.top===0&&this.bottom===this.rows-1){this.history.push(line);if(this.history.length>500)this.history.shift()}this.grid.splice(this.bottom,0,this.line())}}}
    lf(){if(this.y===this.bottom)this.scroll();else this.y=Math.min(this.rows-1,this.y+1)}
    save(){this.saved={x:this.x,y:this.y,style:{...this.style}}}
    restore(){if(this.saved){this.x=this.saved.x;this.y=this.saved.y;this.style={...this.saved.style}}}
    alt(on){if(on&&!this.primary){this.primary={grid:this.grid,x:this.x,y:this.y,top:this.top,bottom:this.bottom,saved:this.saved,style:{...this.style}};this.grid=Array.from({length:this.rows},()=>this.line());this.x=this.y=this.top=0;this.bottom=this.rows-1;this.saved=null}else if(!on&&this.primary){const p=this.primary;this.primary=null;Object.assign(this,p)}}
    put(c){const w=width(c);if(!w){const prev=this.grid[this.y][Math.min(this.cols-1,Math.max(0,this.x-1))];if(prev&&prev.ch&&prev.ch.length<16)prev.ch+=c;return}if(this.x+w>this.cols){if(this.wrap){this.x=0;this.lf()}else this.x=this.cols-w}const line=this.grid[this.y];if(this.insert){line.splice(this.x,0,...Array.from({length:w},()=>this.blank()));line.length=this.cols}if(line[this.x]?.ch===''&&this.x>0)line[this.x-1]=this.blank();if(line[this.x+1]?.ch==='')line[this.x+1]=this.blank();line[this.x]={ch:c,...this.style};if(w===2)line[this.x+1]={ch:'',...this.style};this.x+=w}
    erase(y,a,b){for(let x=clamp(a,0,this.cols);x<Math.min(b,this.cols);x++)this.grid[y][x]=this.blank()}
    sgr(p){for(let i=0;i<p.length;i++){const n=p[i];if(n===0)this.style=normal();else if(n===1)this.style.bold=true;else if(n===2)this.style.dim=true;else if(n===3)this.style.italic=true;else if(n===4)this.style.under=true;else if(n===7)this.style.inverse=true;else if(n===22)this.style.bold=this.style.dim=false;else if(n===23)this.style.italic=false;else if(n===24)this.style.under=false;else if(n===27)this.style.inverse=false;else if(n===39)this.style.fg=null;else if(n===49)this.style.bg=null;else if(n>=30&&n<=37)this.style.fg=palette(n-30);else if(n>=40&&n<=47)this.style.bg=palette(n-40);else if(n>=90&&n<=97)this.style.fg=palette(n-82);else if(n>=100&&n<=107)this.style.bg=palette(n-92);else if(n===38||n===48){const k=n===38?'fg':'bg';if(p[i+1]===5&&i+2<p.length){this.style[k]=palette(clamp(p[i+2],0,255));i+=2}else if(p[i+1]===2&&i+4<p.length){this.style[k]=`rgb(${p.slice(i+2,i+5).map(v=>clamp(v,0,255)).join(',')})`;i+=4}}}}
    csi(seq,f){const priv=seq.startsWith('?');if(priv)seq=seq.slice(1);if(!/^[0-9;]*$/.test(seq))return;const p=seq.split(';').map(v=>Math.min(10000,Number(v)||0)),n=p[0]||1;const cx=()=>clamp(this.x,0,this.cols-1);const y0=this.origin?this.top:0,y1=this.origin?this.bottom:this.rows-1;
      if(f==='m'&&!priv){this.sgr(p);return}
      if((f==='h'||f==='l')){const on=f==='h';for(const v of p){if(priv){if(v===1)this.application=on;else if(v===7)this.wrap=on;else if(v===6){this.origin=on;this.x=0;this.y=on?this.top:0}else if(v===25)this.cursor=on;else if([47,1047,1049].includes(v))this.alt(on);else if(v===2004)this.pasteMode=on}else if(v===4)this.insert=on}return}if(priv)return;
      if(f==='A')this.y=clamp(this.y-n,y0,y1);else if(f==='B'||f==='e')this.y=clamp(this.y+n,y0,y1);else if(f==='C'||f==='a')this.x=clamp(cx()+n,0,this.cols-1);else if(f==='D')this.x=clamp(cx()-n,0,this.cols-1);else if(f==='E'||f==='F'){this.y=clamp(this.y+(f==='E'?n:-n),y0,y1);this.x=0}else if(f==='G'||f==='`')this.x=clamp(n-1,0,this.cols-1);else if(f==='d')this.y=clamp(y0+n-1,y0,y1);else if(f==='H'||f==='f'){this.y=clamp(y0+n-1,y0,y1);this.x=clamp((p[1]||1)-1,0,this.cols-1)}else if(f==='J'){if(p[0]===2||p[0]===3){for(let y=0;y<this.rows;y++)this.erase(y,0,this.cols);if(p[0]===3)this.history=[]}else if(p[0]===0){this.erase(this.y,cx(),this.cols);for(let y=this.y+1;y<this.rows;y++)this.erase(y,0,this.cols)}else if(p[0]===1){for(let y=0;y<this.y;y++)this.erase(y,0,this.cols);this.erase(this.y,0,cx()+1)}}else if(f==='K'){if(p[0]===0)this.erase(this.y,cx(),this.cols);else if(p[0]===1)this.erase(this.y,0,cx()+1);else if(p[0]===2)this.erase(this.y,0,this.cols)}else if(f==='X')this.erase(this.y,cx(),cx()+n);else if(f==='P'||f==='@'){const line=this.grid[this.y],count=Math.min(n,this.cols-cx());if(f==='P'){line.splice(cx(),count);while(line.length<this.cols)line.push(this.blank())}else{line.splice(cx(),0,...Array.from({length:count},()=>this.blank()));line.length=this.cols}}else if(f==='L'||f==='M'){if(this.y>=this.top&&this.y<=this.bottom){const old=this.top;this.top=this.y;this.scroll(n,f==='L');this.top=old}}else if(f==='S'||f==='T')this.scroll(n,f==='T');else if(f==='r'){const a=n-1,b=(p[1]||this.rows)-1;if(a>=0&&a<b&&b<this.rows){this.top=a;this.bottom=b;this.x=0;this.y=this.origin?a:0}}else if(f==='s')this.save();else if(f==='u')this.restore()
    }
    write(raw){for(const c of raw){if(this.state==='str'){if(c==='\x07'||c==='\x9c')this.state='text';else if(c==='\x1b')this.state='strEsc';continue}if(this.state==='strEsc'){this.state=c==='\\'?'text':'str';continue}if(c==='\x1b'){this.state='esc';continue}if(c==='\x18'||c==='\x1a'){this.state='text';continue}if(this.state==='esc'){this.state='text';if(c==='['){this.state='csi';this.seq=''}else if(']P_^X'.includes(c))this.state='str';else if('()*+#%'.includes(c)){this.state='charset';this.charset=c==='('}else if(c==='7')this.save();else if(c==='8')this.restore();else if(c==='D')this.lf();else if(c==='E'){this.x=0;this.lf()}else if(c==='M'){if(this.y===this.top)this.scroll(1,true);else this.y=Math.max(0,this.y-1)}else if(c==='c')this.reset();continue}if(this.state==='charset'){this.state='text';continue}if(this.state==='csi'){if(c>='@'&&c<='~'){this.csi(this.seq,c);this.state='text'}else if(this.seq.length<128)this.seq+=c;else this.state='discard';continue}if(this.state==='discard'){if(c>='@'&&c<='~')this.state='text';continue}if(c==='\x9b'){this.state='csi';this.seq='';continue}if(c==='\x9d'||c==='\x90'||c==='\x98'||c==='\x9e'||c==='\x9f'){this.state='str';continue}if(c==='\r')this.x=0;else if(c==='\n'||c==='\v'||c==='\f')this.lf();else if(c==='\b')this.x=Math.max(0,this.x-1);else if(c==='\t')this.x=Math.min(this.cols-1,(Math.floor(this.x/8)+1)*8);else if(c>=' '&&!(c>='\x7f'&&c<='\x9f'))this.put(c)}}
    lines(){return this.primary?this.grid:[...this.history,...this.grid]}
    text(){return this.lines().map(line=>line.map(c=>c.ch).join('').trimEnd()).join('\n').trimEnd()}
    render(el){const near=el.scrollHeight-el.scrollTop-el.clientHeight<50,frag=document.createDocumentFragment(),lines=this.lines(),offset=lines.length-this.rows;for(let y=0;y<lines.length;y++){const row=document.createElement('div');row.className='terminal-row';let last=null,span=null,run='';for(let x=0;x<this.cols;x++){const c=lines[y][x];if(!c||c.ch==='')continue;const cursor=this.cursor&&y===offset+this.y&&x===Math.min(this.cols-1,this.x),inv=c.inverse!==cursor;const style=[inv?(c.bg||'#101820'):(c.fg||'#dbe4ee'),inv?(c.fg||'#dbe4ee'):(c.bg||''),c.bold,c.under,c.dim,c.italic].join('|');if(style!==last){if(span)span.append(document.createTextNode(run));run='';span=document.createElement('span');const [fg,bg]=style.split('|');span.style.color=fg;if(bg)span.style.backgroundColor=bg;if(c.bold)span.classList.add('vt-bold');if(c.under)span.classList.add('vt-under');if(c.dim)span.classList.add('vt-dim');if(c.italic)span.classList.add('vt-italic');row.append(span);last=style}run+=c.ch}if(span)span.append(document.createTextNode(run));frag.append(row)}el.replaceChildren(frag);if(near||this.primary)el.scrollTop=el.scrollHeight}
    key(key){const arrows={ArrowUp:'A',ArrowDown:'B',ArrowRight:'C',ArrowLeft:'D',Home:'H',End:'F'};if(arrows[key])return '\x1b'+(this.application?'O':'[')+arrows[key];return {Enter:'\r',Backspace:'\x7f',Tab:'\t',Escape:'\x1b',Delete:'\x1b[3~',Insert:'\x1b[2~',PageUp:'\x1b[5~',PageDown:'\x1b[6~',F1:'\x1bOP',F2:'\x1bOQ',F3:'\x1bOR',F4:'\x1bOS',F5:'\x1b[15~',F6:'\x1b[17~',F7:'\x1b[18~',F8:'\x1b[19~',F9:'\x1b[20~',F10:'\x1b[21~',F11:'\x1b[23~',F12:'\x1b[24~'}[key]||''}
  }
  globalThis.ALTerminalScreen=TerminalScreen
})()

// One in-flight request; Ctrl+C drops unsent input, never replays a command.
;(() => {
  class TerminalInputQueue {
    constructor(send,notify=()=>{}) {this.send=send;this.notify=notify;this.waiting=[];this.running=false;this.closed=false}
    cancelWaiting() {const dropped=this.waiting.length;for(const item of this.waiting.splice(0))item.resolve(false);return dropped}
    close() {this.closed=true;this.cancelWaiting()}
    push(value) {
      if(this.closed||!value)return Promise.resolve(false)
      if(new TextEncoder().encode(value).length>4096){this.notify('Entrada excede 4 KiB.');return Promise.resolve(false)}
      const interrupt=value==='\x03'
      if(interrupt){const dropped=this.cancelWaiting();this.notify(dropped?'Ctrl+C solicitado; entradas pendentes descartadas.':'Ctrl+C solicitado…')}
      else if(this.waiting.length+(this.running?1:0)>=64){this.notify('Fila de entrada cheia.');return Promise.resolve(false)}
      return new Promise(resolve=>{this.waiting.push({value,resolve,interrupt});void this.drain()})
    }
    async drain() {
      if(this.running||this.closed)return
      this.running=true
      try {
        while(!this.closed&&this.waiting.length){
          const item=this.waiting.shift()
          try {
            await this.send(item.value)
            item.resolve(!this.closed)
            if(!this.closed&&item.interrupt)this.notify('Ctrl+C enviado ao terminal.')
          } catch(error) {
            item.resolve(false)
            if(!this.closed){
              const dropped=this.cancelWaiting()
              this.notify('Envio não confirmado. '+(dropped?'Entradas pendentes descartadas. ':'')+'Confira a saída antes de tentar novamente. '+(error?.message||''))
            }
          }
        }
      } finally {this.running=false}
    }
  }
  globalThis.ALTerminalInputQueue=TerminalInputQueue
})()

// Presentation helpers: use structured monitor data, never interpret shell output.
;(() => {
  const validNumber = n => typeof n === 'number' && Number.isFinite(n) && n >= 0
  const unavailable = 'Indisponível'
  const number = (n,digits=0) => validNumber(n) ? n.toLocaleString('pt-BR',{maximumFractionDigits:digits,minimumFractionDigits:digits}) : unavailable
  function duration(n){
    if(!validNumber(n))return unavailable
    const parts=[[Math.floor(n/86400),'dia','dias'],[Math.floor(n%86400/3600),'hora','horas'],[Math.floor(n%3600/60),'minuto','minutos']]
    return parts.filter(([v])=>v>0).map(([v,s,p])=>`${number(v)} ${v===1?s:p}`).join(', ')||'Menos de 1 minuto'
  }
  function size(n){if(!validNumber(n))return unavailable;return n>=1073741824?number(n/1073741824,1)+' GiB':number(n/1048576)+' MiB'}
  function pair(available,total){return validNumber(available)&&validNumber(total)&&available<=total?`${size(available)} de ${size(total)}`:unavailable}
  function summary(m={}){
    if(!m||typeof m!=='object')m={}
    const load=Array.isArray(m.loadAverage)&&m.loadAverage.length>=3&&m.loadAverage.slice(0,3).every(validNumber)?m.loadAverage.slice(0,3).map(n=>number(n,2)).join(' / '):unavailable
    const states={active:'Ativo',inactive:'Inativo',failed:'Falha',activating:'Iniciando',deactivating:'Encerrando',reloading:'Recarregando',refreshing:'Atualizando',maintenance:'Em manutenção'}
    return [
      ['Servidor',typeof m.hostname==='string'&&m.hostname.trim()?m.hostname:unavailable],
      ['Tempo ligado',duration(m.uptimeSeconds)],
      ['Carga média (1 / 5 / 15 min)',load],
      ['CPUs virtuais',validNumber(m.cpuCount)&&m.cpuCount>0?number(m.cpuCount):unavailable],
      [m.ram?.source==='free'?'RAM livre':'RAM disponível',pair(m.ram?.available,m.ram?.total)],
      ['Disco livre',pair(m.disk?.free,m.disk?.total)],
      ...[['nginx','Nginx'],['php8.3-fpm','PHP-FPM'],['mariadb','MariaDB']].map(([key,label])=>[label,Object.hasOwn(states,m.services?.[key])?states[m.services[key]]:unavailable])
    ]
  }
  function preferences(value){return {mode:value?.mode==='raw'?'raw':'simple',font:[11,12,13,14,16].includes(value?.font)?value.font:13}}
  class History {
    constructor(){this.items=[]}
    add(value){if(typeof value!=='string'||!value.trim()||value.length>2000)return;this.items=this.items.filter(item=>item!==value);this.items.unshift(value);this.items.length=Math.min(this.items.length,30)}
    search(query=''){const q=String(query).slice(0,100).toLocaleLowerCase('pt-BR');return this.items.filter(item=>item.toLocaleLowerCase('pt-BR').includes(q))}
    clear(){this.items=[]}
  }
  globalThis.ALTerminalView={summary,preferences,History}
})()

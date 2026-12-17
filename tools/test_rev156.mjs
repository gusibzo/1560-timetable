import {readFileSync} from 'node:fs';
import {strict as assert} from 'node:assert';
import vm from 'node:vm';

const root = process.argv[2] || '_site';
const html = readFileSync(root + '/index.html', 'utf8');
const script = html.match(/<script id="rev156-open-at-bus">([\s\S]*?)<\/script>/)?.[1];
assert.ok(script, 'The published page must include the opening behavior');

function fixture({rowTop=900, pageHeight=1800, inset=0, headingHeight=0, extension=false}={}) {
  const events = {}, frames = [], scrolls = [];
  let spacer = null, syncs = 0, timer, resize;
  const window = {
    scrollY:0, scrollX:12, innerHeight:800,
    addEventListener(name, fn) { (events[name] ||= []).push(fn); },
    scrollTo(value) { scrolls.push(value); this.scrollY = value.top; }
  };
  const header = {height:300, getBoundingClientRect(){return {height:this.height,bottom:this.height};}};
  const focus = {
    addEventListener(name, fn){this.click=fn;},
    setAttribute(name, value){this[name]=value;},
    querySelector(){return this;}
  };
  header.classList = {toggle(){
    header.height = header.height === 300 ? 60 : 300;
    return header.height === 60;
  }};
  const makeRow = (top,height)=>({isConnected:true,
    getBoundingClientRect:()=>({top:top-window.scrollY,bottom:top-window.scrollY+height,height})});
  const row = makeRow(rowTop,80);
  const children = [row,makeRow(rowTop+80,108),makeRow(rowTop+188,72)];
  children.forEach((r,i)=>{r.previousElementSibling=children[i-1];});
  const headings = {style:{},getBoundingClientRect:()=>({height:headingHeight})};
  const rows = {parentElement:{tHead:headings},children, firstElementChild:row, lastElementChild:children[2],
    addEventListener:window.addEventListener};
  const marker = {closest:()=>row};
  const scroller = {get scrollHeight(){return pageHeight+parseFloat(spacer?.style.height||0);}};
  const document = {
    hidden:false, readyState:'loading', scrollingElement:scroller,
    addEventListener:window.addEventListener,
    getElementById:id=>id==="schedule-focus"?focus:spacer,
    createElement:()=>({style:{},setAttribute(){}}),
    querySelector(selector) {
      if(selector.includes('td.next')) return this.hasMarker ? marker : null;
      if(selector==='.sticky-head') return header;
      if(selector==='#rows') return rows;
      if(selector==='dialog[open]') return this.modal;
      if(selector==='main.wrap') return {appendChild(el){spacer=el;}};
      return null;
    },
    hasMarker:true
  };
  const history = {scrollRestoration:'auto'};
  vm.runInNewContext(script, {window,document,history,
    getComputedStyle:()=>({top:String(inset)}),
    requestAnimationFrame:fn=>frames.push(fn),
    setTimeout:fn=>{timer=fn;return 1;}, clearTimeout:()=>{timer=null;},
    ResizeObserver:class {constructor(fn){resize=fn;}observe(){}},
    rev23SyncCounter:()=>{syncs++;},
  });
  return {window,document,history,scrolls,header,children,resize,focus,headings,
    emit(name,event={}){for(const fn of events[name]||[]) fn(event);},
    slide(y){window.scrollY=y;this.emit('scroll');},
    idle(){timer?.();},
    flush(){while(frames.length) frames.shift()();},
    get spaceHeight(){return parseFloat(spacer?.style.height||0);},
    get syncs(){return syncs;}
  };
}

const middle=fixture({inset:12});
middle.emit('pageshow');middle.flush();
assert.equal(middle.window.scrollY,588);
assert.equal(middle.scrolls[0].left,12);
assert.equal(middle.spaceHeight,0);
assert.equal(middle.history.scrollRestoration,'manual');
assert.equal(middle.syncs,1);

const last=fixture({rowTop:1700});
last.emit('pageshow');last.flush();
assert.equal(last.window.scrollY,1400);
assert.equal(last.spaceHeight,400,'Final row needs enough trailing space');
last.emit('pageshow');last.flush();
assert.equal(last.spaceHeight,400,'Repeated opening must not grow the gap');

const early=fixture({rowTop:200});
early.emit('pageshow');early.flush();
assert.equal(early.window.scrollY,0,'Never request a negative scroll');

const user=fixture();
user.emit('pageshow');user.emit('touchstart');user.flush();
assert.equal(user.scrolls.length,0,'User scrolling cancels a pending jump');
user.document.hidden=true;user.emit('visibilitychange');user.flush();
assert.equal(user.scrolls.length,0);
user.document.hidden=false;user.emit('visibilitychange');user.flush();
assert.equal(user.scrolls.length,1,'Returning to the app realigns the bus');

const absent=fixture();absent.document.hasMarker=false;
absent.emit('pageshow');absent.flush();
assert.equal(absent.scrolls.length,0,'Do not jump when there is no current bus');

const swipe=fixture();
swipe.slide(656);swipe.emit('scrollend');
assert.equal(swipe.window.scrollY,680,'Align the nearest divider, using the actual row heights');
swipe.emit('touchstart');swipe.slide(765);swipe.emit('scrollend');swipe.idle();
assert.equal(swipe.window.scrollY,765,'A finger is still on the screen');
swipe.emit('touchend',{touches:[]});swipe.idle();
assert.equal(swipe.window.scrollY,788,'Fallback when the browser omits scrollend');
swipe.header.height+=24;swipe.resize();
assert.equal(swipe.window.scrollY,764,'Keep the same row after the header grows');
swipe.slide(764);swipe.emit('scrollend');swipe.idle();
assert.equal(swipe.scrolls.length,3,'A settled correction cannot cause a loop');
for (const y of [460,810]) {
  swipe.slide(y);swipe.emit('scrollend');
  assert.equal(swipe.window.scrollY,y,'Allow access to headings and the footer');
}
swipe.document.modal=true;swipe.slide(704);swipe.idle();
assert.equal(swipe.window.scrollY,704,'Leave the page alone under the vehicle picker');
swipe.document.modal=false;
const select=fixture({pageHeight:1200});
const button={isConnected:true, getAttribute:()=> 'true',closest:()=>select.children[2]};
select.emit('click',{target:{closest:()=>button}});select.flush();
assert.equal(select.window.scrollY,788,'The chosen duty is aligned at the blue rule');
assert.equal(select.spaceHeight,388,'The final duty can align even on a short page');
button.getAttribute=()=> 'false';
select.slide(628);select.emit('click',{target:{closest:()=>button}});select.flush();
assert.equal(select.window.scrollY,628,'Clearing a duty must not jump back to it');
console.log('Rev156 opening, sticky offset, row selection, scroll, touch, resize and last row passed');

assert.equal(html.match(/id="schedule-focus"/g)?.length,1);
const large=fixture();
large.slide(680);
large.focus.click();
assert.equal(large.focus.textContent,'원래 화면');
assert.equal(large.focus['aria-pressed'],'true');
assert.equal(large.window.scrollY,840,'Include the preceding duty in the extra space');
large.children[1].isConnected=false;
large.children[1]={...large.children[1],isConnected:true};
large.focus.click();
large.flush();
assert.equal(large.focus.textContent,'시간표 크게');
assert.equal(large.window.scrollY,680,'Restore the previously visible duty');

const sticky=fixture({headingHeight:38,inset:5});
sticky.slide(675);
sticky.focus.click();sticky.flush();
assert.equal(sticky.headings.style.top,'65px');
assert.equal(sticky.window.scrollY,797,'First visible row clears both the toolbar and the sticky headings');
sticky.focus.click();sticky.flush();
assert.equal(sticky.window.scrollY,675,'Restoring the full view removes the heading offset');

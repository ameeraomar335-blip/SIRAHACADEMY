// Journey with Purpose page: registration form and back buttons (moved out of the HTML so the site can use a strict Content-Security-Policy).
/* ===================== CONFIG ===================== */
const CONFIG = {
  // Web App URL of the Apps Script backend
  SCRIPT_URL: 'https://script.google.com/macros/s/AKfycbxZkc6JxAgGz5lqQSUbLFjX-2A0zQ_voISL-GV08HtD1441Ma47K5FClEPIrFGXfca_Jw/exec',
  TOTAL_SEATS: 10,
  PRICE: 14499,
  DEPOSIT: 5000,
  WHATSAPP: '601149557037',
  QR_IMAGE_URL: '/assets/images/journey/payment-qr.png',
  BANK_LINES: [
    'Bank: <b>Maybank</b>',
    'Account name: <b>SERENE GLOBAL SOLUTIONS</b>',
    'Account no.: <b>5127 8125 4559</b> <button type="button" class="copy" data-copy="512781254559">Copy</button>'
  ],
  BALANCE_DUE: '10 January 2027',
  REG_CLOSE: '2027-01-09T23:59:59+08:00',
  TERMS: [
    '<b>Payment:</b> Total package MYR14,499 per person. Deposit of MYR5,000 upon registration confirmation. Remaining balance of MYR9,499 to be settled by <b>10 January 2027</b>. Full payment must be completed by 10 January 2027 to allow sufficient time for flight ticket issuance, hotel arrangements, visa processing and other travel logistics.',
    '<b>Cancellation by the participant:</b> 30 days or more before departure, the MYR5,000 deposit will be retained. 15–29 days before departure, 75% of the total package price will be charged. 14 days or less before departure, 100% of the total package price will be charged.',
    'All cancellations must be submitted in writing. Any refund, where applicable, will be subject to actual non-recoverable costs, supplier terms and applicable regulations.',
    'Changes of participant names are subject to airline and hotel approval and applicable charges.',
    'Visa rejection and unforeseen circumstances will be reviewed on a case-by-case basis.',
    'In the event of cancellation by the organiser, participants will be informed of the applicable refund arrangements.',
    'Any additional costs arising from circumstances beyond the organiser\'s control will be communicated to participants.',
    'Your passport must be valid for at least 6 months from the return date (10 February 2027). Ramadan dates are subject to Saudi Arabia\'s moon-sighting announcement.'
  ],
  DEPART: '2027-02-01T00:00:00+08:00',
  PASSPORT_MIN: '2027-08-10'
};

/* ===================== HELPERS ===================== */
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const fmt=n=>Number(n).toLocaleString('en-MY');
const store={get(k){try{return localStorage.getItem(k)}catch(e){return null}},set(k,v){try{localStorage.setItem(k,v)}catch(e){}},del(k){try{localStorage.removeItem(k)}catch(e){}}};
const IN_GAS = typeof google!=='undefined' && google.script && google.script.run;
const HAS_BACKEND = IN_GAS || !!CONFIG.SCRIPT_URL;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
let userName = '';

function gas(fn,...args){return new Promise((res,rej)=>google.script.run.withSuccessHandler(res).withFailureHandler(rej)[fn](...args))}
async function api(action,payload){
  if(IN_GAS) return action==='info'?gas('getPublicInfo'):gas('submitRegistration',payload);
  if(CONFIG.SCRIPT_URL){
    if(action==='info'){const r=await fetch(CONFIG.SCRIPT_URL+'?action=info');return r.json()}
    const r=await fetch(CONFIG.SCRIPT_URL,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify(payload)});return r.json();
  }
  if(action==='info') return {seatsTaken:0,qr:''};
  throw new Error('registration is not connected right now');
}

/* ===================== NAME / PERSONALISE ===================== */
function applyName(){
  $$('[data-name]').forEach(el=>{el.textContent=userName?((el.dataset.pre||'')+userName):(el.dataset.fallback||'')});
  const g=$('#greet');
  if(userName){ g.textContent='A personal invitation for '+userName; }
  else g.innerHTML='&nbsp;';
  $('#regTitle').textContent = userName? userName+', let\'s reserve your seat' : 'Let\'s reserve your seat';
  const pf=$('#prefName'); if(pf && !pf.value && userName) pf.value=userName;
}
function cap(s){return s.trim().replace(/\s+/g,' ').replace(/(^|\s)\S/g,m=>m.toUpperCase())}

function openGate(instant){
  const gate=$('#gate'); store.set('ss27-gate-seen','1');
  if(instant){gate.classList.add('open','gone');document.body.classList.remove('locked');document.body.classList.add('ready');return;}
  gate.classList.add('open');
  document.body.classList.remove('locked');
  setTimeout(()=>{document.body.classList.add('ready')},350);
  setTimeout(()=>gate.classList.add('gone'),1400);
}
(function gateInit(){
  const saved=store.get('ss27-name');
  if(saved){ $('#gateName').value=saved; $('#gateText').textContent='Welcome back, '+saved+'. Your exclusive invitation is still waiting.'; }
  $('#gateForm').addEventListener('submit',e=>{e.preventDefault();const v=$('#gateName').value;userName=v.trim()?cap(v):'';if(userName)store.set('ss27-name',userName);applyName();openGate();});
  $('#gateSkip').addEventListener('click',()=>{userName='';applyName();openGate();});
  // The invitation is shown once. Returning visitors and links to a section (e.g. #register) go straight in.
  if(store.get('ss27-gate-seen')||location.hash.length>1){userName=saved?cap(saved):'';applyName();openGate(true);return;}
  setTimeout(()=>$('#gateName').focus({preventScroll:true}),400);
})();

/* ===================== COUNTDOWN ===================== */
(function(){
  const end=new Date(CONFIG.DEPART).getTime(), els=$$('#cd b');
  function tick(){let d=Math.max(0,end-Date.now());const v=[Math.floor(d/864e5),Math.floor(d/36e5)%24,Math.floor(d/6e4)%60,Math.floor(d/1e3)%60];els.forEach((e,i)=>e.textContent=String(v[i]).padStart(2,'0'))}
  tick();setInterval(tick,1000);
})();

/* ===================== SEATS + QR ===================== */
function renderSeats(taken){
  const sv=$('#seatviz'); if(sv&&!sv.children.length){for(let i=0;i<CONFIG.TOTAL_SEATS;i++){const s=document.createElement('span');s.style.animationDelay=(i*.15)+'s';sv.appendChild(s)}}
  const t=Math.min(taken||0,CONFIG.TOTAL_SEATS), left=CONFIG.TOTAL_SEATS-t, box=$('#seats');
  box.innerHTML='';for(let i=0;i<CONFIG.TOTAL_SEATS;i++){const s=document.createElement('span');box.appendChild(s);if(i<t)setTimeout(()=>s.classList.add('taken'),300+i*90)}
  if(t>0){$('#seatTxt').textContent=left>0?(left+(left===1?' seat left':' seats left')):'Fully booked';$('#seatSub').textContent=left>0?('out of '+CONFIG.TOTAL_SEATS+' seats'):'Contact us to join the waiting list';$('#barSeats').textContent=left>0?(left+(left===1?' seat left':' seats left')):'Fully booked';}
}
function renderQR(src){
  const b=$('#qrBox'), u=src||CONFIG.QR_IMAGE_URL;
  if(u) b.innerHTML='<img alt="Payment QR code" src="'+u+'">';
}
$('#bankInfo').innerHTML=CONFIG.BANK_LINES.join('<br>');
document.addEventListener('click',e=>{const c=e.target.closest('.copy');if(!c)return;navigator.clipboard&&navigator.clipboard.writeText(c.dataset.copy);c.textContent='Copied ✓';setTimeout(()=>c.textContent='Copy',1600)});
api('info').then(r=>{renderSeats(r&&r.seatsTaken);renderQR(r&&r.qr)}).catch(()=>{renderSeats(0);renderQR()});
if(!HAS_BACKEND){$('#demo').classList.add('on');setTimeout(()=>$('#demo').classList.remove('on'),7000)}

/* prices */
const BAL=CONFIG.PRICE-CONFIG.DEPOSIT;
$('#pPrice').textContent=fmt(CONFIG.PRICE);$('#pDep').textContent=fmt(CONFIG.DEPOSIT);$('#pBal').textContent=fmt(BAL);
$$('.v-dep').forEach(e=>e.textContent=fmt(CONFIG.DEPOSIT));$$('.v-bal').forEach(e=>e.textContent=fmt(BAL));$$('.v-full').forEach(e=>e.textContent=fmt(CONFIG.PRICE));
$('#terms').innerHTML='<b style="color:var(--maroon)">Terms in brief</b><ul>'+CONFIG.TERMS.map(t=>'<li>'+t+'</li>').join('')+'</ul>';

/* ===================== REVEAL / SCROLL ===================== */
const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target)}}),{threshold:.14});
$$('.reveal').forEach((el,i)=>{el.style.transitionDelay=((i%3)*.08)+'s';io.observe(el)});
const pano=$('.pano img');
const onScrollFns=[]; let scrollTick=false;
addEventListener('scroll',()=>{if(scrollTick)return;scrollTick=true;requestAnimationFrame(()=>{scrollTick=false;onScrollFns.forEach(f=>f())})},{passive:true});
const panoBox=$('.pano');
onScrollFns.push(()=>{const y=scrollY;if(!reduce&&y<innerHeight)panoBox.style.transform='translate3d(0,'+(y*.18)+'px,0)'});

/* ===================== SMOOTH ANCHOR SCROLL ===================== */
let jumping=false;
(function(){
  let raf=0, cancel=false;
  const stop=()=>{cancel=true};
  ['wheel','touchstart','keydown'].forEach(ev=>addEventListener(ev,stop,{passive:true}));
  function revealAll(){$$('.reveal:not(.in)').forEach(r=>{r.style.transition='none';r.classList.add('in')});requestAnimationFrame(()=>requestAnimationFrame(()=>$$('.reveal').forEach(r=>r.style.transition='')))}
  function go(el){
    revealAll();
    const cs=getComputedStyle(el), off=Math.max(parseFloat(cs.scrollMarginTop)||0,84);
    const start=scrollY, end=Math.max(0,Math.min(el.getBoundingClientRect().top+scrollY-off,document.documentElement.scrollHeight-innerHeight)), dist=end-start;
    if(Math.abs(dist)<2)return;
    if(reduce){scrollTo(0,end);return}
    const dur=Math.min(1100,450+Math.abs(dist)*.18); let t0=null; cancel=false; jumping=true; cancelAnimationFrame(raf);
    const ease=p=>p<.5?4*p*p*p:1-Math.pow(-2*p+2,3)/2;
    function step(ts){if(cancel){jumping=false;return}if(t0===null)t0=ts;const p=Math.min(1,(ts-t0)/dur);scrollTo(0,start+dist*ease(p));if(p<1)raf=requestAnimationFrame(step);else jumping=false}
    raf=requestAnimationFrame(step);
  }
  document.addEventListener('click',e=>{
    const a=e.target.closest('a[href^="#"]'); if(!a)return;
    const id=a.getAttribute('href'); if(id.length<2)return;
    const el=document.getElementById(id.slice(1)); if(!el)return;
    e.preventDefault(); go(el);
  });
})();

/* ===================== MOBILE BOOK BAR ===================== */
(function(){
  const bar=$('#bookBar'), hero=$('#hero'), hide=['#package','#register','footer'].map(q=>$(q)).filter(Boolean);
  onScrollFns.push(()=>{
    const past=hero.getBoundingClientRect().bottom<0;
    const over=hide.some(el=>{const r=el.getBoundingClientRect();return r.top<innerHeight&&r.bottom>0});
    bar.classList.toggle('on',past&&!over);
  });
})();

/* ===================== TOP NAV + GLANCE ===================== */
(function(){
  const nav=$('#topnav'), hero=$('#hero');
  const links=$$('#topnav .links a'), secs=links.map(a=>$(a.getAttribute('href')));
  onScrollFns.push(()=>{
    nav.classList.toggle('on', hero.getBoundingClientRect().bottom<80);
    let cur=null; secs.forEach((s,i)=>{const r=s.getBoundingClientRect(); if(r.top<innerHeight*.4&&r.bottom>innerHeight*.4)cur=i});
    links.forEach((a,i)=>a.classList.toggle('cur',i===cur));
  });
  $$('.g-day').forEach(a=>a.addEventListener('click',()=>{const d=$(a.getAttribute('href'));if(!d)return;setTimeout(()=>{d.classList.remove('flash');void d.offsetWidth;d.classList.add('flash')},900)}));
})();
/* ===================== JOURNEY MAP ===================== */
(function(){
  const l1=$('#leg1'),l2=$('#leg2'),plane=$('#plane'),L1=l1.getTotalLength(),L2=l2.getTotalLength();
  l1.style.strokeDasharray=L1;l2.style.strokeDasharray=L2;
  const cities=['Cairo','Madinah','Makkah'], dots={0:$('#cairo .city-dot'),1:$('#madinah .city-dot'),2:$('#makkah .city-dot')};
  let cur=0,target=0,raf;
  function draw(p){ // p 0..2
    const a=Math.min(Math.max(p,0),1), b=Math.min(Math.max(p-1,0),1);
    l1.style.strokeDashoffset=L1*(1-a); l2.style.strokeDashoffset=L2*(1-b);
    let pt,pt2;
    if(p<=1){pt=l1.getPointAtLength(L1*a);pt2=l1.getPointAtLength(Math.min(L1,L1*a+2))}
    else{pt=l2.getPointAtLength(L2*b);pt2=l2.getPointAtLength(Math.min(L2,L2*b+2))}
    const ang=Math.atan2(pt2.y-pt.y,pt2.x-pt.x)*180/Math.PI;
    plane.setAttribute('transform',`translate(${pt.x},${pt.y})`);
    plane.querySelector('path').setAttribute('transform',`rotate(${(a>=1&&p<=1)||b>=1?0:ang})`);
  }
  function animate(){cur+=(target-cur)*.08;if(Math.abs(target-cur)<.002)cur=target;draw(cur);if(cur!==target)raf=requestAnimationFrame(animate)}
  draw(0);
  const days=$$('.day'), names=['Mon','Tue','Wed','Thu','Fri','Sat','Sun','Mon','Tue','Wed'];
  const dio=new IntersectionObserver(es=>{es.forEach(e=>{if(!e.isIntersecting)return;
    days.forEach(d=>d.classList.remove('active'));e.target.classList.add('active');
    const n=+e.target.dataset.day, leg=+e.target.dataset.leg;
    target=leg; cancelAnimationFrame(raf); if(reduce){cur=target;draw(cur)}else animate();
    $('#mapDay').textContent='Day '+n+' · '+names[n-1]+', '+n+' Feb';
    $('#mapCity').textContent=cities[leg];
    Object.entries(dots).forEach(([k,d])=>{const on=+k<=leg;d.setAttribute('fill',on?'#7B1832':'#D9B76E');d.setAttribute('r',+k===leg?9:6)});
  })},{rootMargin:'-45% 0px -45% 0px'});
  days.forEach(d=>dio.observe(d));
})();

/* ===================== GOLD DUST + PETALS ===================== */
(function(){
  if(reduce) return;
  const c=$('#dust'),x=c.getContext('2d');let W,H,ps=[];
  let lastW=0;
  function rs(){if(innerWidth===lastW&&ps.length)return;lastW=innerWidth;W=c.width=innerWidth;H=c.height=Math.max(innerHeight,screen.height||0);ps=Array.from({length:Math.round(W/(W<700?60:38))},()=>({x:Math.random()*W,y:Math.random()*H,r:Math.random()*1.6+.4,s:Math.random()*.3+.08,o:Math.random()*.5+.2,t:Math.random()*6}))}
  rs();addEventListener('resize',rs);
  (function loop(){if(jumping||document.hidden){requestAnimationFrame(loop);return}x.clearRect(0,0,W,H);for(const p of ps){p.y-=p.s;p.t+=.02;if(p.y<-5){p.y=H+5;p.x=Math.random()*W}x.globalAlpha=p.o*(.6+.4*Math.sin(p.t));x.fillStyle='#C9A050';x.beginPath();x.arc(p.x+Math.sin(p.t)*6,p.y,p.r,0,7);x.fill()}requestAnimationFrame(loop)})();
  for(let i=0;i<9;i++){const p=document.createElement('div');p.className='petal';p.style.left=(Math.random()*100)+'vw';p.style.setProperty('--dx',(Math.random()*160-80)+'px');p.style.animationDuration=(14+Math.random()*12)+'s';p.style.animationDelay=(-Math.random()*20)+'s';p.style.transform='scale('+(.6+Math.random()*.7)+')';document.body.appendChild(p)}
})();

/* ===================== FORM ===================== */
const form=$('#reg'), panes=$$('.pane'), dots=$$('.step-dot');
let step=0; const files={};

function showStep(n,dir=1){
  panes.forEach((p,i)=>{p.classList.toggle('on',i===n);p.classList.toggle('back',dir<0)});
  dots.forEach((d,i)=>{d.classList.toggle('done',i<n);d.classList.toggle('cur',i===n)});
  const s=$('#steps');$('#bar').style.width=((s.clientWidth-36)*n/4)+'px';
  $('#prevBtn').style.visibility=n?'visible':'hidden';
  $('#nextBtn').innerHTML=n===4?(innerWidth<480?'Submit ✦':'Submit registration ✦'):'Next →';
  if(n===4) buildReview();
  step=n;
}
let lastStepW=innerWidth;addEventListener('resize',()=>{if(innerWidth!==lastStepW){lastStepW=innerWidth;showStep(step)}});

function fieldOf(el){return el.closest('.f')}
function validatePane(n){
  let ok=true, first=null;
  const p=panes[n];
  $$('input[required],select[required],textarea[required]',p).forEach(el=>{
    const f=fieldOf(el); let good;
    if(el.type==='radio') good=!!$(`input[name="${el.name}"]:checked`,p);
    else if(el.type==='checkbox') good=el.checked;
    else if(el.type==='email') good=/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(el.value.trim());
    else if(el.type==='tel') good=(el.value.replace(/\D/g,'').length>=9);
    else good=!!el.value.trim();
    if(f && el.type!=='checkbox') f.classList.toggle('bad',!good);
    if(!good){ok=false;first=first||el}
  });
  $$('[data-file][data-required]',p).forEach(f=>{const good=!!files[f.dataset.file];f.classList.toggle('bad',!good);if(!good){ok=false;first=first||f}});
  if(n===4){const cm=$('#checkMsg');cm.classList.toggle('bad',!ok)}
  if(first){(first.scrollIntoView?first:fieldOf(first)).scrollIntoView({behavior:'smooth',block:'center'})}
  return ok;
}
form.addEventListener('input',e=>{const f=fieldOf(e.target);if(f&&f.classList.contains('bad'))f.classList.remove('bad');dirty=true});
form.addEventListener('change',e=>{const f=fieldOf(e.target);if(f)f.classList.remove('bad');if(e.target.name==='payType')updatePay();dirty=true});

$('#nextBtn').addEventListener('click',()=>{
  if(!validatePane(step))return;
  if(step<4){showStep(step+1);$('#shell').scrollIntoView({behavior:'smooth',block:'start'})}
  else submit();
});
$('#prevBtn').addEventListener('click',()=>{showStep(step-1,-1);$('#shell').scrollIntoView({behavior:'smooth',block:'start'})});

/* passport expiry check */
$('#pExp').addEventListener('change',e=>{
  const m=$('#pExpMsg');
  if(e.target.value && e.target.value<CONFIG.PASSPORT_MIN){m.className='msg warn';m.textContent='This passport expires before 10 August 2027, so it will need renewing. You can still register, and our team will help you.'}
  else{m.className='msg';m.textContent='Please enter your passport\'s expiry date.'}
});

/* payment */
function updatePay(){
  const t=$('input[name="payType"]:checked'); if(!t)return;
  const amt=t.value==='Deposit'?CONFIG.DEPOSIT:CONFIG.PRICE;
  $('#payAmt').textContent=fmt(amt);
  const ap=$('#amountPaid'); if(!ap.dataset.touched) ap.value=amt;
}
$('#amountPaid').addEventListener('input',e=>e.target.dataset.touched=1);

/* files */
async function processFile(file){
  const MAX=10*1024*1024;
  if(file.size>25*1024*1024) throw new Error('File too large (max 10MB).');
  if(file.type.startsWith('image/')&&!/gif|svg/.test(file.type)){
    const bmp=await new Promise((res,rej)=>{const i=new Image();i.onload=()=>res(i);i.onerror=()=>rej(new Error('This image could not be read.'));i.src=URL.createObjectURL(file)});
    const s=Math.min(1,2000/Math.max(bmp.naturalWidth,bmp.naturalHeight));
    const c=document.createElement('canvas');c.width=Math.round(bmp.naturalWidth*s);c.height=Math.round(bmp.naturalHeight*s);
    const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(bmp,0,0,c.width,c.height);
    const url=c.toDataURL('image/jpeg',.86);
    return {name:file.name.replace(/\.[^.]+$/,'')+'.jpg',type:'image/jpeg',data:url.split(',')[1],preview:url};
  }
  if(file.size>MAX) throw new Error('File too large (max 10MB).');
  if(file.type!=='application/pdf') throw new Error('Please use an image (JPG/PNG) or a PDF.');
  const data=await new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result.split(',')[1]);r.onerror=rej;r.readAsDataURL(file)});
  return {name:file.name,type:file.type,data,preview:null};
}
$$('[data-file]').forEach(f=>{
  const key=f.dataset.file, drop=$('.drop',f), inp=$('input',drop), th=$('.th',drop), b=$('b',drop), sm=$('small',drop), orig=[th.innerHTML,b.textContent,sm.textContent];
  ['dragenter','dragover'].forEach(ev=>drop.addEventListener(ev,e=>{e.preventDefault();drop.classList.add('over')}));
  ['dragleave','drop'].forEach(ev=>drop.addEventListener(ev,()=>drop.classList.remove('over')));
  drop.addEventListener('drop',e=>{e.preventDefault();if(e.dataTransfer.files[0])handle(e.dataTransfer.files[0])});
  inp.addEventListener('change',()=>{if(inp.files[0])handle(inp.files[0])});
  async function handle(file){
    b.textContent='Processing…';
    try{
      const r=await processFile(file); files[key]=r;
      th.innerHTML=r.preview?'<img src="'+r.preview+'" alt="">':'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5"/></svg>';
      b.textContent='✓ '+file.name; sm.textContent='Click to change file'; drop.classList.add('has'); f.classList.remove('bad');
    }catch(err){delete files[key];th.innerHTML=orig[0];b.textContent=orig[1];sm.textContent=err.message;sm.style.color='var(--err)';drop.classList.remove('has');setTimeout(()=>{sm.textContent=orig[2];sm.style.color=''},5000)}
    inp.value='';
  }
});

/* no drafts: travel details (IC, passport, health) are never stored in the browser */
store.del('ss27-draft'); // remove drafts saved by earlier versions of this page
let dirty=false, submitted=false;
const SUBMISSION_ID=(window.crypto&&crypto.randomUUID)?crypto.randomUUID():'s-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,12);
window.addEventListener('beforeunload',e=>{if(dirty&&!submitted){e.preventDefault();e.returnValue=''}});

/* review */
function val(n){const el=$(`[name="${n}"]:checked`,form)||$(`[name="${n}"]`,form);return el?(el.type==='radio'&&!el.checked?'':el.value.trim()):''}
function esc(s){return String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))}
function dmy(s){if(!s)return '';const[a,b,c]=s.split('-');return c+'/'+b+'/'+a}
function buildReview(){
  const sec=(t,i)=>`<div class="sec">${t}<button type="button" data-go="${i}">Edit</button></div>`;
  const row=(k,v)=>v?`<div class="row"><span>${k}</span><span>${esc(v)}</span></div>`:'';
  const fl=k=>files[k]?'✓ '+files[k].name:'(not uploaded)';
  $('#review').innerHTML=
    sec('About you',0)+row('Full name',val('fullName'))+row('Preferred name',val('preferredName'))+row('Gender',val('gender'))+row('IC number',val('icNo'))+row('Date of birth',dmy(val('dob')))+row('Phone',val('phone'))+row('Email',val('email'))+row('Occupation',[val('occupation'),val('company')].filter(Boolean).join(', '))+row('Group size',val('groupSize')==='1'?'Just me':val('groupSize'))+row('Others in group',val('groupNames'))+
    sec('Documents',1)+row('Passport no.',val('passportNo').toUpperCase())+row('Expiry date',dmy(val('passportExpiry')))+row('Passport copy',fl('passport'))+row('Passport photo',fl('photo'))+row('Meningitis cert.',files.vaccine?fl('vaccine'):'Will send later')+
    sec('Comfort',2)+row('Umrah',val('umrahBefore'))+row('Roommate',val('roommate'))+row('Emergency contact',[val('emName'),val('emRelation'),val('emPhone')].filter(Boolean).join(' · '))+
    sec('Payment',3)+row('Type',val('payType'))+row('Balance',val('payType')==='Deposit'?'RM'+fmt(BAL)+' by '+CONFIG.BALANCE_DUE:'None')+row('Amount paid','RM '+fmt(val('amountPaid')||0))+row('Payment date',dmy(val('payDate')))+row('Receipt',fl('receipt'));
  $$('[data-go]').forEach(b=>b.onclick=()=>showStep(+b.dataset.go,-1));
}

/* submit */
async function submit(){
  const btn=$('#nextBtn'), sending=$('#sending'), msgs=['Saving your details…','Uploading your documents…','Reserving your seat…','Almost done…'];
  btn.disabled=true; sending.classList.add('on'); $('#errBox').classList.remove('on');
  let mi=0; const mt=setInterval(()=>{mi=Math.min(mi+1,msgs.length-1);$('#sendTxt').textContent=msgs[mi]},2200);
  const fields={};new FormData(form).forEach((v,k)=>{fields[k]=typeof v==='string'?v.trim():v});
  fields.agreeTerms=fields.agreeTerms?'Yes':'No';fields.agreePdpa=fields.agreePdpa?'Yes':'No';fields.agreePhoto=fields.agreePhoto?'Yes':'No';
  fields.passportNo=(fields.passportNo||'').toUpperCase();
  const payload={fields,files:Object.fromEntries(Object.entries(files).map(([k,f])=>[k,{name:f.name,type:f.type,data:f.data}])),meta:{submissionId:SUBMISSION_ID,page:location.pathname}};
  try{
    const r=await api('submit',payload);
    if(!r||!r.ok) throw new Error((r&&r.error)||'No response from the server.');
    clearInterval(mt);
    submitted=true;
    $('#refNo').textContent='Reference: '+r.ref;
    const nm=fields.preferredName||fields.fullName;
    if(!userName&&nm){userName=nm;applyName()}
    const wa=`Assalamualaikum Ameera, I'm ${fields.fullName} and I've just registered for the Journey with Purpose rehlah (Reference: ${r.ref}). Could you please verify my ${fields.payType.toLowerCase()} of RM${fmt(fields.amountPaid||0)}? Thank you!`;
    $('#waBtn').href='https://wa.me/'+CONFIG.WHATSAPP+'?text='+encodeURIComponent(wa);
    $('#formArea').style.display='none'; $('#done').classList.add('on');
    $('#shell').scrollIntoView({behavior:'smooth',block:'start'});
    api('info').then(i=>renderSeats(i&&i.seatsTaken)).catch(()=>{});
  }catch(err){
    clearInterval(mt); sending.classList.remove('on'); btn.disabled=false;
    const eb=$('#errBox');eb.innerHTML='Sorry, your registration hasn\'t gone through yet ('+esc(err.message||err)+'). Your details are still here. Please try again, or <a href="https://wa.me/'+CONFIG.WHATSAPP+'" target="_blank" rel="noopener">WhatsApp Ameera</a>.';eb.classList.add('on');eb.scrollIntoView({behavior:'smooth',block:'center'});
  }
}
showStep(0);
if(Date.now()>new Date(CONFIG.REG_CLOSE).getTime()){
  $('#formArea').innerHTML='<div class="closed"><div class="eyebrow">Registration</div><h3>Registration has closed</h3><p class="lead">Thank you for your interest. If a seat opens up, or you\'d like to join the waiting list, message Ameera on WhatsApp at <b>+60 11-4955 7037</b>.</p><a class="btn" href="https://wa.me/'+CONFIG.WHATSAPP+'" target="_blank" rel="noopener" style="margin-top:18px">WhatsApp Ameera</a></div>';
}
/* Back buttons: return to the previous page on this site; otherwise open the Journeys page. */
document.addEventListener('click',function(e){var a=e.target.closest('a[data-back]');if(!a||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;var r=null;try{r=document.referrer?new URL(document.referrer):null}catch(x){r=null}if(r&&r.origin===location.origin&&r.pathname!==location.pathname&&history.length>1){e.preventDefault();history.back()}});

// Polyfill deep clone for older browsers
const deepClone = (o) => {
  if (typeof structuredClone === 'function') return structuredClone(o);
  return JSON.parse(JSON.stringify(o));
};

// Shorthands and toasts
const $ = (q)=>document.querySelector(q);
const $$ = (q)=>Array.from(document.querySelectorAll(q));
function toast(title, msg, type='info', ttl=3200){
  const wrap = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = 'toast';
  const color = type==='success'?'#34d399': type==='warn'?'#fbbf24': type==='danger'?'#f87171':'#60a5fa';
  el.innerHTML = `<div style="margin-top:2px;width:8px;height:8px;border-radius:999px;background:${color}"></div>
    <div><div class="t-title">${title}</div><div class="muted">${msg}</div></div>`;
  wrap.appendChild(el);
  setTimeout(()=>{ el.style.opacity='0'; el.style.transform='translateY(-4px)'; }, ttl-400);
  setTimeout(()=> el.remove(), ttl);
}
const fmtAddr = (a)=> a ? a.slice(0,6)+'…'+a.slice(-4) : '—';

// Demo DB
const DB_KEY = 'attendx-demo-v1';
const dbDefault = {
  role: 'Guest',
  students: [
    {id:'STUD100', name:'Rahul Verma', lastScan:'—', present:true},
    {id:'STUD101', name:'Anita Das', lastScan:'—', present:true},
    {id:'STUD102', name:'Meera N', lastScan:'—', present:false},
    {id:'STUD103', name:'Sahil K', lastScan:'—', present:true},
    {id:'STUD104', name:'Riya M', lastScan:'—', present:false},
  ],
  events:[]
};
let DB = loadDB();
function loadDB(){ try { return JSON.parse(localStorage.getItem(DB_KEY)) || deepClone(dbDefault) } catch { return deepClone(dbDefault) } }
function saveDB(){ localStorage.setItem(DB_KEY, JSON.stringify(DB)) }

// Router-like section switching
function showSection(id){
  $$('main > section').forEach(s=>s.classList.add('hidden'));
  const sec = document.getElementById(id);
  if (sec) sec.classList.remove('hidden');
  $$('.nav a').forEach(a=>a.classList.toggle('active', a.dataset.target===id));
  if(id==='dashboard') redrawCharts();
  if(id==='reports') renderAbsent();
}
function bindNav(){
  $$('.nav a').forEach(a=>{
    a.addEventListener('click', (e)=>{ e.preventDefault(); showSection(a.dataset.target) });
  });
  $$('.hero [data-goto], [data-goto]').forEach(b=>b.addEventListener('click', ()=> showSection(b.dataset.goto)));
}

// Auth
let currentRole = DB.role || 'Guest';
let selectedRole = 'Teacher';
function updateRolePill(){ $('#activeRolePill').textContent = 'Role: ' + currentRole; }

function bindAuth(){
  const rt = $('#roleTabs');
  if(rt){
    rt.addEventListener('click', (e)=>{
      const t = e.target.closest('.tab'); if(!t) return;
      $$('.tab').forEach(x=>x.classList.remove('active'));
      t.classList.add('active'); selectedRole = t.dataset.role;
    });
  }
  $('#doLogin')?.addEventListener('click', ()=>{
    const u = $('#loginUser').value.trim();
    if(!u){ toast('Login failed','Provide ID or email','danger'); return; }
    currentRole = selectedRole; DB.role = currentRole; saveDB(); updateRolePill();
    toast('Login success', currentRole+' session started','success');
    showSection('dashboard');
  });
  $('#demoLogin')?.addEventListener('click', ()=>{
    currentRole = 'Teacher'; DB.role=currentRole; saveDB(); updateRolePill();
    $('#loginUser').value='TEACH1'; $('#loginPass').value='••••••••';
    toast('Demo session','Logged in as Teacher','success');
    showSection('dashboard');
  });
  $('#bioBtn')?.addEventListener('click', async ()=>{
    const s = $('#bioStatus'); if(s) s.textContent = 'Waiting for fingerprint...';
    await new Promise(r=>setTimeout(r, 1200));
    if(s) s.textContent = 'Verified (demo)';
    toast('Biometric', 'Fingerprint verified (demo)', 'success');
  });
}

// Students table
function renderStudents(){
  const tb = $('#studentsBody'); if(!tb) return;
  tb.innerHTML='';
  DB.students.forEach(st=>{
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${st.name}</td>
      <td>${st.id}</td>
      <td>${st.present?'<span class="badge success">Present</span>':'<span class="badge danger">Absent</span>'}</td>
      <td><button class="btn small" data-t="${st.id}">${st.present?'Mark Absent':'Mark Present'}</button></td>
      <td>${st.lastScan||'—'}</td>`;
    tb.appendChild(tr);
  });
  tb.querySelectorAll('button[data-t]').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      const id = btn.dataset.t;
      const st = DB.students.find(s=>s.id===id);
      st.present = !st.present;
      st.lastScan = new Date().toLocaleString();
      DB.events.unshift({t:Date.now(), kind:'toggle', id});
      saveDB(); renderStudents(); updateKPIs(); redrawCharts();
    })
  });
}
function updateKPIs(){
  const present = DB.students.filter(s=>s.present).length;
  const rate = Math.round(present/DB.students.length*100);
  $('#kpiToday').textContent = rate+'%';
  $('#kpiAbsent').textContent = (DB.students.length - present);
  $('#kpiLate').textContent = Math.max(0, Math.floor((DB.students.length - present)/2));
}

// QR Generator
let qrGenInstance = null;
function bindQRGen(){
  $('#genQRForStudent')?.addEventListener('click', ()=>{ $('#qrGenWrap').classList.remove('hidden'); showSection('mark'); });
  $('#qrMakeBtn')?.addEventListener('click', ()=>{
    const id = $('#qrInput').value.trim();
    if(!id) return toast('QR','Enter student ID','warn');
    if(!qrGenInstance){
      qrGenInstance = new QRCode('qrcode', {width:160,height:160,colorDark:'#06b6d4',colorLight:'#0b1220', correctLevel: QRCode.CorrectLevel.M});
    }
    qrGenInstance.clear(); qrGenInstance.makeCode(JSON.stringify({studentId:id}));
    toast('QR','Generated for '+id,'success');
  });
}

// html5-qrcode scanner
let qrScanner = null;
function onScanSuccess(decodedText){
  $('#qrStatus').textContent = 'Scan: ' + decodedText;
  try{
    let obj = null; try{ obj = JSON.parse(decodedText) }catch{};
    const id = obj?.studentId || decodedText.trim();
    const st = DB.students.find(s=>s.id===id);
    if(st){
      st.present = true; st.lastScan = new Date().toLocaleString();
      DB.events.unshift({t:Date.now(), kind:'qr', id});
      saveDB(); renderStudents(); updateKPIs(); redrawCharts();
      toast('QR Scan','Marked present: '+id,'success');
    }else{
      toast('QR Scan','Unknown ID: '+id,'warn');
    }
  }catch(e){ toast('QR Error', e.message, 'danger');}
}
async function startQR(){
  if(qrScanner){ return; }
  const cfg = { fps: 10, qrbox: { width: 250, height: 250 }, rememberLastUsedCamera: true };
  if (typeof Html5QrcodeScanner !== 'function') {
    toast('Scanner','html5-qrcode not loaded','danger'); return;
  }
  qrScanner = new Html5QrcodeScanner('qr-reader', cfg, false);
  qrScanner.render(onScanSuccess);
  $('#qrStatus').textContent = 'Scanner running...';
}
async function stopQR(){
  if(qrScanner){
    try { await qrScanner.clear(); } catch(e) {}
    document.getElementById('qr-reader').innerHTML = '';
    qrScanner=null;
    $('#qrStatus').textContent='Scanner stopped';
  }
}
function bindQR(){
  $('#startQR')?.addEventListener('click', startQR);
  $('#stopQR')?.addEventListener('click', stopQR);
}

// Geofencing
function toRad(d){ return d*Math.PI/180; }
function haversine(lat1, lon1, lat2, lon2){
  const R=6371000, dLat=toRad(lat2-lat1), dLon=toRad(lon2-lon1);
  const a = Math.sin(dLat/2)**2 + Math.cos(toRad(lat1))*Math.cos(toRad(lat2))*sinSq(dLon/2);
  return 2*R*Math.asin(Math.sqrt(a));
  function sinSq(x){ const s=Math.sin(x); return s*s; }
}
function getPosition(){
  return new Promise((res,rej)=>{
    if(!navigator.geolocation) return rej(new Error('Geolocation not supported'));
    navigator.geolocation.getCurrentPosition((p)=>res(p.coords),(e)=>rej(e), {enableHighAccuracy:true,timeout:8000});
  });
}
async function geoCheck(){
  try{
    const coords = await getPosition();
    const lat = parseFloat($('#schoolLat').value), lng=parseFloat($('#schoolLng').value);
    const d = haversine(coords.latitude, coords.longitude, lat, lng);
    $('#geoBadge').textContent = 'Distance: '+Math.round(d)+' m';
    return d;
  }catch(e){ toast('Geo Error', e.message, 'danger'); return Infinity; }
}
function bindGeo(){
  $('#checkGeo')?.addEventListener('click', geoCheck);
  $('#geoCheckIn')?.addEventListener('click', async ()=>{
    const d = await geoCheck(); const r = parseFloat($('#radiusM').value||'150');
    if(d<=r){
      toast('Geo Check‑in','Within radius '+Math.round(d)+' m','success');
      DB.events.unshift({t:Date.now(), kind:'geo', d:Math.round(d)}); saveDB();
    }else{
      toast('Geo Check‑in','Outside radius ('+Math.round(d)+' m)','warn');
    }
  });
  $('#geoQuick')?.addEventListener('click', ()=> showSection('geo'));
}

// Charts
let barChart, lineChart, pieChart;
function redrawCharts(){
  if (typeof Chart === 'undefined') { toast('Charts','Chart.js not loaded','danger'); return; }
  const ctxB=$('#chartBar')?.getContext('2d'); const ctxL=$('#chartLine')?.getContext('2d'); const ctxP=$('#chartPie')?.getContext('2d');
  if(!ctxB || !ctxL) return;
  if(barChart) barChart.destroy(); if(lineChart) lineChart.destroy(); if(pieChart) pieChart.destroy();
  const classes = ['10-A','10-B','12-Sci','12-Com','9-A','11-A'];
  const values = classes.map(()=> 75+Math.round(Math.random()*20));
  barChart = new Chart(ctxB, {
    type:'bar',
    data:{ labels:classes, datasets:[{ label:'Attendance %', data:values, backgroundColor:'#06b6d4' }]},
    options:{ plugins:{legend:{display:false}}, scales:{ y:{ min:0, max:100, ticks:{ color:'#94a3b8' }}, x:{ ticks:{ color:'#94a3b8' }}}}
  });
  const days = Array.from({length:14}, (_,i)=>`D${i+1}`); const trend = days.map(()=> 80 + Math.round(Math.random()*15)-7);
  lineChart = new Chart(ctxL, {
    type:'line',
    data:{ labels:days, datasets:[{ label:'% Present', data:trend, borderColor:'#22c55e', tension:.35, fill:false }]},
    options:{ plugins:{legend:{display:false}}, scales:{ y:{ min:60, max:100, ticks:{ color:'#94a3b8' }}, x:{ ticks:{ color:'#94a3b8' }}}}
  });
  const present = DB.students.filter(s=>s.present).length; const absent = DB.students.length - present;
  if(ctxP){
    pieChart = new Chart(ctxP, {
      type:'pie',
      data:{ labels:['Present','Absent'], datasets:[{ data:[present, absent], backgroundColor:['#22c55e','#ef4444'] }]},
      options:{ plugins:{legend:{labels:{ color:'#94a3b8' }}}}
    });
  }
}
function renderAbsent(){
  const tb=$('#absentBody'); if(!tb) return; tb.innerHTML='';
  DB.students.filter(s=>!s.present).forEach(s=>{
    const tr=document.createElement('tr');
    tr.innerHTML=`<td>${s.name}</td><td>${s.id}</td><td>${Math.floor(Math.random()*5)+1}</td><td><span class="badge danger">Flag</span></td>`;
    tb.appendChild(tr);
  });
}

// Alerts
function logEvent(text){
  DB.events.unshift({t:Date.now(), kind:'notice', text}); saveDB();
  const wrap=$('#eventsLog'); if(!wrap) return;
  wrap.textContent='';
  DB.events.slice(0,10).forEach(ev=>{
    const div=document.createElement('div');
    const time=new Date(ev.t).toLocaleTimeString();
    div.textContent = `[${time}] ${ev.kind}: ${ev.text||ev.id||ev.d||''}`;
    wrap.appendChild(div);
  });
}
function bindAlerts(){
  $('#pushTest')?.addEventListener('click', ()=>{
    const p=$('#alertParents').checked, s=$('#alertStudents').checked;
    const msg = `Test alerts: parents=${p}, students=${s}`;
    logEvent(msg); toast('Alert test', msg, 'success');
  });
  $('#notifyBtn')?.addEventListener('click', ()=> toast('Notifications','All systems nominal','info'));
}

// Blockchain (Ethers v6)
let provider=null, signer=null, account=null, network=null;
async function connectWallet(){
  try{
    if(!window.ethereum){ toast('Wallet','MetaMask not detected','warn'); return; }
    provider = new ethers.BrowserProvider(window.ethereum);
    await provider.send('eth_requestAccounts',[]);
    signer = await provider.getSigner();
    account = await signer.getAddress();
    network = await provider.getNetwork();
    $('#acct') && ($('#acct').value = fmtAddr(account));
    $('#net') && ($('#net').value = (network?.name || '—') + ' ('+(network?.chainId?.toString()||'')+')');
    $('#kpiChain') && ($('#kpiChain').textContent = 'Ready');
    toast('Wallet','Connected '+fmtAddr(account),'success');
  }catch(e){ toast('Wallet', e.message, 'danger'); }
}
async function recordOnChainSample(){
  const addr = $('#ctrAddr').value.trim();
  const abiTxt = $('#ctrAbi').value.trim();
  if(!provider || !signer){ return toast('Chain','Connect wallet first','warn'); }
  if(!addr || !abiTxt){ return toast('Chain','Provide contract address & ABI','warn'); }
  try{
    const abi = JSON.parse(abiTxt);
    const ctr = new ethers.Contract(addr, abi, signer);
    const studentId = 'STUD100'; const status = true; const ts = BigInt(Math.floor(Date.now()/1000)); const method = 'QR';
    const tx = await ctr.recordAttendance(studentId, status, ts, method);
    $('#chainMsg').textContent = 'Pending: '+tx.hash;
    toast('On-chain','Submitted tx '+tx.hash,'success');
    const rcpt = await tx.wait();
    $('#chainMsg').textContent = 'Confirmed in block '+rcpt.blockNumber;
  }catch(e){ $('#chainMsg').textContent = 'Error: '+e.message; toast('On-chain error', e.message, 'danger'); }
}
function bindChain(){
  $('#connectBtn')?.addEventListener('click', connectWallet);
  $('#chainWriteBtn')?.addEventListener('click', recordOnChainSample);
}

// Settings
function bindSettings(){
  $('#seedBtn')?.addEventListener('click', ()=>{
    DB = deepClone(dbDefault); saveDB();
    renderStudents(); renderAbsent(); updateKPIs(); redrawCharts();
    toast('Seed','Demo data restored','success');
  });
  $('#resetBtn')?.addEventListener('click', ()=>{
    localStorage.removeItem(DB_KEY);
    DB = deepClone(dbDefault);
    renderStudents(); renderAbsent(); updateKPIs(); redrawCharts();
    toast('Reset','Local storage cleared','warn');
  });
  $('#printBtn')?.addEventListener('click', ()=> window.print());
  $('#csvBtn')?.addEventListener('click', ()=>{
    const headers=['name','id','present','lastScan']; 
    const lines = [headers.join(',')].concat(DB.students.map(s=>[s.name,s.id,s.present?'present':'absent',s.lastScan].join(',')));
    const blob = new Blob([lines.join('\n')], {type:'text/csv'}); const url = URL.createObjectURL(blob);
    const a=document.createElement('a'); a.href=url; a.download='attendx_students.csv'; a.click(); URL.revokeObjectURL(url);
    toast('CSV','Downloaded students CSV','success');
  });
  $('#saveMarkBtn')?.addEventListener('click', ()=>{
    const cls = $('#classSelect').value; const dt = $('#markDate').value || new Date().toISOString().slice(0,10);
    DB.events.unshift({t:Date.now(), kind:'save', text:`Saved ${cls} • ${dt}`}); saveDB();
    toast('Saved', `Marked attendance saved for ${cls} on ${dt}`, 'success');
    renderAbsent(); redrawCharts();
  });
}

// Boot
window.addEventListener('DOMContentLoaded', ()=>{
  bindNav();
  bindAuth();
  bindQRGen();
  bindQR();
  bindGeo();
  bindAlerts();
  bindChain();
  bindSettings();
  updateRolePill();
  renderStudents();
  updateKPIs();
  redrawCharts();
  renderAbsent();
});

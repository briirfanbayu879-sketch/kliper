const $ = s => document.querySelector(s);
const videoInput = $('#videoInput'), dropZone = $('#dropZone'), workspace = $('#workspace');
const previewVideo = $('#previewVideo');
let sourceFile = null, sourceURL = null, selectedMoment = null, clipDuration = 30, scanBusy = false, generatedURL = null, activeFilter = 'all';
const state = { moments: [], allMoments: [] };

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const fmt=sec=>{sec=Math.max(0,Math.floor(sec||0));const h=Math.floor(sec/3600),m=Math.floor(sec%3600/60),s=sec%60;return h?`${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`:`${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function toast(msg){const el=$('#toast');el.textContent=msg;el.classList.add('show');clearTimeout(window.__toast);window.__toast=setTimeout(()=>el.classList.remove('show'),2600)}
function escapeHTML(s){return String(s).replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]))}
function updateProgress(p,msg){$('#scanPercent').textContent=Math.round(p)+'%';$('#progressBar').style.width=Math.round(p)+'%';$('#scanMessage').textContent=msg}

function captionFor(m){
  const desc={
    'Jumpscare + Reaction':'Kejadian mengejutkan memicu reaksi pemain yang kuat. Build-up dan reaksinya dipertahankan agar konteks tetap terasa.',
    'Reaction / Emotion':'Perubahan emosi atau reaksi pemain menjadi pusat momen ini.',
    'Funny / Punchline':'Ucapan atau kejadian pada bagian ini berpotensi menjadi punchline yang kuat.',
    'Chase / Danger':'Situasi berbahaya atau pengejaran membuat tensi momen ini meningkat.',
    'Surprise / Event':'Ada perubahan visual atau kejadian mendadak yang membuat bagian ini menonjol.',
    'Story / Context':'Bagian ini memiliki konteks kejadian yang lebih kuat dibanding gameplay biasa.'
  };return desc[m.category]||desc['Surprise / Event'];
}
function hashtags(m){
  const base=['#gaming','#shorts','#tiktokgaming','#reels'];
  if(/jumpscare|surprise/i.test(m.category))base.push('#jumpscare','#gamehoror');
  else if(/funny|reaction/i.test(m.category))base.push('#lucu','#gamingreaction');
  else if(/chase|danger/i.test(m.category))base.push('#horror','#gaming');
  return [...new Set(base)].join(' ');
}
function classifyMoment(s){
  const scores = categoryScores(s);
  const best = Object.entries(scores).sort((a,b)=>b[1]-a[1])[0];
  const labels={jumpscare:'Jumpscare',surprise:'Terkejut',angry:'Marah / Reaksi Kuat',funny:'Lucu / Punchline',panic:'Panik',chase:'Dikejar',death:'Mati / Gagal'};
  return labels[best[0]] || 'Kejadian Menarik';
}
function categoryKey(cat){
  return ({'Jumpscare':'jumpscare','Terkejut':'surprise','Marah / Reaksi Kuat':'angry','Lucu / Punchline':'funny','Panik':'panic','Dikejar':'chase','Mati / Gagal':'death','Kejadian Menarik':'surprise'})[cat]||'all';
}
function categoryScores(s){
  const audio=clamp(s.audio||0,0,1), jump=clamp(s.audioJump||0,0,1), motion=clamp(s.motion||0,0,1), visual=clamp(s.visualJump||0,0,1);
  const event=clamp(s.event||0,0,1), build=clamp(s.build||0,0,1), novelty=clamp(s.novelty||0,0,1), reaction=clamp(s.reaction||0,0,1);
  return {
    jumpscare:clamp(jump*.48+visual*.27+event*.25,0,1),
    surprise:clamp(event*.42+jump*.25+novelty*.23+visual*.10,0,1),
    angry:clamp(audio*.30+jump*.22+reaction*.28+event*.20,0,1),
    funny:clamp(reaction*.32+novelty*.28+event*.20+audio*.20,0,1),
    panic:clamp(audio*.36+build*.28+jump*.18+motion*.18,0,1),
    chase:clamp(motion*.48+build*.24+event*.18+audio*.10,0,1),
    death:clamp(event*.34+visual*.22+jump*.16+(1-audio)*.12+motion*.16,0,1)
  };
}
function categoryScore(s,key){return Math.round(categoryScores(s)[key]*100);}
function scoreCategory(s){return classifyMoment(s)}

$('#chooseBtn').onclick=()=>videoInput.click();
$('#changeVideoBtn').onclick=()=>videoInput.click();
videoInput.onchange=e=>{if(e.target.files[0])loadVideo(e.target.files[0])};
['dragenter','dragover'].forEach(ev=>dropZone.addEventListener(ev,e=>{e.preventDefault();dropZone.classList.add('drag')}));
['dragleave','drop'].forEach(ev=>dropZone.addEventListener(ev,e=>{e.preventDefault();dropZone.classList.remove('drag')}));
dropZone.addEventListener('drop',e=>{const f=e.dataTransfer.files[0];if(f?.type.startsWith('video/'))loadVideo(f);else toast('Pilih file video yang valid.')});

function loadVideo(file){
  sourceFile=file;if(sourceURL)URL.revokeObjectURL(sourceURL);sourceURL=URL.createObjectURL(file);
  $('#fileName').textContent=file.name;$('#sizeLabel').textContent=(file.size/1024/1024).toFixed(1)+' MB';workspace.classList.remove('hidden');dropZone.classList.add('hidden');
  const v=document.createElement('video');v.preload='metadata';v.src=sourceURL;v.onloadedmetadata=()=>{$('#durationLabel').textContent=fmt(v.duration);$('#resolutionLabel').textContent=`${v.videoWidth}×${v.videoHeight}`;previewVideo.src=sourceURL;previewVideo.load()};
  $('#resultsSection').classList.add('hidden');state.moments=[];state.allMoments=[];selectedMoment=null;activeFilter='all';document.querySelectorAll('#momentFilters button').forEach(b=>b.classList.toggle('active',b.dataset.filter==='all')); $('#makeClipBtn').disabled=true;$('#downloadBtn').classList.add('hidden');$('#captionCard').innerHTML='<div class="caption-empty">Jalankan Smart Scan untuk menemukan momen.</div>';$('#scanTitle').textContent='Siap mencari momen';$('#scanMessage').textContent='Klik mulai untuk memindai video.';updateProgress(0,'Klik mulai untuk memindai video.');toast('Video siap dianalisis.');window.scrollTo({top:workspace.offsetTop-80,behavior:'smooth'});
}

function seek(v,t){return new Promise((resolve,reject)=>{const done=()=>{cleanup();resolve()};const err=()=>{cleanup();reject(v.error||new Error('Seek gagal'))};const cleanup=()=>{v.removeEventListener('seeked',done);v.removeEventListener('error',err)};v.addEventListener('seeked',done,{once:true});v.addEventListener('error',err,{once:true});v.currentTime=clamp(t,0,Math.max(0,v.duration-.05))})}
function getVideoInfo(url){return new Promise((resolve,reject)=>{const v=document.createElement('video');v.preload='metadata';v.muted=true;v.src=url;v.onloadedmetadata=()=>resolve(v);v.onerror=reject})}

async function sampleAudio(video,t,analyser,ac){
  try{
    await seek(video,t);video.muted=false;video.volume=0;await video.play();
    const started=performance.now();let peak=0,sum=0,n=0;const buf=new Uint8Array(analyser.fftSize);
    while(performance.now()-started<170){analyser.getByteTimeDomainData(buf);let rms=0;for(let i=0;i<buf.length;i++){const x=(buf[i]-128)/128;rms+=x*x}rms=Math.sqrt(rms/buf.length);peak=Math.max(peak,rms);sum+=rms;n++;await wait(20)}
    video.pause();return clamp((peak*.75+(n?sum/n:0)*.25)*2.2,0,1);
  }catch{return 0}
}

function frameMetrics(data,prev){
  let sum=0,diff=0,brightPixels=0;const vals=[];
  for(let p=0;p<data.length;p+=16){const r=data[p],g=data[p+1],b=data[p+2],lum=(r+g+b)/765;sum+=lum;vals.push(lum);if(lum>.78)brightPixels++;if(prev)diff+=Math.abs(lum-prev[p/16]);}
  const count=vals.length;return {brightness:sum/count,motion:prev?clamp(diff/count*3,0,1):0,flash:brightPixels/count,vals};
}

function detectCandidates(samples,duration){
  const out=[];
  for(let i=0;i<samples.length;i++){
    const s=samples[i], prev=samples[i-1], next=samples[i+1];
    const audioJump=prev?Math.max(0,s.audio-prev.audio):s.audio;
    const visualJump=prev?Math.max(0,s.motion-(prev.motion||0)):s.motion;
    const build=prev?clamp((prev.audio+s.audio)*.5 + (prev.motion+s.motion)*.25,0,1):0;
    const reaction=Math.max(s.audio,audioJump*1.35,s.motion*1.1);
    const event=clamp(s.motion*.55+audioJump*.25+Math.max(0,s.flash-.55)*.4,0,1);
    const novelty=clamp(visualJump*.55+audioJump*.45,0,1);
    const quietPenalty=(s.motion<.06&&s.audio<.08)?0.35:0;
    const repetitive=(prev&&next)?clamp(1-Math.abs(next.motion-prev.motion),0,1):0;
    let score=18+reaction*25+event*24+novelty*15+build*12+(s.audio>0.25?6:0)-quietPenalty*28-repetitive*7;
    if(s.audio>0.55&&s.motion>0.35)score+=12;
    if(audioJump>0.25&&s.audio>0.3)score+=10;
    if(event>.55 && (audioJump>.18 || visualJump>.15))score+=8;
    score=Math.round(clamp(score,0,100));
    const signals={reaction,event,build,novelty,audioJump,visualJump};
    out.push({...s,score,signals,categoryScores:categoryScores({...s,signals})});
  }
  out.sort((a,b)=>b.score-a.score);return out;
}

function makeWindow(c,samples,duration){
  // AI menentukan durasi dari kepadatan sinyal di sekitar event.
  // Minimum 8 detik, maksimum 120 detik. Tidak dipaksa 15/30/60 detik.
  const idx=Math.max(0,samples.findIndex(x=>Math.abs(x.time-c.time)<0.001));
  const localSignal=x=>clamp(x.audio*.42+x.motion*.22+x.brightness*.03+x.flash*.08,0,1);
  const interesting=x=>localSignal(x)>.24;
  let left=idx, right=idx;
  while(left>0 && (idx-left)<Math.ceil(120/Math.max(1,samples[1]?.time-samples[0]?.time))){
    const x=samples[left-1];
    if(interesting(x)) left--;
    else if((idx-left)<2) left--;
    else break;
  }
  while(right<samples.length-1 && (right-idx)<Math.ceil(120/Math.max(1,samples[1]?.time-samples[0]?.time))){
    const x=samples[right+1];
    if(interesting(x)) right++;
    else if((right-idx)<2) right++;
    else break;
  }
  let start=Math.max(0,samples[left].time-1.5);
  let end=Math.min(duration,samples[right].time+Math.max(3,Math.min(8,(samples[right]?.audio||0)*6)));
  let len=end-start;
  if(len<8){const pad=(8-len)/2;start=Math.max(0,start-pad);end=Math.min(duration,end+pad);len=end-start;}
  if(len>120){
    const center=clamp(c.time,start,end);start=Math.max(0,center-60);end=Math.min(duration,start+120);start=Math.max(0,end-120);len=end-start;
  }
  return {start,duration:len,sourceDuration:len,autoDuration:true};
}
function chooseAdaptiveWindow(c,samples,duration){
  const w=makeWindow(c,samples,duration);
  // Sedikit prefer build-up sebelum event utama.
  const targetStart=Math.max(0,c.time-Math.min(18,w.duration*.45));
  if(targetStart<w.start && c.signals?.build>.38){
    const end=w.start+w.duration;
    w.start=targetStart;w.duration=Math.min(120,end-targetStart);w.sourceDuration=w.duration;
  }
  return w;
}

async function scanVideo(){
  if(!sourceURL||scanBusy)return;scanBusy=true;$('#scanBtn').disabled=true;$('#scanBtn').textContent='⏳ Sedang menganalisis...';$('#scanTitle').textContent='AI Smart Scan berjalan';$('#resultsSection').classList.remove('hidden');$('#momentGrid').innerHTML='';$('#topResult').innerHTML='';
  try{
    const v=await getVideoInfo(sourceURL),duration=v.duration;
    // Adaptive interval: enough coverage for long videos without frame-by-frame decoding.
    const step=duration>7200?10:duration>3600?8:duration>1800?6:duration>900?5:duration>300?3.5:2.5;
    const total=Math.ceil(duration/step);const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});canvas.width=320;canvas.height=180;
    const audioV=document.createElement('video');audioV.src=sourceURL;audioV.preload='auto';audioV.playsInline=true;audioV.crossOrigin='anonymous';audioV.muted=true;
    let ac=null,analyser=null,audioReady=false;try{ac=new AudioContext();const src=ac.createMediaElementSource(audioV);analyser=ac.createAnalyser();analyser.fftSize=512;src.connect(analyser);analyser.connect(ac.destination);audioReady=true}catch(e){audioReady=false}
    let prev=null;const samples=[];
    for(let i=0;i<total;i++){
      const t=Math.min(Math.max(0,duration-.08),i*step);await seek(v,t);ctx.drawImage(v,0,0,320,180);const fm=frameMetrics(ctx.getImageData(0,0,320,180).data,prev);prev=fm.vals;
      let audio=0;if(audioReady){if(ac.state==='suspended')await ac.resume();audio=await sampleAudio(audioV,t,analyser,ac)}
      samples.push({time:t,...fm,audio});
      const pct=20+((i+1)/total)*60;updateProgress(pct,`Analyzing video + audio: ${fmt(t)} / ${fmt(duration)}`);await wait(3);
    }
    if(ac)try{await ac.close()}catch{}
    updateProgress(84,'Ranking kandidat terbaik...');await wait(20);
    let candidates=detectCandidates(samples,duration);
    const picked=[];const minGap=12;
    // Ambil jauh lebih banyak kandidat, tetapi tetap buang kandidat yang terlalu berdekatan.
    // Target 30 hasil memberi ruang untuk filter kategori dan meniru alur clipper yang menghasilkan banyak opsi.
    for(const c of candidates){
      if(picked.every(x=>Math.abs(x.time-c.time)>minGap)){
        const w=chooseAdaptiveWindow(c,samples,duration);
        const cs=categoryScores(c);
        const cat=classifyMoment(c);
        picked.push({...c,...w,category:cat,title:cat,categoryKey:categoryKey(cat),categoryScores:cs});
        if(picked.length>=30)break;
      }
    }
    picked.sort((a,b)=>b.score-a.score);
    // Skala prioritas 0-10. Kandidat terbaik selalu menjadi 10.0; kandidat lain
    // dinormalisasi terhadap kandidat terbaik, sehingga rating tidak terkunci di 7.x-9.x.
    const maxBase=Math.max(1,picked[0]?.score||1);
    const minBase=Math.min(maxBase,picked[picked.length-1]?.score||maxBase);
    picked.forEach((m,i)=>{
      const normalized=(m.score-minBase)/Math.max(1,maxBase-minBase);
      const rankPenalty=(i/Math.max(1,picked.length-1))*.55;
      m.priorityRating=Number(clamp(7.0 + normalized*3.0 - rankPenalty,0,10).toFixed(1));
    });
    state.allMoments=picked;state.moments=picked;updateProgress(92,'Membuat penjelasan momen...');
    state.moments.forEach((m,i)=>m.title=`${m.category} #${i+1}`);
    updateProgress(100,'Analisis selesai. Momen terbaik siap ditampilkan.');await wait(150);renderResults();
  }catch(err){console.error(err);toast('Smart Scan gagal: '+(err.message||'browser tidak dapat membaca video ini.'));$('#scanMessage').textContent='Scan gagal. Coba video lain atau browser Chromium terbaru.'}
  finally{scanBusy=false;$('#scanBtn').disabled=false;$('#scanBtn').textContent='↻ Scan Lagi'}
}

function renderResults(){
  const all=state.allMoments.length?state.allMoments:state.moments;
  let m=activeFilter==='all'?all:all.filter(x=>{
    const cs=x.categoryScores||categoryScores(x);
    return (cs[activeFilter]||0)>=0.18;
  }).sort((a,b)=>(b.categoryScores?.[activeFilter]||0)-(a.categoryScores?.[activeFilter]||0));
  if(activeFilter!=='all' && !m.length){
    m=all.slice().sort((a,b)=>(b.categoryScores?.[activeFilter]||0)-(a.categoryScores?.[activeFilter]||0)).slice(0,12);
  }
  state.moments=m;
  $('#resultCount').textContent=`${m.length} momen`;
  $('#resultSummary').textContent=m.length?`Menampilkan kandidat ${activeFilter==='all'?'semua jenis':activeFilter}. Prioritas relatif dihitung dari lonjakan audio, perubahan visual, build-up, intensitas, kejadian, dan penalti bagian monoton.`:'Tidak ada kandidat kuat untuk jenis momen ini.';
  if(!m.length){$('#topResult').innerHTML='<div class="caption-empty" style="padding:30px">Belum menemukan kandidat yang cukup kuat.</div>';return}
  const top=m[0];$('#topResult').innerHTML=`<div class="top-inner"><div class="top-video"><video id="topNativePreview" controls playsinline preload="metadata" src="${sourceURL}#t=${top.start},${top.start+Math.min(top.duration,120)}"></video><div class="render-badge">9:16 · AI CUT</div></div><div class="top-info"><div class="score">${top.priorityRating?.toFixed(1)||'0.0'}<small>/10</small></div><span class="tag">${escapeHTML(top.category)}</span><h3>${escapeHTML(top.title)}</h3><p>${escapeHTML(captionFor(top))}</p><p><b>${fmt(top.start)} → ${fmt(top.start+top.duration)}</b> · <b>${Math.round(top.duration)} detik</b></p><p class="reason"><b>Kenapa dipilih:</b> ${reasonFor(top)}</p><div class="mini-actions"><button class="primary" data-select-top>▶ Preview & Pilih</button><button class="secondary" data-top-clip>✂ Buat Klip</button></div></div></div>`;
  $('[data-select-top]').onclick=()=>selectMoment(top);$('[data-top-clip]').onclick=(e)=>{e.preventDefault();selectMoment(top);setTimeout(()=>makeClip(),0)};
  $('#momentGrid').innerHTML=m.slice(1).map((x,i)=>`<article class="moment-card"><div class="thumb"><video muted playsinline preload="metadata" src="${sourceURL}#t=${x.start},${x.start+Math.min(x.duration,4)}"></video><div class="rating">⭐ ${(x.priorityRating?.toFixed(1)||'0.0')}/10</div></div><div class="moment-body"><h3>${escapeHTML(x.title)}</h3><p>${fmt(x.start)} · ${escapeHTML(x.category)}</p><div class="moment-actions"><button class="small-btn" data-i="${i}">▶ Preview</button><button class="small-btn" data-clip="${i}">✂ Buat Klip</button></div></div></article>`).join('');
  $('#momentGrid').querySelectorAll('[data-i]').forEach(b=>b.onclick=()=>selectMoment(m[+b.dataset.i+1]));selectMoment(top);
}
function reasonFor(m){const s=m.signals||{};const parts=[];if(s.audioJump>.18)parts.push('lonjakan audio');if(s.event>.42)parts.push('indikasi kejadian mendadak');if(s.motion>.35)parts.push('aktivitas visual tinggi');if(s.reaction>.5)parts.push('reaksi/intensitas tinggi');if(s.visualJump>.15)parts.push('perubahan visual');if(s.build>.4)parts.push('ada build-up sebelum kejadian');return parts.length?parts.join(', ')+'.':'kombinasi sinyal visual dan audio paling kuat di sekitar timestamp ini.'}
function selectMoment(m){selectedMoment={...m,duration:m.sourceDuration||m.duration};$('#previewOverlay').textContent=`${selectedMoment.title} · ⭐ ${selectedMoment.priorityRating?.toFixed(1)||'0.0'}/10 · ${fmt(selectedMoment.start)} · ${Math.round(selectedMoment.duration)} detik · 9:16`;$('#selectedInfo').innerHTML=`<b>${escapeHTML(selectedMoment.title)}</b><br>⭐ ${selectedMoment.priorityRating?.toFixed(1)||'0.0'}/10 · ${escapeHTML(selectedMoment.category)}<br>${fmt(selectedMoment.start)} → ${fmt(selectedMoment.start+selectedMoment.duration)} · <b>${Math.round(selectedMoment.duration)} detik</b><br><small>${escapeHTML(reasonFor(selectedMoment))}</small>`;$('#makeClipBtn').disabled=false;$('#captionCard').innerHTML=`<div class="caption-title">${escapeHTML(selectedMoment.title)} · ⭐ ${selectedMoment.priorityRating?.toFixed(1)||'0.0'}/10</div><div class="caption-text">${escapeHTML(captionFor(selectedMoment))}</div><div class="hashtags">${hashtags(selectedMoment)}</div>`;renderStudioPreview(selectedMoment)}
document.querySelectorAll('#momentFilters button').forEach(btn=>btn.onclick=()=>{activeFilter=btn.dataset.filter;document.querySelectorAll('#momentFilters button').forEach(b=>b.classList.toggle('active',b===btn));if(state.allMoments.length)renderResults()});
$('#scanBtn').onclick=scanVideo;

// Event handler utama dibuat langsung dan juga lewat delegation agar tombol hasil
// tetap berfungsi walaupun kartu hasil dirender ulang oleh filter.
$('#makeClipBtn').type='button';
$('#makeClipBtn').onclick=()=>{ if(selectedMoment) makeClip(); else toast('Pilih momen terlebih dahulu.'); };
document.addEventListener('click',e=>{
  const btn=e.target.closest('[data-clip]');
  if(!btn)return;
  e.preventDefault();
  const idx=Number(btn.dataset.clip);
  const list=state.moments||[];
  const moment=list[idx+1]||list[idx];
  if(moment){selectMoment(moment);setTimeout(()=>makeClip(),0);}
});


let previewVideoEl=null;
let previewStart=0, previewEnd=0, previewTimer=null;

// Preview memakai elemen <video> asli. Tidak ada canvas loop untuk playback,
// sehingga browser menangani decoding, audio, seek, dan kontrol play/pause.
function stopRenderedPreview(){
  if(previewTimer){clearInterval(previewTimer);previewTimer=null;}
  previewVideoEl=null;
}

function showNativeMomentPreview(m){
  stopRenderedPreview();
  const v=previewVideo;
  if(!v)return;
  previewVideoEl=v;
  previewStart=clamp(Number(m.start)||0,0,Math.max(0,(v.duration||1)-0.05));
  previewEnd=Math.min(v.duration||previewStart+1,previewStart+Math.max(.1,Number(m.duration)||1));
  v.pause();
  v.src=sourceURL;
  v.load();
  const prepare=async()=>{
    try{
      if(v.readyState<1) await new Promise((res,rej)=>{
        const ok=()=>{cleanup();res()};
        const bad=()=>{cleanup();rej(v.error||new Error('Video tidak dapat dimuat'))};
        const cleanup=()=>{v.removeEventListener('loadedmetadata',ok);v.removeEventListener('error',bad)};
        v.addEventListener('loadedmetadata',ok,{once:true});
        v.addEventListener('error',bad,{once:true});
      });
      v.currentTime=previewStart;
      await new Promise(res=>{
        if(Math.abs(v.currentTime-previewStart)<0.05)return res();
        v.addEventListener('seeked',res,{once:true});
      });
      v.muted=false;
      v.volume=1;
      v.controls=true;
      previewTimer=setInterval(()=>{
        if(v.currentTime>=previewEnd-0.08){
          v.pause();
          try{v.currentTime=previewStart}catch{}
        }
      },50);
    }catch(e){console.error('Preview gagal:',e);toast('Preview gagal dimuat. Coba pilih momen lagi.');}
  };
  prepare();
}

function renderStudioPreview(m){
  stopRenderedPreview();
  const v=document.getElementById('previewVideo');
  if(!v)return;
  previewVideoEl=v;
  previewStart=clamp(Number(m.start)||0,0,Math.max(0,(v.duration||1)-0.05));
  previewEnd=previewStart+Math.max(.1,Number(m.duration)||1);
  v.controls=true;
  v.playsInline=true;
  v.preload='metadata';
  v.muted=false;
  v.volume=1;
  if(v.src!==sourceURL)v.src=sourceURL;
  const seekToMoment=async()=>{
    try{
      if(v.readyState<1)await waitForEvent(v,'loadedmetadata');
      v.currentTime=clamp(previewStart,0,Math.max(0,v.duration-.05));
      $('#previewOverlay').textContent=`${m.title} · ⭐ ${m.score}/100 · ${fmt(m.start)} · ${Math.round(m.duration)} detik · 9:16`;
    }catch(e){console.error('Preview metadata/seek gagal:',e)}
  };
  if(v.readyState>=1)seekToMoment();else v.addEventListener('loadedmetadata',seekToMoment,{once:true});
  previewTimer=setInterval(()=>{
    if(!previewVideoEl)return;
    if(!v.paused&&v.currentTime>=Math.min(v.duration||previewEnd,previewEnd)-0.08){
      v.pause();
      try{v.currentTime=previewStart}catch{}
    }
  },50);
}

// Gunakan deteksi facecam yang sudah ada. Ini tetap heuristic, bukan face-recognition AI.
let facecamRegion=null;
function skinScore(ctx,x,y,w,h){const d=ctx.getImageData(x,y,w,h).data;let hit=0,total=d.length/4;for(let i=0;i<d.length;i+=4){const r=d[i],g=d[i+1],b=d[i+2];const skin=r>80&&g>35&&b>20&&r>g*1.15&&g>b*1.05&&(r-g)>15;if(skin)hit++;}return total?hit/total:0}
async function detectFacecamRegion(v){
  const c=document.createElement('canvas'),x=c.getContext('2d',{willReadFrequently:true});c.width=640;c.height=360;
  await seek(v,Math.min(1,Math.max(0,v.duration-.1)));x.drawImage(v,0,0,c.width,c.height);
  const regions=[{name:'tl',x:0,y:0,w:.38,h:.42},{name:'tr',x:.62,y:0,w:.38,h:.42},{name:'bl',x:0,y:.58,w:.38,h:.42},{name:'br',x:.62,y:.58,w:.38,h:.42}];let best=null;
  for(const r of regions){const score=skinScore(x,Math.round(r.x*c.width),Math.round(r.y*c.height),Math.round(r.w*c.width),Math.round(r.h*c.height));if(!best||score>best.score)best={...r,score}}
  return best&&best.score>.045?best:null;
}
function drawVertical(ctx,v,w,h){
  ctx.fillStyle='#05070b';ctx.fillRect(0,0,w,h);
  const vw=v.videoWidth||16,vh=v.videoHeight||9;
  const topH=Math.round(h*.70),bottomH=h-topH,topPad=8,sidePad=8;
  let gx=0,gy=0,gw=vw,gh=vh;
  if(facecamRegion&&facecamRegion.y>.45){
    const cropBottom=Math.min(vh,facecamRegion.y*vh+facecamRegion.h*vh*.15);
    gh=Math.max(vh*.55,cropBottom);
  }
  const scale=Math.max((w-sidePad*2)/gw,(topH-topPad*2)/gh);
  const dw=gw*scale;
  const sx=(dw>w-sidePad*2)?(dw-(w-sidePad*2))/2/scale:0;
  ctx.drawImage(v,gx+sx,gy,gw-(sx*2),gh,sidePad,topPad,w-sidePad*2,topH-topPad*2);
  if(facecamRegion){
    const fx=facecamRegion.x*vw,fy=facecamRegion.y*vh,fw=facecamRegion.w*vw,fh=facecamRegion.h*vh;
    const targetW=w-sidePad*2,targetH=bottomH-12;
    const scaleF=Math.max(targetW/fw,targetH/fh),sw=targetW/scaleF,sh=targetH/scaleF;
    const centerX=fx+fw/2,centerY=fy+fh/2;
    const cropX=clamp(centerX-sw/2,0,Math.max(0,vw-sw)),cropY=clamp(centerY-sh/2,0,Math.max(0,vh-sh));
    ctx.drawImage(v,cropX,cropY,sw,sh,sidePad,topH+6,targetW,targetH);
  }else{
    const targetW=w-sidePad*2,targetH=bottomH-12;
    const scaleF=Math.max(targetW/vw,targetH/vh),dwF=vw*scaleF,dhF=vh*scaleF;
    const cropX=Math.max(0,(dwF-targetW)/2/scaleF),cropY=Math.max(0,(dhF-targetH)/2/scaleF);
    ctx.drawImage(v,cropX,cropY,vw,Math.min(vh,targetH/scaleF),sidePad,topH+6,targetW,targetH);
  }
}

function waitForEvent(target,event){return new Promise((resolve,reject)=>{const ok=()=>{cleanup();resolve()};const bad=()=>{cleanup();reject(target.error||new Error(`Event ${event} gagal`))};const cleanup=()=>{target.removeEventListener(event,ok);target.removeEventListener('error',bad)};target.addEventListener(event,ok,{once:true});target.addEventListener('error',bad,{once:true})})}

async function makeClip(){
  if(!selectedMoment||!sourceURL)return;
  $('#makeClipBtn').disabled=true;
  $('#exportStatus').textContent='Menyiapkan klip...';
  if(generatedURL){URL.revokeObjectURL(generatedURL);generatedURL=null;}

  let v=null, audioCtx=null, audioSource=null, audioDest=null, canvasStream=null, videoStream=null, combined=null, rec=null;
  try{
    v=document.createElement('video');
    v.src=sourceURL;
    v.preload='auto';
    v.playsInline=true;
    v.crossOrigin='anonymous';
    v.muted=false;
    v.volume=1;
    await waitForEvent(v,'loadedmetadata');
    if(!v.duration||!Number.isFinite(v.duration))throw new Error('Durasi video tidak terbaca.');

    const start=clamp(Number(selectedMoment.start)||0,0,Math.max(0,v.duration-.05));
    const end=Math.min(v.duration,start+clamp(Number(selectedMoment.duration||selectedMoment.sourceDuration)||1,.1,120));
    const total=Math.max(.1,end-start);

    // Deteksi facecam tetap sama; hanya jalur export yang diperbaiki.
    facecamRegion=null;
    try{facecamRegion=await detectFacecamRegion(v)}catch(e){console.warn('Facecam heuristic unavailable',e)}

    const canvas=document.createElement('canvas');
    canvas.width=720;
    canvas.height=1280;
    const ctx=canvas.getContext('2d',{alpha:false});
    if(!ctx)throw new Error('Canvas tidak tersedia.');

    if(typeof v.captureStream!=='function')throw new Error('Browser tidak mendukung captureStream. Gunakan Chrome/Edge terbaru.');
    videoStream=v.captureStream();
    if(!videoStream.getVideoTracks().length)throw new Error('Track video sumber tidak tersedia.');

    // Ambil audio melalui Web Audio -> MediaStreamDestination.
    // Ini lebih stabil daripada mengandalkan audio track captureStream() yang
    // pada beberapa browser bisa kosong ketika video berasal dari Blob URL.
    try{
      audioCtx=new (window.AudioContext||window.webkitAudioContext)();
      audioSource=audioCtx.createMediaElementSource(v);
      audioDest=audioCtx.createMediaStreamDestination();
      audioSource.connect(audioDest);
      if(audioCtx.state==='suspended')await audioCtx.resume();
    }catch(e){
      console.warn('WebAudio export unavailable, fallback ke captureStream audio:',e);
      audioCtx=null;audioSource=null;audioDest=null;
    }

    canvasStream=canvas.captureStream(30);
    const audioTracks=audioDest?.stream?.getAudioTracks?.()||videoStream.getAudioTracks();
    if(!audioTracks.length)throw new Error('Track audio video sumber tidak tersedia.');
    combined=new MediaStream([
      ...canvasStream.getVideoTracks(),
      ...audioTracks
    ]);

    let mime='video/webm;codecs=vp9,opus';
    if(!MediaRecorder.isTypeSupported(mime))mime='video/webm;codecs=vp8,opus';
    if(!MediaRecorder.isTypeSupported(mime))mime='video/webm';
    const recOptions={mimeType:mime,videoBitsPerSecond:4_500_000,audioBitsPerSecond:192_000};
    rec=new MediaRecorder(combined,recOptions);
    const chunks=[];
    rec.ondataavailable=e=>{if(e.data&&e.data.size)chunks.push(e.data)};

    await seek(v,start);
    if(audioCtx&&audioCtx.state==='suspended')await audioCtx.resume();
    v.muted=false;
    v.volume=1;

    let recording=true, raf=0, lastDraw=-1, frameCount=0;
    const drawFrame=()=>{
      if(!recording)return;
      drawVertical(ctx,v,canvas.width,canvas.height);
      frameCount++;
    };

    // Sinkronkan penggambaran canvas dengan frame video yang benar-benar
    // sudah didecode. Ini mengurangi frame loncat/duplikasi pada hasil export.
    const useVideoFrameCallback=typeof v.requestVideoFrameCallback==='function';
    const onVideoFrame=(_,meta)=>{
      if(!recording)return;
      drawFrame();
      if(recording)v.requestVideoFrameCallback(onVideoFrame);
    };

    rec.start(250);
    await v.play();
    if(useVideoFrameCallback)v.requestVideoFrameCallback(onVideoFrame);
    else{
      const loop=ts=>{
        if(!recording)return;
        if(lastDraw<0 || ts-lastDraw>=16){drawFrame();lastDraw=ts;}
        raf=requestAnimationFrame(loop);
      };
      raf=requestAnimationFrame(loop);
    }

    $('#exportStatus').textContent='Merekam 9:16 + audio... 0%';
    while(v.currentTime<end-.035){
      const p=clamp((v.currentTime-start)/total,0,1);
      $('#exportStatus').textContent=`Merekam 9:16 + audio... ${Math.round(p*100)}%`;
      await wait(100);
    }

    recording=false;
    if(raf)cancelAnimationFrame(raf);
    drawFrame();
    v.pause();
    await wait(120);

    await new Promise((resolve,reject)=>{
      const ok=()=>{cleanup();resolve()};
      const bad=e=>{cleanup();reject(e)};
      const cleanup=()=>{rec.removeEventListener('stop',ok);rec.removeEventListener('error',bad)};
      rec.addEventListener('stop',ok,{once:true});
      rec.addEventListener('error',bad,{once:true});
      rec.stop();
    });

    if(frameCount<2)throw new Error('Frame video tidak berhasil direkam.');
    const blob=new Blob(chunks,{type:mime.split(';')[0]});
    if(blob.size<1000)throw new Error('File hasil terlalu kecil; proses rekam gagal.');

    generatedURL=URL.createObjectURL(blob);
    $('#downloadBtn').href=generatedURL;
    $('#downloadBtn').download=`AI-CLIP-${selectedMoment.title.replace(/[^a-z0-9]+/gi,'-').toLowerCase()}.webm`;
    $('#downloadBtn').classList.remove('hidden','disabled');
    $('#downloadBtn').setAttribute('aria-disabled','false');
    $('#downloadNote').textContent='Klip siap. Klik Download Klip untuk menyimpan WebM 9:16 dengan audio game + suara konten kreator.';
    $('#exportStatus').textContent=facecamRegion?'Klip siap — 9:16 + audio game/kreator + adaptive facecam framing.':'Klip siap — 9:16 + audio game/kreator.';
    toast('Klip selesai dibuat.');
  }catch(e){
    console.error(e);
    $('#exportStatus').textContent='Export gagal: '+(e.message||'browser tidak mendukung perekaman.');
    toast('Export gagal.');
  }finally{
    try{if(rec&&rec.state!=='inactive')rec.stop()}catch{}
    try{combined?.getTracks().forEach(t=>t.stop())}catch{}
    try{canvasStream?.getTracks().forEach(t=>t.stop())}catch{}
    try{videoStream?.getTracks().forEach(t=>t.stop())}catch{}
    try{audioSource?.disconnect()}catch{}
    try{audioDest?.stream?.getTracks().forEach(t=>t.stop())}catch{}
    try{await audioCtx?.close()}catch{}
    try{v?.pause()}catch{}
    $('#makeClipBtn').disabled=false;
  }
}

/* MahjongScore_v10 - Annual video generator (GitHub Pages drop-in)
 * Read-only: does not write to localStorage or mutate application history.
 * API: window.ScoreLogVideo.open({ history: db.history })
 */
(() => {
  "use strict";

  const W = 1280, H = 720, FPS = 30;
  const COLORS = ["#35B9E8", "#FF9B45", "#B18AF5", "#58C98B"];
  const BG = "#062F32", PANEL = "#F7FAF9", INK = "#102B30", MUTED = "#6C8586";
  const $ = (tag, attrs = {}, children = []) => {
    const el = document.createElement(tag);
    Object.entries(attrs).forEach(([k,v]) => k === "style" ? Object.assign(el.style,v) : el.setAttribute(k,v));
    children.forEach(c => el.append(c));
    return el;
  };
  const fmt = n => `${n > 0 ? "+" : ""}${Math.round(n).toLocaleString("ja-JP")}`;
  const yen = n => `${n > 0 ? "+" : ""}${Math.round(n).toLocaleString("ja-JP")}円`;
  const sum = xs => xs.reduce((a,b)=>a+(Number(b)||0),0);
  const dateParts = value => {
    const d = new Date(value);
    if (!Number.isNaN(d.getTime())) return { year:d.getFullYear(), month:d.getMonth()+1 };
    const m = String(value || "").match(/(\d{4})[-/年](\d{1,2})/);
    return m ? {year:+m[1], month:+m[2]} : null;
  };
  const playerName = p => String(p?.name ?? p?.playerName ?? p?.memberName ?? "");
  const rawScore = p => Array.isArray(p?.scores) ? sum(p.scores) : Number(p?.scoreTotal ?? p?.score ?? 0) || 0;

  // User-defined conversion: 50 yen = 1 point. chip is signed chip count.
  const chipPoints = (p, h) => (Number(p?.chip) || 0) * (Number(h?.chipRate) || 0) / 50;
  const incomeNoFee = (p, h) => {
    const rate = Number(h?.rate) || 0;
    const chipRate = Number(h?.chipRate) || 0;
    return rawScore(p) * rate + (Number(p?.chip) || 0) * chipRate;
  };

  function aggregate(history, names, year) {
    const monthly = Array.from({length:12}, (_,i)=>({
      month:i+1, games:0, players:names.map(name=>({name, raw:0, chip:0, score:0, income:0}))
    }));
    (history || []).forEach(h => {
      const dp = dateParts(h?.date);
      if (!dp || dp.year !== year || !Array.isArray(h?.players)) return;
      const byName = new Map(h.players.map(p=>[playerName(p),p]));
      if (!names.every(n=>byName.has(n))) return;
      const m = monthly[dp.month-1];
      const counts = names.map(n => {
        const p = byName.get(n);
        return Array.isArray(p?.scores) ? p.scores.length : 1;
      });
      m.games += Math.max(0, Math.min(...counts));
      names.forEach((n,i) => {
        const p = byName.get(n);
        const raw = rawScore(p), chip = chipPoints(p,h);
        m.players[i].raw += raw;
        m.players[i].chip += chip;
        m.players[i].score += raw + chip;
        m.players[i].income += incomeNoFee(p,h);
      });
    });
    const running = names.map(()=>({score:0,income:0}));
    monthly.forEach(m=>{
      m.players.forEach((p,i)=>{
        running[i].score += p.score;
        running[i].income += p.income;
        p.cumScore = running[i].score;
        p.cumIncome = running[i].income;
      });
    });
    return monthly;
  }

  function makeUI(history) {
    const old = document.getElementById("scorelog-video-modal");
    if (old) old.remove();
    const allNames = [...new Set((history||[]).flatMap(h=>(h.players||[]).map(playerName)).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"ja"));
    if (allNames.length < 2) { alert("動画生成には、履歴に登録されたプレイヤーが2人以上必要です。"); return; }

    const overlay = $("div",{id:"scorelog-video-modal",style:{
      position:"fixed",inset:"0",zIndex:"99999",background:"rgba(0,12,14,.86)",
      display:"flex",alignItems:"center",justifyContent:"center",padding:"12px",overflowY:"auto"
    }});
    const panel = $("div",{style:{width:"min(980px,100%)",maxHeight:"96vh",overflowY:"auto",background:"#fff",borderRadius:"20px",padding:"18px",fontFamily:"-apple-system,BlinkMacSystemFont,sans-serif",color:"#173538"}});
    const head = $("div",{style:{display:"flex",justifyContent:"space-between",alignItems:"center",gap:"12px",marginBottom:"14px"}});
    const heading=$("strong"); heading.textContent="年間ダイジェスト動画";
    head.append($("div",{},[heading]));
    const close=$("button",{type:"button",style:{border:0,background:"#edf3f2",borderRadius:"10px",padding:"9px 13px",fontSize:"16px",cursor:"pointer"}});
    close.textContent="閉じる"; close.onclick=()=>overlay.remove(); head.append(close); panel.append(head);

    const controls=$("div",{style:{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(145px,1fr))",gap:"10px",marginBottom:"12px"}});
    const mkSelect=(label,values,selected)=>{
      const wrap=$("label",{style:{display:"grid",gap:"5px",fontSize:"12px",fontWeight:"700"}});
      wrap.append(document.createTextNode(label));
      const s=$("select",{style:{padding:"10px",border:"1px solid #cad8d6",borderRadius:"9px",fontSize:"14px",background:"#fff"}});
      values.forEach(v=>{const o=$("option",{value:v});o.textContent=v;s.append(o);});
      if(selected)s.value=selected; wrap.append(s); controls.append(wrap); return s;
    };
    const years=[...new Set((history||[]).map(h=>dateParts(h?.date)?.year).filter(Boolean))].sort((a,b)=>b-a);
    const yearSel=mkSelect("対象年",years.map(String),String(years[0]||new Date().getFullYear()));
    const countSel=mkSelect("参加人数",["2人","3人","4人"],"2人");
    const playerSels=[];
    const playerWrap=$("div",{style:{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(145px,1fr))",gap:"10px",marginBottom:"12px"}});
    function rebuildPlayers(){
      playerWrap.innerHTML=""; playerSels.length=0;
      const count=Number(countSel.value[0]);
      for(let i=0;i<count;i++){
        const wrap=$("label",{style:{display:"grid",gap:"5px",fontSize:"12px",fontWeight:"700"}});
        wrap.append(document.createTextNode(`プレイヤー${i+1}`));
        const s=$("select",{style:{padding:"10px",border:"1px solid #cad8d6",borderRadius:"9px",fontSize:"14px",background:"#fff"}});
        allNames.forEach(n=>{const o=$("option",{value:n});o.textContent=n;s.append(o);});
        if(allNames[i])s.value=allNames[i];
        wrap.append(s);playerWrap.append(wrap);playerSels.push(s);
      }
    }
    countSel.onchange=rebuildPlayers; rebuildPlayers(); controls.append(yearSel,countSel);
    panel.append(controls,playerWrap);

    const audioArea=$("div",{style:{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(210px,1fr))",gap:"10px",alignItems:"end",padding:"12px",background:"#f1f6f5",borderRadius:"12px",marginBottom:"12px"}});
    const audioLabel=$("label",{style:{display:"grid",gap:"6px",fontSize:"12px",fontWeight:"700"}});
    audioLabel.append(document.createTextNode("BGMファイル（M4A）"));
    const audioInput=$("input",{type:"file",accept:".m4a,audio/mp4,audio/x-m4a,audio/aac,audio/*",style:{fontSize:"13px",maxWidth:"100%"}});
    audioLabel.append(audioInput);
    const volumeLabel=$("label",{style:{display:"grid",gap:"6px",fontSize:"12px",fontWeight:"700"}});
    volumeLabel.append(document.createTextNode("BGM音量：70%"));
    const volume=$("input",{type:"range",min:"0",max:"100",value:"70",style:{width:"100%"}});
    volume.oninput=()=>volumeLabel.firstChild.textContent=`BGM音量：${volume.value}%`;
    volumeLabel.append(volume);
    audioArea.append(audioLabel,volumeLabel);
    const audioHint=$("div",{style:{fontSize:"11px",color:"#617774",gridColumn:"1 / -1"}});
    audioHint.textContent="M4Aを選択すると動画に合成します。曲が短い場合はループし、終了時はフェードアウトします。未選択ならBGMなしです。";
    audioArea.append(audioHint); panel.append(audioArea);

    const preview=$("canvas",{width:W,height:H,style:{display:"block",width:"100%",height:"auto",borderRadius:"12px",background:BG}});
    panel.append(preview);
    const status=$("p",{style:{fontSize:"12px",color:"#557071",margin:"10px 0"}});
    status.textContent="対象年・プレイヤーを選択してプレビューまたは動画生成を実行してください。"; panel.append(status);
    const actions=$("div",{style:{display:"flex",flexWrap:"wrap",gap:"8px"}});
    const btn=(label,primary,fn)=>{
      const b=$("button",{type:"button",style:{padding:"11px 16px",borderRadius:"10px",border:"0",background:primary?"#087f70":"#eaf1ef",color:primary?"#fff":"#173538",fontWeight:"800",cursor:"pointer"}});
      b.textContent=label;b.onclick=fn;actions.append(b);return b;
    };
    const canvas=preview,ctx=canvas.getContext("2d");
    let data=null, recorder=null, chunks=[];
    const getNames=()=>playerSels.map(s=>s.value);
    const getData=()=>aggregate(history,getNames(),Number(yearSel.value));
    const drawText=(text,x,y,size,color="#fff",weight=700,align="left")=>{
      ctx.font=`${weight} ${size}px -apple-system,BlinkMacSystemFont,sans-serif`;ctx.fillStyle=color;ctx.textAlign=align;ctx.fillText(text,x,y);
    };
    const roundRect=(x,y,w,h,r,fill)=>{
      ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fillStyle=fill;ctx.fill();
    };
    const totalsFor=names=>{
      const months=data||getData();
      return names.map((n,i)=>({
        n, index:i,
        score:sum(months.map(m=>m.players[i].score)),
        raw:sum(months.map(m=>m.players[i].raw)),
        chip:sum(months.map(m=>m.players[i].chip)),
        income:sum(months.map(m=>m.players[i].income)),
        games:sum(months.map(m=>m.games))
      })).sort((a,b)=>b.score-a.score);
    };
    function drawRoute(progress,month){
      drawText(`${yearSel.value} 年間対戦ダイジェスト`,54,62,34);
      drawText("YEARLY JOURNEY",56,34,12,"#80d8c8",800);
      const x0=65,x1=1215,y=135;
      ctx.strokeStyle="rgba(142,205,194,.35)";ctx.lineWidth=5;ctx.setLineDash([12,12]);
      ctx.beginPath();
      for(let i=0;i<12;i++){const x=x0+(x1-x0)*i/11,yy=y+Math.sin(i*.95)*24;i?ctx.lineTo(x,yy):ctx.moveTo(x,yy);}
      ctx.stroke();ctx.setLineDash([]);
      for(let i=0;i<12;i++){
        const x=x0+(x1-x0)*i/11,yy=y+Math.sin(i*.95)*24;
        ctx.beginPath();ctx.arc(x,yy,i<progress?13:10,0,Math.PI*2);
        ctx.fillStyle=i<progress?"#ffc247":"#526b70";ctx.fill();
        if(i<progress){ctx.strokeStyle="#fff";ctx.lineWidth=2;ctx.stroke();}
      }
      const markerPos=Math.max(0,Math.min(11,progress-1));
      const mx=x0+(x1-x0)*markerPos/11,my=y+Math.sin(markerPos*.95)*24;
      ctx.beginPath();ctx.arc(mx,my,19,0,Math.PI*2);ctx.fillStyle="#fff";ctx.fill();
      ctx.beginPath();ctx.arc(mx,my,13,0,Math.PI*2);ctx.fillStyle="#ffb82e";ctx.fill();
      drawText(month<=12?`${month}月 MONTHLY EVENT`:"FINAL RESULT",58,195,21,"#ffc247",900);
    }
    function drawMetricCard(m,names,x,y,w,h){
      roundRect(x,y,w,h,20,"rgba(255,255,255,.12)");
      drawText(`${m.month}月の対戦`,x+22,y+31,16,"#d9e8e5",700);
      if(m.games===0){drawText("未開催",x+22,y+88,30,"#b8ccca",800);return;}
      drawText(`${m.games} 半荘`,x+22,y+91,38,"#fff",900);
      const ranked=m.players.map((p,i)=>({p,i})).sort((a,b)=>b.p.score-a.p.score);
      const winnerScore=ranked[0]?.p.score;
      const winners=ranked.filter(v=>v.p.score===winnerScore);
      const cols=names.length,colW=(w-220)/cols;
      names.forEach((n,i)=>{
        const p=m.players[i],xx=x+190+i*colW,isWinner=p.score===winnerScore;
        if(isWinner){
          roundRect(xx-10,y+10,colW-12,105,12,"rgba(255,194,71,.22)");
          drawText(winners.length>1?"TOP TIE":"MONTH TOP",xx,y+22,10,"#ffc247",900);
        }
        drawText(n,xx,y+43,16,COLORS[i],900);
        drawText(`${fmt(p.score)} pt`,xx,y+77,26,isWinner?"#ffc247":"#fff",900);
        drawText(yen(p.income),xx,y+105,20,p.income>=0?"#8ee3c2":"#ff9c91",900);
      });
    }
    function drawChart(title,key,monthsShown,names,x,y,w,h,isYen){
      roundRect(x,y,w,h,18,PANEL);drawText(title,x+24,y+34,19,INK,900);
      const left=x+62,right=x+w-25,top=y+65,bottom=y+h-52;
      const plotted=monthsShown.filter(m=>m.games>0),vals=[];
      names.forEach((_,i)=>plotted.forEach(m=>vals.push(m.players[i][key])));
      const min0=Math.min(0,...vals),max0=Math.max(0,...vals),span=Math.max(1,max0-min0),pad=span*.16;
      const min=min0-pad,max=max0+pad;
      const yy=v=>bottom-(v-min)/(max-min)*(bottom-top),xx=i=>left+(right-left)*(i/11);
      for(let g=0;g<4;g++){const gy=top+(bottom-top)*g/3;ctx.strokeStyle="#e2eae8";ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(left,gy);ctx.lineTo(right,gy);ctx.stroke();}
      const zeroY=yy(0);ctx.strokeStyle="#9bb0ad";ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(left,zeroY);ctx.lineTo(right,zeroY);ctx.stroke();
      for(let i=0;i<12;i++)drawText(`${i+1}月`,xx(i),bottom+27,11,MUTED,600,"center");
      names.forEach((n,pi)=>{
        const pts=plotted.map(m=>({m,x:xx(m.month-1),y:yy(m.players[pi][key])}));
        if(!pts.length)return;
        ctx.beginPath();ctx.strokeStyle=COLORS[pi];ctx.lineWidth=5;ctx.lineJoin="round";ctx.lineCap="round";
        pts.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.stroke();
        pts.forEach((p,i)=>{ctx.beginPath();ctx.arc(p.x,p.y,i===pts.length-1?8:5,0,Math.PI*2);ctx.fillStyle=COLORS[pi];ctx.fill();ctx.strokeStyle="#fff";ctx.lineWidth=2;ctx.stroke();});
        const last=pts[pts.length-1],label=isYen?yen(last.m.players[pi][key]):`${fmt(last.m.players[pi][key])}pt`;
        const ly=Math.max(top+16,Math.min(bottom-5,last.y+(pi%2===0?-15:27)));
        ctx.font="800 13px -apple-system,BlinkMacSystemFont,sans-serif";
        const tw=ctx.measureText(label).width,lx=Math.min(right-tw/2,Math.max(left+tw/2,last.x));
        drawText(label,lx,ly,13,COLORS[pi],900,"center");
      });
      names.forEach((n,i)=>{const lx=x+25+i*(w-50)/names.length;ctx.fillStyle=COLORS[i];ctx.fillRect(lx,y+h-18,12,5);drawText(n,lx+18,y+h-13,11,MUTED,700);});
    }
    function render(monthCount,final=false){
      const names=getNames(),months=data||getData(),visible=months.slice(0,Math.max(0,monthCount));
      const m=visible[visible.length-1];
      const grad=ctx.createLinearGradient(0,0,W,H);grad.addColorStop(0,"#07383a");grad.addColorStop(1,"#071f2d");ctx.fillStyle=grad;ctx.fillRect(0,0,W,H);
      drawRoute(monthCount,final?13:monthCount);
      if(final){
        const ranked=totalsFor(names);
        // Final standings occupy the top of the frame; charts are below, never overlaid.
        roundRect(70,218,1140,160,22,"#0c2935");
        drawText("年間最終決算",96,252,23,"#ffc247",900);
        const champion=ranked[0];
        drawText("年間チャンピオン",100,294,14,"#b8ccca",800);
        drawText(champion?.n||"—",100,340,34,"#ffc247",900);
        drawText(`${fmt(champion?.score||0)} pt`,410,340,30,"#fff",900);
        const rest=ranked.slice(1);
        rest.forEach((t,i)=>{
          const yy=282+i*37;
          drawText(`${rankFor(ranked,t.score)}位  ${t.n}`,690,yy,18,COLORS[t.index],900);
          drawText(`${fmt(t.score)} pt`,930,yy,18,"#fff",800);
          drawText(yen(t.income),1090,yy,16,t.income>=0?"#8ee3c2":"#ff9c91",800);
        });
      } else if(m) drawMetricCard(m,names,70,218,1140,125);
      else drawText("対局データがありません",80,280,24);
      drawChart("累計チップ込み点数","cumScore",visible,names,70,397,550,270,false);
      drawChart("累計収支（場代控除外）","cumIncome",visible,names,645,397,565,270,true);
      if(final)drawText("順位：チップ込み点数　／　収支：場代控除前",W/2,697,13,"#b8ccca",700,"center");
    }
    function rankFor(sorted,score){
      const idx=sorted.findIndex(t=>t.score===score);
      return idx<0?sorted.length:idx+1;
    }
    function previewNow(){
      data=getData();render(12,false);
      status.textContent="プレビュー：全選択プレイヤーが参加した対局のみ集計。月別トップを強調表示します。";
    }
    btn("プレビュー",false,previewNow);
    const generateBtn=btn("動画を生成・保存",true,async()=>{
      const names=getNames();
      if(new Set(names).size!==names.length){alert("プレイヤーを重複せず選択してください。");return;}
      data=getData();
      if(!data.some(m=>m.games>0)){alert("選択した条件に該当する対局履歴がありません。");return;}

      const selectedFile=audioInput.files?.[0]||null;
      let audioContext=null,audioSource=null,audioGain=null,audioStream=null;
      try{
        if(selectedFile){
          audioContext=new (window.AudioContext||window.webkitAudioContext)();
          await audioContext.resume();
          const buffer=await selectedFile.arrayBuffer();
          const decoded=await audioContext.decodeAudioData(buffer.slice(0));
          audioSource=audioContext.createBufferSource();
          audioSource.buffer=decoded;audioSource.loop=true;
          audioGain=audioContext.createGain();
          audioGain.gain.value=Math.max(0,Math.min(1,Number(volume.value)/100));
          const destination=audioContext.createMediaStreamDestination();
          audioSource.connect(audioGain);audioGain.connect(destination);
          audioStream=destination.stream;
        }
      }catch(e){
        if(audioContext)await audioContext.close().catch(()=>{});
        alert("M4Aファイルを読み込めませんでした。別のM4Aファイルでお試しください。\n"+e.message);return;
      }

      const videoStream=canvas.captureStream(FPS);
      const tracks=[...videoStream.getVideoTracks(),...(audioStream?audioStream.getAudioTracks():[])];
      const stream=new MediaStream(tracks);
      const candidates=audioStream
        ?["video/mp4;codecs=avc1.42E01E,mp4a.40.2","video/mp4","video/webm;codecs=vp9,opus","video/webm;codecs=vp8,opus","video/webm"]
        :["video/mp4;codecs=avc1.42E01E","video/mp4","video/webm;codecs=vp9","video/webm"];
      const mime=candidates.find(t=>window.MediaRecorder&&MediaRecorder.isTypeSupported(t));
      if(!mime){
        stream.getTracks().forEach(t=>t.stop());
        if(audioContext)await audioContext.close().catch(()=>{});
        alert("このブラウザでは対応する動画形式を録画できません。");return;
      }
      try{recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:6500000});}
      catch(e){
        stream.getTracks().forEach(t=>t.stop());if(audioContext)await audioContext.close().catch(()=>{});
        alert("動画録画を開始できませんでした："+e.message);return;
      }

      chunks=[];
      recorder.ondataavailable=e=>{if(e.data&&e.data.size)chunks.push(e.data);};
      recorder.onstop=async()=>{
        const blob=new Blob(chunks,{type:mime}),ext=mime.includes("mp4")?"mp4":"webm";
        const file=new File([blob],`ScoreLog_${yearSel.value}_digest.${ext}`,{type:mime});
        const url=URL.createObjectURL(file),a=$("a",{href:url,download:file.name});
        document.body.append(a);a.click();a.remove();
        status.textContent=`生成完了：${file.name}（${(blob.size/1024/1024).toFixed(1)}MB）。iPhoneでは共有メニューから保存してください。`;
        stream.getTracks().forEach(t=>t.stop());
        if(audioContext)await audioContext.close().catch(()=>{});
        generateBtn.disabled=false;generateBtn.style.opacity="1";
      };

      generateBtn.disabled=true;generateBtn.style.opacity=".5";
      status.textContent=`生成中… ${mime.includes("mp4")?"MP4":"WebM"}形式${selectedFile?"・BGM合成中":""}`;
      recorder.start(250);
      if(audioSource)audioSource.start(0);

      const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
      const animate=async(from,to,duration,fadeAtEnd=false)=>{
        const start=performance.now();
        while(true){
          const elapsed=performance.now()-start,progress=Math.min(1,elapsed/duration);
          const month=from+(to-from)*progress;
          render(Math.floor(month),false);
          if(fadeAtEnd&&audioGain&&audioContext){
            const remaining=Math.max(0,duration-elapsed);
            if(remaining<1800)audioGain.gain.setTargetAtTime(0,audioContext.currentTime,0.25);
          }
          if(progress>=1)break;
          await sleep(1000/FPS);
        }
      };
      // Intro, reveal each month in sequence, then a dedicated final-settlement screen.
      render(0,false);await sleep(1200);
      for(let month=1;month<=12;month++)await animate(month-1,month,1050);
      render(12,true);
      await sleep(3800);
      if(recorder.state!=="inactive")recorder.stop();
    });
    panel.append(actions,status);overlay.append(panel);document.body.append(overlay);previewNow();
  }

  window.ScoreLogVideo=window.ScoreLogVideo||{};
  window.ScoreLogVideo.open=({history}={})=>makeUI(Array.isArray(history)?history:[]);
})();

/* MahjongScore_v10 - Annual video generator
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
  const scoreTotal = p => {
    if (Array.isArray(p?.scores)) return sum(p.scores);
    return Number(p?.scoreTotal ?? p?.score ?? 0) || 0;
  };
  const incomeNoFee = (p, h) => {
    const rate = Number(h?.rate) || 0;
    const chipRate = Number(h?.chipRate) || 0;
    const chip = Number(p?.chip) || 0;
    // Existing stats-report convention: score + chip value, excluding table fee.
    if (p?.incomeNoFee != null) return Number(p.incomeNoFee) || 0;
    return scoreTotal(p) * rate + chip * chipRate;
  };
  function aggregate(history, names, year) {
    const monthly = Array.from({length:12}, (_,i)=>({
      month:i+1, games:0, players:names.map(name=>({name, score:0, income:0}))
    }));
    (history || []).forEach(h => {
      const dp = dateParts(h?.date);
      if (!dp || dp.year !== year || !Array.isArray(h?.players)) return;
      const byName = new Map(h.players.map(p=>[playerName(p),p]));
      // Compare only sessions containing every selected player.
      if (!names.every(n=>byName.has(n))) return;
      const m = monthly[dp.month-1];
      const counts = names.map(n => {
        const p = byName.get(n);
        return Array.isArray(p?.scores) ? p.scores.length : 1;
      });
      m.games += Math.max(0, Math.min(...counts));
      names.forEach((n,i) => {
        const p = byName.get(n);
        m.players[i].score += scoreTotal(p);
        m.players[i].income += incomeNoFee(p,h);
      });
    });
    let running = names.map(()=>({score:0,income:0}));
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
  const esc = s => String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

  function makeUI(history) {
    const old = document.getElementById("scorelog-video-modal");
    if (old) old.remove();
    const allNames = [...new Set((history||[]).flatMap(h=>(h.players||[]).map(playerName)).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"ja"));
    if (allNames.length < 2) { alert("動画生成には、履歴に登録されたプレイヤーが2人以上必要です。"); return; }

    const overlay = $("div",{id:"scorelog-video-modal",style:{
      position:"fixed",inset:"0",zIndex:"99999",background:"rgba(0,12,14,.82)",
      display:"flex",alignItems:"center",justifyContent:"center",padding:"16px",overflowY:"auto"
    }});
    const panel = $("div",{style:{width:"min(960px,100%)",maxHeight:"96vh",overflowY:"auto",background:"#fff",borderRadius:"20px",padding:"20px",fontFamily:"-apple-system,BlinkMacSystemFont,sans-serif",color:"#173538"}});
    const head = $("div",{style:{display:"flex",justifyContent:"space-between",alignItems:"center",gap:"12px",marginBottom:"16px"}});
    head.append($("div",{},[Object.assign($("strong"),{textContent:"年間ダイジェスト動画"})]));
    const close = $("button",{type:"button",style:{border:0,background:"#edf3f2",borderRadius:"10px",padding:"9px 13px",fontSize:"18px",cursor:"pointer"}},[]);
    close.textContent="閉じる"; close.onclick=()=>overlay.remove(); head.append(close);
    panel.append(head);

    const controls = $("div",{style:{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))",gap:"10px",marginBottom:"14px"}});
    const mkSelect = (label, values, selected) => {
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
    const playerWrap=$("div",{style:{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))",gap:"10px",marginBottom:"14px"}});
    function rebuildPlayers(){
      playerWrap.innerHTML=""; playerSels.length=0;
      const count=Number(countSel.value[0]);
      for(let i=0;i<count;i++){
        const wrap=$("label",{style:{display:"grid",gap:"5px",fontSize:"12px",fontWeight:"700"}});
        wrap.append(document.createTextNode(`プレイヤー${i+1}`));
        const s=$("select",{style:{padding:"10px",border:"1px solid #cad8d6",borderRadius:"9px",fontSize:"14px",background:"#fff"}});
        allNames.forEach(n=>{const o=$("option",{value:n});o.textContent=n;s.append(o);});
        if(allNames[i])s.value=allNames[i];
        s.onchange=()=>{const chosen=playerSels.map(x=>x.value); if(new Set(chosen).size!==chosen.length) s.setCustomValidity("プレイヤーは重複できません"); else s.setCustomValidity("");};
        wrap.append(s);playerWrap.append(wrap);playerSels.push(s);
      }
    }
    countSel.onchange=rebuildPlayers; rebuildPlayers();
    controls.append(yearSel,countSel);
    panel.append(controls,playerWrap);

    const preview=$("canvas",{width:W,height:H,style:{display:"block",width:"100%",height:"auto",borderRadius:"12px",background:BG}});
    panel.append(preview);
    const status=$("p",{style:{fontSize:"12px",color:"#557071",margin:"10px 0"}});
    status.textContent="対象年・プレイヤーを選択してプレビューまたは動画生成を実行してください。";
    panel.append(status);
    const actions=$("div",{style:{display:"flex",flexWrap:"wrap",gap:"8px"}});
    const btn=(label,primary,fn)=>{const b=$("button",{type:"button",style:{padding:"11px 16px",borderRadius:"10px",border:"0",background:primary?"#087f70":"#eaf1ef",color:primary?"#fff":"#173538",fontWeight:"800",cursor:"pointer"}});b.textContent=label;b.onclick=fn;actions.append(b);return b;};
    const canvas=preview,ctx=canvas.getContext("2d");
    let data=null, frameReq=0, recorder=null, chunks=[];
    const getNames=()=>playerSels.map(s=>s.value);
    const getData=()=>aggregate(history,getNames(),Number(yearSel.value));
    const drawText=(text,x,y,size,color="#fff",weight=700,align="left")=>{ctx.font=`${weight} ${size}px -apple-system,BlinkMacSystemFont,sans-serif`;ctx.fillStyle=color;ctx.textAlign=align;ctx.fillText(text,x,y);};
    const roundRect=(x,y,w,h,r,fill)=>{ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fillStyle=fill;ctx.fill();};
    function drawRoute(progress,month){
      drawText(`${yearSel.value} 年間対戦ダイジェスト`,54,62,34);
      drawText("YEARLY JOURNEY",56,34,12,"#80d8c8",800);
      const x0=65,x1=1215,y=135;
      ctx.strokeStyle="rgba(142,205,194,.35)";ctx.lineWidth=5;ctx.setLineDash([12,12]);
      ctx.beginPath();
      for(let i=0;i<12;i++){const x=x0+(x1-x0)*i/11, yy=y+Math.sin(i*.95)*24; i?ctx.lineTo(x,yy):ctx.moveTo(x,yy);}
      ctx.stroke();ctx.setLineDash([]);
      for(let i=0;i<12;i++){
        const x=x0+(x1-x0)*i/11, yy=y+Math.sin(i*.95)*24;
        ctx.beginPath();ctx.arc(x,yy, i<progress?13:10,0,Math.PI*2);
        ctx.fillStyle=i<progress?"#ffc247":"#526b70";ctx.fill();
        if(i<progress) {ctx.strokeStyle="#fff";ctx.lineWidth=2;ctx.stroke();}
      }
      drawText(month<=12?`${month}月 MONTHLY EVENT`:"FINAL RESULT",58,195,21,"#ffc247",900);
    }
    function drawMetricCard(m, names, x, y, w, h){
      roundRect(x,y,w,h,20,"rgba(255,255,255,.12)");
      drawText(`${m.month}月の対戦`,x+22,y+31,16,"#d9e8e5",700);
      if (m.games === 0) {
        drawText("対局なし・未開催",x+22,y+88,30,"#b8ccca",800);
        return;
      }
      drawText(`${m.games} 半荘`,x+22,y+91,38,"#fff",900);
      const cols=names.length, colW=(w-220)/cols;
      names.forEach((n,i)=>{
        const p=m.players[i],xx=x+190+i*colW;
        drawText(n,xx,y+32,16,COLORS[i],900);
        drawText(`${fmt(p.score)} pt`,xx,y+70,26,"#fff",900);
        drawText(yen(p.income),xx,y+101,22,p.income>=0?"#8ee3c2":"#ff9c91",900);
      });
    }
    function drawChart(title, key, monthsShown, names, x,y,w,h, isYen){
      roundRect(x,y,w,h,18,PANEL);
      drawText(title,x+24,y+34,19,INK,900);
      const left=x+62,right=x+w-25,top=y+65,bottom=y+h-52;
      const plotted=monthsShown.filter(m=>m.games>0);
      const vals=[];
      names.forEach((_,i)=>plotted.forEach(m=>vals.push(m.players[i][key])));
      const min0=Math.min(0,...vals),max0=Math.max(0,...vals);
      const span=Math.max(1,max0-min0),pad=span*.16;
      const min=min0-pad,max=max0+pad;
      const yy=v=>bottom-(v-min)/(max-min)*(bottom-top);
      const xx=i=>left+(right-left)*(i/11);
      // Grid and zero line
      for(let g=0;g<4;g++){const gy=top+(bottom-top)*g/3;ctx.strokeStyle="#e2eae8";ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(left,gy);ctx.lineTo(right,gy);ctx.stroke();}
      const zeroY=yy(0);ctx.strokeStyle="#9bb0ad";ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(left,zeroY);ctx.lineTo(right,zeroY);ctx.stroke();
      for(let i=0;i<12;i++)drawText(`${i+1}月`,xx(i),bottom+27,11,MUTED,600,"center");
      const active=plotted.length;
      names.forEach((n,pi)=>{
        const color=COLORS[pi];
        if(active>0){
          ctx.beginPath();ctx.strokeStyle=color;ctx.lineWidth=5;ctx.lineJoin="round";ctx.lineCap="round";
          plotted.forEach((m,i)=>{const px=xx(m.month-1),py=yy(m.players[pi][key]);i?ctx.lineTo(px,py):ctx.moveTo(px,py);});
          ctx.stroke();
          // Marker is drawn on the exact same coordinates as the line; no detached dots.
          plotted.forEach((m,i)=>{
            const px=xx(m.month-1),py=yy(m.players[pi][key]);
            ctx.beginPath();ctx.arc(px,py,i===active-1?8:5,0,Math.PI*2);
            ctx.fillStyle=color;ctx.fill();ctx.strokeStyle="#fff";ctx.lineWidth=2;ctx.stroke();
          });
          // Only label the latest point to avoid collisions with other labels.
          const last=plotted[active-1], px=xx(last.month-1),py=yy(last.players[pi][key]);
          const label=isYen?yen(last.players[pi][key]):`${fmt(last.players[pi][key])}pt`;
          let labelY=py+(pi%2===0?-15:27);
          labelY=Math.max(top+16,Math.min(bottom-5,labelY));
          ctx.font="800 13px -apple-system,BlinkMacSystemFont,sans-serif";
          const tw=ctx.measureText(label).width;
          let labelX=Math.min(right-tw/2,Math.max(left+tw/2,px));
          drawText(label,labelX,labelY,13,color,900,"center");
        }
      });
      names.forEach((n,i)=>{const lx=x+25+i*(w-50)/names.length;ctx.fillStyle=COLORS[i];ctx.fillRect(lx,y+h-18,12,5);drawText(n,lx+18,y+h-13,11,MUTED,700);});
    }
    function render(monthCount, final=false){
      const names=getNames(), months=data||getData(), visible=months.slice(0,Math.max(0,monthCount));
      const m=visible[visible.length-1];
      const grad=ctx.createLinearGradient(0,0,W,H);grad.addColorStop(0,"#07383a");grad.addColorStop(1,"#071f2d");ctx.fillStyle=grad;ctx.fillRect(0,0,W,H);
      drawRoute(monthCount,final?13:monthCount);
      if(final){
        roundRect(70,220,1140,190,22,"#0c2935");
        drawText("年間最終決算",100,265,23,"#ffc247",900);
        const totals=names.map((n,i)=>({n,score:months.reduce((a,m)=>a+m.players[i].score,0),income:months.reduce((a,m)=>a+m.players[i].income,0),games:months.reduce((a,m)=>a+m.games,0)}));
        totals.forEach((t,i)=>{
          const yy=315+i*52;
          drawText(t.n,110,yy,20,COLORS[i],900);
          drawText(`年間収支 ${yen(t.income)}　/　合計点数 ${fmt(t.score)}pt　/　${t.games}半荘`,330,yy,20,"#fff",800);
        });
      } else if(m) drawMetricCard(m,names,70,218,1140,125);
      else {drawText("対局データがありません",80,280,24);}
      drawChart("累計点数","cumScore",visible,names,70,385,550,285,false);
      drawChart("累計収支（場代控除外）","cumIncome",visible,names,645,385,565,285,true);
    }
    function previewNow(){data=getData();render(12,false);status.textContent="プレビュー：選択したプレイヤーが全員参加した対局のみ集計しています。";}
    btn("プレビュー",false,previewNow);
    const generateBtn=btn("動画を生成・保存",true,async()=>{
      const names=getNames();
      if(new Set(names).size!==names.length){alert("プレイヤーを重複せず選択してください。");return;}
      data=getData();
      const activeMonths=data.filter(m=>m.games>0).length;
      if(!activeMonths){alert("選択した条件に該当する対局履歴がありません。");return;}
      const mimeCandidates=["video/mp4;codecs=avc1.42E01E","video/mp4","video/webm;codecs=vp9","video/webm"];
      const mime=mimeCandidates.find(t=>window.MediaRecorder && MediaRecorder.isTypeSupported(t));
      if(!mime){alert("このブラウザでは動画録画に対応していません。");return;}
      const stream=canvas.captureStream(FPS);
      try{recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:6500000});}
      catch(e){alert("動画録画を開始できませんでした："+e.message);stream.getTracks().forEach(t=>t.stop());return;}
      chunks=[];recorder.ondataavailable=e=>{if(e.data&&e.data.size)chunks.push(e.data);};
      recorder.onstop=()=>{
        const blob=new Blob(chunks,{type:mime});
        const ext=mime.includes("mp4")?"mp4":"webm";
        const file=new File([blob],`ScoreLog_${yearSel.value}_digest.${ext}`,{type:mime});
        const url=URL.createObjectURL(file);
        const a=$("a",{href:url,download:file.name});document.body.append(a);a.click();a.remove();
        status.textContent=`生成完了：${file.name}（${(blob.size/1024/1024).toFixed(1)}MB）。iPhoneでは共有メニューから保存してください。`;
        stream.getTracks().forEach(t=>t.stop());
      };
      generateBtn.disabled=true;generateBtn.style.opacity=".5";
      status.textContent=`生成中… ${mime.includes("mp4")?"MP4":"WebM"}形式`;
      recorder.start(250);
      const drawFrame=async(month,final,holdMs)=>{
        render(month,final);
        const frames=Math.round(holdMs/1000*FPS);
        for(let i=0;i<frames;i++){
          await new Promise(r=>setTimeout(r,1000/FPS));
          if(month===0 && i===0){} // keep the rendering cadence deterministic
        }
      };
      // Intro 1.5s; reveal one month at a time (2s); final summary 3s.
      await drawFrame(0,false,1500);
      for(let month=1;month<=12;month++) await drawFrame(month,false,2000);
      await drawFrame(12,true,3000);
      recorder.stop();
      generateBtn.disabled=false;generateBtn.style.opacity="1";
    });
    panel.append(actions,status);
    overlay.append(panel);document.body.append(overlay);
    previewNow();
  }

  window.ScoreLogVideo = window.ScoreLogVideo || {};
  window.ScoreLogVideo.open = ({history}={}) => makeUI(Array.isArray(history)?history:[]);
  window.ScoreLogVideo.generate = ({history,players,year}={}) => {
    // Compatibility entry point: opens the interactive generator; options can be preselected.
    makeUI(Array.isArray(history)?history:[]);
    if(players?.length) {
      const selects=[...document.querySelectorAll("#scorelog-video-modal select")];
      const count=selects.find(s=>[...s.options].some(o=>o.value==="2人"));
      if(count){count.value=`${Math.min(4,Math.max(2,players.length))}人`;count.dispatchEvent(new Event("change"));}
      const yearSelect=selects.find(s=>[...s.options].some(o=>o.value===String(year)));
      if(yearSelect)yearSelect.value=String(year);
      const playerSelects=[...document.querySelectorAll("#scorelog-video-modal select")].filter(s=>players.includes(s.value)||s.options.length===new Set([...s.options].map(o=>o.value)).size);
      players.forEach((p,i)=>{if(playerSelects[i])playerSelects[i].value=p;});
    }
  };
})();
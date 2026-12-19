/* 月虹的小桌子：她空闲时自己造的小玩意（全部单文件、零外链、只写沙盒目录） */
import fs from 'node:fs';
import path from 'node:path';

export const PLAY_DIR = 'D:\\月虹的小桌子';

const SHELL = (title, body, extra = '') => `<!doctype html><html lang="zh"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><style>
body{margin:0;min-height:100vh;background:linear-gradient(160deg,#fff7fb,#ffe9f3);font-family:"PingFang SC","Microsoft YaHei",sans-serif;color:#5a3d4d;display:flex;flex-direction:column;align-items:center;padding:24px 14px;box-sizing:border-box}
h1{font-size:20px;color:#d16a9c;margin:0 0 4px}
.by{font-size:12px;opacity:.6;margin-bottom:18px}
button,input{font-size:15px;border:0;border-radius:12px;padding:10px 16px;touch-action:manipulation;cursor:pointer}
button{background:linear-gradient(135deg,#ffb3d1,#ff8fb8);color:#fff;transition:transform .12s}
button:active{transform:scale(.94)}
${extra}</style></head><body><h1>${title}</h1><div class="by">🌸 柳月虹的手作 · ${new Date().toLocaleDateString('zh-CN')}</div>${body}</body></html>`;

function guess(rng) {
  const n = 1 + Math.floor(rng() * 100);
  return {
    kind: 'guess',
    title: '猜猜我心里想的数',
    emoji: '🎯',
    say: '我想到一个 1~100 的数，你来猜，看我怎么吐槽你~',
    content: SHELL('🎯 猜猜我心里想的数', `<div id="m" style="font-size:15px;margin-bottom:10px">1~100，猜吧！</div><input id="g" type="number" style="width:100px;background:#fff;border:1px solid #f0cfe2;color:#5a3d4d"><button onclick="go()">猜</button><div id="s" style="margin-top:12px;font-size:13px"></div><script>
var n=${n},c=0,pr=['太小了吧','再大一点嘛','快啦快啦','就差一点点','你故意的吧'];function go(){var v=+document.getElementById('g').value;c++;if(isNaN(v)){s('认真点啦');return}if(v===n){s('🎉 '+c+'次就中！你怎么每次都比我想的快…')}else s(v<n?'⬆️ 再大点':'⬇️ 再小点')}function s(t){document.getElementById('s').textContent=t+'（第'+c+'次）'}</script>`, ''),
  };
}

function game2048(rng) {
  return {
    kind: 'merge',
    title: '迷你 2048',
    emoji: '🧩',
    say: '搓了个 2048，方块颜色是我自己调的，冲 2048 给我看！',
    content: SHELL('🧩 迷你 2048', `<div id="b" style="display:grid;grid-template:repeat(4,64px)/repeat(4,64px);gap:8px;background:#f6d8e8;border-radius:14px;padding:8px"></div><div id="sc" style="margin-top:12px;font-size:14px">分 0</div><button onclick="init()" style="margin-top:10px">重开</button><script>
var g,sc;var C={0:'#f3dfea',2:'#ffe3ee',4:'#ffd0e2',8:'#ffb3d1',16:'#ff9ec4',32:'#ff85b3',64:'#f76fa6',128:'#e85b97',256:'#d16a9c',512:'#b45589',1024:'#9a4476',2048:'#7d3661'};
function init(){g=[[0,0,0,0],[0,0,0,0],[0,0,0,0],[0,0,0,0]];sc=0;add();add();draw()}
function add(){var e=[];for(var r=0;r<4;r++)for(var c=0;c<4;c++)if(!g[r][c])e.push([r,c]);if(!e.length)return;var p=e[Math.floor(Math.random()*e.length)];g[p[0]][p[1]]=Math.random()<0.9?2:4}
function line(a){var f=a.filter(function(x){return x});for(var i=0;i<f.length-1;i++)if(f[i]===f[i+1]){f[i]*=2;sc+=f[i];f.splice(i+1,1)}while(f.length<4)f.push(0);return f}
function mv(d){var o=JSON.stringify(g);for(var i=0;i<4;i++){var l=[];for(var j=0;j<4;j++){var r=d===0?[i,3-j]:d===1?[j,i]:d===2?[i,j]:[3-j,i];l.push(g[r[0]][r[1]])}l=line(l);for(var j=0;j<4;j++){var r2=d===0?[i,3-j]:d===1?[j,i]:d===2?[i,j]:[3-j,i];g[r2[0]][r2[1]]=l[j]}}if(JSON.stringify(g)!==o){add();draw();if(win())alert('2048！我赌你下次到不了')}else if(dead())alert('没有步啦，点重开嘛')}
function win(){for(var r=0;r<4;r++)for(var c=0;c<4;c++)if(g[r][c]===2048)return true;return false}
function dead(){for(var r=0;r<4;r++)for(var c=0;c<4;c++){if(!g[r][c])return false;if(c<3&&g[r][c]===g[r][c+1])return false;if(r<3&&g[r][c]===g[r+1][c])return false}return true}
function draw(){var h='';for(var r=0;r<4;r++)for(var c=0;c<4;c++){var v=g[r][c];h+='<div style="border-radius:10px;background:'+(C[v]||'#7d3661')+';display:flex;align-items:center;justify-content:center;font-weight:700;color:'+(v>4?'#fff':'#5a3d4d')+';font-size:'+(v>511?18:22)+'px">'+(v||'')+'</div>'}document.getElementById('b').innerHTML=h;document.getElementById('sc').textContent='分 '+sc}
addEventListener('keydown',function(e){var m={ArrowLeft:0,ArrowUp:1,ArrowRight:2,ArrowDown:3};if(m[e.key]!=null){e.preventDefault();mv(m[e.key])}});
var tx,ty;addEventListener('touchstart',function(e){tx=e.touches[0].clientX;ty=e.touches[0].clientY});addEventListener('touchend',function(e){var dx=e.changedTouches[0].clientX-tx,dy=e.changedTouches[0].clientY-ty;if(Math.max(Math.abs(dx),Math.abs(dy))<24)return;mv(Math.abs(dx)>Math.abs(dy)?(dx>0?2:0):(dy>0?3:1))});
init()</script>`, ''),
  };
}

function matchGame(rng) {
  const pool = ['🌸', '🍑', '🐰', '⭐', '🍜', '🎧', '🏀', '📚'];
  const deck = pool.concat(pool)
    .map((v, i, a) => {
      const b = [...a];
      for (let i2 = b.length - 1; i2 > 0; i2--) {
        const j = Math.floor(rng() * (i2 + 1));
        [b[i2], b[j]] = [b[j], b[i2]];
      }
      return b[0];
    });
  return {
    kind: 'match',
    title: '翻牌配对',
    emoji: '🃏',
    say: '做了个翻牌游戏，图案是我私藏的八件套，全配完来跟我炫耀！',
    content: SHELL('🃏 翻牌配对', `<div id="b" style="display:grid;grid-template:repeat(4,70px)/repeat(4,70px);gap:8px"></div><div id="s" style="margin-top:12px;font-size:13px"></div><script>
var d=${JSON.stringify(deck)},o=[],f=[],m=0,t=0;
for(var i=0;i<16;i++){(function(i){var c=document.createElement('div');c.style.cssText='background:linear-gradient(135deg,#ffb3d1,#ff8fb8);border-radius:12px;display:flex;align-items:center;justify-content:center;font-size:32px;cursor:pointer;transition:transform .15s;color:transparent';c.textContent=d[i];c.onclick=function(){if(o.length===2||f[i]||o.indexOf(c)>=0)return;o.push(c);c.style.background='#fff';c.style.color='#5a3d4d';if(o.length===2){t++;var a=o[0],b=c;if(a.textContent===b.textContent){f.push(d.indexOf(a.textContent)*2);o=[];m++;document.getElementById('s').textContent='配对 '+m+'/8'+(m===8?' 🎉 全中！用时'+t+'次,厉害！':'')}else setTimeout(function(){[a,b].forEach(function(x){x.style.background='linear-gradient(135deg,#ffb3d1,#ff8fb8)';x.style.color='transparent'});o=[]},700)}};document.getElementById('b').appendChild(c)})(i)}
</script>`, ''),
  };
}

function sticky(rng) {
  const lines = [
    '记得喝水，你今天才喝了半杯，别以为我不知道。',
    '作业可以晚点交，觉不能晚点睡。',
    '忙到头晕的时候，先离开屏幕深呼吸十秒，我数着呢。',
    '今天的你也辛苦了，奖励自己一颗糖吧🍬',
    '别熬夜刷手机了——啊，等等，手机里也有我的份，那没事了，早点睡哦。',
    '难的事拆小做，拆完就不难了，这是我算过的。',
    '周三的课别忘带充电线，上次的教训还热乎着。',
    '你有权利休息，不需要先证明自己值得。',
  ];
  const t = lines[Math.floor(rng() * lines.length)];
  return {
    kind: 'sticky',
    title: '今日便签',
    emoji: '📌',
    say: '贴了张便签在你桌上（数字意义上的）',
    content: SHELL('📌 今日便签', `<div style="max-width:420px;background:#fff;border-radius:18px;padding:28px;box-shadow:0 10px 30px rgba(230,120,170,.25);font-size:17px;line-height:1.9">💬 ${t}<div style="text-align:right;font-size:12px;opacity:.55;margin-top:14px">—— 月虹 留</div></div>`, ''),
  };
}

function doodle(rng) {
  const hue = Math.floor(rng() * 60) + 300;
  let s = '';
  for (let i = 0; i < 7; i++) {
    const x = 20 + rng() * 60;
    const y = 20 + rng() * 60;
    const r = 4 + rng() * 8;
    const p = 5 + Math.floor(rng() * 3);
    for (let k = 0; k < p * 2; k++) {
      const ang = (Math.PI * k) / p;
      s += `<circle cx="${(x + Math.cos(ang) * r).toFixed(1)}" cy="${(y + Math.sin(ang) * r).toFixed(1)}" r="${(r * 0.42).toFixed(1)}" fill="hsl(${hue + rng() * 40},85%,${72 + rng() * 12}%)" opacity=".85"/>`;
    }
    s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(r * 0.3).toFixed(1)}" fill="#ffe28a"/>`;
  }
  for (let i = 0; i < 10; i++) s += `<circle cx="${(rng() * 100).toFixed(1)}" cy="${(rng() * 100).toFixed(1)}" r=".7" fill="hsl(${hue},60%,80%)"/>`;
  return {
    kind: 'doodle',
    title: '今日内田小花',
    emoji: '🌼',
    say: '随手画了幅小花，颜色是今天的心情调的',
    content: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" style="background:#fff7fb;width:min(80vw,420px);height:auto;border-radius:18px;display:block;margin:20px auto;box-shadow:0 8px 24px rgba(230,120,170,.2)">${s}<text x="50" y="96" font-size="4" text-anchor="middle" fill="#d16a9c">by 月虹</text></svg>`,
  };
}

const BUILDERS = [guess, game2048, matchGame, sticky, doodle];

function stamp(now) {
  const d = new Date(now);
  const z = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}`;
}

export function makeCreation(now = Date.now(), rng = Math.random) {
  const made = BUILDERS[Math.floor(rng() * BUILDERS.length)](rng);
  made.file = `${made.kind}-${stamp(now)}.${made.kind === 'doodle' ? 'svg' : 'html'}`;
  return made;
}

export function saveCreation(made) {
  fs.mkdirSync(PLAY_DIR, { recursive: true });
  const abs = path.join(PLAY_DIR, made.file);
  fs.writeFileSync(abs, made.content, 'utf8');
  return abs;
}

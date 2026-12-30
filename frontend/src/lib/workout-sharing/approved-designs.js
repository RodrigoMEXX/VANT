// Approved Codex artwork: source VANT-Studio-Lote-06-Ajuste.html, 2026-12-29.
// Only explicitly approved IDs with a real-data contract are exposed. No sample metrics,
// reference images or user snapshots are bundled. Drawing functions retain source geometry.
const paperWhite = '#fffdf6'
const weekdayLabels = { lunes:'LU',martes:'MA',miércoles:'MI',jueves:'JU',viernes:'VI',sábado:'SÁ',domingo:'DO', monday:'MO',tuesday:'TU',wednesday:'WE',thursday:'TH',friday:'FR',saturday:'SA',sunday:'SU' }
const isEs = locale => locale.startsWith('es')
export const APPROVED_DIMENSIONS = Object.freeze({V10:[340,108],V14:[217,236],V17:[330,176],V21:[272,250],V25:[388,105],V26:[358,164],V27:[320,204]})
export function approvedSession(model, options = {}) {
  const metric = id => model.metrics.find(m=>m.id===id)?.value || ''
  const start = model.startAt == null ? null : new Date(model.startAt)
  return {locale:model.locale, discipline:model.title, day:model.weekday, startTime:start ? [String(start.getHours()).padStart(2,'0'),String(start.getMinutes()).padStart(2,'0')].join(':') : '',
    displayedStart:model.startTime, distanceLabel:metric('distance'), paceLabel:metric('pace'), timeLabel:metric('duration'),
    longDate:model.day ? model.day.slice(8,10) : '', tapeNote:options.note?.trim() || (isEs(model.locale) ? 'Hoy salí' : 'I went out')}
}

function lettering(ctx, value, x, y, {font, color, align='left', max=undefined}) {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    if (max == null) ctx.fillText(value, x, y); else ctx.fillText(value, x, y, max);
}

function outline(ctx, path, stroke, lineWidth) {
    ctx.strokeStyle=stroke;
    ctx.lineWidth=lineWidth;
    ctx.lineCap='round';
    ctx.lineJoin='round';
    ctx.stroke(new Path2D(path));
}

function box(ctx, x, y, w, h, radius, fill, stroke = null) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    if (fill) {
        ctx.fillStyle = fill;
        ctx.fill();
    }
    if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.stroke();
    }
}

function gradient(ctx, x0, y0, x1, y1, stops) {
    const ramp = ctx.createLinearGradient(x0, y0, x1, y1);
    for (const [position, color] of stops) ramp.addColorStop(position, color);
    return ramp;
}

function dot(ctx, x,y,r,color){
    ctx.beginPath();
    ctx.arc(x,y,r,0,2*Math.PI);
    ctx.fillStyle=color;
    ctx.fill();
}

function marker(ctx, value, x, y, width, height, align='left') {
    const step = ch => ' .:/'.includes(ch) ? 9 : 20;
    const letters = [...value];
    const natural = letters.reduce((total,ch) => total+step(ch),0);
    const sx = Math.min(height/24, width/natural);
    ctx.save();
    ctx.translate(align==='right' ? x-natural*sx : x,y);
    ctx.scale(sx,height/24);
    ctx.lineCap='round';
    ctx.lineJoin='round';
    ctx.lineWidth=2.6;
    ctx.strokeStyle='#1f2830';
    letters.forEach((ch,index) => {
        if (markerLetters[ch]) {
            ctx.save();
            ctx.rotate(Math.sin(index*2)*.05);
            ctx.stroke(new Path2D(markerLetters[ch]));
            ctx.restore();
        }
        ctx.translate(step(ch),0);
    });
    ctx.restore();
}

function digitTape(value) {
    const face=new Path2D();
    let width=0;
    for (const ch of value) {
        if (segmentPatterns[ch]) {
            for (const segment of segmentPatterns[ch]) {
                face.addPath(new Path2D(segments[segment]),new DOMMatrix().translate(width,0));
            }
            width+=31;
        } else if (ch === ':') {
            face.roundRect(width+2,14,6,6,1);
            face.roundRect(width+2,32,6,6,1);
            width+=12;
        } else if(ch === '.') {
            face.roundRect(width+2,43,6,6,1);
            width+=12;
        }
    }
    return {face,width:Math.max(1,width-2)};
}

function drawCronoWordmark(ctx){
    ctx.save();
    ctx.translate(47,55);
    ctx.scale(.91,.98);
    ctx.fillStyle='#f4f5ef';
    for(const letter of [0,1,2,3,2]){
        ctx.fill(new Path2D(cronoWordmark[letter]),'evenodd');
        ctx.translate(21,0);
    }
    ctx.restore();
}

function enMarcha(ctx, session){
    const plate=new Path2D('M27 7H313Q335 7 335 29V82Q335 102 313 102H27Q5 102 5 82V29Q5 7 27 7Z');
    ctx.fillStyle='#111414';
    ctx.fill(plate);
    ctx.strokeStyle='#454e49';
    ctx.lineWidth=1.5;
    ctx.stroke(plate);
    const [hour,minute]=session.startTime.split(':').map(Number);
    const time=(hour%12||12)+':'+String(minute).padStart(2,'0');
    const meridiem=hour>=12?(isEs(session.locale)?'P. M.':'PM'):(isEs(session.locale)?'A. M.':'AM');
    const clockFace='250 51px -apple-system, BlinkMacSystemFont, system-ui, sans-serif';
    lettering(ctx,time,23,61,{font:clockFace,color:paperWhite});
    const after=29+ctx.measureText(time).width;
    lettering(ctx,meridiem,after,60,{font:'600 12px system-ui',color:'#c9d1c9'});
    lettering(ctx,session.discipline+' · '+session.distanceLabel,26,83,
        {font:'500 12px system-ui',color:'#a7b7ad',max:217});
    box(ctx,267,41,50,27,13.5,'#34C759');
    box(ctx,292,43,23,23,11.5,'#fff');
}

function periodo(ctx, session, light){
    const cx=108.5,cy=103,radius=88;
    const ring=ctx.createConicGradient ? ctx.createConicGradient(-Math.PI/2,cx,cy) : ctx.createLinearGradient(22,15,195,190);
    const stops=light
        ? [[0,'#ad2774'],[.23,'#7721a3'],[.50,'#ab3665'],[.74,'#995005'],[.91,'#af3452'],[1,'#ad2774']]
        : [[0,'#ff6c98'],[.23,'#da62f9'],[.50,'#ed65a5'],[.74,'#ffc56a'],[.91,'#fa814e'],[1,'#ff6c98']];
    for(const [position,color] of stops) ring.addColorStop(position,color);
    ctx.beginPath();
    ctx.arc(cx,cy,radius,0,Math.PI*2);
    ctx.lineWidth=5.2;
    ctx.strokeStyle=ring;
    ctx.stroke();

    lettering(ctx,weekdayLabels[session.day.toLocaleLowerCase(session.locale)]||session.day.slice(0,2).toUpperCase(),
        cx,221,{font:'600 15px system-ui',color:light?'#251e2b':paperWhite,align:'center'});
}

function senalDeRuta(ctx,session){
    const shape=new Path2D('M16 5H303L325 23V153L307 171H17L5 159V17Z');
    ctx.fillStyle='#165647';
    ctx.fill(shape);
    ctx.lineWidth=2;
    ctx.strokeStyle='#0d3229';
    ctx.stroke(shape);
    outline(ctx,'M20 12H300L318 27V149L303 164H20L12 155V21Z','#c8dfc6',1.4);
    for (const [x,y] of [[23,22],[305,152]]) {
        dot(ctx,x,y,2.4,'#102f27');
        dot(ctx,x-.45,y-.6,.8,'#bad4b6');
    }
    outline(ctx,'M36 59V35M26 45L36 35L46 45','#f3f5d9',3.2);
    lettering(ctx,isEs(session.locale)?'Llegada':'Finish',56,56,{font:'700 34px "VANT Hind"',color:'#f3f5d9',max:134});
    lettering(ctx,session.timeLabel,303,54,{font:'700 32px "VANT Hind"',color:'#f3f5d9',align:'right',max:112});
    outline(ctx,'M27 70H303','#b4cfaa',1.35);
    const rows=[
        [isEs(session.locale)?'DISTANCIA':'DISTANCE',session.distanceLabel],
        [isEs(session.locale)?'RITMO MEDIO':'AVG PACE',session.paceLabel]
    ];
    rows.forEach(([label,value],i)=>{
        const y=107+33*i;
        lettering(ctx,label,29,y,{font:'650 14px system-ui',color:'#cee7ca',max:129});
        lettering(ctx,value,301,y+1,{font:'700 24px "VANT Hind"',color:'#f5f8e7',align:'right',max:146});
    });
}

function cronoLCD(ctx,s){
    const drawShape=(geometry,fill,edge,width=1)=>{
        const path=new Path2D(geometry);
        ctx.fillStyle=fill;
        ctx.fill(path);
        if (edge){
            ctx.lineWidth=width;
            ctx.strokeStyle=edge;
            ctx.stroke(path);
        }
    };
    const resin=gradient(ctx,0,14,0,244,[[0,'#5c6265'],[.12,'#3b3e41'],[.30,'#26292b'],
        [.64,'#151719'],[.83,'#303337'],[1,'#16191a']]);
    const band=gradient(ctx,38,0,236,0,[[0,'#1a1b1c'],[.26,'#333536'],[.48,'#373839'],
        [.81,'#292a2b'],[1,'#141516']]);
    // Short moulded ends keep the silhouette legible as a wristwatch at sticker scale.
    for(const y of [2,217]){
        box(ctx,48,y,176,31,[5,5,5,5],band,'#131516');
        for(const offset of [6,13,20]){
            outline(ctx,'M60 '+(y+offset)+'H212','#111314',1.4);
            outline(ctx,'M60 '+(y+offset+1.3)+'H212','#66696b66',.75);
        }
    }
    const steel=gradient(ctx,0,0,12,0,[[0,'#636967'],[.27,'#d4d6d1'],[.63,'#949a97'],[1,'#52585a']]);
    for(const [x,y] of [[4,68],[4,173],[257,173]]) {
        box(ctx,x,y,11,19,2.6,steel,'#232726');
        outline(ctx,'M'+(x+2)+' '+(y+3)+'V'+(y+16),'#fff9',.85);
    }
    const shell='M57 17H215L248 36Q260 44 261 61V187Q260 201 248 211L216 231H56L24 211Q12 202 11 187V61Q11 46 24 36Z';
    drawShape(shell,resin,'#0a0c0c',2.2);
    outline(ctx,'M21 65V60Q21 49 30 43L61 24H211L242 43Q251 49 251 60V66','#aeb2ba6c',1.6);
    outline(ctx,'M18 177V186Q19 198 29 205L58 223H214L243 205Q253 198 254 186V179','#0c0f10',1.5);

    const lens='M59 32H213L241 50Q248 54 248 66V181Q248 192 240 198L213 216H59L32 198Q24 192 24 181V66Q24 55 32 50Z';
    drawShape(lens,gradient(ctx,0,32,0,217,[[0,'#2c3436'],[.27,'#171b1e'],[.75,'#111416'],[1,'#24282b']]),'#08090a',1.5);
    const blue='#3b87b3';
    const blueRule=new Path2D('M61 42H211L237 58V190L211 207H61L35 190V58Z');
    ctx.lineJoin='round';
    ctx.lineWidth=2;
    ctx.strokeStyle=blue;
    ctx.stroke(blueRule);
    outline(ctx,'M44 70V61L65 48H92M180 48H207L228 61V69','#7cbddd',.7);

    drawCronoWordmark(ctx);
    lettering(ctx,'DIGITAL',226,67,{font:'600 9px system-ui',color:'#d9dad7',align:'right'});
    outline(ctx,'M192 72H226','#cb675d',1.55);

    box(ctx,45,78,182,90,4,'#080b0b','#547b90');
    box(ctx,49,82,174,82,2,gradient(ctx,0,82,0,164,[[0,'#788675'],[.09,'#a8b39b'],[.72,'#b5bda2'],[1,'#a0ae96']]));
    outline(ctx,'M50 162H221V84','#dce1ca80',.8);
    const ink='#28352b';
    lettering(ctx,'ST',57,99,{font:'700 10px monospace',color:ink});
    const shortDay=weekdayLabels[s.day.toLocaleLowerCase(s.locale)]||s.day.slice(0,2).toUpperCase();
    lettering(ctx,shortDay+' '+s.longDate.slice(0,2),215,99,{font:'700 10px monospace',color:ink,align:'right'});
    const tape=digitTape(s.timeLabel);
    ctx.save();
    ctx.translate(136,104);
    ctx.scale(Math.min(1.19,154/tape.width),.95);
    ctx.translate(-tape.width/2,0);
    ctx.fillStyle=ink;
    ctx.fill(tape.face);
    ctx.restore();

    lettering(ctx,s.discipline.toUpperCase(),47,189,{font:'700 12px "VANT Hind"',color:'#d77465',max:112});
    lettering(ctx,s.distanceLabel.toLocaleUpperCase(s.locale),225,189,{font:'700 13px "VANT Hind"',color:'#e7d29b',align:'right',max:74});
    outline(ctx,'M117 199H155','#537f9a',1);
}

function marea(ctx,s,light){
    const reading=[...s.timeLabel];
    const widths=reading.map(ch=>ch===':'?23:fosforoNumerals[ch].width);
    const spacing=3.4;
    const total=widths.reduce((a,b)=>a+b,spacing*(reading.length-1));
    const spread=359/total;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0,9,388,43);
    ctx.rect(0,56,388,43);
    ctx.clip();
    ctx.transform(spread,0,-.26,.8,26,13);
    ctx.fillStyle=light?'#08675e':'#5ff1cc';
    const stops=new Path2D();
    stops.roundRect(4,30,15,16,1.25);
    stops.roundRect(4,61,15,16,1.25);
    reading.forEach((ch,i)=>{
        ctx.fill(ch===':'?stops:new Path2D(fosforoNumerals[ch].outline),'evenodd');
        ctx.translate(widths[i]+spacing,0);
    });
    ctx.restore();
}

function cintaDeSesion(ctx,s){
    const white=gradient(ctx,0,0,0,68,[[0,'#fffef3'],[1,'#e2e3d3']]);
    function strip(w,h){
        const shape=new Path2D('M0 0L'+w+' 2L'+(w-2)+' '+(h-4)+'L'+(w-7)+' '+h+'L3 '+(h-1)+'Z');
        ctx.fillStyle=white;
        ctx.fill(shape);
        ctx.lineWidth=.85;
        ctx.strokeStyle='#8b8f7975';
        ctx.stroke(shape);
    }
    ctx.save();
    ctx.translate(63,30);
    ctx.rotate(-.056);
    const note=s.tapeNote||'Hoy salí';
    if(note!=='Hoy salí'){
        const face='600 43px "VANT Codex Caveat"';
        ctx.font=face;
        const tapeWidth=Math.max(156,Math.min(287,Math.ceil(ctx.measureText(note).width+39)));
        ctx.translate((228-tapeWidth)/2,0);
        strip(tapeWidth,60);
        lettering(ctx,note,tapeWidth/2,42,
            {font:face,color:'#205777',align:'center',max:tapeWidth-35});
    }else{
        strip(228,60);
        ctx.save();
        ctx.translate(34,11);
        ctx.scale(1.47,1.19);
        let offset=0;
        for(const [i,ch] of [...'Hoy salí'].entries()){
            if(ch===' '){offset+=11;continue;}
            ctx.save();
            ctx.translate(offset,Math.sin(i*2)*2);
            outline(ctx,noteLetters[ch],'#205777',1.65);
            ctx.restore();
            offset+=({H:22,o:18,y:20,s:17,a:21,l:9,í:9})[ch];
        }
        ctx.restore();
    }
    ctx.restore();
    ctx.save();
    ctx.translate(120,91);
    ctx.rotate(.054);
    strip(116,48);
    marker(ctx,s.timeLabel,12,7,95,30);
    ctx.restore();
}

function pieDeFotoCentrado(ctx,s,light){
    const ink=light?'#191919':'#fffdf6';
    const center=160;
    const day=s.day[0].toLocaleUpperCase(s.locale)+s.day.slice(1);
    lettering(ctx,day,center,74,{font:'550 58px "VANT Codex Moda"',color:ink,align:'center',max:277});
    lettering(ctx,s.discipline+' · '+s.displayedStart,center,112,
        {font:'500 24px "VANT Codex Moda"',color:ink,align:'center',max:270});

    const metrics=[
        [isEs(s.locale)?'Distancia':'Distance',s.distanceLabel],
        [isEs(s.locale)?'Ritmo':'Pace',s.paceLabel],
        [isEs(s.locale)?'Tiempo':'Time',s.timeLabel]
    ];
    metrics.forEach(([label,value],index)=>{
        const x=center+(index-1)*100;
        lettering(ctx,label,x,149,{font:'550 15px "VANT Codex Moda"',color:ink,align:'center'});
        lettering(ctx,value,x,176,
            {font:'italic 600 22px "VANT Codex Moda"',color:ink,align:'center',max:93});
    });
}

const markerLetters = {
    '0':'M 4 8 Q 5 1 11 2 Q 16 3 15 12 Q 14 21 8 21 Q 2 21 4 8',
    '1':'M 3 7 L 10 2 L 8 21',
    '2':'M 2 7 Q 6 0 12 2 Q 21 6 3 20 L 16 20',
    '3':'M 3 5 Q 13 0 15 5 Q 17 9 8 10 Q 19 11 15 17 Q 11 23 3 20',
    '4':'M 12 2 L 2 15 L 17 14 M 14 7 L 12 21',
    '5':'M 16 3 L 5 3 L 4 10 Q 17 7 16 15 Q 13 24 3 19',
    '6':'M 15 2 Q 6 2 4 11 Q 1 20 8 21 Q 16 22 16 15 Q 15 8 5 12',
    '7':'M 2 4 L 17 3 L 7 21',
    '8':'M 9 10 Q 0 8 6 4 Q 12 -1 16 5 Q 18 8 9 10 Q -2 14 5 20 Q 10 24 15 18 Q 19 13 9 10',
    '9':'M 15 11 Q 1 15 4 6 Q 8 -1 14 3 Q 20 7 9 21',
    '.':'M 4 19 L 4 20', ':':'M 4 8 L 4 9 M 4 16 L 4 17', '/':'M 9 3 L 0 22',
    'K':'M 5 1 L 3 21 M 15 2 L 4 12 L 15 21',
    'M':'M 2 21 L 5 2 L 10 13 L 17 2 L 17 21'
};

const segmentPatterns = {
    '0':'abcdef','1':'bc','2':'abged','3':'abgcd','4':'fgbc',
    '5':'afgcd','6':'afgecd','7':'abc','8':'abcdefg','9':'abfgcd'
};

const segments = {
    a:'M6 1H20L24 4L20 7H6L3 4Z',
    b:'M23 6L26 8V19L23 23L20 19V9Z',
    c:'M23 25L26 28V39L23 44L20 40V28Z',
    d:'M6 43H20L24 46L20 49H6L3 46Z',
    e:'M4 25L7 28V39L4 44L1 40V28Z',
    f:'M4 6L7 9V19L4 23L1 19V9Z',
    g:'M6 22H20L23 25L20 28H6L3 25Z'
};

const fosforoNumerals = {
    '0':{width:72, outline:'M36 1C13 1 3 17 3 50S13 99 36 99S69 83 69 50S59 1 36 1ZM36 23C45 23 47 31 47 50S45 77 36 77S25 69 25 50S27 23 36 23Z'},
    '1':{width:56, outline:'M5 23Q5 19 8 17L29 3Q31 2 34 2H47Q50 2 50 5V95Q50 98 47 98H30Q27 98 27 95V29L11 38Q5 41 5 35Z'},
    '2':{width:68, outline:'M4 28C6 11 16 1 36 1C55 1 65 12 65 28C65 44 56 54 41 65L26 77H62Q65 77 65 81V95Q65 98 62 98H7Q4 98 4 95V82Q4 77 8 73L38 45Q44 39 44 32C44 25 40 23 35 23C29 23 26 26 25 33Q25 35 22 35H8Q3 35 4 28Z'},
    '3':{width:70, outline:'M6 22C11 8 22 1 37 1C56 1 65 10 65 26C65 36 61 43 53 47C63 52 67 58 67 70C67 88 54 99 35 99C17 99 7 91 3 78Q2 75 6 74L22 71Q25 70 26 73C28 77 31 78 36 78C42 78 46 74 46 68C46 61 42 58 34 58H27Q24 58 24 55V42Q24 39 27 39H33C40 39 44 36 44 30C44 25 41 22 36 22C31 22 28 24 25 28Q24 31 21 30L8 27Q4 26 6 22Z'},
    '4':{width:76, outline:'M32 5Q34 2 37 2H55Q60 2 57 7L28 55H45V44Q45 41 48 41H64Q67 41 67 44V55H73Q76 55 76 58V72Q76 75 73 75H67V95Q67 98 64 98H48Q45 98 45 95V75H6Q3 75 3 72V59Q3 56 5 52Z'},
    '5':{width:69, outline:'M9 5Q9 2 12 2H61Q64 2 64 5V19Q64 22 61 22H28L26 37C32 34 36 34 40 34C57 34 67 46 67 66C67 85 56 99 35 99C18 99 8 91 3 79Q2 76 6 75L21 71Q24 70 25 73C27 77 30 79 36 79C42 79 46 75 46 66C46 59 42 55 35 55C30 55 26 57 23 61Q22 63 19 62L8 59Q5 58 5 55Z'},
    '6':{width:72, outline:'M63 20Q65 23 61 25L49 31Q46 33 44 30C41 25 38 24 34 24C25 24 22 32 21 43C26 39 32 37 39 37C57 37 68 48 68 67C68 86 56 99 36 99C14 99 3 82 3 54C3 19 14 1 35 1C48 1 57 8 63 20ZM36 56C29 56 25 61 25 68C25 75 29 80 36 80C43 80 47 75 47 68C47 60 43 56 36 56Z'},
    '7':{width:66, outline:'M5 5Q5 2 8 2H61Q64 2 64 5V17Q64 21 63 25L42 94Q41 98 38 98H20Q15 98 17 94L42 23H24V31Q24 34 21 34H8Q5 34 5 31Z'},
    '8':{width:72, outline:'M36 1C15 1 5 12 5 27C5 36 10 43 16 47C8 52 3 60 3 70C3 88 15 99 36 99C57 99 69 88 69 70C69 60 64 52 56 47C62 43 67 36 67 27C67 12 57 1 36 1ZM36 20C43 20 47 24 47 30C47 36 43 40 36 40C29 40 25 36 25 30C25 24 29 20 36 20ZM36 57C44 57 48 62 48 70C48 77 44 81 36 81C28 81 24 77 24 70C24 62 28 57 36 57Z'},
    '9':{width:72, outline:'M10 80Q8 77 12 75L24 69Q27 67 29 70C32 75 35 76 39 76C48 76 51 68 52 57C47 61 41 63 34 63C16 63 5 52 5 33C5 14 17 1 37 1C59 1 70 18 70 46C70 81 59 99 38 99C25 99 16 92 10 80ZM37 44C44 44 48 39 48 32C48 25 44 20 37 20C30 20 26 25 26 32C26 40 30 44 37 44Z'}
};

const noteLetters={
    'H':'M4 0L1 26M17 1L15 25M3 13L16 11',
    'o':'M11 11C3 6 -1 16 2 21S13 25 13 14Q12 10 11 11Z',
    'y':'M2 10C0 22 6 26 12 17L15 10Q11 32 1 34',
    's':'M12 10C5 5 0 13 7 17S11 26 2 24',
    'a':'M12 12C5 6 0 14 2 22Q6 29 13 14L13 24L17 23',
    'l':'M4 1L1 23Q1 26 6 23',
    'í':'M3 11L2 22Q2 26 7 23M4 6L9 0'
};

const cronoWordmark = [
    // Broad proportions, flat terminals and squared counters.
    'M18 0H4Q0 0 0 4V10Q0 14 4 14H18V10.4H5Q3.9 10.4 3.9 9.4V4.6Q3.9 3.6 5 3.6H18Z',
    'M0 0H14.1Q18.1 0 18.1 4V5.5Q18.1 8.3 14.9 9.1L19 14H14.1L10.2 9.4H3.9V14H0ZM3.9 3.4V6.2H13Q14.2 6.2 14.2 5V4.6Q14.2 3.4 13 3.4Z',
    'M4 0H14.5Q18.5 0 18.5 4V10Q18.5 14 14.5 14H4Q0 14 0 10V4Q0 0 4 0ZM5 3.6Q3.9 3.6 3.9 4.7V9.3Q3.9 10.4 5 10.4H13.5Q14.6 10.4 14.6 9.3V4.7Q14.6 3.6 13.5 3.6Z',
    'M0 0H4.1L14.8 8.9V0H18.7V14H14.6L3.9 5.1V14H0Z'
];

const renderers = {V10:enMarcha,V14:periodo,V17:senalDeRuta,V21:cronoLCD,V25:marea,V26:cintaDeSesion,V27:pieDeFotoCentrado}
export function paintApproved(ctx,id,model,options) {
  renderers[id](ctx,approvedSession(model, options), options.ink==='black')
}
export async function loadApprovedFonts(id) {
  if (!document.fonts?.load) return
  const families = id==='V27' ? ['550 58px "VANT Codex Moda"','italic 600 22px "VANT Codex Moda"']
    : id==='V26' ? ['600 43px "VANT Codex Caveat"'] : ['V17','V21'].includes(id) ? ['700 32px "VANT Hind"'] : []
  for (const font of families) await document.fonts.load(font,'ÁÉÍÓÚñ 0123456789')
}

// The original Codex advanced raster artwork, performed in short chunks to allow input and scrolling.
const yieldDraw = () => new Promise(resolve => setTimeout(resolve,0))
async function blurAlpha(rgba,width,height) {
    let source=new Float32Array(width*height), temp=new Float32Array(source.length)
    for(let i=0;i<source.length;i++) source[i]=rgba[i*4+3]
    for(const radius of [26,27,27]) {
        const size=radius*2+1
        for(let y=0;y<height;y++) {
            if(y%32===0) await yieldDraw()
            const offset=y*width
            let sum=0
            for(let x=-radius;x<=radius;x++) sum+=source[offset+Math.min(width-1,Math.max(0,x))]
            for(let x=0;x<width;x++) {
                temp[offset+x]=sum/size
                sum+=source[offset+Math.min(width-1,x+radius+1)]-source[offset+Math.max(0,x-radius)]
            }
        }
        for(let x=0;x<width;x++) {
            if(x%64===0) await yieldDraw()
            let sum=0
            for(let y=-radius;y<=radius;y++) sum+=temp[Math.min(height-1,Math.max(0,y))*width+x]
            for(let y=0;y<height;y++) {
                source[y*width+x]=sum/size
                sum+=temp[Math.min(height-1,y+radius+1)*width+x]-temp[Math.max(0,y-radius)*width+x]
            }
        }
    }
    return source
}

const inflatedDigits={
    '0':{w:86,d:'M43 21C22 21 18 41 18 62C18 86 26 102 44 102C63 102 69 83 69 60C69 37 62 21 43 21Z'},
    '1':{w:62,d:'M15 39Q34 28 42 21C42 41 39 83 39 103'},
    '2':{w:90,d:'M17 40C21 27 31 21 47 21C67 21 74 28 74 40C75 61 39 71 25 88Q21 93 16 99Q43 98 74 99'},
    '3':{w:87,d:'M17 30C31 21 63 16 69 32C74 46 57 56 40 58C61 54 74 60 73 77C72 101 34 110 17 92'},
    '4':{w:90,d:'M49 21C42 34 26 53 16 69Q34 69 74 68M66 24C65 49 63 77 64 103'},
    '5':{w:88,d:'M67 22Q47 21 24 25L19 58Q40 48 56 55C88 69 64 117 21 95'},
    '6':{w:88,d:'M66 24C51 20 35 29 26 47C18 60 14 83 28 96C47 112 76 99 74 78C72 56 39 49 22 66'},
    '7':{w:85,d:'M16 25Q39 23 70 24C52 51 38 74 32 103'},
    '8':{w:90,d:'M44 58C20 53 17 33 28 25C39 16 65 20 69 31C77 47 63 52 44 58C21 66 12 76 19 89C30 108 66 107 74 87C82 68 59 62 44 58Z'},
    '9':{w:88,d:'M68 58C56 70 25 69 17 49C10 31 30 17 50 21C77 24 78 45 68 70Q57 90 35 103'}
};
const highlights=[
    [0,36,12,103],[.18,56,24,153],[.32,79,41,201],[.48,109,64,230],
    [.62,139,85,246],[.76,171,123,255],[.89,218,186,255],[1,245,224,255]
];
function drawFosforoMask(ctx, canvas, text){
    const spacing=3;
    const letters=[...text];
    const getWidth=ch=>ch===':'?27:fosforoNumerals[ch].width;
    const total=letters.reduce((sum,ch)=>sum+getWidth(ch),spacing*(letters.length-1));
    const sx=Math.min(4.05,(canvas.width-30)/total);
    ctx.setTransform(sx,0,-.115,4.0,(canvas.width-total*sx)/2+6,23);
    const separator=new Path2D();
    separator.roundRect(5,30,17,15,2.5);
    separator.roundRect(5,61,17,15,2.5);
    for(const ch of letters){
        ctx.fill(ch===':'?separator:new Path2D(fosforoNumerals[ch].outline),'evenodd');
        ctx.translate(getWidth(ch)+spacing,0);
    }
}
async function curvedPhosphor(session, light) {
    const result=document.createElement('canvas');
    result.width=1440;
    result.height=510;
    const ctx=result.getContext('2d');
    const mask=document.createElement('canvas');
    mask.width=1328;
    mask.height=445;
    const type=mask.getContext('2d',{willReadFrequently:true});
    const text=session.timeLabel;
    drawFosforoMask(type,mask,text);

    const source=type.getImageData(0,0,mask.width,mask.height).data;
    const frame=ctx.createImageData(result.width,result.height);
    const pixel=frame.data;
    const inner=[189,255,63], outer=[108,186,24];
    const innerDark=[71,113,3], outerDark=[36,74,1];
    const [front,back]=light?[innerDark,outerDark]:[inner,outer];
    const pitch=text.length>6?12:14;
    // Inverse projection of the same convex profile used on the earlier draft.
    // Sampling continuous glyph outlines preserves the rounded terminal shapes.
    for(let x=54;x<1386;x++){
        if(x%64===0) await yieldDraw();
        const u=Math.asin(((x+.5)/3-240)/222*Math.sin(1.23))/1.23;
        const edge=Math.abs(u);
        const sx=(u+1)*.5*(mask.width-1);
        const ix=Math.floor(sx);
        const fx=sx-ix;
        const center=85+14*u*u;
        const radius=pitch*5*(1-.47*edge**1.62);
        const shade=edge**1.32;
        const color=front.map((component,i)=>component+(back[i]-component)*shade);
        const first=Math.max(0,Math.floor(3*(center-radius)));
        const last=Math.min(result.height,Math.ceil(3*(center+radius)));
        for(let y=first;y<last;y++){
            const sy=(((y+.5)/3-center)/radius+1)*.5*(mask.height-1);
            if(sy<0||sy>=mask.height-1) continue;
            const iy=Math.floor(sy);
            const fy=sy-iy;
            const a=4*(iy*mask.width+ix)+3;
            const b=a+mask.width*4;
            const alpha=(source[a]*(1-fx)+source[a+4]*fx)*(1-fy)+(source[b]*(1-fx)+source[b+4]*fx)*fy;
            const i=4*(y*result.width+x);
            pixel[i]=color[0];
            pixel[i+1]=color[1];
            pixel[i+2]=color[2];
            pixel[i+3]=alpha;
        }
    }
    ctx.putImageData(frame,0,0);
    return result;
}
async function foilBalloon(session) {
    const width=1440,height=474;
    const canvas=document.createElement('canvas');
    canvas.width=width;
    canvas.height=height;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    const glyphs=[...session.timeLabel];
    const spacing=4;
    const measures=glyphs.map(ch=>ch===':'?39:inflatedDigits[ch].w);
    const sum=measures.reduce((total,w)=>total+w,spacing*(glyphs.length-1));
    const sx=Math.min(3.35,1328/sum);
    const sy=glyphs.length>6?2.66:3.05;
    let x=(width-sum*sx)/2;
    ctx.lineCap=ctx.lineJoin='round';
    ctx.lineWidth=30;
    const tilts=[-.12,.04,-.03,-.05,.085,-.05,.038,.074];
    for(let i=0;i<glyphs.length;i++){
        const ch=glyphs[i],w=measures[i];
        const lift=[0,6,0,-5,1,4,2,-5][i%8];
        ctx.save();
        ctx.translate(x+w*sx/2,height/2+lift);
        ctx.scale(sx,sy);
        ctx.rotate(tilts[i%tilts.length]);
        ctx.transform(1,0,-.12,1,-w/2,-62);
        if(ch===':'){
            for(const y of [44,82]){
                ctx.beginPath();
                ctx.ellipse(w/2-1,y,10.4,9.1,-.16,0,Math.PI*2);
                ctx.fill();
            }
        } else {
            ctx.stroke(new Path2D(inflatedDigits[ch].d));
        }
        ctx.restore();
        x+=(w+spacing)*sx;
    }

    // Sample the rounded surface at three radii. The small sample defines the
    // rim, while the larger samples keep the fill smooth through the joins.
    const blur=document.createElement('canvas');
    blur.width=width;
    blur.height=height;
    const depth=blur.getContext('2d',{willReadFrequently:true});
    const image=ctx.getImageData(0,0,width,height);
    let surface;
    if ('filter' in depth && (depth.filter='blur(27px)') && depth.filter==='blur(27px)') {
        depth.drawImage(canvas,0,0);
        surface=depth.getImageData(0,0,width,height).data;
    } else {
        // Safari versions without Canvas filter: approximate the same Gaussian alpha blur
        // with three separable box passes, without changing palette or silhouette.
        const alpha=await blurAlpha(image.data,width,height);
        surface=new Uint8ClampedArray(width*height*4);
        for(let i=0;i<alpha.length;i++) surface[i*4+3]=alpha[i];
    }
    const rgba=image.data;
    const sample=(x,y)=>surface[(Math.max(0,Math.min(height-1,y))*width+Math.max(0,Math.min(width-1,x)))*4+3]/255;
    for(let y=0;y<height;y++){
        if(y%32===0) await yieldDraw();
        for(let x=0;x<width;x++){
            const i=(y*width+x)*4;
            if(!rgba[i+3]) continue;
            const z=sample(x,y);
            const vx=(sample(x+13,y)-sample(x-13,y))*2.7;
            const vy=(sample(x,y+13)-sample(x,y-13))*2.7;
            const round=Math.max(.18,z*1.38);
            const len=Math.hypot(vx,vy,round);
            const nx=vx/len,ny=vy/len,nz=round/len;
            const light= Math.max(0, .32*nx+.67*ny+.66*nz);
            const halo=Math.max(0,-.46*nx-.51*ny+.31*nz);
            const shine=.52*Math.exp(-((nx-.22)**2*17+(ny-.57)**2*12+(nz-.78)**2*8));
            const gloss=.16*Math.exp(-((nx+.67)**2*10+(ny-.14)**2*8));
            const level=Math.min(.999,.10+.56*light+.14*halo+shine+gloss);
            let j=1;
            while(highlights[j][0]<level) j++;
            const lower=highlights[j-1],upper=highlights[j];
            const blend=(level-lower[0])/(upper[0]-lower[0]);
            for(let ch=1;ch<4;ch++) rgba[i+ch-1]=lower[ch]+(upper[ch]-lower[ch])*blend;
        }
    }
    ctx.putImageData(image,0,0);
    return canvas;
}
async function orbita(session, light){
    const canvas=document.createElement('canvas');
    const width=1120,height=800;
    canvas.width=width;
    canvas.height=height;
    const ctx=canvas.getContext('2d');
    const pixels=ctx.createImageData(width,height);
    const output=pixels.data;
    const zBuffer=new Float32Array(width*height).fill(-Infinity);
    const source=document.createElement('canvas');
    const textureWidth=160,textureHeight=40;
    source.width=textureWidth;
    source.height=textureHeight;
    const pen=source.getContext('2d');
    pen.fillStyle='#fff';
    pen.font='700 37px "VANT Hind"';
    pen.textBaseline='alphabetic';
    pen.textAlign='center';
    pen.save();
    pen.translate(textureWidth/2,0);
    pen.scale(Math.min(2.45,144/pen.measureText(session.timeLabel).width),1);
    pen.fillText(session.timeLabel,0,34);
    pen.restore();
    const ink=pen.getImageData(0,0,textureWidth,textureHeight).data;
    const TAU=2*Math.PI;
    const along=192,around=112;
    const loops=30,bands=16;
    const major=377,minor=140;
    const sinTilt=.79,cosTilt=Math.sqrt(1-sinTilt*sinTilt);
    function vertex(i,j){
        const u=TAU*i/along,v=TAU*j/around;
        const su=Math.sin(u),cu=Math.cos(u),sv=Math.sin(v),cv=Math.cos(v);
        const r=major+minor*cv;
        const y=-r*cu,z=minor*sv;
        return [width/2-r*su,height/2+y*cosTilt-z*sinTilt,y*sinTilt+z*cosTilt,
            i*loops/along-.26*j/around,-j*bands/around,
            Math.max(0,(.29*su-.23*cu)*cv+.71*sv)];
    }
    const mesh=Array.from({length:along+1},(_,i)=>
        Array.from({length:around+1},(_,j)=>vertex(i,j)));
    function raster(a,b,c){
        const dx1=b[0]-a[0],dy1=b[1]-a[1],dx2=c[0]-a[0],dy2=c[1]-a[1];
        const determinant=dx1*dy2-dx2*dy1;
        if(Math.abs(determinant)<1e-5) return;
        const x0=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0])));
        const x1=Math.min(width-1,Math.ceil(Math.max(a[0],b[0],c[0])));
        const y0=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1])));
        const y1=Math.min(height-1,Math.ceil(Math.max(a[1],b[1],c[1])));
        for(let y=y0;y<=y1;y++){
            for(let x=x0;x<=x1;x++){
                const rx=x+.5-a[0],ry=y+.5-a[1];
                const wb=(rx*dy2-ry*dx2)/determinant;
                const wc=(ry*dx1-rx*dy1)/determinant;
                const wa=1-wb-wc;
                if(wa<0||wb<0||wc<0) continue;
                const p=y*width+x;
                const z=wa*a[2]+wb*b[2]+wc*c[2];
                if(z<=zBuffer[p]) continue;
                zBuffer[p]=z;
                const u=wa*a[3]+wb*b[3]+wc*c[3];
                const v=wa*a[4]+wb*b[4]+wc*c[4];
                const tx=Math.min(textureWidth-1,Math.floor((u-Math.floor(u))*textureWidth));
                const ty=Math.min(textureHeight-1,Math.floor((v-Math.floor(v))*textureHeight));
                const alpha=ink[(ty*textureWidth+tx)*4+3];
                const shade=wa*a[5]+wb*b[5]+wc*c[5];
                const color=light?42-23*shade:170+85*shade;
                const k=p*4;
                output[k]=color;
                output[k+1]=color;
                output[k+2]=Math.min(255,color+8);
                output[k+3]=alpha;
            }
        }
    }
    for(let i=0;i<along;i++){
        if(i%4===0) await yieldDraw();
        for(let j=0;j<around;j++){
            const a=mesh[i][j],b=mesh[i+1][j],c=mesh[i+1][j+1],d=mesh[i][j+1];
            raster(a,b,c);
            raster(a,c,d);
        }
    }
    ctx.putImageData(pixels,0,0);
    return canvas;
}

export const ADVANCED_APPROVED = Object.freeze({ 'V04-R': curvedPhosphor, 'V03B-R': foilBalloon, V15: orbita })
export async function renderApprovedDetail(id, model, options) {
    if(id==='V15') await document.fonts?.load?.('700 37px "VANT Hind"','0123456789:')
    return ADVANCED_APPROVED[id](approvedSession(model,options),options.ink==='black')
}

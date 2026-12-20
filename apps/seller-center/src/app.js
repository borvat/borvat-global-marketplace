
const I={
home:'<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>',
box:'<path d="M12 2.8 20.5 7.4v9.2L12 21.2 3.5 16.6V7.4Z"/><path d="M3.5 7.4 12 12l8.5-4.6M12 12v9.2"/>',
cart:'<circle cx="9" cy="20" r="1.6"/><circle cx="17.5" cy="20" r="1.6"/><path d="M2.5 3.5h2.2l2.5 12h10.6l2-8.5H6"/>',
ret:'<path d="M8.5 6.5 4.5 10.5l4 4"/><path d="M4.5 10.5H15a5 5 0 0 1 0 10h-4"/>',
chat:'<path d="M21 12a8 8 0 0 1-8 8H4l-1.2 1.2V12a8 8 0 0 1 8-8h2.2a8 8 0 0 1 8 8Z"/><path d="M8.5 11h7M8.5 14.5h4.5"/>',
inv:'<path d="M6 2.8h12v18.4l-2-1.6-2 1.6-2-1.6-2 1.6-2-1.6-2 1.6Z"/><path d="M9 8h6M9 12h6M9 16h3.5"/>',
fin:'<path d="M4 20.5h16.5"/><path d="M7 20.5v-6M12 20.5V9M17 20.5v-9"/>',
tag:'<path d="M3.5 12.5v-9h9L21 12l-8.5 8.5Z"/><circle cx="8" cy="8" r="1.7"/>',
mega:'<path d="m3.5 11 15-6.5v13L3.5 13Z"/><path d="M7 13.5V19a1.8 1.8 0 0 0 3.6 0v-4.2"/>',
chart:'<path d="M3.5 4v16.5h17"/><path d="m7 15 4-5 3.5 3L19 7.5"/>',
star:'<path d="m12 3.2 2.7 5.5 6 .9-4.4 4.2 1.1 6-5.4-2.9-5.4 2.9 1.1-6L3.3 9.6l6-.9Z"/>',
medal:'<circle cx="12" cy="14.5" r="6"/><path d="m8.5 9.5-2-6h4l1.5 3.5L13.5 3.5h4l-2 6"/>',
team:'<circle cx="9" cy="8.5" r="3.6"/><path d="M2.8 20.5c.8-3.4 3.2-5 6.2-5s5.4 1.6 6.2 5"/><path d="M16 5.4a3.6 3.6 0 0 1 0 6.3M18.4 15.9c1.6.8 2.6 2.3 3 4.6"/>',
gear:'<circle cx="12" cy="12" r="3.4"/><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1"/>',
truck:'<path d="M2.8 6.5h11v11h-11Z"/><path d="M13.8 10h4l3.4 3.6v3.9h-7.4"/><circle cx="6.8" cy="18.6" r="1.9"/><circle cx="17.2" cy="18.6" r="1.9"/>',
shield:'<path d="M12 2.8 20 6v6c0 5-3.4 8-8 9.2C7.4 20 4 17 4 12V6Z"/><path d="m8.8 12 2.2 2.2 4.2-4.4"/>',
clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5.2l3.4 2"/>',
euro:'<path d="M17.5 6.2A7.5 7.5 0 1 0 17.5 17.8"/><path d="M4 10.2h9M4 13.8h8"/>',
eye:'<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3.2"/>',
up:'<path d="M12 19V5M5.5 11.5 12 5l6.5 6.5"/>',
plus:'<path d="M12 5v14M5 12h14"/>',
check:'<path d="m4.5 12.5 5 5 10-11"/>',
warn:'<path d="M12 3.5 22 20.5H2Z"/><path d="M12 10v4.5"/><circle cx="12" cy="17.6" r=".7" fill="currentColor"/>',
dl:'<path d="M12 4v11M6.5 10.5 12 16l5.5-5.5"/><path d="M4 20.5h16"/>',
cal:'<rect x="3.5" y="5" width="17" height="16" rx="2.5"/><path d="M3.5 10h17M8 2.8V6.5M16 2.8V6.5"/>',
doc:'<path d="M7 2.8h7L19.5 8v13.2h-12.5Z"/><path d="M13.8 2.8V8.2h5.4"/>',
key:'<circle cx="8" cy="14.5" r="5"/><path d="m11.8 10.7 8.4-8.4M17 5.5l3 3M14 8.5l2.4 2.4"/>'};
const ic=(n,s=19,c='currentColor')=>`<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${I[n]||''}</svg>`;
const NAVG=[["العمل اليومي",[["home","home","لوحة اليوم"],["orders","cart","الطلبات",25,"hot"],["returns","ret","المرتجعات",6],["support","chat","رسائل العملاء",4,"hot"],["invoices","inv","الفواتير وطلباتها",3]]],
["البيع والنمو",[["products","box","المنتجات والكتالوج",248],["promos","tag","العروض والحملات"],["ads","mega","الإعلانات"],["analytics","chart","التحليلات"],["perf","star","الأداء والثقة"],["rewards","medal","المكافآت والمزايا"]]],
["الحساب",[["register","doc","تسجيل البائع",5,"hot"],["finance","fin","المالية"],["team","team","الفريق والصلاحيات"],["settings","gear","إعدادات المتجر"]]]];
const TITLES={home:["لوحة اليوم","شو المطلوب منك اليوم، وين طلبك، وشو الخطوة الجاية"],products:["المنتجات والكتالوج","248 منتجاً — قابل للبيع، موقوف مع السبب، وفرص إصلاح بالأثر المالي"],orders:["الطلبات","كل الطلبات من كل القنوات، مجمعة بموعد القطع والتسليم"],returns:["المرتجعات","مهلة قرار لكل مرتجع، فحص، واسترداد واضح قبل أي كبسة"],support:["رسائل العملاء","صندوق واحد بمهلة رد، مربوط بالطلب والمنتج"],invoices:["الفواتير وطلباتها","طلبات فواتير العملاء، فواتيرك الصادرة، والإشعارات الدائنة"],finance:["المالية","مستحقك المؤقت، موعد القبض، ووين راح كل يورو"],promos:["العروض والحملات","حملات مباشرة ومخططة، أهلية واضحة، ونتائج لكل حملة"],ads:["الإعلانات","ممّول لا يعني أول — الظهور الأول بينكسب بالأداء"],analytics:["التحليلات","مبيعات وقمع وكلمات بحث وفرص نمو بالأرقام"],perf:["الأداء والثقة","درجتك بمعايير وأهداف معلنة، وأثرها على ظهورك"],rewards:["المكافآت والمزايا","الذهبي بينكسب ما بينشرى"],team:["الفريق والصلاحيات","مين بيشوف شو، بلا كلمات سر مشتركة"],register:["تسجيل البائع","إدارة بيانات متجرك وربطه بمنصة BORVAT — أكمل الناقص قبل التفعيل"],settings:["إعدادات المتجر","الهوية والشحن والفوترة والتنبيهات والتكاملات"]};
const kpi=(t,icn,bg,fg,n,s,pill)=>`<div class="kpi"><div class="t">${t}<span class="ic" style="background:${bg};color:${fg}">${ic(icn,18)}</span></div><div class="n num">${n}</div><div class="s">${pill||''} ${s}</div></div>`;
const branch=(icn,bg,fg,t,p,go)=>`<div class="branch"><span class="ic" style="background:${bg};color:${fg}">${ic(icn,21)}</span><b>${t}</b><p>${p}</p><span class="go">${go||'افتح الفرع'} ←</span></div>`;
const thumb=(g,e)=>`<span class="thumb" style="background:${g}">${e}</span>`;
const spark=(pts,c='#2563EB')=>`<svg width="100%" height="44" viewBox="0 0 220 44" preserveAspectRatio="none"><defs><linearGradient id="sg${c.slice(1)}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity=".28"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></linearGradient></defs><path d="M0,44 L${pts} L220,44 Z" fill="url(#sg${c.slice(1)})"/><polyline points="${pts}" fill="none" stroke="${c}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const ring=(pct,val,label,c='#2563EB')=>{const r=34,circ=2*Math.PI*r;return `<div style="text-align:center"><svg width="88" height="88"><circle cx="44" cy="44" r="${r}" fill="none" stroke="#EDF1F8" stroke-width="9"/><circle class="ring" cx="44" cy="44" r="${r}" fill="none" stroke="${c}" stroke-width="9" stroke-linecap="round" stroke-dasharray="${circ}" stroke-dashoffset="${circ*(1-pct/100)}" style="transform-origin:center"/><text x="44" y="50" text-anchor="middle" font-size="19" font-weight="900" fill="#0A1633">${val}</text></svg><small class="mut" style="font-weight:700">${label}</small></div>`};
const chips=(arr)=>`<div class="chips">${arr.map((c,i)=>`<button class="chip${i===0?' on':''}" onclick="pick(this)">${c[0]}${c[1]!==undefined?`<span class="c num">${c[1]}</span>`:''}</button>`).join('')}</div>`;
const tabs=(arr)=>`<div class="tabs">${arr.map((c,i)=>`<button class="${i===0?' on':''}" onclick="pick(this)">${c[0]}${c[1]!==undefined?`<span class="c num">${c[1]}</span>`:''}</button>`).join('')}</div>`;
const pager=(txt)=>`<div class="foot"><span>${txt}</span><div class="pg"><button>›</button><button class="on">1</button><button>2</button><button>3</button><button>‹</button></div></div>`;
function pick(el){[...el.parentNode.children].forEach(x=>x.classList.remove('on'));el.classList.add('on')}


const S={};
S.home=`
<div class="hero"><div style="display:flex;gap:20px;flex-wrap:wrap;align-items:flex-start">
<div style="flex:1;min-width:280px"><span class="pill" style="background:rgba(125,211,252,.18);color:#7DD3FC;border:1px solid rgba(125,211,252,.4)">الأحد 20 ديسمبر 2026 · هولندا + بلجيكا</span>
<h2 style="margin-top:14px">صباح الخير سام — <em>9 طلبات</em> ناطرتك،<br>و3 منها لازم تطلع اليوم</h2>
<p>موعد القطع 16:00. جهّز الثلاثة قبلها وبتحافظ على تسليم بكرا ودرجة أدائك. عندك كمان 3 طلبات فواتير و4 رسائل عملاء بمهلة رد اليوم.</p>
<div class="hrow"><button class="btn" onclick="go('orders')">${ic('cart',17)} جهّز طلبات اليوم</button>
<button class="btn w" onclick="go('invoices')">طلبات الفواتير (3)</button></div></div>
<div><small style="color:#93A9D4;font-weight:800;letter-spacing:.5px">باقي لموعد القطع 16:00</small>
<div class="countdown" style="margin-top:9px"><div><b class="num" id="cdh">02</b><small>HRS</small></div><div><b class="num" id="cdm">14</b><small>MIN</small></div><div><b class="num" id="cds">36</b><small>SEC</small></div></div>
<div class="hrow" style="margin-top:20px;gap:30px"><div class="hstat"><b class="num">€678.40</b><small>مبيعات اليوم ↑16%</small></div>
<div class="hstat"><b class="num">19</b><small>طلب اليوم</small></div><div class="hstat"><b class="num">€1,284</b><small>القبض القادم · 28 ديسمبر</small></div></div></div></div></div>
<div class="row">
${kpi('طلبات اليوم','cart','#EAF1FE','#2563EB','19','مقارنة بالأمس','<span class="pill g">↑ 6%</span>')}
${kpi('طلبات مفتوحة','box','#FEF3E2','#B45309','25','بدها معالجة · FBR + FBB','<span class="pill a">بدها معالجة</span>')}
${kpi('مبيعات اليوم','euro','#E7F6EF','#047857','€678.40','مقارنة بالأمس','<span class="pill g">↑ 16%</span>')}
${kpi('ربح اليوم','chart','#F1EAFE','#7C3AED','غير مثبت','13 قطعة بلا سعر شراء','<span class="pill a">يحتاج مراجعة</span>')}
${kpi('طلبات متأخرة','clock','#FDECEC','#C81E1E','6','أقدم طلب منذ 29 ساعة','<span class="pill r">تحتاج متابعة</span>')}
</div>
<div class="cols"><div class="card"><div class="cardhead"><div><h2>${ic('star',20,'#D97706')} إجراءات موصى بها — بالأثر المالي</h2><div class="hint">كل إصلاح بيفتح بيعاً موقوفاً. مجموع الفرصة +€204/شهر</div></div><button class="link sp" onclick="go('products')">كل المنتجات ←</button></div>
<table><thead><tr><th>المنتج</th><th>النقص بالضبط</th><th>الإيراد الفائت</th><th>وقت الإصلاح</th><th></th></tr></thead><tbody>
<tr><td><div class="prod">${thumb('linear-gradient(145deg,#FDE8EC,#FBCFE8)','🧴')}<div><b>مرطب اليدين بزيت اللوز</b><small class="mut num">EAN 8400000000120</small></div></div></td><td><span class="pill r">صورة رئيسية ناقصة</span></td><td><b class="num" style="color:#047857">+€86/شهر</b></td><td class="num">5 دقائق</td><td><button class="btn sm">أصلح</button> <button class="btn sm w">تجاهل مؤقتاً</button></td></tr>
<tr><td><div class="prod">${thumb('linear-gradient(145deg,#E0EAFF,#BFDBFE)','🧼')}<div><b>صابون اللافندر الطبيعي</b><small class="mut num">EAN 8400000000110</small></div></div></td><td><span class="pill r">بيانات CE والمصنّع</span></td><td><b class="num" style="color:#047857">+€54/شهر</b></td><td class="num">10 دقائق</td><td><button class="btn sm">أصلح</button> <button class="btn sm w">تجاهل مؤقتاً</button></td></tr>
<tr><td><div class="prod">${thumb('linear-gradient(145deg,#FEF3C7,#FDE68A)','🛏️')}<div><b>منشفة قطنية بيضاء 140×70</b><small class="mut num">EAN 8400000000100</small></div></div></td><td><span class="pill a">مخزون منخفض · 3 قطع</span></td><td><b class="num" style="color:#047857">+€41/شهر</b></td><td class="num">دقيقتان</td><td><button class="btn sm">أعد الطلب</button> <button class="btn sm w">تجاهل مؤقتاً</button></td></tr>
<tr><td><div class="prod">${thumb('linear-gradient(145deg,#D1FAE5,#A7F3D0)','🫙')}<div><b>علبة تخزين زجاجية 1 لتر</b><small class="mut num">EAN 8400000000130</small></div></div></td><td><span class="pill a">سعر أعلى من المنافس 8%</span></td><td><b class="num" style="color:#047857">+€23/شهر</b></td><td class="num">دقيقة</td><td><button class="btn sm">راجع السعر</button> <button class="btn sm w">تجاهل مؤقتاً</button></td></tr>
</tbody></table>
<div style="margin-top:18px">${spark('0,36 30,32 60,34 90,26 120,28 150,18 180,14 220,6')}</div>
<small class="mut">مبيعات آخر 14 يوماً — الاتجاه صاعد، وأقوى يوم كان السبت</small></div>
<div style="display:grid;gap:16px">
<div class="card"><div class="cardhead"><div><h2>🔥 الأكثر مبيعاً اليوم</h2><div class="hint">حسب الكمية المباعة</div></div><button class="link sp" onclick="go('analytics')">عرض الكل ←</button></div>
<table><tbody>
${[['🧴','مرطب اليدين بزيت اللوز','LAB-5012',15,'€250.50',100,'#2563EB'],['🧼','صابون اللافندر الطبيعي','LAB-5011',14,'€162.40',88,'#06B6D4'],['🛏️','منشفة قطنية 140×70','LAB-5010',10,'€145.00',64,'#059669'],['🫙','علبة تخزين زجاجية','LAB-5013',5,'€75.50',36,'#7C3AED'],['🌹','صابون الورد الدمشقي','LAB-5015',3,'€33.30',20,'#E11D2E']].map((p,i)=>`<tr><td><div class="prod">${thumb('linear-gradient(145deg,#EEF2F9,#E0EAFF)',p[0])}<div><b>${p[1]}</b><small class="mut num">${p[2]}</small><div class="bar" style="width:150px"><i style="width:${p[5]}%;background:${p[6]}"></i></div></div></div></td><td style="text-align:left"><b class="num">${p[4]}</b><small class="mut num">${p[3]} قطعة</small></td></tr>`).join('')}
</tbody></table><div class="foot"><span>إجمالي أفضل 5</span><b class="num">€666.70 · 98% من مبيعات اليوم</b></div></div>
<div class="card"><div class="cardhead"><div><h2>${ic('warn',19,'#C81E1E')} تنبيهات تحتاج مراجعة</h2><div class="hint">9 تنبيهات · مرتبة بالإلحاح</div></div><span class="pill r">9</span></div>
<div class="alert"><span class="pill r">لازم مراجعة 5</span><div style="flex:1"><b>صابون الورد الدمشقي</b><small class="mut">لا سعر شراء — اربطه بتاجر</small></div><button class="btn sm w">اربط</button></div>
<div class="alert"><span class="pill r">صفر مخزون 3</span><div style="flex:1"><b>كوب سفر حراري أزرق</b><small class="mut">نفد المخزون وهو يبيع يومياً</small></div><button class="btn sm w">إعادة الطلب</button></div>
<div class="alert"><span class="pill a">إعادة طلب قريب 3</span><div style="flex:1"><b>كريم العناية الليلية</b><small class="mut num">متبقي 2 قطعة · يكفي يومين</small></div><button class="btn sm w">اطلب الآن</button></div>
<div class="alert"><span class="pill b">ناقل</span><div style="flex:1"><b>اضطراب bpost بلجيكا</b><small class="mut">تأخير تسليمات BE حتى الثلاثاء</small></div><button class="btn sm w">التفاصيل</button></div>
</div></div></div>
<div class="row">${[['products','box','المنتجات','248 منتجاً · 77 موقوف'],['orders','cart','الطلبات','25 مفتوح · 0 مرتجع'],['invoices','inv','الفواتير','3 طلبات ناطرة'],['finance','fin','المالية','القبض 28 ديسمبر'],['analytics','chart','التحليلات','قمع وكلمات بحث'],['perf','star','الأداء','82/100 · ذهبي'],['settings','gear','الإعدادات','4 مجموعات']].map(s=>`<div class="kpi" style="min-width:140px;text-align:center" onclick="go('${s[0]}')"><span class="ic" style="background:#EAF1FE;color:#2563EB;margin:0 auto">${ic(s[1],19)}</span><b style="display:block;margin-top:10px">${s[2]}</b><small class="mut">${s[3]}</small></div>`).join('')}</div>`;


S.products=`
<div class="row">
${kpi('كل المنتجات','box','#EAF1FE','#2563EB','248','في الكتالوج','')}
${kpi('قابل للبيع','check','#E7F6EF','#047857','171','69% من التشكيلة','<span class="pill g">يبيع الآن</span>')}
${kpi('موقوف مع السبب','warn','#FDECEC','#C81E1E','77','نقص إلزامي مسمى بالضبط','<span class="pill r">فرصة €204/شهر</span>')}
${kpi('الظهور الأول','eye','#F1EAFE','#7C3AED','96','NL ‏71 · BE ‏25','<span class="pill v">Buy Box</span>')}
${kpi('بلا مخزون','clock','#FEF3E2','#B45309','43','منها 12 تبيع عادة','<span class="pill a">أعد الطلب</span>')}
</div>
<div style="display:flex;gap:12px;margin-top:20px;flex-wrap:wrap;align-items:center">
<button class="btn" onclick="document.getElementById('addbox').scrollIntoView({behavior:'smooth'})">${ic('plus',16)} إضافة منتج</button>
<button class="btn w">${ic('up',16)} رفع دفعة</button>
<button class="btn w">${ic('dl',16)} تنزيل النواقص</button>
<span class="badge-demo" style="margin-inline-start:auto">عمولة مخفضة متاحة لـ5 منتجات</span></div>
${chips([['الكل',248],['قابل للبيع',171],['موقوف مع السبب',77],['الظهور الأول',96],['بلا ظهور أول',152],['بلا مخزون',43],['عمولة مخفضة',5],['مسودات',9]])}
<div class="filters"><input placeholder="ابحث بـEAN أو SKU أو اسم أو مرجع داخلي…" style="flex:1;min-width:240px">
<select><option>الفرز: الأكثر مبيعاً</option><option>الأعلى إيراداً</option><option>الأحدث</option><option>جودة المحتوى</option></select>
<select><option>الدولة: الكل</option><option>هولندا NL</option><option>بلجيكا BE</option></select>
<select><option>الشحن: الكل</option><option>عبر BORVAT</option><option>شحن ذاتي</option><option>مخزون المنصة</option></select>
<button class="btn w">فلاتر متقدمة</button></div>
<div class="card" style="margin-top:16px;padding:8px 22px 16px"><table><thead><tr><th>المنتج</th><th>جودة المحتوى</th><th>الحالة</th><th>الظهور الأول</th><th>السعر</th><th>المخزون</th><th>التسليم</th><th></th></tr></thead><tbody>
${[['🧴','linear-gradient(145deg,#FDE8EC,#FBCFE8)','مرطب اليدين بزيت اللوز','8400000000120 · LAB-5012','كافٍ','+3 اقتراحات','g','قابل للبيع','NL · BE','€16.70','142','بكرا'],['🧼','linear-gradient(145deg,#E0EAFF,#BFDBFE)','صابون اللافندر الطبيعي','8400000000110 · LAB-5011','ناقص','CE والمصنّع','r','موقوف','—','€11.60','88','بكرا'],['🛏️','linear-gradient(145deg,#FEF3C7,#FDE68A)','منشفة قطنية بيضاء 140×70','8400000000100 · LAB-5010','مكتمل','4 متغيرات','g','قابل للبيع','NL','€14.50','3','بكرا'],['🫙','linear-gradient(145deg,#D1FAE5,#A7F3D0)','علبة تخزين زجاجية 1 لتر','8400000000130 · LAB-5013','كافٍ','+2 اقتراح','g','قابل للبيع','BE','€15.10','0','—'],['🌹','linear-gradient(145deg,#FFE4E6,#FECDD3)','صابون الورد الدمشقي','8400000000150 · LAB-5015','ناقص','سعر شراء','a','يحتاج مراجعة','NL','€11.10','36','يومان']].map(p=>`<tr><td><div class="prod">${thumb(p[1],p[0])}<div><b>${p[2]}</b><small class="mut num">EAN ${p[3]}</small></div></div></td><td><b>${p[4]}</b><small class="mut">${p[5]}</small></td><td><span class="pill ${p[6]}">${p[7]}</span></td><td><b>${p[8]}</b></td><td><b class="num">${p[9]}</b></td><td class="num">${p[10]}</td><td>${p[11]}</td><td><button class="btn sm w">تعديل</button></td></tr>`).join('')}
</tbody></table>${pager('عرض 1 إلى 5 من أصل 248 منتجاً · تحديد جماعي متاح')}</div>
<div class="card" id="addbox" style="margin-top:16px"><div class="cardhead"><div><h2>${ic('plus',20,'#2563EB')} إضافة منتج — مطابقة قبل إنشاء</h2><div class="hint">الكتالوج مشترك: منبحث أولاً حتى ما يتكرر المنتج، وبعدها عرضك بس</div></div><span class="pill b sp">معالج 5 خطوات</span></div>
<div class="steps">${[['مطابقة EAN/SKU','بحث قبل إنشاء','done'],['البيانات والامتثال','CE · GPSR · مصنّع','now'],['السعر والمخزون','وشحن ومرجع',''],['معاينة','كما يراه الزبون',''],['نشر','بعد اكتمال الإلزامي','']].map((s,i)=>`<div class="step ${s[2]}"><div class="dot">${s[2]==='done'?'✓':i+1}</div><b>${s[0]}</b><small>${s[1]}</small></div>`).join('')}</div>
<div class="banner"><span style="font-size:26px">🔎</span><div style="flex:1"><b>وجدنا منتجاً مطابقاً — ما في داعي تنشئه من الصفر</b><p>«مرطب اليدين بزيت اللوز» موجود بالكتالوج. أضف عرضك (سعر، مخزون، شحن) وبلّش بيع فوراً، أو أنشئ منتجاً فريداً جديداً بمعالج EAN / بلا EAN مع تحقق فوري.</p></div>
<button class="btn">بيع هذا المنتج</button><button class="btn w">منتج فريد جديد</button></div>
<div class="grid">
${branch('up','#EAF1FE','#2563EB','رفع دفعة','ملف من سوق آخر بتعبئة ذكية، أو قالب BORVAT حسب الفئة. فحص سطر سطر وتقرير أخطاء قبل الاعتماد.','ارفع ملفاً')}
${branch('doc','#F1EAFE','#7C3AED','تحديث جماعي','تنزيل النواقص وتعبئتها وإعادة رفعها، أو تحديث سعر ومخزون ومحتوى دفعة وحدة.','حدّث جماعياً')}
${branch('shield','#E7F6EF','#047857','الامتثال والسلامة','CE وتحذيرات H/P وبيانات المصنّع وملصق الطاقة — النقص مسمى وبيوقف البيع حتى يكتمل.','راجع الامتثال')}
${branch('star','#FBF3DC','#92600A','جودة المحتوى','درجة لكل منتج مع اقتراحات قابلة للتنفيذ: صور، وصف، نقاط بيع، مواصفات فئة.','حسّن المحتوى')}
</div></div>
<h2 style="margin-top:26px;font-size:19px;font-weight:900">فروع المنتجات الـ11 — كل فرع بآليته</h2>
<div class="grid">
${branch('box','#EAF1FE','#2563EB','نظرة الكتالوج','شرائح عدادات وفلاتر جانبية وبحث موحد وإجراءات صف: إيقاف، متغيرات، تحويل مخزون، حذف.')}
${branch('plus','#E7F6EF','#047857','إضافة فردية','بحث مطابقة، مسار منتج قائم ← عرض فقط، ومنتج جديد ← معالج محفوظ كمسودة.')}
${branch('doc','#FEF3E2','#B45309','تعديل معلومات المنتج','بطاقات إلزامي/موصى بعدّادات اكتمال، ومعاينة قبل نشر وحالة مراجعة.')}
${branch('up','#F1EAFE','#7C3AED','رفع دفعة جديدة','قالب فئة أو ملف سوق آخر، تحقق صفاً صفاً وإعادة رفع المصحح فقط.')}
${branch('euro','#E7F6EF','#047857','أسعار جماعية','تنزيل ورفع أسعار العروض، وحدود دنيا تحمي هامشك.')}
${branch('box','#EAF1FE','#2563EB','مخزون جماعي','تحديث كميات وحالة بيع دفعة وحدة مع سجل عمليات.')}
${branch('star','#FBF3DC','#92600A','جودة المحتوى','درجة واقتراحات مرتبة بالأثر على التحويل.')}
${branch('shield','#FDECEC','#C81E1E','الامتثال','وثائق فئة مقيدة وحقوق بيع ومراجعة قبل النفاذ.')}
${branch('tag','#E7F6EF','#047857','عمولة مخفضة','فرص تخفيض عمولة ونتائجها لكل منتج مؤهل.')}
${branch('doc','#EEF2F9','#33415E','المسودات','منتجات ناقصة ما بتظهر للزبون حتى تكتمل.')}
${branch('box','#F1EAFE','#7C3AED','المتغيرات','لون ومقاس وعدد قطع تحت منتج واحد بعروض مستقلة.')}
</div>`;
S.orders=`
<div class="row">
${kpi('إجمالي الطلبات','cart','#EAF1FE','#2563EB','212','طلب مسجل','')}
${kpi('جديد','box','#E7F6EF','#047857','25','بانتظار التأكيد','<span class="pill g">عالجها اليوم</span>')}
${kpi('قيد التجهيز','box','#FEF3E2','#B45309','0','يتم تحضيرها الآن','')}
${kpi('تم الشحن','truck','#EAF1FE','#2563EB','183','بالطريق للعميل','')}
${kpi('ملغي / مرتجع','ret','#FDECEC','#C81E1E','4','متابعة السجل','')}
</div>
${tabs([['شحن عبر BORVAT',25],['شحن ذاتي',0],['مخزون المنصة',0],['تم الشحن',183],['طلبات فواتير',15],['مرتجعات',6]])}
<div class="banner"><span style="font-size:26px">⏱️</span><div style="flex:1"><b>25 طلباً جديداً بانتظار المعالجة — موعد القطع اليوم 16:00</b><p>راجع مواعيد التسليم لتجهيزها في الوقت المحدد. الافتراضي يعرض كل المفتوح، بلا فراغ مضلل.</p></div>
<button class="btn">عرض الطلبات الجديدة</button><button class="btn w">قائمة انتقاء</button><button class="btn w">ملصقات جماعية</button></div>
${chips([['الكل',212],['جديد',25],['قيد التجهيز',0],['تم تأكيد الطلب',0],['انتظار الشحن',0],['تم الشحن',183],['تم التسليم',0],['ملغي',4],['مرتجع',0],['طلبات متأخرة',6]])}
<div class="filters"><input placeholder="ابحث برقم الطلب أو المنتج أو العميل أو كود التتبع…" style="flex:1;min-width:240px">
<select><option>القناة: الكل</option><option>bol</option><option>BORVAT</option><option>متجر سروح</option></select>
<select><option>المتجر: الكل</option></select><select><option>الشركة: الكل</option></select>
<select><option>الترتيب: الأحدث</option><option>موعد التسليم</option><option>القيمة</option></select>
<button class="btn w">تصدير</button><button class="btn">+ إضافة طلب</button></div>
<div class="card" style="margin-top:16px;padding:8px 22px 16px"><table><thead><tr><th>#</th><th>رقم الطلب</th><th>المنتج</th><th>الكمية</th><th>القيمة</th><th>الحالة</th><th>تاريخ الطلب</th><th></th></tr></thead><tbody>
${[['QA-1420','🧴','مرطب اليدين بزيت اللوز','8400000000120',1,'€16.70','g','جديد','20 ديسمبر 10:07'],['QA-1419','🧼','صابون اللافندر الطبيعي','8400000000110',4,'€46.40','r','جديد · متأخر','20 ديسمبر 09:38'],['QA-1418','🛏️','منشفة قطنية بيضاء 140×70','8400000000100',3,'€43.50','b','تم الشحن · بلا كود شحن','20 ديسمبر 09:09'],['QA-1417','🌹','صابون الورد الدمشقي','8400000000150',2,'€22.20','g','جديد','20 ديسمبر 08:41'],['QA-1415','🧴','مرطب اليدين بزيت اللوز','8400000000120',4,'€66.80','b','تم الشحن','20 ديسمبر 07:43']].map((o,i)=>`<tr><td class="num">${i+1}</td><td><b class="num" style="color:#2563EB">#${o[0]}</b><small class="mut">bol · FBR</small></td><td><div class="prod">${thumb('linear-gradient(145deg,#EEF2F9,#E0EAFF)',o[1])}<div><b>${o[2]}</b><small class="mut num">${o[3]}</small></div></div></td><td class="num">${o[4]}</td><td><b class="num">${o[5]}</b></td><td><span class="pill ${o[6]}">${o[7]}</span></td><td class="num">${o[8]}</td><td><button class="btn sm">معالجة</button></td></tr>`).join('')}
</tbody></table><div class="foot"><span>إجمالي المبيعات <b class="num">€7,543.10</b> · متوسط قيمة الطلب <b class="num">€36.26</b></span><div class="pg"><button>›</button><button class="on">1</button><button>2</button><button>3</button><button>‹</button></div></div></div>
<div class="grid">
${branch('truck','#EAF1FE','#2563EB','شحن عبر BORVAT','تجميع بموعد التسليم لمركز التجميع، ملصق جاهز، وتأكيد تجهيز بكبسة.')}
${branch('box','#FEF3E2','#B45309','شحن ذاتي','ناقل وتتبع يدوي وإثبات شحن، ومهلة إدخال الكود واضحة.')}
${branch('box','#F1EAFE','#7C3AED','مخزون المنصة','طلبات بتنفذ من مخزونك عندنا، متابعة حالة بلا تجهيز منك.')}
${branch('inv','#E7F6EF','#047857','طلبات فواتير','العميل يطلب فاتورة رسمية، بتصدرها أو ترفع PDF، والمنصة بتوصلها وبتغلق الطلب.','افتح طلبات الفواتير')}
</div>`;


S.returns=`
<div class="row">
${kpi('مرتجعات مفتوحة','ret','#FDECEC','#C81E1E','72','بدها قرار','<span class="pill r">6 بمهلة اليوم</span>')}
${kpi('بانتظار الفحص','eye','#FEF3E2','#B45309','18','وصلت المستودع','')}
${kpi('استرداد جارٍ','euro','#EAF1FE','#2563EB','11','€214.60 هذا الأسبوع','')}
${kpi('نسبة المرتجع','chart','#F1EAFE','#7C3AED','7.7%','متوسط الفئة 6.9%','<span class="pill a">أعلى من الفئة</span>')}
</div>
${chips([['الكل',72],['بمهلة اليوم',6],['بانتظار وصول',24],['بانتظار فحص',18],['قرار استرداد',11],['مغلق',340]])}
<div class="filters"><input placeholder="ابحث برقم المرتجع أو الطلب أو كود التتبع…" style="flex:1;min-width:240px">
<select><option>السبب: الكل</option><option>غيّر رأيه</option><option>منتج معطّل</option><option>مقاس/لون خطأ</option></select>
<button class="btn">+ مرتجع جديد يدوي</button></div>
<div class="card" style="margin-top:16px;padding:8px 22px 16px"><table><thead><tr><th>المرتجع</th><th>المنتج</th><th>السبب</th><th>حالة الفحص</th><th>مهلة القرار</th><th>الاسترداد</th><th></th></tr></thead><tbody>
${[['RMA-8841','QA-1398','🧼','صابون اللافندر الطبيعي','غيّر رأيه','سليم · يرجع للمخزون','اليوم 18:00','r','€11.60'],['RMA-8839','QA-1391','🫙','علبة تخزين زجاجية','وصل مكسوراً','تالف · إتلاف','بكرا','a','€15.10'],['RMA-8835','QA-1387','🧴','مرطب اليدين بزيت اللوز','منتج معطّل','بانتظار فحص','بعد يومين','b','€16.70']].map(r=>`<tr><td><b class="num" style="color:#2563EB">${r[0]}</b><small class="mut num">طلب ${r[1]} · DHL تتبع قابل للنقر</small></td><td><div class="prod">${thumb('linear-gradient(145deg,#EEF2F9,#E0EAFF)',r[2])}<b>${r[3]}</b></div></td><td>${r[4]}</td><td>${r[5]}</td><td><span class="pill ${r[7]}">${r[6]}</span></td><td><b class="num">${r[8]}</b></td><td><button class="btn sm">معالجة</button></td></tr>`).join('')}
</tbody></table>${pager('كل بطاقة فيها القرار قبل الكبسة: استرداد، استبدال، إصلاح، أو رفض مسبب')}</div>
<div class="grid">
${branch('shield','#E7F6EF','#047857','فحص وقرار','تأكيد استلام وفحص حالة ومبلغ وخصومات، وإغلاق موثق.')}
${branch('chart','#F1EAFE','#7C3AED','أسباب ورؤى','نسبة مرتجع كل منتج مقابل فئته وإجراء مقترح لخفضها.')}
${branch('plus','#EAF1FE','#2563EB','إنشاء يدوي','مرتجع بلا إشعار مسبق: طلب ومنتج وسبب وطريقة إرجاع.')}
</div>`;
S.support=`
${tabs([['نظرة عامة',4],['رؤى'],['رضا العملاء'],['رسائل قياسية'],['إعدادات']])}
${chips([['الكل',31],['جديد',4],['متأخر',2],['بانتظار رد',9],['محوّل',3],['أعيد فتحه',1]])}
<div class="cols"><div class="card" style="padding:8px 22px 16px"><table><thead><tr><th>الموضوع</th><th>القناة</th><th>مهلة الرد</th><th>الحالة</th></tr></thead><tbody>
${[['منتج معطّل — مرطب اليدين','QA-1418','واتساب','باقي ساعتان','r','متأخر'],['وين طلبي؟','QA-1420','بريد','باقي 5 ساعات','a','جديد'],['مرتجع وإلغاء','QA-1391','هاتف','بكرا','b','بانتظار رد'],['طلب فاتورة شركة','QA-1402','بريد','بكرا','g','تم الرد']].map(c=>`<tr><td><b>${c[0]}</b><small class="mut num">طلب ${c[1]} · بسياق المنتج والطلب</small></td><td>${c[2]}</td><td>${c[3]}</td><td><span class="pill ${c[4]}">${c[5]}</span></td></tr>`).join('')}
</tbody></table>${pager('رد وإرفاق وتحويل وإغلاق من نفس المحادثة')}</div>
<div style="display:grid;gap:16px"><div class="card"><h2>مهلة الرد SLA</h2><div class="hint">زمن الرد بينعكس بدرجة أدائك</div>
<div style="display:flex;gap:18px;margin-top:16px;justify-content:space-around">${ring(92,'92%','ضمن المهلة','#059669')}${ring(78,'4.1س','متوسط الرد','#2563EB')}${ring(88,'88%','رضا العملاء','#7C3AED')}</div></div>
<div class="card"><h2>قوالب رد جاهزة</h2><div class="hint">رسائل قياسية بصوت متجرك</div>
<div class="alert"><div style="flex:1"><b>تأكيد استلام مرتجع</b><small class="mut">استلمنا مرتجعك وعم نفحصه…</small></div><button class="btn sm w">استخدم</button></div>
<div class="alert"><div style="flex:1"><b>اعتذار عن تأخير شحن</b><small class="mut">طلبك تأخر بسبب الناقل وموعدك الجديد…</small></div><button class="btn sm w">استخدم</button></div>
<div class="alert"><div style="flex:1"><b>إرسال فاتورة</b><small class="mut">فاتورتك الرسمية مرفقة، شكراً لثقتك…</small></div><button class="btn sm w">استخدم</button></div></div></div></div>`;
S.invoices=`
<div class="row">
${kpi('طلبات فواتير ناطرة','inv','#FDECEC','#C81E1E','3','مهلتها اليوم وبكرا','<span class="pill r">أصدرها الآن</span>')}
${kpi('فواتير صادرة هذا الشهر','doc','#E7F6EF','#047857','41','ترقيم متسلسل لكل شركة','')}
${kpi('إشعارات دائنة','ret','#FEF3E2','#B45309','4','مربوطة بمرتجعها وفاتورتها','')}
${kpi('فواتير BORVAT لك','euro','#EAF1FE','#2563EB','€312.40','عمولات ورسوم الفترة','')}
</div>
<div class="card" style="margin-top:20px"><div class="cardhead"><div><h2>${ic('inv',20,'#C81E1E')} طلبات فواتير العملاء</h2><div class="hint">العميل طلب فاتورة رسمية — أصدرها من هنا أو ارفع PDF، والمنصة بتوصلها وبتغلق الطلب</div></div>
<button class="btn sp">إصدار الكل دفعة وحدة</button></div>
<table><thead><tr><th>الطلب</th><th>الزبون / الشركة</th><th>BTW · KvK</th><th>المبلغ شامل BTW</th><th>المهلة</th><th></th></tr></thead><tbody>
${[['QA-1402','شركة النور للتجارة','NL8123.45.678.B01 · 87654321','€184.20','اليوم','r'],['QA-1396','مكتب أمستردام للتصميم','NL8234.56.789.B01 · 76543210','€96.50','بكرا','a'],['QA-1389','زبون فردي — فاتورة رسمية','—','€43.50','بعد يومين','b']].map(r=>`<tr><td><b class="num" style="color:#2563EB">#${r[0]}</b></td><td><b>${r[1]}</b></td><td class="num">${r[2]}</td><td><b class="num">${r[3]}</b></td><td><span class="pill ${r[5]}">${r[4]}</span></td><td><button class="btn sm w">معاينة</button> <button class="btn sm">أصدر وأرسل</button> <button class="btn sm w">ارفع PDF</button></td></tr>`).join('')}
</tbody></table></div>
<div class="cols"><div class="card" style="padding:8px 22px 16px"><div class="cardhead" style="padding-top:14px"><div><h2>فواتيري الصادرة</h2><div class="hint">سلسلة ترقيم مستقلة لكل شركة — ما بتختلط</div></div>
<div class="sp" style="display:flex;gap:8px"><button class="btn sm w">تنزيل الكل ZIP</button><button class="btn sm w">تصدير للمحاسبة</button><button class="btn sm">+ إصدار يدوي</button></div></div>
<table><thead><tr><th>رقم الفاتورة</th><th>الطلب</th><th>المبلغ</th><th>الحالة</th><th></th></tr></thead><tbody>
${[['INV-2026-0141','QA-1415','€66.80','g','صادرة · وصلت الزبون'],['INV-2026-0140','QA-1411','€28.40','g','صادرة · وصلت الزبون'],['مسودة','QA-1420','€16.70','a','ناطرة إصدار']].map(r=>`<tr><td><b class="num">${r[0]}</b></td><td class="num">#${r[1]}</td><td><b class="num">${r[2]}</b></td><td><span class="pill ${r[3]}">${r[4]}</span></td><td><button class="btn sm w">${ic('dl',14)} PDF</button> <button class="btn sm w">إعادة إرسال</button></td></tr>`).join('')}
</tbody></table></div>
<div style="display:grid;gap:16px"><div class="card"><h2>إشعارات دائنة</h2><div class="hint">على إلغاء أو مرتجع، مربوطة بالأصلية</div>
<div class="alert"><div style="flex:1"><b class="num">CN-2026-0004</b><small class="mut num">مرتجع RMA-8839 · فاتورة INV-2026-0132</small></div><b class="num">−€15.10</b></div>
<div class="alert"><div style="flex:1"><b class="num">CN-2026-0003</b><small class="mut num">إلغاء طلب QA-1413</small></div><b class="num">−€22.20</b></div></div>
<div class="card"><h2>إعدادات الفوترة</h2>
<div class="setrow"><div style="flex:1"><b>إصدار تلقائي مع كل طلب</b><p>فاتورة لكل طلب، وبتوصل للعميل عند طلبه</p></div><button class="switch on" onclick="this.classList.toggle('on')"></button></div>
<div class="setrow"><div style="flex:1"><b>بيانات الشركة على الفاتورة</b><p>الاسم والعنوان وBTW وKvK والشعار</p></div><button class="btn sm w">عدّل</button></div>
<div class="setrow"><div style="flex:1"><b>رفع فاتورة PDF للأرشفة</b><p>فواتير صادرة خارج المنصة بتنحفظ بسجلها</p></div><button class="btn sm w">ارفع</button></div></div></div></div>`;
S.finance=`
${tabs([['المالية'],['العمولات'],['DAC7 والتقارير الضريبية']])}
<div class="hero" style="margin-top:18px"><div style="display:flex;gap:26px;flex-wrap:wrap;align-items:center">
<div style="flex:1;min-width:260px"><small style="color:#93A9D4;font-weight:800">فترة الفوترة الحالية · 1–31 ديسمبر · آخر تحديث اليوم 09:40</small>
<h2 style="margin-top:8px">مستحقك المؤقت <em class="num">€1,284.40</em></h2>
<p>الفاتورة بتصدر 31 ديسمبر، والقبض المتوقع 28 ديسمبر على حسابك البنكي. الرقم مؤقت وبيتحدث مع كل طلب ومرتجع.</p>
<div class="hrow"><button class="btn">تفصيل البنود</button><button class="btn w">تصدير CSV</button></div></div>
<div style="display:flex;gap:14px">${ring(78,'78%','من الفترة','#38BDF8')}${ring(92,'92%','مبيعات محققة','#34D399')}</div></div></div>
<div class="cols"><div class="card"><h2>وين راح كل يورو؟</h2><div class="hint">تفصيل الفترة الحالية قابل للمطابقة المحاسبية</div>
<table><tbody>
${[['مبيعات شامل BTW','€1,842.10',''],['عمولات BORVAT (حسب الفئة)','−€168.30','r'],['شحن وملصقات','−€214.60','r'],['مرتجعات واستردادات','−€96.40','r'],['إعلانات ممولة','−€78.40','r'],['المستحق المؤقت','€1,284.40','g']].map(r=>`<tr><td>${r[0]}</td><td style="text-align:left"><b class="num" ${r[2]==='g'?'style="color:#047857"':r[2]==='r'?'style="color:#C81E1E"':''}>${r[1]}</b></td></tr>`).join('')}
</tbody></table><div style="margin-top:14px">${spark('0,38 30,34 60,30 90,32 120,24 150,20 180,16 220,10','#059669')}</div>
<small class="mut">المستحق اليومي آخر 14 يوماً</small></div>
<div style="display:grid;gap:16px"><div class="card"><h2>العمولات</h2><div class="hint">حسب الفئة، وبتفصيل لكل منتج</div>
<div class="alert"><div style="flex:1"><b>عناية وجمال · 10%</b><small class="mut num">مبيعات €912 · عمولة €91.20</small></div><span class="pill g">مخفضة لـ5 منتجات</span></div>
<div class="alert"><div style="flex:1"><b>منزل ومطبخ · 8%</b><small class="mut num">مبيعات €640 · عمولة €51.20</small></div><button class="btn sm w">التفصيل</button></div>
<div class="alert"><div style="flex:1"><b>اعتراض على رسم شحن</b><small class="mut">من مكان الرسم نفسه، بمبرر ومرفقات</small></div><button class="btn sm w">اعترض</button></div></div>
<div class="card"><h2>DAC7 والامتثال الضريبي</h2><div class="hint">بياناتك المبلّغة وكشوفك السنوية</div>
<div class="alert"><span class="pill g">مكتمل</span><div style="flex:1"><b>بيانات البائع</b><small class="mut">هوية وشركة وحساب دفع موثقة</small></div><button class="btn sm w">عرض</button></div>
<div class="alert"><span class="pill b">2026</span><div style="flex:1"><b>كشف DAC7 السنوي</b><small class="mut">قابل للتنزيل عند إغلاق السنة</small></div><button class="btn sm w">تنزيل</button></div></div></div></div>
<div class="card" style="margin-top:16px;padding:8px 22px 16px"><div class="cardhead" style="padding-top:14px"><div><h2>سجل فواتير البيع الشهرية</h2><div class="hint">بحث برقم فاتورة أو رقم طلب</div></div>
<input class="sp" placeholder="ابحث برقم كامل…" style="border:1px solid var(--line);border-radius:12px;padding:10px 14px;font-family:inherit"></div>
<table><thead><tr><th>رقم الفاتورة</th><th>الفترة</th><th>المبلغ</th><th>الحالة</th><th>موعد الدفع</th><th></th></tr></thead><tbody>
${[['SF-2026-11','نوفمبر 2026','€2,140.75','g','تم القبض','5 ديسمبر'],['SF-2026-10','أكتوبر 2026','€1,986.20','g','تم القبض','5 نوفمبر'],['SF-2026-12','ديسمبر 2026','€1,284.40','b','مؤقتة','28 ديسمبر']].map(r=>`<tr><td><b class="num">${r[0]}</b></td><td>${r[1]}</td><td><b class="num">${r[2]}</b></td><td><span class="pill ${r[3]}">${r[4]}</span></td><td>${r[5]}</td><td><button class="btn sm w">تنزيل فاتورة</button> <button class="btn sm w">تنزيل تفصيل</button></td></tr>`).join('')}
</tbody></table></div>`;


S.promos=`
${tabs([['مباشر الآن',6],['مخطط',229],['عروضي',2],['نتائج الحملات']])}
<div class="banner"><span style="font-size:26px">🎁</span><div style="flex:1"><b>نوع جديد: اشترِ X واحصل على Y مجاناً</b><p>أهليتك واضحة قبل الاشتراك، والخصم بينحسب على هامشك قبل ما توافق.</p></div>
<button class="btn">أنشئ عرضي</button><button class="btn w">تقويم الحملات</button></div>
<div class="grid">
${[['عروض الشتاء الكبرى','NL · BE','20–27 ديسمبر','42 منتجاً','خصم حتى 25%','g','مباشر الآن'],['أسبوع العناية','NL','5–12 يناير','18 منتجاً','خصم 15%','b','مخطط · مؤهل'],['عرضي: 2+1 صابون','NL · BE','حتى نفاد المخزون','3 منتجات','الثالث مجاناً','v','عرضي · مباشر']].map(c=>`<div class="branch"><span class="pill ${c[5]}">${c[6]}</span><b style="display:block;margin-top:12px;font-size:17px">${c[0]}</b><p>${c[1]} · ${c[2]}<br>${c[3]} · ${c[4]}</p><span class="go">التفاصيل والمنتجات المؤهلة ←</span></div>`).join('')}
</div>
<div class="card" style="margin-top:16px"><h2>أسعار العروض جماعياً</h2><div class="hint">تنزيل منتجات العروض الحية ورفع أسعارها دفعة وحدة، مع حد أدنى يحمي هامشك</div>
<div style="display:flex;gap:10px;margin-top:16px;flex-wrap:wrap"><button class="btn w">${ic('dl',16)} تنزيل ملف العروض</button><button class="btn w">${ic('up',16)} رفع أسعار جماعي</button><button class="btn w">نتائج آخر حملة: +31% مبيعات</button></div></div>`;
S.ads=`
<div class="banner" style="background:linear-gradient(90deg,#F1EAFE,#F7F2FF);border-color:#DCCBFB"><span style="font-size:26px">⚖️</span><div style="flex:1"><b>قاعدة BORVAT: ممّول لا يعني أول</b><p>الإعلان بيظهر موسوماً «ممّول» وما بيقدر يشتري الظهور الأول. الظهور الأول بينكسب بالسعر والتسليم والأداء.</p></div></div>
<div class="row">
${kpi('إنفاق الشهر','mega','#F1EAFE','#7C3AED','€78.40','من ميزانية €150','<span class="pill v">52%</span>')}
${kpi('مبيعات من الإعلان','euro','#E7F6EF','#047857','€412.60','عائد 5.3× الإنفاق','<span class="pill g">ROAS 5.3</span>')}
${kpi('نقرات','eye','#EAF1FE','#2563EB','1,284','نسبة نقر 2.8%','')}
${kpi('طلبات من الإعلان','cart','#FEF3E2','#B45309','27','متوسط طلب €15.28','')}
</div>
<div class="grid">
${branch('mega','#F1EAFE','#7C3AED','منتجات ممولة','حملة بميزانية يومية وحد أقصى للنقرة، وإيقاف فوري عند بلوغ الحد.','أنشئ حملة')}
${branch('box','#EAF1FE','#2563EB','رفوف العلامة','واجهة علامتك داخل نتائج البحث وفئاتك.','فعّل الرف')}
${branch('chart','#E7F6EF','#047857','تقارير وميزانيات','إنفاق وحركة غير صالحة مستبعدة وتقرير لكل حملة.','افتح التقارير')}
</div>`;
S.analytics=`
${tabs([['مبيعات'],['تشكيلة'],['مرتجعات'],['كلمات بحث'],['فرص غير معروضة'],['علامة'],['تقارير مجدولة']])}
<div class="cols"><div class="card"><div class="cardhead"><div><h2>قمع الشراء — آخر 30 يوماً</h2><div class="hint">وين بيضيع الزبون قبل ما يشتري</div></div><button class="btn sm w sp">تصدير</button></div>
${[['مشاهدات منتجات','48,210',100,'#2563EB'],['زيارات صفحة منتج','12,640',62,'#06B6D4'],['أضاف للسلة','2,318',34,'#7C3AED'],['بدأ الدفع','1,104',20,'#D97706'],['اشترى','842',14,'#059669']].map(f=>`<div style="margin-top:15px"><div style="display:flex;justify-content:space-between;font-size:13.5px"><b>${f[0]}</b><b class="num">${f[1]}</b></div><div class="bar" style="height:11px"><i style="width:${f[2]}%;background:${f[3]}"></i></div></div>`).join('')}
<div class="foot"><span>تحويل الزيارة لشراء</span><b class="num">6.7% · أعلى من فئتك (5.1%)</b></div></div>
<div style="display:grid;gap:16px"><div class="card"><h2>كلمات بحث ومركزك فيها</h2><div class="hint">حتى 4 كلمات مقارنة: بحث ونقرات ومركز</div>
<table><tbody>${[['مرطب يدين','الأول','g','↑2'],['صابون طبيعي','الثالث','b','—'],['منشفة قطنية','الخامس','a','↓1']].map(k=>`<tr><td><b>${k[0]}</b></td><td><span class="pill ${k[2]}">${k[1]}</span></td><td class="num">${k[3]}</td></tr>`).join('')}</tbody></table></div>
<div class="card"><h2>فرص منتجات غير معروضة</h2><div class="hint">طلب عالٍ بلا عرض منك بعد</div>
<div class="alert"><div style="flex:1"><b>كريم يدين بالشيا 75مل</b><small class="mut">درجة إمكانات 91 · سعر سوق €9.95 · عمولة مخفضة</small></div><button class="btn sm">اعرضه</button></div>
<div class="alert"><div style="flex:1"><b>ليفة حمام طبيعية</b><small class="mut">درجة إمكانات 84 · سعر سوق €6.50</small></div><button class="btn sm w">ادرسه</button></div></div></div></div>
<div class="grid">
${branch('chart','#EAF1FE','#2563EB','مبيعات','طلبات وإيراد وأكثر مبيعاً وصعوداً وهبوطاً ومقارنة فترة بفترة.')}
${branch('box','#E7F6EF','#047857','تشكيلة','لكل منتج: زيارات وتحويل ومنافسون وأيام مخزون وتوقع مبيعات.')}
${branch('ret','#FDECEC','#C81E1E','مرتجعات','نسبة وعدد ومؤشر مقابل الفئة وإجراء مقترح.')}
${branch('eye','#F1EAFE','#7C3AED','ظهور أول','حصتك من الظهور الأول لكل منتج ودولة وقناة.')}
</div>`;
S.perf=`
<div class="cols"><div class="card"><div class="cardhead"><div><h2>درجة جودة البائع</h2><div class="hint">خمسة معايير بأهداف معلنة — بتعرف بالضبط ليش درجتك هيك</div></div></div>
<div style="display:flex;gap:22px;align-items:center;margin-top:18px;flex-wrap:wrap">${ring(82,'82','من 100 · ذهبي','#D97706')}
<div style="flex:1;min-width:240px">${[['تسليم في الوقت','93.5%','الهدف 93%','g','فوق الهدف'],['إلغاءات','0%','الهدف أقل من 2%','g','ممتاز'],['رد على العملاء','4.4% تأخير','الهدف أقل من 4.9%','g','ضمن الهدف'],['تتبع الشحن','100%','الهدف 98%','g','كامل'],['مرتجعات','7.7%','الهدف أقل من 6.9%','r','فوق الهدف']].map(m=>`<div class="alert"><div style="flex:1"><b>${m[0]}</b><small class="mut">${m[2]}</small></div><b class="num">${m[1]}</b><span class="pill ${m[3]}">${m[4]}</span></div>`).join('')}</div></div>
<div class="banner"><span style="font-size:24px">🎯</span><div style="flex:1"><b>خطة الوصول 90+</b><p>اخفض مرتجعات الصابون بإصلاح وصف المقاس، ودرجتك بتصير 88. أثر الدرجة: ظهور أول أوسع ومزايا حملات.</p></div></div></div>
<div style="display:grid;gap:16px">
<div class="card"><h2>إنذارات Strikes</h2><div class="hint">أسبوع دون الهدف = إنذار · السابع = إغلاق دائم</div>
<div style="display:flex;gap:7px;margin-top:16px">${[1,2,3,4,5,6,7].map(i=>`<div style="flex:1;height:14px;border-radius:8px;background:${i<=6?'linear-gradient(90deg,#F59E0B,#E11D2E)':'#EDF1F8'}"></div>`).join('')}</div>
<div class="foot"><span>عندك 6 من 7 — أسبوع نظيف واحد بيبعد الخطر</span><button class="link">سجل الأسابيع ←</button></div></div>
<div class="card"><h2>نقاط السياسة والتقييمات</h2>
<div class="alert"><span class="pill g">100/100</span><div style="flex:1"><b>نقاط سياسة كاملة</b><small class="mut">لا مخالفات · الصفر يعني إغلاق</small></div></div>
<div class="alert"><span class="pill gold">71%</span><div style="flex:1"><b>تقييمات بائع إيجابية</b><small class="mut num">129 تقييماً آخر 12 شهراً</small></div><button class="btn sm w">كل التقييمات</button></div>
<div class="alert"><span class="pill b">8.4</span><div style="flex:1"><b>تقييم المتجر العام</b><small class="mut">تسليم وشحن وخدمة</small></div></div></div></div></div>`;
S.rewards=`
<div class="hero"><div style="display:flex;gap:26px;flex-wrap:wrap;align-items:center">
<div style="flex:1;min-width:260px"><span class="pill gold">★ المستوى الذهبي</span>
<h2 style="margin-top:14px">الذهبي <em>بينكسب</em> ما بينشرى</h2>
<p>درجتك 82 وأداؤك ثابت. حافظ على أسبوع نظيف وبتفتح مزايا المستوى التالي: عمولة مخفضة أوسع وأولوية حملات.</p></div>
<div style="display:flex;gap:14px">${ring(82,'82','درجتك','#F59E0B')}${ring(64,'64%','للمستوى التالي','#38BDF8')}</div></div></div>
<div class="grid">
${branch('tag','#FBF3DC','#92600A','عمولة مخفضة','5 منتجات مؤهلة الآن، وبتوسع مع درجتك.','شوف المؤهل')}
${branch('mega','#F1EAFE','#7C3AED','أولوية حملات','دخول مبكر لحملات الموسم قبل فتحها للكل.','تقويم الحملات')}
${branch('shield','#E7F6EF','#047857','حماية بائع','تغطية مرتجع تالف بلا خطأ منك حتى حد شهري.','شروط الحماية')}
${branch('star','#EAF1FE','#2563EB','شارة ذهبي','شارة ثقة على متجرك ومنتجاتك بيشوفها الزبون.','معاينة المتجر')}
</div>`;
S.team=`
<div class="card" style="padding:8px 22px 16px"><div class="cardhead" style="padding-top:14px"><div><h2>أعضاء الفريق</h2><div class="hint">كل واحد بحسابه وصلاحياته — بلا كلمة سر مشتركة</div></div>
<button class="btn sp">+ دعوة عضو</button></div>
<table><thead><tr><th>العضو</th><th>الدور</th><th>المنتجات</th><th>الطلبات</th><th>المالية</th><th>الإعدادات</th><th>الحالة</th></tr></thead><tbody>
${[['سام','مالك · مشرف عام','✓','✓','✓','✓','g','نشط'],['محمد','مشرف مخصص','✓','✓','—','—','g','نشط'],['ليلى','مستودع','—','✓','—','—','g','نشط'],['عمر','محاسب','—','—','✓','—','a','دعوة ناطرة']].map(m=>`<tr><td><div class="prod"><span class="thumb" style="background:linear-gradient(145deg,#DBEAFE,#93C5FD);border-radius:50%">${m[0][0]}</span><b>${m[0]}</b></div></td><td>${m[1]}</td><td>${m[2]}</td><td>${m[3]}</td><td>${m[4]}</td><td>${m[5]}</td><td><span class="pill ${m[6]}">${m[7]}</span></td></tr>`).join('')}
</tbody></table>${pager('إيقاف عضو فوري بلا حذف، وسجل نشاط لكل واحد')}</div>
<div class="grid">
${branch('shield','#E7F6EF','#047857','صلاحية لكل قسم','البائع ما بيشوف المالية، والمستودع ما بيشوف الأسعار.')}
${branch('doc','#EAF1FE','#2563EB','سجل نشاط','مين عمل شو ومتى، بكل قسم.')}
${branch('key','#F1EAFE','#7C3AED','وصول آمن','تحقق بخطوتين ودعوات بمهلة انتهاء.')}
</div>`;

S.register=`
<div class="card regsteps"><div class="steps">${[['ربط الحساب','اكتمل','done'],['سحب البيانات','اكتمل','done'],['إكمال الناقص','الخطوة الحالية','now'],['مراجعة','قيد الانتظار',''],['تفعيل','قيد الانتظار','']].map((x,i)=>`<div class="step ${x[2]}"><div class="dot">${x[2]==='done'?'✓':i+1}</div><b>${x[0]}</b><small class="${x[2]==='now'?'pill b':''}">${x[1]}</small></div>`).join('')}</div></div>
<div class="cols regcols">
<div>
<div class="card"><div class="cardhead"><div><h2>متجر الاختبار الشمالي</h2><div class="hint"><span class="pill a">● مسودة</span> <span class="pill g">✓ متصل عبر BORVAT</span></div></div>
<div class="reglogo">${ic('box',26,'#2563EB')}<small>شعار المتجر<br>JPG أو PNG</small></div></div>
<div class="reggrid">
${[['اسم الشركة','Example Store B.V.','doc',1],['رقم KvK','11000000','doc',1],['رقم BTW','NL000000000B00','shield',1],['عنوان الإرجاع','غير مكتمل','ret',0],['عنوان المتجر','Teststraat 1, 3000 AA Rotterdam, NL','home',1],['البريد الإلكتروني','test@example.test','chat',1]].map(f=>`<div class="regfield"><small>${f[0]} <span class="ic" style="background:#EAF1FE;color:#2563EB">${ic(f[2],15)}</span></small><b class="${f[3]?'':'bad'} num">${f[1]}</b><span class="${f[3]?'ok':'bad'}">${f[3]?'✓':'✕'}</span></div>`).join('')}
</div>
<div class="reggrid">
<div class="regfield sup"><small>المشرف على المتجر</small><b>مشرف الشركة</b><span class="ok">✓</span></div>
<div class="regfield"><small>الحساب البنكي</small><b class="bad" id="reg-bank">غير مكتمل</b><span class="bad" id="reg-bank-x">✕</span></div>
<div class="regfield"><small>هاتف خدمة العملاء</small><b class="bad" id="reg-phone">غير مكتمل</b><span class="bad" id="reg-phone-x">✕</span></div>
</div>
<div class="foot"><span>ⓘ آخر قراءة لهوية الشركة من BORVAT · 20 ديسمبر 2026، 01:29 م</span><button class="link">عرض التفاصيل ‹</button></div>
<div class="row" style="justify-content:space-between;margin-top:14px"><button class="btn w">حفظ كمسودة</button><div class="row"><button class="btn w">${ic('inv',16)} قالب الفاتورة</button><button class="link bad">إيقاف المتجر</button><button class="btn" id="reg-next" disabled style="opacity:.45">متابعة إلى المراجعة ←</button></div></div>
</div>
<div class="card" style="margin-top:16px"><div class="setrow"><div style="flex:1"><b>المزامنة التلقائية</b><p>سحب بيانات الشركة والطلبات كل دقيقة — قراءة فقط</p></div><span class="pill g">مفعّلة</span><button class="switch on" onclick="this.classList.toggle('on')"></button></div></div>
</div>
<div>
<div class="card"><div class="row" style="justify-content:space-between;align-items:center"><div><h2>اكتمال البيانات</h2><div class="hint">أكمل البيانات الناقصة قبل التفعيل</div></div>${ring(69,'69%','','#2563EB')}</div>
<div class="bar" style="margin:12px 0"><i id="reg-bar" style="width:69%"></i></div>
${[['البيانات الأساسية',1],['العنوان والتواصل',0],['الشعار',0],['بيانات الإرجاع',0],['الحساب البنكي',0]].map(c=>`<div class="regcheck"><span class="${c[1]?'ok':'bad'}">${c[1]?'✓':'✕'}</span><b>${c[0]}</b><small class="${c[1]?'ok':'bad'}">${c[1]?'مكتمل':'ناقص'}</small></div>`).join('')}
</div>
<div class="card regmiss" style="margin-top:16px"><h2>⚠ عناصر تحتاج إلى إكمال</h2>
${[['هاتف خدمة العملاء','reg-phone','+31 6 0000 0000'],['شعار المتجر','reg-logo','تم رفع الشعار'],['عنوان الإرجاع','reg-ret','Teststraat 1, Rotterdam'],['اسم البنك','reg-bankname','Example Bank'],['رقم IBAN','reg-bank','NL00 BANK 0000 0000 00']].map(m=>`<div class="regcheck"><b>${m[0]}</b><button class="btn sm w" onclick="fillMissing(this,'${m[1]}','${m[2]}')">إضافة</button></div>`).join('')}
<p class="hint" id="reg-note">المتجر ما بينفتح قبل اكتمال الأساسيات — كل شركة وفواتيرها لحالها.</p></div>
</div></div>`;
let regPct=69,regLeft=5;
function fillMissing(btn,id,val){btn.disabled=true;btn.textContent='تم ✓';const el=document.getElementById(id);if(el){el.textContent=val;el.classList.remove('bad')}const x=document.getElementById(id+'-x');if(x){x.textContent='✓';x.className='ok'}regLeft--;regPct=Math.min(100,69+Math.round((5-regLeft)*31/5));const bar=document.getElementById('reg-bar');if(bar)bar.style.width=regPct+'%';if(regLeft===0){const n=document.getElementById('reg-next');n.disabled=false;n.style.opacity=1;document.getElementById('reg-note').textContent='اكتملت الأساسيات — جاهز للمراجعة ثم التفعيل.'}}

S.settings=`
<div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(320px,1fr))">
<div class="card"><h2>${ic('box',20,'#2563EB')} متجري</h2>
<div class="setrow"><div style="flex:1"><b>اسم ووصف وشعار المتجر</b><p>كما بيظهر للزبون بصفحة متجرك</p></div><button class="btn sm w">عدّل</button></div>
<div class="setrow"><div style="flex:1"><b>إجازة مؤقتة</b><p>إغلاق مؤقت مع إخفاء العروض وحفظ ترتيبك</p></div><button class="switch" onclick="this.classList.toggle('on')"></button></div>
<div class="setrow"><div style="flex:1"><b>وعد التسليم وموعد القطع</b><p class="num">قطع 16:00 · تسليم بكرا NL · يومان BE</p></div><button class="btn sm w">عدّل</button></div>
<div class="setrow"><div style="flex:1"><b>طريقة مرتجع وضمان</b><p>عنوان إرجاع وسياسة ضمان وإصلاح</p></div><button class="btn sm w">عدّل</button></div></div>
<div class="card"><h2>${ic('team',20,'#7C3AED')} الحساب والشركة</h2>
<div class="setrow"><div style="flex:1"><b>بيانات الشركة</b><p>KvK وBTW وعنوان مسجل موثق</p></div><span class="pill g">موثقة</span></div>
<div class="setrow"><div style="flex:1"><b>حقوق بيع فئات مقيدة</b><p>طلب حق بيع وخدمات إضافية بمراجعة</p></div><button class="btn sm w">اطلب</button></div>
<div class="setrow"><div style="flex:1"><b>مرسلون موثوقون</b><p>بريد مسموح لرسائل وفواتير باسمك</p></div><button class="btn sm w">إدارة</button></div>
<div class="setrow"><div style="flex:1"><b>تفضيلات تواصل</b><p>إشعارات طلب ومرتجع ومهلة بالبريد والموبايل</p></div><button class="switch on" onclick="this.classList.toggle('on')"></button></div></div>
<div class="card"><h2>${ic('euro',20,'#047857')} المالية والدفع</h2>
<div class="setrow"><div style="flex:1"><b>حساب القبض</b><p>IBAN موثق · دورة قبض أسبوعية</p></div><span class="pill g">موثق</span></div>
<div class="setrow"><div style="flex:1"><b>ضرائب وDAC7</b><p>بيانات مبلّغة وكشوف سنوية</p></div><button class="btn sm w">عرض</button></div>
<div class="setrow"><div style="flex:1"><b>فوترة تلقائية</b><p>فاتورة مع كل طلب بسلسلة شركتك</p></div><button class="switch on" onclick="this.classList.toggle('on')"></button></div></div>
<div class="card"><h2>${ic('key',20,'#B45309')} الخدمات والتكاملات</h2>
<div class="setrow"><div style="flex:1"><b>API ومفاتيح</b><p>ربط نظامك بالمخزون والطلبات</p></div><button class="btn sm w">إدارة</button></div>
<div class="setrow"><div style="flex:1"><b>شحن عبر BORVAT</b><p>ملصقات وأسعار ناقلين متفق عليها</p></div><span class="pill g">مفعّل</span></div>
<div class="setrow"><div style="flex:1"><b>مخزون المنصة</b><p>مخزونك عندنا وتجهيز منا</p></div><button class="btn sm w">فعّل</button></div>
<div class="setrow"><div style="flex:1"><b>تطبيقات ومقدمو خدمة</b><p>سوق تكاملات ووكلاء معتمدين</p></div><button class="btn sm w">تصفح</button></div></div>
</div>`;
const nav=document.getElementById('nav'),secs=document.getElementById('secs'),mnav=document.getElementById('mnav');
nav.innerHTML=NAVG.map(g=>`<div class="navgroup">${g[0]}</div>`+g[1].map(n=>`<button data-k="${n[0]}" onclick="go('${n[0]}')">${ic(n[1],19)}${n[2]}${n[3]?`<span class="cnt${n[4]?' hot':''} num">${n[3]}</span>`:''}</button>`).join('')).join('');
secs.innerHTML=Object.keys(S).map(k=>`<section class="sec" id="sec-${k}">${S[k]}</section>`).join('');
mnav.innerHTML=[['home','home','اليوم'],['orders','cart','طلبات',25],['products','box','منتجات'],['invoices','inv','فواتير',3],['finance','fin','مالية']].map(n=>`<button data-k="${n[0]}" onclick="go('${n[0]}')">${ic(n[1],21)}${n[2]}${n[3]?`<span class="cnt num">${n[3]}</span>`:''}</button>`).join('');
function go(k){document.querySelectorAll('.sec').forEach(s=>s.classList.remove('on'));
document.getElementById('sec-'+k).classList.add('on');
document.querySelectorAll('#nav button,.mnav button').forEach(b=>b.classList.toggle('on',b.dataset.k===k));
document.getElementById('title').textContent=TITLES[k][0];
document.getElementById('subtitle').textContent=TITLES[k][1];
document.getElementById('crumb').textContent=TITLES[k][0];
window.scrollTo({top:0});history.replaceState(null,'','#'+k)}
go((location.hash||'#home').slice(1) in S?(location.hash||'#home').slice(1):'home');
setInterval(()=>{const s=document.getElementById('cds');if(!s)return;let v=+s.textContent-1;if(v<0){v=59;const m=document.getElementById('cdm');m.textContent=String(+m.textContent-1).padStart(2,'0')}s.textContent=String(v).padStart(2,'0')},1000);

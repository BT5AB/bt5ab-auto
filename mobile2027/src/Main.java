package com.bt5ab.auto2027;
import android.app.*;
import android.os.*;
import android.content.*;
import android.graphics.*;
import android.graphics.drawable.*;
import android.view.*;
import android.widget.*;
import android.webkit.*;
import android.net.Uri;
import org.json.*;
import java.util.concurrent.*;
import java.util.*;
import java.time.Instant;

public class Main extends Activity {
    static final int SILVER=0xffe1e5eb, MUTED=0xffadb5c1, BLACK=0xff080d20,MINT=0xff61f5e3,ROSE=0xffff849e;
    final Handler ui=new Handler(Looper.getMainLooper());
    final ExecutorService io=Executors.newSingleThreadExecutor();
    Opening opening;
    LinearLayout root,body;
    ScrollView scroll;
    WebView web;
    String id="";
    final String platform=Engine.QX;
    TextView signal;
    int page;
    boolean busy;
    TextView message,live,caption,indicatorDetails;
    Candles chart;
    boolean wasRunning;
    int dp(int n){return (int)(getResources().getDisplayMetrics().density*n);}
    void pad(View v,int n){int d=dp(n);v.setPadding(d,d,d,d);}
    GradientDrawable panel(boolean light){
        return new Finish(this,light,dp(18));
    }
    LinearLayout stack(){LinearLayout l=new LinearLayout(this);l.setOrientation(LinearLayout.VERTICAL);return l;}
    TextView text(String s,int size,int color){
        TextView t=new TextView(this);t.setText(s);t.setTextSize(size);t.setTextColor(color);
        t.setGravity(Gravity.CENTER_VERTICAL|Gravity.RIGHT);t.setLineSpacing(dp(3),1);
        if(size>=21)t.setTypeface(Typeface.DEFAULT_BOLD);
        pad(t,9);body.addView(t);return t;
    }
    TextView card(String s){TextView t=text(s,16,SILVER);t.setBackground(panel(false));pad(t,16);return t;}
    Button button(String label,boolean primary,Runnable fn){
        Button b=new Button(this);b.setText(label);b.setTextSize(16);b.setAllCaps(false);b.setTypeface(Typeface.DEFAULT_BOLD);
        b.setTextColor(primary?BLACK:SILVER);b.setBackground(panel(primary));b.setOnClickListener(v->{if(!busy)fn.run();});
        LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,dp(54));p.topMargin=dp(10);body.addView(b,p);return b;
    }
    EditText field(String label,int type,String initial){
        text(label,14,MUTED);EditText f=new EditText(this);f.setSingleLine();f.setInputType(type);f.setText(initial);
        f.setBackground(panel(false));pad(f,12);f.setTextColor(Color.WHITE);f.setTextSize(17);body.addView(f);return f;
    }
    int icon(){return getApplicationInfo().icon;}
    ImageView copyLogo(int size){
        ImageView v=new ImageView(this);v.setImageResource(icon());v.setScaleType(ImageView.ScaleType.FIT_CENTER);
        LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(dp(size),dp(size));p.gravity=Gravity.CENTER_HORIZONTAL;
        body.addView(v,p);return v;
    }
    @SuppressWarnings("deprecation")
    public void onCreate(Bundle state){
        super.onCreate(state);

        root=stack();root.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);root.setBackgroundColor(BLACK);
        root.setOnApplyWindowInsetsListener((v,in)->{v.setPadding(in.getSystemWindowInsetLeft(),in.getSystemWindowInsetTop(),in.getSystemWindowInsetRight(),in.getSystemWindowInsetBottom());return in;});
        setContentView(root);
        opening=new Opening(this,()->{
            opening=null;
            Radar r=Radar.instance;
            if(r!=null)id=r.id;
            show(id.isEmpty()?0:1);
        });
        root.addView(opening,-1,-1);
        opening.post(opening::start);
        ui.post(refresh);
    }
    final Runnable refresh=new Runnable(){public void run(){
        Radar session=Radar.instance;
        if(page==12&&hasWindowFocus()){
            displayChannel();
            if(!reading&&SystemClock.elapsedRealtime()>=nextRead)readChannel();
        }
        if(page==8&&session!=null&&lastUpdate!=session.updated){
            int pos=scroll.getScrollY();show(8);scroll.post(()->scroll.scrollTo(0,pos));
        }
        if(signal!=null){
            String note=session==null?"":session.activeSignal();
            signal.setText(note.isEmpty()?"لا توجد إشارة حديثة":note+" • راجع السعر والعائد يدوياً");
        }
        if(live!=null&&page==1){
            if(wasRunning!=(session!=null))show(1);
            live.setText(Radar.status);
            if(session!=null){
                chart.update(session.latest);
                caption.setText(session.caption);
                indicatorDetails.setText(session.details);
            }
        }
        ui.postDelayed(this,2000);
    }};
    void show(int n){
        feedGeneration++;reading=false;posts=Collections.emptyList();feedState=feedRows=null;
        page=n;live=null;signal=null;root.removeAllViews();scroll=new ScrollView(this);body=stack();pad(body,17);
        scroll.addView(body);root.addView(scroll,new LinearLayout.LayoutParams(-1,0,1));
        if(n==2){broker();return;}
        ImageView emblem=copyLogo(n==0?108:60);emblem.setBackground(panel(true));pad(emblem,3);
        TextView header=text("BT5 النسخ",15,SILVER);header.setGravity(Gravity.CENTER);header.setTextColor(MINT);header.setLetterSpacing(.08f);
        message=text("",14,MUTED);message.setGravity(Gravity.CENTER);
        if(n==0||n==5)login(n==5);
        if(Radar.instance!=null&&(n>=1&&n<=4||n>=7)){
            Button stop=button("■   إيقاف الطوارئ",false,()->{
                Radar r=Radar.instance;if(r!=null)r.halt("توقفت المراقبة");
                ui.postDelayed(()->show(1),350);
            });
            stop.setTextColor(ROSE);
        }
        if(n==1)dashboard();

        if(n==3)history();
        if(n==4)account();
        if(n==7)markets();
        if(n==8)signals();
        if(n==9)settings();
        if(n==10)analytics();
        if(n==11)more();
        if(n==12)channel();
        if(n>=1&&n<=4||n>=7){
            LinearLayout nav=new LinearLayout(this);pad(nav,6);root.addView(nav);
            String[] labels={"الرئيسية","السوق","الإشارات","السجل","المزيد"};
            int[] pages={1,7,8,3,11};
            for(int i=1;i<=5;i++){
                int dest=pages[i-1];TextView t=new TextView(this);t.setGravity(Gravity.CENTER);t.setText(labels[i-1]);t.setTextSize(13);
                t.setTextColor(dest==n?BLACK:SILVER);t.setBackground(panel(dest==n));
                t.setOnClickListener(v->{if(!busy&&page!=dest)show(dest);});nav.addView(t,new LinearLayout.LayoutParams(0,dp(50),1));
            }
        }
    }
    interface Job{Object run()throws Exception;}
    interface Done{void accept(Object obj)throws Exception;}
    void task(Job job,Done done){
        if(busy)return;
        busy=true;message.setText("جارٍ التحقق…");
        io.execute(()->{
            try{Object data=job.run();ui.post(()->{busy=false;message.setText("");try{done.accept(data);}catch(Exception e){warn("تعذر قراءة الرد");}});}
            catch(Exception e){ui.post(()->{busy=false;String s=e.getMessage();warn(s!=null&&s.matches(".*[ء-ي].*")?s:"تعذّر الاتصال بالخادم. أعد المحاولة.");});}
        });
    }
    void warn(String s){message.setText(s);Toast.makeText(this,s,Toast.LENGTH_LONG).show();}
    void login(boolean admin){
        text(admin?"إدارة الأعضاء":"مرحباً بك",26,SILVER);
        text("استخدم كلمة مرور خاصة بتطبيق BT5 النسخ. لا تدخل بيانات منصة التداول هنا.",15,MUTED);
        EditText user=admin?null:field("رقم العضو",2,""),pass=field("كلمة المرور",129,"");
        for(String path:admin?new String[]{"admin-login"}:new String[]{"login","register"}){
            button(path.equals("register")?"طلب عضوية جديدة":"دخول",!path.equals("register"),()->{
                String num=admin?"":user.getText().toString().trim(),pw=pass.getText().toString();pass.setText("");
                Api api=admin?Api.admin:Api.member;
                task(()->{
                    api.call("members/"+path,new JSONObject().put("id",num).put("password",pw));
                    return api.call(admin?"members/admin":"members/me",null);
                },o->{
                    if(admin){members((JSONArray)o);return;}
                    JSONObject me=(JSONObject)o;
                    if(!"approved".equals(me.getString("status"))){warn("pending".equals(me.optString("status"))?"طلبك بانتظار الموافقة":"العضوية غير معتمدة");return;}
                    id=me.getString("id");
                    SharedPreferences local=getSharedPreferences("broker-owner",MODE_PRIVATE);
                    if(!id.equals(local.getString("id",""))){
                        clearWeb(); local.edit().putString("id",id).apply();
                    }
                    show(1);
                });
            });
        }
        button(admin?"عودة للأعضاء":"لوحة الإدارة",false,()->show(admin?0:5));
    }
    void members(JSONArray list)throws Exception{
        page=6;body.removeAllViews();text("طلبات الأعضاء   /   "+list.length(),23,SILVER);
        message=text("",14,MUTED);button("تحديث",true,()->task(()->Api.admin.call("members/admin",null),o->members((JSONArray)o)));
        TextView dataState=card("بيانات Quotex • للإدارة فقط");
        EditText key=field("مفتاح بيانات مؤقت عند غياب مفتاح الخادم • ينتهي بالإيقاف أو إعادة التشغيل",129,"");
        key.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
        key.setSaveEnabled(false);
        Done update=o->{
            JSONObject d=(JSONObject)o;
            dataState.setText((d.getBoolean("enabled")?"الفحص مسموح • توفر العوائد غير مضمون":"الفحص متوقف")+
                (d.optBoolean("configured")?" • مفتاح الخادم موجود":" • لا يوجد مفتاح دائم")+"\nسقف طلبات البيانات اليومي "+d.getInt("perDay"));
        };
        button("حالة البيانات",false,()->task(()->Api.admin.get("members/mobile-admin"),update));
        for(boolean enable:new boolean[]{true,false})
            button(enable?"تشغيل بيانات السوق":"إيقاف بيانات السوق",false,()->{
                String token=enable?key.getText().toString().trim():"";key.setText("");
                if(enable&&token.isEmpty()){
                    task(()->{
                        JSONObject current=Api.admin.get("members/mobile-admin");
                        if(current.optBoolean("enabled"))return current;
                        if(!current.optBoolean("configured"))throw new java.io.IOException("يلزم مفتاح بيانات Quotex من الإدارة لتشغيل الفحص");
                        return Api.admin.call("members/mobile-admin",new JSONObject().put("enabled",true));
                    },update);return;
                }
                task(()->Api.admin.call("members/mobile-admin",new JSONObject().put("enabled",enable).put("token",token)),update);
            });
        button("خروج الإدارة",false,()->logout(Api.admin));
        for(int i=0;i<list.length();i++){
            JSONObject user=list.getJSONObject(i);String num=user.getString("id"),state=user.getString("status");
            text(num+"    •    "+("pending".equals(state)?"بانتظار الموافقة":"approved".equals(state)?"مقبول":"مرفوض"),18,SILVER);
            for(String next:new String[]{"approved","rejected"})if(!state.equals(next))
                button(next.equals("approved")?"موافقة":"رفض العضوية",false,()->task(()->Api.admin.call("members/admin/activate",new JSONObject().put("id",num).put("status",next)),o->members((JSONArray)o)));
        }
    }
    void logout(Api api){
        if(api==Api.member){Radar r=Radar.instance;if(r!=null)r.halt("توقف الرادار");stopService(new Intent(this,Radar.class));id="";Radar.status="الرادار متوقف";}
        task(()->{try{api.call(api==Api.admin?"members/admin-logout":"members/logout",new JSONObject());}catch(Exception ignored){}finally{api.clear();}return null;},o->show(0));
    }
    SharedPreferences prefs(){return Radar.prefs(this,id,platform);}
    void watch(EditText edit,Runnable change){
        edit.addTextChangedListener(new android.text.TextWatcher(){
            public void beforeTextChanged(CharSequence s,int a,int b,int c){}
            public void onTextChanged(CharSequence s,int a,int b,int c){}
            public void afterTextChanged(android.text.Editable s){change.run();}
        });
    }
    Button chip(LinearLayout row,String label,Runnable click){
        Button b=new Button(this);b.setText(label);b.setAllCaps(false);b.setTextSize(14);
        b.setMinWidth(0);b.setMinimumWidth(0);pad(b,1);b.setTextColor(SILVER);b.setBackground(panel(false));
        b.setOnClickListener(v->{if(!busy)click.run();});
        LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(0,dp(48),1);lp.setMargins(2,5,2,2);row.addView(b,lp);return b;
    }
    EditText number(String label,String key,Runnable refresh){
        SharedPreferences p=prefs();
        EditText edit=field(label,8194,p.getString(key,""));
        watch(edit,()->{p.edit().putString(key,edit.getText().toString()).apply();refresh.run();});
        return edit;
    }
    class Amount {
        EditText input;boolean percent;
        Amount(String label,String key,Runnable refresh){
            percent=prefs().getBoolean(key+"%",false);
            input=number(label,key,refresh);
            LinearLayout row=new LinearLayout(Main.this);body.addView(row);
            Button toggle=chip(row,percent?"%":"$",()->{});
            toggle.setContentDescription(label+" • تبديل الدولار والنسبة");
            toggle.setOnClickListener(v->{
                percent=!percent;toggle.setText(percent?"%":"$");
                prefs().edit().putBoolean(key+"%",percent).apply();refresh.run();
            });
            for(String n:new String[]{"1","2","3","4","5","10"})chip(row,n,()->input.setText(n));
        }
        long cents(long base){return Engine.amountCents(input.getText().toString(),percent,base);}
    }
    void option(String title,String key,int fallback,int[] values,String[] labels){
        text(title,15,MUTED);
        LinearLayout row=new LinearLayout(this);body.addView(row);
        for(int j=0;j<values.length;j++){
            int value=values[j];
            Button b=chip(row,labels[j],()->{
                int pos=scroll.getScrollY();
                prefs().edit().putInt(key,value).apply();show(9);scroll.post(()->scroll.scrollTo(0,pos));
            });
            if(prefs().getInt(key,fallback)==value){b.setBackground(panel(true));b.setTextColor(BLACK);}
        }
    }
    void toggle(String label,String key,boolean initial){
        Button b=button("",false,()->{});
        Runnable draw=()->{
            boolean on=prefs().getBoolean(key,initial);
            b.setText((on?"●  ":"○  ")+label);b.setTextColor(on?MINT:MUTED);
        };
        b.setOnClickListener(v->{prefs().edit().putBoolean(key,!prefs().getBoolean(key,initial)).apply();draw.run();});
        draw.run();
    }
    void settings(){
        button("حفظ والعودة",true,()->show(1));
        if(Radar.instance!=null){card("أوقف الرادار لتغيير الإعدادات");return;}
        text("توقيت الإشارة",23,SILVER);
        option("الشمعة ومدة المحاكاة بالدقائق","frame",1,new int[]{1,3,5,15},new String[]{"1m","3m","5m","15m"});
        text("يحتاج التحليل ٦١ شمعة مكتملة. الفترات الطويلة تتطلب جمع بيانات متواصلة.",14,MUTED);
        option("العائد أعلى من النسبة المحددة حصراً","min",85,new int[]{85,87,90,92},new String[]{"85%","87%","90%","92%"});
        toggle("انتظار بداية شمعة الإطار المختار","align",true);
        toggle("مع اتجاه السوق فقط","trend",false);
        toggle("إشعارات إشارات التحليل","notify",false);
        text("المضاعفات • محاكاة فقط",21,SILVER);
        card("قد تستنزف المضاعفات الرصيد بسرعة. حد أقصى ثلاث زيادات ضمن وقف الخسارة. لا دخول دون إشارة وعائد صالحين.");
        String[] modes={"إيقاف","نفس الأصل أولاً ثم الإشارات","الإشارات التالية فقط","محاولة واحدة على نفس الأصل"};
        for(int i=0;i<modes.length;i++){
            int mode=i;
            button(modes[i],prefs().getInt("mode",0)==i,()->{
                int pos=scroll.getScrollY();prefs().edit().putInt("mode",mode).apply();show(9);scroll.post(()->scroll.scrollTo(0,pos));
            });
        }
        option("معامل الزيادة","factor",20,new int[]{10,15,20,25,30},new String[]{"1×","1.5×","2×","2.5×","3×"});
        TextView title=text("",21,SILVER);
        Runnable count=()->title.setText("الاستراتيجيات • "+Integer.bitCount(prefs().getInt("mask",1023))+" / 10");
        count.run();
        text("يلزم تفوّق اتجاه بصوتين عند تفعيل أكثر من استراتيجية.",14,MUTED);
        for(int i=0;i<10;i++){
            int bit=1<<i;
            Button b=button("",false,()->{});
            Runnable draw=()->{
                boolean active=(prefs().getInt("mask",1023)&bit)!=0;
                b.setText((active?"✓  ":"○  ")+Engine.systems[Integer.numberOfTrailingZeros(bit)]);
                b.setTextColor(active?MINT:MUTED);
            };
            b.setOnClickListener(v->{
                int mask=prefs().getInt("mask",1023)^bit;
                if(mask==0){warn("اختر استراتيجية واحدة على الأقل");return;}
                prefs().edit().putInt("mask",mask).apply();draw.run();count.run();
            });draw.run();
        }
        button("تم",true,()->show(1));
    }
    void more(){
        text("مساحة الفريق",23,SILVER);
        button("التحليلات ومنحنى الأرباح",true,()->show(10));
        button("الإعدادات والاستراتيجيات",false,()->show(9));
        button("حسابي وجلسة Quotex",false,()->show(4));
        button("فتح المنصة",false,()->show(2));
    }
    long lastUpdate;
    boolean oneMinute;
    int feedGeneration;
    boolean reading;
    long nextRead;
    TextView feedState,feedRows;
    String feedNote="";
    List<Five> posts=Collections.emptyList();
    void channel(){
        text("استراتيجيات BT5AB",21,MINT);
        LinearLayout periods=new LinearLayout(this);body.addView(periods);
        for(boolean one:new boolean[]{true,false}){
            Button tab=chip(periods,one?"دقيقة واحدة":"خمس دقائق",()->{oneMinute=one;show(12);});
            if(one==oneMinute){tab.setBackground(panel(true));tab.setTextColor(BLACK);}
        }
        text("للمراجعة فقط • بتوقيت الجهاز • "+java.time.ZoneId.systemDefault().getId(),14,MUTED);
        text(oneMinute?"تحديث كل ١٠ ثوانٍ أثناء العرض":"تحديث كل ٣٠ ثانية أثناء العرض",13,MUTED);
        button("تحديث الإشارات",true,this::readChannel);
        feedState=text("",14,MUTED);feedRows=card("");
        button("عودة لإشارات الرادار",false,()->show(8));
        readChannel();
    }
    void readChannel(){
        if(reading||page!=12)return;
        int generation=feedGeneration;
        reading=true;feedState.setText("جارٍ تحديث الإشارات…");
        boolean one=oneMinute;
        io.execute(()->{
            List<Five> found=Collections.emptyList();
            String note="تعذر تحديث الإشارات";
            try{
                found=Api.feed(one);
                note=found.isEmpty()?"لا توجد إشارات مطابقة للتنسيق":"آخر فحص • "+local(Instant.now());
            }catch(Exception ignored){}
            final List<Five> result=found;final String status=note;
            ui.post(()->{
                if(page!=12||generation!=feedGeneration||isDestroyed())return;
                reading=false;nextRead=SystemClock.elapsedRealtime()+(one?10000:30000);
                posts=result;feedNote=status;displayChannel();
            });
        });
    }
    String local(Instant time){
        return java.time.format.DateTimeFormatter.ofPattern("dd/MM HH:mm",Locale.US)
            .withZone(java.time.ZoneId.systemDefault()).format(time);
    }
    void displayChannel(){
        if(!reading)feedState.setText(feedNote);
        Instant now=Instant.now();
        StringBuilder out=new StringBuilder();
        for(Five f:posts){
            if(!f.upcoming(now))continue;
            out.append(f.pair).append(" OTC   •   ").append(f.up?"CALL ↑":"PUT ↓")
                .append("\nالدخول ").append(local(f.entry)).append("\nالانتهاء ").append(local(f.end()))
                .append("\nالعائد غير متحقق • للمراجعة فقط\n\n");
        }
        if(out.length()==0)out.append("لا توجد إشارة قادمة متحقّق من توقيتها");
        feedRows.setText(out.toString());
    }
    void signals(){
        Radar active=Radar.instance;lastUpdate=active==null?0:active.updated;
        button("استراتيجيات BT5AB",true,()->show(12));
        text("الإشارات • آخر فحص",23,SILVER);
        button("تحديث العرض",true,()->show(8));
        Radar r=Radar.instance;
        if(r==null||r.snapshots.isEmpty()){card(Radar.status);return;}
        card("سجل لآخر قراءة لكل رمز بتوقيت UTC. اضغط على الرمز لعرض التفاصيل.");
        for(String k:new TreeSet<>(r.snapshots.keySet())){
            String line=r.snapshots.get(k);
            TextView row=card(line);
            row.setTextColor(line.contains("CALL")?MINT:line.contains("PUT")?ROSE:SILVER);
            row.setOnClickListener(v->new AlertDialog.Builder(this).setTitle(line)
                .setMessage(r.reports.getOrDefault(k,"لا توجد قراءة مكتملة")).setPositiveButton("إغلاق",null).show());
        }
    }
    void analytics(){
        text("أداء المحاكاة",24,SILVER);
        try{
            JSONArray h=new JSONArray(prefs().getString("history","[]"));
            List<Long> values=new ArrayList<>();values.add(0L);
            int win=0,loss=0,tie=0;
            for(int i=0;i<h.length();i++){
                JSONObject t=h.getJSONObject(i);if(!t.has("pnl"))continue;
                long pnl=t.getLong("pnl");
                if(pnl>0)win++;else if(pnl<0)loss++;else tie++;
                values.add(values.get(values.size()-1)+pnl);
            }
            int total=win+loss+tie;
            card("اليوم UTC   $"+Radar.amount(Radar.daily(prefs()))+"    •    الإجمالي   $"+Radar.amount(prefs().getLong("net",0)));
            text("آخر "+h.length()+" سجل • "+total+" نتيجة متحققة",16,MUTED);
            if(total==0){card("يظهر منحنى الأرباح بعد أول تسوية مؤكدة");return;}
            text(String.format(Locale.US,"%.1f%%",100.0*win/total)+"   نسبة الربح",28,MINT);
            card("رابحة "+win+"    •    خاسرة "+loss+"    •    تعادل "+tie);
            text("صافي السجلات المعروضة   $"+Radar.amount(values.get(total)),17,SILVER);
            View graph=new View(this){
                protected void onDraw(Canvas canvas){
                    float lo=Collections.min(values),hi=Collections.max(values),s=(getHeight()-60)/Math.max(1,hi-lo);
                    float zero=30+hi*s;
                    Paint ink=new Paint(Paint.ANTI_ALIAS_FLAG);ink.setColor(MUTED);
                    canvas.drawLine(20,zero,getWidth()-20,zero,ink);
                    Path path=new Path();path.moveTo(20,zero);
                    for(int i=1;i<=total;i++)path.lineTo(20+(getWidth()-40f)*i/total,zero-values.get(i)*s);
                    ink.setColor(values.get(total)>=0?MINT:ROSE);ink.setStyle(Paint.Style.STROKE);ink.setStrokeWidth(dp(2));canvas.drawPath(path,ink);
                    path.lineTo(getWidth()-20,zero);path.close();ink.setStyle(Paint.Style.FILL);ink.setAlpha(40);canvas.drawPath(path,ink);
                }
            };
            graph.setBackground(panel(false));body.addView(graph,-1,dp(210));
        }catch(Exception e){warn("تعذر قراءة السجل");}
    }
    ArrayList<String> plan(){
        ArrayList<String> plan=new ArrayList<>();
        String saved=venue;
        if(prefs().getBoolean("auto",false)){plan.add("*");return plan;}
        if(!saved.equals("all"))return new ArrayList<>(selected(catalog()));
        for(String market:new String[]{"quotex","quotex_live"}){
            venue=market;for(String code:selected(catalog()))plan.add(market+":"+code);
        }
        venue=saved;return plan;
    }
    void launch(ArrayList<String> codes,long[] v,boolean analysis){launch(codes,v,analysis,false);}
    void launch(ArrayList<String> codes,long[] v,boolean analysis,boolean m1){
        if(codes.isEmpty()){warn("اختر زوجاً واحداً على الأقل");return;}
        if(Build.VERSION.SDK_INT>=33&&checkSelfPermission("android.permission.POST_NOTIFICATIONS")!=0)
            requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"},27);
        startForegroundService(new Intent(this,Radar.class).putExtra("platform",platform).putExtra("id",id)
            .putExtra("m1",m1).putExtra("analysis",analysis).putExtra("venue",venue).putStringArrayListExtra("codes",codes)
            .putExtra("stake",v[0]).putExtra("loss",v[1]).putExtra("profit",v[2]));
        ui.postDelayed(()->{if(page==1)show(1);},450);
    }
    void dashboard(){
        SharedPreferences p=prefs();venue=p.getString("venue","quotex");
        if(!p.contains("frame"))p.edit().putInt("frame",5).apply();
        ArrayList<String> codes=plan();
        text("مركز التداول   /   Quotex",23,SILVER);
        text("محاكاة محلية   •   التنفيذ المالي متوقف",15,ROSE);
        live=card(Radar.status);
        text("صافي اليوم UTC   $"+Radar.amount(Radar.daily(p)),19,MINT);
        if(Radar.instance==null){
            String scope=venue.equals("all")?"الكل":venue.equals("quotex")?"OTC":"عادي";
            button(scope+"  •  "+(p.getBoolean("auto",false)?"مسح تلقائي":"المحدد "+codes.size())+"  /  اختيار السوق",true,()->show(7));
            button(Integer.bitCount(p.getInt("mask",1023))+" استراتيجيات   •   "+p.getInt("frame",1)+"m   •   فوق "+p.getInt("min",85)+"%",false,()->show(9));
            button("بدء التحليل فقط",false,()->launch(codes,new long[]{1,1,1},true));
            text("إدارة المخاطر اليومية",21,SILVER);
            TextView preview=new TextView(this);preview.setTextColor(SILVER);pad(preview,12);
            Amount[] a=new Amount[3];EditText[] base=new EditText[1];
            Runnable recalc=()->{
                preview.setTag(null);
                String raw=base[0].getText().toString().trim();
                if(raw.isEmpty()&&(a[0].percent||a[1].percent||a[2].percent)){
                    preview.setText("أدخل رصيد بداية المحاكاة لحساب النسب.");return;
                }
                long balance;
                try{balance=raw.isEmpty()?0:Engine.amountCents(raw,false,0);}
                catch(IllegalArgumentException ex){preview.setText("أدخل رصيد محاكاة موجباً بدقة سنت.");return;}
                long[] v=new long[3];
                String[] labels={"مبلغ الصفقة","وقف الخسارة","هدف الربح"};
                for(int i=0;i<3;i++){
                    try{v[i]=a[i].cents(balance);}
                    catch(IllegalArgumentException ex){preview.setText("راجع "+labels[i]+" • "+(a[i].percent?"نسبة حتى 100% تعادل سنتاً على الأقل":"قيمة موجبة بدقة سنت"));return;}
                }
                String reason=Engine.riskError(balance,v[0],v[1]);
                if(!reason.isEmpty()){preview.setText(reason);return;}
                preview.setText("بالدولار • الصفقة "+Radar.amount(v[0])+" • وقف الخسارة "+Radar.amount(v[1])+" • الهدف "+Radar.amount(v[2]));
                preview.setTag(v);
            };
            base[0]=number("رصيد المحاكاة بالدولار • اتركه فارغاً للمبالغ الثابتة أو أدخل الرصيد الكامل","base",recalc);
            text("اضغط $ أو % لتبديل الوحدة لكل قيمة. الحدود يومية بتوقيت UTC.",14,MUTED);
            a[0]=new Amount("مبلغ الصفقة","bet",recalc);
            a[1]=new Amount("🔻 وقف الخسارة اليومي","loss",recalc);
            a[2]=new Amount("💎 هدف الأرباح اليومي","profit",recalc);
            body.addView(preview);recalc.run();
            button("بدء المحاكاة المحلية",true,()->{
                if(codes.isEmpty()){warn("اختر زوجاً واحداً على الأقل");return;}
                long[] v=(long[])preview.getTag();if(v==null){warn(preview.getText().toString());return;}
                try{
                    launch(codes,v,false);
                }catch(Exception e){warn("تعذر تشغيل المحاكاة");}
            });
            text("محاكاة مستقلة لإشارات الدقيقة • OTC فقط. بعد خسارة مؤكدة تنتظر إشارة مؤهلة على الزوج نفسه لمحاولة واحدة بالمبلغ نفسه، دون زيادة. تتطلب بيانات السوق.",14,MUTED);
            button("محاكاة الدقيقة • إعادة بنفس المبلغ",false,()->{
                if(venue.equals("quotex_live")){warn("اختر سوق OTC");return;}
                long[] v=(long[])preview.getTag();
                if(v==null){warn(preview.getText().toString());return;}
                try{launch(codes,v,false,true);}catch(Exception e){warn("تعذر تشغيل المحاكاة");}
            });
        }else button("متابعة الإشارات",true,()->show(8));
        text("المتابعة بالخلفية أثناء ظهور إشعار الخدمة",14,MUTED);
        wasRunning=Radar.instance!=null;
        caption=text("",13,MUTED);chart=new Candles(this);body.addView(chart,-1,dp(170));
        signal=text("",14,MUTED);
        button("عرض الاستراتيجيات والمؤشرات",false,()->new AlertDialog.Builder(this).setTitle("قراءات المحرك").setItems(Engine.names,null).setPositiveButton("إغلاق",null).show());
        indicatorDetails=text("",15,MUTED);
    }
    LinearLayout platformBar;
    boolean failedPage;
    String webState="جارٍ فتح المنصة…";
    void browserNote(String note){
        webState=note;
        if(page==2&&failedPage){
            platformBar.setVisibility(View.VISIBLE);
            Toast.makeText(this,note,Toast.LENGTH_LONG).show();
        }
    }
    int quoteGeneration;
    void checkVisibleQuote(){
        WebView target=web;
        if(page!=2||target==null||failedPage||target.getProgress()!=100){
            Toast.makeText(this,"افتح صفحة التداول وانتظر اكتمال التحميل",Toast.LENGTH_LONG).show();return;
        }
        final int generation=++quoteGeneration;
        String url=target.getUrl();
        if(url==null||!url.matches("https://(quotex|qxbroker)\\.com/[a-z]{2}/(demo-trade|trade)/?([?#].*)?")){
            Toast.makeText(this,"افتح صفحة التداول على موقع Quotex أولاً",Toast.LENGTH_LONG).show();return;
        }
        try{
            String code=Api.read(getAssets().open("visible-quote.js"));
            target.evaluateJavascript(code,raw->{
                if(generation!=quoteGeneration||web!=target||page!=2||isFinishing()||isDestroyed()||!url.equals(target.getUrl()))return;
                String label="تعذرت قراءة زوج واحد وعائده بوضوح. أغلق النوافذ المتداخلة وأظهر اسم الزوج كاملاً على المنصة.";
                try{
                    JSONObject q=new JSONObject(raw);
                    String pair=q.getString("pair");double pct=q.getDouble("pct");
                    int min=prefs().getInt("min",85);
                    if(pair.matches("[A-Z]{3}/[A-Z]{3}( OTC)?")&&pct>=0&&pct<=100){
                        label=pair+"   •   "+pct+"%\n"+(pct>min?"أعلى من الحد الظاهر":"لا يتجاوز الحد المطلوب")+" ("+min+"%)"+
                            "\nوقت القراءة "+local(Instant.now())+"\nهذه لقطة من الصفحة. لا تثبت نوع الحساب أو صلاحية العائد عند الدخول.";
                    }
                }catch(Exception ignore){}
                new AlertDialog.Builder(this).setTitle("العائد المعروض • لا تنفيذ").setMessage(label)
                    .setPositiveButton("إغلاق",null).show();
            });
        }catch(Exception e){Toast.makeText(this,"تعذر فحص العرض",Toast.LENGTH_LONG).show();}
    }
    void platformMenu(){
        new AlertDialog.Builder(this).setTitle("Quotex • جلسة يدوية")
            .setItems(new String[]{"تسجيل الدخول","فتح التجريبي","فتح الحقيقي","إعادة التحميل","حالة الربط والعضوية","قراءة الزوج والعائد الظاهرين محلياً"},(dialog,n)->{
                if(web==null||page!=2)return;
                if(n==5){checkVisibleQuote();return;}
                if(n==4){show(4);return;}
                if(n==3){web.reload();return;}
                web.loadUrl("https://quotex.com/"+new String[]{"ar/sign-in/","en/demo-trade","en/trade"}[n]);
            }).setNegativeButton("إغلاق",null).show();
    }
    void broker(){
        root.removeView(scroll);
        platformBar=new LinearLayout(this);
        root.addView(platformBar,-1,-2);
        chip(platformBar,"عودة",()->show(1));
        chip(platformBar,"Quotex ▾",this::platformMenu);
        chip(platformBar,"ملء الشاشة",()->{
            platformBar.setVisibility(View.GONE);
            Toast.makeText(this,"اضغط رجوع لإظهار الشريط",Toast.LENGTH_SHORT).show();
        });
        if(Radar.instance!=null)chip(platformBar,"إيقاف",()->{
            Radar r=Radar.instance;if(r!=null)r.halt("توقف الرادار");show(1);
        }).setTextColor(ROSE);
        if(web==null){
            web=new WebView(this);WebSettings s=web.getSettings();
            s.setUseWideViewPort(true);s.setLoadWithOverviewMode(true);
            s.setSupportZoom(true);s.setBuiltInZoomControls(true);s.setDisplayZoomControls(false);
            s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);s.setAllowFileAccess(false);s.setAllowContentAccess(false);
            s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
            CookieManager.getInstance().setAcceptThirdPartyCookies(web,false);
            web.setWebViewClient(new WebViewClient(){
                public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){
                    Uri u=r.getUrl();String h=u.getHost();
                    boolean ok="https".equals(u.getScheme())&&h!=null&&((h.equals("quotex.com")||h.endsWith(".quotex.com")||h.equals("qxbroker.com")||h.endsWith(".qxbroker.com")))&&(u.getPort()==-1||u.getPort()==443);
                    if(!ok&&r.isForMainFrame()&&page==2)Toast.makeText(Main.this,"تم حظر الانتقال إلى نطاق خارجي",Toast.LENGTH_SHORT).show();
                    return !ok;
                }
                public void onPageStarted(WebView v,String url,Bitmap icon){
                    if(v!=web)return;
                    quoteGeneration++;failedPage=false;browserNote("جارٍ تحميل المنصة…");
                }
                public void onReceivedHttpError(WebView v,WebResourceRequest req,WebResourceResponse response){
                    if(v!=web||!req.isForMainFrame())return;
                    failedPage=true;
                    int code=response.getStatusCode();
                    browserNote(code==401?"سجّل الدخول في المنصة":code==429?"طلبات كثيرة • انتظر قبل إعادة المحاولة":"تعذر فتح الصفحة • "+code);
                }
                public void onReceivedError(WebView v,WebResourceRequest req,WebResourceError error){
                    if(v!=web||!req.isForMainFrame())return;
                    failedPage=true;browserNote("تعذّر تحميل المنصة. تحقق من الشبكة ثم اضغط تحديث.");
                }
                public boolean onRenderProcessGone(WebView v,RenderProcessGoneDetail detail){
                    if(v.getParent()!=null)((ViewGroup)v.getParent()).removeView(v);
                    v.destroy();
                    if(web==v){web=null;webState="انقطع العرض. أعد فتح المنصة.";if(page==2)show(4);}
                    return true;
                }
                public void onPageFinished(WebView v,String url){
                    if(v!=web)return;
                    CookieManager.getInstance().flush();
                    if(!failedPage)browserNote("اكتمل تحميل الصفحة • تحقّق من جلستك داخل المنصة");
                }
            });
            web.loadUrl("https://quotex.com/ar/sign-in/");
        }
        if(web.getParent()!=null)((ViewGroup)web.getParent()).removeView(web);
        root.addView(web,new LinearLayout.LayoutParams(-1,0,1));
    }
    void history(){
        button("التحليلات ومنحنى الأرباح",true,()->show(10));
        text("سجل المحاكاة • "+platform,24,SILVER);
        SharedPreferences p=prefs();
        try{
            JSONArray a=new JSONArray(p.getString("history","[]"));int wins=0,losses=0,draws=0;
            for(int i=0;i<a.length();i++){JSONObject t=a.getJSONObject(i);if(!t.has("pnl"))continue;
                if(t.getLong("pnl")>0)wins++;else if(t.getLong("pnl")<0)losses++;else draws++;}
            card("الصافي التراكمي   $ "+Radar.amount(p.getLong("net",0))+"\nآخر "+a.length()+"   •   ربح "+wins+"   /   خسارة "+losses+"   /   تعادل "+draws);
            if(p.contains("pending"))text("صفقة محاكاة بانتظار تسوية شمعة دقيقة كاملة",16,SILVER);
            if(a.length()==0)text("لا توجد نتائج مسجلة",16,MUTED);
            for(int i=a.length()-1;i>=0;i--){
                JSONObject t=a.getJSONObject(i);text(Instant.ofEpochMilli(t.getLong("minute")).toString(),13,MUTED);
                card(t.getString("symbol")+"  •  "+(t.getInt("side")==1?"صعود":"هبوط")+"  •  "+t.getDouble("pct")+"%\nالمبلغ "+Radar.amount(t.getLong("stake"))+"  /  "+(t.has("pnl")?"النتيجة "+Radar.amount(t.getLong("pnl")):"غير متحققة"));
            }
        }catch(Exception e){warn("تعذر فتح سجل الجهاز");}
    }
    String venue="quotex";
    String titleFor(String code){
        String clean=code.replaceFirst("_otc$","");
        if(clean.matches("[A-Z]{6}"))clean=clean.substring(0,3)+"/"+clean.substring(3);
        return clean+("quotex".equals(venue)?" OTC":"");
    }
    List<String> catalog(){
        List<String> codes=new ArrayList<>();
        try{
            String cache=prefs().getString("catalog-"+venue,null);
            JSONArray arr=cache!=null?new JSONArray(cache):venue.equals("quotex")?
                new JSONObject(Api.read(getAssets().open("symbols.json"))).getJSONArray("catalog"):new JSONArray();
            for(int i=0;i<arr.length();i++)codes.add(arr.getString(i));
        }catch(Exception e){warn("تعذرت قراءة القائمة");}
        return codes;
    }
    Set<String> selected(List<String> codes){
        return Engine.picks(codes,prefs().getStringSet("picks-"+venue,Collections.singleton(prefs().getString("selected-"+venue,""))));
    }
    void markets(){
        button("حفظ والعودة للرادار",true,()->show(1));
        if(Radar.instance!=null){
            card("أوقف الرادار قبل تغيير الأزواج");signals();return;
        }
        venue=prefs().getString("venue","quotex");
        text("نطاق الفحص",22,SILVER);
        LinearLayout tabs=new LinearLayout(this);body.addView(tabs);
        for(String market:new String[]{"all","quotex_live","quotex"}){
            Button tab=chip(tabs,market.equals("all")?"الكل":market.equals("quotex")?"OTC":"عادي",()->{
                prefs().edit().putString("venue",market).apply();show(7);
            });
            if(venue.equals(market)){tab.setBackground(panel(true));tab.setTextColor(BLACK);}
        }
        boolean auto=prefs().getBoolean("auto",false);
        button(auto?"● فحص تلقائي • اضغط للتحديد اليدوي":"● يدوي • اضغط لفحص كل الرموز",false,()->{
            prefs().edit().putBoolean("auto",!auto).apply();show(7);
        });
        if(auto){card("يفحص الرادار قائمة المصدر بالتناوب ويتخطى المغلق والعائد غير المؤهل.");return;}
        if(venue.equals("all")){
            card("سيُفحص المحدد من السوقين • "+plan().size()+" رمزاً. لتعديل الاختيار افتح كل سوق ثم عُد إلى الكل.");
            return;
        }
        boolean otc=venue.equals("quotex");
        text(otc?"Quotex • OTC":"Quotex • السوق العادي",21,SILVER);
        text("يُفحص السوق الحالي فقط. القائمة مرجعية ولا تثبت فتح الأزواج.",14,MUTED);
        button("تحديث قائمة السوق",false,()->task(()->Api.member.call("members/mobile-markets",new JSONObject().put("venue",venue)),o->{
            JSONObject d=(JSONObject)o;
            if(!d.optBoolean("enabled")){warn("بانتظار تفعيل البيانات من الإدارة");return;}
            if(!venue.equals(d.getString("venue")))throw new JSONException("venue");
            prefs().edit().putString("catalog-"+venue,d.getJSONArray("codes").toString()).apply();show(7);
        }));
        List<String> codes=catalog();Set<String> picks=selected(codes);
        TextView count=text("",16,SILVER);
        EditText query=field("بحث عن زوج",1,"");
        LinearLayout actions=new LinearLayout(this);body.addView(actions);
        LinearLayout grid=stack();body.addView(grid);
        Runnable save=()->{
            count.setText("المحدد "+picks.size()+" من "+codes.size());
            prefs().edit().putStringSet("picks-"+venue,new HashSet<>(picks)).apply();
        };
        Runnable draw=()->{
            grid.removeAllViews();LinearLayout row=null;int n=0;
            for(String code:codes){
                String name=titleFor(code);
                if(!name.replace("/","").toLowerCase(Locale.US).contains(query.getText().toString().trim().replace("/","").toLowerCase(Locale.US)))continue;
                if(n++%2==0){row=new LinearLayout(this);grid.addView(row);}
                Button b=chip(row,name,()->{});
                Runnable mark=()->{
                    boolean on=picks.contains(code);b.setText((on?"✓ ":"")+name);b.setTextColor(on?BLACK:SILVER);b.setBackground(panel(on));
                };
                mark.run();b.setOnClickListener(v->{if(busy)return;if(!picks.remove(code))picks.add(code);mark.run();save.run();});
            }
        };
        chip(actions,"تحديد الكل",()->{picks.addAll(codes);save.run();draw.run();});
        chip(actions,"مسح التحديد",()->{picks.clear();save.run();draw.run();});
        watch(query,draw);save.run();draw.run();
        button("العودة للرادار",true,()->show(1));
    }
    void account(){
        text("العضو • "+id,23,SILVER);
        card("رقم العضو يعرّفك داخل BT5 فقط. جلسة Quotex تبقى على الجهاز. الحساب المستخدم يظهر داخل المنصة، ولا يوجد تفويض نسخ تلقائي.");
        card("افتح المنصة لتسجيل الدخول. فحص الرصيد يطلب قراءة مستقلة من موصّل الحساب ولا يرسل أي أمر.");
        button("فتح Quotex • الدخول والتجريبي والحقيقي",true,()->show(2));
        for(boolean demo:new boolean[]{true,false}){
            String label=demo?"التجريبي":"الحقيقي";
            TextView result=card("الرصيد "+label+" • لم يُفحص");
            button("فحص رصيد الحساب "+label,false,()->{
                result.setText("جارٍ فحص الحساب "+label+"…");
                task(()->{
                    try{
                        JSONObject me=Api.member.get("members/me");
                        if(!id.equals(me.getString("id"))||!"approved".equals(me.getString("status")))
                            return "تحقق من حالة العضوية";
                        if(!platform.equals(me.getJSONObject("settings").getString("platform")))
                            return "العضوية غير مهيأة لقراءة رصيد Quotex";
                        JSONObject data=Api.member.get(demo?"members/demo-account":"members/real-balance");
                        Object value=data.opt("balance");
                        if(!platform.equals(data.optString("platform"))||!(value instanceof Number)||
                            !Engine.validBalance(((Number)value).doubleValue())||
                            demo&&data.optString("brokerAccountId","").isEmpty())return "تعذّر التحقق من الرصيد";
                        return "رصيد "+label+" • "+value+" • "+Instant.now().toString().substring(11,19)+" UTC";
                    }catch(Exception e){
                        String msg=e.getMessage();
                        return msg!=null&&msg.matches(".*[ء-ي].*")?msg:"تعذر التحقق من الحساب "+label;
                    }
                },o->result.setText((String)o));
            });
        }
        button("اختيار الأزواج",false,()->show(7));
        button("مسح جلسة المنصة من الجهاز",false,this::clearWeb);
        button("خروج وإيقاف الرادار",true,()->{clearWeb();logout(Api.member);});
    }
    void clearWeb(){
        webState="جارٍ فتح المنصة…";
        if(web!=null){if(web.getParent()!=null)((ViewGroup)web.getParent()).removeView(web);web.stopLoading();web.clearCache(true);web.destroy();web=null;}
        WebStorage.getInstance().deleteAllData();CookieManager.getInstance().removeAllCookies(null);
    }
    protected void onPause(){if(opening!=null)opening.finish();super.onPause();if(web!=null)CookieManager.getInstance().flush();}
    public void onBackPressed(){
        if(opening!=null){opening.finish();return;}
        if(busy)return;
        if(page==2&&platformBar.getVisibility()==View.GONE){platformBar.setVisibility(View.VISIBLE);return;}
        if(page==12){show(8);return;}
        if(page==2&&web!=null&&web.canGoBack())web.goBack();else if(page==6)logout(Api.admin);else if(page==5)show(0);
        else if(page>=2)show(1);else moveTaskToBack(true);
    }
    protected void onDestroy(){ui.removeCallbacksAndMessages(null);io.shutdownNow();if(web!=null)web.destroy();super.onDestroy();}
}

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
import java.time.Instant;

public class Main extends Activity {
    static final int SILVER=0xffe1e5eb, MUTED=0xffadb5c1, BLACK=0xff090b0f;
    final Handler ui=new Handler(Looper.getMainLooper());
    final ExecutorService io=Executors.newSingleThreadExecutor();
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
        GradientDrawable g=new GradientDrawable(GradientDrawable.Orientation.TL_BR,light?
            new int[]{0xfffafbff,0xffaeb6c3}:new int[]{0xff22262e,0xff101217});
        g.setCornerRadius(dp(16));g.setStroke(dp(1),light?SILVER:0xff343943);return g;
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
        setContentView(root);body=stack();root.addView(body,-1,-1);body.setGravity(Gravity.CENTER);
        ImageView logo=copyLogo(184);logo.setAlpha(0f);logo.setScaleX(.72f);logo.setScaleY(.72f);
        logo.animate().alpha(1).scaleX(1).scaleY(1).setDuration(1050).start();
        text("BT5 النسخ",26,SILVER).setGravity(Gravity.CENTER);
        text("A U T O    C O P Y",13,MUTED).setGravity(Gravity.CENTER);
        ui.postDelayed(()->{Radar r=Radar.instance;if(r!=null){id=r.id;}show(id.isEmpty()?0:1);},1450);
        ui.post(refresh);
    }
    final Runnable refresh=new Runnable(){public void run(){
        Radar session=Radar.instance;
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
        page=n;live=null;signal=null;root.removeAllViews();scroll=new ScrollView(this);body=stack();pad(body,17);
        scroll.addView(body);root.addView(scroll,new LinearLayout.LayoutParams(-1,0,1));
        copyLogo(n==0?108:60);
        TextView header=text("BT5 النسخ",15,SILVER);header.setGravity(Gravity.CENTER);
        message=text("",14,MUTED);message.setGravity(Gravity.CENTER);
        if(n==0||n==5)login(n==5);
        if(n==1)dashboard();
        if(n==2)broker();
        if(n==3)history();
        if(n==4)account();
        if(n==7)markets();
        if(n>=1&&n<=4){
            LinearLayout nav=new LinearLayout(this);pad(nav,6);root.addView(nav);
            String[] labels={"الرادار","المنصة","السجل","حسابي"};
            for(int i=1;i<=4;i++){
                int dest=i;TextView t=new TextView(this);t.setGravity(Gravity.CENTER);t.setText(labels[i-1]);t.setTextSize(15);
                t.setTextColor(i==n?BLACK:SILVER);if(i==n)t.setBackground(panel(true));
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
        button("خروج الإدارة",false,()->logout(Api.admin));
        for(int i=0;i<list.length();i++){
            JSONObject user=list.getJSONObject(i);String num=user.getString("id"),state=user.getString("status");
            text(num+"    •    "+("pending".equals(state)?"بانتظار الموافقة":"approved".equals(state)?"مقبول":"مرفوض"),18,SILVER);
            for(String next:new String[]{"approved","rejected"})if(!state.equals(next))
                button(next.equals("approved")?"موافقة":"رفض العضوية",false,()->task(()->Api.admin.call("members/admin/activate",new JSONObject().put("id",num).put("status",next)),o->members((JSONArray)o)));
        }
    }
    void logout(Api api){
        if(api==Api.member){stopService(new Intent(this,Radar.class));id="";Radar.status="الرادار متوقف";}
        task(()->{try{api.call(api==Api.admin?"members/admin-logout":"members/logout",new JSONObject());}catch(Exception ignored){}finally{api.clear();}return null;},o->show(0));
    }
    SharedPreferences prefs(){return Radar.prefs(this,id,platform);}
    long value(EditText f){
        long v=new java.math.BigDecimal(f.getText().toString().replace('٫','.')).movePointRight(2).longValueExact();
        if(v<=0||v>100000000)throw new IllegalArgumentException();return v;
    }
    void dashboard(){
        text("رادار الأسواق  /  "+platform,23,SILVER);
        button("الأزواج والمؤشرات   •   Quotex",true,()->show(7));
        button("عرض الاستراتيجيات والمؤشرات",false,()->new AlertDialog.Builder(this).setTitle("قراءات المحرك").setItems(Engine.names,null).setPositiveButton("إغلاق",null).show());
        signal=text("",14,MUTED);
        button("فتح "+platform+" للمراجعة اليدوية",false,()->show(2));
        card("محاكاة محلية فقط   •   شموع دقيقة\n٦ من ٨ أساسية وتأييد إضافي   /   الحد الأدنى للعائد ٨٥٪");
        text("٢٤ قراءة • رادار الخادم يدعم ١٠ أزواج OTC بالتناوب. باقي الأصول من شاشة الأزواج حسب خطة البيانات.",14,MUTED);
        if(Radar.instance==null){
            SharedPreferences p=prefs();
            EditText bet=field("مبلغ الصفقة الافتراضي بالدولار",8194,p.getString("bet","")),
              loss=field("وقف الخسارة بالدولار",8194,p.getString("loss","")),profit=field("جني الأرباح بالدولار",8194,p.getString("profit",""));
            button("تشغيل المحرك الموحّد",true,()->{
                try{
                    long b=value(bet),l=value(loss),g=value(profit);
                    if(b>l)throw new IllegalArgumentException();
                    p.edit().putString("bet",Radar.amount(b)).putString("loss",Radar.amount(l)).putString("profit",Radar.amount(g)).apply();
                    if(Build.VERSION.SDK_INT>=33&&checkSelfPermission("android.permission.POST_NOTIFICATIONS")!=0)
                        requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"},27);
                    startForegroundService(new Intent(this,Radar.class).putExtra("platform",platform).putExtra("id",id).putExtra("stake",b).putExtra("loss",l).putExtra("profit",g));
                    ui.postDelayed(()->{if(page==1)show(1);},450);
                }catch(Exception e){warn("أدخل مبالغ موجبة ضمن حد الخسارة وبدقة سنت");}
            });
        }else button("إيقاف الرادار",true,()->{Radar active=Radar.instance;if(active!=null)active.halt("توقف الرادار");ui.postDelayed(()->{if(page==1)show(1);},300);});
        text("المتابعة بالخلفية أثناء ظهور إشعار الخدمة",14,MUTED);
        wasRunning=Radar.instance!=null;
        caption=text("",13,MUTED);chart=new Candles(this);body.addView(chart,-1,dp(170));
        live=card(Radar.status);
        indicatorDetails=text("",15,MUTED);
    }
    void broker(){

        text(platform,22,SILVER);
        signal=text("",14,MUTED);
        text("تسجيل الدخول داخل موقع المنصة فقط. لا يقرأ التطبيق بيانات الحساب من الصفحة.",14,MUTED);
        button("إعادة تحميل المنصة",false,()->web.reload());
        if(web==null){
            web=new WebView(this);WebSettings s=web.getSettings();
            s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);s.setAllowFileAccess(false);s.setAllowContentAccess(false);
            s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
            CookieManager.getInstance().setAcceptThirdPartyCookies(web,false);
            web.setWebViewClient(new WebViewClient(){
                public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){
                    Uri u=r.getUrl();String h=u.getHost();
                    boolean ok="https".equals(u.getScheme())&&h!=null&&((h.equals("quotex.com")||h.endsWith(".quotex.com")||h.equals("qxbroker.com")||h.endsWith(".qxbroker.com")))&&(u.getPort()==-1||u.getPort()==443);
                    if(!ok&&r.isForMainFrame()&&page==2)warn("تم حظر الانتقال إلى نطاق خارجي");
                    return !ok;
                }
                public void onPageFinished(WebView v,String url){CookieManager.getInstance().flush();}
            });
            web.loadUrl("https://quotex.com/ar/sign-in/");
        }
        if(web.getParent()!=null)((ViewGroup)web.getParent()).removeView(web);
        root.removeView(scroll);root.addView(scroll,-1,Math.min(dp(280),getResources().getDisplayMetrics().heightPixels/3));root.addView(web,new LinearLayout.LayoutParams(-1,0,1));
    }
    void history(){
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
    void markets(){
        boolean otc="quotex".equals(venue);
        text(otc?"Quotex   /   OTC":"Quotex   /   السوق العادي",22,SILVER);
        button(otc?"عرض السوق العادي":"عرض OTC",false,()->{venue=otc?"quotex_live":"quotex";show(7);});
        SharedPreferences storage=prefs();
        String cache=storage.getString("catalog-"+venue,null);
        JSONArray list;
        try{
            list=cache!=null?new JSONArray(cache):otc?new JSONObject(Api.read(getAssets().open("symbols.json"))).getJSONArray("catalog"):new JSONArray();
        }catch(Exception e){warn("تعذرت قراءة القائمة");return;}
        text(cache!=null?"آخر تحديث • "+storage.getString("updated-"+venue,""):
            otc?"قائمة مرجعية من OTCharts، لا تثبت فتح السوق":"حدّث القائمة بمفتاح يشمل quotex_live لعرض رموز السوق العادي.",14,MUTED);
        text("كل تحديث أو قراءة شموع يستهلك طلباً من خطتك. المفتاح يذهب إلى OTCharts فقط ولا يُحفظ على الجهاز.",14,MUTED);
        EditText key=field("مفتاح بيانات OTCharts",129,"");
        key.setSaveEnabled(false);key.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
        button("تحديث كل رموز السوق المختار",true,()->{
            String token=key.getText().toString().trim();key.setText("");
            task(()->DirectFeed.catalog(token,venue),o->{
                storage.edit().putString("catalog-"+venue,o.toString()).putString("updated-"+venue,Instant.now().toString()).apply();
                show(7);
            });
        });
        button("فحص الخطة والحصة",false,()->{
            String token=key.getText().toString().trim();key.setText("");
            task(()->DirectFeed.usage(token,venue),o->warn((String)o));
        });
        if(list.length()>0&&Radar.instance==null){
            button("فحص القائمة كاملة بالتناوب",false,()->{
                String token=key.getText().toString().trim();
                if(!token.matches("otc_live_[a-zA-Z0-9_-]{12,}")){warn("أدخل مفتاح بيانات OTCharts");return;}
                new AlertDialog.Builder(this).setTitle("فحص لمرة واحدة").setMessage(
                    "قراءة "+list.length()+" رمزاً بالتتابع، طلب كل دقيقة تقريباً من حصتك. قد تتكرر المحاولة عند انقطاع الشبكة. يبقى المفتاح في الذاكرة أثناء الفحص. لا تُفتح أي صفقة.")
                    .setNegativeButton("إلغاء",null).setPositiveButton("ابدأ الفحص",(dialog,which)->{
                        if(Radar.instance!=null)return;
                        String[] all=new String[list.length()];
                        for(int j=0;j<all.length;j++)all[j]=list.optString(j);
                        key.setText("");
                        Radar.requested=new Radar.Sweep(id,venue,token,all);
                        try{
                            startForegroundService(new Intent(this,Radar.class).putExtra("id",id).putExtra("platform",platform).putExtra("sweep",true));
                            show(1);
                        }catch(Exception e){Radar.requested=null;warn("تعذّر بدء الخدمة");}
                    }).show();
            });
        }
        EditText search=field("بحث ضمن "+list.length()+" رمزاً • اضغط على الزوج لاختياره",1,"");
        String selected=storage.getString("selected-"+venue,"");
        TextView choice=card("اختر رمزاً من القائمة");
        java.util.ArrayList<String> codes=new java.util.ArrayList<>();
        for(int i=0;i<list.length();i++)codes.add(list.optString(i));
        if(codes.contains(selected))choice.setText(titleFor(selected));
        TextView summary=text("",15,SILVER);
        Candles plot=new Candles(this);
        TextView report=new TextView(this);report.setTextColor(SILVER);report.setTextSize(16);report.setLineSpacing(dp(5),1);
        button("تحليل الزوج المحدد • ٢٤ قراءة",true,()->{
            String code=storage.getString("selected-"+venue,"");
            if(!codes.contains(code)){warn("اختَر رمزاً من القائمة أولاً");return;}
            String token=key.getText().toString().trim();key.setText("");plot.update(null);report.setText("");summary.setText("");
            task(()->new DirectFeed(token,venue,code),o->{
                DirectFeed d=(DirectFeed)o;plot.update(d.bars);
                long age=Instant.now().getEpochSecond()-d.start;
                summary.setText(titleFor(code)+" • "+Instant.ofEpochSecond(d.start)+"\n"+d.bars[d.bars.length-1][3]+" • "+
                    (age>=120||age<60?"بيانات قديمة":d.direction==0?"انتظار":d.direction>0?"صعود":"هبوط")+" • قراءة فقط");
                report.setText(Engine.report(d.votes));
                scroll.post(()->scroll.smoothScrollTo(0,summary.getTop()));
            });
        });
        body.addView(plot,-1,dp(170));body.addView(report);
        android.widget.GridLayout grid=new android.widget.GridLayout(this);
        grid.setColumnCount(2);body.addView(grid);
        Runnable filter=()->{
            grid.removeAllViews();
            String s=search.getText().toString().toUpperCase(java.util.Locale.US).replace("/","").trim();
            for(String code:codes){
                String name=titleFor(code);
                if(!name.replace("/","").toUpperCase(java.util.Locale.US).contains(s))continue;
                Button item=new Button(this);item.setText(name);item.setAllCaps(false);item.setTextSize(14);
                boolean picked=code.equals(storage.getString("selected-"+venue,""));
                item.setBackground(panel(picked));item.setTextColor(picked?BLACK:SILVER);
                GridLayout.LayoutParams lp=new GridLayout.LayoutParams();
                lp.columnSpec=GridLayout.spec(GridLayout.UNDEFINED,1f);lp.width=0;lp.height=dp(54);lp.setMargins(dp(3),dp(3),dp(3),dp(3));
                grid.addView(item,lp);
                item.setOnClickListener(v->{
                    if(busy)return;
                    storage.edit().putString("selected-"+venue,code).apply();
                    choice.setText(name);summary.setText("");report.setText("");plot.update(null);
                    for(int j=0;j<grid.getChildCount();j++){
                        Button cell=(Button)grid.getChildAt(j);
                        cell.setBackground(panel(cell==v));cell.setTextColor(cell==v?BLACK:SILVER);
                    }
                    scroll.smoothScrollTo(0,key.getTop()-dp(44));
                });
            }
        };
        search.addTextChangedListener(new android.text.TextWatcher(){
            public void beforeTextChanged(CharSequence s,int a,int b,int c){}
            public void onTextChanged(CharSequence s,int a,int b,int c){}
            public void afterTextChanged(android.text.Editable e){filter.run();}
        });
        filter.run();
        button("دليل مفتاح البيانات",false,()->external("https://otcharts.com/api-key"));
        button("العودة للرادار",false,()->show(1));
    }
    void account(){
        text("العضو   /   "+id,24,SILVER);
        card("قراءة الرصيد تتطلب ربط "+platform+" معتمداً في إعدادات عضويتك. الأوامر المالية غير مفعّلة.");
        button("فحص إعدادات خادم البيانات",false,()->task(()->Api.member.get("health"),o->{
            JSONObject h=(JSONObject)o,k=h.getJSONObject("otcDataKeyConfigured");
            message.setText("Render • مفتاح "+platform+(k.optBoolean(platform)?" موجود، صلاحية الخطة تتطلب فحص الرادار":" غير مهيأ")+" • سقف طلبات OTC اليومي "+h.optInt("otcDailyRequestCap")+" • لا تنفيذ مالي");
        }));
        for(String path:new String[]{"demo-account","real-balance"})
            button(path.equals("demo-account")?"فحص الحساب التجريبي":"فحص الحساب الحقيقي",false,()->task(()->{
                if(!platform.equals(Api.member.get("members/me").getJSONObject("settings").getString("platform")))throw new java.io.IOException("منصة العضوية ليست "+platform);
                return Api.member.get("members/"+path);
            },o->{JSONObject a=(JSONObject)o;if(platform.equals(a.getString("platform")))message.setText("الرصيد من الموصل • "+a.getDouble("balance"));}));
        button("الأزواج والمؤشرات",true,()->show(7));
        button("دعم المزوّد • مشكلة 402",false,()->external("https://otcharts.com/contact"));
        button("مسح جلسة المنصة من الجهاز",false,this::clearWeb);
        button("خروج وإيقاف الرادار",true,()->{clearWeb();logout(Api.member);});
    }
    void external(String url){
        try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(url)));}
        catch(ActivityNotFoundException e){warn(url);}
    }
    void clearWeb(){
        if(web!=null){if(web.getParent()!=null)((ViewGroup)web.getParent()).removeView(web);web.stopLoading();web.clearCache(true);web.destroy();web=null;}
        WebStorage.getInstance().deleteAllData();CookieManager.getInstance().removeAllCookies(null);
    }
    protected void onPause(){super.onPause();if(web!=null)CookieManager.getInstance().flush();}
    public void onBackPressed(){
        if(busy)return;
        if(page==2&&web!=null&&web.canGoBack())web.goBack();else if(page==6)logout(Api.admin);else if(page==5)show(0);
        else if(page>=2)show(1);else moveTaskToBack(true);
    }
    protected void onDestroy(){ui.removeCallbacksAndMessages(null);io.shutdownNow();if(web!=null)web.destroy();super.onDestroy();}
}

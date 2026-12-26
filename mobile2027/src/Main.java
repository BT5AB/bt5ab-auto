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
    static final int SILVER=0xffe1e5eb, MUTED=0xffadb5c1, BLACK=0xff090b0f;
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
        if(api==Api.member){stopService(new Intent(this,Radar.class));id="";Radar.status="الرادار متوقف";}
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
    void dashboard(){
        SharedPreferences p=prefs();venue=p.getString("venue","quotex");
        ArrayList<String> codes=new ArrayList<>(selected(catalog()));
        text("محاكاة Quotex • "+(venue.equals("quotex")?"OTC":"عادي"),22,SILVER);
        live=card(Radar.status);
        button("اختيار الأزواج • "+codes.size()+" محدد",true,()->show(7));
        card("محاكاة محلية فقط • عائد أعلى من ٨٥٪ حصراً. يبقى الزوج محدداً ويُعاد فحصه بالتناوب.");
        if(Radar.instance==null){
            TextView preview=new TextView(this);preview.setTextColor(SILVER);pad(preview,12);
            Amount[] a=new Amount[3];EditText[] base=new EditText[1];
            Runnable recalc=()->{
                try{
                    String raw=base[0].getText().toString().trim();
                    long balance=raw.isEmpty()?0:Engine.amountCents(raw,false,0);
                    long b=a[0].cents(balance),l=a[1].cents(balance),g=a[2].cents(balance);
                    if(b>l||balance>0&&l>balance)throw new IllegalArgumentException();
                    preview.setText("بالدولار • الصفقة "+Radar.amount(b)+" • وقف الخسارة "+Radar.amount(l)+" • الهدف "+Radar.amount(g));
                    preview.setTag(new long[]{b,l,g});
                }catch(Exception e){preview.setTag(null);preview.setText("أكمل القيم • الصفقة ضمن وقف الخسارة والوقف ضمن الرصيد. النسب تتطلب رصيداً ومبلغاً يعادل سنتاً على الأقل.");}
            };
            base[0]=number("رصيد بداية المحاكاة بالدولار • مطلوب للنسب فقط","base",recalc);
            text("اضغط $ أو % لتبديل الوحدة لكل قيمة. الحدود لكل جلسة.",14,MUTED);
            a[0]=new Amount("مبلغ الصفقة","bet",recalc);
            a[1]=new Amount("وقف الخسارة","loss",recalc);
            a[2]=new Amount("جني الأرباح","profit",recalc);
            body.addView(preview);recalc.run();
            button("بدء النسخ التجريبي",true,()->{
                if(codes.isEmpty()){warn("اختر زوجاً واحداً على الأقل");return;}
                long[] v=(long[])preview.getTag();if(v==null){warn(preview.getText().toString());return;}
                try{
                    if(Build.VERSION.SDK_INT>=33&&checkSelfPermission("android.permission.POST_NOTIFICATIONS")!=0)
                        requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"},27);
                    startForegroundService(new Intent(this,Radar.class).putExtra("platform",platform).putExtra("id",id)
                        .putExtra("venue",venue).putStringArrayListExtra("codes",codes).putExtra("stake",v[0]).putExtra("loss",v[1]).putExtra("profit",v[2]));
                    ui.postDelayed(()->{if(page==1)show(1);},450);
                }catch(Exception e){warn("تعذر تشغيل المحاكاة");}
            });
        }else button("إيقاف الرادار",true,()->{Radar active=Radar.instance;if(active!=null)active.halt("توقف الرادار");ui.postDelayed(()->{if(page==1)show(1);},300);});
        text("المتابعة بالخلفية أثناء ظهور إشعار الخدمة",14,MUTED);
        wasRunning=Radar.instance!=null;
        caption=text("",13,MUTED);chart=new Candles(this);body.addView(chart,-1,dp(170));
        signal=text("",14,MUTED);
        button("عرض الاستراتيجيات والمؤشرات",false,()->new AlertDialog.Builder(this).setTitle("قراءات المحرك").setItems(Engine.names,null).setPositiveButton("إغلاق",null).show());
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
        if(Radar.instance!=null){card("أوقف الرادار قبل تغيير الأزواج");return;}
        boolean otc=venue.equals("quotex");
        text(otc?"Quotex • OTC":"Quotex • السوق العادي",21,SILVER);
        button(otc?"التبديل إلى السوق العادي":"التبديل إلى OTC",false,()->{
            venue=otc?"quotex_live":"quotex";prefs().edit().putString("venue",venue).apply();show(7);
        });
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
        card("الحساب التجريبي والحقيقي غير مربوطين بالمحرك. لعرض الرصيد سجّل الدخول داخل المنصة. المحاكاة المحلية لا ترسل أوامر مالية.");
        button("فتح Quotex لعرض الحساب",true,()->show(2));
        button("اختيار الأزواج",false,()->show(7));
        button("مسح جلسة المنصة من الجهاز",false,this::clearWeb);
        button("خروج وإيقاف الرادار",true,()->{clearWeb();logout(Api.member);});
    }
    void clearWeb(){
        if(web!=null){if(web.getParent()!=null)((ViewGroup)web.getParent()).removeView(web);web.stopLoading();web.clearCache(true);web.destroy();web=null;}
        WebStorage.getInstance().deleteAllData();CookieManager.getInstance().removeAllCookies(null);
    }
    protected void onPause(){if(opening!=null)opening.finish();super.onPause();if(web!=null)CookieManager.getInstance().flush();}
    public void onBackPressed(){
        if(opening!=null){opening.finish();return;}
        if(busy)return;
        if(page==2&&web!=null&&web.canGoBack())web.goBack();else if(page==6)logout(Api.admin);else if(page==5)show(0);
        else if(page>=2)show(1);else moveTaskToBack(true);
    }
    protected void onDestroy(){ui.removeCallbacksAndMessages(null);io.shutdownNow();if(web!=null)web.destroy();super.onDestroy();}
}

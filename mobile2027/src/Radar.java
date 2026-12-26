package com.bt5ab.auto2027;
import android.app.*;
import android.content.*;
import android.os.*;
import java.util.*;
import java.util.concurrent.*;
import java.time.*;
import java.net.URLEncoder;
import org.json.*;

public class Radar extends Service {
    static volatile Radar instance;
    static volatile String status="الرادار متوقف";
    private final ScheduledExecutorService worker=Executors.newSingleThreadScheduledExecutor();
    private volatile boolean stopped;
    String id,platform;
    private long nextOtc;
    private String otcNote="";
    volatile String signal="";
    volatile long signalUntil;
    String activeSignal(){return System.currentTimeMillis()<signalUntil?signal:"";}
    private SharedPreferences store;
    private JSONArray forex,otc;
    volatile double[][] latest;
    volatile String caption="";
    private long stake,loss,profit;
    private int cursor,failures;
    private final Map<String,String> rows=new LinkedHashMap<>();
    static SharedPreferences prefs(Context c,String id,String platform){return c.getSharedPreferences("simulation-"+id+(Engine.PO.equals(platform)?"-po":""),MODE_PRIVATE);}
    static String amount(long cents){return String.format(Locale.US,"%.2f",cents/100.0);}
    public IBinder onBind(Intent i){return null;}
    public int onStartCommand(Intent i,int flags,int startId){
        if("end".equals(i.getAction())){halt("توقف الرادار");return START_NOT_STICKY;}
        if(instance!=null)return START_NOT_STICKY;
        NotificationManager nm=getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel("scan","رادار الأسواق",NotificationManager.IMPORTANCE_LOW));
        PendingIntent open=PendingIntent.getActivity(this,0,new Intent(this,Main.class),PendingIntent.FLAG_IMMUTABLE);
        PendingIntent stop=PendingIntent.getService(this,1,new Intent(this,Radar.class).setAction("end"),PendingIntent.FLAG_IMMUTABLE);
        startForeground(27,new Notification.Builder(this,"scan").setSmallIcon(android.R.drawable.ic_menu_compass)
            .setContentTitle("BT5AB   /   2027").setContentText("تحليل مرجعي ومحاكاة فقط").setContentIntent(open)
            .addAction(new Notification.Action.Builder((android.graphics.drawable.Icon)null,"إيقاف",stop).build()).setOngoing(true).build());
        id=i.getStringExtra("id");
        if(id==null||!id.matches("[0-9]{4,30}")){stopSelf();return START_NOT_STICKY;}
        stake=i.getLongExtra("stake",0);loss=i.getLongExtra("loss",0);profit=i.getLongExtra("profit",0);
        platform=i.getStringExtra("platform");
        if(!Engine.PO.equals(platform)&&!Engine.QX.equals(platform)){stopSelf();return START_NOT_STICKY;}
        store=prefs(this,id,platform);
        instance=this; status="جارٍ التحقق من العضوية ومصادر الأسعار…";
        worker.execute(this::tick);
        return START_NOT_STICKY;
    }
    public void onTimeout(int startId,int type){halt("انتهت مدة العمل بالخلفية");}
    void halt(String msg){stopped=true;status=msg;stopSelf();}
    public void onDestroy(){stopped=true;worker.shutdownNow();if(instance==this)instance=null;super.onDestroy();}
    void tick(){
        int delay=60;
        try{
            JSONObject me=Api.member.get("members/me");
            if(!id.equals(me.getString("id"))||!"approved".equals(me.getString("status"))){halt("العضوية غير معتمدة");return;}
            JSONObject symbols=new JSONObject(Api.read(getAssets().open("symbols.json")));
            forex=symbols.getJSONArray("forex");otc=symbols.getJSONArray(Engine.PO.equals(platform)?"pocket":"otc");
            boolean enabled=Api.member.get("health").getJSONObject("otcDataKeyConfigured").optBoolean(platform);
            if(stopped)return;
            signalUntil=0;
            if(enabled&&store.contains("pending")) {
                try{reconcile();}catch(Exception failure){otcNote="بانتظار شمعة التسوية من المصدر";}
            }
            if(!store.contains("pending")&&!Engine.allowed(store.getLong("net",0),stake,loss,profit)){halt("توقفت المحاكاة عند حد المخاطر");return;}
            if(enabled&&!store.contains("pending")&&System.currentTimeMillis()>=nextOtc){
                otcNote="";
                try{scan(otc,true);}catch(Exception failure){otcNote="تعذّر تحديث OTC";}
                if(!otcNote.isEmpty())nextOtc=System.currentTimeMillis()+900000;
            }
            if(!enabled) for(int k=0;k<otc.length();k++)rows.remove(otc.getString(k));
            scan(forex,false);
            cursor+=3;
            if(stopped)return;
            failures=0;
            status=platform+" • "+(enabled?(otcNote.isEmpty()?"OTCharts • فحص العوائد":otcNote):"OTC غير مهيأ • لا توجد عوائد للتنفيذ")+
              "\nفوركس مرجعي فقط • آخر فحص لكل أصل بتوقيت UTC\n\n"+String.join("\n\n",rows.values());
        }catch(Exception e){
            if(stopped)return;
            delay=Math.min(120,10<<Math.min(failures++,4));
            latest=null;caption="";signalUntil=0;
            status="تعذّر تحديث البيانات أو العضوية • إعادة المحاولة بعد "+delay+" ث";
        }
        if(!stopped&&!worker.isShutdown())worker.schedule(this::tick,delay,TimeUnit.SECONDS);
    }
    static long stamp(JSONObject b)throws Exception{return Instant.parse(b.getString("datetime").replace(' ','T')+"Z").toEpochMilli();}
    void scan(JSONArray symbols,boolean isOtc)throws Exception{
        List<String> batch=new ArrayList<>();
        for(int j=0;j<3;j++)batch.add(symbols.getString((cursor+j)%symbols.length()));
        JSONArray results=Api.member.get("auto-scan?interval=1min&symbols="+URLEncoder.encode(String.join(",",batch),"UTF-8")+
          (isOtc?"&platform="+URLEncoder.encode(platform,"UTF-8")+"&sequential=1":"")).getJSONArray("results");
        for(int j=0;j<results.length()&&!stopped;j++){
            JSONObject item=results.getJSONObject(j); String name=item.getString("symbol");
            if(!batch.contains(name))continue;
            String label=name+"   •   "+Instant.now().toString().substring(11,16)+"\n";
            JSONObject p=item.optJSONObject("payout"),data=item.optJSONObject("data");
            double pct=p==null?Double.NaN:p.optDouble("percent");
            String code=item.optString("error");
            if(isOtc&&("otc-key-or-plan".equals(code)||"limit".equals(code)))otcNote=Engine.feedError(code);
            if(data==null||data.optBoolean("stale",true)){
                rows.put(name,label+(data!=null?"شموع قديمة":item.optString("error").equals("payout-low")?"معلّق • "+pct+"%":Engine.feedError(code)));continue;
            }
            if(isOtc&&!validSource(data,name))continue;
            if(!isOtc&&!"Twelve Data".equals(data.optString("source"))&&!"Yahoo Finance".equals(data.optString("source")))continue;
            if(!name.equals(data.getString("symbol"))||!"1min".equals(data.getString("interval"))||!"UTC".equals(data.getString("timezone")))continue;
            JSONArray bars=data.getJSONArray("candles");
            double[][] prices=new double[bars.length()][4];long time=0;
            for(int k=0;k<bars.length();k++){
                JSONObject b=bars.getJSONObject(k);
                long t=stamp(b);if(t<=time)throw new JSONException("time");time=t;
                prices[k]=new double[]{b.getDouble("open"),b.getDouble("high"),b.getDouble("low"),b.getDouble("close")};
            }
            JSONObject votes=data.getJSONObject("analysis").getJSONObject("votes");
            String[] keys={"RSI","MACD","EMA 20/50","Bollinger","Price Action"};
            int[] base=new int[5];for(int k=0;k<5;k++)base[k]=votes.getInt(keys[k]);
            int side=Engine.consensus(Engine.votes(prices,base));
            long now=System.currentTimeMillis(),age=now-time-60000;
            if(age<0||age>=60000){rows.put(name,label+"بانتظار شمعة حديثة");continue;}
            if(!isOtc||validSource(data,name)){
                caption=name+"   •   "+data.getString("source")+"   •   "+Instant.ofEpochMilli(time).toString();
                latest=prices;
            }
            boolean eligible=isOtc&&p!=null&&"OTCharts".equals(p.optString("source"))&&platform.equals(p.optString("platform"))
                &&p.optBoolean("open")&&name.equals(p.optString("symbol"))&&validSource(data,name)
                &&Engine.eligible(pct,now-p.getLong("observedAt"),age);
            if(side!=0&&(eligible||(!isOtc&&signalUntil==0))){
                signal=name+" • "+(side>0?"صعود":"هبوط")+" • "+(eligible?"عائد مرصود "+pct+"%":"فوركس مرجعي دون عائد منصة")+" • "+Instant.ofEpochMilli(time+60000);
                signalUntil=time+120000;
            }
            rows.put(name,label+data.getString("source")+"  •  "+prices[prices.length-1][3]+"  •  "+
               (side==0?"انتظار":side>0?"صعود":"هبوط")+(eligible?"  •  "+pct+"%":"  •  دون تنفيذ"));
            if(eligible&&side!=0&&!stopped&&!store.contains("pending")&&Engine.allowed(store.getLong("net",0),stake,loss,profit)){
                JSONObject trade=new JSONObject().put("symbol",name).put("side",side).put("stake",stake).put("pct",pct).put("minute",time+120000);
                if(!store.edit().putString("pending",trade.toString()).commit())halt("تعذّر حفظ المحاكاة");
            }
        }
    }
    boolean validSource(JSONObject d,String name){
        return "OTCharts".equals(d.optString("source"))&&Engine.matches(platform,d.optString("platform"),d.optString("venue"))
            &&name.equals(d.optString("symbol"))&&"1min".equals(d.optString("interval"))&&"UTC".equals(d.optString("timezone"));
    }
    void reconcile()throws Exception{
        JSONObject t=new JSONObject(store.getString("pending","{}"));
        long minute=t.getLong("minute");String name=t.getString("symbol");
        if(System.currentTimeMillis()<minute+60000)return;
        JSONObject d=Api.member.get("analyze?interval=1min&platform="+URLEncoder.encode(platform,"UTF-8")+"&symbol="+URLEncoder.encode(name,"UTF-8"));
        if(!validSource(d,name)||stopped)return;
        JSONArray bars=d.getJSONArray("candles");
        for(int i=0;i<bars.length();i++){
            JSONObject b=bars.getJSONObject(i);if(stamp(b)!=minute)continue;
            long pnl=Engine.settle(t.getLong("stake"),t.getDouble("pct"),t.getInt("side"),b.getDouble("open"),b.getDouble("close"));
            t.put("pnl",pnl).put("entry",b.getDouble("open")).put("exit",b.getDouble("close"));
            break;
        }
        if(!t.has("pnl")&&System.currentTimeMillis()<minute+660000)return;
        JSONArray history=new JSONArray(store.getString("history","[]"));history.put(t);
        if(history.length()>200)history.remove(0);
        if(!store.edit().remove("pending").putString("history",history.toString()).putLong("net",store.getLong("net",0)+t.optLong("pnl")).commit())
            halt("تعذر حفظ التسوية");
    }
}

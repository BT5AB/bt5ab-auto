package com.bt5ab.auto2027;
import android.app.*;
import android.content.*;
import android.os.*;
import java.util.*;
import java.util.concurrent.*;
import java.time.*;

import org.json.*;

public class Radar extends Service {
    static volatile Radar instance;
    static volatile String status="الرادار متوقف";
    private final ScheduledExecutorService worker=Executors.newSingleThreadScheduledExecutor();
    private volatile boolean stopped;
    String id,platform;

    volatile String signal="";
    volatile long signalUntil;
    String activeSignal(){return System.currentTimeMillis()<signalUntil?signal:"";}
    private SharedPreferences store;
    private List<String> codes;
    private String venue;
    private long startNet;
    volatile String details="";
    volatile double[][] latest;
    volatile String caption="";
    private long stake,loss,profit;
    private int cursor,failures;
    private final Map<String,String> rows=new LinkedHashMap<>();
    static SharedPreferences prefs(Context c,String id,String platform){return c.getSharedPreferences("simulation-"+id,MODE_PRIVATE);}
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
            .setContentTitle("BT5 النسخ").setContentText("تحليل مرجعي ومحاكاة فقط").setContentIntent(open)
            .addAction(new Notification.Action.Builder((android.graphics.drawable.Icon)null,"إيقاف",stop).build()).setOngoing(true).build());
        id=i.getStringExtra("id");
        if(id==null||!id.matches("[0-9]{4,30}")){stopSelf();return START_NOT_STICKY;}
        stake=i.getLongExtra("stake",0);loss=i.getLongExtra("loss",0);profit=i.getLongExtra("profit",0);
        platform=i.getStringExtra("platform");
        if(!Engine.QX.equals(platform)){stopSelf();return START_NOT_STICKY;}
        venue=i.getStringExtra("venue");codes=i.getStringArrayListExtra("codes");
        if(!Engine.supported(venue)||codes==null||codes.isEmpty()||!Engine.allowed(0,stake,loss,profit)){
            halt("راجع الأزواج وحدود المحاكاة");return START_NOT_STICKY;
        }
        store=prefs(this,id,platform);startNet=store.getLong("net",0);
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
            if(stopped)return;
            signalUntil=0;
            if(store.contains("pending"))reconcile();
            if(stopped)return;
            if(store.contains("pending"))status="بانتظار شمعة تسوية المحاكاة";
            else if(!allowed()){halt("توقفت المحاكاة عند حد المخاطر");return;}
            else scan();
            failures=0;
        }catch(Exception e){
            if(stopped)return;
            delay=Math.min(120,15<<Math.min(failures++,3));
            latest=null;caption="";details="";signalUntil=0;
            status="المحاكاة معلّقة • تعذر تحديث العضوية أو بيانات السوق. إعادة المحاولة بعد "+delay+" ث";
        }
        if(!stopped&&!worker.isShutdown())worker.schedule(this::tick,delay,TimeUnit.SECONDS);
    }
    boolean allowed(){return Engine.allowed(store.getLong("net",0)-startNet,stake,loss,profit);}
    JSONObject request(String market,List<String> batch,Long minute)throws Exception{
        JSONObject query=new JSONObject().put("venue",market).put("codes",new JSONArray(batch));
        if(minute!=null)query.put("minute",minute);
        JSONObject reply=(JSONObject)Api.member.call("members/mobile-markets",query);
        if(!stopped&&!reply.getBoolean("enabled"))halt("النسخ التجريبي متوقف • بانتظار تفعيل بيانات السوق من الإدارة");
        if(!stopped&&!market.equals(reply.getString("venue")))throw new JSONException("venue");
        return reply;
    }
    void scan()throws Exception{
        List<String> batch=Engine.batch(codes,cursor);
        JSONObject reply=request(venue,batch,null);
        if(stopped)return;
        JSONArray results=reply.getJSONArray("results");
        cursor=(cursor+batch.size())%codes.size();
        for(int j=0;j<results.length()&&!stopped;j++){
            JSONObject item=results.getJSONObject(j);
            String code=item.getString("code");
            if(!batch.contains(code))continue;
            String name=code.replace("_otc"," OTC");
            String label=name+" • "+Instant.now().toString().substring(11,16)+" UTC • ";
            double pct=item.optDouble("pct");
            rows.put(code,label+(pct<=85?"معلّق • "+pct+"%":"بانتظار عائد وشموع حديثة"));
            if(!item.optBoolean("eligible"))continue;
            JSONArray bars=item.getJSONArray("bars");
            if(bars.length()<60)continue;
            double[][] prices=new double[bars.length()][4];long time=0;
            for(int k=0;k<bars.length();k++){
                JSONObject b=bars.getJSONObject(k);
                long t=b.getLong("time")*1000;
                if(t%60000!=0||k>0&&t-time!=60000)throw new JSONException("time");
                time=t;
                prices[k]=new double[]{b.getDouble("open"),b.getDouble("high"),b.getDouble("low"),b.getDouble("close")};
            }
            int[] readings=Engine.analyze(prices,Engine.baseVotes(prices));
            int side=Engine.confirmed(readings);
            long now=System.currentTimeMillis();
            if(!Engine.eligible(pct,now-item.getLong("observedAt"),now-time-60000))continue;
            caption=name+" • "+Instant.ofEpochMilli(time);latest=prices;details=Engine.report(readings);
            rows.put(code,label+pct+"% • "+(side==0?"انتظار":side>0?"صعود":"هبوط"));
            if(side!=0&&!stopped&&!store.contains("pending")&&allowed()){
                JSONObject trade=new JSONObject().put("symbol",name).put("venue",venue).put("code",code)
                    .put("side",side).put("stake",stake).put("pct",pct).put("minute",time+120000);
                if(stopped)return;
                if(!store.edit().putString("pending",trade.toString()).commit()){halt("تعذّر حفظ المحاكاة");return;}
                signal=rows.get(code);signalUntil=time+120000;
            }
        }
        if(!stopped)status="محاكاة • آخر فحص لكل زوج\n"+String.join("\n",rows.values());
    }
    void reconcile()throws Exception{
        JSONObject t=new JSONObject(store.getString("pending","{}"));
        long minute=t.getLong("minute");
        if(System.currentTimeMillis()<minute+60000)return;
        String code=t.optString("code",t.getString("symbol").replace("/","").replace(" OTC","_otc"));
        JSONObject d=request(t.optString("venue","quotex"),Collections.singletonList(code),minute);
        if(stopped||!code.equals(d.getString("code")))return;
        JSONObject b=d.optJSONObject("bar");
        if(b!=null&&b.getLong("time")*1000==minute){
            long pnl=Engine.settle(t.getLong("stake"),t.getDouble("pct"),t.getInt("side"),b.getDouble("open"),b.getDouble("close"));
            t.put("pnl",pnl).put("entry",b.getDouble("open")).put("exit",b.getDouble("close"));

        }
        if(!t.has("pnl")&&System.currentTimeMillis()<minute+660000)return;
        JSONArray history=new JSONArray(store.getString("history","[]"));history.put(t);
        if(history.length()>200)history.remove(0);
        if(!store.edit().remove("pending").putString("history",history.toString()).putLong("net",store.getLong("net",0)+t.optLong("pnl")).commit())
            halt("تعذر حفظ التسوية");
    }
}

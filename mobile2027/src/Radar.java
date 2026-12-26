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
    private int frame,mask,mode,factor,step,min;
    private boolean analyzeOnly,align,trend,m1;
    volatile long updated,session,nextStake;
    private String retry="";
    final Map<String,String> reports=new ConcurrentHashMap<>();
    final Map<String,String> snapshots=new ConcurrentHashMap<>();
    private final Map<String,TreeMap<Long,double[]>> series=new HashMap<>();
    static String day(){return LocalDate.now(ZoneOffset.UTC).toString();}
    static long daily(SharedPreferences p){return day().equals(p.getString("day",""))?p.getLong("daily",0):0;}
    volatile String details="";
    volatile double[][] latest;
    volatile String caption="";
    private long stake,loss,profit;
    private int cursor,failures;
    private final Map<String,String> rows=new LinkedHashMap<>();
    private final Map<String,Long> validUntil=new HashMap<>();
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
        if(!Engine.supported(venue)&&!"all".equals(venue)||codes==null||codes.isEmpty()||!Engine.allowed(0,stake,loss,profit)){
            halt("راجع الأزواج وحدود المحاكاة");return START_NOT_STICKY;
        }
        store=prefs(this,id,platform);session=store.getLong("session",0)+1;
        store.edit().putLong("session",session).apply();
        frame=store.getInt("frame",1);mask=store.getInt("mask",1023);min=store.getInt("min",85);
        mode=store.getInt("mode",0);factor=store.getInt("factor",20);
        align=store.getBoolean("align",true);trend=store.getBoolean("trend",false);
        analyzeOnly=i.getBooleanExtra("analysis",false);nextStake=stake;
        m1=i.getBooleanExtra("m1",false);
        if(m1){mode=3;factor=10;frame=1;}
        if(mask==0){halt("اختر استراتيجية واحدة على الأقل");return START_NOT_STICKY;}
        instance=this; status="جارٍ التحقق من العضوية ومصادر الأسعار…";
        worker.execute(this::tick);
        return START_NOT_STICKY;
    }
    public void onTimeout(int startId,int type){halt("انتهت مدة العمل بالخلفية");}
    synchronized void halt(String msg){
        stopped=true;signalUntil=0;
        if(store!=null&&store.contains("pending")){
            try{
                JSONObject t=new JSONObject(store.getString("pending","{}"));
                if(t.getLong("minute")>System.currentTimeMillis())store.edit().remove("pending").apply();
            }catch(JSONException ignored){}
        }
        getSystemService(NotificationManager.class).cancel(28);status=msg;stopSelf();
    }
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
            else if(!analyzeOnly&&!allowed()){halt("توقفت المحاكاة عند حد المخاطر");return;}
            else if(m1)minuteScan();
            else scan();
            failures=0;
        }catch(Exception e){
            if(stopped)return;
            delay=Math.min(120,15<<Math.min(failures++,3));
            latest=null;caption="";details="";signalUntil=0;
            status="المحاكاة معلّقة • تعذر تحديث العضوية أو بيانات السوق. إعادة المحاولة بعد "+delay+" ث";
        }
        if(!stopped&&!worker.isShutdown())worker.schedule(this::tick,failures==0?
            (m1?10000:60500-System.currentTimeMillis()%60000):delay*1000L,TimeUnit.MILLISECONDS);
    }
    boolean allowed(){return step<=3&&nextStake<=100000000&&Engine.allowed(daily(store),nextStake,loss,profit);}
    JSONObject request(String market,List<String> batch,Long minute)throws Exception{
        JSONObject query=new JSONObject().put("venue",market).put("codes",new JSONArray(batch));
        if(minute!=null)query.put("minute",minute);
        JSONObject reply=(JSONObject)Api.member.call("members/mobile-markets",query);
        if(!stopped&&!reply.getBoolean("enabled"))halt("النسخ التجريبي متوقف • بانتظار تفعيل بيانات السوق من الإدارة");
        if(!stopped&&!market.equals(reply.getString("venue")))throw new JSONException("venue");
        return reply;
    }
    private void minuteScan()throws Exception{
        status=retry.isEmpty()?"محاكاة الدقيقة • انتظار إشارة مؤهلة":"محاكاة الدقيقة • انتظار محاولة بنفس المبلغ على "+retry.substring(7);
        for(Five f:Api.feed(true)){
            if(stopped)return;
            String code=f.pair+"_otc";
            if(!f.upcoming(Instant.now())||!retry.isEmpty()&&!retry.equals("quotex:"+code))continue;
            if(!store.getBoolean("auto",false)&&!codes.contains(code)&&!codes.contains("quotex:"+code))continue;
            long at=f.entry.toEpochMilli();
            if(at<=store.getLong("lastMinuteEntry",0))continue;
            JSONObject reply=request("quotex",Collections.singletonList(code),null);
            if(stopped)return;
            JSONArray a=reply.getJSONArray("results");
            status="معلّق • لا يوجد عائد مؤهل متحقق أو شموع حديثة";
            if(a.length()!=1)return;
            JSONObject item=a.getJSONObject(0);
            if(!code.equals(item.getString("code"))||!item.optBoolean("eligible"))return;
            double pct=item.getDouble("pct");
            JSONArray bars=item.getJSONArray("bars");
            if(bars.length()<60)return;
            double[][] prices=new double[bars.length()][4];
            for(int k=0;k<bars.length();k++){
                JSONObject b=bars.getJSONObject(k);
                prices[k]=new double[]{b.getDouble("open"),b.getDouble("high"),b.getDouble("low"),b.getDouble("close")};
            }
            int[] v=Engine.analyze(prices,Engine.baseVotes(prices));
            int side=f.up?1:-1;
            double[] bar=prices[prices.length-1];
            if(v[6]==-side||trend&&v[6]!=side||Math.abs(bar[0]-bar[3])<=(bar[1]-bar[2])*.1){
                status="تخطّي إشارة الدقيقة • شمعة دوجي أو اتجاه غير مناسب";return;
            }
            long close=bars.getJSONObject(bars.length()-1).getLong("time")*1000+60000;
            long observed=item.getLong("observedAt");
            JSONObject trade=new JSONObject().put("symbol",f.pair+" OTC").put("venue","quotex").put("code",code)
                .put("side",side).put("stake",stake).put("pct",pct).put("minute",at)
                .put("frame",1).put("session",session).put("fixedRetry",step==1);
            synchronized(this){
                long now=System.currentTimeMillis();
                if(stopped||store.contains("pending")||!allowed()||!f.upcoming(Instant.ofEpochMilli(now))
                    ||pct<=min||at-observed>60000||!Engine.eligible(pct,now-observed,now-close))return;
                if(!store.edit().putString("pending",trade.toString()).putLong("lastMinuteEntry",at).commit()){
                    halt("تعذر حفظ المحاكاة");return;
                }
                status="محاكاة دقيقة • "+f.pair+" • $"+amount(stake)+(step==1?" • محاولة ثانية":"");
            }
            return;
        }
    }
    void scan()throws Exception{
        String market=venue;
        if(store.getBoolean("auto",false)){
            market=venue.equals("all")?(cursor%2==0?"quotex":"quotex_live"):venue;
            JSONObject list=(JSONObject)Api.member.call("members/mobile-markets",new JSONObject().put("venue",market));
            if(stopped)return;
            if(!list.optBoolean("enabled")){halt("بانتظار تفعيل بيانات السوق من الإدارة");return;}
            if(!market.equals(list.getString("venue")))throw new JSONException("venue");
            JSONArray arr=list.getJSONArray("codes");codes=new ArrayList<>();
            for(int i=0;i<arr.length();i++)codes.add(arr.getString(i));
            if(codes.isEmpty()){cursor++;status="لا توجد رموز متاحة";return;}
        }
        int turn=venue.equals("all")?cursor/2:cursor;
        if(market.equals("all")){
            market=cursor%2==0?"quotex":"quotex_live";
            List<String> group=new ArrayList<>();
            for(String entry:codes)if(entry.startsWith(market+":"))group.add(entry.split(":",2)[1]);
            if(group.isEmpty()){cursor++;return;}
            scanGroup(group,market,turn);return;
        }
        scanGroup(codes,market,turn);
    }
    void scanGroup(List<String> pool,String market,int turn)throws Exception{
        List<String> batch=Engine.batch(pool,turn*3%pool.size());
        cursor++;
        if(!retry.isEmpty()&&retry.startsWith(market+":")&&
            (codes.contains(retry)||codes.contains(retry.split(":",2)[1])))batch=Collections.singletonList(retry.split(":",2)[1]);
        JSONObject reply=request(market,batch,null);
        if(stopped)return;
        JSONArray results=reply.getJSONArray("results");
        updated=System.currentTimeMillis();
        for(int j=0;j<results.length()&&!stopped;j++){
            JSONObject item=results.getJSONObject(j);
            String code=item.getString("code");
            if(!batch.contains(code))continue;
            String key=market+":"+code;
            String name=code.replace("_otc"," OTC");
            String label=name+" • "+Instant.now().toString().substring(11,16)+" UTC • ";
            double pct=item.optDouble("pct");
            String note=label+(pct<=min?"معلّق • "+pct+"%":"بانتظار عائد وشموع حديثة");
            validUntil.remove(key);rows.put(key,note);snapshots.put(key,note);reports.remove(key);
            if(!(pct>min&&pct<=100))continue;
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
            long now=System.currentTimeMillis();
            if(!Engine.eligible(pct,now-item.getLong("observedAt"),now-time-60000))continue;
            validUntil.put(key,item.getLong("observedAt")+60000);
            long span=frame*60000L,end=(time+60000)/span*span;
            TreeMap<Long,double[]> buffer=series.computeIfAbsent(key,x->new TreeMap<>());
            for(int k=0;k<prices.length;k++)buffer.put(time-(prices.length-1-k)*60000L,prices[k]);
            while(buffer.size()>121*frame)buffer.pollFirstEntry();
            List<double[]> block=new ArrayList<>();
            for(long t=end-60000;block.size()<120*frame&&buffer.containsKey(t);t-=60000)block.add(buffer.get(t));
            int size=block.size()/frame;
            if(size<61){
                String wait=label+pct+"% • جمع الشموع "+size+" / 61";
                rows.put(key,wait);snapshots.put(key,wait);continue;
            }
            block=block.subList(0,size*frame);Collections.reverse(block);
            prices=Engine.aggregate(block.toArray(new double[0][]),frame);
            int[] readings=Engine.analyze(prices,Engine.baseVotes(prices));
            int[] votes=Engine.strategies(prices,readings);
            int side=Engine.decision(votes,mask,readings[6],trend);
            caption=name+" • "+frame+"m • "+Instant.ofEpochMilli(end);latest=prices;
            StringBuilder report=new StringBuilder();
            for(int k=0;k<votes.length;k++)if((mask&(1<<k))!=0)report.append(Engine.systems[k]).append(votes[k]>0?" ↑":votes[k]<0?" ↓":" —").append("\n");
            details=report+Engine.report(readings);reports.put(key,details);
            String line=label+pct+"% • "+(side==0?"لم تكتمل الشروط":side>0?"شراء CALL":"بيع PUT");
            rows.put(key,line);snapshots.put(key,line);
            if(side==0)continue;
            signal=line;signalUntil=Math.min(now+60000,end+span);
            if(store.getBoolean("notify",false))try{notifySignal(line);}catch(SecurityException ignored){}
            long entry=align?end+span:time+120000;
            if(align&&entry-now>60000)continue;
            if(!analyzeOnly&&!stopped&&!store.contains("pending")&&allowed()&&
                (retry.isEmpty()||retry.equals(key))){
                JSONObject trade=new JSONObject().put("symbol",name).put("venue",market).put("code",code)
                    .put("side",side).put("stake",nextStake).put("pct",pct).put("minute",entry)
                    .put("frame",frame).put("session",session);
                synchronized(this){
                    if(stopped)return;
                    if(!store.edit().putString("pending",trade.toString()).commit()){halt("تعذّر حفظ المحاكاة");return;}
                }
            }
        }
        int eligible=0;
        for(long until:validUntil.values())if(until>System.currentTimeMillis())eligible++;
        if(!stopped)status=(analyzeOnly?"تحليل فقط":"محاكاة")+" • جلسة "+session+" • "+frame+"m • "+Instant.ofEpochMilli(updated).toString().substring(11,16)+" UTC"+
            "\nآخر نتائج الفحص • "+rows.size()+" • مؤهل بالعائد "+eligible+(analyzeOnly?"":" • التالي $"+amount(nextStake))+
            (store.contains("pending")?"\nبانتظار تسوية المحاكاة":"");
    }
    void notifySignal(String line){
        if(stopped)return;
        NotificationManager nm=getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel("signals","إشارات التحليل",NotificationManager.IMPORTANCE_DEFAULT));
        nm.notify(28,new Notification.Builder(this,"signals").setSmallIcon(android.R.drawable.ic_menu_compass)
            .setContentTitle("BT5 • إشارة تحليل فقط").setContentText(line).setTimeoutAfter(60000).build());
    }
    void reconcile()throws Exception{
        JSONObject t=new JSONObject(store.getString("pending","{}"));
        long minute=t.getLong("minute");
        long last=minute+(t.optInt("frame",1)-1)*60000L;
        if(System.currentTimeMillis()<last+60000)return;
        String code=t.optString("code",t.getString("symbol").replace("/","").replace(" OTC","_otc"));
        JSONObject d=request(t.optString("venue","quotex"),Collections.singletonList(code),minute);
        if(stopped||!code.equals(d.getString("code")))return;
        JSONObject b=d.optJSONObject("bar");
        if(b!=null&&b.getLong("time")*1000==minute){
            JSONObject exit=b;
            if(last!=minute){
                JSONObject close=request(t.getString("venue"),Collections.singletonList(code),last);
                exit=close.optJSONObject("bar");
                if(stopped||!code.equals(close.getString("code")))return;
            }
            if(exit!=null&&exit.getLong("time")*1000==last){
            long pnl=Engine.settle(t.getLong("stake"),t.getDouble("pct"),t.getInt("side"),b.getDouble("open"),exit.getDouble("close"));
            t.put("pnl",pnl).put("entry",b.getDouble("open")).put("exit",exit.getDouble("close"));

        }
        }
        if(!t.has("pnl")&&System.currentTimeMillis()<last+660000)return;
        if(stopped)return;
        if(t.optLong("session")==session){
            step=Engine.nextStep(mode,step,t.optLong("pnl"));
            nextStake=step>3?0:Engine.size(stake,step,factor);
            retry=(mode==1||mode==3)&&step==1?t.getString("venue")+":"+code:"";
        }
        JSONArray history=new JSONArray(store.getString("history","[]"));history.put(t);
        if(history.length()>200)history.remove(0);
        if(!store.edit().putString("day",day()).putLong("daily",daily(store)+t.optLong("pnl")).remove("pending").putString("history",history.toString()).putLong("net",store.getLong("net",0)+t.optLong("pnl")).commit())
            halt("تعذر حفظ التسوية");
    }
}

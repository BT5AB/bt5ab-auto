package com.bt5ab.auto2027;

import java.io.IOException;
import java.net.URL;
import javax.net.ssl.HttpsURLConnection;
import java.util.TreeMap;
import org.json.*;

final class DirectFeed {
    static final class Rejected extends IOException{
        private static final long serialVersionUID=1L;
        final int status;
        Rejected(int code){super(Engine.providerError(code));status=code;}
    }
    private static JSONObject get(String path,String key)throws Exception{
        if(!key.matches("otc_live_[a-zA-Z0-9_-]{12,}"))throw new IOException("أدخل مفتاح بيانات OTCharts فقط");
        HttpsURLConnection c=(HttpsURLConnection)new URL("https://otcharts.com/v1/"+path).openConnection();
        try{
            c.setConnectTimeout(10000);c.setReadTimeout(15000);
            c.setInstanceFollowRedirects(false);c.setUseCaches(false);
            c.setRequestProperty("Authorization","Bearer "+key);
            c.setRequestProperty("Accept","application/json");
            int code=c.getResponseCode();
            if(code!=200)throw new Rejected(code);
            return new JSONObject(Api.read(c.getInputStream()));
        }finally{c.disconnect();}
    }
    static String usage(String key,String venue)throws Exception{
        JSONObject u=get("usage",key);
        JSONArray books=u.getJSONArray("books");
        for(int i=0;i<books.length();i++){
            if(Engine.supported(venue)&&venue.equals(books.getString(i)))
                return venue+" • مصدر البيانات متاح للخطة • المتبقي "+u.getJSONObject("requests").getLong("remaining")+" طلباً • لا يثبت توفر العوائد";
        }
        throw new IOException("الخطة لا تشمل "+venue);
    }
    static JSONArray catalog(String key,String venue)throws Exception{
        if(!Engine.supported(venue))throw new IOException("سوق غير صالح");
        JSONObject result=get("symbols?venue="+venue,key);
        if(!venue.equals(result.getString("venue")))throw new IOException("السوق غير مطابق");
        JSONArray list=result.getJSONArray("symbols"),out=new JSONArray();
        java.util.TreeSet<String> codes=new java.util.TreeSet<>();
        for(int i=0;i<list.length();i++){
            String code=list.getJSONObject(i).getString("symbol");
            if(!code.isEmpty()&&code.length()<=100)codes.add(code);
        }
        if(codes.isEmpty())throw new IOException("لا توجد أصول في رد المزوّد");
        for(String code:codes)out.put(code);
        return out;
    }
    final long start;
    final double[][] bars;
    final int direction;
    final int[] votes;
    DirectFeed(String key,String venue,String code)throws Exception{
        if(!Engine.supported(venue)||code.isEmpty())throw new IOException("اختر سوقاً ورمزاً");
        JSONObject response=get("candles?venue="+venue+"&symbol="+java.net.URLEncoder.encode(code,"UTF-8")+"&tf=60&limit=121",key);
        if(!code.equals(response.optString("symbol"))||!venue.equals(response.optString("venue",venue))
            ||!"60s".equals(response.optString("interval"))||!response.optBoolean("open",true))
            throw new IOException("السوق مغلق أو البيانات غير مطابقة");
        long now=System.currentTimeMillis()/1000;
        TreeMap<Long,double[]> values=new TreeMap<>();
        JSONArray data=response.getJSONArray("candles");
        for(int i=0;i<data.length();i++){
            JSONObject c=data.getJSONObject(i);
            long t=c.getLong("time");
            if(t+60>now||!c.optBoolean("closed",true))continue;
            double[] row={c.getDouble("open"),c.getDouble("high"),c.getDouble("low"),c.getDouble("close")};
            if(t<=0||t%60!=0||values.put(t,row)!=null)throw new IOException("توقيت غير صالح أو مكرر");
        }
        if(values.size()<60||values.lastKey()-values.firstKey()!=(values.size()-1)*60L)
            throw new IOException("السلسلة غير مكتملة");
        start=values.lastKey();
        bars=values.values().toArray(new double[0][]);
        votes=Engine.analyze(bars,Engine.baseVotes(bars));
        direction=Engine.confirmed(votes);
    }
}

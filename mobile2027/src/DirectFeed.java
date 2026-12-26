package com.bt5ab.auto2027;

import java.io.IOException;
import java.net.URL;
import javax.net.ssl.HttpsURLConnection;
import java.util.TreeMap;
import org.json.*;

final class DirectFeed {
    private static JSONObject get(String path,String key)throws Exception{
        if(!key.matches("otc_live_[a-zA-Z0-9_-]{12,}"))throw new IOException("أدخل مفتاح بيانات OTCharts فقط");
        HttpsURLConnection c=(HttpsURLConnection)new URL("https://otcharts.com/v1/"+path).openConnection();
        try{
            c.setConnectTimeout(10000);c.setReadTimeout(15000);
            c.setInstanceFollowRedirects(false);c.setUseCaches(false);
            c.setRequestProperty("Authorization","Bearer "+key);
            c.setRequestProperty("Accept","application/json");
            int code=c.getResponseCode();
            if(code!=200)throw new IOException(Engine.providerError(code));
            return new JSONObject(Api.read(c.getInputStream()));
        }finally{c.disconnect();}
    }
    static String usage(String key,String platform)throws Exception{
        JSONObject u=get("usage",key);
        JSONArray books=u.getJSONArray("books");
        for(int i=0;i<books.length();i++){
            if(Engine.matches(platform,platform,books.getString(i)))
                return platform+" • مصدر البيانات متاح للخطة • المتبقي "+u.getJSONObject("requests").getLong("remaining")+" طلباً • لا يثبت توفر العوائد";
        }
        throw new IOException("الخطة لا تشمل "+platform);
    }
    final long start;
    final double[][] bars;
    final int direction;
    DirectFeed(String key,String platform,String symbol)throws Exception{
        if(!symbol.matches("[A-Z]{3}/[A-Z]{3} OTC"))throw new IOException("اختر زوج عملات OTC");
        String venue=Engine.QX.equals(platform)?"quotex":"otc";
        String code=symbol.substring(0,7).replace("/","")+"_otc";
        JSONObject response=get("candles?venue="+venue+"&symbol="+code+"&tf=60&limit=121",key);
        if(!code.equals(response.optString("symbol"))||!venue.equals(response.optString("venue",venue))
            ||!"60s".equals(response.optString("interval"))||!response.optBoolean("open",true))
            throw new IOException("السوق مغلق أو البيانات غير مطابقة");
        long now=System.currentTimeMillis()/1000;
        TreeMap<Long,double[]> values=new TreeMap<>();
        JSONArray data=response.getJSONArray("candles");
        for(int i=0;i<data.length();i++){
            JSONObject c=data.getJSONObject(i);
            long t=c.getLong("time")-(Engine.PO.equals(platform)?7200:0);
            if(t+60>now||!c.optBoolean("closed",true))continue;
            double[] row={c.getDouble("open"),c.getDouble("high"),c.getDouble("low"),c.getDouble("close")};
            if(t<=0||t%60!=0||values.put(t,row)!=null)throw new IOException("توقيت غير صالح أو مكرر");
        }
        if(values.size()<60||values.lastKey()-values.firstKey()!=(values.size()-1)*60L)
            throw new IOException("السلسلة غير مكتملة");
        start=values.lastKey();
        bars=values.values().toArray(new double[0][]);
        direction=Engine.consensus(Engine.votes(bars,Engine.baseVotes(bars)));
    }
}
